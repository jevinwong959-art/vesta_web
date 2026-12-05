import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, readdir } from "node:fs/promises";
import { resolve, join } from "node:path";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { chromium } from "playwright-core";
import { PDFDocument } from "pdf-lib";
import { SMTPServer } from "smtp-server";
import { startDatabase } from "../scripts/database.mjs";

async function navigate(page, name) {
  const salesTab = ["询价申请", "报价管理"].includes(name) ? name : undefined;
  const pageName = salesTab ? "询价与报价" : name;
  const nav = page.locator("#workspace-navigation");
  const target = nav.getByRole("button", { name: pageName, exact: true });
  if (!(await target.isVisible())) {
    const group = nav.locator(".workspace-nav-group").filter({
      has: page.getByRole("button", {
        name: pageName,
        exact: true,
        includeHidden: true,
      }),
    });
    await group.locator(".group-toggle").click();
  }
  await target.click();
  if (salesTab)
    await page.getByRole("tab", { name: salesTab, exact: true }).click();
}

async function verifyCataloguePreview(staff, originalPage, expectedSkus = []) {
  const button = (scope, name) =>
    scope.getByRole("button", { name, exact: true });
  await navigate(staff, originalPage);
  const entry = button(staff.locator(".top-actions"), "客户门户");
  assert.equal(
    await entry.evaluate((el) => el.previousElementSibling?.textContent),
    "使用指引",
  );
  const session = async () =>
    (await staff.context().cookies()).find((c) => c.name === "vesta_session")
      ?.value;
  const originalSession = await session();
  const catalogue = staff.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/v1/portal-catalogue",
  );
  await entry.click();
  assert.equal((await catalogue).status(), 200);
  await staff.getByRole("heading", { name: "产品目录", exact: true }).waitFor();
  for (const name of ["我的订单", "询价与报价", "加入需求清单", "联系资料"])
    assert.equal(await button(staff, name).count(), 0);
  assert.equal(
    await staff.getByRole("combobox", { name: "预览客户" }).count(),
    0,
  );
  assert.equal(await staff.locator(".portal-account").count(), 0);
  const cards = staff.locator(".product-card");
  if (expectedSkus.length) await cards.first().waitFor();
  else await staff.getByText("暂无可选产品", { exact: true }).waitFor();
  assert.deepEqual(
    await cards.locator(".product-art span").allTextContents(),
    expectedSkus,
  );
  if (expectedSkus.length) {
    const search = staff.getByRole("textbox", { name: "搜索产品" });
    await search.fill("NO-SUCH-FIXTURE-SKU");
    await staff.getByText("没有匹配的产品", { exact: true }).waitFor();
    await button(staff, "清除筛选").click();
    await button(staff, "杯具").click();
    assert.equal(
      await button(staff, "杯具").getAttribute("aria-pressed"),
      "true",
    );
    await search.fill("UAT-CUP");
    const product = cards.filter({ hasText: "UAT-CUP" });
    await button(product, "产品资料").click();
    const details = staff.getByRole("dialog");
    await details.getByText("UAT-CUP", { exact: false }).first().waitFor();
    assert.equal(await button(details, "发起询价").count(), 0);
    await button(details, "关闭").first().click();
  }
  await button(staff, "返回工作台").click();
  await staff
    .locator(".breadcrumb")
    .getByText(originalPage, { exact: true })
    .waitFor();
  assert(originalSession && (await session()) === originalSession);
}

async function fillSupplierBill(
  dialog,
  { company, invoice, issued, due, currency, amount },
) {
  for (const [name, value] of Object.entries({
    company,
    invoice,
    issued,
    due,
    amount,
  })) {
    await dialog.locator('input[name="' + name + '"]').fill(value);
  }
  await dialog
    .getByRole("combobox", { name: "币种", exact: true })
    .selectOption(currency);
}

async function supplierCsv(page) {
  const href = await page
    .getByRole("link", { name: "导出 CSV", exact: true })
    .getAttribute("href");
  const response = await page.request.get(new URL(href, page.url()).href);
  assert.equal(response.status(), 200);
  assert.match(response.headers()["content-type"], /text\/csv/);
  return (await response.text()).trim().split(/\r?\n/);
}

async function verifySupplierAdvance(owner, root) {
  const button = (scope, name) =>
    scope.getByRole("button", { name, exact: true });
  const tab = (name) => owner.getByRole("tab", { name, exact: true });
  const company = "UAT Advance Supplier";
  await navigate(owner, "供应商应付");
  await tab("汇款记录").click();
  await button(owner, "新增汇款分摊").click();
  const remitDialog = owner.getByRole("dialog", { name: "登记汇款" });
  await remitDialog.getByLabel("收款公司").fill(company);
  await remitDialog.getByLabel("付款参考号").fill("UAT-ADV-690");
  await remitDialog.getByLabel("付款日期").fill("2026-12-05");
  await remitDialog.getByLabel("币种").selectOption("USD");
  await remitDialog.getByLabel("金额", { exact: true }).fill("175");
  await button(remitDialog, "保存").click();
  await remitDialog.waitFor({ state: "hidden" });
  await tab("供应商账单").click();
  for (const [invoice, amount, currency] of [
    ["ADV-INV-1", "100", "USD"],
    ["ADV-INV-2", "50", "USD"],
    ["ADV-CNY-1", "600", "CNY"],
  ]) {
    await button(owner, "新增供应商账单").click();
    const dialog = owner.getByRole("dialog", { name: "新增供应商账单" });
    await fillSupplierBill(dialog, {
      company,
      invoice,
      issued: "2026-12-05",
      due: "2026-12-15",
      currency,
      amount,
    });
    await button(dialog, "保存").click();
    await dialog.waitFor({ state: "hidden" });
    await owner.getByLabel("选择账单 " + invoice).waitFor();
  }
  await ledgerAmount(owner, "账单总额", "CNY", 600);
  await ledgerAmount(owner, "账单总额", "USD", 275);
  await owner.locator("summary").filter({ hasText: "供应商往来余额" }).click();
  await button(owner, company + " · USD").click();
  await ledgerAmount(owner, "账单总额", "USD", 150);
  await tab("汇款记录").click();
  await ledgerAmount(owner, "未分配余额", "USD", 175);
  const identifier = button(owner, company + " · UAT-ADV-690");
  await identifier.click();
  const record = owner.locator(".supplier-record-detail");
  await button(record, "分摊剩余汇款").click();
  const allocate = owner.getByRole("dialog", { name: "分摊剩余汇款" });
  await button(allocate, "添加分摊行").click();
  for (const [i, id, amount] of [
    [1, "ADV-INV-1", "100"],
    [2, "ADV-INV-2", "50"],
  ]) {
    const select = allocate.getByLabel("分摊账单 " + i);
    assert.equal(
      await select.locator("option").filter({ hasText: "ADV-CNY-1" }).count(),
      0,
    );
    await select.selectOption(
      await select
        .locator("option")
        .filter({ hasText: id })
        .getAttribute("value"),
    );
    await allocate.getByLabel("分摊金额 " + i).fill(amount);
  }
  await button(allocate, "保存").click();
  await allocate.waitFor({ state: "hidden" });
  await ledgerAmount(owner, "已分配金额", "USD", 150);
  await ledgerAmount(owner, "未分配余额", "USD", 25);
  if (!(await record.isVisible())) await identifier.click();
  for (const [invoice, amount] of [
    ["ADV-INV-1", "100.00"],
    ["ADV-INV-2", "50.00"],
  ]) {
    await record
      .locator(".finance-allocations dl > div")
      .filter({ hasText: invoice })
      .getByText("USD " + amount, { exact: true })
      .waitFor();
  }
  for (const filename of ["advance-order.pdf", "bank-receipt.pdf"]) {
    const pdf = await PDFDocument.create();
    pdf.addPage();
    pdf.setTitle(filename);
    const buffer = Buffer.from(await pdf.save());
    await record
      .locator('input[type="file"]')
      .setInputFiles({ name: filename, mimeType: "application/pdf", buffer });
    const link = record.getByRole("link", { name: filename });
    await link.waitFor();
    const response = await owner.request.get(
      new URL(await link.getAttribute("href"), owner.url()).href,
    );
    assert.equal(response.status(), 200);
    assert.deepEqual(await response.body(), buffer);
  }
  assert.equal(await record.getByRole("link").count(), 2);
  const query = owner.getByRole("searchbox", {
    name: "搜索收款方或付款参考号",
  });
  await query.fill("UAT-ADV-690");
  await owner.getByLabel("分配状态", { exact: true }).selectOption("allocated");
  assert.equal((await supplierCsv(owner)).length, 1);
  await owner.getByLabel("分配状态", { exact: true }).selectOption("partial");
  const lines = await supplierCsv(owner);
  assert.equal(lines.length, 2);
  assert.match(lines[1], /UAT-ADV-690/);
  assert.match(lines[1], /ADV-INV-1/);
  assert.match(lines[1], /ADV-INV-2/);
  await captureLedger(owner, root, "supplier-remittances");
}

