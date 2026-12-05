import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { z } from "zod";
import Decimal from "decimal.js";
import { RecordData, Store, read, transaction, uid } from "./db";
import { notifyCompany, enqueueMail } from "./mail";
import { User, allow } from "./auth";
import { businessDay, businessNow } from "./clock";
import {
  calculateQuoteLine,
  quotedUnitsPerCarton,
  convertedLinePrice,
  pricedQuotationTotal,
  pricingBasis,
  blankQuoteLine,
  quoteDefaults,
  type QuoteSettings,
} from "./container-pricing";
import { tasks, taskAction } from "./tasks";
import {
  commissionAction,
  commissionRows,
  commissionRates,
} from "./commissions";
import {
  financeAction,
  financeRows,
  financialKinds,
  rights,
} from "./trade-finance";
import { productCopy } from "./product-copy";
import { cataloguePricing } from "./pricing";
import { withProductPhoto } from "./product-photo";
import {
  isDemoRate,
  isQueriedRate,
  latestRate,
  stale,
  refreshRates,
  chinaDay,
} from "./fx";

const text = z.string().trim().min(1).max(500);
const amount = z.coerce
  .number()
  .finite()
  .min(0)
  .max(100000000)
  .refine((x) => new Decimal(x).decimalPlaces() <= 2, "金额最多两位小数");
const qty = z.coerce.number().int().min(1).max(1000000);
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (x) =>
      !isNaN(Date.parse(x)) && new Date(x).toISOString().slice(0, 10) === x,
  );
const salesRoles = ["owner", "manager", "sales"];
export const money = (n: Decimal.Value) =>
  new Decimal(n).toDecimalPlaces(2).toNumber();
const fail = (message: string): never => {
  throw new BadRequestException(message);
};
async function required(db: Store, kind: string, id: string) {
  const r = await db.get(kind, id);
  if (!r) throw new NotFoundException("记录不存在 / Not found");
  return r;
}
export async function canCustomer(db: Store, u: User, id: string) {
  const c = await db.get("customers", id);
  if (!c) return false;
  if (u.role === "manager") {
    const member = await db.client.query(
      "SELECT 1 FROM users WHERE id=$1 AND team=$2",
      [c.owner, u.team],
    );
    return !!member.rowCount;
  }
  return u.role === "customer"
    ? u.customer === id
    : u.role === "sales"
      ? c.owner === u.id
      : true;
}
async function scoped(db: Store, u: User, kind: string, id: string) {
  const r = await required(db, kind, id);
  if (!(await canCustomer(db, u, r.customer))) throw new ForbiddenException();
  return r;
}
const publicFields: Record<string, string> = {
  customers:
    "id name en country contact phone email currency address assignedContact",
  products:
    "id sku kind name en category categoryEn spec specEn termsConfirmed unit safe stock reserved price usd lead moq pricingFx photo",
  inquiries:
    "id customer product qty type currency address eta note status items order createdAt",
  quotes:
    "id revision customer inquiry currency total depositPct valid eta balanceDue paymentTerms terms port destination taxNotes note freight fees discount status published customerSnapshot items fx",
  orders:
    "id quote customer currency total paid depositPct valid eta balanceDue paymentTerms terms port destination taxNotes note freight fees discount status released confirmedAt createdAt customerSnapshot items fx",
  contracts:
    "id order customer group version name fileName bytes valid terms currency amount status at signedAt",
  shipments:
    "id order customer product qty mode carrier tracking container eta delivered deliveredAt deliveryNote at",
  notifications: "id customer entity kind title due level read resolved at",
  items:
    "product sku name en spec specEn unit qty price produced shipped delivered reservedStock cancelled",
  fx: "id date rate source simulated stale fetchedAt updateFailed",
  assignedContact: "name",
};
function publicRecord(kind: string, row: any): any {
  if (kind === "products" || kind === "items") row = productCopy(row);
  const result: any = {};
  for (const key of (publicFields[kind] || "").split(" ")) {
    if (
      kind === "products" &&
      row.termsConfirmed === false &&
      ["lead", "moq"].includes(key)
    )
      continue;
    const value = row[key];
    if (value === undefined) continue;
    if (value === null) {
      result[key] = null;
      continue;
    }
    if (key === "customerSnapshot")
      result[key] = publicRecord("customers", value);
    else if (key === "items")
      result[key] = value.map((i: any) => publicRecord("items", i));
    else if (typeof value !== "object") result[key] = value;
    else result[key] = publicRecord(key === "pricingFx" ? "fx" : key, value);
  }
  return result;
}
export function sanitize(value: any, u: User): any {
  if (Array.isArray(value)) return value.map((v) => sanitize(v, u));
  if (!value || typeof value !== "object") return value;
  const result: any = {};
  for (const [k, v] of Object.entries(value)) {
    if (["password", "content", "token"].includes(k)) continue;
    if (
      [
        "cost",
        "margin",
        "costSnapshot",
        "costHistory",
        "costReason",
        "containerPricing",
        "containerPricingHead",
        "containerPricingStamp",
      ].includes(k) &&
      u.role !== "owner"
    )
      continue;
    if (
      u.role === "customer" &&
      [
        "internal",
        "approvers",
        "approvalLog",
        "submittedBy",
        "risk",
        "riskReasons",
        "costHistory",
        "owner",
        "lastFollow",
      ].includes(k)
    )
      continue;
    result[k] = sanitize(v, u);
  }
  return result;
}
export function listedInCatalogue(
  product: RecordData,
  customer?: string,
): boolean {
  return (
    product.listed !== false &&
    (!product.customer || product.customer === customer)
  );
}
export async function customerCatalogue(
  db: Store,
  customer?: string,
): Promise<RecordData[]> {
  const listed = (await db.all("products")).filter((p) =>
    listedInCatalogue(p, customer),
  );
  return (await cataloguePricing(db, listed)).map((p) =>
    publicRecord("products", p),
  );
}

