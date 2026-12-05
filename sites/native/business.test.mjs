import assert from "node:assert/strict";
import test from "node:test";
import { createRequire, Module } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeFile } from "node:fs/promises";
import { createTestDb } from "./testing/d1.mjs";

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL("../../", import.meta.url));
const esbuild = createRequire(require.resolve("vite"))("esbuild");
const source = await esbuild.build({
  stdin: { contents: [
    'export * from "./sites/native/business";', 'export * from "./sites/native/documents";',
    'export * from "./sites/native/quotation-pdf";', 'export * from "./sites/native/store.mjs";', 'export * from "./sites/native/mail";',
  ].join("\n"), resolveDir: root },
  bundle: true, write: false, platform: "node", format: "cjs", packages: "external",
  plugins: [{ name: "vesta-test-bindings", setup(build) {
    const adapters = { db: "store.mjs", auth: "auth-lib.mjs", mail: "mail.ts", "product-photo": "photo.ts" };
    build.onResolve({ filter: /^(?:\.\.?\/|@nestjs\/common$|cloudflare:workers$|exceljs$)/ }, args => {
      if (args.path === "cloudflare:workers") return { path: args.path, namespace: "worker-test-env" };
      if (args.path === "exceljs") return { path: require.resolve("exceljs/dist/exceljs.min.js"), external: true };
      if (args.path === "@nestjs/common") return { path: path.join(root, "sites/native/errors.mjs") };
      const target = path.resolve(args.resolveDir, args.path);
      for (const [name, file] of Object.entries(adapters))
        if (target === path.join(root, "server", name)) return { path: path.join(root, "sites/native", file) };
    });
    build.onLoad({ filter: /.*/, namespace: "worker-test-env" }, () => ({ contents: "export const env = {};" }));
  } }],
});

test("独立业务发件箱原子领取、有限重试及幂等自动恢复", async t => {
  const { db, close } = await createTestDb();
  t.after(close);
  const { enqueueMail, deliverNativeMail, retryNativeMail, read } = compiled.exports;
  const env = { VESTA_RESEND_API_KEY: "fixture-key", VESTA_MAIL_FROM: "sender@example.test" };
  const owner = { id:"fixture-owner", role:"owner" };
  const run = fn => withDatabase(db,fn);
  const get = id => run(() => read(store => store.get("mails",id)));
  const patch = (id,changes) => run(() => transaction(async store => store.put("mails",{...await store.get("mails",id),...changes})));
  const enqueue = (config = env, sensitive = false) => run(() => transaction(store =>
    enqueueMail(store,"fixture-person","customer@example.test","Fixture","fictional-only-message",sensitive,config)));
  const disabled = await enqueue({});
  assert.equal(disabled.status,"failed");
  assert.equal((await enqueue(env,true)).body.includes("fictional-only"),false);
  await assert.rejects(run(() => retryNativeMail(owner,{id:disabled.id},{})), e => e.status===503);
  await assert.rejects(run(() => retryNativeMail({role:"sales"},{id:disabled.id},env)), e => e.status===403);
  await run(() => retryNativeMail(owner,{id:disabled.id},env));
  const messages = [];
  const send = async (url,init) => {
    assert.equal(url,"https://api.resend.com/emails");
    const payload=JSON.parse(init.body);
    assert.deepEqual(payload,{from:env.VESTA_MAIL_FROM,to:["customer@example.test"],subject:"Fixture",text:"fictional-only-message"});
    messages.push(init.headers["idempotency-key"]);
    return messages.length===1 ? new Response("",{status:429,headers:{"Retry-After":"120"}}) : Response.json({id:"fictional-accepted"});
  };
  await Promise.all([1,2].map(() => run(() => deliverNativeMail(env,send))));
  assert.deepEqual(messages,[disabled.id]);
  const deferred=await get(disabled.id);
  assert.equal(deferred.status,"queued");
  assert.ok(deferred.nextAttempt>Date.now()+110_000);
  await patch(disabled.id,{nextAttempt:0});
  await Promise.all([1,2].map(() => run(() => deliverNativeMail(env,send))));
  assert.deepEqual(messages,[disabled.id,disabled.id]);
  assert.equal((await get(disabled.id)).status,"sent");
  await assert.rejects(run(() => retryNativeMail(owner,{id:disabled.id},env)),e => e.status===400);
  const lost=await enqueue();
  let uncertainAttempts=0;
  const unavailable=async () => {uncertainAttempts++; throw Error("simulated loss");};
  for(let i=0;i<4;i++){
    await patch(lost.id,{nextAttempt:0});
    await run(() => deliverNativeMail(env,unavailable));
  }
  assert.equal(uncertainAttempts,4);
  assert.equal((await get(lost.id)).status,"failed");
  await patch(lost.id,{firstAttemptAt:Date.now()-24*3600_000});
  await assert.rejects(run(() => retryNativeMail(owner,{id:lost.id},env)),e => e.status===400);
});
const compiled = new Module(path.join(root, "sites/native/business.test.cjs"));
compiled.paths = require.resolve.paths("zod");
compiled._compile(source.outputFiles[0].text, compiled.id);
const { quotationPdf, handleBusiness, handleDocuments, transaction, withDatabase } = compiled.exports;
const product = { id:"p-1", sku:"EXAMPLE-01", name:"虚构商品", en:"Sample product", spec:"中文规格", specEn:"Sample specification", qty:100, price:48, cost:39876 };
const quote = {
  id:"QT-EXAMPLE", customer:"c1", revision:2, currency:"CNY", status:"approved", published:true,
  customerSnapshot:{ name:"虚构客户", en:"Fictional buyer" }, items:[product], total:4800,
  taxNotes:"TAX-NOTE-END", note:"FINAL-CLAUSE", internal:"INTERNAL-APPROVAL",
};

