import { PDFDocument } from "pdf-lib";
async function validPdf() {
  const doc = await PDFDocument.create();
  doc.addPage();
  return Buffer.from(await doc.save()).toString("base64");
}
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { startDatabase } from "../scripts/database.mjs";

const name = `vesta_test_${process.pid}`;
const base = new URL(
  process.env.DATABASE_URL ||
    "postgresql://vesta:vesta_local_only@127.0.0.1:55432/vesta",
);
base.pathname = "/postgres";
const admin = new pg.Client({ connectionString: base.toString() });
let processApi,
  logs = "",
  client,
  cluster;
const users = {};
const url = "http://127.0.0.1:3199/api/v1/";
async function request(who, path, body, expected = 200, csrf = true) {
  const u = users[who];
  const r = await fetch(url + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      ...(u ? { Cookie: u.cookie } : {}),
      ...(body !== undefined
        ? {
            "Content-Type": "application/json",
            ...(csrf && u ? { "X-CSRF-Token": u.csrf } : {}),
          }
        : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await r.json();
  assert.equal(r.status, expected, JSON.stringify(data));
  return data;
}
const act = (who, name, b, status = 201) =>
  request(who, "actions/" + name, b, status);
before(async () => {
  cluster = await startDatabase();
  await admin.connect();
  await admin.query(`CREATE DATABASE "${name}"`);
  base.pathname = "/" + name;
  process.env.DATABASE_URL = base.toString();
  client = new pg.Client({ connectionString: base.toString() });
  await client.connect();
  processApi = spawn(process.execPath, ["dist/server/main.js"], {
    env: {
      ...process.env,
      DATABASE_URL: base.toString(),
      PORT: "3199",
      VESTA_DEMO_SEED: "true",
      FX_AUTO: "false",
      UPLOAD_DIR: ".local/test-uploads",
    },
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  processApi.stdout.on("data", (d) => (logs += d));
  processApi.stderr.on("data", (d) => (logs += d));
  for (let i = 0; i < 600; i++) {
    try {
      if ((await fetch(url + "health")).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
    if (i === 599) throw new Error(logs);
  }
  for (const username of [
    "owner",
    "manager",
    "sales",
    "sales2",
    "finance",
    "warehouse",
    "admin",
    "buyer",
    "buyer2",
  ]) {
    const r = await fetch(url + "login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password: "VestaDemo2026!" }),
    });
    assert.equal(r.status, 201);
    users[username] = {
      ...(await r.json()),
      cookie: r.headers.get("set-cookie").split(";")[0],
    };
  }
});
after(async () => {
  if (processApi) {
    const exited = new Promise((r) => processApi.once("exit", r));
    processApi.kill();
    await exited;
  }
  const db = await import("../dist/server/db.js");
  await db.pool.end();
  await client?.end();
  await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  await admin.end();
  await cluster?.stop();
});

test("authentication, CSRF, row scopes and restricted fields", async () => {
  await request(null, "data/customers", undefined, 401);
  await request("sales", "actions/quote-submit", { id: "missing" }, 403, false);
  assert.equal((await request("sales", "data/customers")).length, 1);
  assert.equal((await request("buyer", "data/customers"))[0].id, "C-001");
  await request("buyer", "data/receipts", undefined, 403);
  await request("admin", "data/orders"); // Legacy admin now has the confirmed management role.
  assert.equal(users.admin.role, "owner");
  assert.equal(users.finance.role, "owner");
  assert.equal(users.warehouse.role, "manager");
  assert.deepEqual(
    [...new Set(Object.values(users).map((u) => u.role))].sort(),
    ["customer", "manager", "owner", "sales"],
  );
  const p = await request("sales", "data/products");
  assert(!JSON.stringify(p).includes('"cost"'));
  const w = await request("warehouse", "data/products");
  for (const k of ['"cost"']) assert(!JSON.stringify(w).includes(k));
  assert(w[0].price > 0);
  await act("manager", "receipt-verify", { id: "missing" }, 403);
  await act("sales", "order-produce", { id: "missing" }, 403);
  await act("buyer", "follow-create", { customer: "C-001" }, 403);
  await request("manager", "users", { username: "forbidden" }, 403);
  assert.equal((await request("owner", "data/products"))[0].cost, 31);
});

test("assigned tasks enforce private and team visibility, file scope, due dates and completion", async () => {
  const input = {
    title: "Fictional follow-up",
    assignee: users.sales.id,
    visibility: "private",
    due: "2020-01-01",
    notes: "fixture",
  };
  const t = await act("owner", "task-save", input);
  assert(
    (await request("sales", "data/tasks")).find((r) => r.id === t.id)?.overdue,
  );
  assert(!(await request("sales2", "data/tasks")).some((r) => r.id === t.id));
  await act("sales", "task-file", {
    id: t.id,
    name: "fixture.pdf",
    content: await validPdf(),
  });
  await act("owner", "task-save", {
    ...input,
    id: t.id,
    title: "Revised follow-up",
    assignee: users.sales.id,
    status: "in_progress",
  });
  for (const [name, status] of [
    ["sales", 200],
    ["sales2", 403],
    ["buyer", 403],
  ]) {
    const r = await fetch(url + "trade/tasks/" + t.id + "/file", {
      headers: { Cookie: users[name].cookie },
    });
    assert.equal(r.status, status);
    if (status === 200)
      assert.equal(
        Buffer.from(await r.arrayBuffer())
          .subarray(0, 5)
          .toString(),
        "%PDF-",
      );
  }
  await act("sales2", "task-status", { id: t.id, status: "completed" }, 403);
  await act("sales", "task-status", { id: t.id, status: "completed" });
  assert.equal(
    (await request("owner", "data/tasks")).find((r) => r.id === t.id).overdue,
    false,
  );
  const team = await act("owner", "task-save", {
    ...input,
    visibility: "team",
  });
  assert(
    (await request("manager", "data/tasks")).some((r) => r.id === team.id),
  );
  await act(
    "sales",
    "task-save",
    { ...input, assignee: users.sales2.id, customer: "C-001" },
    403,
  );
});

let quote, order;
test("quote approval and concurrent acceptance create exactly one order", async () => {
  quote = await act("sales", "quote-save", {
    customer: "C-001",
    currency: "CNY",
    items: [{ product: "P-001", qty: 100, price: 48 }],
    depositPct: 30,
    valid: "2099-01-01",
    eta: "2099-02-01",
  });
  await act("sales2", "quote-submit", { id: quote.id }, 403);
  await act("sales", "quote-submit", { id: quote.id });
  await act(
    "sales",
    "quote-decide",
    { id: quote.id, approve: true, note: "self approval" },
    403,
  );
  await act("manager", "quote-decide", {
    id: quote.id,
    approve: true,
    note: "checked",
  });
  await act("sales", "quote-publish", { id: quote.id });
  await act("buyer2", "quote-accept", { id: quote.id }, 403);
  const orders = await Promise.all([
    act("buyer", "quote-accept", { id: quote.id }),
    act("buyer", "quote-accept", { id: quote.id }),
  ]);
  assert.equal(orders[0].id, orders[1].id);
  order = orders[0];
  assert.equal((await request("buyer", "data/orders")).length, 1);
  assert.equal(order.total, 4800);
  assert(!JSON.stringify(order).includes('"cost"'));
});
test("verified deposit, repeated verification, split shipments, stock and settlement", async () => {
  await act("warehouse", "order-release", { id: order.id }, 400);
  const receipt = await act("sales", "receipt-create", {
    transaction: "TEST-DEPOSIT",
    currency: "CNY",
    amount: 1440,
    allocations: [{ order: order.id, amount: 1440 }],
    note: "fictional bank record",
  });
  await act("sales", "receipt-verify", { id: receipt.id }, 403);
  await Promise.all([
    act("finance", "receipt-verify", { id: receipt.id }),
    act("finance", "receipt-verify", { id: receipt.id }),
  ]);
  assert.equal((await request("owner", "data/orders"))[0].paid, 1440);
  await act("warehouse", "order-release", { id: order.id });
  const key = randomUUID();
  await Promise.all([
    act("warehouse", "order-produce", {
      id: order.id,
      product: "P-001",
      qty: 40,
      key,
    }),
    act("warehouse", "order-produce", {
      id: order.id,
      product: "P-001",
      qty: 40,
      key,
    }),
  ]);
  await act(
    "warehouse",
    "order-produce",
    { id: order.id, product: "P-001", qty: 61, key: randomUUID() },
    400,
  );
  await act("warehouse", "order-produce", {
    id: order.id,
    product: "P-001",
    qty: 60,
    key: randomUUID(),
  });
  await act(
    "warehouse",
    "order-ship",
    {
      id: order.id,
      product: "P-001",
      qty: 101,
      key: randomUUID(),
      carrier: "DEMO",
      tracking: "NO",
    },
    400,
  );
  for (const qty of [40, 60])
    await act("warehouse", "order-ship", {
      id: order.id,
      product: "P-001",
      qty,
      key: randomUUID(),
      carrier: "DEMO",
      tracking: "TRACK-" + qty,
    });
  const shipments = await request("warehouse", "data/shipments");
  for (const s of shipments)
    await act("warehouse", "shipment-deliver", { id: s.id });
  assert.equal((await request("owner", "data/orders"))[0].status, "confirmed");
  const remainder = await act("finance", "receipt-create", {
    transaction: "TEST-BALANCE",
    currency: "CNY",
    amount: 3360,
    allocations: [{ order: order.id, amount: 3360 }],
    note: "final payment",
  });
  await act("finance", "receipt-verify", { id: remainder.id });
  const complete = (await request("owner", "data/orders"))[0];
  assert.equal(complete.status, "completed");
  assert.equal(complete.paid, 4800);
  const p = (await request("owner", "data/products")).find(
    (p) => p.id === "P-001",
  );
  assert.equal(p.stock, 2400);
  assert.equal(p.reserved, 0);
  await act("finance", "receipt-reverse", {
    id: remainder.id,
    reason: "test reversal",
  });
  assert.equal((await request("owner", "data/orders"))[0].paid, 1440);
});
test("currency snapshot stays unchanged and stale rates require finance acknowledgement", async () => {
  const rate = await act("finance", "fx-manual", {
    rate: 7.21,
    date: "2020-01-01",
    reason: "historical negotiated reference",
  });
  const q = await act("sales", "quote-save", {
    customer: "C-001",
    currency: "USD",
    items: [{ product: "P-002", qty: 50, price: 18 }],
    depositPct: 30,
    valid: "2099-01-01",
    eta: "2099-02-01",
    fxId: rate.id,
  });
  await act("finance", "fx-manual", {
    rate: 8.1,
    date: "2099-01-01",
    reason: "another independent version",
  });
  assert.equal(
    (await request("sales", "data/quotes")).find((x) => x.id === q.id).fx.rate,
    "7.21",
  );
  await client.query(
    "INSERT INTO records(kind,id,data) VALUES('rates','STALE',$1)",
    [
      JSON.stringify({
        id: "STALE",
        date: "2020-01-01",
        rate: "7.00",
        source: "test fixture",
      }),
    ],
  );
  const staleQ = await act("sales", "quote-save", {
    customer: "C-001",
    currency: "USD",
    items: [{ product: "P-002", qty: 50, price: 18 }],
    depositPct: 30,
    valid: "2099-01-01",
    eta: "2099-02-01",
    fxId: "STALE",
  });
  await act("sales", "quote-submit", { id: staleQ.id }, 400);
});
test("reminders catch up, persist local mails, and deduplicate scans", async () => {
  await client.query(
    "UPDATE records SET data=jsonb_set(data,'{next}','\"2020-01-01\"') WHERE kind='customers' AND id='C-001'",
  );
  await act("owner", "scan", {});
  const first = await request("sales", "data/notifications");
  assert(first.length > 0);
  await act("owner", "scan", {});
  assert.equal(
    (await request("sales", "data/notifications")).length,
    first.length,
  );
  assert(
    (await request("owner", "data/mails")).every(
      (m) => m.channel === "local-only",
    ),
  );
  await act("sales", "notification-read", { id: first[0].id });
  assert.equal((await request("sales", "data/notifications"))[0].read, true);
});
test("account deactivation invalidates sessions immediately", async () => {
  await request("admin", "users/sales2/active", { active: false }, 201);
  await request("sales2", "me", undefined, 401);
});

test("CSV preview errors, atomic commit and repeated import are safe", async () => {
  const content =
    "sku,name,en,category,moq,price,usd,lead\nTEST-IMPORT,测试商品,Test product,Test,100,48,6.8,15";
  const p = await request(
    "owner",
    "imports/products/preview",
    { content },
    201,
  );
  assert.equal(p.rows[0].errors.length, 0);
  const commits = await Promise.all([
    request("owner", `imports/${p.id}/commit`, {}, 201),
    request("owner", `imports/${p.id}/commit`, {}, 201),
  ]);
  assert.equal(commits[0].id, commits[1].id);
  const again = await request(
    "owner",
    "imports/products/preview",
    { content },
    201,
  );
  assert.equal(again.status, "committed");
  assert.equal(
    (await request("owner", "data/products")).filter(
      (p) => p.sku === "TEST-IMPORT",
    ).length,
    1,
  );
  const bad = await request(
    "owner",
    "imports/products/preview",
    { content: content.replace("100,48", "0,48") },
    201,
  );
  assert(bad.rows[0].errors.some((e) => e.column === "moq"));
  await request("owner", `imports/${bad.id}/commit`, {}, 400);
  await request("buyer", "imports/products/preview", { content }, 403);
});

test("box-priced imports retain units after editing and reject empty units", async () => {
  const content =
    "sku,name,en,category,moq,price,lead,unit\nTEST-BOX,虚构箱装产品,Demo box,Test,1,120,15,箱";
  const preview = await request(
    "owner",
    "imports/products/preview",
    { content },
    201,
  );
  assert.deepEqual(preview.rows[0].errors, []);
  await request("owner", `imports/${preview.id}/commit`, {}, 201);
  const p = (await request("owner", "data/products")).find(
    (p) => p.sku === "TEST-BOX",
  );
  assert.equal(p.unit, "箱");
  const { unit, cost, ...edit } = p;
  const saved = await act("manager", "product-save", {
    ...edit,
    name: "虚构箱装产品更新",
  });
  assert.equal(saved.unit, "箱");
  assert.equal(saved.price, 120);
  const invalid = await request(
    "owner",
    "imports/products/preview",
    {
      content: content
        .replace("TEST-BOX", "TEST-EMPTY-UNIT")
        .replace(",箱", ","),
    },
    201,
  );
  assert(invalid.rows[0].errors.some((e) => e.column === "unit"));
  const old = (await request("owner", "data/products")).find(
    (p) => p.sku === "TEST-IMPORT",
  );
  assert.equal(old.unit, "件");
});

test("private PDF attachments enforce customer scope and reject invalid files", async () => {
  const doc = await request(
    "sales",
    "contracts",
    {
      order: order.id,
      name: "Demo contract.pdf",
      content: await validPdf(),
      status: "draft",
    },
    201,
  );
  const own = await fetch(url + "contracts/" + doc.id + "/download", {
    headers: { Cookie: users.buyer.cookie },
  });
  assert.equal(own.status, 200);
  assert((await own.text()).startsWith("%PDF-"));
  const other = await fetch(url + "contracts/" + doc.id + "/download", {
    headers: { Cookie: users.buyer2.cookie },
  });
  assert.equal(other.status, 403);
  await request(
    "sales",
    "contracts",
    {
      order: order.id,
      name: "bad.pdf",
      content: Buffer.from("<script>bad</script>").toString("base64"),
    },
    400,
  );
});

test("provider refresh deduplicates, versions corrections, preserves cache on failure and follows Beijing slots", async () => {
  const fx = await import("../dist/server/fx.js");
  const db = await import("../dist/server/db.js");
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () =>
      Response.json({
        base: "USD",
        quote: "CNY",
        rate: 7.2345,
        date: "2026-11-06",
      });
    const a = await fx.refreshRates("test");
    const b = await fx.refreshRates("test");
    assert.equal(a.id, b.id);
    globalThis.fetch = async () =>
      Response.json({
        base: "USD",
        quote: "CNY",
        rate: 7.235,
        date: "2026-11-06",
      });
    const revised = await fx.refreshRates("test");
    assert.notEqual(revised.id, a.id);
    const success = await db.read((s) => s.get("settings", "fx-status"));
    assert.equal(success.error, null);
    assert.equal(success.dataDate, revised.date);
    assert.equal(success.requestedDate, fx.chinaDay());
    assert.equal(success.rateId, revised.id);
    // The most recent successful lookup can return an earlier observation.
    globalThis.fetch = async () =>
      Response.json({
        base: "USD",
        quote: "CNY",
        rate: 7.1,
        date: "2026-11-05",
      });
    const mostRecent = await fx.refreshRates("test");
    assert.equal((await db.read((s) => fx.latestRate(s))).id, mostRecent.id);
    const count = (
      await client.query("SELECT count(*) FROM records WHERE kind='rates'")
    ).rows[0].count;
    globalThis.fetch = async () => {
      throw new Error("offline fixture");
    };
    await assert.rejects(fx.refreshRates("test"), /offline fixture/);
    assert.match(
      (await db.read((s) => s.get("settings", "fx-status"))).error,
      /offline fixture/,
    );
    assert.equal((await db.read((s) => fx.latestRate(s))).id, mostRecent.id);
    assert.equal(
      (await client.query("SELECT count(*) FROM records WHERE kind='rates'"))
        .rows[0].count,
      count,
    );
    assert.equal(
      fx.scheduleSlot(new Date("2026-11-07T00:30:00Z")),
      "2026-11-07:startup",
    );
    assert.equal(
      fx.scheduleSlot(new Date("2026-11-07T01:00:00Z")),
      "2026-11-07:after09",
    );
    assert.equal(
      fx.stale({ date: "2026-11-01" }, new Date("2026-11-08T04:00:00Z")),
      false,
    );
    assert.equal(
      fx.stale({ date: "2026-11-01" }, new Date("2026-11-09T04:00:00Z")),
      true,
    );
  } finally {
    globalThis.fetch = original;
  }
});

test("new customer accounts, isolated profile updates and single-use password recovery", async () => {
  await request(
    "sales",
    "users",
    {
      username: "new_buyer",
      name: "New Buyer",
      role: "customer",
      customer: "C-001",
      password: "NewDemo2026!",
    },
    403,
  );
  const created = await request(
    "admin",
    "users",
    {
      username: "new_buyer",
      name: "New Buyer",
      role: "customer",
      customer: "C-001",
      password: "NewDemo2026!",
    },
    201,
  );
  assert(created.id);
  const r = await fetch(url + "login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "new_buyer", password: "NewDemo2026!" }),
  });
  assert.equal(r.status, 201);
  users.new_buyer = {
    ...(await r.json()),
    cookie: r.headers.get("set-cookie").split(";")[0],
  };
  await act("new_buyer", "customer-profile", {
    contact: "Updated Demo",
    email: "new@example.test",
    address: "New demo address",
    phone: "123",
  });
  assert.equal(
    (await request("new_buyer", "data/customers"))[0].contact,
    "Updated Demo",
  );
  assert.equal(
    (await request("buyer2", "data/customers"))[0].contact,
    "Alex Smith",
  );
  await request(null, "password/request", { username: "new_buyer" }, 201);
  const mail = (await request("admin", "data/mails")).find(
    (m) => m.recipient === "new_buyer" && m.sensitive,
  );
  assert(mail);
  assert(!(await request("manager", "data/mails")).some((m) => m.sensitive));
  const token = new URL(mail.body).searchParams.get("reset");
  await request(
    null,
    "password/reset",
    { token, password: "ChangedDemo2026!" },
    201,
  );
  await request("new_buyer", "me", undefined, 401);
  await request(
    null,
    "password/reset",
    { token, password: "AnotherDemo2026!" },
    400,
  );
  await request(
    null,
    "login",
    { username: "new_buyer", password: "NewDemo2026!" },
    401,
  );
  await request(
    null,
    "login",
    { username: "new_buyer", password: "ChangedDemo2026!" },
    201,
  );
});

test("one receipt allocates across orders and cancellation preserves original snapshots", async () => {
  const createOrder = async () => {
    const q = await act("sales", "quote-save", {
      customer: "C-001",
      currency: "CNY",
      items: [{ product: "P-001", qty: 100, price: 48 }],
      depositPct: 30,
      valid: "2099-01-01",
      eta: "2099-02-01",
    });
    await act("sales", "quote-submit", { id: q.id });
    await act("manager", "quote-decide", {
      id: q.id,
      approve: true,
      note: "checked",
    });
    await act("sales", "quote-publish", { id: q.id });
    return act("buyer", "quote-accept", { id: q.id });
  };
  const a = await createOrder(),
    b = await createOrder();
  const r = await act("finance", "receipt-create", {
    transaction: "SPLIT-TEST",
    currency: "CNY",
    amount: 2880,
    allocations: [
      { order: a.id, amount: 1440 },
      { order: b.id, amount: 1440 },
    ],
    note: "split deposit",
  });
  await act("finance", "receipt-verify", { id: r.id });
  const paid = await request("owner", "data/orders");
  assert.equal(paid.find((o) => o.id === a.id).paid, 1440);
  assert.equal(paid.find((o) => o.id === b.id).paid, 1440);
  await act("warehouse", "order-release", { id: a.id });
  await act("warehouse", "order-produce", {
    id: a.id,
    product: "P-001",
    qty: 40,
    key: randomUUID(),
  });
  await act(
    "manager",
    "order-cancel-remainder",
    {
      id: a.id,
      product: "P-001",
      qty: 61,
      reason: "over cancellation",
      key: randomUUID(),
    },
    400,
  );
  const payload = {
    id: a.id,
    product: "P-001",
    qty: 60,
    reason: "customer agrees to reduce unproduced quantity",
    key: randomUUID(),
  };
  const amended = await act("manager", "order-cancel-remainder", payload);
  await act("manager", "order-cancel-remainder", payload);
  assert.equal(amended.total, 1920);
  assert.equal(amended.originalTotal, 4800);
  assert.equal(amended.originalItems[0].qty, 100);
  assert.equal(amended.items[0].qty, 40);
  await act(
    "warehouse",
    "order-produce",
    { id: a.id, product: "P-001", qty: 1, key: randomUUID() },
    400,
  );
});

test("API process restart retains business records and sessions", async () => {
  const records = await request("owner", "data/orders");
  const exited = new Promise((r) => processApi.once("exit", r));
  processApi.kill();
  await exited;
  processApi = spawn(process.execPath, ["dist/server/main.js"], {
    env: {
      ...process.env,
      DATABASE_URL: base.toString(),
      PORT: "3199",
      VESTA_DEMO_SEED: "true",
      FX_AUTO: "false",
      UPLOAD_DIR: ".local/test-uploads",
    },
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  processApi.stdout.on("data", (d) => (logs += d));
  processApi.stderr.on("data", (d) => (logs += d));
  for (let i = 0; i < 600; i++) {
    try {
      if ((await fetch(url + "health")).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
    if (i === 599) throw new Error(logs);
  }
  assert.deepEqual(await request("owner", "data/orders"), records);
  assert.equal((await request("owner", "me")).id, "owner");
});

test("follow-up channels, actual times, backfill, independent clocks and customer isolation", async () => {
  const now = Date.now(),
    recent = new Date(now - 3600000).toISOString(),
    old = new Date(now - 86400000 * 10).toISOString();
  await client.query(
    "UPDATE records SET data=data-'lastFollow'-'next' WHERE kind='customers' AND id='C-001'",
  );
  const f = await act("sales", "follow-create", {
    customer: "C-001",
    note: "确认客户新包装需求，等待图稿",
    channel: "邮件",
    occurred: recent,
    next: "2099-01-01",
  });
  assert.equal(f.occurred, recent);
  assert.equal(f.channel, "邮件");
  await act("sales", "follow-create", {
    customer: "C-001",
    note: "补录早期样品沟通记录",
    channel: "电话",
    occurred: old,
    next: "2098-01-01",
  });
  let c = (await request("sales", "data/customers")).find(
    (c) => c.id === "C-001",
  );
  assert.equal(c.lastFollow, recent);
  assert.equal(c.next, "2099-01-01");
  await act(
    "sales",
    "follow-create",
    { customer: "C-002", note: "越权修改客户沟通记录", next: "2099-01-01" },
    403,
  );
  await act(
    "sales",
    "follow-create",
    {
      customer: "C-001",
      note: "未来沟通时间不能保存",
      next: "2099-01-01",
      occurred: new Date(now + 86400000).toISOString(),
    },
    400,
  );
  const o = (await request("sales", "data/orders")).find(
    (o) => o.status === "confirmed",
  );
  assert(o);
  await act("sales", "follow-create", {
    customer: "C-001",
    kind: "orders",
    entity: o.id,
    note: "内部检查生产排期记录",
    channel: "内部进度",
    next: "2099-02-01",
  });
  c = (await request("sales", "data/customers")).find((c) => c.id === "C-001");
  assert.equal(c.lastFollow, recent);
  await act(
    "sales",
    "follow-create",
    {
      customer: "C-001",
      kind: "orders",
      entity: o.id,
      note: "内部沟通不可重置客户维护",
      channel: "内部进度",
      syncCustomer: true,
      next: "2099-02-01",
    },
    400,
  );
  await act("sales", "follow-create", {
    customer: "C-001",
    kind: "orders",
    entity: o.id,
    note: "已与客户确认分批发货安排",
    channel: "电话",
    syncCustomer: true,
    next: "2099-02-01",
  });
  c = (await request("sales", "data/customers")).find((c) => c.id === "C-001");
  assert.equal(c.next, "2099-02-01");
  await request("buyer", "data/follows", undefined, 403);
});

test("additive demo fixtures are idempotent and reconcile money, quantities and stock", async () => {
  const { seedDemoScenarios } = await import("../dist/server/demo.js");
  const before = (
    await client.query(
      "SELECT data FROM records WHERE kind='products' ORDER BY id",
    )
  ).rows.map((r) => r.data);
  const previous = (
    await client.query(
      "SELECT data FROM records WHERE kind='customers' AND id='C-001'",
    )
  ).rows[0].data;
  assert.equal((await seedDemoScenarios()).created, true);
  assert.equal((await seedDemoScenarios()).created, false);
  const demoLogin = await fetch(url + "login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: "buyer_demo",
      password: "VestaDemo2026!",
    }),
  });
  assert.equal(demoLogin.status, 201);
  users.buyer_demo = {
    ...(await demoLogin.json()),
    cookie: demoLogin.headers.get("set-cookie").split(";")[0],
  };
  const ownDemoOrders = await request("buyer_demo", "data/orders");
  assert.equal(ownDemoOrders.length, 1);
  assert.equal(ownDemoOrders[0].customer, "DEMO-C-1");
  assert(!JSON.stringify(ownDemoOrders).includes('"cost"'));
  const os = (await request("owner", "data/orders")).filter((o) => o.demo);
  assert.equal(os.length, 5);
  assert.equal(new Set(os.map((o) => o.customer)).size, 5);
  const receipts = (await request("owner", "data/receipts")).filter(
      (r) => r.demo,
    ),
    ships = (await request("owner", "data/shipments")).filter((r) => r.demo);
  for (const o of os) {
    assert.equal(
      o.paid,
      receipts
        .flatMap((r) => r.allocations)
        .filter((a) => a.order === o.id)
        .reduce((s, a) => s + a.amount, 0),
    );
    assert.equal(
      o.total,
      Math.round(o.items.reduce((s, i) => s + i.price * i.qty, 0) * 100) / 100,
    );
    for (const i of o.items) {
      assert(
        i.delivered <= i.shipped &&
          i.shipped <= i.produced &&
          i.produced <= i.qty,
      );
      assert.equal(
        i.shipped,
        ships
          .filter((s) => s.order === o.id && s.product === i.product)
          .reduce((n, s) => n + s.qty, 0),
      );
      assert.equal(
        i.delivered,
        ships
          .filter(
            (s) => s.order === o.id && s.product === i.product && s.delivered,
          )
          .reduce((n, s) => n + s.qty, 0),
      );
    }
    if (o.status === "completed") {
      assert.equal(o.paid, o.total);
      assert(o.items.every((i) => i.delivered === i.qty));
    }
  }
  const products = await request("owner", "data/products");
  for (const p of before) {
    const n = products.find((x) => x.id === p.id),
      delta = os
        .flatMap((o) => o.items)
        .filter((i) => i.product === p.id)
        .reduce((s, i) => s + i.produced - i.shipped, 0);
    assert.equal(n.stock, p.stock + delta);
    assert.equal(n.reserved, p.reserved + delta);
  }
  assert.deepEqual(
    (
      await client.query(
        "SELECT data FROM records WHERE kind='customers' AND id='C-001'",
      )
    ).rows[0].data,
    previous,
  );
  assert(!(await request("buyer", "data/orders")).some((o) => o.demo));
  assert(
    (await request("sales", "data/customers"))
      .filter((c) => c.demo)
      .every((c) => c.owner === "sales"),
  );
});

test("existing role migration retains identity, scope and history and runs once", async () => {
  await client.query("UPDATE users SET role='finance' WHERE id='finance'");
  const { seed } = await import("../dist/server/seed.js");
  await seed();
  await seed();
  const u = (
    await client.query("SELECT id,username,role FROM users WHERE id='finance'")
  ).rows[0];
  assert.deepEqual(u, { id: "finance", username: "finance", role: "owner" });
  const audit = (
    await client.query(
      "SELECT data FROM records WHERE kind='audits' AND data->>'entity'='finance' AND data->>'action'='four-role-migration:owner'",
    )
  ).rows;
  assert.equal(audit.length, 1);
});

test("prototype multi-item requests preserve intent and convert every line with frozen specifications", async () => {
  const p = (await request("owner", "data/products")).find(
    (p) => p.id === "P-001",
  );
  await act("owner", "product-save", {
    ...p,
    spec: "500 mL • Ivory",
    specEn: "500 mL • Ivory",
    safe: 500,
  });
  await act("owner", "product-save", { ...p, cost: p.cost + 1 }, 400);
  const req = await act("buyer", "inquiry-create", {
    items: [
      { product: "P-001", qty: 100 },
      { product: "P-002", qty: 50 },
    ],
    type: "order_request",
    currency: "CNY",
    eta: "2027-02-01",
    address: "Fictional destination",
    note: "two products",
  });
  assert.equal(req.items.length, 2);
  assert.equal(req.type, "order_request");
  assert.equal(req.customer, "C-001");
  await act(
    "buyer",
    "inquiry-create",
    { items: [{ product: "P-001", qty: 1 }], eta: "2027-02-01" },
    400,
  );
  await act(
    "buyer",
    "inquiry-create",
    {
      items: [
        { product: "P-001", qty: 100 },
        { product: "P-001", qty: 100 },
      ],
      eta: "2027-02-01",
    },
    400,
  );
  const q = await act("sales", "quote-save", {
    customer: "C-001",
    inquiry: req.id,
    items: req.items.map((i) => ({
      ...i,
      price: i.product === "P-001" ? 48 : 128,
    })),
    currency: "CNY",
    depositPct: 30,
    eta: "2027-02-01",
    valid: "2027-01-01",
  });
  assert.equal(q.items.length, 2);
  assert.equal(q.balanceDue, "2027-02-08");
  assert.equal(q.items[0].spec, "500 mL • Ivory");
  await act("sales", "quote-submit", { id: q.id });
  await act("manager", "quote-decide", {
    id: q.id,
    approve: true,
    note: "approved",
  });
  await act("sales", "quote-publish", { id: q.id });
  const o = await act("buyer", "quote-accept", { id: q.id });
  assert.equal(o.total, 11200);
  assert.equal(o.balanceDue, q.balanceDue);
  assert(o.confirmedAt);
  await act("owner", "product-save", {
    ...p,
    spec: "Changed after order",
    safe: 600,
  });
  const detail = await request("buyer", "detail/orders/" + o.id);
  assert.equal(detail.items[0].spec, "500 mL • Ivory");
  assert.deepEqual(detail.timeline, []);
  assert(!JSON.stringify(detail).includes('"cost"'));
  assert(!JSON.stringify(detail).includes("approver"));
  await request("buyer2", "detail/orders/" + o.id, undefined, 404);
});

test("order detail exposes only this order's verified allocation and preserves actual receipt date", async () => {
  const o = (await request("owner", "data/orders")).find(
    (o) => o.total === 11200,
  );
  const r = await act("sales", "receipt-create", {
    transaction: "PARITY-RECEIPT",
    currency: "CNY",
    amount: 1000,
    receivedAt: "2026-11-01",
    note: "private bank information",
    allocations: [{ order: o.id, amount: 700 }],
  });
  assert.equal(
    (await request("buyer", "detail/orders/" + o.id)).payments.length,
    0,
  );
  await act("owner", "receipt-verify", { id: r.id });
  const d = await request("buyer", "detail/orders/" + o.id);
  assert.equal(d.payments[0].amount, 700);
  assert.equal(d.payments[0].receivedAt, "2026-11-01");
  assert(!JSON.stringify(d).includes("private bank information"));
  assert(!JSON.stringify(d).includes("PARITY-RECEIPT"));
  await act("owner", "receipt-reverse", {
    id: r.id,
    reason: "fictional correction",
  });
  assert.equal(
    (await request("buyer", "detail/orders/" + o.id)).payments.length,
    0,
  );
});

test("contract metadata, private upload, signing and version groups retain independent histories", async () => {
  const o = (await request("owner", "data/orders")).find(
    (o) => o.total === 11200,
  );
  const c = await act("sales", "contract-save", {
    order: o.id,
    name: "Test procurement contract",
    valid: "2027-12-31",
    terms: "Demo only",
  });
  assert.equal(c.version, 1);
  assert.equal(c.status, "draft");
  await act(
    "sales",
    "contract-sign",
    { id: c.id, signedAt: "2026-11-07" },
    400,
  );
  const body = {
    order: o.id,
    contract: c.id,
    name: "demo.pdf",
    content: await validPdf(),
  };
  const attached = await request("sales", "contracts", body, 201);
  assert.equal(attached.id, c.id);
  assert.equal(attached.version, 1);
  await act("sales", "contract-sign", { id: c.id, signedAt: "2026-11-07" });
  await request("sales", "contracts", body, 400);
  const revised = await act("sales", "contract-save", {
    order: o.id,
    name: c.name,
    valid: "2028-01-01",
    revisionOf: c.id,
  });
  assert.equal(revised.version, 2);
  assert.equal(revised.group, c.group);
  const other = await act("sales", "contract-save", {
    order: o.id,
    name: "Independent contract",
    valid: "2028-01-01",
  });
  assert.equal(other.version, 1);
  assert.notEqual(other.group, c.group);
  await request("buyer2", "detail/contracts/" + c.id, undefined, 404);
});

test("balance reminders use agreed payment due dates, and authorized search omits other customers", async () => {
  const o = (await request("owner", "data/orders")).find(
    (o) => o.total === 11200,
  );
  await client.query(
    "UPDATE records SET data=data || $1::jsonb WHERE kind='orders' AND id=$2",
    [JSON.stringify({ eta: "2020-01-01", balanceDue: "2099-01-01" }), o.id],
  );
  await act("owner", "scan", {});
  assert(
    !(await request("owner", "data/notifications")).some(
      (n) =>
        n.entity === o.id && !n.resolved && n.title.includes("Payment due"),
    ),
  );
  await client.query(
    "UPDATE records SET data=data || $1::jsonb WHERE kind='orders' AND id=$2",
    [JSON.stringify({ eta: "2099-01-01", balanceDue: "2020-01-01" }), o.id],
  );
  await act("owner", "scan", {});
  assert(
    (await request("owner", "data/notifications")).some(
      (n) =>
        n.entity === o.id && !n.resolved && n.title.includes("Payment due"),
    ),
  );
  assert.equal((await request("sales", "search?q=C-002")).length, 0);
  await request("buyer", "search?q=anything", undefined, 403);
  const productResults = await request("sales", "search?q=VT-TM500");
  assert(productResults.length);
  assert(!JSON.stringify(productResults).includes("cost"));
});

test("formal quote CSV is public-field only, scoped, and ordinary databases cannot reset", async () => {
  const q = (await request("owner", "data/quotes")).find(
    (q) => q.status === "accepted" && q.total === 11200,
  );
  assert(q);
  const response = await fetch(url + "quotes/" + q.id + "/items.csv", {
    headers: { Cookie: users.buyer.cookie },
  });
  assert.equal(response.status, 200);
  const csv = await response.text();
  assert(csv.includes("SKU") && csv.includes("规格"));
  assert(!/成本|cost|margin|approval/i.test(csv));
  const english = await (
    await fetch(url + "quotes/" + q.id + "/items.csv?lang=en", {
      headers: { Cookie: users.buyer.cookie },
    })
  ).text();
  assert(english.includes('"Specifications"'));
  for (const item of q.items) {
    const amounts = [
      item.qty,
      item.price,
      Number((item.qty * item.price).toFixed(2)),
      q.currency,
    ]
      .map((value) => '"' + value + '"')
      .join(",");
    assert(csv.includes(amounts) && english.includes(amounts));
  }
  await request("buyer2", "quotes/" + q.id + "/items.csv", undefined, 403);
  await request("owner", "reference/reset", {}, 403);
  const preview = await request(
    "owner",
    "imports/products/preview",
    { content: "sku,name,moq,price,cost\nLIMITED,Test,10,20,8" },
    201,
  );
  assert(preview.rows[0].errors.some((e) => e.column === "cost"));
});

test("catalogue USD follows reference FX while manual rates and saved quotations remain independent", async () => {
  const backup = (
    await client.query("SELECT id,data FROM records WHERE kind='rates'")
  ).rows;
  const put = async (r) =>
    client.query(
      "INSERT INTO records(kind,id,data) VALUES('rates',$1,$2) ON CONFLICT(kind,id) DO UPDATE SET data=excluded.data",
      [r.id, JSON.stringify(r)],
    );
  try {
    await client.query("DELETE FROM records WHERE kind='rates'");
    const date = new Date().toLocaleDateString("en-CA", {
      timeZone: "Asia/Shanghai",
    });
    await put({
      id: "PRICE-REF-1",
      base: "USD",
      quote: "CNY",
      rate: "7.5",
      date,
      source: "test reference",
      fetchedAt: "2026-01-01T00:00:00Z",
    });
    const p = await act("owner", "product-save", {
      sku: "PRICE-CHECK",
      name: "汇率测试",
      en: "FX test",
      category: "test",
      moq: 100,
      price: 48,
      usd: 99,
      cost: 30,
      lead: 10,
    });
    const get = async (who) =>
      (await request(who, "data/products")).find((x) => x.id === p.id);
    for (const role of ["owner", "manager", "sales", "buyer"]) {
      const row = await get(role);
      assert.equal(row.usd, 6.4);
      assert.equal(row.price, 48);
      assert.equal(row.pricingFx.id, "PRICE-REF-1");
      if (role !== "owner") assert(!("cost" in row));
    }
    const q = await act("sales", "quote-save", {
      customer: "C-001",
      currency: "USD",
      items: [{ product: p.id, qty: 100, price: 6.4 }],
      depositPct: 30,
      valid: "2099-01-01",
      eta: "2099-02-01",
    });
    assert.equal(q.items[0].listPrice, 6.4);
    await put({
      id: "PRICE-REF-2",
      base: "USD",
      quote: "CNY",
      rate: "8",
      date,
      source: "test reference",
      fetchedAt: "2026-02-01T00:00:00Z",
    });
    assert.equal((await get("buyer")).usd, 6);
    await request(null, "reference-rate", undefined, 401);
    for (const role of ["owner", "manager", "sales", "buyer"]) {
      const summary = await request(role, "reference-rate");
      assert.equal(summary.id, "PRICE-REF-2");
      assert.equal(summary.rate, "8");
      assert.equal(summary.simulated, false);
      assert.equal(summary.date, date);
      assert.equal(summary.error, undefined);
    }
    const saved = (await request("sales", "data/quotes")).find(
      (x) => x.id === q.id,
    );
    assert.equal(saved.fx.id, "PRICE-REF-1");
    assert.equal(saved.items[0].price, 6.4);
    const manual = await act("owner", "fx-manual", {
      rate: 9,
      date,
      reason: "only for a selected quotation",
    });
    assert.equal((await get("buyer")).usd, 6);
    const manualQ = await act("sales", "quote-save", {
      customer: "C-001",
      currency: "USD",
      items: [{ product: p.id, qty: 100, price: 5.33 }],
      depositPct: 30,
      valid: "2099-01-01",
      eta: "2099-02-01",
      fxId: manual.id,
    });
    assert.equal(manualQ.items[0].listPrice, 5.33);
    await request("buyer", "data/rates", undefined, 403);
    await client.query("DELETE FROM records WHERE kind='rates'");
    await put({ id: "INVALID", rate: "0", date, simulated: true });
    await put({
      id: "FUTURE",
      rate: "6",
      date: "2999-01-01",
      fetchedAt: "2999-01-01",
    });
    const unavailable = await request("buyer", "reference-rate");
    assert.equal(unavailable.id, null);
    assert.equal(unavailable.rate, null);
    assert.equal((await get("buyer")).usd, null);
    assert.equal((await get("buyer")).price, 48);
    await put({
      id: "OFFLINE",
      rate: "7.5",
      date: "2020-01-01",
      source: "SIMULATED",
      simulated: true,
    });
    const fallback = await get("buyer");
    assert.equal(fallback.usd, 6.4);
    assert.equal(fallback.pricingFx.simulated, true);
    assert.equal(fallback.pricingFx.stale, true);
    const demoSummary = await request("buyer", "reference-rate");
    assert.equal(demoSummary.id, "OFFLINE");
    assert.equal(demoSummary.simulated, true);
  } finally {
    await client.query("DELETE FROM records WHERE kind='rates'");
    for (const r of backup) await put(r.data);
  }
});

test("last successful FX drives new USD drafts after a failed lookup and stays locked through approval", async () => {
  const status = (
    await client.query(
      "SELECT data FROM records WHERE kind='settings' AND id='fx-status'",
    )
  ).rows[0]?.data;
  const rate = {
    id: "FX-750-STALE",
    rate: "6.25",
    base: "USD",
    quote: "CNY",
    source: "Fixture rate provider",
    date: "2020-01-01",
    fetchedAt: new Date().toISOString(),
  };
  const update = (kind, row) =>
    client.query(
      "INSERT INTO records(kind,id,data) VALUES($1,$2,$3) ON CONFLICT(kind,id) DO UPDATE SET data=excluded.data",
      [kind, row.id, JSON.stringify(row)],
    );
  let draft;
  try {
    await update("rates", rate);
    await update("settings", {
      id: "fx-status",
      rateId: rate.id,
      error: "offline fixture",
      successAt: rate.fetchedAt,
    });
    const summary = await request("sales", "reference-rate");
    assert.equal(summary.id, rate.id);
    assert.equal(summary.updateFailed, true);
    assert.equal(summary.stale, true);
    assert.equal(summary.simulated, false);
    assert(!JSON.stringify(summary).includes("offline fixture"));
    const product = (await request("sales", "data/products")).find(
      (p) => p.id === "P-002",
    );
    assert.equal(product.pricingFx.id, rate.id);
    draft = await act("sales", "quote-save", {
      customer: "C-001",
      currency: "USD",
      items: [{ product: product.id, qty: 50, price: product.usd }],
      depositPct: 30,
      valid: "2099-01-01",
      eta: "2099-02-01",
    });
    assert.equal(draft.fx.id, rate.id);
    const newer = { ...rate, id: "FX-750-NEW", rate: "7.25" };
    await update("rates", newer);
    await update("settings", {
      id: "fx-status",
      rateId: newer.id,
      error: null,
    });
    const submitted = await act("sales", "quote-submit", { id: draft.id });
    assert.equal(submitted.status, "pending");
    assert.equal(submitted.fx.id, rate.id);
    assert.equal(submitted.total, draft.total);
    assert.equal((await request("sales", "reference-rate")).id, newer.id);
  } finally {
    if (draft)
      await client.query("DELETE FROM records WHERE kind='quotes' AND id=$1", [
        draft.id,
      ]);
    await client.query(
      "DELETE FROM records WHERE kind='rates' AND id IN ('FX-750-STALE','FX-750-NEW')",
    );
    if (status) await update("settings", status);
    else
      await client.query(
        "DELETE FROM records WHERE kind='settings' AND id='fx-status'",
      );
  }
});

test("self registration creates isolated customers, rejects privilege injection and serializes duplicates", async () => {
  const body = {
    username: "self_buyer",
    password: "LocalCustomer2026!",
    name: "虚构联系人",
    company: "虚构注册公司",
    email: "buyer@registration.example",
  };
  await request(
    null,
    "register",
    { ...body, role: "owner", customer: "C001" },
    400,
  );
  await request(null, "register", { ...body, password: "short" }, 400);
  const responses = await Promise.all(
    [1, 2].map(() =>
      fetch(url + "register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    ),
  );
  assert.deepEqual(responses.map((r) => r.status).sort(), [201, 400]);
  const unavailable = await responses.find((r) => r.status === 400).json();
  assert.equal(unavailable.code, "username_unavailable");
  assert.equal(unavailable.field, "username");
  const staff = {
    username: body.username,
    name: "Reserved name",
    role: "sales",
    password: body.password,
  };
  assert.deepEqual(await request("owner", "users", staff, 400), unavailable);
  async function verify(username) {
    const message = (await request("owner", "data/mails")).find(
      (m) => m.recipient === username && m.subject.includes("Verify"),
    );
    const token = new URL(message.body).searchParams.get("verify");
    await request(null, "register/verify", { token }, 201);
    await request(null, "register/verify", { token }, 400);
  }
  await request(
    null,
    "login",
    { username: body.username, password: body.password },
    401,
  );
  await verify(body.username);
  assert.deepEqual(await request("owner", "users", staff, 400), unavailable);
  const r = await fetch(url + "login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: body.username, password: body.password }),
  });
  assert.equal(r.status, 201);
  users.self = {
    ...(await r.json()),
    cookie: r.headers.get("set-cookie").split(";")[0],
  };
  assert.equal(users.self.role, "customer");
  const customers = await request("self", "data/customers");
  assert.equal(customers.length, 1);
  assert.equal(customers[0].id, users.self.customer);
  assert.equal(customers[0].name, body.company);
  assert.deepEqual(await request("self", "data/orders"), []);
  await request("self", "users", undefined, 403);
  await request("self", "data/mails", undefined, 403);
  await request(null, "register", { ...body, username: "self_second" }, 201);
  await verify("self_second");
  const second = await request(
    null,
    "login",
    { username: "self_second", password: body.password },
    201,
  );
  assert.notEqual(second.customer, users.self.customer);
  const stored = (
    await client.query("SELECT password FROM users WHERE username=$1", [
      body.username,
    ])
  ).rows[0];
  assert.notEqual(stored.password, body.password);
});

test("recovery rejects expired and disabled credentials and concurrent reuse revokes sessions", async () => {
  const { digest } = await import("../dist/server/auth.js");
  const { randomBytes } = await import("node:crypto");
  async function tokenFor(expires) {
    const token = randomBytes(32).toString("hex");
    const record = {
      id: digest(token),
      user: users.self.id,
      expires,
      used: false,
    };
    await client.query(
      "INSERT INTO records(kind,id,data) VALUES('resets',$1,$2)",
      [record.id, record],
    );
    return token;
  }
  const expired = await tokenFor(Date.now() - 1000);
  await request(
    null,
    "password/reset",
    { token: expired, password: "Replacement2026!" },
    400,
  );
  const disabled = await tokenFor(Date.now() + 60000);
  await request(
    "owner",
    `users/${users.self.id}/active`,
    { active: false },
    201,
  );
  await request(
    null,
    "password/reset",
    { token: disabled, password: "Replacement2026!" },
    400,
  );
  await request(
    "owner",
    `users/${users.self.id}/active`,
    { active: true },
    201,
  );
  const r = await fetch(url + "login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: "self_buyer",
      password: "LocalCustomer2026!",
    }),
  });
  users.self = {
    ...(await r.json()),
    cookie: r.headers.get("set-cookie").split(";")[0],
  };
  const token = await tokenFor(Date.now() + 60000);
  const results = await Promise.all(
    [1, 2].map(() =>
      fetch(url + "password/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password: "Replacement2026!" }),
      }),
    ),
  );
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 400]);
  await request("self", "me", undefined, 401);
  await request(
    null,
    "password/reset",
    { token: disabled, password: "Replacement2026!" },
    400,
  );
  await request(
    null,
    "login",
    { username: "self_buyer", password: "LocalCustomer2026!" },
    401,
  );
  await request(
    null,
    "login",
    { username: "self_buyer", password: "Replacement2026!" },
    201,
  );
});