export async function listData(u: User, kind: string): Promise<RecordData[]> {
  if (kind === "tasks") return read((db) => tasks(db, u));
  if (kind === "commissionSummary") return read((db) => commissionRows(db, u));
  if (kind === "commissionRates") {
    allow(u, salesRoles);
    return read(async (db) => [
      { id: "current", ...(await commissionRates(db)) },
    ]);
  }
  if (kind === "tradeAccess")
    return read(async (db) => [{ id: u.id, ...(await rights(db, u)) }]);
  if (kind === "tradeGrants") {
    allow(u, ["owner"]);
    return read((db) => db.all(kind));
  }
  if (financialKinds.includes(kind))
    return read((db) => financeRows(db, u, kind));
  const supported = [
    "customers",
    "products",
    "inquiries",
    "quotes",
    "orders",
    "receipts",
    "shipments",
    "contracts",
    "follows",
    "notifications",
    "mails",
    "audits",
    "rates",
    "ledger",
    "settings",
    "adjustments",
    "paymentEntries",
    "cashEntries",
  ];
  if (!supported.includes(kind)) throw new NotFoundException();
  return read(async (db) => {
    if (
      u.role === "customer" &&
      ![
        "customers",
        "products",
        "inquiries",
        "quotes",
        "orders",
        "shipments",
        "contracts",
        "notifications",
      ].includes(kind)
    )
      throw new ForbiddenException();
    if (kind === "audits") allow(u, ["owner"]);
    if (kind === "mails") allow(u, ["owner", "manager"]);
    if (kind === "rates") allow(u, ["owner", "manager", "sales"]);
    if (kind === "settings") allow(u, ["owner", "manager", "sales"]);
    if (kind === "products" && u.role === "customer")
      return customerCatalogue(db, u.customer);
    let rows = await db.all(kind);
    if (kind === "settings" && u.role !== "owner")
      rows = rows.filter((r) => ["rules", "fx-status"].includes(r.id));
    if (kind === "products")
      rows = (await cataloguePricing(db, rows)).map(productCopy);
    if (kind === "settings" && u.role === "sales")
      rows = rows
        .filter((r) => r.id === "rules")
        .map((r) => ({
          id: r.id,
          orderDays: r.orderDays,
          quoteDays: r.quoteDays,
          customerActive: r.customerActive,
          customerProspect: r.customerProspect,
          approvalHours: r.approvalHours,
          escalationDays: r.escalationDays,
        }));
    if (kind === "rates")
      rows = rows.map((r) => ({
        ...r,
        invalid:
          !r.manual &&
          r.date >
            new Date().toLocaleDateString("en-CA", {
              timeZone: "Asia/Shanghai",
            }),
      }));
    if (kind === "customers") {
      rows = rows.filter((c) =>
        u.role === "customer"
          ? c.id === u.customer
          : u.role === "sales"
            ? c.owner === u.id
            : true,
      );
      if (u.role !== "customer") {
        const rules = await required(db, "settings", "rules");
        const orders = (await db.all("orders")).filter(
          (o) => o.status !== "cancelled",
        );
        rows = rows.map((c) => ({
          ...c,
          maintenanceDue:
            c.next ||
            (c.lastFollow
              ? new Date(
                  Date.parse(c.lastFollow) +
                    86400000 *
                      (orders.some((o) => o.customer === c.id)
                        ? rules.customerActive
                        : rules.customerProspect),
                )
                  .toISOString()
                  .slice(0, 10)
              : null),
        }));
      }
    }
    if (kind === "customers" && u.role === "customer") {
      for (const c of rows) {
        const person = (
          await db.client.query("SELECT name FROM users WHERE id=$1", [c.owner])
        ).rows[0];
        c.assignedContact = { name: person?.name || "" };
      }
    }
    const selected: RecordData[] = [];
    for (const r of rows) {
      if (kind === "customers" && !(await canCustomer(db, u, r.id))) continue;
      if (kind === "mails") {
        if (r.sensitive && u.role !== "owner") continue;
        if (
          u.role === "manager" &&
          !(
            await db.client.query(
              "SELECT 1 FROM users WHERE (id=$1 OR username=$1) AND role IN ('manager','sales') AND team=$2",
              [r.recipient, u.team],
            )
          ).rowCount
        )
          continue;
        if (r.sensitive && r.channel === "smtp")
          r.body = "仅收件人可领取 / Delivered privately";
      }
      if (r.customer && !(await canCustomer(db, u, r.customer))) continue;
      if (
        kind === "quotes" &&
        u.role === "customer" &&
        (!r.published || !["approved", "accepted"].includes(r.status))
      )
        continue;
      if (kind === "notifications" && r.recipient !== u.id) continue;
      selected.push(
        u.role === "customer" ? publicRecord(kind, r) : sanitize(r, u),
      );
    }
    return selected;
  });
}

export function signatureFields(signedAt: unknown, user: User) {
  return { status: "signed", signedAt: day.parse(signedAt), signedBy: user.id };
}
export async function action(
  u: User,
  actionName: string,
  body: unknown,
): Promise<any> {
  if (actionName === "fx-refresh") {
    allow(u, ["owner"]);
    return refreshRates(u.id);
  }
  const b = (body || {}) as any;
  if (
    actionName === "product-photo" ||
    (actionName === "product-save" && b.photoContent !== undefined)
  ) {
    allow(u, ["owner", "manager"]);
    return withProductPhoto(b.photoContent, (photo) =>
      performAction(u, actionName, b, photo),
    );
  }
  return performAction(u, actionName, b);
}

