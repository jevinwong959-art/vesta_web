import { randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { pool, read, transaction, uid } from "./store.mjs";
import {
  allow,
  authenticate,
  digest,
  hashPassword,
  login,
  logout,
} from "./auth-lib.mjs";

const ownerLogin = "vesta_admin";
const cookieName = "vesta_session";
const cookieFlags = "Path=/; HttpOnly; Secure; SameSite=Strict";
const username = z
  .string()
  .trim()
  .regex(/^[a-z][a-z0-9_-]{2,39}$/);
const password = z.string().min(10).max(128);
const email = z
  .email()
  .max(254)
  .transform((value) => value.toLowerCase());
const token = z.string().regex(/^[a-f0-9]{64}$/);
const name = z.string().trim().min(1).max(80);
const defaultRules = {
  id: "rules",
  orderDays: 3,
  quoteDays: 3,
  customerProspect: 7,
  customerActive: 30,
  escalationDays: 2,
  approvalHours: 24,
  riskAmount: 100000,
  discount: 0.9,
  margin: 0.2,
  depositPct: 30,
};
const routes = new Map([
  ["login", "POST"],
  ["me", "GET"],
  ["logout", "POST"],
  ["register", "POST"],
  ["register/verify", "POST"],
  ["invites", "POST"],
  ["password/request", "POST"],
  ["password/reset", "POST"],
  ["users", "GET POST"],
]);

function fail(status, message) {
  throw Object.assign(new Error(message), { status, statusCode: status });
}

function json(data, status = 200, headers = {}) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
}

function readCookie(request) {
  const value = (request.headers.get("cookie") || "")
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(cookieName + "="));
  return value?.slice(cookieName.length + 1);
}

function sameOrigin(request) {
  const origin = request.headers.get("origin");
  if (
    (origin && origin !== new URL(request.url).origin) ||
    request.headers.get("sec-fetch-site") === "cross-site"
  )
    fail(403, "来源不符 / Invalid request origin");
}

export async function requireSession(request, env) {
  const user = await authenticate(readCookie(request));
  if (!["GET", "HEAD", "OPTIONS"].includes(request.method)) {
    sameOrigin(request);
    if (!user.csrf || request.headers.get("x-csrf-token") !== user.csrf)
      fail(403, "请刷新页面后重试 / CSRF token required");
  }
  return user;
}

async function bodyOf(request, schema) {
  if (
    !request.headers
      .get("content-type")
      ?.toLowerCase()
      .startsWith("application/json")
  )
    fail(415, "请使用 JSON / Expected JSON");
  const reader = request.body?.getReader();
  if (!reader) fail(400, "缺少请求内容 / Missing request body");
  const chunks = [];
  let total = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > 16384) {
      await reader.cancel();
      fail(413, "请求过大 / Request too large");
    }
    chunks.push(value);
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    fail(400, "无效的 JSON / Invalid JSON");
  }
  const result = schema.safeParse(body);
  if (!result.success) fail(400, "账号资料格式有误 / Invalid account details");
  return result.data;
}

async function limit(request, operation, maximum) {
  // A bounded set of buckets limits storage use. The edge supplies the client IP.
  const bucket = digest(
    request.headers.get("cf-connecting-ip") || "shared",
  ).slice(0, 3);
  const id = operation + "-" + bucket;
  await transaction(async (db) => {
    const now = Date.now();
    const row = await db.get("accountLimits", id);
    const current =
      row?.expires > now ? row : { id, count: 0, expires: now + 60000 };
    if (current.count >= maximum)
      fail(429, "一分钟后重试 / Retry in one minute");
    await db.put("accountLimits", { ...current, count: current.count + 1 });
  });
}

async function bootstrap(env, credentials) {
  if (
    credentials.username !== ownerLogin ||
    typeof env.VESTA_ADMIN_PASSWORD !== "string" ||
    env.VESTA_ADMIN_PASSWORD.length < 20 ||
    !email.safeParse(env.VESTA_ADMIN_EMAIL).success ||
    !timingSafeEqual(
      Buffer.from(digest(credentials.password)),
      Buffer.from(digest(env.VESTA_ADMIN_PASSWORD)),
    )
  )
    return;
  if (await read((db) => db.get("settings", "installation"))) return;
  const hashed = await hashPassword(credentials.password);
  await transaction(async (db) => {
    if (await db.get("settings", "installation")) return;
    if ((await db.client.query("SELECT id FROM users LIMIT 1")).rows.length)
      fail(409, "现有工作区需要管理员检查 / Workspace initialization conflict");
    const id = uid("U");
    await db.client.query(
      "INSERT INTO users(id,username,name,role,customer,password,team,email) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
      [
        id,
        ownerLogin,
        "管理",
        "owner",
        null,
        hashed,
        "default",
        env.VESTA_ADMIN_EMAIL.toLowerCase(),
      ],
    );
    await db.put("settings", defaultRules);
    await db.put("settings", { id: "installation", mode: "operations" });
    await db.audit(id, "initialize-workspace", id);
  });
}