test("customer writes, portal fields and delegated approval enforce identity", async () => {
  await act(
    "sales",
    "follow-create",
    {
      customer: "C-001",
      entity: "C-002",
      kind: "customers",
      note: "fictional cross-client write",
      next: "2099-01-01",
    },
    403,
  );
  const company = (await request("buyer", "data/customers"))[0];
  for (const field of ["owner", "next", "tags", "tier"])
    assert(!Object.hasOwn(company, field));
  const q = await act("manager", "quote-save", {
    customer: "C-001",
    currency: "CNY",
    items: [{ product: "P-001", qty: 100, price: 48 }],
    depositPct: 30,
    valid: "2099-01-01",
    eta: "2099-02-01",
  });
  await act("sales", "quote-submit", { id: q.id });
  await act(
    "manager",
    "quote-decide",
    { id: q.id, approve: true, note: "created this" },
    403,
  );
});

test("cancellation, deposit reversal, stock reservations and allocation entries", async () => {
  async function sale() {
    const q = await act("sales", "quote-save", {
      customer: "C-001",
      currency: "CNY",
      items: [{ product: "P-001", qty: 100, price: 48 }],
      depositPct: 30,
      valid: "2099-01-01",
      eta: "2099-02-01",
    });
    await act("sales", "quote-submit", { id: q.id });
    for (const actor of (await request("owner", "detail/quotes/" + q.id))
      .approvers)
      await act(actor, "quote-decide", {
        id: q.id,
        approve: true,
        note: "approved",
      });
    await act("sales", "quote-publish", { id: q.id });
    return act("buyer", "quote-accept", { id: q.id });
  }
  const cancelled = await sale(),
    active = await sale();
  const payment = async (o) =>
    act("sales", "receipt-create", {
      transaction: randomUUID(),
      currency: "CNY",
      amount: 2000,
      allocations: [{ order: o.id, amount: 1440 }],
      note: "deposit",
    });
  const stale = await payment(cancelled);
  await act("manager", "order-cancel", { id: cancelled.id, reason: "cancel" });
  await act("owner", "receipt-verify", { id: stale.id }, 400);
  const r = await payment(active);
  await act("owner", "receipt-verify", { id: r.id });
  const extra = { id: r.id, order: active.id, amount: 50, key: randomUUID() };
  await act("owner", "receipt-allocate", extra);
  await act("owner", "receipt-allocate", { ...extra, amount: 51 }, 400);
  await act("manager", "order-release", { id: active.id });
  const batch = { id: active.id, product: "P-001", qty: 20, key: randomUUID() };
  await act("manager", "stock-reserve", batch);
  await act("manager", "stock-reserve", { ...batch, qty: 21 }, 400);
  await act("manager", "order-ship", {
    ...batch,
    key: randomUUID(),
    carrier: "fixture",
    tracking: "test",
  });
  await act("owner", "receipt-unallocate", {
    ...extra,
    key: randomUUID(),
    amount: 60,
    reason: "correct allocation",
  });
  await act("manager", "order-produce", { ...batch, key: randomUUID() }, 400);
  const current = await request("owner", "detail/orders/" + active.id);
  assert.equal(current.paid, 1430);
  assert.equal(current.released, false);
  assert.equal(current.items[0].shipped, 20);
  assert.equal(current.items[0].produced, 0);
  const reverse = {
    id: r.id,
    key: randomUUID(),
    reason: "Duplicated bank posting",
  };
  const [first, second] = await Promise.all([
    act("owner", "receipt-reverse", reverse),
    act("owner", "receipt-reverse", reverse),
  ]);
  assert.deepEqual(first, second);
  const cash = (await request("owner", "data/cashEntries")).filter(
    (e) => e.receipt === r.id,
  );
  assert.deepEqual(
    cash.map((e) => e.amount).sort((a, b) => a - b),
    [-2000, 2000],
  );
  await act(
    "owner",
    "receipt-reverse",
    { ...reverse, reason: "Different instruction" },
    400,
  );
  const entries = (await request("owner", "data/paymentEntries")).filter(
    (e) => e.receipt === r.id,
  );
  assert.equal(
    entries.reduce((sum, e) => sum + e.amount, 0),
    0,
  );
});

