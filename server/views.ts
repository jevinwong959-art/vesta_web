import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { User } from "./auth";
import { read } from "./db";
import { listData } from "./domain";
import { financialKinds, rights } from "./trade-finance";

export async function detailView(u: User, kind: string, id: string) {
  if (
    ![
      "orders",
      "quotes",
      "inquiries",
      "contracts",
      "receipts",
      ...financialKinds,
      "products",
    ].includes(kind)
  )
    throw new NotFoundException();
  const row = (await listData(u, kind)).find((r) => r.id === id);
  if (!row) throw new NotFoundException();
  if (financialKinds.includes(kind)) return row;
  return read(async (db) => {
    const users = (await db.client.query("SELECT id,name FROM users")).rows;
    const names = Object.fromEntries(users.map((x) => [x.id, x.name]));
    const payments =
      kind === "orders"
        ? (await db.all("receipts"))
            .filter(
              (r) =>
                r.allocations?.some((a: any) => a.order === id) &&
                (u.role !== "customer" || r.status === "verified"),
            )
            .map((r) => ({
              id: r.id,
              receivedAt: r.receivedAt || null,
              registeredAt: r.at,
              amount: r.allocations.find((a: any) => a.order === id).amount,
              currency: r.currency,
              status: r.status,
            }))
        : [];
    const timeline =
      u.role === "customer"
        ? []
        : (await db.all("follows"))
            .filter((f) => f.entity === id)
            .map((f) => ({ ...f, actorName: names[f.actor] || f.actor }));
    const related = new Set([
      id,
      ...payments.map((p) => p.id),
      ...(kind === "orders"
        ? (await db.all("shipments"))
            .filter((s) => s.order === id)
            .map((s) => s.id)
        : []),
    ]);
    const events =
      u.role === "customer"
        ? []
        : (await db.all("audits"))
            .filter((a) => related.has(a.entity))
            .map((a) => ({
              id: a.id,
              at: a.at,
              note:
                (
                  {
                    "quote-save": "保存报价",
                    "quote-submit": "提交审批",
                    "quote-decide": "审批报价",
                    "quote-publish": "发布报价",
                    "quote-accept": "客户确认转单",
                    "order-release": "释放生产",
                    "order-produce": "生产入库",
                    "order-ship": "登记发货",
                    "shipment-deliver": "登记签收",
                    "receipt-verify": "核实回款",
                    "receipt-reverse": "回款冲正",
                    "order-cancel-remainder": "取消未生产数量",
                  } as Record<string, string>
                )[a.action] || a.action,
              actorName: names[a.actor] || a.actor,
            }));
    const accountOwner =
      u.role !== "customer" && ["orders", "quotes"].includes(kind)
        ? row.customerSnapshot?.owner ||
          (await db.get("customers", row.customer))?.owner
        : undefined;
    return {
      ...row,
      payments,
      timeline: [...timeline, ...events].sort((a: any, b: any) =>
        String(b.occurred || b.at).localeCompare(String(a.occurred || a.at)),
      ),
      ...(u.role !== "customer"
        ? {
            ownerName: names[accountOwner] || names[row.createdBy],
            approvalLog: row.approvalLog?.map((a: any) => ({
              ...a,
              actorName: names[a.actor] || a.actor,
            })),
            approverNames: row.approvers?.map((a: string) => names[a] || a),
          }
        : {}),
    };
  });
}

export async function searchView(u: User, query: string) {
  if (u.role === "customer") throw new ForbiddenException();
  const q = query.trim().toLowerCase().slice(0, 200);
  if (!q) return [];
  const results = [];
  const customers = await listData(u, "customers");
  const accounts = new Map(customers.map((c) => [c.id, c]));
  const ships = await listData(u, "shipments");
  const access = await read((db) => rights(db, u));
  const finance = access.finance
    ? financialKinds
    : access.freight
      ? ["freights", "freightPayments"]
      : [];
  for (const kind of [
    "customers",
    "products",
    "inquiries",
    "quotes",
    "orders",
    ...finance,
  ]) {
    for (const row of kind === "customers"
      ? customers
      : await listData(u, kind)) {
      const account =
        kind === "inquiries" ? accounts.get(row.customer) : undefined;
      if (
        [
          row.id,
          row.name,
          row.en,
          row.sku,
          row.invoice,
          row.workNo,
          row.company,
          row.forwarder,
          row.reference,
          row.blNo,
          row.container,
          row.piNumber,
          row.poNumber,
          row.invoiceNumber,
          row.spec,
          row.inquiry,
          account?.name,
          account?.en,
          row.contact,
          row.email,
          row.customerSnapshot?.name,
          ...ships
            .filter((s) => s.order === row.id)
            .map((s) => [s.tracking, s.container].join(" ")),
        ]
          .join(" ")
          .toLowerCase()
          .includes(q)
      )
        results.push({
          kind,
          id: row.id,
          title:
            row.name || row.invoice || row.workNo || row.reference || row.id,
          description:
            row.company ||
            row.forwarder ||
            row.sku ||
            account?.name ||
            row.customerSnapshot?.name ||
            row.contact ||
            "",
        });
    }
  }
  return results.slice(0, 100);
}

