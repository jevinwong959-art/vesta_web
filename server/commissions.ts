import { ForbiddenException } from "@nestjs/common";
import ExcelJS from "exceljs";
import { z } from "zod";
import { commissionAmounts } from "./commission-calculation";
import { User, allow } from "./auth";
import { Store, uid, type RecordData } from "./db";
import { businessNow } from "./clock";
import { rights, must, cents } from "./trade-finance";
import { label, payment, date, reject } from "./trade-finance";
const defaults = { custom: 5, standard: 2 };
const percent = z.coerce.number().min(0).max(100);
export async function commissionRates(db: Store) {
  return { ...defaults, ...(await db.get("commissionRates", "current")) };
}
export async function commissionRows(db: Store, u: User) {
  allow(u, ["owner", "manager", "sales"]);
  const orders = await db.all("orders"),
    customers = await db.all("customers"),
    receipts = await db.all("receipts"),
    payouts = await db.all("commissionPayouts");
  const teamOwners =
    u.role === "manager"
      ? new Set(
          (
            await db.client.query("SELECT id FROM users WHERE team=$1", [
              u.team,
            ])
          ).rows.map((r) => r.id),
        )
      : null;
  const visibleCustomers = new Map(
    customers
      .filter(
        (c) =>
          u.role === "owner" ||
          (teamOwners ? teamOwners.has(c.owner) : c.owner === u.id),
      )
      .map((c) => [c.id, c]),
  );
  const collections = new Map<
    string,
    { total: number; deposit: number; unclassified: number }
  >();
  for (const r of receipts) {
    if (r.status !== "verified") continue;
    for (const a of r.allocations || []) {
      const sums = collections.get(a.order) || {
        total: 0,
        deposit: 0,
        unclassified: 0,
      };
      const amount = cents(a.amount);
      sums.total += amount;
      if (r.collectionKind === "deposit") sums.deposit += amount;
      if (!r.collectionKind) sums.unclassified += amount;
      collections.set(a.order, sums);
    }
  }
  const paymentsByOrder = new Map<string, RecordData[]>();
  for (const p of payouts) {
    const group = paymentsByOrder.get(p.order);
    if (group) group.push(p);
    else paymentsByOrder.set(p.order, [p]);
  }
  const rows: RecordData[] = [];
  for (const o of orders) {
    const customer = visibleCustomers.get(o.customer);
    if (!customer) continue;
    const salesperson =
      o.commissionOwner ||
      o.customerSnapshot?.owner ||
      o.owner ||
      customer.owner;
    if (
      (u.role === "sales" && salesperson !== u.id) ||
      (teamOwners && !teamOwners.has(salesperson))
    )
      continue;
    const sums = collections.get(o.id);
    const collected = sums?.total ?? 0,
      known = sums?.deposit ?? 0,
      unclassified = sums?.unclassified ?? 0;
    const deposit =
      known +
      Math.min(
        unclassified,
        Math.max(0, Math.round((cents(o.total) * o.depositPct) / 100) - known),
      );
    const releaseBasisCents =
      o.status === "cancelled"
        ? 0
        : collected >= cents(o.total)
          ? cents(o.total)
          : deposit;
    const payoutsForOrder = paymentsByOrder.get(o.id) || [];
    const paid = payoutsForOrder.reduce((n, p) => n + cents(p.amount), 0);
    rows.push({
      id: o.id,
      customer: o.customer,
      customerName: o.customerSnapshot?.name || customer.name || o.customer,
      customerNameEn: o.customerSnapshot?.en || customer.en,
      orderDate: o.confirmedAt || o.createdAt,
      status: o.status,
      items: (o.items || []).map((item: RecordData) => ({
        product: item.product,
        name: item.name,
        en: item.en,
        sku: item.sku,
        spec: item.spec,
        specEn: item.specEn,
        unit: item.unit,
        qty: item.qty,
        price: item.price,
      })),
      salesperson,
      pi: o.piNumber,
      po: o.poNumber,
      invoice: o.invoiceNumber,
      currency: o.currency,
      orderTotal: o.total,
      collected: collected / 100,
      category: o.commissionCategory || "",
      rate: o.commissionRate ?? null,
      releaseBasisCents,
      ...commissionAmounts(
        o.total,
        o.status !== "cancelled" && o.commissionCategory ? o.commissionRate : 0,
        releaseBasisCents,
        paid,
      ),
      paid: paid / 100,
      payouts: payoutsForOrder,
    });
  }
  return rows;
}

