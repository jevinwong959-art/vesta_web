import { BadRequestException } from "@nestjs/common";
import Decimal from "decimal.js";
import { Store, RecordData } from "./db";
import { User, digest } from "./auth";
import { z } from "zod";

export const historicalTemplates = {
  orders:
    "externalId,customerExternalId,sku,qty,price,currency,confirmedAt,eta,balanceDue,depositPct,delivered,produced,shipped,tracking,carrier\r\nHIST-001,DEMO-C01,DEMO-NEW,100,48,CNY,2026-10-01,2026-10-20,2026-10-27,30,100,100,100,,",
  openingStock: "sku,quantity,asOf\r\nDEMO-NEW,250,2026-10-01",
  openingAR: "orderExternalId,outstanding,asOf\r\nHIST-001,3360,2026-10-31",
};
const word = z.string().trim().min(1).max(200);
const numeric = z
  .string()
  .regex(/^\d+(\.\d{1,2})?$/)
  .transform(Number)
  .pipe(z.number().max(1e10));
const units = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.number().int().max(1e7));
const date = z.iso.date();
const schemas = {
  orders: z
    .object({
      externalId: word,
      customerExternalId: word,
      sku: word,
      qty: units.pipe(z.number().positive()),
      price: numeric,
      currency: z.enum(["CNY", "USD"]),
      confirmedAt: date,
      eta: date,
      balanceDue: date,
      depositPct: numeric.pipe(z.number().max(100)),
      delivered: units,
      produced: units.optional(),
      shipped: units.optional(),
      tracking: z.string().max(200).optional(),
      carrier: z.string().max(200).optional(),
    })
    .strict(),
  openingStock: z.object({ sku: word, quantity: units, asOf: date }).strict(),
  openingAR: z
    .object({ orderExternalId: word, outstanding: numeric, asOf: date })
    .strict(),
};
type Kind = keyof typeof schemas;
type Row = {
  line: number;
  errors: { column: string; message: string }[];
  data: RecordData | null;
};
export async function historicalRows(
  db: Store,
  kind: Kind,
  csv: string[][],
  u: User,
): Promise<Row[]> {
  if (csv.length < 2 || new Set(csv[0]).size !== csv[0].length)
    throw new BadRequestException("表头重复或数据为空");
  const products = await db.all("products"),
    customers = await db.all("customers"),
    orders = await db.all("orders");
  const grouped = new Map<string, RecordData>(),
    seen = new Set<string>(),
    rows: Row[] = [];
  for (const [index, cells] of csv.slice(1).entries()) {
    const errors: Row["errors"] = [],
      raw = Object.fromEntries(csv[0].map((k, i) => [k, cells[i]]));
    const parsed = schemas[kind].safeParse(raw);
    if (!parsed.success)
      errors.push(
        ...parsed.error.issues.map((e) => ({
          column: e.path.join("."),
          message: e.message,
        })),
      );
    if (cells.length !== csv[0].length)
      errors.push({ column: "CSV", message: "列数不匹配" });
    const v = parsed.data as any;
    let data: RecordData | null = null;
    if (v && !errors.length) {
      const key =
        kind === "orders"
          ? JSON.stringify([v.externalId, v.sku])
          : v.sku || v.orderExternalId;
      if (seen.has(key)) errors.push({ column: "id", message: "重复行" });
      seen.add(key);
      const p = products.find((p) => p.sku === v.sku);
      if (kind === "orders") {
        const c = customers.find(
          (c) =>
            c.externalId === v.customerExternalId ||
            c.id === v.customerExternalId,
        );
        const id = "HIST-" + digest(v.externalId).slice(0, 24);
        const shipped = v.shipped ?? v.delivered,
          produced = v.produced ?? shipped;
        if (
          v.delivered > shipped ||
          shipped > produced ||
          produced > v.qty ||
          (shipped > v.delivered && !v.tracking)
        )
          errors.push({
            column: "shipped",
            message: "历史数量链或在途运单无效",
          });
        if (
          !p ||
          !c ||
          orders.some((o) => o.id === id || o.externalId === v.externalId) ||
          v.delivered > v.qty
        )
          errors.push({
            column: "externalId",
            message: "客户或商品映射失败、订单已存在或签收数量超额",
          });
        else {
          const o = grouped.get(id) || {
            id,
            externalId: v.externalId,
            customer: c.id,
            customerSnapshot: c,
            currency: v.currency,
            confirmedAt: v.confirmedAt,
            createdAt: v.confirmedAt,
            eta: v.eta,
            balanceDue: v.balanceDue,
            depositPct: v.depositPct,
            total: 0,
            paid: 0,
            items: [],
            released: false,
            status: "confirmed",
            createdBy: u.id,
            historical: true,
          };
          if (
            o.customer !== c.id ||
            ["currency", "confirmedAt", "eta", "balanceDue", "depositPct"].some(
              (k) => o[k] !== v[k],
            )
          )
            errors.push({
              column: "externalId",
              message: "同一订单的表头信息不一致",
            });
          o.items.push({
            product: p.id,
            sku: p.sku,
            name: p.name,
            en: p.en,
            spec: p.spec,
            specEn: p.specEn,
            qty: v.qty,
            price: v.price,
            produced,
            shipped,
            delivered: v.delivered,
            tracking: v.tracking,
            carrier: v.carrier,
          });
          o.total = new Decimal(o.total)
            .plus(new Decimal(v.qty).times(v.price))
            .toNumber();
          if (o.total > 1e10)
            errors.push({ column: "price", message: "订单金额超限" });
          grouped.set(id, o);
          data = o;
        }
      } else if (kind === "openingStock") {
        const reserved = p
          ? orders.reduce(
              (n, o) =>
                n +
                (o.items || [])
                  .filter(
                    (i: any) =>
                      i.product === p.id &&
                      o.historical &&
                      o.status === "confirmed",
                  )
                  .reduce(
                    (n: number, i: any) =>
                      n + i.produced + (i.reservedStock || 0) - i.shipped,
                    0,
                  ),
              0,
            )
          : 0;
        if (
          !p ||
          v.quantity < reserved ||
          p.stock ||
          p.reserved ||
          p.openingStockDate ||
          (await db.all("ledger")).some((l) => l.product === p.id)
        )
          errors.push({ column: "sku", message: "仅支持尚无期初或流水的商品" });
        else
          data = {
            ...p,
            stock: v.quantity,
            reserved,
            openingStockDate: v.asOf,
          };
      } else {
        const o = orders.find((o) => o.externalId === v.orderExternalId);
        if (
          !o?.historical ||
          o.openingARDate ||
          o.paid ||
          o.status !== "confirmed" ||
          v.outstanding > o.total ||
          v.asOf < o.confirmedAt ||
          (await db.all("receipts")).some((r) =>
            r.allocations?.some((a: any) => a.order === o.id),
          )
        )
          errors.push({
            column: "outstanding",
            message: "订单无法建立此期初余额",
          });
        else
          data = {
            ...o,
            paid: new Decimal(o.total).minus(v.outstanding).toNumber(),
            openingARDate: v.asOf,
            status:
              v.outstanding === 0 &&
              o.items.every((i: any) => i.delivered === i.qty)
                ? "completed"
                : "confirmed",
          };
      }
    }
    rows.push({ line: index + 2, errors, data });
  }
  return rows;
}
export async function postHistory(
  db: Store,
  kind: string,
  job: string,
  data: RecordData,
  u: User,
) {
  if (kind === "openingStock") {
    await db.put("products", data);
    await db.put("ledger", {
      id: job + "-" + data.id,
      product: data.id,
      type: "opening",
      qty: data.stock,
      actor: u.id,
      at: data.openingStockDate,
    });
  } else {
    await db.put("orders", data);
    if (kind === "orders")
      for (const i of data.items) {
        if (i.shipped > i.delivered)
          await db.put("shipments", {
            id: data.id + "-" + i.product,
            order: data.id,
            product: i.product,
            customer: data.customer,
            qty: i.shipped - i.delivered,
            delivered: false,
            tracking: i.tracking,
            carrier: i.carrier,
            historical: true,
          });
      }
    if (kind === "openingAR")
      await db.put("paymentEntries", {
        id: job + "-" + data.id,
        order: data.id,
        customer: data.customer,
        amount: data.paid,
        currency: data.currency,
        actor: u.id,
        at: data.openingARDate,
        action: "opening-balance",
      });
  }
}