export function businessExport(
  kind: string,
  rows: any[],
  allocationLabels = new Map<string, string>(),
) {
  const schemas: Record<string, [string, (r: any) => any][]> = {
    products: [
      ["SKU", (r) => r.sku],
      ["名称", (r) => r.name],
      ["规格", (r) => r.spec],
      ["MOQ", (r) => r.moq],
      ["标准价CNY", (r) => r.price],
      ["参考价USD", (r) => r.usd],
      ["换算汇率USD_CNY", (r) => r.pricingFx?.rate],
      ["汇率数据日期", (r) => r.pricingFx?.date],
      ["汇率来源", (r) => r.pricingFx?.source],
      ["模拟汇率", (r) => (r.pricingFx?.simulated ? "是" : "否")],
      ["交期天数", (r) => r.lead],
      ["库存", (r) => r.stock],
      ["预留", (r) => r.reserved],
    ],
    customers: [
      ["客户编号", (r) => r.id],
      ["公司", (r) => r.name],
      ["地区", (r) => r.country],
      ["联系人", (r) => r.contact],
      ["邮箱", (r) => r.email],
      ["联系电话", (r) => r.phone],
      ["地址", (r) => r.address],
      ["币种", (r) => r.currency],
    ],
    orders: [
      ["订单", (r) => r.id],
      ["PI", (r) => r.piNumber],
      ["PO", (r) => r.poNumber],
      ["发票号", (r) => r.invoiceNumber],
      ["客户", (r) => r.customerSnapshot?.name || r.customer],
      ["确认日期", (r) => r.confirmedAt || r.createdAt],
      ["币种", (r) => r.currency],
      ["金额", (r) => r.total],
      ["已收", (r) => r.paid],
      ["余额", (r) => r.total - r.paid],
      ["交期", (r) => r.eta],
      ["尾款到期", (r) => r.balanceDue],
      ["状态", (r) => r.status],
    ],
    quotes: [
      ["报价", (r) => r.id],
      ["版本", (r) => r.revision],
      ["客户", (r) => r.customerSnapshot?.name || r.customer],
      ["币种", (r) => r.currency],
      ["金额", (r) => r.total],
      ["有效期", (r) => r.valid],
      ["状态", (r) => r.status],
      ["已发布", (r) => (r.published ? "是" : "否")],
    ],
  };
  for (const [table, keys] of Object.entries({
    bills: [
      "id",
      "company",
      "invoice",
      "issued",
      "due",
      "currency",
      "amount",
      "paid",
    ],
    remittances: [
      "id",
      "company",
      "reference",
      "date",
      "currency",
      "amount",
      "allocations",
      "unallocated",
    ],
    freights: [
      "id",
      "forwarder",
      "workNo",
      "handler",
      "carrier",
      "blNo",
      "origin",
      "destination",
      "etd",
      "eta",
      "container",
      "containerNumber",
      "invoice",
      "notes",
      "approvedBy",
      "currency",
      "amount",
      "paid",
    ],
    freightPayments: [
      "id",
      "reference",
      "date",
      "currency",
      "amount",
      "allocations",
    ],
  }))
    schemas[table] = keys.map((key) => [
      key,
      (r) =>
        Array.isArray(r[key])
          ? r[key]
              .map(
                (a: any) =>
                  (allocationLabels.get(a.id) || a.id) + "=" + a.amount,
              )
              .join(" / ")
          : r[key],
    ]);
  if (kind === "bills" || kind === "freights")
    schemas[kind].push([
      "未付余额",
      (r) => Number((r.amount - r.paid).toFixed(2)),
    ]);
  if (kind === "freights") {
    for (const [k, title] of Object.entries({
      freight: "运费",
      duty: "关税",
      inspection: "查验费",
      port: "港前费",
    }))
      schemas[kind].push([title, (r) => r.charges?.[k] ?? ""]);
  }
  const cols = schemas[kind];
  if (kind === "products" && rows.some((r) => r.cost !== undefined))
    cols.push(["成本CNY", (r) => r.cost]);
  const cell = (v: any) =>
    '"' +
    String(v ?? "")
      .replace(/^[\s]*[=+@-]/, "'$&")
      .replaceAll('"', '""') +
    '"';
  return (
    "\uFEFF" +
    [cols.map((c) => c[0]), ...rows.map((r) => cols.map((c) => c[1](r)))]
      .map((r) => r.map(cell).join(","))
      .join("\r\n")
  );
}