test("formal PDFs download in both languages and malformed signed files are rejected", async () => {
  const q = (await request("buyer", "data/quotes")).find(
    (q) => q.status === "accepted",
  );
  for (const lang of ["zh", "en"]) {
    const response = await fetch(
      url + "quotes/" + q.id + "/document.pdf?lang=" + lang,
      { headers: { Cookie: users.buyer.cookie } },
    );
    assert.equal(response.status, 200);
    assert(
      (await PDFDocument.load(await response.arrayBuffer())).getPageCount() > 0,
    );
  }
  await request(
    "sales",
    "contracts",
    {
      order: order.id,
      name: "invalid.pdf",
      content: Buffer.from("%PDF-audit").toString("base64"),
      status: "signed",
      signedAt: "2026-11-01",
    },
    400,
  );
  await request(
    "sales",
    "contracts",
    {
      order: order.id,
      name: "missing-date.pdf",
      content: await validPdf(),
      status: "signed",
    },
    400,
  );
  const signed = await request(
    "sales",
    "contracts",
    {
      order: order.id,
      name: "signed.pdf",
      content: await validPdf(),
      status: "signed",
      signedAt: "2026-11-01",
    },
    201,
  );
  assert.equal(signed.signedBy, "sales");
  assert.equal(signed.pages, 1);
  await act("manager", "product-listing", { id: "P-001", listed: false });
  assert(
    !(await request("buyer", "data/products")).some((p) => p.id === "P-001"),
  );
  await act(
    "buyer",
    "inquiry-create",
    { items: [{ product: "P-001", qty: 100 }], eta: "2099-01-01" },
    400,
  );
});