function commissionTotals(rows: RecordData[]) {
  return [...new Set<string>(rows.map((row) => row.currency))]
    .sort()
    .map((currency) => {
      const group = rows.filter((row) => row.currency === currency);
      const sales = group.filter((row) => row.status !== "cancelled");
      const sum = (field: string, source = group) =>
        source.reduce((total, row) => total + cents(row[field]), 0) / 100;
      return {
        currency,
        orderCount: sales.length,
        salesTotal: sum("orderTotal", sales),
        collected: sum("collected"),
        due: sum("due"),
        earned: sum("earned"),
        payable: sum("payable"),
        paid: sum("paid"),
        overpaid: sum("overpaid"),
        unclassifiedCount: sales.filter((row) => !row.category).length,
      };
    });
}

export async function commissionPeople(db: Store, u: User, rows: RecordData[]) {
  allow(u, ["owner", "manager", "sales"]);
  const byPerson = new Map<string, RecordData[]>();
  for (const row of rows) {
    const group = byPerson.get(row.salesperson);
    if (group) group.push(row);
    else byPerson.set(row.salesperson, [row]);
  }
  const staff = await db.client.query<{
    id: string;
    name: string;
    active: boolean;
  }>(
    `SELECT id, name, active FROM users
     WHERE ((active AND role='sales') OR id=ANY($3::text[]))
       AND ($1='owner' OR ($1='manager' AND team=$2) OR ($1='sales' AND id=$4))
     ORDER BY name, id`,
    [u.role, u.team, [...byPerson.keys()], u.id],
  );
  const people = new Map(staff.rows.map((person) => [person.id, person]));
  // Imported historical orders can refer to an account no longer in the directory.
  for (const id of byPerson.keys()) {
    if (!people.has(id)) people.set(id, { id, name: id, active: false });
  }
  return [...people.values()].map((person) => ({
    ...person,
    totals: commissionTotals(byPerson.get(person.id) || []),
  }));
}
export async function commissionAction(
  db: Store,
  u: User,
  action: string,
  b: any,
) {
  const access = await rights(db, u);
  if (!access.finance) throw new ForbiddenException();
  if (action === "commission-rates") {
    allow(u, ["owner"]);
    return db.put("commissionRates", {
      id: "current",
      custom: percent.parse(b.custom),
      standard: percent.parse(b.standard),
    });
  }
  const o = await must(db, "orders", b.id);
  const row = (await commissionRows(db, u)).find((r) => r.id === o.id);
  if (!row) throw new ForbiddenException();
  if (action === "commission-classify") {
    const category = z.enum(["custom", "standard"]).parse(b.category);
    if (o.commissionCategory && o.commissionCategory !== category)
      reject("已锁定订单提成类别");
    if (o.commissionCategory) {
      if (b.expected && b.expected.rate !== o.commissionRate)
        reject("提成预览已更新，请刷新后重新核对");
      return { id: o.id, category };
    }
    if (o.status === "cancelled") reject("已取消订单");
    const rates = await commissionRates(db);
    if (b.expected) {
      const preview = commissionAmounts(
        o.total,
        rates[category],
        row.releaseBasisCents,
        cents(row.paid),
      );
      if (
        rates[category] !== b.expected.rate ||
        preview.due !== b.expected.due ||
        preview.payable !== b.expected.payable
      )
        reject("提成预览已更新，请刷新后重新核对");
    }
    await db.put("orders", {
      ...o,
      commissionOwner: row.salesperson,
      commissionCategory: category,
      commissionRate: rates[category],
    });
    return { id: o.id, category };
  }
  const amount = payment.parse(b.amount),
    reference = label.parse(b.reference),
    when = date.parse(b.date);
  const prior = (await db.all("commissionPayouts")).find(
    (p) => p.reference === reference,
  );
  if (prior) {
    if (prior.order !== o.id || prior.amount !== amount || prior.date !== when)
      reject("提成付款参考号重复");
    return prior;
  }
  if (amount > row.payable) reject("超过可发提成");
  return db.put("commissionPayouts", {
    id: uid("CP"),
    order: o.id,
    reference,
    date: when,
    amount,
    currency: o.currency,
    by: u.id,
    at: businessNow().toISOString(),
  });
}
export async function salesWorkbook(db: Store, u: User, selected: string[]) {
  const rows = await commissionRows(db, u),
    available = new Set(rows.map((r) => r.salesperson));
  if (!selected.length || selected.some((id) => !available.has(id)))
    throw new ForbiddenException();
  const scoped = rows.filter((r) => selected.includes(r.salesperson)),
    entries = await db.all("paymentEntries");
  const receiptRecords = new Map(
    (await db.all("receipts")).map((receipt) => [receipt.id, receipt]),
  );
  const staff = await db.client.query<{ id: string; name: string }>(
    "SELECT id,name FROM users WHERE id = ANY($1::text[])",
    [selected],
  );
  const names = new Map(staff.rows.map((person) => [person.id, person.name]));
  const byOrder = new Map<string, RecordData[]>();
  for (const entry of entries) {
    const movements = byOrder.get(entry.order) || [];
    movements.push(entry);
    byOrder.set(entry.order, movements);
  }
  // The opening balance bridges earlier allocations which predate movement records.
  // A reversed receipt contributes zero to its final balance, even when its original allocations survive.
  const finalByOrder = new Map<string, Map<string, number>>();
  for (const receipt of receiptRecords.values()) {
    if (receipt.status !== "verified") continue;
    for (const a of receipt.allocations || []) {
      const balances = finalByOrder.get(a.order) || new Map<string, number>();
      balances.set(
        receipt.id,
        (balances.get(receipt.id) || 0) + cents(a.amount),
      );
      finalByOrder.set(a.order, balances);
    }
  }
  const book = new ExcelJS.Workbook();
  const summary = book.addWorksheet("销售汇总");
  summary.addRow([
    "销售",
    "币种",
    "订单数",
    "订单金额",
    "已核实回款",
    "总提成",
    "已释放",
    "已发放",
    "当前可发",
    "待核对",
  ]);
  for (const currency of ["CNY", "USD"]) {
    const orders = book.addWorksheet(currency + " 订单"),
      receipts = book.addWorksheet(currency + " 回款"),
      commissions = book.addWorksheet(currency + " 提成"),
      paid = book.addWorksheet(currency + " 提成付款");
    orders.addRow([
      "销售",
      "订单",
      "PI",
      "客户PO",
      "发票",
      "订单金额",
      "已核实回款",
      "客户",
      "订单日期",
      "订单状态",
    ]);
    receipts.addRow([
      "销售",
      "订单",
      "流水",
      "操作",
      "日期",
      "核销金额",
      "客户",
      "银行参考号",
    ]);
    commissions.addRow([
      "销售",
      "订单",
      "类别",
      "费率 %",
      "总提成",
      "已释放",
      "已发",
      "可发",
      "待核对",
      "客户",
    ]);
    paid.addRow(["销售", "订单", "参考号", "日期", "金额", "客户"]);
    const currencyRows = scoped.filter((row) => row.currency === currency);
    for (const person of new Set(currencyRows.map((row) => row.salesperson))) {
      const group = currencyRows.filter((row) => row.salesperson === person);
      const [total] = commissionTotals(group);
      summary.addRow([
        names.get(person) || person,
        currency,
        total.orderCount,
        total.salesTotal,
        total.collected,
        total.due,
        total.earned,
        total.paid,
        total.payable,
        total.overpaid,
      ]);
    }
    for (const r of currencyRows) {
      const name = names.get(r.salesperson) || r.salesperson;
      orders.addRow([
        name,
        r.id,
        r.pi,
        r.po,
        r.invoice,
        r.orderTotal,
        r.collected,
        r.customerName,
        r.orderDate,
        r.status,
      ]);
      commissions.addRow([
        name,
        r.id,
        r.category || "未设置",
        r.rate,
        r.due,
        r.earned,
        r.paid,
        r.payable,
        r.overpaid,
        r.customerName,
      ]);
      const movements = byOrder.get(r.id) || [];
      const opening = new Map(finalByOrder.get(r.id));
      for (const entry of movements) {
        opening.set(
          entry.receipt,
          (opening.get(entry.receipt) || 0) - cents(entry.amount),
        );
      }
      for (const [receiptId, amount] of opening) {
        if (!amount) continue;
        const receipt = receiptRecords.get(receiptId);
        receipts.addRow([
          name,
          r.id,
          receiptId,
          "历史核销余额",
          receipt?.receivedAt || receipt?.verifiedAt || receipt?.at,
          amount / 100,
          r.customerName,
          receipt?.transaction,
        ]);
      }
      for (const e of movements) {
        receipts.addRow([
          name,
          r.id,
          e.receipt,
          e.action,
          e.at,
          e.amount,
          r.customerName,
          receiptRecords.get(e.receipt)?.transaction,
        ]);
      }
      for (const p of r.payouts)
        paid.addRow([
          name,
          r.id,
          p.reference,
          p.date,
          p.amount,
          r.customerName,
        ]);
    }
  }
  book.eachSheet((sheet) => {
    sheet.getRow(1).font = { bold: true };
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    sheet.columns.forEach((c) => (c.width = 22));
  });
  return Buffer.from(await book.xlsx.writeBuffer());
}