async function ledgerAmount(page, label, currency, expected) {
  const metric = page
    .locator(".ledger-metric")
    .filter({ has: page.getByText(label, { exact: true }) });
  const expectedText = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(expected);
  const amount = metric
    .locator(".ledger-amount")
    .filter({ has: page.getByText(currency, { exact: true }) });
  await amount.getByText(expectedText, { exact: true }).waitFor();
}

async function captureLedger(page, root, name) {
  const original = page.viewportSize();
  try {
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        name + " overflows at " + width,
      );
      await page.screenshot({ path: join(root, name + "-" + width + ".png") });
    }
  } finally {
    await page.setViewportSize(original);
  }
}

async function reconcileCards(p) {
  let n = 0;
  const nav = (s) => navigate(p, s);
  const num = (t) => Number(t.replace(/[^0-9.-]/g, "")) || 0;
  const cells = async (s) =>
    s
      .locator("tbody tr")
      .evaluateAll((tr) =>
        tr.map((r) =>
          Array.from(r.querySelectorAll("td"), (c) => c.textContent),
        ),
      );
  for (const curr of ["CNY", "USD"]) {
    await p.getByLabel("统计币种").selectOption(curr);
    for (let i = 0; i < 4; i++) {
      const card = p.locator(".crm-stat").nth(i),
        v = num(await card.locator("strong").innerText());
      await card.click();
      const box = p
        .locator("section.card")
        .filter({ has: p.getByRole("button", { name: "收起", exact: true }) });
      const rr = await cells(box);
      assert(
        Math.abs(
          v - (i === 3 ? rr.length : rr.reduce((s, r) => s + num(r[1]), 0)),
        ) < 0.01,
      );
      n++;
      await box.getByRole("button", { name: "收起", exact: true }).click();
    }
  }
  for (let i = 0; i < 6; i++) {
    const card = p.locator(".stage-flow button").nth(i),
      v = num(await card.locator("strong").innerText());
    await card.click();
    const actual = await p.locator("main tbody tr").count();
    assert.equal(actual, v, "stage " + i);
    n++;
    await nav("经营总览");
  }
  for (const s of [
    "询价申请",
    "报价管理",
    "订单履约",
    "库存台账",
    "合同档案",
    "我的待办",
    "客户管理",
  ]) {
    await nav(s);
    if (s === "我的待办")
      await p
        .locator(".tabs")
        .getByRole("button", { name: "待处理", exact: true })
        .click();
    for (const card of await p.locator(".crm-stat").all()) {
      const val = await card.locator("strong").innerText(),
        title = await card.locator(".stat-label").innerText();
      await card.click();
      if (s === "客户管理") {
        assert.equal(await p.locator("main tbody tr").count(), num(val));
        n++;
        continue;
      }
      const dialog = p.getByRole("dialog");
      await dialog.waitFor();
      const rr = await cells(dialog);
      if (title.includes("实物 / 预留")) {
        const [physical, reserved] = val.split("/").map(num);
        assert.equal(
          physical,
          rr.reduce((s, r) => s + num(r[1]), 0),
        );
        assert.equal(
          reserved,
          rr.reduce((s, r) => s + num(r[2]), 0),
        );
      } else assert.equal(num(val), rr.length, title);
      n++;
      await dialog.press("Escape");
    }
  }
  assert.equal(n, 35);
}