const mailUnavailable =
  "本站邮件服务尚未配置，请联系管理员 / Email delivery is not configured for this site";
const deliveryFailed =
  "邮件服务暂时无法接收，请稍后重试 / Email service unavailable. Please retry";
function mailEnabled(env) {
  return !!(
    env.VESTA_RESEND_API_KEY && email.safeParse(env.VESTA_MAIL_FROM).success
  );
}
function requireMail(env) {
  if (!mailEnabled(env)) fail(503, mailUnavailable);
}
async function sendEmail(env, to, subject, text, id) {
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(10000),
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + env.VESTA_RESEND_API_KEY,
        "Idempotency-Key": id,
      },
      body: JSON.stringify({
        from: env.VESTA_MAIL_FROM,
        to: [to],
        subject,
        text,
      }),
    });
    return response.ok && Boolean((await response.json()).id);
  } catch {
    return false;
  }
}

async function register(request, env) {
  requireMail(env);
  await limit(request, "register", 10);
  const data = await bodyOf(
    request,
    z
      .object({
        username,
        password,
        name,
        company: z.string().trim().min(1).max(120),
        email,
        invite: token.optional(),
      })
      .strict(),
  );
  const value = randomBytes(32).toString("hex");
  const id = digest(value);
  const hashed = await hashPassword(data.password);
  await transaction(async (db) => {
    if (
      data.username === ownerLogin ||
      (
        await db.client.query("SELECT id FROM users WHERE username=$1", [
          data.username,
        ])
      ).rowCount
    )
      fail(400, "账号已存在 / Username taken");
    const invitation =
      data.invite && (await db.get("invites", digest(data.invite)));
    if (data.invite && (!usable(invitation) || invitation.email !== data.email))
      fail(400, "邀请无效 / Invalid invitation");
    await db.put("registrations", {
      id,
      username: data.username,
      password: hashed,
      email: data.email,
      name: data.name,
      company: data.company,
      invitation: invitation?.id,
      expires: Date.now() + 86400000,
      used: false,
    });
  });
  const sent = await sendEmail(
    env,
    data.email,
    "验证 Vesta 客户账号 / Verify your account",
    new URL("/?verify=" + value, request.url).href,
    id,
  );
  if (!sent) fail(503, deliveryFailed);
  return json(
    {
      message:
        "验证邮件已交付发件服务，请检查收件箱 / Check your inbox for the verification link",
    },
    201,
  );
}

function usable(record) {
  return record && !record.used && record.expires > Date.now();
}

async function verifyRegistration(request) {
  const input = await bodyOf(request, z.object({ token }));
  await transaction(async (db) => {
    const record = await db.get("registrations", digest(input.token));
    if (!usable(record) || record.username === ownerLogin)
      fail(400, "验证链接无效或已过期 / Invalid verification link");
    if (
      (
        await db.client.query("SELECT id FROM users WHERE username=$1", [
          record.username,
        ])
      ).rowCount
    )
      fail(400, "账号已存在 / Username taken");
    const invitation =
      record.invitation && (await db.get("invites", record.invitation));
    if (
      record.invitation &&
      (!usable(invitation) || invitation.email !== record.email)
    )
      fail(400, "邀请无效 / Invalid invitation");
    const id = uid("U");
    const customer = invitation?.customer || uid("C");
    if (invitation) {
      if (!(await db.get("customers", customer)))
        fail(400, "客户不存在 / Company no longer exists");
      await db.put("invites", { ...invitation, used: true });
    } else {
      const staff = await db.client.query(
        "SELECT id FROM users WHERE active AND role IN ('sales','manager','owner') ORDER BY CASE role WHEN 'sales' THEN 0 ELSE 1 END,id LIMIT 1",
      );
      if (!staff.rows.length) fail(409, "缺少负责人 / No account owner");
      const at = new Date().toISOString();
      const duplicate = (await db.all("customers")).some(
        (c) =>
          c.name?.trim().toLowerCase() === record.company.trim().toLowerCase(),
      );
      await db.put("customers", {
        id: customer,
        name: record.company,
        en: record.company,
        contact: record.name,
        email: record.email,
        currency: "CNY",
        country: "",
        address: "",
        owner: staff.rows[0].id,
        since: at.slice(0, 10),
        lastFollow: at,
        createdAt: at,
        tags: duplicate ? ["重名待核对"] : [],
      });
    }
    await db.client.query(
      "INSERT INTO users(id,username,name,role,customer,password,team,email) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
      [
        id,
        record.username,
        record.name,
        "customer",
        customer,
        record.password,
        "default",
        record.email,
      ],
    );
    await db.put("registrations", {
      ...record,
      used: true,
      password: undefined,
    });
    await db.audit(id, "verified-registration", customer);
  });
  return json({
    message: "邮箱验证成功，请登录 / Email verified. Please sign in.",
  });
}

