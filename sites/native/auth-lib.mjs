import { createHash, timingSafeEqual } from "node:crypto";
import { HttpError, read, transaction } from "./store.mjs";

export const digest = (value) =>
  createHash("sha256").update(value).digest("hex");
const hex = (bytes) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const randomHex = (length) =>
  hex(crypto.getRandomValues(new Uint8Array(length)));
const iterations = 100000;

async function derive(password, salt) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bytes = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      iterations,
      salt: Buffer.from(salt, "hex"),
    },
    key,
    256,
  );
  return Buffer.from(bytes);
}
export async function hashPassword(password) {
  const salt = randomHex(16);
  return [
    "pbkdf2-sha256",
    iterations,
    salt,
    (await derive(password, salt)).toString("hex"),
  ].join("$");
}
export async function verifyPassword(password, hash) {
  const match = /^pbkdf2-sha256\$100000\$([0-9a-f]{32})\$([0-9a-f]{64})$/.exec(
    hash || "",
  );
  // A failed lookup does the same amount of password work as a normal login.
  const computed = await derive(password, match?.[1] ?? "0".repeat(32));
  return !!match && timingSafeEqual(computed, Buffer.from(match[2], "hex"));
}
export function allow(user, roles) {
  if (!user || !roles.includes(user.role))
    throw new HttpError(403, "当前账号无此操作权限 / Access denied");
}
export async function login(username, password) {
  return transaction(async (db) => {
    const {
      rows: [user],
    } = await db.client.query(
      "SELECT * FROM users WHERE username=$1 AND active=true",
      [username],
    );
    if (!(await verifyPassword(password, user?.password)))
      throw new HttpError(401, "账号或密码不正确 / Invalid credentials");
    const token = randomHex(32),
      csrf = randomHex(24);
    await db.client.query(
      "INSERT INTO sessions(token,user_id,csrf,expires) VALUES($1,$2,$3,$4)",
      [digest(token), user.id, csrf, Date.now() + 8 * 3600000],
    );
    return {
      token,
      user: {
        id: user.id,
        name: user.name,
        username: user.username,
        role: user.role,
        team: user.team,
        customer: user.customer,
        csrf,
      },
    };
  });
}
export async function authenticate(token) {
  if (!/^[0-9a-f]{64}$/.test(token || ""))
    throw new HttpError(401, "请先登录 / Please sign in");
  return read(async (db) => {
    const result = await db.client.query(
      "SELECT u.id,u.username,u.name,u.role,u.customer,u.team,s.csrf FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=$1 AND s.expires>$2 AND u.active=true",
      [digest(token), Date.now()],
    );
    if (!result.rowCount)
      throw new HttpError(401, "登录已过期 / Session expired");
    return result.rows[0];
  });
}
export async function logout(token) {
  if (token)
    await transaction((db) =>
      db.client.query("DELETE FROM sessions WHERE token=$1", [digest(token)]),
    );
}