test("company invitations bind email and company and reject replay", async () => {
  const email = "colleague@audit.example";
  await request("sales", "invites", { customer: "C-002", email }, 403);
  await request("sales", "invites", { customer: "C-001", email }, 201);
  const messages = () => request("owner", "data/mails");
  const invitation = new URL(
    (await messages()).find((m) => m.recipient === email).body,
  ).searchParams.get("invite");
  const body = {
    username: "colleague",
    name: "Demo buyer",
    company: "Untrusted company",
    password: "Fictional12345!",
    email,
    invite: invitation,
  };
  await request(
    null,
    "register",
    { ...body, email: "other@audit.example" },
    400,
  );
  const digest = (await import("../dist/server/auth.js")).digest;
  const expire = (delta) =>
    client.query(
      "UPDATE records SET data=data || $1::jsonb WHERE kind='invites' AND id=$2",
      [JSON.stringify({ expires: Date.now() + delta }), digest(invitation)],
    );
  await expire(-1000);
  await request(null, "register", body, 400);
  await expire(86400000);
  await request(null, "register", body, 201);
  const token = new URL(
    (await messages()).find((m) => m.recipient === "colleague").body,
  ).searchParams.get("verify");
  await request(null, "register/verify", { token }, 201);
  const user = await request(
    null,
    "login",
    { username: body.username, password: body.password },
    201,
  );
  assert.equal(user.customer, "C-001");
  await request(null, "register", { ...body, username: "replayed" }, 400);
  assert(
    (await request("buyer", "data/notifications")).some(
      (n) => n.kind === "contracts",
    ),
  );
  assert(
    !(await request("buyer2", "data/notifications")).some(
      (n) => n.customer === "C-001",
    ),
  );
});