async function inviteCustomer(request, env, user) {
  allow(user, ["owner", "manager", "sales"]);
  requireMail(env);
  const input = await bodyOf(
    request,
    z.object({ customer: z.string().min(1).max(100), email }),
  );
  const value = randomBytes(32).toString("hex");
  const id = digest(value);
  await transaction(async (db) => {
    const customer = await db.get("customers", input.customer);
    if (!customer) fail(403, "无权邀请该客户 / Access denied");
    const canInvite =
      user.role === "owner" ||
      customer.owner === user.id ||
      (user.role === "manager" &&
        (
          await db.client.query("SELECT 1 FROM users WHERE id=$1 AND team=$2", [
            customer.owner,
            user.team,
          ])
        ).rowCount);
    if (!canInvite) fail(403, "无权邀请该客户 / Access denied");
    await db.put("invites", {
      id,
      ...input,
      actor: user.id,
      used: false,
      expires: Date.now() + 2 * 86400000,
    });
    await db.audit(user.id, "customer-invite", input.customer);
  });
  if (
    !(await sendEmail(
      env,
      input.email,
      "Vesta 客户门户邀请 / Customer invitation",
      new URL("/?auth=register&invite=" + value, request.url).href,
      id,
    ))
  )
    fail(503, deliveryFailed);
  return json({ ok: true });
}

async function recover(request, env) {
  requireMail(env);
  await limit(request, "recover", 1);
  const input = await bodyOf(
    request,
    z.object({ username: z.string().trim().min(1).max(80) }),
  );
  const value = randomBytes(32).toString("hex");
  const id = digest(value);
  const user = await transaction(async (db) => {
    const result = await db.client.query(
      "SELECT id,email FROM users WHERE username=$1 AND active=true",
      [input.username],
    );
    if (!result.rows[0]?.email) return null;
    await db.put("resets", {
      id,
      user: result.rows[0].id,
      used: false,
      expires: Date.now() + 900000,
    });
    return result.rows[0];
  });
  // The response does not reveal whether this account exists or its email is deliverable.
  if (
    user &&
    !(await sendEmail(
      env,
      user.email,
      "Vesta 密码恢复 / Password recovery",
      new URL("/?reset=" + value, request.url).href,
      id,
    ))
  ) {
    await transaction(async (db) => {
      await db.audit("system", "recovery-delivery-failed", user.id);
    });
  }
  return json({
    message:
      "如账号有效且邮件成功投递，请在 15 分钟内使用恢复链接 / If eligible, use the emailed link within 15 minutes.",
  });
}

async function resetPassword(request) {
  const input = await bodyOf(request, z.object({ token, password }));
  const id = digest(input.token);
  if (!usable(await read((db) => db.get("resets", id))))
    fail(400, "恢复链接无效或已过期 / Invalid recovery link");
  const hashed = await hashPassword(input.password);
  await transaction(async (db) => {
    const record = await db.get("resets", id);
    if (
      !usable(record) ||
      !(
        await db.client.query(
          "SELECT id FROM users WHERE id=$1 AND active=true",
          [record.user],
        )
      ).rowCount
    )
      fail(400, "恢复链接无效或已过期 / Invalid recovery link");
    await db.client.query("UPDATE users SET password=$1 WHERE id=$2", [
      hashed,
      record.user,
    ]);
    await db.client.query("DELETE FROM sessions WHERE user_id=$1", [
      record.user,
    ]);
    for (const reset of await db.all("resets"))
      if (!reset.used && reset.user === record.user)
        await db.put("resets", { ...reset, used: true });
    await db.audit(record.user, "password-reset", record.user);
  });
  return json({ ok: true });
}

