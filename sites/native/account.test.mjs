import assert from "node:assert/strict";
import test from "node:test";
import { handleAccount } from "./account.mjs";
import { read, withDatabase } from "./store.mjs";
import { createTestDb } from "./testing/d1.mjs";

const origin = "https://test.example";
const request = async (env, path, body, session = {}, headers = {}) => {
  const options = {
    method: body === undefined ? "GET" : "POST",
    headers: { origin, ...session, ...headers },
  };
  if (body !== undefined) {
    options.headers["content-type"] = "application/json";
    options.body = JSON.stringify(body);
  }
  return withDatabase(env.DB, () =>
    handleAccount(new Request(origin + "/api/v1/" + path, options), env),
  );
};
const blocked = async (status, promise) =>
  assert.rejects(promise, (err) => err.status === status);
async function sessionFrom(response) {
  assert.equal(response.status, 200);
  const cookie = response.headers.get("set-cookie");
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /SameSite=Strict/);
  const { csrf, role } = await response.json();
  assert.ok(csrf);
  return {
    role,
    headers: { cookie: cookie.split(";")[0], "x-csrf-token": csrf },
  };
}

test("独立运营库账号、审批角色、一次性邮件验证与会话撤销", async (t) => {
  const { db, close } = await createTestDb();
  t.after(close);
  const env = {
    DB: db,
    VESTA_ADMIN_EMAIL: "owner@example.test",
    VESTA_ADMIN_PASSWORD: "fictional-only-long-owner-secret",
  };
  const ownerInput = {
    username: "vesta_admin",
    password: env.VESTA_ADMIN_PASSWORD,
  };
  await blocked(
    401,
    request(env, "login", { ...ownerInput, password: "not-the-owner" }),
  );
  assert.equal(
    await withDatabase(db, () =>
      read((s) => s.get("settings", "installation")),
    ),
    undefined,
  );
  await blocked(
    403,
    request(
      env,
      "login",
      ownerInput,
      {},
      { origin: "https://another.example" },
    ),
  );
  const owner = await sessionFrom(await request(env, "login", ownerInput));
  assert.equal(owner.role, "owner");
  assert.equal(
    (
      await withDatabase(db, () =>
        read((s) => s.get("settings", "installation")),
      )
    ).mode,
    "operations",
  );
  assert.equal(
    (await withDatabase(db, () => read((s) => s.get("settings", "rules"))))
      .orderDays,
    3,
  );
  assert.equal(
    (await (await request(env, "me", undefined, owner.headers)).json())
      .username,
    "vesta_admin",
  );
  await blocked(
    403,
    request(env, "logout", {}, owner.headers, { "x-csrf-token": "" }),
  );
  const staffInput = {
    username: "employee",
    password: "fictional-staff-pass",
    email: "staff@example.test",
    role: "sales",
    name: "示例销售",
  };
  const created = await (
    await request(env, "users", staffInput, owner.headers)
  ).json();
  assert.equal(created.notified, false);
  const staff = await sessionFrom(await request(env, "login", staffInput));
  await blocked(403, request(env, "users", undefined, staff.headers));
  await blocked(
    403,
    request(
      env,
      "users",
      { ...staffInput, username: "newstaff" },
      staff.headers,
    ),
  );
  const users = await (
    await request(env, "users", undefined, owner.headers)
  ).json();
  assert.equal(users.length, 2);
  assert.ok(users.every((user) => !("password" in user)));
  await request(
    env,
    "users/" + created.id + "/active",
    { active: false },
    owner.headers,
  );
  await blocked(401, request(env, "me", undefined, staff.headers));
  const buyerInput = {
    username: "demo_buyer",
    name: "示例客户",
    company: "虚构采购",
    email: "buyer@example.test",
    password: "fictional-buyer-pass",
  };
  for (const [path, input] of [
    ["register", buyerInput],
    ["password/request", { username: "unknown" }],
    ["invites", { customer: "demo", email: "buyer@example.test" }],
  ])
    await blocked(503, request(env, path, input, owner.headers));
  assert.equal(
    (await withDatabase(db, () => read((s) => s.all("registrations")))).length,
    0,
  );

  const sent = [];
  const localFetch = globalThis.fetch;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (new URL(url).hostname === "127.0.0.1") return localFetch(url, options);
    assert.equal(url, "https://api.resend.com/emails");
    assert.equal(options.redirect, "manual");
    sent.push(JSON.parse(options.body));
    return Response.json({ id: "simulated-delivery" });
  });
  env.VESTA_RESEND_API_KEY = "test-only";
  env.VESTA_MAIL_FROM = "sender@example.test";
  const registration = await request(env, "register", buyerInput);
  assert.equal(registration.status, 201);
  assert.doesNotMatch(await registration.text(), /[a-f0-9]{64}/);
  await blocked(401, request(env, "login", buyerInput));
  const verification = new URL(sent.at(-1).text).searchParams.get("verify");
  await request(env, "register/verify", { token: verification });
  await blocked(400, request(env, "register/verify", { token: verification }));
  const customer = await sessionFrom(await request(env, "login", buyerInput));
  assert.equal(customer.role, "customer");
  const account = await (
    await request(env, "me", undefined, customer.headers)
  ).json();
  assert.ok(account.customer);
  const invitation = await request(
    env,
    "invites",
    { customer: account.customer, email: "new@example.test" },
    owner.headers,
  );
  assert.equal(invitation.status, 200);
  const invite = new URL(sent.at(-1).text).searchParams.get("invite");
  const inviteForm = { ...buyerInput, username: "second_buyer", invite };
  await blocked(400, request(env, "register", inviteForm));
  await request(env, "register", { ...inviteForm, email: "new@example.test" });
  const second = new URL(sent.at(-1).text).searchParams.get("verify");
  await request(env, "register/verify", { token: second });
  const secondSession = await sessionFrom(
    await request(env, "login", inviteForm),
  );
  assert.equal(
    (await (await request(env, "me", undefined, secondSession.headers)).json())
      .customer,
    account.customer,
  );
  await request(env, "password/request", { username: buyerInput.username });
  const reset = new URL(sent.at(-1).text).searchParams.get("reset");
  const changed = "fictional-replacement-password";
  await request(env, "password/reset", { token: reset, password: changed });
  await blocked(
    400,
    request(env, "password/reset", { token: reset, password: changed }),
  );
  await blocked(401, request(env, "me", undefined, customer.headers));
  await blocked(401, request(env, "login", buyerInput));
  await sessionFrom(
    await request(env, "login", { ...buyerInput, password: changed }),
  );
  const signout = await request(env, "logout", {}, owner.headers);
  assert.match(signout.headers.get("set-cookie"), /Max-Age=0/);
  await blocked(401, request(env, "me", undefined, owner.headers));
});