test("historical orders, opening stock and receivables reconcile under retries", async () => {
  async function post(kind, content) {
    const job = await request(
      "owner",
      "imports/" + kind + "/preview",
      { content },
      201,
    );
    assert(
      job.rows.every((r) => !r.errors.length),
      JSON.stringify(job.rows),
    );
    for (let i = 0; i < 2; i++)
      await request("owner", "imports/" + job.id + "/commit", {}, 201);
  }
  await post("openingStock", "sku,quantity,asOf\nTEST-IMPORT,250,2026-10-01");
  const cols =
    "externalId,customerExternalId,sku,qty,price,currency,confirmedAt,eta,balanceDue,depositPct,delivered";
  const values = "100,48,CNY,2026-10-01,2026-10-20,2026-10-27,30,100";
  await post(
    "orders",
    cols +
      "\nHIST-01,C-001,TEST-IMPORT," +
      values +
      "\nHIST-01,C-001,VT-TM500," +
      values,
  );
  await post(
    "openingAR",
    "orderExternalId,outstanding,asOf\nHIST-01,3360,2026-10-31",
  );
  const o = (await request("owner", "data/orders")).find(
    (o) => o.externalId === "HIST-01",
  );
  assert.equal(o.total, 9600);
  assert.equal(o.paid, 6240);
  assert.equal(o.items.length, 2);
  assert.equal(
    (await request("owner", "data/products")).find(
      (p) => p.sku === "TEST-IMPORT",
    ).stock,
    250,
  );
});

test("new teams exclude other owners and exported orders and attachments", async () => {
  await request(
    "owner",
    "users",
    {
      username: "manager_new",
      name: "Other team",
      role: "manager",
      team: "isolated",
      password: "FixturePass2026!",
    },
    201,
  );
  const resp = await fetch(url + "login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: "manager_new",
      password: "FixturePass2026!",
    }),
  });
  users.isolated = {
    ...(await resp.json()),
    cookie: resp.headers.get("set-cookie").split(";")[0],
  };
  for (const kind of ["customers", "orders", "quotes", "receipts", "contracts"])
    assert.deepEqual(await request("isolated", "data/" + kind), []);
  const file = (await request("owner", "data/contracts")).find((r) => r.bytes);
  assert.equal(
    (
      await fetch(url + "contracts/" + file.id + "/download", {
        headers: { Cookie: users.isolated.cookie },
      })
    ).status,
    403,
  );
  const csv = await (
    await fetch(url + "export/orders", {
      headers: { Cookie: users.isolated.cookie },
    })
  ).text();
  assert.equal(csv.trim().split("\n").length, 1);
  const otherCustomer = await act("isolated", "customer-save", {
    name: "另一团队样本",
    en: "Other team fixture",
    country: "CN",
    contact: "Sample",
    email: "second-team@fixture.example",
    address: "Fixture address",
    currency: "USD",
  });
  const otherOrder = {
    id: "REVIEW-TEAM-ORDER",
    customer: otherCustomer.id,
    currency: "USD",
    total: 48,
    paid: 0,
    status: "confirmed",
    items: [],
    createdBy: users.isolated.id,
  };
  await client.query(
    "INSERT INTO records(kind,id,data) VALUES('orders',$1,$2)",
    [otherOrder.id, JSON.stringify(otherOrder)],
  );
  try {
    const firstTeamOrder = (await request("manager", "data/orders"))[0];
    assert(firstTeamOrder);
    for (const [who, own, other] of [
      ["manager", firstTeamOrder.id, otherOrder.id],
      ["isolated", otherOrder.id, firstTeamOrder.id],
    ]) {
      const orders = await request(who, "data/orders");
      assert(orders.some((o) => o.id === own));
      assert(!orders.some((o) => o.id === other));
      assert(
        (await request(who, "search?q=" + own)).some((hit) => hit.id === own),
      );
      assert(
        !(await request(who, "search?q=" + other)).some(
          (hit) => hit.id === other,
        ),
      );
      assert.equal((await request(who, "detail/orders/" + own)).id, own);
      await request(who, "detail/orders/" + other, undefined, 404);
      const exported = await (
        await fetch(url + "export/orders", {
          headers: { Cookie: users[who].cookie },
        })
      ).text();
      assert(exported.includes(own));
      assert(!exported.includes(other));
    }
  } finally {
    await client.query(
      "DELETE FROM records WHERE (kind='orders' AND id=$1) OR (kind='customers' AND id=$2)",
      [otherOrder.id, otherCustomer.id],
    );
  }
});
test("long quotations paginate in Chinese and English", async () => {
  const { quotationPdf } = await import("../dist/server/quotation.js");
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const quote = {
    id: "MULTIPAGE",
    revision: 1,
    currency: "CNY",
    customerSnapshot: {
      name: "多页虚构客户".repeat(18),
      en: "Fictional buyer ".repeat(18),
    },
    items: Array.from({ length: 65 }, (_, i) => ({
      sku: "SKU-" + i,
      name: "虚构商品",
      en: "Sample product",
      spec: "测试规格 ".repeat(15),
      specEn: "Specifications ".repeat(10),
      qty: 100,
      price: 48,
      cost: 39876,
    })),
    total: 312000,
    taxNotes: "TAX-NOTE-END",
    note: "FINAL-CLAUSE",
    internal: "SECRET-APPROVAL",
  };
  for (const en of [false, true]) {
    const bytes = await quotationPdf(quote, en);
    const loading = getDocument({
      data: new Uint8Array(bytes),
      useSystemFonts: true,
    });
    const pdf = await loading.promise;
    assert(pdf.numPages > 1);
    let content = "";
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      content += (await page.getTextContent()).items
        .map((t) => t.str)
        .join(" ");
    }
    for (const expected of ["SKU-0", "SKU-64", "FINAL-CLAUSE", "TAX-NOTE-END"])
      assert(content.includes(expected));
    assert(!content.includes("39876") && !content.includes("SECRET-APPROVAL"));
    await loading.destroy();
  }
});