async function performAction(
  u: User,
  actionName: string,
  b: any,
  photo?: string,
) {
  const result = await transaction(async (db) => {
    let out: RecordData;
    switch (actionName) {
      case "task-save":
      case "task-file":
      case "task-status":
        out = await taskAction(db, u, actionName, b);
        break;
      case "commission-rates":
      case "commission-classify":
      case "commission-pay":
        out = await commissionAction(db, u, actionName, b);
        break;
      case "trade-grant":
      case "bill-create":
      case "remittance-create":
      case "remittance-allocate":
      case "freight-save":
      case "freight-pay":
      case "freight-approve":
      case "trade-file":
        out = await financeAction(db, u, actionName, b);
        break;
      case "staff-team": {
        allow(u, ["owner"]);
        const v = z.object({ id: text, team: text }).parse(b);
        const result = await db.client.query(
          "UPDATE users SET team=$2 WHERE id=$1 AND role IN ('manager','sales') RETURNING id,team",
          [v.id, v.team],
        );
        if (!result.rowCount) fail("请选择经理或销售");
        await db.client.query("DELETE FROM sessions WHERE user_id=$1", [v.id]);
        out = result.rows[0];
        break;
      }
      case "customer-profile": {
        allow(u, ["customer"]);
        const v = z
          .object({
            contact: text,
            email: z.email(),
            address: text,
            phone: z.string().max(80).default(""),
          })
          .parse(b);
        const c = await required(db, "customers", u.customer!);
        out = await db.put("customers", { ...c, ...v });
        break;
      }
      case "customer-save": {
        allow(u, salesRoles);
        const v = z
          .object({
            id: text.optional(),
            name: text,
            en: text,
            country: text,
            contact: text,
            email: z.email(),
            currency: z.enum(["CNY", "USD"]),
            address: text,
            owner: text.optional(),
            industry: z.string().max(80).optional(),
            tier: z.enum(["A", "B", "C"]).optional(),
            phone: z.string().max(80).optional(),
            tags: z.array(z.string().max(40)).max(20).optional(),
            since: day.optional(),
          })
          .parse(b);
        if (v.id && !(await canCustomer(db, u, v.id)))
          throw new ForbiddenException();
        const previous = v.id
          ? await required(db, "customers", v.id)
          : undefined;
        const owner =
          u.role === "sales" ? u.id : v.owner || previous?.owner || u.id;
        if (
          !(
            await db.client.query(
              "SELECT id FROM users WHERE id=$1 AND role IN ('sales','manager','owner') AND active=true AND ($2 <> 'manager' OR team=$3)",
              [owner, u.role, u.team],
            )
          ).rowCount
        )
          fail("负责人不存在");
        out = await db.put("customers", {
          ...previous,
          ...v,
          id: v.id || uid("C"),
          owner,
          since: previous?.since || v.since || businessDay(),
          createdAt: previous?.createdAt || businessNow().toISOString(),
          lastFollow: previous?.lastFollow || businessNow().toISOString(),
        });
        break;
      }
      case "product-listing": {
        allow(u, ["owner", "manager"]);
        const p = await required(db, "products", text.parse(b.id));
        out = await db.put("products", {
          ...p,
          listed: z.boolean().parse(b.listed),
        });
        break;
      }
      case "product-photo": {
        const p = await required(db, "products", text.parse(b.id));
        out = await db.put("products", { ...p, photo });
        break;
      }
      case "product-save": {
        allow(u, ["owner", "manager"]);
        const v = z
          .object({
            id: text.optional(),
            sku: text,
            name: text,
            en: text,
            category: text,
            categoryEn: z.string().max(200).optional(),
            internalNotes: z.string().max(3000).optional(),
            termsConfirmed: z.boolean().optional(),
            listed: z.boolean().optional(),
            unit: z.string().trim().min(1).max(20).optional(),
            spec: z.string().max(500).optional(),
            specEn: z.string().max(500).optional(),
            safe: z.coerce.number().int().nonnegative().optional(),
            warehouse: z.string().max(80).optional(),
            costReason: z.string().max(500).optional(),
            moq: qty,
            price: amount,
            usd: amount.optional(),
            cost: amount.optional(),
            lead: qty,
          })
          .parse(b);
        if (
          (await db.all("products")).some(
            (p) => p.sku === v.sku && p.id !== v.id,
          )
        )
          fail("SKU 已存在");
        const old = v.id ? await required(db, "products", v.id) : undefined;
        if (u.role !== "owner" && v.cost !== undefined)
          throw new ForbiddenException("仅管理人员可维护成本");
        if (
          old &&
          v.cost !== undefined &&
          v.cost !== old.cost &&
          !v.costReason?.trim()
        )
          fail("调整成本必须填写原因");
        out = await db.put("products", {
          ...(old ? productCopy(old) : {}),
          ...v,
          id: v.id || uid("P"),
          ...(photo ? { photo } : {}),
          cost:
            u.role === "owner"
              ? (v.cost ?? old?.cost ?? null)
              : (old?.cost ?? null),
          stock: old?.stock || 0,
          reserved: old?.reserved || 0,
          unit: v.unit ?? old?.unit ?? "件",
          costHistory:
            v.cost !== undefined && v.cost !== old?.cost
              ? [
                  ...(old?.costHistory || []),
                  {
                    actor: u.id,
                    at: businessNow().toISOString(),
                    cost: v.cost,
                    reason: v.costReason || "初始成本",
                  },
                ]
              : old?.costHistory || [],
        });
        break;
      }
      case "inquiry-create": {
        allow(u, ["customer", ...salesRoles]);
        const v = z
          .object({
            customer: text.optional(),
            product: text.optional(),
            qty: qty.optional(),
            items: z
              .array(z.object({ product: text, qty }))
              .min(1)
              .max(100)
              .optional(),
            type: z.enum(["inquiry", "order_request"]).default("inquiry"),
            currency: z.enum(["CNY", "USD"]).optional(),
            address: z.string().max(500).optional(),
            eta: day,
            note: z.string().max(2000).default(""),
          })
          .parse(b);
        const customer = u.role === "customer" ? u.customer! : v.customer!;
        if (!(await canCustomer(db, u, customer)))
          throw new ForbiddenException();
        const c = await required(db, "customers", customer);
        const input =
          v.items ||
          (v.product && v.qty ? [{ product: v.product, qty: v.qty }] : []);
        if (
          !input.length ||
          new Set(input.map((i) => i.product)).size !== input.length
        )
          fail(
            "请选择商品并合并重复商品 / Select products and combine duplicate lines",
          );
        const items = [];
        for (const i of input) {
          const p = productCopy(await required(db, "products", i.product));
          if (
            p.listed === false ||
            (u.role === "customer" && !listedInCatalogue(p, u.customer))
          )
            fail("商品不可选 / Product unavailable");
          if (p.termsConfirmed !== false && i.qty < p.moq)
            fail("数量低于 MOQ / Quantity below the minimum");
          items.push({
            ...i,
            name: p.name,
            en: p.en,
            sku: p.sku,
            spec: p.spec,
            specEn: p.specEn,
          });
        }
        out = await db.put("inquiries", {
          ...v,
          items,
          customer,
          id: uid("IQ"),
          currency: v.currency || c.currency,
          address: v.address || c.address,
          status: "new",
          createdBy: u.id,
          createdAt: businessNow().toISOString(),
        });
        break;
      }
      case "inquiry-close": {
        allow(u, salesRoles);
        const i = await scoped(db, u, "inquiries", text.parse(b.id));
        if (i.status !== "new") fail("仅未受理申请可关闭");
        out = await db.put("inquiries", {
          ...i,
          status: "closed",
          closeReason: text.parse(b.reason),
        });
        break;
      }
      case "contract-save": {
        allow(u, salesRoles);
        const v = z
          .object({
            order: text,
            name: text,
            valid: day,
            terms: z.string().max(2000).default(""),
            revisionOf: text.optional(),
          })
          .parse(b);
        const o = await scoped(db, u, "orders", v.order);
        const old = v.revisionOf
          ? await scoped(db, u, "contracts", v.revisionOf)
          : undefined;
        if (old && old.order !== o.id) fail("合同版本不能更换订单");
        const group = old?.group || old?.id || uid("CG");
        out = await db.put("contracts", {
          ...v,
          id: uid("CT"),
          group,
          customer: o.customer,
          currency: o.currency,
          amount: o.total,
          status: "draft",
          version:
            1 +
            Math.max(
              0,
              ...(await db.all("contracts"))
                .filter((c) => (c.group || c.id) === group)
                .map((c) => c.version),
            ),
          at: businessNow().toISOString(),
        });
        break;
      }
      case "contract-sign": {
        allow(u, salesRoles);
        const c = await scoped(db, u, "contracts", text.parse(b.id));
        if (!c.bytes) fail("请先上传签署件");
        if (c.status === "signed") return c;
        out = await db.put("contracts", {
          ...c,
          ...signatureFields(b.signedAt, u),
        });
        break;
      }
      case "order-identifiers": {
        allow(u, salesRoles);
        const order = await scoped(db, u, "orders", text.parse(b.id));
        if (
          b.expected &&
          ((order.poNumber || "") !== b.expected.poNumber ||
            (order.invoiceNumber || "") !== b.expected.invoiceNumber)
        )
          fail("订单编号已更新，请刷新后重新核对");
        out = await db.put("orders", {
          ...order,
          piNumber: order.piNumber || "PI-" + order.id,
          poNumber: z.string().trim().max(100).parse(b.poNumber),
          invoiceNumber: z.string().trim().max(100).parse(b.invoiceNumber),
        });
        break;
      }
      case "container-apply": {
        allow(u, ["owner"]);
        const q = await required(db, "quotes", text.parse(b.id));
        if (q.status !== "draft") fail("请选择可编辑的报价草稿");
        const settings = Object.fromEntries(
          Object.keys(quoteDefaults).map((k) => [
            k,
            z.string().max(32).parse(b.settings?.[k]),
          ]),
        ) as QuoteSettings;
        const margin = z.string().max(32).parse(b.margin);
        const usdRate =
          q.currency === "USD"
            ? 1
            : z.number().finite().positive().parse(b.usdRate);
        const batch = Array.isArray(b.lines);
        const sources = batch
          ? z
              .array(
                z.object({
                  product: text,
                  line: z.record(z.string(), z.unknown()),
                }),
              )
              .min(1)
              .max(100)
              .parse(b.lines)
          : [b];
        const snapshots = { ...q.containerPricing };
        if (batch) {
          if (b.basis !== pricingBasis(q))
            fail("报价行已更新，请刷新后重新核对");
          const selected = new Set(sources.map((r: any) => r.product));
          if (
            selected.size !== sources.length ||
            Object.keys(snapshots).some((id) => !selected.has(id))
          )
            fail("请核对全部已核价商品");
        } else if (
          q.containerPricingHead &&
          (margin !== q.containerPricingHead.margin ||
            usdRate !== q.containerPricingHead.usdRate ||
            Object.keys(quoteDefaults).some(
              (k) =>
                settings[k as keyof QuoteSettings] !==
                q.containerPricingHead.settings[k],
            ))
        ) {
          fail("请从整单核价更新共享参数");
        }
        const items = q.items.map((i: any) => ({ ...i }));
        for (const source of sources) {
          const item = items.find((i: any) => i.product === source.product);
          if (!item) fail("报价行不存在");
          const input = Object.fromEntries(
            Object.keys(blankQuoteLine).map((k) => [
              k,
              z.string().max(500).parse(source.line?.[k]),
            ]),
          ) as typeof blankQuoteLine;
          const line = {
            ...input,
            product: item.name,
            code: item.sku,
            specs: item.spec,
            id: 0,
          };
          z.enum(["USD", "CNY"]).parse(line.currency);
          const price = calculateQuoteLine(line, settings, margin);
          if (!price)
            throw new BadRequestException("请核对箱规、箱数、费用及利润");
          const packing = quotedUnitsPerCarton(item.unit, Number(line.packing));
          if (!packing || Number(line.quantity) * packing !== item.qty)
            fail("箱数乘计价单位数须等于本行数量");
          const { unitPrice } = convertedLinePrice(
            price.customerUnit,
            usdRate,
            packing,
            item.qty,
          );
          if (
            source.expected &&
            (source.expected.price !== item.price ||
              source.expected.qty !== item.qty ||
              source.expected.currency !== q.currency ||
              source.expected.unit !== item.unit)
          )
            fail("报价行已更新，请刷新后重新核对");
          amount.parse(unitPrice);
          item.price = unitPrice;
          snapshots[item.product] = { settings, line, margin, price, usdRate };
        }
        const total = pricedQuotationTotal(
          items,
          q.freight || 0,
          q.fees || 0,
          q.discount || 0,
        );
        if (total <= 0 || total > 1e10) fail("核价后的报价金额无效");
        out = await db.put("quotes", {
          ...q,
          items,
          total,
          containerPricing: snapshots,
          containerPricingStamp: uid("PRC"),
          ...(batch
            ? { containerPricingHead: { settings, margin, usdRate } }
            : {}),
        });
        break;
      }
      case "quote-save": {
        allow(u, salesRoles);
        const v = z
          .object({
            id: text.optional(),
            revisionOf: text.optional(),
            inquiry: text.optional(),
            customer: text,
            currency: z.enum(["CNY", "USD"]),
            items: z
              .array(z.object({ product: text, qty, price: amount }))
              .min(1)
              .max(100),
            depositPct: z.coerce.number().min(0).max(100),
            balanceDue: day.optional(),
            taxNotes: z.string().max(1000).default(""),
            paymentTerms: z.string().max(1000).optional(),
            valid: day,
            eta: day,
            fxId: text.optional(),
            freight: amount.default(0),
            fees: amount.default(0),
            discount: amount.default(0),
            note: z.string().max(2000).default(""),
            terms: text.default("FOB"),
            port: z.string().max(200).default(""),
            destination: z.string().max(200).default(""),
          })
          .parse(b);
        if (!(await canCustomer(db, u, v.customer)))
          throw new ForbiddenException();
        if (v.inquiry) {
          const inquiry = await scoped(db, u, "inquiries", v.inquiry);
          if (["closed", "ordered"].includes(inquiry.status))
            fail("申请已关闭或已转订单");
          if (inquiry.customer !== v.customer) fail("询价客户与报价客户不一致");
          await db.put("inquiries", { ...inquiry, status: "quoted" });
        }
        const previous = v.id ? await scoped(db, u, "quotes", v.id) : undefined;
        if (previous && previous.status !== "draft")
          fail("冻结版本不能修改，请创建新版本");
        const revision = v.revisionOf
          ? await scoped(db, u, "quotes", v.revisionOf)
          : undefined;
        if (revision?.status === "accepted")
          fail("已成交报价不能修订，请新建报价");
        if (v.id && v.revisionOf) fail("草稿编辑与修订不能同时指定");
        if (new Set(v.items.map((i) => i.product)).size !== v.items.length)
          fail("同一商品请合并数量");
        const fx =
          v.currency === "USD"
            ? v.fxId
              ? previous?.fx?.id === v.fxId
                ? previous.fx
                : await required(db, "rates", v.fxId)
              : previous?.fx || (await latestRate(db))
            : undefined;
        if (v.currency === "USD" && !fx) fail("缺少可用汇率");
        if (
          fx?.simulated &&
          (process.env.VESTA_MODE === "operations" ||
            process.env.NODE_ENV === "production")
        )
          fail("正式运营不可采用模拟汇率");
        if (
          fx &&
          (fx.invalid ||
            !Number.isFinite(Number(fx.rate)) ||
            Number(fx.rate) <= 0 ||
            (!fx.manual &&
              fx.date >
                new Date().toLocaleDateString("en-CA", {
                  timeZone: "Asia/Shanghai",
                })))
        )
          fail("汇率日期无效，请选择可用版本");
        const items: Array<{
          product: string;
          qty: number;
          price: number;
          [key: string]: any;
        }> = [];
        let total = new Decimal(0);
        for (const item of v.items) {
          const p = productCopy(await required(db, "products", item.product));
          if (p.listed === false) fail("商品已下架 / Product withdrawn");
          if (item.qty < p.moq) fail("商品数量低于 MOQ");
          const line = {
            ...item,
            price: money(item.price),
            name: p.name,
            en: p.en,
            sku: p.sku,
            spec: p.spec || "",
            specEn: p.specEn || "",
            unit: p.unit || "件",
            cost: p.cost,
            listPrice:
              v.currency === "USD"
                ? money(new Decimal(p.price).div(fx!.rate))
                : p.price,
            produced: 0,
            shipped: 0,
            delivered: 0,
          };
          items.push(line);
          total = total.plus(new Decimal(line.price).times(line.qty));
        }
        total = total.plus(v.freight).plus(v.fees).minus(v.discount);
        if (total.lte(0) || total.gt(1e10)) fail("报价总额无效");
        const customer = await required(db, "customers", v.customer);
        const group = revision?.group || previous?.group || uid("QG");
        const revisionNo = revision
          ? Math.max(
              ...(await db.all("quotes"))
                .filter((q) => q.group === group)
                .map((q) => q.revision),
            ) + 1
          : previous?.revision || 1;
        out = await db.put("quotes", {
          ...previous,
          ...v,
          containerPricingHead:
            (previous || revision)?.currency === v.currency
              ? (previous || revision)?.containerPricingHead
              : undefined,
          containerPricing: Object.fromEntries(
            Object.entries(
              (previous || revision)?.containerPricing || {},
            ).filter(([key]) => {
              const base = previous || revision;
              const old = base?.items.find((i: any) => i.product === key);
              return (
                base?.currency === v.currency &&
                old &&
                items.some(
                  (i) =>
                    i.product === key &&
                    i.unit === old.unit &&
                    i.qty === old.qty &&
                    i.price === old.price,
                )
              );
            }),
          ),
          id: previous?.id || uid("QT"),
          group,
          revision: revisionNo,
          balanceDue:
            v.balanceDue ||
            new Date(Date.parse(v.eta + "T00:00:00Z") + 7 * 86400000)
              .toISOString()
              .slice(0, 10),
          paymentTerms:
            v.paymentTerms || `预付 ${v.depositPct}%，余款于约定日期结清`,
          items,
          total: money(total),
          fx,
          customerSnapshot: customer,
          createdBy: previous?.createdBy || u.id,
          status: "draft",
          published: false,
          approvalLog: [],
          createdAt: previous?.createdAt || businessNow().toISOString(),
        });
        break;
      }
      case "quote-submit": {
        allow(u, salesRoles);
        const q = await scoped(db, u, "quotes", text.parse(b.id));
        if (q.status !== "draft") fail("仅草稿可提交");
        if (q.valid < businessDay()) fail("报价已过期");
        if (q.items.some((i: any) => i.cost == null))
          fail("存在未核定成本，请管理人员维护");
        if (
          q.fx &&
          stale(q.fx) &&
          !isQueriedRate(q.fx) &&
          !q.fx.confirmedBy &&
          !isDemoRate(q.fx)
        )
          fail("历史汇率已过期，请在草稿中使用最近查询汇率");
        const rule = await required(db, "settings", "rules");
        const rate =
          q.currency === "USD" ? new Decimal(q.fx.rate) : new Decimal(1);
        const cost = q.items.reduce(
          (sum: Decimal, i: any) => sum.plus(new Decimal(i.cost).times(i.qty)),
          new Decimal(0),
        );
        const converted = new Decimal(q.total).times(rate);
        const risk =
          converted.gte(rule.riskAmount) ||
          q.items.some((i: any) => i.price < i.listPrice * rule.discount) ||
          converted.minus(cost).div(converted).lt(rule.margin) ||
          q.depositPct < rule.depositPct;
        const creator = (
          await db.client.query("SELECT role,team FROM users WHERE id=$1", [
            q.createdBy,
          ])
        ).rows[0];
        if (!creator) fail("报价创建人待核对");
        const account = await required(db, "customers", q.customer);
        const requiredRoles =
          creator.role === "owner"
            ? risk
              ? ["manager", "owner"]
              : ["manager"]
            : creator.role === "manager"
              ? ["owner"]
              : risk
                ? ["manager", "owner"]
                : ["manager"];
        const approvers: string[] = [];
        for (const role of requiredRoles) {
          const candidate = (
            await db.client.query(
              "SELECT id FROM users WHERE role=$1 AND active=true AND id<>$2 AND id<>$3 AND (role<>'manager' OR team=(SELECT team FROM users WHERE id=$4)) ORDER BY (id=$1) DESC,id LIMIT 1",
              [role, u.id, q.createdBy, account.owner],
            )
          ).rows[0];
          if (!candidate) fail("缺少独立审批人，请管理配置其他有效账号");
          approvers.push(candidate.id);
        }
        out = await db.put("quotes", {
          ...q,
          status: "pending",
          submittedBy: u.id,
          approvers,
          step: 0,
          risk,
          riskReasons: [
            converted.gte(rule.riskAmount) ? "金额超过审批阈值" : "",
            q.items.some((i: any) => i.price < i.listPrice * rule.discount)
              ? "售价低于折扣阈值"
              : "",
            converted.minus(cost).div(converted).lt(rule.margin)
              ? "需管理复核定价"
              : "",
            q.depositPct < rule.depositPct ? "预付款比例不足" : "",
          ].filter(Boolean),
          submittedAt: businessNow().toISOString(),
          stepStartedAt: businessNow().toISOString(),
        });
        break;
      }
      case "quote-decide": {
        allow(u, ["owner", "manager"]);
        const v = z
          .object({ id: text, approve: z.boolean(), note: text })
          .parse(b);
        const q = await scoped(db, u, "quotes", v.id);
        if (
          q.status !== "pending" ||
          q.approvers[q.step] !== u.id ||
          q.submittedBy === u.id ||
          q.createdBy === u.id
        )
          throw new ForbiddenException("不允许审批自己的版本或非当前节点");
        const step = q.step + 1;
        out = await db.put("quotes", {
          ...q,
          step,
          stepStartedAt: businessNow().toISOString(),
          status: v.approve
            ? step === q.approvers.length
              ? "approved"
              : "pending"
            : "rejected",
          approvalLog: [
            ...q.approvalLog,
            {
              actor: u.id,
              approve: v.approve,
              note: v.note,
              at: businessNow().toISOString(),
            },
          ],
        });
        break;
      }
      case "quote-reassign": {
        allow(u, ["owner"]);
        const q = await required(db, "quotes", text.parse(b.id));
        if (q.status !== "pending") fail("仅待审批报价可改派");
        const old = q.approvers[q.step];
        const candidate = text.parse(b.approver);
        const account = await required(db, "customers", q.customer);
        const eligible = await db.client.query(
          "SELECT 1 FROM users n JOIN users o ON o.id=$2 WHERE n.id=$1 AND n.active AND n.role=o.role AND (n.role<>'manager' OR n.team=(SELECT team FROM users WHERE id=$3))",
          [candidate, old, account.owner],
        );
        if (
          !eligible.rowCount ||
          [q.createdBy, q.submittedBy, ...q.approvers].includes(candidate)
        )
          fail("请选择独立且有权限的审批人");
        const approvers = [...q.approvers];
        approvers[q.step] = candidate;
        out = await db.put("quotes", {
          ...q,
          approvers,
          stepStartedAt: businessNow().toISOString(),
          reassignments: [
            ...(q.reassignments || []),
            {
              from: old,
              to: candidate,
              actor: u.id,
              reason: text.parse(b.reason),
              at: businessNow().toISOString(),
            },
          ],
        });
        break;
      }
      case "quote-publish": {
        allow(u, salesRoles);
        const q = await scoped(db, u, "quotes", text.parse(b.id));
        if (
          (await db.all("quotes")).some(
            (v) =>
              v.group === q.group &&
              (v.status === "accepted" ||
                (v.published && v.revision > q.revision)),
          )
        )
          fail("已有更高版本发布或已成交");
        if (q.status !== "approved") fail("仅审批通过的报价可发布");
        // A later approved revision supersedes other unaccepted versions in this group.
        for (const old of (await db.all("quotes")).filter(
          (x) =>
            x.group === q.group && x.id !== q.id && x.status !== "accepted",
        ))
          await db.put("quotes", { ...old, published: false });
        out = await db.put("quotes", { ...q, published: true });
        await notifyCompany(
          db,
          q.customer,
          "quotes",
          q.id,
          "quote-publish",
          "新报价 / Quotation published",
        );
        break;
      }
      case "quote-accept": {
        allow(u, ["customer"]);
        const q = await scoped(db, u, "quotes", text.parse(b.id));
        const existing = (await db.all("orders")).find((o) => o.quote === q.id);
        if (existing) return existing;
        if (q.status !== "approved" || !q.published || q.valid < businessDay())
          fail(
            "报价未发布、已过期或已作废 / Quotation is unavailable or expired",
          );
        if ((await db.all("orders")).some((o) => o.quoteGroup === q.group))
          fail(
            "同一报价系列已成交 / Another revision has already been accepted",
          );
        const orderId = uid("SO");
        if (await db.get("orders", orderId)) fail("订单编号冲突，请重试");
        out = await db.put("orders", {
          ...q,
          id: orderId,
          piNumber: "PI-" + orderId,
          quote: q.id,
          quoteGroup: q.group,
          confirmedAt: businessNow().toISOString(),
          status: "confirmed",
          released: false,
          paid: 0,
          createdAt: businessNow().toISOString(),
        });
        await db.put("quotes", { ...q, status: "accepted" });
        if (q.inquiry) {
          const inquiry = await db.get("inquiries", q.inquiry);
          if (inquiry)
            await db.put("inquiries", {
              ...inquiry,
              status: "ordered",
              order: out.id,
            });
        }
        break;
      }
      case "receipt-create": {
        allow(u, salesRoles);
        const v = z
          .object({
            transaction: text,
            collectionKind: z.enum(["deposit", "balance"]).optional(),
            key: text.optional(),
            customer: text.optional(),
            receivedAt: day.optional(),
            settlementRate: z.coerce.number().positive().finite().optional(),
            currency: z.enum(["CNY", "USD"]),
            amount: amount.refine((x) => x > 0),
            allocations: z
              .array(
                z.object({ order: text, amount: amount.refine((x) => x > 0) }),
              )
              .max(100),
            note: text,
          })
          .parse(b);
        const signature = JSON.stringify([u.id, actionName, v]);
        if (v.key) {
          const prior = await db.get("operations", v.key);
          if (prior) {
            if (prior.signature !== signature) fail("幂等键冲突");
            await scoped(db, u, "receipts", prior.result.id);
            return prior.result;
          }
        }
        if (
          (await db.all("receipts")).some(
            (r) => r.transaction === v.transaction,
          )
        )
          fail("交易号已登记");
        if (
          new Set(v.allocations.map((x) => x.order)).size !==
          v.allocations.length
        )
          fail("订单分配重复");
        if (
          new Decimal(
            v.allocations.reduce(
              (s, x) => money(new Decimal(s).plus(x.amount)),
              0,
            ),
          ).gt(v.amount)
        )
          fail("核销分配超过收款总额");
        for (const a of v.allocations) {
          const o = await scoped(db, u, "orders", a.order);
          if (o.status !== "confirmed") fail("订单不在可收款状态");
          if (o.currency !== v.currency) fail("币种不一致");
          if (a.amount > money(new Decimal(o.total).minus(o.paid)))
            fail("超过订单未结余额");
        }
        const customer = v.allocations.length
          ? (await required(db, "orders", v.allocations[0].order)).customer
          : v.customer;
        if (
          !customer ||
          (v.customer && v.customer !== customer) ||
          !(await canCustomer(db, u, customer))
        )
          fail("请选择正确的付款客户");
        for (const a of v.allocations)
          if ((await required(db, "orders", a.order)).customer !== customer)
            fail("一笔收款仅支持同一客户");
        out = await db.put("receipts", {
          ...v,
          amount: money(v.amount),
          collectionKind: v.collectionKind,
          allocations: v.allocations.map((a) => ({
            ...a,
            amount: money(a.amount),
          })),
          customer: customer,
          id: uid("RC"),
          status: "pending",
          createdBy: u.id,
          createdAt: businessNow().toISOString(),
        });
        if (v.key)
          await db.put("operations", { id: v.key, signature, result: out });
        break;
      }
      case "receipt-allocate":
      case "receipt-unallocate":
      case "receipt-verify":
      case "receipt-reverse": {
        allow(u, ["owner"]);
        const r = await scoped(db, u, "receipts", text.parse(b.id));
        const reversing = actionName === "receipt-reverse";
        const verifying = actionName === "receipt-verify";
        const edit = !reversing && !verifying;
        const negative = reversing || actionName === "receipt-unallocate";
        const at = businessNow().toISOString();
        const allocations: { order: string; amount: number }[] =
          structuredClone(r.allocations);
        const change = edit
          ? z
              .object({
                order: text,
                amount: amount.refine((x) => x > 0),
                key: text,
              })
              .parse(b)
          : undefined;
        const reason = negative ? text.parse(b.reason) : undefined;
        const signature = JSON.stringify([
          u.id,
          r.id,
          actionName,
          change?.order,
          change?.amount,
          reason,
        ]);
        const key =
          change?.key || (b.key === undefined ? undefined : text.parse(b.key));
        if (key) {
          const previous = await db.get("operations", key);
          if (previous) {
            if (previous.signature !== signature) fail("幂等键冲突");
            return previous.result;
          }
        }
        if (
          (verifying && r.status === "verified") ||
          (reversing && r.status === "reversed")
        )
          return r;
        if (r.status !== (verifying ? "pending" : "verified"))
          fail("收款状态不允许此操作");
        const changes = change ? [change] : allocations;
        if (change) {
          const current = allocations.find((x) => x.order === change.order);
          const value = money(
            new Decimal(current?.amount || 0).plus(
              negative ? -change.amount : change.amount,
            ),
          );
          if (value < 0) fail("超过本单已核销金额");
          if (current) current.amount = value;
          else allocations.push({ order: change.order, amount: value });
          if (
            allocations
              .reduce((sum, x) => sum.plus(x.amount), new Decimal(0))
              .gt(r.amount)
          )
            fail("超过收款可分配余额");
        }
        for (const a of changes) {
          if (!a.amount) continue;
          const o = await scoped(db, u, "orders", a.order);
          if (
            o.customer !== r.customer ||
            o.currency !== r.currency ||
            o.status === "cancelled" ||
            (!negative && o.status !== "confirmed")
          )
            fail("订单状态、客户或币种不允许核销");
          const delta = negative ? -a.amount : a.amount;
          const paid = money(new Decimal(o.paid).plus(delta));
          if (paid < 0 || paid > o.total) fail("核销金额超出余额");
          await db.put("orders", {
            ...o,
            paid,
            released:
              o.released &&
              paid >= money(new Decimal(o.total).times(o.depositPct).div(100)),
            status:
              paid === o.total &&
              o.items.every((i: any) => i.delivered === i.qty)
                ? "completed"
                : "confirmed",
          });
          await db.put("paymentEntries", {
            id: uid("PE"),
            receipt: r.id,
            customer: r.customer,
            order: o.id,
            currency: r.currency,
            amount: delta,
            actor: u.id,
            at,
            reason,
            action: actionName,
          });
        }
        if (verifying || reversing) {
          await db.put("cashEntries", {
            id: uid("CASH"),
            receipt: r.id,
            customer: r.customer,
            currency: r.currency,
            amount: reversing ? -r.amount : r.amount,
            effectiveDate: reversing ? businessDay() : r.receivedAt || null,
            action: actionName,
            actor: u.id,
            at,
            reason,
          });
        }
        out = await db.put("receipts", {
          ...r,
          originalAllocations: r.originalAllocations || r.allocations,
          allocations: allocations.filter((a) => a.amount > 0),
          status: reversing ? "reversed" : "verified",
          verifiedBy: verifying ? u.id : r.verifiedBy,
          ...(reversing ? { reversedBy: u.id, reversedAt: at, reason } : {}),
          ...(verifying ? { verifiedAt: at } : {}),
        });
        if (key)
          await db.put("operations", {
            id: key,
            signature,
            result: out,
          });
        break;
      }
      case "order-release": {
        allow(u, ["manager"]);
        const o = await scoped(db, u, "orders", text.parse(b.id));
        if (o.status !== "confirmed") fail("订单状态不允许生产");
        if (o.paid < money(new Decimal(o.total).times(o.depositPct).div(100)))
          fail("已核实预付款不足");
        out = await db.put("orders", { ...o, released: true });
        break;
      }
      case "stock-reserve":
      case "stock-release":
      case "order-produce":
      case "order-ship": {
        allow(u, ["manager"]);
        const v = z
          .object({
            id: text,
            key: text,
            product: text,
            qty,
            carrier: text.optional(),
            tracking: text.optional(),
            mode: z.enum(["express", "sea", "pickup"]).default("express"),
            container: z.string().max(100).optional(),
            eta: day.optional(),
          })
          .parse(b);
        const o = await scoped(db, u, "orders", v.id);
        const old = await db.get("operations", v.key);
        if (old) {
          if (
            old.action !== actionName ||
            old.entity !== v.id ||
            (old.signature && old.signature !== JSON.stringify(v))
          )
            fail("幂等键已用于其他操作");
          return old.result || o;
        }
        if (o.status !== "confirmed") fail("订单不在履约状态");
        if (
          actionName !== "stock-release" &&
          (!o.released ||
            o.paid < money(new Decimal(o.total).times(o.depositPct).div(100)))
        )
          fail("请先核实预付款并释放履约");
        const index = o.items.findIndex((i: any) => i.product === v.product);
        if (index < 0) fail("订单无此商品");
        const i = { ...o.items[index] },
          p = await required(db, "products", v.product);
        const ship = actionName === "order-ship";
        if (ship) {
          text.parse(v.carrier);
          text.parse(v.tracking);
          if (v.mode === "sea" && !v.container?.trim()) fail("海运请填写柜号");
          if (i.shipped + v.qty > i.produced + (i.reservedStock || 0))
            fail("发货超过已生产数量");
          if (p.stock < v.qty || p.reserved < v.qty) fail("预留库存不足");
          i.shipped += v.qty;
          p.stock -= v.qty;
          p.reserved -= v.qty;
          const shipment = await db.put("shipments", {
            id: uid("SH"),
            order: o.id,
            customer: o.customer,
            product: v.product,
            qty: v.qty,
            carrier: v.carrier,
            tracking: v.tracking,
            mode: v.mode,
            container: v.container,
            eta: v.eta,
            delivered: false,
            at: businessNow().toISOString(),
          });
          await notifyCompany(
            db,
            o.customer,
            "orders",
            o.id,
            "shipped-" + shipment.id,
            "订单已发运 / Shipment dispatched",
          );
        } else if (actionName === "stock-reserve") {
          if (
            p.stock - p.reserved < v.qty ||
            i.produced + (i.reservedStock || 0) + v.qty > i.qty
          )
            fail("现货不足或超过本单需求");
          i.reservedStock = (i.reservedStock || 0) + v.qty;
          p.reserved += v.qty;
        } else if (actionName === "stock-release") {
          if (
            v.qty >
            Math.min(
              i.reservedStock || 0,
              i.produced + (i.reservedStock || 0) - i.shipped,
            )
          )
            fail("超过可释放的现货");
          i.reservedStock -= v.qty;
          p.reserved -= v.qty;
        } else {
          if (i.produced + (i.reservedStock || 0) + v.qty > i.qty)
            fail("生产超过订单数量");
          i.produced += v.qty;
          p.stock += v.qty;
          p.reserved += v.qty;
        }
        o.items[index] = i;
        await db.put("products", p);
        await db.put("ledger", {
          id: uid("LG"),
          product: p.id,
          order: o.id,
          customer: o.customer,
          qty: ship ? -v.qty : actionName === "order-produce" ? v.qty : 0,
          reservedDelta:
            ship || actionName === "stock-release" ? -v.qty : v.qty,
          type: ship
            ? "shipment"
            : actionName === "order-produce"
              ? "production"
              : actionName,
          actor: u.id,
          at: businessNow().toISOString(),
        });
        await db.put("operations", {
          id: v.key,
          action: actionName,
          entity: v.id,
          signature: JSON.stringify(v),
          result: o,
        });
        out = await db.put("orders", o);
        break;
      }
      case "shipment-deliver": {
        allow(u, ["manager"]);
        const s = await scoped(db, u, "shipments", text.parse(b.id));
        if (s.delivered) return s;
        await notifyCompany(
          db,
          s.customer,
          "orders",
          s.order,
          "delivered-" + s.id,
          "货物已签收 / Delivery recorded",
        );
        const o = await required(db, "orders", s.order);
        const i = o.items.find((i: any) => i.product === s.product);
        i.delivered += s.qty;
        await db.put("orders", {
          ...o,
          status:
            o.paid === o.total &&
            o.items.every((i: any) => i.delivered === i.qty)
              ? "completed"
              : "confirmed",
        });
        out = await db.put("shipments", {
          ...s,
          delivered: true,
          deliveredAt: b.deliveredAt ? day.parse(b.deliveredAt) : businessDay(),
          deliveryNote: z
            .string()
            .max(1000)
            .parse(b.note || ""),
        });
        break;
      }
      case "follow-create": {
        allow(u, salesRoles);
        const v = z
          .object({
            customer: text,
            note: z.string().trim().min(5).max(1000),
            next: day,
            channel: z
              .enum([
                "电话",
                "邮件",
                "即时消息",
                "拜访",
                "视频会议",
                "内部进度",
              ])
              .default("邮件"),
            occurred: z.string().datetime({ offset: true }).optional(),
            syncCustomer: z.boolean().default(false),
            kind: z
              .enum(["customers", "quotes", "orders"])
              .default("customers"),
            entity: text.optional(),
          })
          .parse(b);
        if (!(await canCustomer(db, u, v.customer)))
          throw new ForbiddenException();
        const c = await required(db, v.kind, v.entity || v.customer);
        if ((v.kind === "customers" ? c.id : c.customer) !== v.customer)
          throw new ForbiddenException();
        const occurred = v.occurred || businessNow().toISOString();
        if (Date.parse(occurred) > Date.now() + 60000)
          fail("实际沟通时间不能晚于当前时间");
        if (v.next < chinaDay(new Date(occurred)))
          fail("下次计划不能早于实际沟通日期");
        if (v.kind === "orders" && c.status !== "confirmed")
          fail("已结束订单请改为客户维护");
        const updateClock = async (kind: string, target: RecordData) => {
          if (
            !target.lastFollow ||
            Date.parse(occurred) >= Date.parse(target.lastFollow)
          )
            await db.put(kind, {
              ...target,
              lastFollow: occurred,
              next: v.next,
            });
        };
        await updateClock(v.kind, c);
        if (v.syncCustomer && v.kind !== "customers") {
          if (v.channel === "内部进度") fail("内部进度不能同步为客户沟通");
          await updateClock(
            "customers",
            await required(db, "customers", v.customer),
          );
        }
        out = await db.put("follows", {
          ...v,
          occurred,
          id: uid("FL"),
          actor: u.id,
          at: businessNow().toISOString(),
        });
        break;
      }
      case "fx-manual": {
        allow(u, ["owner"]);
        const v = z
          .object({
            rate: z.coerce.number().positive().max(1000),
            reason: text,
            date: day,
          })
          .parse(b);
        out = await db.put("rates", {
          id: uid("FX"),
          base: "USD",
          quote: "CNY",
          rate: String(v.rate),
          date: v.date,
          source: "Finance manual",
          manual: true,
          reason: v.reason,
          confirmedBy: u.id,
          fetchedAt: businessNow().toISOString(),
        });
        break;
      }
      case "fx-confirm": {
        allow(u, ["owner"]);
        const r = await required(db, "rates", text.parse(b.id));
        const reason = text.parse(b.reason);
        out = await db.put("rates", {
          ...r,
          id: uid("FX"),
          manual: true,
          confirmedBy: u.id,
          reason,
          fetchedAt: businessNow().toISOString(),
        });
        break;
      }
      case "notification-read": {
        const r = await required(db, "notifications", text.parse(b.id));
        if (r.recipient !== u.id) throw new ForbiddenException();
        out = await db.put("notifications", { ...r, read: true });
        break;
      }
      case "rules-save": {
        allow(u, ["owner"]);
        const days = z.coerce.number().int().min(1).max(365);
        const v = z
          .object({
            orderDays: days,
            quoteDays: days,
            customerProspect: days,
            customerActive: days,
            escalationDays: days,
            approvalHours: z.coerce.number().int().min(1).max(168),
            riskAmount: amount.refine((x) => x > 0),
            discount: z.coerce.number().positive().max(1),
            margin: z.coerce.number().min(0).max(1),
            depositPct: z.coerce.number().min(0).max(100),
          })
          .parse(b);
        out = await db.put("settings", { id: "rules", ...v });
        break;
      }
      case "quote-void": {
        allow(u, salesRoles);
        const q = await scoped(db, u, "quotes", text.parse(b.id));
        if (q.status === "accepted") fail("已成交报价不能作废");
        out = await db.put("quotes", {
          ...q,
          status: "void",
          published: false,
          voidReason: text.parse(b.reason),
        });
        break;
      }
      case "order-cancel": {
        allow(u, ["owner", "manager"]);
        const o = await scoped(db, u, "orders", text.parse(b.id));
        if (
          o.items.some((i: any) => i.produced > 0 || i.reservedStock > 0) ||
          o.paid > 0
        )
          fail(
            "已有生产或回款，需先走人工业务核对；当前只允许取消未履约、未收款订单",
          );
        out = await db.put("orders", {
          ...o,
          status: "cancelled",
          cancelReason: text.parse(b.reason),
        });
        break;
      }
      case "order-cancel-remainder": {
        allow(u, ["owner", "manager"]);
        const v = z
          .object({ id: text, product: text, qty, reason: text, key: text })
          .parse(b);
        const o = await scoped(db, u, "orders", v.id);
        const op = await db.get("operations", v.key);
        if (op) {
          if (
            op.entity !== o.id ||
            op.action !== actionName ||
            (op.signature && op.signature !== JSON.stringify(v))
          )
            fail("幂等键冲突");
          return op.result || o;
        }
        if (o.status !== "confirmed") fail("订单不在履约状态");
        const i = o.items.find((i: any) => i.product === v.product);
        if (!i || v.qty > i.qty - i.produced - (i.reservedStock || 0))
          fail("只能取消尚未生产的数量");
        const originalItems = o.originalItems || structuredClone(o.items);
        const originalTotal = o.originalTotal ?? o.total;
        i.qty -= v.qty;
        i.cancelled = (i.cancelled || 0) + v.qty;
        const empty = o.items.every((i: any) => i.qty === 0);
        const total = empty
          ? 0
          : money(
              o.items
                .reduce(
                  (sum: Decimal, i: any) =>
                    sum.plus(new Decimal(i.price).times(i.qty)),
                  new Decimal(0),
                )
                .plus(o.freight || 0)
                .plus(o.fees || 0)
                .minus(o.discount || 0),
            );
        if (total < 0 || o.paid > total)
          fail("取消后已收超过新总额或总额无效，请先由管理冲正并核对条款");
        out = await db.put("orders", {
          ...o,
          originalItems,
          originalTotal,
          total,
          status: empty
            ? "cancelled"
            : o.paid === total &&
                o.items.every((i: any) => i.delivered === i.qty)
              ? "completed"
              : "confirmed",
          amendments: [
            ...(o.amendments || []),
            {
              product: v.product,
              qty: v.qty,
              reason: v.reason,
              actor: u.id,
              at: businessNow().toISOString(),
            },
          ],
        });
        await db.put("operations", {
          id: v.key,
          action: actionName,
          entity: o.id,
          signature: JSON.stringify(v),
          result: out,
        });
        break;
      }
      case "mail-retry": {
        allow(u, ["owner"]);
        const job = await required(db, "mails", text.parse(b.id));
        if (
          job.sensitive ||
          job.channel !== "smtp" ||
          !["failed", "restore-review"].includes(job.status)
        )
          fail("请为身份验证邮件重新申请有效链接，或检查邮件状态");
        out = await db.put("mails", {
          ...job,
          status: "queued",
          nextAttempt: 0,
          attempts: 0,
        });
        break;
      }
      case "adjustment-create": {
        allow(u, ["manager"]);
        const v = z
          .object({
            product: text,
            key: text.optional(),
            qty: z.coerce
              .number()
              .int()
              .min(-1000000)
              .max(1000000)
              .refine((x) => x !== 0),
            reason: text,
          })
          .parse(b);
        const signature = JSON.stringify([actionName, u.id, v]);
        if (v.key) {
          const previous = await db.get("operations", v.key);
          if (previous) {
            if (previous.signature !== signature) fail("幂等键冲突");
            return previous.result;
          }
        }
        await required(db, "products", v.product);
        out = await db.put("adjustments", {
          ...v,
          id: uid("ADJ"),
          createdBy: u.id,
          status: "pending",
        });
        if (v.key)
          await db.put("operations", { id: v.key, signature, result: out });
        break;
      }
      case "adjustment-approve": {
        allow(u, ["owner"]);
        const r = await required(db, "adjustments", text.parse(b.id));
        if (r.status === "approved") return r;
        const p = await required(db, "products", r.product);
        if (p.stock + r.qty < p.reserved) fail("调整后库存少于预留库存");
        await db.put("products", { ...p, stock: p.stock + r.qty });
        await db.put("ledger", {
          id: uid("LG"),
          product: p.id,
          qty: r.qty,
          type: "adjustment",
          actor: u.id,
          at: businessNow().toISOString(),
        });
        out = await db.put("adjustments", {
          ...r,
          status: "approved",
          approvedBy: u.id,
        });
        break;
      }
      default:
        throw new NotFoundException("未知操作");
    }
    await db.audit(u.id, actionName, out.id);
    return out;
  });
  if (u.role === "customer") {
    const kind: Record<string, string> = {
      "quote-accept": "orders",
      "customer-profile": "customers",
      "inquiry-create": "inquiries",
      "notification-read": "notifications",
    };
    return publicRecord(kind[actionName], result);
  }
  return sanitize(result, u);
}