test(
  "operating installation, four-role browser workflow, SMTP and isolated restore",
  { timeout: 180000 },
  async () => {
    const cluster = await startDatabase();
    const clusterUrl = new URL(
      process.env.DATABASE_URL ||
        "postgresql://vesta:vesta_local_only@127.0.0.1:55432/vesta",
    );
    const database = "vesta_uat_" + process.pid;
    clusterUrl.pathname = "/postgres";
    const admin = new pg.Client({ connectionString: clusterUrl.href });
    await admin.connect();
    await mkdir(".local/verification", { recursive: true });
    const root = await mkdtemp(resolve(".local/verification/release-"));
    const origin = "http://127.0.0.1:3198",
      password = "VestaTestAccount2026!";
    const delivered = [];
    let refuseMail = false;
    const smtp = new SMTPServer({
      secure: false,
      disabledCommands: ["AUTH", "STARTTLS"],
      authOptional: true,
      onData(stream, session, cb) {
        let content = "";
        stream.on("data", (b) => (content += b.toString()));
        stream.on("end", () => {
          if (refuseMail) return cb(new Error("Temporary fixture outage"));
          delivered.push({
            to: session.envelope.rcptTo.map((x) => x.address),
            content,
          });
          cb();
        });
      },
    });
    let api,
      browser,
      db,
      target,
      logs = "";
    try {
      await new Promise((ok, err) => {
        smtp.once("error", err);
        smtp.listen(0, "127.0.0.1", ok);
      });
      for (const name of [database, database + "_restore"])
        await admin.query('CREATE DATABASE "' + name + '"');
      clusterUrl.pathname = "/" + database;
      const env = {
        ...process.env,
        DATABASE_URL: clusterUrl.href,
        UPLOAD_DIR: join(root, "uploads"),
        BACKUP_DIR: join(root, "backup"),
        PORT: "3198",
        SITE_ORIGIN: origin,
        VESTA_MODE: "operations",
        FX_AUTO: "true",
        VESTA_DEMO_SEED: "false",
        LOCAL_HTTPS_PFX: "",
        SMTP_URL: "smtp://127.0.0.1:" + smtp.server.address().port,
        MAIL_FROM: "office@fixture.example",
        VESTA_ADMIN_USERNAME: "director",
        VESTA_ADMIN_EMAIL: "director@fixture.example",
        VESTA_ADMIN_PASSWORD: password,
      };
      const ops = (args, overrides = {}) =>
        promisify(execFile)(
          process.execPath,
          ["scripts/operations.mjs", ...args],
          { env: { ...env, ...overrides }, windowsHide: true },
        );
      await ops(["init"]);
      await assert.rejects(ops(["init"]));
      db = new pg.Client({ connectionString: env.DATABASE_URL });
      await db.connect();
      api = spawn(process.execPath, ["dist/server/main.js"], {
        env,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
      });
      api.stdout.on("data", (d) => (logs += d));
      api.stderr.on("data", (d) => (logs += d));
      for (let i = 0; i < 300; i++) {
        try {
          if ((await fetch(origin + "/api/v1/health")).ok) break;
        } catch {}
        if (i === 299) throw Error(logs);
        await new Promise((r) => setTimeout(r, 100));
      }
      browser = await chromium.launch({
        channel: process.env.CHROMIUM_PATH ? undefined : "msedge",
        executablePath: process.env.CHROMIUM_PATH,
      });
      const page = async () => {
        const ctx = await browser.newContext({
          viewport: { width: 1550, height: 960 },
        });
        const p = await ctx.newPage();
        p.setDefaultTimeout(7000);
        await p.goto(origin);
        return p;
      };
      const button = (p, name) => p.getByRole("button", { name, exact: true });
      const refresh = async (p) => {
        await button(p, "刷新").click();
        await p.waitForFunction(
          () => !document.querySelector('button[aria-label="刷新"]')?.disabled,
        );
      };
      const nav = navigate;
      const login = async (p, user, credential = password) => {
        await p.locator('input[autocomplete="username"]').fill(user);
        await p.locator("input[type=password]").fill(credential);
        await p.locator(".login-submit").click();
        await p.locator(".workspace").waitFor();
      };
      const save = async (p) => {
        await p
          .getByRole("button", {
            name: /^(确认保存 \/ Save|保存草稿|Save draft)$/,
          })
          .click();
        await p
          .locator(".modal form, .quote-editor form")
          .waitFor({ state: "hidden" });
      };
      const owner = await page();
      const accountInput = owner.getByLabel("账号", { exact: true });
      const loginPassword = owner.getByLabel("密码", { exact: true });
      await accountInput.focus();
      await owner.keyboard.press("Tab");
      assert(
        await loginPassword.evaluate(
          (input) => input === document.activeElement,
        ),
      );
      await owner.keyboard.press("Shift+Tab");
      assert(
        await accountInput.evaluate(
          (input) => input === document.activeElement,
        ),
      );
      await loginPassword.fill(password);
      await owner.getByRole("button", { name: /显示密码/ }).click();
      assert.equal(await loginPassword.getAttribute("type"), "text");
      assert.equal(await loginPassword.inputValue(), password);
      await owner.getByRole("button", { name: /隐藏密码/ }).click();
      assert.equal(await loginPassword.getAttribute("type"), "password");
      const overviewRequests = [];
      const captureTradeRequest = (request) =>
        overviewRequests.push(new URL(request.url()).pathname);
      owner.on("request", captureTradeRequest);
      await login(owner, "director");
      await owner
        .locator("nav")
        .getByRole("button", { name: "资金与结算", exact: true })
        .waitFor();
      owner.off("request", captureTradeRequest);
      assert(overviewRequests.includes("/api/v1/data/tradeAccess"));
      assert(!overviewRequests.includes("/api/v1/trade/workspace"));
      await nav(owner, "销售提成");
      await owner.getByRole("heading", { name: "销售人员业绩" }).waitFor();
      assert.equal(await owner.locator(".commission-record").count(), 0);
      assert.equal(await owner.locator(".trade-panel form").count(), 0);
      await verifyCataloguePreview(owner, "销售提成");
      await nav(owner, "客户管理");
      await owner
        .getByRole("button", { name: "快速录入", exact: true })
        .click();
      const quick = owner.getByRole("dialog", { name: "文字／语音快速录入" });
      await quick.getByLabel("录入内容").fill("测试任务 2099-03-04");
      await quick.getByRole("button", { name: "生成草稿" }).click();
      assert.equal(
        await owner.evaluate(() => document.activeElement.name),
        "title",
      );
      assert.equal(
        await quick.getByLabel("截止日期").inputValue(),
        "2099-03-04",
      );
      await quick.getByRole("button", { name: "取消草稿" }).click();
      assert.equal(
        await owner.evaluate(() => document.activeElement.tagName),
        "TEXTAREA",
      );
      const taskCount = () =>
        owner.evaluate(
          async () => (await (await fetch("/api/v1/data/tasks")).json()).length,
        );
      assert.equal(await taskCount(), 0);
      // Drive the browser's recognition result and denial paths with fictional input.
      await owner.evaluate(() => {
        window.SpeechRecognition = class {
          start() {
            this.onresult({ results: [[{ transcript: "语音验收任务" }]] });
            this.onend();
          }
          stop() {}
          abort() {}
        };
      });
      await quick.getByRole("button", { name: "语音输入" }).click();
      assert.match(
        await quick.getByLabel("录入内容").inputValue(),
        /语音验收任务/,
      );
      await quick.getByRole("button", { name: "生成草稿" }).click();
      await quick.getByLabel("任务标题").fill("已核对的虚构任务");
      await quick.getByLabel("截止日期").fill("2099-03-04");
      await quick.getByRole("button", { name: "确认提交" }).click();
      await quick.getByText("已保存", { exact: true }).waitFor();
      assert.equal(
        await owner.evaluate(() => document.activeElement.tagName),
        "TEXTAREA",
      );
      assert.equal(await taskCount(), 1);
      await owner.evaluate(() => {
        window.SpeechRecognition = class {
          start() {
            this.onerror();
            this.onend();
          }
          stop() {}
          abort() {}
        };
      });
      await quick.getByRole("button", { name: "语音输入" }).click();
      await quick.getByText("未取得语音，可继续输入文字。").waitFor();
      await quick.getByLabel("录入内容").fill("明天文字录入任务");
      await quick.getByRole("button", { name: "生成草稿" }).click();
      await quick.getByRole("button", { name: "确认提交" }).click();
      await quick.getByText("已保存", { exact: true }).waitFor();
      assert.equal(await taskCount(), 2);
      await quick
        .getByRole("button", { name: "关闭", exact: true })
        .first()
        .click();
      await nav(owner, "我的待办");
      await owner.getByLabel("搜索任务").fill("已核对的虚构任务");
      assert.equal(await owner.locator(".task-record").count(), 1);
      await nav(owner, "供应商应付");
      await owner.getByText("还没有供应商账单。").waitFor();
      const initialBill = {
        company: "Fictional UAT Vendor",
        invoice: "FIXTURE-INV-580",
        issued: "2026-01-01",
        due: "2025-12-31",
        currency: "USD",
        amount: "80",
      };
      await button(owner, "新增供应商账单").click();
      const billForm = owner.getByRole("dialog", { name: "新增供应商账单" });
      await fillSupplierBill(billForm, initialBill);
      await button(billForm, "保存").click();
      await billForm.getByText("到期日不能早于开票日期。").waitFor();
      assert.equal(await owner.getByRole("alert").count(), 1);
      assert.equal(
        await owner.evaluate(() => document.activeElement.name),
        "due",
      );
      assert.equal(
        await billForm.getByLabel("到期日").getAttribute("aria-invalid"),
        "true",
      );
      await button(billForm, "取消").click();
      await button(owner, "EN").click();
      await owner
        .getByRole("button", {
          name: /add supplier bill|new supplier bill|add bill|new bill/i,
        })
        .click();
      const english = owner.getByRole("dialog");
      for (const [name, value] of Object.entries(initialBill)) {
        const field = english.locator('[name="' + name + '"]');
        if (name === "currency") await field.selectOption(value);
        else await field.fill(value);
      }
      await button(english, "Save").click();
      await english
        .getByText("The due date must be on or after the invoice date.")
        .waitFor();
      await button(english, "Cancel").click();
      await button(owner, "中文").click();
      for (const [invoice, amount] of [
        ["FIXTURE-INV-580", "80"],
        ["FIXTURE-INV-660", "45"],
      ]) {
        await button(owner, "新增供应商账单").click();
        await fillSupplierBill(billForm, {
          ...initialBill,
          invoice,
          amount,
          due: "2026-02-01",
        });
        await button(billForm, "保存").click();
        await billForm.waitFor({ state: "hidden" });
        await owner.getByLabel("选择账单 " + invoice).waitFor();
      }
      await ledgerAmount(owner, "账单总额", "USD", 125);
      const financeSearch = owner.getByRole("searchbox", {
        name: "搜索供应商或发票号",
      });
      await financeSearch.fill("NO-MATCH-610");
      await owner.getByText("没有符合筛选条件的记录。").waitFor();
      assert.equal((await supplierCsv(owner)).length, 1);
      await owner.getByRole("tab", { name: "汇款记录" }).click();
      await owner.getByRole("tab", { name: "供应商账单" }).click();
      assert.equal(await financeSearch.inputValue(), "NO-MATCH-610");
      await button(owner, "清除筛选").press("Enter");
      assert(await financeSearch.evaluate((e) => e === document.activeElement));
      await financeSearch.fill("FIXTURE-INV-580");
      await owner.getByLabel("付款状态", { exact: true }).selectOption("未付");
      const billExport = await supplierCsv(owner);
      assert.equal(billExport.length, 2);
      assert.match(billExport[1], /FIXTURE-INV-580/);
      await financeSearch.fill("");
      await owner.getByLabel("选择账单 FIXTURE-INV-580").check();
      await owner.getByLabel("选择账单 FIXTURE-INV-660").check();
      if (process.env.VESTA_UI_CAPTURE)
        await owner.screenshot({ path: join(root, "supplier.png") });
      await button(owner, "登记汇款").click();
      const remit = owner.getByRole("dialog", { name: "登记汇款" });
      assert.equal(
        await remit.getByLabel("收款公司").inputValue(),
        "Fictional UAT Vendor",
      );
      assert.equal(await remit.getByLabel("币种").inputValue(), "USD");
      assert.deepEqual(
        (
          await remit
            .locator('input[name^="part"]')
            .evaluateAll((inputs) => inputs.map((i) => i.value))
        ).sort(),
        ["45.00", "80.00"],
      );
      assert.equal(
        await remit.getByLabel("金额", { exact: true }).inputValue(),
        "125.00",
      );
      await remit.getByLabel("币种").selectOption("CNY");
      await remit.getByText("该收款方没有此币种的待付账单。").waitFor();
      await remit.getByLabel("币种").selectOption("USD");
      await remit.getByRole("button", { name: "移除末行" }).click();
      const chosen = await remit
        .getByLabel("分摊账单 1")
        .locator("option")
        .filter({ hasText: "FIXTURE-INV-580" })
        .getAttribute("value");
      await remit.getByLabel("分摊账单 1").selectOption(chosen);
      await remit.getByLabel("金额", { exact: true }).fill("100");
      await remit.getByLabel("分摊金额 1").fill("81");
      await remit.getByText("分摊金额超过此账单的待付余额。").waitFor();
      await remit.getByLabel("分摊金额 1").fill("60");
      await remit.getByText("USD 40.00", { exact: true }).waitFor();
      await remit.getByLabel("付款参考号").fill("UAT-660-REMIT");
      await remit.getByLabel("付款日期").fill("2026-02-01");
      await remit.getByLabel("金额", { exact: true }).fill("60");
      await remit.getByRole("button", { name: "保存", exact: true }).click();
      await remit.waitFor({ state: "hidden" });
      await button(owner, "全局检索").click();
      await owner.getByLabel("全局搜索").fill("FIXTURE-INV-580");
      await button(owner, "搜索").click();
      await owner
        .locator("tr")
        .filter({ hasText: "FIXTURE-INV-580" })
        .getByRole("button", { name: "查看" })
        .click();
      await owner
        .locator(".supplier-record")
        .filter({ hasText: "FIXTURE-INV-580" })
        .getByText(/20\.00/)
        .waitFor();
      await nav(owner, "海运费");
      const financeGroup = owner.locator(".workspace-nav-group").filter({
        has: owner.getByRole("button", { name: "资金与结算", exact: true }),
      });
      await financeGroup
        .getByRole("button", { name: "海运费", exact: true })
        .waitFor();
      assert.equal(
        await owner
          .locator("#workspace-navigation")
          .getByRole("button", {
            name: "参考汇率",
            exact: true,
            includeHidden: true,
          })
          .count(),
        0,
      );
      await button(owner, "新增海运记录").click();
      const voyage = owner.getByRole("dialog", { name: "新增海运记录" });
      for (const [label, value] of [
        ["货代公司", "Fixture Forwarder"],
        ["工作号", "JOB-660"],
        ["货代发票号", "FORWARDER-690"],
        ["开航日期", "2026-02-01"],
        ["到港日期", "2026-02-15"],
        ["运费", "140"],
        ["关税", "20"],
      ])
        await voyage.getByLabel(label, { exact: true }).fill(value);
      const handler = voyage.getByLabel("负责销售人员");
      await handler.selectOption({ index: 1 });
      await voyage.getByLabel("币种").selectOption("USD");
      await captureLedger(owner, root, "freight-create");
      await voyage
        .getByRole("button", { name: "保存海运记录", exact: true })
        .click();
      await voyage.waitFor({ state: "hidden" });
      const freightRow = owner
        .locator(".freight-ledger-row")
        .filter({ hasText: "JOB-660" });
      await freightRow.waitFor();
      await ledgerAmount(owner, "海运费用总额", "USD", 160);
      const searchFreight = owner.getByLabel("搜索海运记录");
      async function exportedFreights() {
        const href = await owner
          .getByRole("link", { name: "导出 CSV", exact: true })
          .getAttribute("href");
        const response = await owner.request.get(
          new URL(href, owner.url()).href,
        );
        assert.equal(response.status(), 200);
        assert.match(response.headers()["content-type"], /text\/csv/);
        return (await response.text()).trim().split(/\r?\n/);
      }
      await searchFreight.fill("absent-work-number");
      await freightRow.waitFor({ state: "hidden" });
      assert.equal(
        (await exportedFreights()).length,
        1,
        "filtered empty CSV contains only its header",
      );
      await searchFreight.fill("JOB-660");
      await owner.getByLabel("货代筛选").selectOption("Fixture Forwarder");
      await owner.getByLabel("状态筛选").selectOption("approved");
      assert.equal(
        (await exportedFreights()).length,
        1,
        "pending charge excluded by approval filter",
      );
      await owner.getByLabel("状态筛选").selectOption("pending");
      const exported = await exportedFreights();
      assert.equal(exported.length, 2);
      assert.match(exported[1], /JOB-660/);
      await owner.getByLabel("状态筛选").selectOption("");
      await captureLedger(owner, root, "freight-ledger");
      await freightRow
        .getByRole("button", { name: "Fixture Forwarder" })
        .click();
      const freight = owner.locator(".freight-ledger-detail");
      await freight.getByRole("button", { name: "确认并锁定海运费" }).click();
      await freight.getByText("登记付款", { exact: true }).click();
      for (const [ref, amt, balance] of [
        ["SEA-660-1", "60", "100.00"],
        ["SEA-660-2", "100", "0.00"],
      ]) {
        const pay = freight.locator("form.trade-form");
        await pay.getByLabel("付款参考号").fill(ref);
        await pay.getByLabel("付款日期").fill("2026-02-18");
        await pay.getByLabel("金额", { exact: true }).fill(amt);
        await pay.getByRole("button", { name: "保存", exact: true }).click();
        await freight
          .getByText("待付 USD " + balance, { exact: true })
          .waitFor();
        await freight.getByText(new RegExp(ref)).waitFor();
        await ledgerAmount(owner, "已付", "USD", 160 - Number(balance));
      }
      assert.equal(
        await freight.getByText("登记付款", { exact: true }).count(),
        0,
      );
      await verifySupplierAdvance(owner, root);
      await nav(owner, "经营总览");
      await nav(owner, "账号与权限");
      await owner.getByRole("tab", { name: "角色说明" }).click();
      await owner.getByRole("heading", { name: "角色与数据范围" }).waitFor();
      await owner.getByRole("tab", { name: "系统状态" }).click();
      await owner.getByRole("heading", { name: "运行与维护" }).waitFor();
      await owner.getByRole("tab", { name: "成员管理" }).click();
      for (const [username, role] of [
        ["seller", "sales"],
        ["supervisor", "manager"],
      ]) {
        await button(owner, "创建账号").click();
        const createAccount = owner.getByRole("dialog", { name: "创建账号" });
        for (const [field, v] of [
          ["登录账号", username],
          ["显示姓名", username],
          ["账号邮箱", username + "@fixture.example"],
          ["初始密码", password],
        ])
          await createAccount.getByLabel(new RegExp(field)).fill(v);
        await createAccount.getByLabel(/^角色/).selectOption(role);
        if (username === "supervisor") {
          const accountName = createAccount.getByLabel(/^登录账号/);
          await accountName.fill("seller");
          await owner
            .getByRole("button", { name: "确认保存 / Save", exact: true })
            .click();
          await owner
            .getByRole("alert")
            .filter({ hasText: "账号名不可用" })
            .waitFor();
          assert.equal(await accountName.getAttribute("aria-invalid"), "true");
          await accountName.fill(username);
        }
        await save(owner);
      }
      const sellerCredential = password + "-reset";
      const sellerRecord = owner
        .locator(".access-member")
        .filter({ hasText: "seller" });
      const previousSeller = await page();
      await login(previousSeller, "seller");
      await button(sellerRecord, "更多操作").click();
      await button(sellerRecord, "重置密码").click();
      const adminReset = owner.getByRole("dialog", { name: "重置密码" });
      await owner.waitForFunction(
        () => document.activeElement?.id === "account-new-password",
      );
      assert.equal(
        await adminReset.getByLabel("当前密码", { exact: true }).count(),
        0,
      );
      await adminReset
        .getByLabel("新密码", { exact: true })
        .fill(sellerCredential);
      const confirmation = adminReset.getByLabel("确认新密码", { exact: true });
      await confirmation.fill(sellerCredential + "x");
      await button(adminReset, "重置密码").click();
      await adminReset.getByRole("alert").waitFor();
      assert.equal(await confirmation.getAttribute("aria-invalid"), "true");
      assert.equal(
        (await previousSeller.request.get(origin + "/api/v1/me")).status(),
        200,
      );
      await confirmation.fill(sellerCredential);
      await button(adminReset, "重置密码").click();
      await adminReset.waitFor({ state: "hidden" });
      await owner.getByText("已重置 seller 的密码", { exact: true }).waitFor();
      assert.equal(
        (await previousSeller.request.get(origin + "/api/v1/me")).status(),
        401,
      );
      await previousSeller.context().close();
      await button(sellerRecord, "更多操作").click();
      await button(sellerRecord, "停用并撤销登录").click();
      const disableAccount = owner.getByRole("dialog", { name: "停用账号" });
      await disableAccount.getByText(/seller/).waitFor();
      await button(disableAccount, "确认停用").click();
      await sellerRecord.getByText("已停用", { exact: true }).waitFor();
      await button(sellerRecord, "更多操作").click();
      await button(sellerRecord, "启用").click();
      await sellerRecord.getByText("已启用", { exact: true }).waitFor();
      const employee = owner
        .locator(".access-member")
        .filter({ hasText: "supervisor" });
      await employee.getByRole("button", { name: "编辑授权" }).click();
      await employee.locator('select[name="freight"]').selectOption("yes");
      await employee.getByRole("button", { name: "保存", exact: true }).click();
      await employee.getByText("仅本人经手的海运费").waitFor();
      const freightManager = await page();
      await login(freightManager, "supervisor");
      await nav(freightManager, "海运费");
      const delegatedFinance = freightManager
        .locator(".workspace-nav-group")
        .filter({
          has: freightManager.getByRole("button", {
            name: "资金与结算",
            exact: true,
          }),
        });
      await delegatedFinance
        .getByRole("button", { name: "海运费", exact: true })
        .waitFor();
      assert.equal(
        await delegatedFinance
          .getByRole("button", { name: "供应商应付", includeHidden: true })
          .count(),
        0,
      );
      await freightManager.getByText("暂无海运记录", { exact: true }).waitFor();
      assert.equal(
        await freightManager.locator(".freight-ledger-row").count(),
        0,
      );
      await employee.getByRole("button", { name: "编辑授权" }).click();
      await employee.locator('select[name="freight"]').selectOption("no");
      await employee.getByRole("button", { name: "保存", exact: true }).click();
      await employee.getByText("无财务或货代授权").waitFor();
      await refresh(freightManager);
      await delegatedFinance
        .getByRole("button", { name: "海运费", exact: true })
        .waitFor({ state: "detached" });
      await freightManager.context().close();
      await nav(owner, "产品与价格");
      await button(owner, "+ 新增产品").click();
      for (const [field, v] of [
        ["SKU", "UAT-CUP"],
        ["中文名称", "虚构采购杯"],
        ["English name", "Fictional cup"],
        ["分类 / Category", "杯具"],
        ["人民币标准价", "48"],
        ["成本 CNY", "30"],
      ])
        await owner.getByLabel(new RegExp(field)).fill(v);
      await owner.getByLabel(/起订量与交期/).selectOption("yes");
      await save(owner);
      const buyer = await page();
      await button(buyer, "English").click();
      await button(buyer, "Create customer account").click();
      await buyer.locator('input[autocomplete="username"]').fill("procurement");
      await buyer.getByLabel("Contact name").fill("Demo Buyer");
      await buyer.getByLabel("Company").fill("虚构客户甲");
      await buyer.getByLabel("Email").fill("buyer@fixture.example");
      await buyer.locator("input[type=password]").first().fill(password);
      await buyer.locator("input[type=password]").last().fill(password);
      await buyer.locator(".login-submit").click();
      // Wait for delivery through the running SMTP worker, and consume only the received link.
      let verification;
      for (let i = 0; i < 95; i++) {
        const mail = delivered.find((m) =>
          m.to.includes("buyer@fixture.example"),
        );
        if (mail) {
          verification = mail.content
            .replace(/=\r?\n/g, "")
            .replaceAll("=3D", "=")
            .match(/http:\/\/127\.0\.0\.1:3198\/\?verify=[a-f0-9]{64}/)?.[0];
          if (verification) break;
        }
        await new Promise((r) => setTimeout(r, 1000));
      }
      assert(verification, "verification link must reach the SMTP recipient");
      await buyer.goto(verification);
      await button(buyer, "Confirm email verification").click();
      await login(buyer, "procurement");
      await button(buyer, "中文").click();
      const sales = await page(),
        mgr = await page();
      await login(sales, "seller", sellerCredential);
      await login(mgr, "supervisor");
      assert.equal(
        await button(buyer.locator(".top-actions"), "客户门户").count(),
        0,
      );
      await button(buyer, "加入需求清单").waitFor();
      const customerSkus = await buyer
        .locator(".product-card .product-art span")
        .allTextContents();
      assert.deepEqual(customerSkus, ["UAT-CUP"]);
      await verifyCataloguePreview(owner, "产品与价格", customerSkus);
      await verifyCataloguePreview(mgr, "库存台账", customerSkus);
      await verifyCataloguePreview(sales, "我的销售业绩", customerSkus);
      await button(buyer, "加入需求清单").click();
      await button(buyer, "查看清单并提交需求").click();
      const purchase = buyer.locator("#purchase-request");
      assert.equal(
        await purchase.getByLabel("币种", { exact: true }).inputValue(),
        "CNY",
      );
      await buyer.locator('input[name="address"]').fill("Fixture dock");
      await button(buyer, "关闭").first().click();
      await buyer.getByLabel("目录参考币种").selectOption("USD");
      await button(buyer, "EN").click();
      await button(buyer, "Review and submit").click();
      await purchase.getByText(/Reference prices · CNY/).waitFor();
      assert.equal(
        await purchase.getByLabel("Currency", { exact: true }).inputValue(),
        "CNY",
      );
      await purchase
        .getByLabel("Currency", { exact: true })
        .selectOption("USD");
      await button(purchase, "Use USD").click();
      await purchase.getByText(/Reference prices · USD/).waitFor();
      await button(buyer, "Close").first().click();
      await buyer.reload();
      await button(buyer, "Review and submit").click();
      assert.equal(
        await purchase.getByLabel("Currency", { exact: true }).inputValue(),
        "USD",
      );
      assert.equal(
        await purchase.locator('input[name="address"]').inputValue(),
        "Fixture dock",
      );
      await button(buyer, "Close").first().click();
      await button(buyer, "中文").click();
      await button(buyer, "查看清单并提交需求").click();
      await purchase.getByText(/参考价格 · USD/).waitFor();
      await purchase.getByLabel("币种", { exact: true }).selectOption("CNY");
      await button(purchase, "确认使用 CNY").click();
      await purchase.getByText(/参考价格 · CNY/).waitFor();
      await button(buyer, "提交申请").click();
      await buyer.getByText(/申请 .+ 已提交，等待销售处理/).waitFor();
      await refresh(sales);
      await nav(sales, "询价申请");
      const sourceRequest = (
        await sales
          .getByRole("tabpanel", { name: "询价申请" })
          .locator("tbody tr")
          .filter({ has: button(sales, "创建报价") })
          .first()
          .locator("td")
          .first()
          .innerText()
      ).trim();
      assert.equal(
        await sales
          .locator("#workspace-navigation [aria-current=page]")
          .innerText(),
        "询价与报价",
      );
      await button(sales, "创建报价").first().click();
      const sourceCustomer = sales.locator(".quote-editor").getByLabel(/^客户/);
      await sourceCustomer.waitFor();
      assert.equal(await sourceCustomer.locator("option").count(), 1);
      await save(sales);
      const quotations = sales.getByRole("tabpanel", { name: "报价管理" });
      await quotations
        .getByRole("button", { name: "来源询价 " + sourceRequest })
        .waitFor();
      assert.equal(
        await sales.getByLabel("搜索", { exact: true }).inputValue(),
        sourceRequest,
      );
      await quotations
        .getByRole("button", { name: "来源询价 " + sourceRequest })
        .click();
      await sales
        .getByRole("dialog")
        .getByRole("button", { name: /^查看关联报价/ })
        .click();
      await sales.getByRole("heading", { name: /报价详情/ }).waitFor();
      await sales
        .getByRole("dialog")
        .getByRole("button", { name: "关闭", exact: true })
        .last()
        .click();
      await sales.getByRole("tab", { name: "报价管理", exact: true }).focus();
      await sales.keyboard.press("Home");
      await sales.getByRole("tabpanel", { name: "询价申请" }).waitFor();
      await sales.keyboard.press("End");
      await quotations.waitFor();
      await button(sales, "全局检索").click();
      await sales.getByLabel("全局搜索").fill(sourceRequest);
      await button(sales, "搜索").click();
      const requestSearch = sales
        .locator("section")
        .filter({ has: sales.getByRole("heading", { name: /^询价申请 ·/ }) });
      await button(requestSearch, "查看").click();
      assert.equal(
        await sales
          .locator("#sales-tab-inquiries")
          .getAttribute("aria-selected"),
        "true",
      );
      await sales
        .getByRole("dialog")
        .getByRole("button", { name: /^查看关联报价/ })
        .click();
      await sales
        .getByRole("dialog")
        .getByRole("button", { name: "关闭", exact: true })
        .last()
        .click();
      await refresh(owner);
      await nav(owner, "报价管理");
      await button(owner, "整柜核价").first().click();
      const costPanel = owner
        .locator("details.trade-panel")
        .filter({ hasText: "整柜核价与内部 Excel" });

      const pricingReference = await (
        await owner.request.get(origin + "/api/v1/reference-rate")
      ).json();
      assert.equal(
        await costPanel
          .getByLabel("报价换算 CNY／USD", { exact: true })
          .inputValue(),
        pricingReference.rate || "",
      );
      const cartons = costPanel.getByLabel("箱数", { exact: true });
      const packing = costPanel.getByLabel("每箱件数", { exact: true });
      const units = Number(await cartons.inputValue());
      await packing.fill(String(units));
      assert.equal(await cartons.inputValue(), "1");
      await cartons.fill("2");
      await costPanel.getByText(/请调整箱数或每箱件数/).waitFor();
      assert(await button(costPanel, "采用本次核价").isDisabled());
      await packing.fill(String(units + 1));
      assert.equal(await cartons.inputValue(), "");
      await button(owner, "放弃本次核价修改").click();
      await owner
        .getByRole("button", { name: "关闭", exact: true })
        .last()
        .click();
      await nav(sales, "报价管理");
      await button(sales, "查看详情").click();
      await button(sales, "提交审批").click();
      await refresh(mgr);
      await nav(mgr, "报价管理");
      await button(mgr, "查看详情").click();
      await button(mgr, "退回修改").click();
      await mgr.getByLabel(/退回原因/).fill("Clarify terms");
      await save(mgr);
      await refresh(sales);
      await button(sales, "查看详情").click();
      await button(sales, "创建修订版本").click();
      await save(sales);
      const quoteDetails = (p) =>
        p
          .locator("tr")
          .filter({ hasText: /V2/i })
          .getByRole("button", { name: "查看详情" });
      await quoteDetails(sales).click();
      await button(sales, "提交审批").click();
      await refresh(mgr);
      await quoteDetails(mgr).click();
      await button(mgr, "审批通过").click();
      await mgr.getByLabel(/审批意见/).fill("Fixture approval");
      await save(mgr);
      await refresh(sales);
      await quoteDetails(sales).click();
      refuseMail = true;
      await button(sales, "发布给客户").click();
      const publicationMail =
        "SELECT data FROM records WHERE kind='mails' AND data->>'to'='buyer@fixture.example' AND data->>'error' IS NOT NULL";
      for (
        let i = 0;
        i < 50 && !(await db.query(publicationMail)).rowCount;
        i++
      )
        await new Promise((ok) => setTimeout(ok, 200));
      const retry = (await db.query(publicationMail)).rows[0]?.data;
      assert.equal(
        retry?.status,
        "queued",
        "publication survives an SMTP outage",
      );
      refuseMail = false;
      // Advance the persisted retry time rather than waiting for the full backoff.
      await db.query(
        "UPDATE records SET data=jsonb_set(data,'{nextAttempt}','0') WHERE kind='mails' AND id=$1",
        [retry.id],
      );
      for (let i = 0; i < 50; i++) {
        const row = (
          await db.query(
            "SELECT data FROM records WHERE kind='mails' AND id=$1",
            [retry.id],
          )
        ).rows[0].data;
        if (row.status === "sent" && row.attempts === 2) break;
        assert(
          i < 49,
          "the queued notification must be sent after SMTP recovery",
        );
        await new Promise((ok) => setTimeout(ok, 200));
      }
      await refresh(buyer);
      await nav(buyer, "询价与报价");
      await button(buyer, "查看详情").click();
      const download = buyer.waitForEvent("download");
      await buyer.getByText("下载正式 PDF", { exact: true }).click();
      const file = await download;
      assert(
        (
          await PDFDocument.load(await readFile(await file.path()))
        ).getPageCount() > 0,
      );
      await button(buyer, "接受报价并生成订单").click();
      await button(buyer, "确认接受并生成订单").click();
      await nav(owner, "库存台账");
      await refresh(mgr);
      await nav(mgr, "库存台账");
      await button(mgr, "申请调整").click();
      const adj = mgr.locator(".modal");
      await adj.locator("input[type=number]").fill("40");
      await adj.getByText("UAT-CUP", { exact: true }).waitFor();
      await adj.getByText("40 件", { exact: true }).waitFor();
      await adj.getByLabel("调整方向").selectOption("remove");
      await adj.getByText(/预计库存低于已预留数量/).waitFor();
      assert.equal(await button(adj, "提交调整申请").isDisabled(), true);
      await adj.getByLabel("调整方向").selectOption("add");
      await adj.getByLabel(/调整依据/).fill("Opening count");
      await button(adj, "提交调整申请").click();
      await adj.waitFor({ state: "hidden" });
      await refresh(owner);
      await button(owner, "调整记录").click();
      await button(owner, "批准调整").click();
      const order = async (p) => {
        await refresh(p);
        await nav(p, "订单履约");
        await button(p, "查看详情").first().click();
      };
      async function receipt(value, ref) {
        await order(owner);
        await button(owner, "提交回款线索").click();
        await owner.getByLabel(/^金额/).fill(value);
        await owner.getByLabel("分配金额").fill(value);
        await owner.getByLabel(/银行交易号/).fill(ref);
        await owner.getByLabel(/^说明/).fill("Fixture transfer");
        await owner
          .getByRole("dialog")
          .getByRole("button", { name: "提交回款线索", exact: true })
          .click();
        await owner.locator(".modal form").waitFor({ state: "hidden" });
        await nav(owner, "客户回款");
        await button(owner, "回款流水").click();
        await owner.getByLabel("回款币种").selectOption("CNY");
        await owner
          .getByLabel("回款视图", { exact: true })
          .selectOption("pending");
        await owner.getByLabel("搜索回款流水").fill(ref);
        await ledgerAmount(owner, "待核实线索", "CNY", Number(value));
        if (ref === "FICTION-DEPOSIT") {
          await captureLedger(owner, root, "receipt-ledger");
          await button(owner, "订单应收").click();
          await owner.getByLabel("搜索订单应收").waitFor();
          await button(owner, "回款流水").click();
        }
        await button(owner, "核实到账").click();
        await button(owner, "确认核实到账并核销").click();
        await owner.locator(".modal").waitFor({ state: "hidden" });
        await owner.getByLabel("回款视图", { exact: true }).selectOption("all");
        await owner.getByLabel("搜索回款流水").fill("");
        const applied = ref === "FICTION-BALANCE" ? 4800 : Number(value);
        await ledgerAmount(owner, "已核实到账", "CNY", applied);
        await ledgerAmount(owner, "有效核销", "CNY", applied);
      }
      await receipt("1440", "FICTION-REVERSE");
      await order(mgr);
      await button(mgr, "释放生产").click();
      await button(owner, "冲正").click();
      await owner.getByLabel(/冲正原因/).fill("Fixture correction");
      await save(owner);
      await order(mgr);
      assert.equal(await button(mgr, "分批生产入库").count(), 0);
      await mgr
        .locator(".modal-actions")
        .getByRole("button", { name: "关闭", exact: true })
        .click();
      await receipt("1440", "FICTION-DEPOSIT");
      await order(mgr);
      await button(mgr, "释放生产").click();
      const batch = async (label, qty, ship = false) => {
        await order(mgr);
        await button(mgr, label).click();
        await mgr.locator(".modal input[type=number]").fill(String(qty));
        if (ship) {
          await mgr.getByLabel(/承运商/).fill("Fixture");
          await mgr.getByLabel(/运单 \/ Tracking/).fill(randomUUID());
        }
        await save(mgr);
      };
      await batch("分配现货", 40);
      await batch("分批生产入库", 60);
      await batch("分批发运", 40, true);
      await batch("分批发运", 60, true);
      for (let i = 0; i < 2; i++) {
        await order(mgr);
        await button(mgr, "商品与履约").click();
        await mgr.locator(".batch-details summary").click();
        await button(mgr, "登记签收").first().click();
        await save(mgr);
      }
      await receipt("3360", "FICTION-BALANCE");
      await nav(owner, "销售提成");
      await button(owner, "seller").click();
      const ledger = owner.locator(".commission-record").first();
      await ledger.getByRole("button", { name: "提成详情" }).click();
      await ledger.getByLabel("订单类别").selectOption("custom");
      await ledger.getByRole("button", { name: "确认并锁定费率" }).click();
      const personalTotals = owner.locator(".comm-personal-totals");
      await personalTotals.getByText("240.00", { exact: true }).waitFor();
      const payout = ledger.locator("form").filter({
        has: owner.getByRole("heading", { name: "登记发放" }),
      });
      await payout.getByLabel("付款参考号").fill("COM-UAT-700");
      await payout.getByLabel("发放金额").fill("100");
      await payout.getByLabel("付款日期").fill("2026-12-05");
      await button(payout, "保存").click();
      await ledger.getByText(/COM-UAT-700/).waitFor();
      await personalTotals.getByText("可发 140.00", { exact: true }).waitFor();
      await refresh(sales);
      await nav(sales, "我的销售业绩");
      await sales.getByRole("heading", { name: "我的销售业绩" }).waitFor();
      assert.equal(await button(sales, "返回人员总览").count(), 0);
      assert.equal(await button(sales, "默认提成率").count(), 0);
      await sales.locator(".commission-record .ledger-link").first().click();
      await sales.getByRole("heading", { name: /订单详情/ }).waitFor();
      await sales
        .getByRole("button", { name: "关闭", exact: true })
        .first()
        .click();
      if (process.env.VESTA_UI_CAPTURE)
        await owner.screenshot({ path: join(root, "commissions.png") });
      await button(owner, "导出 Excel").click();
      await owner.locator(".ledger-export input").first().check();
      assert.match(
        await owner.locator(".ledger-export a").getAttribute("href"),
        /sales-report\.xlsx\?sales=./,
      );
      await owner.setViewportSize({ width: 390, height: 844 });
      assert(
        await owner
          .locator(".commission-line")
          .first()
          .evaluate(
            (el) => el.getBoundingClientRect().right <= window.innerWidth,
          ),
      );
      if (process.env.VESTA_UI_CAPTURE)
        await owner.screenshot({ path: join(root, "commissions-390.png") });
      await button(owner, "返回人员总览").click();
      await button(owner, "seller").waitFor();
      await owner.getByText("部分发放", { exact: true }).waitFor();
      assert(
        await owner.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await owner.setViewportSize({ width: 1440, height: 960 });
      await refresh(owner);
      await nav(owner, "合同档案");
      await owner
        .locator("summary")
        .filter({ hasText: "上传合同文件" })
        .click();
      const contract = await PDFDocument.create();
      contract.addPage();
      await owner.locator('input[name="file"]').setInputFiles({
        name: "fixture.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from(await contract.save()),
      });
      await button(owner, "上传合同").click();
      await owner.locator('a[href$="/download"]').first().waitFor();
      await refresh(buyer);
      await nav(buyer, "我的订单");
      await button(buyer, "合同档案").click();
      const contractDownload = buyer.waitForEvent("download");
      await buyer.locator('a[href$="/download"]').first().click();
      assert(await (await contractDownload).path());
      await nav(buyer, "产品目录");
      await button(buyer, "加入需求清单").click();
      await button(buyer, "查看清单并提交需求").click();
      await buyer.locator('input[name="address"]').fill("Fixture cancellation");
      await button(buyer, "提交申请").click();
      await refresh(sales);
      await nav(sales, "询价申请");
      await sales.getByLabel("搜索", { exact: true }).fill("");
      await button(sales, "创建报价").click();
      await save(sales);
      await nav(sales, "报价管理");
      await sales
        .locator("tr")
        .filter({ hasText: "草稿" })
        .getByRole("button", { name: "查看详情" })
        .click();
      await button(sales, "提交审批").click();
      await refresh(mgr);
      await nav(mgr, "报价管理");
      await mgr
        .locator("tr")
        .filter({ hasText: /待审批|审批中/ })
        .getByRole("button", { name: "查看详情" })
        .click();
      await button(mgr, "审批通过").click();
      await mgr.getByLabel(/审批意见/).fill("Approved");
      await save(mgr);
      await refresh(sales);
      await sales
        .locator("tr")
        .filter({ hasText: "已批准" })
        .getByRole("button", { name: "查看详情" })
        .click();
      await button(sales, "发布给客户").click();
      await refresh(buyer);
      await nav(buyer, "询价与报价");
      await buyer
        .locator("tr")
        .filter({ hasText: "已批准" })
        .getByRole("button", { name: "查看详情" })
        .click();
      await button(buyer, "接受报价并生成订单").click();
      await button(buyer, "确认接受并生成订单").click();
      await order(mgr);
      await mgr.locator(".more-actions summary").click();
      await button(mgr, "取消未履约订单").click();
      await mgr.getByLabel(/取消原因/).fill("Duplicate request");
      await save(mgr);
      assert.equal(
        (
          await db.query(
            "SELECT count(*) FROM records WHERE kind='orders' AND data->>'status'='cancelled'",
          )
        ).rows[0].count,
        "1",
      );
      await nav(owner, "产品与价格");
      const image = await (
        await import("sharp")
      )
        .default({
          create: { width: 4, height: 4, channels: 3, background: "#6688aa" },
        })
        .png()
        .toBuffer();
      const fixturePhoto = {
        name: "fixture.png",
        mimeType: "image/png",
        buffer: image,
      };
      assert.equal(await button(owner, "发起询价").count(), 0);
      assert.equal(await owner.locator("input[type=file]").count(), 0);
      await button(owner, "编辑").click();
      const editor = owner.getByRole("dialog");
      await editor.locator('input[type="file"]').setInputFiles(fixturePhoto);
      await button(editor, "取消 / Cancel").click();
      assert.equal(
        await owner.locator('img[src*="/api/v1/products/"]').count(),
        0,
      );
      await button(owner, "编辑").click();
      await editor.locator('input[type="file"]').setInputFiles(fixturePhoto);
      await save(owner);
      await owner.locator('img[src*="/api/v1/products/"]').waitFor();
      await nav(owner, "经营总览");
      await reconcileCards(owner);
      const caseProduct = {
        id: "UAT-CASE",
        sku: "UAT-CASE",
        name: "虚构箱装商品",
        en: "Fictional case",
        unit: "箱",
        stock: 18,
        reserved: 3,
        safe: 2,
        moq: 1,
        lead: 8,
        category: "杯具",
        price: 20,
        listed: false,
      };
      await db.query(
        "INSERT INTO records(kind,id,data) VALUES('products',$1,$2)",
        [caseProduct.id, JSON.stringify(caseProduct)],
      );
      await refresh(mgr);
      await nav(mgr, "库存台账");
      await mgr
        .getByRole("row")
        .filter({ hasText: caseProduct.sku })
        .getByRole("button", { name: "申请调整" })
        .click();
      const caseRequest = mgr.getByRole("dialog", { name: "库存调整申请" });
      await caseRequest.getByText("18 箱", { exact: true }).waitFor();
      await caseRequest.getByLabel("调整方向").selectOption("remove");
      await caseRequest.getByLabel(/调整数量/).fill("4");
      await caseRequest.getByText("14 箱", { exact: true }).waitFor();
      await mgr.setViewportSize({ width: 1366, height: 768 });
      await caseRequest.screenshot({
        path: join(root, "stock-adjustment.png"),
      });
      await caseRequest.press("Escape");
      await mgr.setViewportSize({ width: 1440, height: 900 });
      await mgr.screenshot({ path: join(root, "manager-stock.png") });
      assert.equal(
        (
          await db.query(
            "SELECT data->>'stock' AS qty FROM records WHERE kind='products' AND id=$1",
            [caseProduct.id],
          )
        ).rows[0].qty,
        "18",
      );
      await nav(owner, "产品与价格");
      await owner
        .getByRole("row")
        .filter({ hasText: "UAT-CUP" })
        .getByRole("button", { name: "编辑" })
        .click();
      await db.query(
        "DELETE FROM sessions WHERE user_id=(SELECT id FROM users WHERE username='director')",
      );
      await owner.evaluate(() => window.dispatchEvent(new Event("focus")));
      await owner.locator(".login-submit").waitFor();
      await login(owner, "procurement");
      assert.equal(await owner.getByLabel(/成本 CNY/).count(), 0);
      await owner.route("**/api/v1/health", (r) =>
        r.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({ message: "offline test" }),
        }),
      );
      await refresh(owner);
      await owner.getByText(/暂时无法同步/).waitFor();
      await owner.unroute("**/api/v1/health");
      await refresh(owner);
      await owner.getByText(/暂时无法同步/).waitFor({ state: "hidden" });
      assert.equal(
        await owner.getByText("本地数据库已连接", { exact: true }).count(),
        0,
      );
      const resetPage = await page();
      await button(resetPage, "忘记密码？").click();
      await resetPage
        .locator('input[autocomplete="username"]')
        .fill("procurement");
      await resetPage.locator(".login-submit").click();
      let recovery;
      for (let i = 0; i < 30 && !recovery; i++) {
        for (const m of delivered.filter((m) =>
          m.to.includes("buyer@fixture.example"),
        )) {
          recovery = m.content
            .replace(/=\r?\n/g, "")
            .replaceAll("=3D", "=")
            .match(/http:\/\/127\.0\.0\.1:3198\/\?reset=[a-f0-9]{64}/)?.[0];
          if (recovery) break;
        }
        if (!recovery) await new Promise((ok) => setTimeout(ok, 500));
      }
      assert(recovery, "SMTP recovery link");
      await resetPage.goto(recovery);
      await resetPage
        .locator("input[type=password]")
        .first()
        .fill(password + "2");
      await resetPage
        .locator("input[type=password]")
        .last()
        .fill(password + "2");
      await resetPage.locator(".login-submit").click();
      await resetPage
        .locator('input[autocomplete="username"]')
        .fill("procurement");
      await resetPage.locator("input[type=password]").fill(password + "2");
      await resetPage.locator(".login-submit").click();
      await resetPage.locator(".workspace").waitFor();
      await resetPage.setViewportSize({ width: 390, height: 844 });
      await button(resetPage, "账号菜单").click();
      await button(resetPage, "修改密码").click();
      const changeDialog = resetPage.getByRole("dialog", { name: "修改密码" });
      await resetPage.waitForFunction(
        () => document.activeElement?.id === "account-current-password",
      );
      const currentInput = changeDialog.getByLabel("当前密码", { exact: true });
      const newInput = changeDialog.getByLabel("新密码", { exact: true });
      const savePassword = button(changeDialog, "保存新密码");
      await currentInput.fill(password);
      await newInput.fill(password + "3");
      const confirmNew = changeDialog.getByLabel("确认新密码", { exact: true });
      await confirmNew.fill(password + "4");
      await savePassword.click();
      await changeDialog.getByRole("alert").waitFor();
      assert.equal(await confirmNew.getAttribute("aria-invalid"), "true");
      await confirmNew.fill(password + "3");
      await savePassword.click();
      await changeDialog.getByRole("alert").waitFor();
      assert.match(
        await changeDialog.getByRole("alert").innerText(),
        /当前密码不正确/,
      );
      await currentInput.fill(password + "2");
      await savePassword.click();
      await changeDialog.waitFor({ state: "hidden" });
      await resetPage.getByText("密码已修改", { exact: true }).waitFor();
      assert((await resetPage.request.get(origin + "/api/v1/me")).ok());
      const signedOut = await page();
      await signedOut.getByLabel("账号", { exact: true }).fill("procurement");
      const signInPassword = signedOut.getByLabel("密码", { exact: true });
      await signInPassword.fill(password + "2");
      const rejectedLogin = signedOut.waitForResponse(
        (response) => response.url() === origin + "/api/v1/login",
      );
      await signedOut.locator(".login-submit").click();
      assert.equal((await rejectedLogin).status(), 401);
      await signInPassword.fill(password + "3");
      await signedOut.locator(".login-submit").click();
      await signedOut.locator(".workspace").waitFor();
      const so = (
        await db.query(
          "SELECT data FROM records WHERE kind='orders' AND data->>'status'='completed'",
        )
      ).rows[0].data;
      assert.equal(so.status, "completed");
      assert.equal(so.paid, 4800);
      const { stdout } = await ops(["backup"]);
      const archive = join(root, "backup", stdout.trim());
      clusterUrl.pathname = "/" + database + "_restore";
      await ops(["restore", archive], {
        DATABASE_URL: clusterUrl.href,
        UPLOAD_DIR: join(root, "restored"),
      });
      target = new pg.Client({ connectionString: clusterUrl.href });
      await target.connect();
      for (const kind of [
        "customers",
        "orders",
        "paymentEntries",
        "cashEntries",
        "ledger",
        "products",
        "contracts",
        "receipts",
      ]) {
        const query = "SELECT id,data FROM records WHERE kind=$1 ORDER BY id";
        assert.deepEqual(
          (await target.query(query, [kind])).rows,
          (await db.query(query, [kind])).rows,
        );
      }
      const archivedAudits = JSON.parse(
        JSON.parse(await readFile(archive, "utf8")).payload,
      ).records.filter((r) => r.kind === "audits");
      for (const audit of archivedAudits)
        assert.deepEqual(
          (
            await target.query(
              "SELECT data FROM records WHERE kind='audits' AND id=$1",
              [audit.id],
            )
          ).rows[0]?.data,
          audit.data,
        );
      for (const item of await readdir(join(root, "restored")))
        assert.deepEqual(
          await readFile(join(root, "restored", item)),
          await readFile(join(root, "uploads", item)),
        );
      const rate = (
        await db.query(
          "SELECT data FROM records WHERE kind='settings' AND id='fx-status'",
        )
      ).rows[0]?.data;
      const fx = (
        await db.query(
          "SELECT data FROM records WHERE kind='rates' AND id=$1",
          [rate?.rateId],
        )
      ).rows[0]?.data;
      console.log(
        "operating UAT",
        so.status,
        so.total,
        "SMTP messages",
        delivered.length,
        "FX",
        fx ? [fx.source, fx.date, fx.rate].join(" / ") : rate?.error,
      );
    } finally {
      await browser?.close();
      if (api && api.exitCode === null) {
        const ended = once(api, "exit");
        api.kill();
        await ended;
      }
      await db?.end();
      await target?.end();
      await new Promise((r) => smtp.close(r));
      for (const n of [database, database + "_restore"])
        await admin.query('DROP DATABASE IF EXISTS "' + n + '" WITH (FORCE)');
      await admin.end();
      await cluster.stop();
    }
  },
);