test("last available stock is reserved once and invalid split verification rolls back", async () => {
  async function sale() {
    const q = await act("sales", "quote-save", {
      customer: "C-001",
      currency: "CNY",
      items: [{ product: "P-002", qty: 50, price: 128 }],
      depositPct: 0,
      valid: "2099-01-01",
      eta: "2099-02-01",
    });
    const pending = await act("sales", "quote-submit", { id: q.id });
    for (const actor of pending.approvers)
      await act(actor, "quote-decide", {
        id: q.id,
        approve: true,
        note: "checked",
      });
    await act("sales", "quote-publish", { id: q.id });
    return act("buyer", "quote-accept", { id: q.id });
  }
  const [a, b] = [await sale(), await sale()];
  const p = (await request("owner", "data/products")).find(
    (p) => p.id === "P-002",
  );
  if (p.stock - p.reserved !== 50) {
    const adjust = await act("manager", "adjustment-create", {
      product: p.id,
      qty: 50 - (p.stock - p.reserved),
      reason: "fixture count",
    });
    await act("owner", "adjustment-approve", { id: adjust.id });
  }
  for (const o of [a, b]) await act("manager", "order-release", { id: o.id });
  const user = users.manager;
  const attempts = await Promise.all(
    [a, b].map((o) =>
      fetch(url + "actions/stock-reserve", {
        method: "POST",
        headers: {
          Cookie: user.cookie,
          "X-CSRF-Token": user.csrf,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          id: o.id,
          product: p.id,
          qty: 50,
          key: randomUUID(),
        }),
      }),
    ),
  );
  assert.deepEqual(attempts.map((r) => r.status).sort(), [201, 400]);
  const winner = attempts[0].ok ? a : b,
    loser = attempts[0].ok ? b : a;
  const r = await act("sales", "receipt-create", {
    transaction: randomUUID(),
    currency: "CNY",
    amount: 200,
    allocations: [
      { order: winner.id, amount: 100 },
      { order: loser.id, amount: 100 },
    ],
    note: "fixture",
  });
  await act("owner", "order-cancel", {
    id: loser.id,
    reason: "cancel before verification",
  });
  await act("owner", "receipt-verify", { id: r.id }, 400);
  assert.equal((await request("owner", "detail/orders/" + winner.id)).paid, 0);
  assert.equal(
    (await request("owner", "detail/receipts/" + r.id)).status,
    "pending",
  );
});
test("supplier allocation, freight approval, private documents and concurrent balances", async () => {
  const bill = async (invoice) =>
    act("owner", "bill-create", {
      company: "Demo Vendor",
      invoice,
      issued: "2026-01-01",
      due: "2026-02-01",
      amount: 100,
      currency: "USD",
    });
  const a = await bill("TEST-A"),
    b = await bill("TEST-B");
  const transfer = {
    reference: "TWO-BILLS",
    date: "2026-01-03",
    amount: 120,
    currency: "USD",
    company: "Demo Vendor",
    allocations: [
      { id: a.id, amount: 100 },
      { id: b.id, amount: 20 },
    ],
  };
  await act(
    "owner",
    "remittance-create",
    { ...transfer, currency: "CNY" },
    400,
  );
  await act(
    "owner",
    "remittance-create",
    { ...transfer, company: "Other fictional vendor" },
    400,
  );
  const duplicate = await act(
    "owner",
    "remittance-create",
    {
      ...transfer,
      allocations: [
        { id: a.id, amount: 50 },
        { id: a.id, amount: 20 },
      ],
    },
    400,
  );
  assert.equal(duplicate.field, "bill1");
  const excessive = await act(
    "owner",
    "remittance-create",
    {
      ...transfer,
      amount: 200,
      allocations: [
        { id: a.id, amount: 10 },
        { id: b.id, amount: 101 },
      ],
    },
    400,
  );
  assert.equal(excessive.field, "part1");
  const first = await act("owner", "remittance-create", transfer);
  assert.equal(
    (await act("owner", "remittance-create", transfer)).id,
    first.id,
  );
  await request("sales", "data/bills", undefined, 403);
  await act("owner", "trade-file", {
    kind: "bills",
    id: a.id,
    name: "fixture.pdf",
    content: await validPdf(),
  });
  await act("owner", "trade-grant", {
    id: users.sales.id,
    finance: true,
    freight: false,
  });
  assert.equal((await request("sales", "detail/bills/" + a.id)).id, a.id);
  assert(
    (await request("sales", "search?q=TEST-A")).some((r) => r.id === a.id),
  );
  const file = () =>
    fetch(url + "trade/bills/" + a.id + "/file", {
      headers: { Cookie: users.sales.cookie },
    });
  assert.equal((await file()).status, 200);
  const csv = await fetch(
    url + "export/bills?q=TEST-&status=" + encodeURIComponent("部分付款"),
    { headers: { Cookie: users.sales.cookie } },
  );
  assert.equal(csv.status, 200);
  const report = await csv.text();
  assert(report.includes("TEST-B") && !report.includes("TEST-A"));
  await act("owner", "trade-grant", {
    id: users.sales.id,
    finance: false,
    freight: false,
  });
  assert.equal((await file()).status, 403);
  await request("sales", "detail/bills/" + a.id, undefined, 403);
  assert(
    !(await request("sales", "search?q=TEST-A")).some((r) => r.id === a.id),
  );
  await act("owner", "trade-grant", {
    id: users.sales.id,
    finance: false,
    freight: true,
  });
  const f = await act("owner", "freight-save", {
    forwarder: "Demo Shipping",
    workNo: "TEST-WORK",
    handler: users.owner.id,
    etd: "2026-01-01",
    eta: "2026-01-10",
    amount: 90,
    currency: "USD",
  });
  assert.equal((await request("sales", "data/freights")).length, 0);
  await act(
    "sales",
    "trade-file",
    { id: f.id, kind: "freights", name: "test.pdf", content: await validPdf() },
    403,
  );
  const pay = (reference, amount, expected) =>
    act(
      "owner",
      "freight-pay",
      { id: f.id, currency: "USD", date: "2026-01-02", reference, amount },
      expected,
    );
  await pay("FIRST", 30, 400);
  assert.equal(
    (
      await act(
        "owner",
        "freight-approve",
        { id: f.id, expected: { ...f, amount: 20 } },
        400,
      )
    ).code,
    "freight_changed",
  );
  await act("owner", "freight-approve", { id: f.id, expected: f });
  await pay("FIRST", 30);
  const race = await Promise.allSettled([pay("LAST-A", 60), pay("LAST-B", 60)]);
  assert.equal(race.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal(
    (await request("owner", "data/freights")).find((r) => r.id === f.id).paid,
    90,
  );
  await act("owner", "trade-grant", {
    id: users.sales.id,
    finance: false,
    freight: false,
  });
});
test("supplier prepayments, later allocation, itemized freight and independent evidence", async () => {
  const company = "Fixture prepayment supplier";
  const base = {
    company,
    currency: "USD",
    date: "2026-12-05",
    reference: "ADV-690",
    amount: 175,
    allocations: [],
  };
  const remittance = await act("owner", "remittance-create", base);
  assert.equal(remittance.unallocated, 175);
  async function exportedTransfers(status) {
    const params = new URLSearchParams({ company, currency: "USD", status });
    const response = await fetch(url + "export/remittances?" + params, {
      headers: { Cookie: users.owner.cookie },
    });
    assert.equal(response.status, 200);
    return (await response.text()).split("\r\n").slice(1);
  }
  assert.equal((await exportedTransfers("unallocated")).length, 1);
  async function invoice(invoice, amount, currency = "USD") {
    return act("owner", "bill-create", {
      company,
      currency,
      invoice,
      amount,
      issued: base.date,
      due: base.date,
    });
  }
  const a = await invoice("ADV-A", 100),
    b = await invoice("ADV-B", 50),
    wrong = await invoice("ADV-CNY", 30, "CNY");
  const requestAllocation = {
    id: remittance.id,
    key: "ALLOC-SPLIT-690",
    allocations: [
      { id: a.id, amount: 100 },
      { id: b.id, amount: 50 },
    ],
  };
  await act("sales", "remittance-allocate", requestAllocation, 403);
  await act(
    "owner",
    "remittance-allocate",
    {
      ...requestAllocation,
      allocations: [
        { id: a.id, amount: 100 },
        { id: wrong.id, amount: 30 },
      ],
    },
    400,
  );
  assert.equal((await request("owner", "detail/bills/" + a.id)).paid, 0);
  for (const r of await Promise.all(
    [1, 2].map(() => act("owner", "remittance-allocate", requestAllocation)),
  ))
    assert.equal(r.unallocated, 25);
  await act(
    "owner",
    "remittance-allocate",
    { ...requestAllocation, allocations: [{ id: b.id, amount: 1 }] },
    400,
  );
  const other = await invoice("ADV-D", 30);
  const race = await Promise.allSettled(
    ["first", "second"].map((key) =>
      act("owner", "remittance-allocate", {
        id: remittance.id,
        key,
        allocations: [{ id: other.id, amount: 20 }],
      }),
    ),
  );
  assert.equal(race.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(
    (await request("owner", "detail/remittances/" + remittance.id)).unallocated,
    5,
  );
  assert.equal((await request("owner", "detail/bills/" + other.id)).paid, 20);
  const oldBill = await invoice("ADV-EXISTING", 100);
  const original = {
    ...base,
    reference: "PART-LEGACY-690",
    amount: 70,
    allocations: [{ id: oldBill.id, amount: 10 }],
  };
  const oldTransfer = await act("owner", "remittance-create", original);
  const sameInvoice = {
    id: oldTransfer.id,
    key: "SUPPLEMENT-690",
    allocations: [{ id: oldBill.id, amount: 30 }],
  };
  const supplemented = await act("owner", "remittance-allocate", sameInvoice);
  assert.equal(supplemented.unallocated, 30);
  assert.equal(
    (await act("owner", "remittance-create", original)).id,
    oldTransfer.id,
  );
  const secondWire = {
    ...base,
    reference: "PART-LEGACY-690-B",
    amount: 60,
    allocations: [{ id: oldBill.id, amount: 60 }],
  };
  const settledTransfer = await act("owner", "remittance-create", secondWire);
  const fullyApplied = await exportedTransfers("allocated");
  assert.equal(fullyApplied.length, 1);
  assert(fullyApplied[0].startsWith('"' + settledTransfer.id + '",'));
  assert.equal((await exportedTransfers("partial")).length, 2);
  assert.deepEqual(await exportedTransfers("unallocated"), []);
  assert.equal(
    (await request("owner", "detail/bills/" + oldBill.id)).paid,
    100,
  );
  await act(
    "owner",
    "remittance-allocate",
    {
      ...sameInvoice,
      key: "EXCESS-690",
      allocations: [{ id: oldBill.id, amount: 1 }],
    },
    400,
  );
  const one = await validPdf(),
    twoDoc = await PDFDocument.create();
  twoDoc.addPage();
  twoDoc.addPage();
  const two = Buffer.from(await twoDoc.save()).toString("base64");
  const upload = (name, content) =>
    act("owner", "trade-file", {
      kind: "remittances",
      id: remittance.id,
      name,
      content,
    });
  const first = await upload("first.pdf", one);
  // Migrate an existing single-file record lazily when the second file is uploaded.
  await client.query(
    "UPDATE records SET data=data-'attachments' WHERE kind=$1 AND id=$2",
    ["remittances", remittance.id],
  );
  const defaultDownload = () =>
    fetch(url + "trade/remittances/" + remittance.id + "/file", {
      headers: { Cookie: users.owner.cookie },
    });
  assert.equal(
    Buffer.from(await (await defaultDownload()).arrayBuffer()).toString(
      "base64",
    ),
    one,
  );
  const second = await upload("second.pdf", two);
  assert.equal(second.attachments.length, 2);
  assert.notEqual(second.attachment.id, first.attachment.id);
  assert.equal(
    Buffer.from(await (await defaultDownload()).arrayBuffer()).toString(
      "base64",
    ),
    two,
  );
  for (const [file, bytes] of [
    [first.attachment, one],
    [second.attachment, two],
  ]) {
    const path =
      "trade/remittances/" + remittance.id + "/file?fileId=" + file.id;
    const response = await fetch(url + path, {
      headers: { Cookie: users.owner.cookie },
    });
    assert.equal(response.status, 200);
    assert.equal(
      Buffer.from(await response.arrayBuffer()).toString("base64"),
      bytes,
    );
    await request("sales", path, undefined, 403);
  }
  await request(
    "owner",
    "trade/bills/" + a.id + "/file?fileId=" + first.attachment.id,
    undefined,
    404,
  );
  const freight = {
    handler: users.owner.id,
    forwarder: "Fixture forwarder",
    workNo: "F-690",
    etd: base.date,
    eta: base.date,
    currency: "USD",
    charges: { freight: 120, duty: 20, inspection: 5, port: 15 },
  };
  const f = await act("owner", "freight-save", freight);
  assert.equal(f.amount, 160);
  await act(
    "owner",
    "freight-save",
    { ...freight, id: f.id, amount: 170 },
    400,
  );
  await act(
    "owner",
    "freight-approve",
    { id: f.id, expected: { ...f, etd: "2020-12-05" } },
    400,
  );
  await act("owner", "freight-approve", { id: f.id, expected: f });
  await act("owner", "freight-save", { ...freight, id: f.id }, 400);
});
test("container costing through verified receipts, staged commission and sales workbook", async () => {
  await act("owner", "product-listing", { id: "P-001", listed: true });
  const q = await act("sales", "quote-save", {
    customer: "C-001",
    currency: "CNY",
    items: [{ product: "P-001", qty: 100, price: 48 }],
    depositPct: 30,
    valid: "2099-01-01",
    eta: "2099-03-01",
  });
  const payload = {
    id: q.id,
    product: "P-001",
    settings: {
      capacity: "67",
      port: "0",
      consolidation: "0",
      freight: "0",
      dutyBasis: "0",
      dutyRate: "0",
      profitPerContainer: "0",
    },
    line: {
      product: "",
      code: "",
      specs: "",
      length: "40",
      width: "30",
      height: "25",
      packing: "1",
      quantity: "100",
      supplierPrice: "8",
      currency: "USD",
      exchange: "6",
      tax: "0",
      dutyRate: "",
      consolidation: "",
      profit: "",
    },
    margin: "",
    usdRate: 6,
  };
  await act("sales", "container-apply", payload, 403);
  const tenCartons = {
    ...payload,
    usdRate: 7.1,
    line: {
      ...payload.line,
      quantity: "10",
      packing: "10",
      supplierPrice: "25.50",
    },
  };
  await act(
    "owner",
    "container-apply",
    { ...tenCartons, line: { ...tenCartons.line, quantity: "100" } },
    400,
  );
  const converted = await act("owner", "container-apply", tenCartons);
  assert.equal(converted.items[0].price, 18.11);
  assert.equal(converted.total, 1811);
  assert.equal(
    (
      await act(
        "owner",
        "container-apply",
        { ...payload, expected: { price: 1 } },
        400,
      )
    ).code,
    "quote_changed",
  );
  const priced = await act("owner", "container-apply", payload);
  assert.equal(priced.total, 4800);
  assert.equal(
    (await request("sales", "detail/quotes/" + q.id)).containerPricing,
    undefined,
  );
  for (const [actor, status] of [
    ["owner", 200],
    ["sales", 403],
    ["buyer", 403],
  ]) {
    const r = await fetch(url + "quotes/" + q.id + "/pricing/workbook", {
      headers: { Cookie: users[actor].cookie },
    });
    assert.equal(r.status, status);
    if (status === 200) {
      const { default: ExcelJS } = await import("exceljs");
      const book = new ExcelJS.Workbook();
      await book.xlsx.load(await r.arrayBuffer());
      assert.equal(
        book.getWorksheet("报价汇总").getCell("I6").value.result,
        4800,
      );
      assert.equal(
        book.getWorksheet("Pricing2").getCell("AC2").value.result,
        8,
      );
    }
  }
  await act("sales", "quote-submit", { id: q.id });
  await act("owner", "container-apply", payload, 400);
  const pending = await request("owner", "detail/quotes/" + q.id);
  for (const approver of pending.approvers)
    await act(
      Object.keys(users).find((k) => users[k].id === approver),
      "quote-decide",
      { id: q.id, approve: true, note: "fictional review" },
    );
  await act("sales", "quote-publish", { id: q.id });
  const [o, retry] = await Promise.all([
    act("buyer", "quote-accept", { id: q.id }),
    act("buyer", "quote-accept", { id: q.id }),
  ]);
  assert.equal(o.id, retry.id);
  const full = await act("sales", "order-identifiers", {
    id: o.id,
    poNumber: "TEST-PO-580",
    invoiceNumber: "TEST-INV-580",
  });
  assert.equal(full.piNumber, "PI-" + o.id);
  assert(
    (await request("sales", "search?q=TEST-INV-580")).some(
      (r) => r.id === o.id,
    ),
  );
  assert.equal(
    (
      await act(
        "owner",
        "commission-classify",
        {
          id: o.id,
          category: "custom",
          expected: { rate: 6, due: 288, payable: 0 },
        },
        400,
      )
    ).code,
    "commission_changed",
  );
  await act("owner", "commission-classify", {
    id: o.id,
    category: "custom",
    expected: { rate: 5, due: 240, payable: 0 },
  });
  const summary = async () =>
    (await request("owner", "data/commissionSummary")).find(
      (r) => r.id === o.id,
    );
  const receive = async (transaction, amount, collectionKind) => {
    const r = await act("sales", "receipt-create", {
      transaction,
      amount,
      currency: "CNY",
      allocations: [{ order: o.id, amount }],
      collectionKind,
      note: "fictional",
    });
    await act("owner", "receipt-verify", { id: r.id });
    return r;
  };
  const deposit = await receive("E2E-DEPOSIT", 1440, "deposit");
  assert.equal((await summary()).payable, 72);
  await act("owner", "commission-pay", {
    id: o.id,
    reference: "DEMO-PAYOUT",
    date: "2026-01-02",
    amount: 72,
  });
  await receive("E2E-PART", 1000, "balance");
  assert.equal((await summary()).payable, 0);
  await receive("E2E-LAST", 2360, "balance");
  assert.equal((await summary()).payable, 168);
  await act("owner", "receipt-reverse", {
    id: deposit.id,
    reason: "fictional reversal",
  });
  assert.equal((await summary()).overpaid, 72);
  const workspace = await request(
    "owner",
    "trade/workspace?section=commissions",
  );
  assert.deepEqual(
    workspace.commissionSummary.find((row) => row.id === o.id),
    await summary(),
  );
  assert.equal(workspace.bills, undefined);
  const financeView = await request("owner", "trade/workspace?section=finance");
  const [{ finance, freight }] = await request("owner", "data/tradeAccess");
  assert.deepEqual(financeView.tradeAccess, [{ finance, freight }]);
  assert.equal(financeView.commissionSummary, undefined);
  await request("owner", "trade/workspace?section=unknown", undefined, 400);
  const sales = (await summary()).salesperson;
  const download = await fetch(url + "sales-report.xlsx?sales=" + sales, {
    headers: { Cookie: users.owner.cookie },
  });
  assert.equal(download.status, 200);
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await download.arrayBuffer());
  const findRows = (name) =>
    workbook
      .getWorksheet(name)
      .getSheetValues()
      .filter((row) => row?.[2] === o.id);
  assert.equal(
    findRows("CNY 回款").reduce((sum, row) => sum + row[6], 0),
    3360,
  );
  assert.equal(findRows("CNY 提成")[0][9], 72);
  assert.equal(findRows("CNY 提成付款")[0][5], 72);
});
test("shared quotation pricing updates both products atomically and rejects stale or incomplete selections", async () => {
  const { pricingBasis, blankQuoteLine, quoteDefaults } =
    await import("../dist/server/container-pricing.js");
  for (const id of ["P-001", "P-002"])
    await act("owner", "product-listing", { id, listed: true });
  const q = await act("owner", "quote-save", {
    customer: "C-001",
    currency: "CNY",
    items: ["P-001", "P-002"].map((product) => ({
      product,
      qty: 1000,
      price: 20,
    })),
    depositPct: 30,
    valid: "2099-01-01",
    eta: "2099-02-01",
  });
  const settings = Object.fromEntries(
    Object.keys(quoteDefaults).map((k) => [k, "0"]),
  );
  Object.assign(settings, { capacity: "60", freight: "60" });
  const input = {
    id: q.id,
    settings,
    usdRate: 7,
    margin: "",
    basis: pricingBasis(q),
    lines: q.items.map((i) => ({
      product: i.product,
      line: {
        ...blankQuoteLine,
        length: "50",
        width: "50",
        height: "30",
        packing: "1",
        quantity: "1000",
        supplierPrice: "10",
      },
    })),
  };
  const stored = await act("owner", "container-apply", input);
  assert.equal(stored.total, 141120);
  assert.equal(stored.containerPricingHead.settings.freight, "60");
  for (const i of stored.items)
    assert.equal(stored.containerPricing[i.product].price.customerUnit, 10.08);
  assert.equal(
    (await act("owner", "container-apply", input, 400)).code,
    "quote_changed",
  );
  await act(
    "owner",
    "container-apply",
    { ...input, basis: pricingBasis(stored), lines: input.lines.slice(0, 1) },
    400,
  );
  assert.equal((await request("owner", "detail/quotes/" + q.id)).total, 141120);
  assert.equal(
    (await request("sales", "detail/quotes/" + q.id)).containerPricingHead,
    undefined,
  );
});
test("commission overview groups by salesperson and currency and enforces both customer and team scope", async () => {
  const { Store } = await import("../dist/server/db.js");
  const store = new Store(client);
  for (const [id, team, active] of [
    ["S700-zero", "default", true],
    ["S700-away", "other-team", true],
    ["S700-retired", "default", false],
  ]) {
    await client.query(
      "INSERT INTO users(id,username,name,role,password,team,active) VALUES($1,$1,$1,'sales','fixture',$2,$3)",
      [id, team, active],
    );
  }
  const customer = await store.put("customers", {
    id: "C700-local",
    owner: "sales",
  });
  const foreign = await store.put("customers", {
    id: "C700-foreign",
    owner: "S700-away",
  });
  const item = {
    product: "P700",
    name: "Fixture",
    qty: 2,
    price: 50,
    sku: "SKU700",
    cost: 1,
  };
  const source = {
    customer: customer.id,
    status: "confirmed",
    currency: "CNY",
    depositPct: 30,
    total: 100,
    owner: "S700-retired",
    items: [item],
    commissionCategory: "custom",
    commissionRate: 5,
  };
  const insertOrder = (id, override) =>
    store.put("orders", { ...source, id, ...override });
  await insertOrder("O700-paid", {});
  await insertOrder("O700-pending", {
    currency: "USD",
    commissionCategory: undefined,
  });
  await insertOrder("O700-cancelled", { status: "cancelled" });
  await insertOrder("O700-outside-person", { commissionOwner: "S700-away" });
  await insertOrder("O700-outside-customer", {
    commissionOwner: "sales",
    customer: foreign.id,
  });
  await insertOrder("O700-mine", { commissionOwner: "sales" });
  await store.put("receipts", {
    id: "R700",
    status: "verified",
    allocations: [{ order: "O700-paid", amount: 100 }],
  });
  await store.put("commissionPayouts", {
    id: "P700",
    order: "O700-paid",
    amount: 2,
    currency: "CNY",
    reference: "PAY700",
  });
  const path = "trade/workspace?section=commissions";
  const [owner, manager, sales] = await Promise.all(
    ["owner", "manager", "sales"].map((actor) => request(actor, path)),
  );
  await request("buyer", path, undefined, 403);
  const person = (view, id) => view.commissionPeople.find((p) => p.id === id);
  const retired = person(owner, "S700-retired");
  assert.equal(retired.active, false);
  assert.deepEqual(retired.totals, [
    {
      currency: "CNY",
      orderCount: 1,
      salesTotal: 100,
      collected: 100,
      due: 5,
      earned: 5,
      payable: 3,
      paid: 2,
      overpaid: 0,
      unclassifiedCount: 0,
    },
    {
      currency: "USD",
      orderCount: 1,
      salesTotal: 100,
      collected: 0,
      due: 0,
      earned: 0,
      payable: 0,
      paid: 0,
      overpaid: 0,
      unclassifiedCount: 1,
    },
  ]);
  assert.deepEqual(person(manager, "S700-zero").totals, []);
  assert.deepEqual(person(manager, "S700-retired"), retired);
  assert.ok(person(owner, "S700-away"));
  assert.equal(person(manager, "S700-away"), undefined);
  const ids = (view) =>
    view.commissionSummary
      .map((r) => r.id)
      .filter((id) => id.startsWith("O700-"));
  assert.equal(ids(owner).length, 6);
  assert.deepEqual(ids(sales), ["O700-mine"]);
  assert.deepEqual(
    sales.commissionPeople.map((p) => p.id),
    ["sales"],
  );
  assert.deepEqual(
    sales.tradeStaff.map((p) => p.id),
    ["sales"],
  );
  assert.ok(
    !ids(manager).includes("O700-outside-person") &&
      !ids(manager).includes("O700-outside-customer"),
  );
  const [visibleItem] = sales.commissionSummary.find(
    (r) => r.id === "O700-mine",
  ).items;
  assert.deepEqual(visibleItem, {
    product: "P700",
    name: "Fixture",
    sku: "SKU700",
    qty: 2,
    price: 50,
  });
});

test("staff catalogue matches the customer product list and leaves the employee session intact", async () => {
  const account = "staff710empty";
  await client.query(
    "INSERT INTO users(id,username,name,role,password) SELECT $1,$1,$1,'sales',password FROM users WHERE id='sales'",
    [account],
  );
  const login = await fetch(url + "login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: account, password: "VestaDemo2026!" }),
  });
  assert.equal(login.status, 201);
  users[account] = {
    ...(await login.json()),
    cookie: login.headers.get("set-cookie").split(";")[0],
  };
  assert.deepEqual(await request(account, "data/customers"), []);
  const hidden = "P710-unlisted",
    listed = "P710-listed";
  for (const id of [hidden, listed]) {
    await client.query(
      "INSERT INTO records(kind,id,data) VALUES ('products',$1,$2)",
      [
        id,
        {
          id,
          sku: id,
          name: id,
          listed: id === listed,
          price: 50,
          cost: 30,
          spec: "蓝色杯身。原售价USD 2/箱；起订量1箱、交期15天为演示默认值，可修改。",
          specEn:
            "Blue cup. Source price USD 2/box; MOQ and lead time are demo defaults.",
          moq: 1,
          lead: 15,
        },
      ],
    );
  }
  const image = await (
    await import("sharp")
  )
    .default({
      create: { width: 2, height: 2, channels: 3, background: "#135" },
    })
    .png()
    .toBuffer();
  for (const id of [hidden, listed])
    await request(
      "owner",
      "products/" + id + "/photo",
      { content: image.toString("base64") },
      201,
    );
  const real = await request("buyer", "data/products");
  const product = real.find((p) => p.id === listed);
  assert.equal(product.spec, "蓝色杯身。");
  assert.equal(product.specEn, "Blue cup.");
  assert.equal(product.termsConfirmed, false);
  for (const field of ["internalNotes", "moq", "lead"])
    assert.equal(field in product, false);
  const internalProduct = (await request("manager", "data/products")).find(
    (p) => p.id === listed,
  );
  assert.match(internalProduct.internalNotes, /原售价USD/);
  assert.equal(internalProduct.moq, 1);
  const realPhoto = await fetch(url + "products/" + listed + "/photo", {
    headers: { cookie: users.buyer.cookie },
  });
  assert.equal(realPhoto.status, 200);
  const bytes = Buffer.from(await realPhoto.arrayBuffer());
  for (const actor of ["owner", "manager", "sales", account]) {
    const catalogue = await request(actor, "portal-catalogue");
    assert.deepEqual(catalogue, real);
    assert(catalogue.some((p) => p.id === listed));
    assert(!catalogue.some((p) => p.id === hidden));
    assert(
      !catalogue.some(
        (p) => "cost" in p || "supplier" in p || "costHistory" in p,
      ),
    );
    assert.equal((await request(actor, "me")).id, users[actor].id);
    const photo = await fetch(url + "portal-catalogue/" + listed + "/photo", {
      headers: { cookie: users[actor].cookie },
    });
    assert.equal(photo.status, 200);
    assert.deepEqual(Buffer.from(await photo.arrayBuffer()), bytes);
    await request(
      actor,
      "portal-catalogue/" + hidden + "/photo",
      undefined,
      403,
    );
  }
  await request(null, "portal-catalogue", undefined, 401);
  await request("buyer", "portal-catalogue", undefined, 403);
  await client.query(
    "UPDATE records SET data=data || $1::jsonb WHERE kind='products' AND id=$2",
    [JSON.stringify({ customer: users.buyer.customer }), listed],
  );
  assert(
    !(await request("owner", "portal-catalogue")).some((p) => p.id === listed),
  );
  await request(
    "owner",
    "portal-catalogue/" + listed + "/photo",
    undefined,
    403,
  );
  await request("buyer2", "products/" + listed + "/photo", undefined, 403);
  assert.equal(
    (
      await fetch(url + "products/" + listed + "/photo", {
        headers: { cookie: users.buyer.cookie },
      })
    ).status,
    200,
  );
});

