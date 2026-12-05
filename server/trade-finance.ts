import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { z } from "zod";
import { PDFDocument } from "pdf-lib";
import { isDeepStrictEqual } from "node:util";
import { Store, uid, type RecordData } from "./db";
import { User, allow } from "./auth";
import { TradeFieldError } from "./trade-errors";
import { businessNow } from "./clock";
export const label = z.string().trim().min(1).max(200);
export const memo = z.string().trim().max(1000).default("");
export const date = z.iso.date();
export const currency = z.enum(["USD", "CNY"]);
export const payment = z.coerce.number().positive().max(1e8).multipleOf(0.01);
const charge = z.coerce.number().nonnegative().max(1e8).multipleOf(0.01);
export const cents = (n: number) => Math.round(n * 100);
export function reject(message: string): never {
  throw new BadRequestException(message);
}
export async function must(db: Store, kind: string, id: unknown) {
  const row = await db.get(kind, label.parse(id));
  if (!row) throw new NotFoundException();
  return row;
}
export async function rights(db: Store, u: User) {
  allow(u, ["owner", "manager", "sales"]);
  const grants = await db.get("tradeGrants", u.id);
  return {
    finance: u.role === "owner" || grants?.finance === true,
    freight: u.role === "owner" || grants?.freight === true,
  };
}
export const financialKinds = [
  "bills",
  "remittances",
  "freights",
  "freightPayments",
];
export async function financeRows(db: Store, u: User, kind: string) {
  const access = await rights(db, u);
  const ocean = ["freights", "freightPayments"].includes(kind);
  if (!access.finance && !(ocean && access.freight))
    throw new ForbiddenException();
  const docs = await db.all(kind);
  return access.finance ? docs : docs.filter((r) => r.handler === u.id);
}
export async function privateFile(
  db: Store,
  u: User,
  kind: string,
  id: string,
  body?: any,
  fileId?: string,
) {
  const row = (await financeRows(db, u, kind)).find((r) => r.id === id);
  if (!row) throw new ForbiddenException();
  return attachedFile(db, kind, row, body, fileId);
}
export async function attachedFile(
  db: Store,
  kind: string,
  row: RecordData,
  body?: any,
  fileId?: string,
) {
  const files = row.attachments ?? (row.attachment ? [row.attachment] : []);
  if (!body) {
    const file = fileId
      ? files.find((f: RecordData) => f.id === fileId)
      : files.at(-1);
    if (!file) throw new NotFoundException();
    return { ...(await must(db, "tradeFiles", file.id)), name: file.name };
  }
  const name = label.parse(body.name),
    content = z
      .string()
      .max(7 * 1024 * 1024)
      .parse(body.content);
  const bytes = Buffer.from(content, "base64");
  if (
    bytes.length > 5 * 1024 * 1024 ||
    bytes.subarray(0, 5).toString() !== "%PDF-"
  )
    reject("请选择 5MB 内 PDF");
  try {
    const pdf = await PDFDocument.load(bytes, { throwOnInvalidObject: true });
    if (!pdf.getPageCount() || pdf.getPageCount() > 500) throw Error();
  } catch {
    reject("PDF 无效");
  }
  const id = uid("ATT");
  await db.put("tradeFiles", { id, content });
  const attachment = { id, name };
  return db.put(kind, {
    ...row,
    attachment,
    attachments: [...files, attachment],
  });
}
export async function financeAction(
  db: Store,
  u: User,
  action: string,
  b: any,
) {
  const access = await rights(db, u);
  if (action === "trade-grant") {
    allow(u, ["owner"]);
    const id = label.parse(b.id);
    if (
      !(
        await db.client.query(
          "SELECT 1 FROM users WHERE id=$1 AND role IN ('sales','manager') AND active",
          [id],
        )
      ).rowCount
    )
      reject("请选择有效内部账号");
    return db.put("tradeGrants", {
      id,
      finance: z.boolean().parse(b.finance),
      freight: z.boolean().parse(b.freight),
    });
  }
  if (action === "trade-file") {
    const kind = z
      .enum(["bills", "remittances", "freights", "freightPayments"])
      .parse(b.kind);
    return privateFile(db, u, kind, label.parse(b.id), b);
  }
  if (!access.finance && !(action === "freight-save" && access.freight))
    throw new ForbiddenException();
  const by = u.id,
    at = businessNow().toISOString();
  if (action === "bill-create") {
    const data = z
      .object({
        company: label,
        invoice: label,
        issued: date,
        due: date,
        currency,
        amount: payment,
      })
      .parse(b);
    if (
      (await db.all("bills")).some(
        (r) => r.company === data.company && r.invoice === data.invoice,
      )
    )
      reject("该供应商发票已登记");
    if (data.due < data.issued) reject("到期日早于开票日");
    return db.put("bills", { id: uid("BILL"), ...data, paid: 0, by, at });
  }
  if (action === "freight-save") {
    const old = b.id ? await must(db, "freights", b.id) : undefined;
    const data = z
      .object({
        forwarder: label,
        workNo: label,
        carrier: memo,
        blNo: memo,
        origin: memo,
        destination: memo,
        etd: date,
        eta: date,
        container: memo,
        handler: label,
        currency,
        amount: payment.optional(),
        charges: z
          .object({
            freight: charge,
            duty: charge,
            inspection: charge,
            port: charge,
          })
          .optional(),
        containerNumber: memo,
        invoice: memo,
        notes: memo,
      })
      .parse({ ...old, ...b, amount: b.amount });
    if (data.eta < data.etd) reject("到达日期早于起运日期");
    const chargeTotal =
      data.charges &&
      payment.parse(
        Object.values(data.charges).reduce(
          (sum, value) => sum + cents(value),
          0,
        ) / 100,
      );
    const amount = payment.parse(chargeTotal ?? data.amount);
    if (
      chargeTotal !== undefined &&
      data.amount !== undefined &&
      data.amount !== chargeTotal
    )
      reject("费用合计与分项不符 / Total does not match charges");
    if (
      !access.finance &&
      ((old && old.handler !== u.id) || data.handler !== u.id)
    )
      throw new ForbiddenException();
    if (old?.approvedBy) reject("已确认费用不可改写");
    if (
      !(
        await db.client.query(
          "SELECT 1 FROM users WHERE id=$1 AND active AND role<>'customer'",
          [data.handler],
        )
      ).rowCount
    )
      reject("负责人无效");
    if (
      (await db.all("freights")).some(
        (r) =>
          r.id !== old?.id &&
          r.forwarder === data.forwarder &&
          r.workNo === data.workNo,
      )
    )
      reject("货代工作号重复");
    return db.put("freights", {
      ...old,
      ...data,
      amount,
      charges: data.charges,
      id: old?.id || uid("FRT"),
      paid: 0,
      by: old?.by || by,
      at,
    });
  }
  if (action === "freight-approve") {
    allow(u, ["owner"]);
    const f = await must(db, "freights", b.id);
    if (
      b.expected &&
      (["forwarder", "workNo", "amount", "currency", "at"].some(
        (k) => b.expected[k] !== f[k],
      ) ||
        [
          "etd",
          "eta",
          "origin",
          "destination",
          "blNo",
          "container",
          "containerNumber",
          "invoice",
          "notes",
          "carrier",
          "handler",
          "charges",
        ].some(
          (k) => k in b.expected && !isDeepStrictEqual(b.expected[k], f[k]),
        ))
    )
      reject("海运费用已更新，请刷新后重新核对");
    return f.approvedBy
      ? f
      : db.put("freights", { ...f, approvedBy: by, approvedAt: at });
  }
  const isAllocation = action === "remittance-allocate";
  const transfer = isAllocation
    ? await must(db, "remittances", b.id)
    : undefined;
  const common = z
    .object({ reference: label, date, currency, amount: payment })
    .parse(transfer || b);
  const ocean = action === "freight-pay",
    kind = ocean ? "freightPayments" : "remittances";
  const allocations = ocean
    ? [{ id: label.parse(b.id), amount: common.amount }]
    : z
        .array(z.object({ id: label, amount: payment }))
        .min(isAllocation ? 1 : 0)
        .max(100)
        .parse(b.allocations);
  const company = ocean ? "" : label.parse(transfer?.company ?? b.company);
  const available = transfer
    ? cents(transfer.unallocated)
    : cents(common.amount);
  const key = transfer ? label.parse(b.key) : "";
  const signature = JSON.stringify([common, company, allocations]);
  if (transfer) {
    const previous = await db.get("remittanceOps", key);
    if (previous) {
      if (previous.transfer !== transfer.id || previous.signature !== signature)
        reject("分摊请求已用于其他操作 / Allocation key already used");
      return transfer;
    }
  }
  const prior =
    !transfer &&
    (await db.all(kind)).find((r) => r.reference === common.reference);
  if (prior) {
    if (prior.signature !== signature) reject("付款参考号已用于其他流水");
    return prior;
  }
  let runningCents = 0;
  const selected = new Set<string>();
  let handler;
  for (const [index, a] of allocations.entries()) {
    if (selected.has(a.id))
      throw new TradeFieldError("分摊重复或超过汇款金额", "bill" + index);
    selected.add(a.id);
    runningCents += cents(a.amount);
    if (runningCents > available)
      throw new TradeFieldError("分摊重复或超过汇款金额", "part" + index);
    const parent = ocean ? "freights" : "bills",
      r = await must(db, parent, a.id);
    if (r.currency !== common.currency || (!ocean && r.company !== company))
      throw new TradeFieldError(
        "币种或收款方不一致",
        ocean ? "currency" : "bill" + index,
      );
    if (ocean && !r.approvedBy) reject("请先确认海运费");
    const paid = cents(r.paid) + cents(a.amount);
    if (paid > cents(r.amount))
      throw new TradeFieldError(
        "付款超过未付余额",
        ocean ? "amount" : "part" + index,
      );
    handler = r.handler;
    await db.put(parent, { ...r, paid: paid / 100 });
  }
  if (transfer) {
    await db.put("remittanceOps", {
      id: key,
      transfer: transfer.id,
      signature,
    });
    return db.put(kind, {
      ...transfer,
      allocations: [...transfer.allocations, ...allocations],
      unallocated: (available - runningCents) / 100,
      allocationHistory: [
        ...(transfer.allocationHistory || []),
        { by, at, allocations },
      ],
    });
  }
  return db.put(kind, {
    id: uid(ocean ? "FP" : "REM"),
    ...common,
    company,
    allocations,
    handler,
    by,
    at,
    signature,
    unallocated: (cents(common.amount) - runningCents) / 100,
  });
}
