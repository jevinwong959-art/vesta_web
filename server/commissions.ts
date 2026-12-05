import { ForbiddenException } from "@nestjs/common";
import ExcelJS from "exceljs";
import { z } from "zod";
import Decimal from "decimal.js";
import { User, allow } from "./auth";
import { Store, uid, type RecordData } from "./db";
import { canCustomer } from "./domain";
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
  const rows: RecordData[] = [];
  for (const o of orders) {
    if (!(await canCustomer(db, u, o.customer))) continue;
    const salesperson =
      o.commissionOwner ||
      o.customerSnapshot?.owner ||
      customers.find((c) => c.id === o.customer)?.owner;
    if (u.role === "sales" && salesperson !== u.id) continue;
    const movements = receipts
      .filter((r) => r.status === "verified")
      .flatMap((r) =>
        (r.allocations || [])
          .filter((a: any) => a.order === o.id)
          .map((a: any) => ({
            kind: r.collectionKind,
            amount: cents(a.amount),
          })),
      );
    const collected = movements.reduce((n, r) => n + r.amount, 0);
    const known = movements
      .filter((r) => r.kind === "deposit")
      .reduce((n, r) => n + r.amount, 0);
    const unclassified = movements
      .filter((r) => !r.kind)
      .reduce((n, r) => n + r.amount, 0);
    const deposit =
      known +
      Math.min(
        unclassified,
        Math.max(0, Math.round((cents(o.total) * o.depositPct) / 100) - known),
      );
    const due = o.commissionCategory
      ? new Decimal(o.total).times(o.commissionRate).round().toNumber()
      : 0;
    const earned =
      o.status === "cancelled" || !o.total
        ? 0
        : Math.min(
            due,
            collected >= cents(o.total)
              ? due
              : Math.round((due * deposit) / cents(o.total)),
          );
    const payoutsForOrder = payouts.filter((p) => p.order === o.id);
    const paid = payoutsForOrder.reduce((n, p) => n + cents(p.amount), 0);
    rows.push({
      id: o.id,
      customer: o.customer,
      salesperson,
      pi: o.piNumber,
      po: o.poNumber,
      invoice: o.invoiceNumber,
      currency: o.currency,
      orderTotal: o.total,
      collected: collected / 100,
      category: o.commissionCategory || "",
      rate: o.commissionRate ?? null,
      due: due / 100,
      earned: earned / 100,
      paid: paid / 100,
      payable: Math.max(0, earned - paid) / 100,
      overpaid: Math.max(0, paid - earned) / 100,
      payouts: payoutsForOrder,
    });
  }
  return rows;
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
  if (!(await canCustomer(db, u, o.customer))) throw new ForbiddenException();
  if (action === "commission-classify") {
    const category = z.enum(["custom", "standard"]).parse(b.category);
    if (o.commissionCategory && o.commissionCategory !== category)
      reject("已锁定订单提成类别");
    if (o.commissionCategory) return { id: o.id, category };
    const c = await must(db, "customers", o.customer),
      rates = await commissionRates(db);
    await db.put("orders", {
      ...o,
      commissionOwner: o.customerSnapshot?.owner || c.owner,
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
  const row = (await commissionRows(db, u)).find((r) => r.id === o.id);
  if (!row || amount > row.payable) reject("超过可发提成");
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
  const verified = (await db.all("receipts")).filter(
    (r) => r.status === "verified",
  );
  const book = new ExcelJS.Workbook();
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
    ]);
    receipts.addRow(["销售", "订单", "流水", "操作", "日期", "核销金额"]);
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
    ]);
    paid.addRow(["销售", "订单", "参考号", "日期", "金额"]);
    for (const r of scoped.filter((r) => r.currency === currency)) {
      orders.addRow([
        r.salesperson,
        r.id,
        r.pi,
        r.po,
        r.invoice,
        r.orderTotal,
        r.collected,
      ]);
      commissions.addRow([
        r.salesperson,
        r.id,
        r.category || "未设置",
        r.rate,
        r.due,
        r.earned,
        r.paid,
        r.payable,
        r.overpaid,
      ]);
      const orderEntries = entries.filter((e) => e.order === r.id);
      for (const e of orderEntries)
        receipts.addRow([
          r.salesperson,
          r.id,
          e.receipt,
          e.action,
          e.at,
          e.amount,
        ]);
      // Older verified allocations can predate the append-only payment ledger.
      for (const receipt of verified) {
        const allocation = receipt.allocations?.find(
          (a: any) => a.order === r.id,
        );
        if (!allocation) continue;
        const tracked = orderEntries
          .filter((e) => e.receipt === receipt.id)
          .reduce((n, e) => n + cents(e.amount), 0);
        const opening = cents(allocation.amount) - tracked;
        if (opening)
          receipts.addRow([
            r.salesperson,
            r.id,
            receipt.id,
            "历史核销余额",
            receipt.receivedAt || receipt.at,
            opening / 100,
          ]);
      }
      for (const p of r.payouts)
        paid.addRow([r.salesperson, r.id, p.reference, p.date, p.amount]);
    }
  }
  book.eachSheet((sheet) => {
    sheet.getRow(1).font = { bold: true };
    sheet.columns.forEach((c) => (c.width = 22));
  });
  return Buffer.from(await book.xlsx.writeBuffer());
}