test("self-service password change retains only the current session and revokes recovery links", async () => {
  const username = "password_customer";
  const currentPassword = "OldCustomer2026!";
  const newPassword = "NewCustomer2026!";
  const { id } = await request(
    "owner",
    "users",
    {
      username,
      name: "Password fixture",
      role: "customer",
      customer: "C-001",
      password: currentPassword,
    },
    201,
  );
  for (const browser of ["primary", "secondary"]) {
    const session = await fetch(url + "login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password: currentPassword }),
    });
    assert.equal(session.status, 201);
    users[browser] = {
      ...(await session.json()),
      cookie: session.headers.get("set-cookie").split(";")[0],
    };
  }
  const { digest } = await import("../dist/server/auth.js");
  const token = "a".repeat(64);
  const reset = {
    id: digest(token),
    user: id,
    used: false,
    expires: Date.now() + 60000,
  };
  await client.query(
    "INSERT INTO records(kind,id,data) VALUES('resets',$1,$2)",
    [reset.id, reset],
  );
  const path = "password/change";
  const body = { currentPassword, newPassword, confirmPassword: newPassword };
  await request(null, path, body, 401);
  await request("primary", path, body, 403, false);
  for (const [changes, code] of [
    [{ currentPassword: "IncorrectPass2026!" }, "invalid_current_password"],
    [
      { newPassword: currentPassword, confirmPassword: currentPassword },
      "password_unchanged",
    ],
    [{ confirmPassword: undefined }, "password_confirmation_required"],
    [{ confirmPassword: newPassword + "x" }, "password_mismatch"],
    [{ newPassword: "short" }, "invalid_field"],
  ]) {
    assert.equal(
      (await request("primary", path, { ...body, ...changes }, 400)).code,
      code,
    );
  }
  await request("secondary", "me");
  const session = users.primary;
  const submitted = await Promise.all(
    [1, 2].map(() =>
      fetch(url + path, {
        method: "POST",
        headers: {
          Cookie: session.cookie,
          "Content-Type": "application/json",
          "X-CSRF-Token": session.csrf,
        },
        body: JSON.stringify(body),
      }),
    ),
  );
  assert.deepEqual(
    submitted.map((response) => response.status).sort(),
    [201, 400],
  );
  await request("primary", "me");
  await request("secondary", "me", undefined, 401);
  await request("owner", "me");
  await request(
    null,
    "password/reset",
    { token, password: "ResetCustomer2026!" },
    400,
  );
  await request(null, "login", { username, password: currentPassword }, 401);
  await request(null, "login", { username, password: newPassword }, 201);
});