test("双语正式报价逐页保留冻结字段与中文文本，内控字段不进入 PDF", async () => {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const cMapUrl = path.dirname(require.resolve("pdfjs-dist/package.json")) + "/cmaps/";
  for (const english of [false, true]) {
    const items = Array.from({length:50}, (_, i) => ({ ...product, sku:"SKU-" + i, spec:"中文规格 ".repeat(15), specEn:"Sample specification ".repeat(8) }));
    const bytes = await quotationPdf({ ...quote, items }, english);
    if (process.env.VESTA_PDF_QA) await writeFile(path.join(process.env.VESTA_PDF_QA, english ? "en.pdf" : "zh.pdf"), bytes);
    const task = getDocument({ data:bytes, cMapUrl, cMapPacked:true, useSystemFonts:true });
    try {
      const doc = await task.promise;
      assert.ok(doc.numPages > 1);
      let content = "";
      for (let p=1; p<=doc.numPages; p++) {
        const page = await doc.getPage(p);
        content += (await page.getTextContent()).items.map(x => x.str).join(" ");
      }
      for (const expected of [english ? "Quotation" : "报价单",english ? "Fictional buyer" : "虚构客户",
        english ? "Sample product" : "虚构商品","SKU-0","SKU-49","TAX-NOTE-END","FINAL-CLAUSE"])
        assert.ok(content.includes(expected), expected);
      assert.doesNotMatch(content,/39876|INTERNAL-APPROVAL/);
    } finally { await task.destroy(); }
  }
});

test("原生业务路由在隔离 D1 执行角色投影、业务写入、两阶段导入与导出", async t => {
  const { db, close } = await createTestDb();
  t.after(close);
  const owner = { id:"a", name:"Test owner", role:"owner", team:"a", csrf:"fixture-csrf" };
  const customer = { id:"b", name:"Test buyer", role:"customer", customer:"c1", csrf:"buyer-csrf" };
  const pathUrl = suffix => "https://workspace.example/api/v1/" + suffix;
  async function route(user, suffix, payload, csrf = user.csrf) {
    const url = new URL(pathUrl(suffix));
    const request = new Request(url, payload === undefined ? {} : { method:"POST",
      headers:{origin:url.origin, "x-csrf-token":csrf, "content-type":"application/json"}, body:JSON.stringify(payload) });
    return withDatabase(db, async () => (await handleBusiness(request, {DB:db}, user, url)) ||
      await handleDocuments(request, {DB:db}, user, url));
  }
  await withDatabase(db, () => transaction(async store => {
    await store.put("customers",{id:"c1",name:"Fictional buyer",owner:"a"});
    await store.put("customers",{id:"c2",name:"Another buyer",owner:"a"});
    await store.put("products",product);
    await store.put("quotes",quote);
    await store.put("quotes",{ ...quote, id:"QT-PRIVATE",customer:"c2" });
    await store.put("orders",{ ...quote, id:"SO-EXAMPLE", status:"confirmed", depositPct:30, paid:0 });
  }));
  const visible = await (await route(customer,"data/quotes")).json();
  assert.deepEqual(visible.map(x => x.id),["QT-EXAMPLE"]);
  assert.equal(visible[0].items[0].cost,undefined);
  await assert.rejects(route(customer,"quotes/QT-PRIVATE/document.pdf"), e => e.status===403);
  await assert.rejects(route(customer,"trade/workspace?section=finance"), e => e.status===403);
  await assert.rejects(route(customer,"templates/products"), e => e.status===403);
  await assert.rejects(route(owner,"actions/product-listing",{id:"p-1",listed:false},"incorrect"), e => e.status===403);
  assert.equal((await route(owner,"actions/product-listing",{id:"p-1",listed:false})).status,201);
  assert.deepEqual(await (await route(customer,"data/products")).json(),[]);
  const table = await (await route(customer,"quotes/QT-EXAMPLE/items.csv?lang=en")).text();
  assert.match(table,/Sample specification/);
  assert.doesNotMatch(table,/39876/);
  const template = await (await route(owner,"templates/products")).text();
  const preview = await (await route(owner,"imports/products/preview",{content:template})).json();
  assert.ok(preview.id);
  assert.equal((await route(owner,"imports/"+preview.id+"/commit",{})).status,201);
  assert.match(await (await route(owner,"export/products")).text(), /DEMO-NEW/);
  assert.equal((await route(owner,"reference-rate")).status,200);
  const finance = await (await route(owner,"trade/workspace?section=finance")).json();
  assert.equal(finance.tradeAccess[0].finance,true);
  assert.deepEqual(finance.bills,[]);
  const salesReport = await route(owner,"sales-report.xlsx?sales=a");
  assert.equal(new Uint8Array(await salesReport.arrayBuffer()).slice(0,2).toString(),"80,75");
});

