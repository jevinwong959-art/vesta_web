import { PricingNote, productPrice, productUnit } from "./pricing";
import { businessDay } from "./clock";
import React, { useState, useEffect, useRef } from "react";
import { X, Plus } from "lucide-react";
import { orderStage, fmt } from "./workspace";
import { RecordsTable } from "./records-table";
type Row = { id: string; [key: string]: any };
type Data = Record<string, Row[]>;
const day = (v: any) => (v ? String(v).slice(0, 10) : "—");
export const duePayment = (o: any, now = businessDay()) =>
  o.status !== "cancelled" &&
  o.total > o.paid &&
  o.balanceDue &&
  o.balanceDue < now;
export function Table({
  heads,
  rows,
}: {
  heads: string[];
  rows: React.ReactNode[][];
}) {
  return <RecordsTable heads={heads} rows={rows} className="table-wrap" />;
}
export function KV({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <div className="profile-kv">
      {items.map(([label, value]) => (
        <div key={label}>
          <small>{label}</small>
          <strong>{value || "—"}</strong>
        </div>
      ))}
    </div>
  );
}
export function Dialog({
  title,
  onClose,
  children,
  footer,
  wide = true,
  closeDisabled = false,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
  closeDisabled?: boolean;
}) {
  const ref = useRef<HTMLElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const closeLabel = document.documentElement.lang === "en" ? "Close" : "关闭";
  useEffect(() => {
    const prior = document.activeElement as HTMLElement;
    ref.current?.focus();
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        closeRef.current();
      }
      if (e.key === "Tab") {
        const els = Array.from(
          ref.current?.querySelectorAll<HTMLElement>(
            'button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],summary,[tabindex="0"]',
          ) || [],
        ).filter((e) => e.offsetParent !== null);
        const first = els[0],
          last = els.at(-1);
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    ref.current?.addEventListener("keydown", handler);
    return () => {
      ref.current?.removeEventListener("keydown", handler);
      prior?.focus();
    };
  }, []);
  return (
    <div className="modal-backdrop parity-overlay">
      <section
        ref={ref}
        tabIndex={-1}
        className={`modal ${wide ? "wide" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="modal-head">
          <h2>{title}</h2>
          <button
            className="icon-btn"
            aria-label={closeLabel}
            disabled={closeDisabled}
            onClick={onClose}
          >
            <X />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        <div className="modal-actions">
          <button className="btn" onClick={onClose} disabled={closeDisabled}>
            {closeLabel}
          </button>
          {footer}
        </div>
      </section>
    </div>
  );
}
export function BusinessDetail({
  record,
  kind,
  data,
  portal,
  en,
  role,
  onDeliver,
  onRelated,
  contractActions,
  contractRowActions,
}: {
  record: Row;
  kind: string;
  data: Data;
  portal: boolean;
  en: boolean;
  role: string;
  onDeliver: (r: Row) => void;
  onRelated: (kind: string, r: Row) => void;
  contractActions?: React.ReactNode;
  contractRowActions?: (c: Row) => React.ReactNode;
}) {
  const [full, setFull] = useState<Row>(record),
    [error, setError] = useState(""),
    [section, setSection] = useState("overview");
  useEffect(() => setSection("overview"), [kind, record.id]);
  useEffect(() => {
    let active = true;
    setError("");
    setFull(record);
    fetch(`/api/v1/detail/${kind}/${record.id}`)
      .then(async (r) => {
        const v = await r.json();
        if (!r.ok) throw Error(v.message);
        if (active) setFull(v);
      })
      .catch((e) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [record, kind]);
  const o = full,
    T = (a: string, b: string) => (en ? b : a),
    isOrder = kind === "orders",
    c =
      o.customerSnapshot ||
      data.customers?.find((c) => c.id === o.customer) ||
      {},
    name = (u: string) =>
      data.salesDirectory?.find((x) => x.id === u)?.name || u;
  const sourceQuote =
    isOrder && (data.quotes || []).find((q) => q.id === o.quote);
  const contracts = (data.contracts || []).filter((c) => c.order === o.id);
  const items = o.items || [],
    shipments = (data.shipments || []).filter((s) => s.order === o.id),
    sum = (k: string) =>
      items.reduce((s: number, i: any) => s + Number(i[k] || 0), 0),
    qty = sum("qty");
  const stage =
    sum("delivered") === qty && qty
      ? 4
      : sum("shipped") > 0
        ? 3
        : sum("produced") + sum("reservedStock") === qty && qty
          ? 2
          : o.released
            ? 1
            : 0;
  const completedSteps = [
    !!o.released || o.paid >= (o.total * o.depositPct) / 100,
    sum("produced") + sum("reservedStock") === qty && qty > 0,
    sum("shipped") === qty && qty > 0,
    sum("delivered") === qty && qty > 0,
    sum("delivered") === qty && qty > 0,
  ];
  const labels = en
    ? [
        "Deposit / Confirmation",
        "Production",
        "Ready to ship",
        "In transit",
        "Delivered",
      ]
    : ["收定 / 确认", "生产备货", "待发运", "运输中", "已签收"];
  return (
    <>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="document-heading">
        <div>
          <h2>{en ? c.en || c.name : c.name}</h2>
          <p>
            {T(
              isOrder ? "确认日期" : "创建日期",
              isOrder ? "Confirmed" : "Created",
            )}{" "}
            {day(o.confirmedAt || o.createdAt)}{" "}
            {!portal && (
              <>
                {" "}
                · {T("负责人", "Owner")} {o.ownerName || name(o.createdBy)}
              </>
            )}
          </p>
        </div>
        <div className="actions">
          <span className="badge approved">
            {isOrder
              ? orderStage(o, en)
              : o.published
                ? T("已发布", "Published")
                : T("未发布", "Unpublished")}
          </span>
          {isOrder && (
            <span className="badge">
              {o.currency} ·{" "}
              {o.paid >= o.total
                ? T("已结清", "Settled")
                : o.paid > 0
                  ? T("部分到账", "Partially paid")
                  : T("未到账", "Unpaid")}
            </span>
          )}
          {isOrder && duePayment(o) && (
            <span className="badge rejected">
              {T("尾款逾期", "Payment overdue")}
            </span>
          )}
        </div>
      </div>
      {isOrder && (
        <nav
          className="tabs record-tabs"
          aria-label={T("订单内容", "Order sections")}
        >
          {[
            ["overview", T("概览", "Overview")],
            ["items", T("商品与履约", "Items & fulfillment")],
            ["payments", T("订单收款", "Payments")],
            [
              "contracts",
              portal
                ? T("合同", "Contracts")
                : T("合同与活动", "Contracts & activity"),
            ],
          ].map(([id, label]) => (
            <button
              key={id}
              className={section === id ? "active" : ""}
              aria-pressed={section === id}
              onClick={() => setSection(id)}
            >
              {label}
            </button>
          ))}
        </nav>
      )}
      {isOrder && section === "overview" && o.status !== "cancelled" && (
        <ol className="fulfillment-steps">
          {labels.map((l, i) => (
            <li
              key={l}
              className={
                completedSteps[i] ? "done" : i === stage ? "active" : ""
              }
            >
              <span>{i < stage && completedSteps[i] ? "✓" : i + 1}</span>
              <small>{l}</small>
            </li>
          ))}
        </ol>
      )}
      <div className="money-summary">
        <KV
          items={
            isOrder
              ? [
                  [T("订单总额", "Order total"), fmt(o.total, o.currency)],
                  [
                    T("已核实回款", "Verified payments"),
                    fmt(o.paid, o.currency),
                  ],
                  [T("未结余额", "Balance"), fmt(o.total - o.paid, o.currency)],
                ]
              : [
                  [T("报价总额", "Quotation total"), fmt(o.total, o.currency)],
                  [T("有效期至", "Valid until"), day(o.valid)],
                  [T("版本", "Revision"), `V${o.revision}`],
                ]
          }
        />
      </div>
      {(!isOrder || section === "overview") && (
        <>
          <KV
            items={[
              [T("预计交付", "Delivery"), day(o.eta)],
              [
                T("预付款条件", "Deposit"),
                `${o.depositPct}% / ${fmt((o.total * o.depositPct) / 100, o.currency)}`,
              ],
              [
                T("尾款到期", "Balance due"),
                o.balanceDue || T("待补充", "Not recorded"),
              ],
            ]}
          />
          {sourceQuote && (
            <button
              className="link"
              onClick={() => onRelated("quotes", sourceQuote)}
            >
              {T("来源报价", "Source quotation")} · {sourceQuote.id} / V
              {sourceQuote.revision}
            </button>
          )}
        </>
      )}
      {(!isOrder || section === "items") && (
        <>
          <h3>
            {T(
              isOrder ? "订单商品快照" : "报价商品",
              isOrder ? "Order item snapshot" : "Quotation items",
            )}
          </h3>
          <Table
            heads={[
              T("商品 / 规格", "Product / Specification"),
              T("数量", "Quantity"),
              T("单价", "Unit price"),
              T("金额", "Amount"),
              ...(!portal && role === "owner"
                ? [T("参考单位成本", "Cost / unit")]
                : []),
            ]}
            rows={items.map((i: any) => [
              <>
                <strong>{en ? i.en || i.name : i.name}</strong>
                <small className="sub">
                  {i.sku} · {en ? i.specEn || i.spec : i.spec || "—"}
                </small>
              </>,
              `${i.qty} ${productUnit(i, en)}`,
              fmt(i.price, o.currency),
              fmt(i.price * i.qty, o.currency),
              ...(!portal && role === "owner"
                ? [i.cost == null ? "—" : fmt(i.cost)]
                : []),
            ])}
          />
        </>
      )}
      {!isOrder && (
        <KV
          items={[
            [T("运费", "Freight"), fmt(o.freight, o.currency)],
            [T("其他费用", "Other fees"), fmt(o.fees, o.currency)],
            [T("折扣", "Discount"), fmt(o.discount, o.currency)],
          ]}
        />
      )}
      {(!isOrder || section === "overview") && (
        <>
          <p>{o.paymentTerms}</p>
          <p>
            {o.terms} {o.port} {o.destination}
          </p>
          <p>{o.note}</p>
          {o.fx && (
            <div className="notice-box">
              {T("锁定参考汇率", "Locked reference FX")}: 1 USD = {o.fx.rate}{" "}
              CNY · {o.fx.date} · {o.fx.source}
            </div>
          )}
        </>
      )}
      {isOrder && (
        <>
          {section === "items" && (
            <>
              <h3>{T("物流与交付", "Logistics & delivery")}</h3>
              <KV
                items={[
                  [
                    T("运输方式", "Transport"),
                    shipments
                      .map(
                        (s) =>
                          (({
                            express: T("快递", "Express"),
                            sea: T("海运", "Sea"),
                            pickup: T("自提", "Pickup"),
                          })[s.mode as string] ||
                            s.mode ||
                            "—") +
                          " · " +
                          s.carrier,
                      )
                      .join(" / ") || "—",
                  ],
                  [
                    T("运单 / 提单号", "Tracking / Bill of lading"),
                    shipments.map((s) => s.tracking).join(" / ") || "—",
                  ],
                  [
                    T("柜号", "Container"),
                    shipments
                      .map((s) => s.container)
                      .filter(Boolean)
                      .join(" / ") || "—",
                  ],
                ]}
              />
            </>
          )}
          {section === "payments" && (
            <>
              <h3>{T("回款记录", "Payment records")}</h3>
              <p className="muted">
                {T(
                  "订单已收只计核实后仍有效的本单核销额。",
                  "Paid totals include only confirmed allocations currently applied to this order.",
                )}
              </p>
              <Table
                heads={[
                  T("实际收款日期", "Received date"),
                  T("收款编号", "Receipt"),
                  T("拟分配 / 历史金额", "Proposed / recorded"),
                  T("有效核销", "Effective allocation"),
                  T("状态", "Status"),
                ]}
                rows={(o.payments || []).map((r: any) => [
                  r.receivedAt || T("待补充", "Not recorded"),
                  !portal && data.receipts?.some((row) => row.id === r.id) ? (
                    <button
                      className="link"
                      onClick={() =>
                        onRelated(
                          "receipts",
                          data.receipts.find((row) => row.id === r.id)!,
                        )
                      }
                    >
                      {r.id}
                    </button>
                  ) : (
                    r.id
                  ),
                  fmt(r.amount, r.currency),
                  fmt(r.status === "verified" ? r.amount : 0, r.currency),
                  r.status === "verified"
                    ? T("已核实并核销", "Verified & allocated")
                    : r.status === "reversed"
                      ? T("已冲正", "Reversed")
                      : T("待核实", "Pending"),
                ])}
              />
            </>
          )}
          {section === "items" && (
            <details className="batch-details">
              <summary>
                {T("发运批次与履约明细", "Shipment batches and quantities")} (
                {shipments.length})
              </summary>{" "}
              <Table
                heads={[
                  T("方式 / 承运商", "Mode / Carrier"),
                  T("运单 / 柜号", "Tracking / Container"),
                  T("商品 / 数量", "Item / Quantity"),
                  T("预计到达", "Arrival"),
                  T("签收", "Delivery"),
                ]}
                rows={shipments.map((s) => [
                  `${s.mode || "—"} · ${s.carrier}`,
                  <>
                    {s.tracking}
                    <small className="sub">{s.container || "—"}</small>
                  </>,
                  `${items.find((i: any) => i.product === s.product)?.name || s.product} × ${s.qty}`,
                  day(s.eta),
                  s.delivered ? (
                    <>
                      {T("已签收", "Delivered")} {day(s.deliveredAt)}
                    </>
                  ) : role === "manager" ? (
                    <button className="btn" onClick={() => onDeliver(s)}>
                      {T("登记签收", "Record delivery")}
                    </button>
                  ) : (
                    T("运输中", "In transit")
                  ),
                ])}
              />
              {!portal && (
                <>
                  <h3>{T("分批履约数量", "Batch quantities")}</h3>
                  <Table
                    heads={[
                      "SKU",
                      T("有效数量", "Quantity"),
                      T("已生产", "Produced"),
                      T("已发货", "Shipped"),
                      T("已签收", "Delivered"),
                      T("待发", "Still to ship"),
                    ]}
                    rows={items.map((i: any) => [
                      i.sku,
                      i.qty,
                      i.produced,
                      i.shipped,
                      i.delivered,
                      Math.max(i.qty - (i.shipped || 0), 0),
                    ])}
                  />
                </>
              )}
            </details>
          )}
          {section === "contracts" && (
            <section>
              <h3>{T("合同档案", "Contracts")}</h3>
              <Table
                heads={[
                  T("文件", "Document"),
                  T("版本", "Version"),
                  T("签署状态", "Signing status"),
                  T("签署日期", "Signing date"),
                  ...(contractRowActions ? [T("操作", "Actions")] : []),
                ]}
                rows={contracts.map((c) => [
                  c.bytes ? (
                    <a href={"/api/v1/contracts/" + c.id + "/download"}>
                      {c.name} · PDF
                    </a>
                  ) : (
                    c.name
                  ),
                  "V" + c.version,
                  c.status === "signed"
                    ? T("已签署", "Signed")
                    : T("待签署", "Awaiting signature"),
                  day(c.signedAt),
                  ...(contractRowActions ? [contractRowActions(c)] : []),
                ])}
              />
              {contractActions}
            </section>
          )}
        </>
      )}
      {!portal && !isOrder && (
        <>
          <h3>审批流程</h3>
          <div className="approval-nodes">
            {o.approverNames?.map((n: string, i: number) => (
              <span
                className={`badge ${i < o.step ? "approved" : "pending"}`}
                key={i}
              >
                {i + 1}. {n}{" "}
                {i === o.step && o.status === "pending" ? "· 当前节点" : ""}
              </span>
            ))}
          </div>
          {o.riskReasons?.length > 0 && (
            <p className="notice-box">{o.riskReasons.join("；")}</p>
          )}
          <Table
            heads={["审批人", "时间", "结果", "意见"]}
            rows={(o.approvalLog || []).map((a: any) => [
              a.actorName || a.actor,
              a.at,
              a.approve ? "通过" : "退回",
              a.note,
            ])}
          />
        </>
      )}
      {!portal && (!isOrder || section === "contracts") && (
        <>
          <h3>内部业务时间线</h3>
          <div className="crm-timeline">
            {(o.timeline || []).map((f: any) => (
              <article key={f.id}>
                <small>
                  {day(f.occurred || f.at)} · {f.actorName} · {f.channel}
                </small>
                <p>{f.note}</p>
                {f.next && <small>下次计划 {day(f.next)}</small>}
              </article>
            ))}
            {!o.timeline?.length && <p className="muted">暂无记录</p>}
          </div>
        </>
      )}
    </>
  );
}
export function QuoteDocument({
  q,
  onClose,
  en,
}: {
  q: Row;
  onClose: () => void;
  en: boolean;
}) {
  const T = (a: string, b: string) => (en ? b : a);
  return (
    <Dialog
      title={T("正式报价单", "Formal quotation")}
      onClose={onClose}
      footer={
        <button className="btn primary" onClick={() => window.print()}>
          {T("打印 / 保存 PDF", "Print / Save PDF")}
        </button>
      }
    >
      <article className="quotation-document">
        <header>
          <h1>VESTA</h1>
          <p>
            QUOTATION · {q.id} · V{q.revision}
          </p>
        </header>
        <KV
          items={[
            [
              T("客户", "Customer"),
              en ? q.customerSnapshot?.en : q.customerSnapshot?.name,
            ],
            [T("联系人", "Contact"), q.customerSnapshot?.contact],
            [T("地址", "Address"), q.customerSnapshot?.address],
            [T("币种", "Currency"), q.currency],
            [T("有效期", "Valid until"), q.valid],
            [T("交期", "Delivery"), q.eta],
          ]}
        />
        <Table
          heads={[
            T("商品 / 规格", "Product / Specification"),
            T("数量", "Quantity"),
            T("单价", "Unit price"),
            T("金额", "Amount"),
          ]}
          rows={q.items.map((i: any) => [
            <>
              {en ? i.en : i.name}
              <small className="sub">
                {i.sku} · {en ? i.specEn || i.spec : i.spec}
              </small>
            </>,
            i.qty,
            fmt(i.price, q.currency),
            fmt(i.price * i.qty, q.currency),
          ])}
        />
        <KV
          items={[
            [T("运费", "Freight"), fmt(q.freight, q.currency)],
            [
              T("其他费用 / 折扣", "Fees / Discount"),
              `${fmt(q.fees, q.currency)} / ${fmt(q.discount, q.currency)}`,
            ],
            [T("总额", "Total"), fmt(q.total, q.currency)],
          ]}
        />
        <p>
          {T("预付款", "Deposit")} {q.depositPct}% ·{" "}
          {T("尾款到期", "Balance due")} {q.balanceDue || "—"}
        </p>
        <p>{q.paymentTerms}</p>
        <p>
          {q.terms} · {q.port} · {q.destination}
        </p>
        <p>{q.note}</p>
      </article>
    </Dialog>
  );
}

export type RequestDraft = {
  customer: string;
  currency: string;
  type: string;
  eta: string;
  address: string;
  note: string;
};

export function RequestDialog({
  products,
  customers,
  portal,
  en,
  items,
  setItems,
  draft,
  catalogueCurrency,
  saved,
  onChange,
  onDiscard,
  onClose,
  submit,
}: {
  products: Row[];
  customers: Row[];
  portal: boolean;
  en: boolean;
  items: any[];
  setItems: (items: any[]) => void;
  draft: RequestDraft;
  catalogueCurrency: string;
  saved: boolean;
  onChange: (draft: RequestDraft) => void;
  onDiscard: () => void;
  onClose: () => void;
  submit: (v: any) => Promise<any>;
}) {
  const T = (a: string, b: string) => (en ? b : a);
  const { customer, currency } = draft;
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [pendingCurrency, setPendingCurrency] = useState("");
  const total = (code: string) => {
    let cents = 0;
    for (const item of items) {
      const price = productPrice(
        products.find((p) => p.id === item.product),
        code,
      );
      if (price === null) return null;
      cents += Math.round(price * 100) * item.qty;
    }
    return cents / 100;
  };
  const unavailable = items.some(
    (item) => !products.some((p) => p.id === item.product),
  );
  const update = (key: keyof RequestDraft, value: string) =>
    onChange({ ...draft, [key]: value });
  return (
    <Dialog
      title={T("提交采购需求", "Submit purchase request") + " · " + currency}
      closeDisabled={busy}
      onClose={() => {
        if (!busy) onClose();
      }}
      footer={
        <>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => {
              if (
                window.confirm(
                  T(
                    "清空草稿及需求清单？此操作无法撤销。",
                    "Discard this draft and basket? This cannot be undone.",
                  ),
                )
              )
                onDiscard();
            }}
          >
            {T("清空草稿", "Discard draft")}
          </button>
          <button
            form="purchase-request"
            className="btn primary"
            disabled={busy || !items.length || unavailable || !!pendingCurrency}
          >
            {busy
              ? T("正在提交…", "Submitting…")
              : T("提交申请", "Submit request")}
          </button>
        </>
      }
    >
      <form
        id="purchase-request"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || !items.length || unavailable || pendingCurrency) return;
          setBusy(true);
          setError("");
          try {
            await submit({
              ...draft,
              items,
            });
            onClose();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset disabled={busy} className="request-fields">
          {portal && (
            <p className="draft-currencies">
              {T("公司约定币种", "Company currency")}{" "}
              <strong>{customers[0]?.currency || "—"}</strong>
              {" · "}
              {T("目录参考币种", "Catalogue currency")}{" "}
              <strong>{catalogueCurrency}</strong>
            </p>
          )}
          <PricingNote product={products[0]} en={en} currency={currency} />
          <div className="notice-box">
            {T(
              "申请不是正式订单；确认已审批并发布的报价后才生成订单。",
              "A request is not an order. Accept an approved, published quotation to create an order.",
            )}
          </div>
          <p className="muted draft-hint">
            {portal
              ? saved
                ? T(
                    "草稿已保存，可在此浏览器登录同一账号继续。",
                    "Draft saved in this browser for this account.",
                  )
                : T(
                    "无法在此浏览器保存草稿。请在关闭前提交或复制需求。",
                    "Draft storage unavailable. Submit or copy your request before closing.",
                  )
              : T(
                  "关闭后保留本次页面会话的草稿；刷新页面或退出账号会清空。",
                  "Closing keeps this draft for this page session. Refreshing or signing out clears it.",
                )}
          </p>
          <div className="form-grid">
            {!portal && (
              <label>
                {T("客户", "Customer")}
                <select
                  value={customer}
                  onChange={(e) => {
                    onChange({
                      ...draft,
                      customer: e.target.value,
                      address:
                        customers.find((c) => c.id === e.target.value)
                          ?.address || "",
                    });
                  }}
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              {T("申请类型", "Request type")}
              <select
                name="type"
                value={draft.type}
                onChange={(e) => update("type", e.target.value)}
                aria-describedby="request-type-help"
              >
                <option value="inquiry">{T("询价", "Inquiry")}</option>
                <option value="order_request">
                  {T("订单申请", "Order request")}
                </option>
              </select>
              <small id="request-type-help">
                {draft.type === "inquiry"
                  ? T(
                      "尚在比较方案，先获取价格与交期。",
                      "Compare options and ask for pricing and lead times.",
                    )
                  : T(
                      "已有采购计划，提交具体数量与交付要求供销售确认。",
                      "Share planned quantities and delivery needs for sales to confirm.",
                    )}
              </small>
            </label>
            <label>
              {T("币种", "Currency")}
              <select
                aria-label={T("币种", "Currency")}
                value={currency}
                onChange={(e) => setPendingCurrency(e.target.value)}
              >
                <option>CNY</option>
                <option>USD</option>
              </select>
            </label>
            <label>
              {T("期望交期", "Requested delivery")}
              <input
                name="eta"
                type="date"
                required
                value={draft.eta}
                onChange={(e) => update("eta", e.target.value)}
              />
            </label>
            <label className="full">
              {T("收货地址", "Delivery address")}
              <input
                name="address"
                required
                value={draft.address}
                onChange={(e) => update("address", e.target.value)}
              />
            </label>
          </div>
          {pendingCurrency && (
            <div className="notice-box" role="status">
              <strong>
                {T("核对本次申请币种", "Review request currency")}
              </strong>
              <p>
                {currency} {fmt(total(currency), currency)} → {pendingCurrency}{" "}
                {fmt(total(pendingCurrency), pendingCurrency)}
              </p>
              <p>
                {products[0]?.pricingFx
                  ? `1 USD = ${products[0].pricingFx.rate} CNY · ${products[0].pricingFx.date}`
                  : T(
                      "暂无可用汇率，美元参考价待确认。",
                      "USD reference prices await an exchange rate.",
                    )}
              </p>
              <button
                type="button"
                className="btn"
                onClick={() => setPendingCurrency("")}
              >
                {T("取消", "Cancel")}
              </button>
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  update("currency", pendingCurrency);
                  setPendingCurrency("");
                }}
              >
                {T("确认使用", "Use")} {pendingCurrency}
              </button>
            </div>
          )}
          <h3>{T("商品清单", "Requested products")}</h3>
          {unavailable && (
            <p role="alert">
              {T(
                "部分商品已下架，请移除或重新选择。",
                "Some products are unavailable. Remove or replace them.",
              )}
            </p>
          )}
          {items.map((i, index) => {
            const p = products.find((p) => p.id === i.product);
            return (
              <div className="request-line" key={index}>
                <select
                  aria-label={T("商品", "Product")}
                  value={i.product}
                  onChange={(e) => {
                    const p = products.find((p) => p.id === e.target.value)!;
                    setItems(
                      items.map((v, n) =>
                        n === index ? { product: p.id, qty: p.moq || 1 } : v,
                      ),
                    );
                  }}
                >
                  {!p && (
                    <option value={i.product}>
                      {T("商品已下架", "Unavailable product")}
                    </option>
                  )}
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.sku} · {en ? p.en : p.name}
                    </option>
                  ))}
                </select>
                <label>
                  {T("数量", "Quantity")} ·{" "}
                  {p?.moq
                    ? `MOQ ${p.moq}`
                    : T("起订量待确认", "MOQ on request")}
                  <input
                    type="number"
                    min={p?.moq || 1}
                    step="1"
                    required
                    value={i.qty}
                    onChange={(e) =>
                      setItems(
                        items.map((v, n) =>
                          n === index
                            ? { ...v, qty: Number(e.target.value) }
                            : v,
                        ),
                      )
                    }
                  />
                </label>
                <span>
                  <small className="sub">
                    {T("单价", "Unit price")}{" "}
                    {fmt(productPrice(p, currency), currency)} /{" "}
                    {productUnit(p, en)}
                  </small>
                  {fmt(
                    productPrice(p, currency) === null
                      ? null
                      : i.qty * (currency === "USD" ? p?.usd : p?.price),
                    currency,
                  )}
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={T("移除商品", "Remove product")}
                  onClick={() => setItems(items.filter((_, n) => n !== index))}
                >
                  <X size={16} />
                </button>
              </div>
            );
          })}
          <button
            type="button"
            className="btn"
            disabled={
              !products.some((p) => !items.some((i) => i.product === p.id))
            }
            onClick={() => {
              const p = products.find(
                (p) => !items.some((i) => i.product === p.id),
              );
              if (p) setItems([...items, { product: p.id, qty: p.moq || 1 }]);
            }}
          >
            <Plus size={16} />
            {T("增加商品", "Add product")}
          </button>
          <p>
            {T(
              "参考合计（以正式报价为准）",
              "Reference total (subject to quotation)",
            )}
            : {currency} {fmt(total(currency), currency)}
          </p>
          <label>
            {T("包装、定制及其他要求", "Packaging, customization & notes")}
            <textarea
              name="note"
              value={draft.note}
              onChange={(e) => update("note", e.target.value)}
            />
          </label>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </fieldset>
      </form>
    </Dialog>
  );
}
