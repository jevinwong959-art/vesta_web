import { env as workerEnv } from "cloudflare:workers";
import { BadRequestException, HttpException } from "@nestjs/common";
import { z } from "zod";
import { allow, type User } from "../../server/auth";
import { transaction, uid, type Store, type RecordData } from "../../server/db";

export type MailEnvironment = { VESTA_RESEND_API_KEY?: string; VESTA_MAIL_FROM?: string };
const notConfigured = "站点尚未配置邮件投递 / Email delivery is not configured.";
const reviewFirst = "上次投递结果未知，请先核对发件服务的记录 / Check the provider log before resending.";
const maxAttempts = 4;
// Resend retains idempotency keys for 24 hours. Leave headroom for clock skew.
const replayWindow = 23 * 60 * 60 * 1000;
const enabled = (env: MailEnvironment) =>
  Boolean(env.VESTA_RESEND_API_KEY?.trim()) && z.email().safeParse(env.VESTA_MAIL_FROM).success;

export async function enqueueMail(
  db: Store,
  recipient: string,
  to: string | undefined,
  subject: string,
  body: string,
  sensitive = false,
  env: MailEnvironment = workerEnv,
) {
  const available = enabled(env);
  const hasAddress = z.email().safeParse(to).success;
  return db.put("mails", {
    id: uid("MAIL"), recipient, to, subject: sensitive ? "Private message" : subject,
    body: sensitive ? "仅收件人可领取 / Private message" : body,
    sensitive, channel: "site-outbox",
    status: sensitive ? "captured" : !hasAddress ? "missing-address" : available ? "queued" : "failed",
    error: sensitive || !hasAddress || available ? null : notConfigured,
    attempts: 0, at: new Date().toISOString(),
  });
}

async function claimMail(from: string) {
  return transaction(async db => {
    const now = Date.now();
    const jobs = await db.all("mails");
    for (const job of jobs) {
      if (job.sensitive || job.channel !== "site-outbox" || !["queued", "sending"].includes(job.status) ||
          (job.nextAttempt || 0) > now) continue;
      const expired = job.firstAttemptAt && now - job.firstAttemptAt >= replayWindow;
      if (expired || job.attempts >= maxAttempts) {
        const uncertain = job.deliveryUncertain || job.status === "sending";
        await db.put("mails", { ...job, status: "failed", error: uncertain ? reviewFirst : job.error, deliveryUncertain: Boolean(uncertain) });
        continue;
      }
      return db.put("mails", {
        ...job, status: "sending", from: job.from || from, attempts: (job.attempts || 0) + 1,
        firstAttemptAt: job.firstAttemptAt || now, claim: uid("SEND"), nextAttempt: now + 120_000,
      });
    }
  });
}

async function sendJob(job: RecordData, env: MailEnvironment, request: typeof fetch) {
  try {
    const response = await request("https://api.resend.com/emails", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
      headers: { "content-type": "application/json", authorization: "Bearer " + env.VESTA_RESEND_API_KEY, "idempotency-key": job.id },
      body: JSON.stringify({ from: job.from, to: [job.to], subject: job.subject, text: job.body }),
    });
    if (response.ok) {
      const payload = await response.json() as { id?: unknown };
      if (typeof payload.id === "string" && payload.id.length > 0 && payload.id.length <= 256)
        return { providerId: payload.id };
      return { retryable: true, uncertain: true, error: "发件服务未确认收件 / Provider confirmation missing." };
    }
    const transient = [408, 409, 425, 429].includes(response.status) || response.status >= 500;
    const wait = response.headers.get("retry-after");
    const requestedDelay = wait ? (/^\d+$/.test(wait) ? Number(wait) * 1000 : Date.parse(wait) - Date.now()) : 0;
    return { retryable: transient, uncertain: transient && response.status !== 429,
      delay: Number.isFinite(requestedDelay) ? requestedDelay : 0, error: "Resend HTTP " + response.status };
  } catch {
    return { retryable: true, uncertain: true, error: "发件服务暂时无法确认投递 / Provider confirmation unavailable." };
  }
}

export async function deliverNativeMail(env: MailEnvironment, request: typeof fetch = fetch) {
  if (!enabled(env)) return;
  const deadline = Date.now() + 18_000;
  for (let n = 0; n < 5 && Date.now() < deadline; n++) {
    const job = await claimMail(env.VESTA_MAIL_FROM!);
    if (!job) return;
    const result = await sendJob(job, env, request);
    await transaction(async db => {
      const current = await db.get("mails", job.id);
      if (current?.claim !== job.claim || current?.status !== "sending") return;
      const retry = result.retryable && job.attempts < maxAttempts;
      await db.put("mails", {
        ...current, claim: null, status: result.providerId ? "sent" : retry ? "queued" : "failed",
        providerId: result.providerId || null, error: result.error || null,
        deliveryUncertain: result.providerId ? false : Boolean(current.deliveryUncertain || result.uncertain),
        nextAttempt: retry ? Date.now() + Math.max(60_000 * job.attempts, result.delay || 0) : 0,
        finishedAt: new Date().toISOString(),
      });
    });
  }
}

export async function retryNativeMail(user: User, body: unknown, env: MailEnvironment) {
  allow(user, ["owner"]);
  const { id } = z.object({ id: z.string().trim().min(1).max(500) }).parse(body);
  if (!enabled(env)) throw new HttpException(notConfigured, 503);
  return transaction(async db => {
    const job = await db.get("mails", id);
    if (!job || job.channel !== "site-outbox" || job.sensitive || !z.email().safeParse(job.to).success ||
        !["failed", "restore-review", "captured"].includes(job.status))
      throw new BadRequestException("该通知不支持重试 / Message cannot be retried.");
    const expired = job.firstAttemptAt && Date.now() - job.firstAttemptAt >= replayWindow;
    if (expired && (job.deliveryUncertain || job.status === "restore-review"))
      throw new BadRequestException(reviewFirst);
    const next = await db.put("mails", { ...job, status: "queued", error: null, claim: null, nextAttempt: 0,
      attempts: 0, firstAttemptAt: expired ? null : job.firstAttemptAt });
    await db.audit(user.id, "mail-retry", job.id);
    return next;
  });
}

export async function notifyCompany(
  db: Store, customer: string, kind: string, entity: string, event: string, title: string,
) {
  const recipients = await db.client.query(
    "SELECT id,email FROM users WHERE active AND role='customer' AND customer=$1",
    [customer],
  );
  for (const user of recipients.rows) {
    const id = [event, entity, user.id].join(":");
    if (await db.get("notifications", id)) continue;
    await db.put("notifications", {
      id, customer, entity, kind, title, event, recipient: user.id,
      read: false, resolved: false, at: new Date().toISOString(),
    });
    await enqueueMail(db, user.id, user.email, title, entity + " · 请登录客户门户查看 / Sign in to your portal.");
  }
}