test("D1 四角色从报价审批到收款、履约及冲正，并发重试不重复入账", async t => {
  const { db, close } = await createTestDb();
  t.after(close);
  const users = Object.fromEntries(["owner","manager","sales","customer"].map(role => [role, {
    id:role, username:role, name:"Fixture "+role, role, team:"one", csrf:"fixture-"+role,
    customer:role==="customer" ? "c1" : null,
  }]));
  await withDatabase(db, () => transaction(async store => {
    for (const user of Object.values(users)) await store.client.query(
      "INSERT INTO users(id,username,name,role,customer,password,team,email) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
      [user.id,user.username,user.name,user.role,user.customer,"test-digest",user.team,user.role+"@example.test"]);
    await store.put("customers",{id:"c1",name:"虚构客户",country:"CN",owner:"sales"});
    await store.put("products",{...product,cost:20,moq:1,stock:0,reserved:0,unit:"件"});
    await store.put("settings",{id:"rules",orderDays:3,quoteDays:3,customerActive:30,customerProspect:7,
      escalationDays:2,approvalHours:24,riskAmount:100000,discount:0.9,margin:0.2,depositPct:30});
  }));
  const act = async (role, action, body) => {
    const url = new URL("https://example.test/api/v1/actions/"+action);
    const request = new Request(url,{method:"POST",headers:{"x-csrf-token":users[role].csrf},body:JSON.stringify(body)});
    return withDatabase(db,async () => (await handleBusiness(request,{DB:db},users[role],url)).json());
  };
  const q = await act("sales","quote-save",{customer:"c1",currency:"CNY",items:[{product:"p-1",qty:100,price:48}],
    depositPct:30,valid:"2099-01-01",eta:"2099-02-01"});
  await act("sales","quote-submit",{id:q.id});
  await assert.rejects(act("sales","quote-decide",{id:q.id,approve:true,note:"fixture"}), e => e.status===403);
  await act("manager","quote-decide",{id:q.id,approve:true,note:"fixture"});
  await act("sales","quote-publish",{id:q.id});
  const accepted = await Promise.all([1,2].map(() => act("customer","quote-accept",{id:q.id})));
  assert.equal(accepted[0].id,accepted[1].id);
  const order = accepted[0].id;
  await assert.rejects(act("manager","order-release",{id:order}), e => e.status===400);
  const receipt = await act("sales","receipt-create",{transaction:"fixture-deposit",currency:"CNY",amount:1440,
    allocations:[{order,amount:1440}],note:"fictional deposit"});
  await assert.rejects(act("sales","receipt-verify",{id:receipt.id}), e => e.status===403);
  await Promise.all([1,2].map(() => act("owner","receipt-verify",{id:receipt.id})));
  await act("manager","order-release",{id:order});
  const batch = {id:order,product:"p-1",qty:100,key:crypto.randomUUID()};
  await Promise.all([1,2].map(() => act("manager","order-produce",batch)));
  await act("manager","order-ship",{...batch,key:crypto.randomUUID(),carrier:"Fixture",tracking:"TEST-01"});
  const [shipment] = await withDatabase(db,() => compiled.exports.read(store => store.all("shipments")));
  await act("manager","shipment-deliver",{id:shipment.id});
  const balance = await act("owner","receipt-create",{transaction:"fixture-balance",currency:"CNY",amount:3360,
    allocations:[{order,amount:3360}],note:"fictional balance"});
  await act("owner","receipt-verify",{id:balance.id});
  const get = (kind,id) => withDatabase(db,() => compiled.exports.read(store => store.get(kind,id)));
  assert.equal((await get("orders",order)).status,"completed");
  assert.equal((await get("orders",order)).paid,4800);
  assert.equal((await get("products","p-1")).stock,0);
  assert.equal((await get("products","p-1")).reserved,0);
  await act("owner","receipt-reverse",{id:balance.id,reason:"fixture reversal"});
  assert.equal((await get("orders",order)).paid,1440);
});