test("remembered, browser-only and legacy login sessions have the matching expiry policy", async () => {
  const { digest } = await import("../dist/server/auth.js");
  for (const [rememberMe, lifetimeSeconds] of [
    [true, 30 * 24 * 3600],
    [false, 8 * 3600],
    [undefined, 8 * 3600],
  ]) {
    const response = await fetch(url + "login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "owner",
        password: "VestaDemo2026!",
        rememberMe,
      }),
    });
    assert.equal(response.status, 201);
    const cookie = response.headers.get("set-cookie");
    const [session, ...attributes] = cookie.split("; ");
    assert.ok(
      attributes.includes("HttpOnly") && attributes.includes("SameSite=Strict"),
    );
    assert.equal(
      attributes.some((attr) => attr.startsWith("Expires=")),
      rememberMe !== false,
    );
    assert.equal(
      attributes.find((attr) => attr.startsWith("Max-Age=")),
      rememberMe === false ? undefined : "Max-Age=" + lifetimeSeconds,
    );
    const {
      rows: [row],
    } = await client.query(
      "SELECT EXTRACT(EPOCH FROM expires - now()) AS remaining FROM sessions WHERE token=$1",
      [digest(session.slice("vesta_session=".length))],
    );
    assert.ok(Math.abs(Number(row.remaining) - lifetimeSeconds) < 5);
    users.expiry = { ...(await response.json()), cookie: session };
    await request("expiry", "logout", {}, 201);
    await request("expiry", "me", undefined, 401);
  }
});

test("only management can reset another member and revoke that member's sessions and recovery links", async () => {
  const member = {
    username: "reset_employee",
    role: "sales",
    name: "Reset fixture",
    password: "OriginalEmployee2026!",
  };
  const { id } = await request("owner", "users", member, 201);
  const path = "users/" + id + "/reset-password";
  const next = {
    newPassword: "EmployeeReplacement2026!",
    confirmPassword: "EmployeeReplacement2026!",
  };
  const session = await fetch(url + "login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: member.username,
      password: member.password,
      rememberMe: true,
    }),
  });
  assert.equal(session.status, 201);
  users.resetEmployee = {
    ...(await session.json()),
    cookie: session.headers.get("set-cookie").split(";")[0],
  };
  const { digest } = await import("../dist/server/auth.js");
  const token = "b".repeat(64);
  const link = {
    id: digest(token),
    user: id,
    used: false,
    expires: Date.now() + 60000,
  };
  await client.query(
    "INSERT INTO records(kind,id,data) VALUES('resets',$1,$2)",
    [link.id, link],
  );
  await request(null, path, next, 401);
  await request("owner", path, next, 403, false);
  for (const role of ["sales", "manager", "buyer"])
    await request(role, path, next, 403);
  assert.equal(
    (
      await request(
        "owner",
        "users/" + users.owner.id + "/reset-password",
        next,
        400,
      )
    ).code,
    "self_reset_denied",
  );
  const bad = await request(
    "owner",
    path,
    { ...next, confirmPassword: "DifferentPassword2026!" },
    400,
  );
  assert.equal(bad.code, "password_mismatch");
  assert.equal(bad.field, "confirmPassword");
  assert.equal(
    (await request("owner", path, { newPassword: next.newPassword }, 400)).code,
    "password_confirmation_required",
  );
  await request(
    "owner",
    path,
    { newPassword: "short", confirmPassword: "short" },
    400,
  );
  await request("resetEmployee", "me");
  assert.deepEqual(await request("owner", path, next, 201), { ok: true });
  await request("resetEmployee", "me", undefined, 401);
  await request("owner", "me");
  await request("buyer", "me");
  await request(
    null,
    "login",
    { username: member.username, password: member.password },
    401,
  );
  await request(
    null,
    "password/reset",
    { token, password: member.password },
    400,
  );
  await request(
    null,
    "login",
    { username: member.username, password: next.newPassword },
    201,
  );
  const audits = (
    await client.query(
      "SELECT data FROM records WHERE kind='audits' AND data->>'entity'=$1 AND data->>'action'='admin-password-reset'",
      [id],
    )
  ).rows;
  assert.equal(audits.length, 1);
  assert.equal(audits[0].data.actor, users.owner.id);
  assert.deepEqual(Object.keys(audits[0].data).sort(), [
    "action",
    "actor",
    "at",
    "entity",
    "id",
  ]);
  await request("owner", "users/" + id + "/active", { active: false }, 201);
  await request(
    "owner",
    path,
    { newPassword: member.password, confirmPassword: member.password },
    201,
  );
  await request(
    null,
    "login",
    { username: member.username, password: member.password },
    401,
  );
  assert.equal(
    (await request("owner", "users", member, 400)).code,
    "username_unavailable",
  );
});

test("expired reservations allow one concurrent creation for a normalized username", async () => {
  const name = "expired_reservation";
  const pending = {
    id: "expired-reservation",
    username: name,
    expires: Date.now() - 1000,
    used: false,
  };
  await client.query(
    "INSERT INTO records(kind,id,data) VALUES('registrations',$1,$2)",
    [pending.id, pending],
  );
  const attempts = await Promise.all(
    [name, " " + name + " "].map((username) =>
      fetch(url + "users", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: users.owner.cookie,
          "X-CSRF-Token": users.owner.csrf,
        },
        body: JSON.stringify({
          username,
          name: "Unique fixture",
          role: "sales",
          password: "NewEmployee2026!",
        }),
      }),
    ),
  );
  assert.deepEqual(attempts.map((r) => r.status).sort(), [201, 400]);
  assert.equal(
    (await attempts.find((r) => r.status === 400).json()).code,
    "username_unavailable",
  );
  assert.equal(
    (await client.query("SELECT id FROM users WHERE username=$1", [name]))
      .rowCount,
    1,
  );
});