async function createStaff(request, env, actor) {
  const data = await bodyOf(
    request,
    z.object({
      username,
      password,
      name,
      email,
      role: z.enum(["sales", "manager", "owner"]),
      team: z.string().trim().min(1).max(80).default("default"),
    }),
  );
  const id = uid("U");
  const hashed = await hashPassword(data.password);
  await transaction(async (db) => {
    if (
      (
        await db.client.query("SELECT id FROM users WHERE username=$1", [
          data.username,
        ])
      ).rowCount
    )
      fail(400, "账号已存在 / Username taken");
    await db.client.query(
      "INSERT INTO users(id,username,name,role,customer,password,team,email) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
      [
        id,
        data.username,
        data.name,
        data.role,
        null,
        hashed,
        data.team,
        data.email,
      ],
    );
    await db.audit(actor.id, "user-create", id);
  });
  const notified =
    mailEnabled(env) &&
    (await sendEmail(
      env,
      data.email,
      "Vesta 账号已开通 / Account created",
      "请向管理员领取初始登录资料。 Contact your administrator for initial access.",
      id,
    ));
  return json(
    {
      id,
      username: data.username,
      notified,
      message: notified
        ? "账号已创建，通知已提交发件服务"
        : "账号已创建，请由管理员交付登录资料；未发送通知邮件",
    },
    201,
  );
}

async function setActive(request, actor, id) {
  if (actor.id === id)
    fail(400, "不能更改当前账号状态 / Cannot change your own account status");
  const { active } = await bodyOf(request, z.object({ active: z.boolean() }));
  const result = await transaction(async (db) => {
    const updated = await db.client.query(
      "UPDATE users SET active=$1 WHERE id=$2 RETURNING id,active",
      [active, id],
    );
    if (!updated.rowCount) fail(404, "账号不存在 / Account not found");
    await db.client.query("DELETE FROM sessions WHERE user_id=$1", [id]);
    await db.audit(actor.id, "user-active", id);
    return updated.rows[0];
  });
  return json(result);
}

export async function handleAccount(request, env, url = new URL(request.url)) {
  if (!url.pathname.startsWith("/api/v1/")) return null;
  const path = url.pathname.slice(8);
  const active = /^users\/([^/]+)\/active$/.exec(path);
  const methods = active ? "POST" : routes.get(path);
  if (!methods) return null;
  if (!methods.split(" ").includes(request.method))
    return json({ message: "Method not allowed" }, 405, {
      Allow: methods.replace(" ", ", "),
    });
  if (request.method === "POST") sameOrigin(request);
  if (path === "login") {
    await limit(request, "login", 20);
    const credentials = await bodyOf(
      request,
      z.object({
        username: z.string().trim().min(1).max(80),
        password: z.string().min(1).max(200),
      }),
    );
    await bootstrap(env, credentials);
    const result = await login(credentials.username, credentials.password);
    return json(result.user, 200, {
      "Set-Cookie":
        cookieName +
        "=" +
        result.token +
        "; " +
        cookieFlags +
        "; Max-Age=28800",
    });
  }
  if (path === "register") return register(request, env);
  if (path === "register/verify") return verifyRegistration(request);
  if (path === "password/request") return recover(request, env);
  if (path === "password/reset") return resetPassword(request);
  const actor = await requireSession(request, env);
  if (path === "me") return json(actor);
  if (path === "logout") {
    await logout(readCookie(request));
    return json({ ok: true }, 200, {
      "Set-Cookie": cookieName + "=; " + cookieFlags + "; Max-Age=0",
    });
  }
  if (path === "invites") return inviteCustomer(request, env, actor);
  allow(actor, ["owner"]);
  if (active) return setActive(request, actor, active[1]);
  if (request.method === "POST") return createStaff(request, env, actor);
  return json(
    (
      await pool.query(
        "SELECT id,username,name,role,customer,active,team FROM users ORDER BY username",
      )
    ).rows,
  );
}
