import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const base = process.env.CHECK_ORIGIN || "http://127.0.0.1:3100";
const origin = process.env.SITE_ORIGIN || "https://www.vestaww.shop";
const admin = JSON.parse(
  readFileSync(process.env.ADMIN_CONFIG || "/etc/vesta/admin.json", "utf8"),
);
const api = (path, options) => fetch(base + "/api/v1/" + path, options);
const health = await api("health");
assert.equal(health.status, 200);
assert.equal((await health.json()).mode, "operations");
assert.equal((await api("me")).status, 401);
const rejected = await api("login", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    Origin: "https://untrusted.invalid",
  },
  body: JSON.stringify({
    username: "not-an-account",
    password: "not-a-password",
  }),
});
assert.equal(rejected.status, 403);
const login = await api("login", {
  method: "POST",
  headers: { "Content-Type": "application/json", Origin: origin },
  body: JSON.stringify({ username: admin.username, password: admin.password }),
});
assert.ok([200, 201].includes(login.status), "Admin login failed");
const cookieHeader = login.headers.get("set-cookie");
assert.ok(
  cookieHeader &&
    /; Secure/i.test(cookieHeader) &&
    /; HttpOnly/i.test(cookieHeader) &&
    /SameSite=Strict/i.test(cookieHeader),
);
const cookie = cookieHeader.split(";")[0];
const user = await login.json();
try {
  assert.equal(user.role, "owner");
  assert.equal((await api("me", { headers: { Cookie: cookie } })).status, 200);
  const data = await api("data/customers", { headers: { Cookie: cookie } });
  assert.equal(data.status, 200);
  assert.ok(Array.isArray(await data.json()));
} finally {
  const logout = await api("logout", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: origin,
      Cookie: cookie,
      "X-CSRF-Token": user.csrf,
    },
    body: "{}",
  });
  assert.ok([200, 201].includes(logout.status));
}
assert.equal((await api("me", { headers: { Cookie: cookie } })).status, 401);
console.log(
  "PASS: operating health, anonymous denial, origin protection, administrator login, secure cookie, data access, and logout revocation.",
);
