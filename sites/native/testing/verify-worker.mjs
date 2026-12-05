import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { PDFDocument } from "pdf-lib";

const filename = process.argv[2];
if (!filename)
  throw Error(
    "Usage: node sites/native/testing/verify-worker.mjs PATH_TO_COMPILED_WORKER",
  );
const require = createRequire(import.meta.url);
const paths = process.env.D1_TEST_MODULES
  ? [resolve(process.env.D1_TEST_MODULES, "..")]
  : undefined;
const { Miniflare } = require(require.resolve("miniflare", { paths }));
const origin = "https://vesta-workerd.example";
const pass = "Only-Fictional-Worker-Test-761!";
const sent = [];
const mf = new Miniflare({
  script: await readFile(filename, "utf8"),
  modules: true,
  compatibilityDate: "2026-05-01",
  compatibilityFlags: ["nodejs_compat"],
  host: "127.0.0.1",
  cf: false,
  d1Databases: ["DB"],
  r2Buckets: ["BUCKET"],
  logRequests: false,
  bindings: {
    VESTA_ADMIN_PASSWORD: pass,
    VESTA_ADMIN_EMAIL: "owner@example.test",
    VESTA_MAIL_FROM: "sender@example.test",
    VESTA_RESEND_API_KEY: "fictional-only",
  },
  // Only these simulated HTTPS services are reachable by the Worker during this test.
  outboundService: async (request) => {
    const url = new URL(request.url);
    if (url.origin === "https://api.resend.com" && url.pathname === "/emails") {
      sent.push(await request.json());
      return Response.json({ id: crypto.randomUUID() });
    }
    if (url.hostname === "api.frankfurter.dev") {
      const date =
        url.searchParams.get("date") || new Date().toISOString().slice(0, 10);
      return Response.json({ base: "USD", quote: "CNY", date, rate: 7 });
    }
    return new Response(null, { status: 503 });
  },
});
let count = 0;
const sessions = {};
async function api(role, path, body, expected = 200, raw = false) {
  if (process.env.VESTA_UAT_TRACE) console.log(role, path);
  const response = await mf.dispatchFetch(origin + "/api/v1/" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      origin,
      ...sessions[role],
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.status !== expected)
    throw Error(
      role +
        " " +
        path +
        " expected " +
        expected +
        ", received " +
        response.status +
        " " +
        (await response.text()).slice(0, 300),
    );
  count++;
  return raw ? response : response.json();
}
async function login(role, username) {
  const response = await api(
    null,
    "login",
    { username, password: pass },
    200,
    true,
  );
  sessions[role] = {
    cookie: response.headers.get("set-cookie").split(";")[0],
    "x-csrf-token": (await response.json()).csrf,
  };
  assert.equal(
    (await api(role, "me")).role,
    role === "other" ? "customer" : role,
  );
}
const act = (role, name, data, status = 201) =>
  api(role, "actions/" + name, data, status);
