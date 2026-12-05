import {
  randomBytes,
  scryptSync,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { ForbiddenException, UnauthorizedException } from "@nestjs/common";
import type { PoolClient } from "pg";
import { pool, type Store } from "./db";
export type User = {
  id: string;
  username: string;
  name: string;
  role: string;
  customer?: string;
  csrf?: string;
  team?: string;
};
export function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}
export function verifyPassword(password: string, hash: string) {
  const [salt, key] = hash.split(":");
  const computed = scryptSync(password, salt, 64);
  const expected = Buffer.from(key, "hex");
  return (
    expected.length === computed.length && timingSafeEqual(expected, computed)
  );
}
export const digest = (v: string) =>
  createHash("sha256").update(v).digest("hex");
export function allow(u: User, roles: string[]) {
  if (!roles.includes(u.role))
    throw new ForbiddenException("当前账号无此操作权限 / Access denied");
}
export async function authenticate(
  token: string | undefined,
  client: Pick<PoolClient, "query"> = pool,
): Promise<User> {
  if (!token) throw new UnauthorizedException("请先登录 / Please sign in");
  const result = await client.query(
    "SELECT u.id,u.username,u.name,u.role,u.customer,u.team,s.csrf FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=$1 AND s.expires>now() AND u.active=true",
    [digest(token)],
  );
  if (!result.rows[0])
    throw new UnauthorizedException("登录已过期 / Session expired");
  return result.rows[0];
}
export async function login(
  username: string,
  password: string,
  rememberMe?: boolean,
) {
  const user = (
    await pool.query("SELECT * FROM users WHERE username=$1 AND active=true", [
      username,
    ])
  ).rows[0];
  const invalidCredentials = "账号或密码不正确 / Invalid credentials";
  if (!user || !verifyPassword(password, user.password))
    throw new UnauthorizedException(invalidCredentials);
  const token = randomBytes(32).toString("hex"),
    csrf = randomBytes(24).toString("hex");
  const lifetimeSeconds = rememberMe ? 30 * 24 * 3600 : 8 * 3600;
  // Recheck the exact credential under a row lock until session creation commits.
  const issued = await pool.query(
    `INSERT INTO sessions(token,user_id,csrf,expires)
     SELECT $1,id,$3,now() + $5 * interval '1 second' FROM users
     WHERE id=$2 AND password=$4 AND active FOR SHARE`,
    [digest(token), user.id, csrf, user.password, lifetimeSeconds],
  );
  if (!issued.rowCount) throw new UnauthorizedException(invalidCredentials);
  return {
    token,
    lifetimeSeconds,
    user: {
      id: user.id,
      name: user.name,
      username: user.username,
      role: user.role,
      customer: user.customer,
      csrf,
    },
  };
}

export async function replacePassword(
  db: Store,
  userId: string,
  password: string,
  retainedSession: string | null = null,
) {
  await db.client.query("UPDATE users SET password=$1 WHERE id=$2", [
    hashPassword(password),
    userId,
  ]);
  await db.client.query(
    "DELETE FROM sessions WHERE user_id=$1 AND token IS DISTINCT FROM $2",
    [userId, retainedSession],
  );
  await db.client.query(
    `UPDATE records SET data = jsonb_set(data, '{used}', 'true'::jsonb)
     WHERE kind='resets' AND data->>'user'=$1 AND data->>'used' IS DISTINCT FROM 'true'`,
    [userId],
  );
}