export async function scanReminders() {
  return transaction(async (db) => {
    const rule = await required(db, "settings", "rules");
    const now = businessNow().getTime();
    let added = 0;
    const employees = (
      await db.client.query(
        "SELECT id,team,role,email,active FROM users WHERE role IN ('owner','manager','sales') ORDER BY (id='owner') DESC,id",
      )
    ).rows;
    const finance = employees.find((e) => e.role === "owner" && e.active);
    const candidates: any[] = [];
    const customers = await db.all("customers");
    const owners = new Map(
      customers.map((c) => [c.id, employees.find((e) => e.id === c.owner)]),
    );
    for (const c of customers) {
      const active = (await db.all("orders")).some(
        (o) => o.customer === c.id && o.status !== "cancelled",
      );
      const due = c.next
        ? Date.parse(c.next + "T09:00:00+08:00")
        : Date.parse(c.lastFollow) +
          86400000 * (active ? rule.customerActive : rule.customerProspect);
      candidates.push({
        customer: c.id,
        entity: c.id,
        recipient: c.owner,
        title: "客户维护到期 / Customer follow-up",
        due,
      });
    }
    for (const q of await db.all("quotes")) {
      if (q.status === "pending")
        candidates.push({
          customer: q.customer,
          entity: q.id,
          recipient: q.approvers[q.step],
          title: "报价审批逾期 / Approval overdue",
          due:
            Date.parse(q.stepStartedAt || q.submittedAt) +
            rule.approvalHours * 3600000,
        });
      if (q.status === "approved" && q.published)
        candidates.push({
          customer: q.customer,
          entity: q.id,
          recipient: q.createdBy,
          title: "已发布报价待跟进 / Quotation follow-up",
          due: q.next
            ? Date.parse(q.next + "T09:00:00+08:00")
            : Date.parse(q.lastFollow || q.createdAt) +
              rule.quoteDays * 86400000,
        });
    }
    for (const o of await db.all("orders"))
      if (o.status === "confirmed") {
        candidates.push({
          customer: o.customer,
          entity: o.id,
          recipient: o.createdBy,
          title: "订单待跟进 / Order follow-up",
          due: o.next
            ? Date.parse(o.next + "T09:00:00+08:00")
            : Date.parse(o.lastFollow || o.createdAt) +
              rule.orderDays * 86400000,
        });
        if (o.paid < o.total && o.balanceDue)
          candidates.push({
            customer: o.customer,
            entity: o.id,
            recipient: finance?.id,
            title: "尾款到期，核对回款 / Payment due",
            due: Date.parse(o.balanceDue + "T09:00:00+08:00"),
          });
      }
    const activeKeys = new Set<string>();
    for (const t of candidates.filter((t) => t.due <= now)) {
      for (const level of now - t.due >= rule.escalationDays * 86400000
        ? ["normal", "escalation"]
        : ["normal"]) {
        const accountOwner = owners.get(t.customer);
        const supervisor = employees.find(
          (e) =>
            e.active && e.role === "manager" && e.team === accountOwner?.team,
        );
        const assigned = employees.find(
          (e) =>
            e.active &&
            e.id === t.recipient &&
            (e.role === "owner" ||
              (e.team === accountOwner?.team &&
                (e.role === "manager" || e.id === accountOwner?.id))),
        );
        const recipient = (
          level === "escalation"
            ? supervisor || finance
            : assigned || supervisor || finance
        )?.id;
        if (!recipient) continue;
        const key = `${t.entity}:${t.title}:${t.due}:${recipient}:${level}`;
        activeKeys.add(key);
        if (await db.get("notifications", key)) continue;
        await db.put("notifications", {
          ...t,
          id: key,
          recipient,
          level,
          read: false,
          at: businessNow().toISOString(),
        });
        const email = (
          await db.client.query(
            "SELECT email FROM users WHERE id=$1 AND active",
            [recipient],
          )
        ).rows[0]?.email;
        await enqueueMail(
          db,
          recipient,
          email,
          t.title,
          t.entity + " 请登录处理 / Please sign in to review.",
        );
        added++;
      }
    }
    for (const n of await db.all("notifications"))
      if (!n.event && !activeKeys.has(n.id) && !n.resolved)
        await db.put("notifications", { ...n, resolved: true });
    return { added };
  });
}