async function verifiedBuyer(role, username, contact, invite) {
  await api(
    null,
    "register",
    {
      username,
      password: pass,
      name: "Sample Contact",
      company: "Company " + username,
      email: contact,
      invite,
    },
    201,
  );
  const token = new URL(sent.at(-1).text).searchParams.get("verify");
  assert.ok(token);
  await api(null, "register/verify", { token });
  await login(role, username);
}
try {
  if (process.env.VESTA_UAT_TRACE) console.log("Starting local workerd");
  const database = await mf.getD1Database("DB");
  if (process.env.VESTA_UAT_TRACE) console.log("Applying migrations");
  const migrations = new URL("../drizzle/", import.meta.url);
  for (const file of (await readdir(migrations))
    .filter((f) => f.endsWith(".sql"))
    .sort())
    for (const sql of (await readFile(new URL(file, migrations), "utf8")).split(
      "--> statement-breakpoint",
    ))
      if (sql.trim()) await database.prepare(sql.trim()).run();
  const landing = await mf.dispatchFetch(origin + "/");
  assert.equal(landing.status, 200);
  const html = await landing.text();
  const js = html.match(/src="([^"]+\.js)"/)?.[1];
  assert.ok(js);
  assert.equal((await mf.dispatchFetch(origin + js)).status, 200);
  assert.equal((await api(null, "health")).database, "D1");
  await api(null, "data/customers", undefined, 401);
  await login("owner", "vesta_admin");
  for (const role of ["manager", "sales"]) {
    const result = await api(
      "owner",
      "users",
      {
        role,
        username: "test_" + role,
        name: role + " Sample",
        email: role + "@example.test",
        password: pass,
      },
      201,
    );
    assert.equal(result.notified, true);
    await login(role, "test_" + role);
  }
  const kinds = [
    "customers",
    "products",
    "inquiries",
    "quotes",
    "orders",
    "receipts",
    "paymentEntries",
    "cashEntries",
    "shipments",
    "contracts",
    "follows",
    "tasks",
    "ledger",
    "adjustments",
    "notifications",
    "settings",
    "mails",
    "audits",
    "tradeAccess",
  ];
  for (const k of kinds)
    assert.ok(Array.isArray(await api("owner", "data/" + k)));
  for (const path of [
    "sales-directory",
    "users",
    "customer-directory",
    "portal-catalogue",
    "reference-rate",
    "search?q=Sample",
  ])
    await api("owner", path);
  for (const section of [
    "settings",
    "customers",
    "tasks",
    "task-entry",
    "finance",
    "commissions",
  ])
    assert.ok(
      Array.isArray(
        (await api("owner", "trade/workspace?section=" + section)).tradeAccess,
      ),
    );
  console.log(
    "PASS homepage, JS, authorization and all owner workspace data requests",
    count,
  );
  const customer = await act("sales", "customer-save", {
    name: "Example buyer",
    en: "Example buyer",
    contact: "Fictional",
    country: "CN",
    email: "buyer@example.test",
    address: "Sample only",
    currency: "CNY",
  });
  const product = await act("owner", "product-save", {
    sku: "UAT-761",
    name: "测试样品",
    en: "Test product",
    category: "Fixture",
    moq: 1,
    price: 48,
    usd: 7,
    cost: 15,
    lead: 5,
    termsConfirmed: true,
    listed: true,
  });
  for (const role of ["manager", "sales"])
    assert.ok(!("cost" in (await api(role, "data/products"))[0]));
  await api("sales", "users", undefined, 403);
  await api("sales", "invites", {
    customer: customer.id,
    email: "buyer@example.test",
  });
  const invite = new URL(sent.at(-1).text).searchParams.get("invite");
  await verifiedBuyer("customer", "test_buyer", "buyer@example.test", invite);
  await verifiedBuyer("other", "other_buyer", "other@example.test");
  assert.deepEqual(
    (await api("customer", "data/customers")).map((x) => x.id),
    [customer.id],
  );
  for (const k of [
    "products",
    "inquiries",
    "quotes",
    "orders",
    "shipments",
    "contracts",
    "notifications",
  ])
    assert.ok(Array.isArray(await api("customer", "data/" + k)));
  await api("customer", "data/receipts", undefined, 403);
  const q = await act("sales", "quote-save", {
    customer: customer.id,
    currency: "CNY",
    items: [{ product: product.id, qty: 10, price: 48 }],
    depositPct: 30,
    valid: "2099-01-01",
    eta: "2099-02-01",
  });
  await act("sales", "quote-submit", { id: q.id });
  await act(
    "sales",
    "quote-decide",
    { id: q.id, approve: true, note: "Sample" },
    403,
  );
  await act("manager", "quote-decide", {
    id: q.id,
    approve: true,
    note: "Checked",
  });
  await act("sales", "quote-publish", { id: q.id });
  for (const lang of ["zh", "en"]) {
    const result = await api(
      "customer",
      "quotes/" + q.id + "/document.pdf?lang=" + lang,
      undefined,
      200,
      true,
    );
    assert.ok(
      (await PDFDocument.load(await result.arrayBuffer())).getPageCount() > 0,
    );
  }
  const csv = await api(
    "customer",
    "quotes/" + q.id + "/items.csv?lang=en",
    undefined,
    200,
    true,
  );
  assert.match(await csv.text(), /UAT-761/);
  await api("other", "quotes/" + q.id + "/document.pdf", undefined, 403);
  const orders = await Promise.all([
    act("customer", "quote-accept", { id: q.id }),
    act("customer", "quote-accept", { id: q.id }),
  ]);
  assert.equal(orders[0].id, orders[1].id);
  const order = orders[0];
  assert.equal(order.total, 480);
  assert.equal((await api("customer", "data/orders")).length, 1);
  assert.equal((await api("other", "data/orders")).length, 0);
  console.log(
    "PASS four roles, customer isolation, ordinary approval, PDF/CSV and concurrent order creation",
    count,
  );
  await act("manager", "order-release", { id: order.id }, 400);
  async function receive(ref, amount) {
    const r = await act("sales", "receipt-create", {
      transaction: ref,
      currency: "CNY",
      amount,
      allocations: [{ order: order.id, amount }],
      note: "Simulated",
    });
    await act("sales", "receipt-verify", { id: r.id }, 403);
    await act("owner", "receipt-verify", { id: r.id });
  }
  await receive("UAT-DEPOSIT", 144);
  await act("manager", "order-release", { id: order.id });
  const produce = {
    id: order.id,
    product: product.id,
    qty: 10,
    key: crypto.randomUUID(),
  };
  await Promise.all([
    act("manager", "order-produce", produce),
    act("manager", "order-produce", produce),
  ]);
  await act("manager", "order-ship", {
    id: order.id,
    product: product.id,
    qty: 10,
    key: crypto.randomUUID(),
    carrier: "Fixture",
    tracking: "TEST",
  });
  const deliveries = await api("manager", "data/shipments");
  assert.equal(deliveries.length, 1);
  await act("manager", "shipment-deliver", { id: deliveries[0].id });
  await receive("UAT-BALANCE", 336);
  assert.equal((await api("customer", "data/orders"))[0].status, "completed");
  const pdf = await PDFDocument.create();
  pdf.addPage();
  const bytes = Buffer.from(await pdf.save());
  const contract = await api(
    "sales",
    "contracts",
    { order: order.id, name: "Fixture", content: bytes.toString("base64") },
    201,
  );
  const download = await api(
    "customer",
    "contracts/" + contract.id + "/download",
    undefined,
    200,
    true,
  );
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), bytes);
  await api("other", "contracts/" + contract.id + "/download", undefined, 403);
  const workbook = await api(
    "owner",
    "sales-report.xlsx?sales=" + encodeURIComponent((await api("sales","me")).id),
    undefined,
    200,
    true,
  );
  const zip = Buffer.from(await workbook.arrayBuffer());
  assert.equal(zip.readUInt32LE(), 0x04034b50);
  assert.ok(zip.includes(Buffer.from("xl/workbook.xml")));
  console.log(
    "PASS receipts, production, shipment, settlement, R2 contract and sales XLSX",
    count,
  );
} finally {
  await mf.dispose();
}
