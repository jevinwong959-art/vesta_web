import nodemailer from "nodemailer";
import { Store, transaction, uid } from "./db";

export async function enqueueMail(
  db: Store,
  recipient: string,
  to: string | undefined,
  subject: string,
  body: string,
  sensitive = false,
) {
  const smtp = Boolean(process.env.SMTP_URL);
  return db.put("mails", {
    id: uid("MAIL"),
    recipient,
    to,
    subject,
    body,
    sensitive,
    channel: smtp ? "smtp" : "local-only",
    status: smtp ? (to ? "queued" : "missing-address") : "captured",
    attempts: 0,
    at: new Date().toISOString(),
  });
}

export async function notifyCompany(
  db: Store,
  customer: string,
  kind: string,
  entity: string,
  event: string,
  title: string,
) {
  const users = (
    await db.client.query(
      "SELECT id,email FROM users WHERE active AND role='customer' AND customer=$1",
      [customer],
    )
  ).rows;
  for (const u of users) {
    const id = [event, entity, u.id].join(":");
    if (await db.get("notifications", id)) continue;
    await db.put("notifications", {
      id,
      customer,
      entity,
      kind,
      title,
      event,
      recipient: u.id,
      read: false,
      resolved: false,
      at: new Date().toISOString(),
    });
    await enqueueMail(
      db,
      u.id,
      u.email,
      title,
      entity + " · 请登录客户门户查看 / Sign in to your portal.",
    );
  }
}

export async function deliverMail() {
  if (!process.env.SMTP_URL) return;
  const transport = nodemailer.createTransport(process.env.SMTP_URL, {
    from: process.env.MAIL_FROM,
  });
  for (let count = 0; count < 25; count++) {
    const job = await transaction(async (db) => {
      const next = (await db.all("mails")).find(
        (m) =>
          m.channel === "smtp" &&
          ["queued", "sending"].includes(m.status) &&
          (m.nextAttempt || 0) <= Date.now(),
      );
      if (!next) return;
      return db.put("mails", {
        ...next,
        status: "sending",
        nextAttempt: Date.now() + 300000,
        attempts: (next.attempts || 0) + 1,
      });
    });
    if (!job) break;
    let error: string | undefined;
    try {
      const result = await transport.sendMail({
        to: job.to,
        subject: job.subject,
        text: job.body,
        messageId: "<" + job.id + "@vesta.local>",
      });
      if (!result.accepted.length) error = "SMTP rejected recipient";
    } catch (e) {
      error = (e as Error).name + " / SMTP delivery failed";
    }
    await transaction(async (db) => {
      const current = await db.get("mails", job.id);
      if (current?.attempts !== job.attempts) return;
      await db.put("mails", {
        ...job,
        status: error ? (job.attempts < 4 ? "queued" : "failed") : "sent",
        error,
        nextAttempt: Date.now() + 60000 * job.attempts,
        finishedAt: new Date().toISOString(),
      });
    });
  }
}
