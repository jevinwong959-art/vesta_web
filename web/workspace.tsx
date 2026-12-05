import { businessNow, businessDay } from "./clock";
import React, { useState, useEffect } from "react";
import { RecordsTable, EmptyState } from "./records-table";
import { RecordNavigation } from "./record-navigation";
import {
  Users,
  Check,
  Clock,
  X,
  Search,
  FileText,
  Wallet,
  Truck,
} from "lucide-react";
type Row = { id: string; [key: string]: any };
type Data = Record<string, Row[]>;
export const notificationTitle = (n: Row, en = false) => {
  const parts = String(n.title || "").split(" / ");
  return en ? parts[1] || parts[0] : parts[0];
};
export function notificationEntity(n: Row, data: Data, en = false) {
  const c = (data.customers || []).find(
    (c) => c.id === (n.customer || n.entity),
  );
  const name = c ? (en ? c.en || c.name : c.name) : "";
  return n.entity === c?.id
    ? name
    : [name, n.entity].filter(Boolean).join(" · ");
}
export function PortalHome({
  data,
  en,
  onGo,
  compact = false,
}: {
  data: Data;
  en: boolean;
  onGo: (p: string, filter?: string) => void;
  compact?: boolean;
}) {
  const T = (zh: string, eng: string) => (en ? eng : zh),
    c = data.customers?.[0],
    orders = (data.orders || []).filter((o) => o.status !== "cancelled"),
    quotes = (data.quotes || []).filter(
      (q) => q.status === "approved" && q.published && q.valid >= businessDay(),
    );
  if (compact)
    return (
      <details className="portal-account">
        <summary>
          {en ? c?.en || c?.name : c?.name} · {quotes.length}{" "}
          {T("份可确认报价", "open quotes")}
        </summary>
        <p>
          {T("专属业务", "Your contact")}: {c?.assignedContact?.name || "—"} ·{" "}
          {c?.currency}
        </p>
        <p>
          {T(
            "挑选商品并提交需求，专属销售跟进报价。申请不是正式订单，确认已发布报价后才生成订单。",
            "Choose products and send your requirements to your sales contact. A request is not an order; accept a published quotation to create one.",
          )}
        </p>
        <div className="actions">
          <button className="btn" onClick={() => onGo("quotes", "可确认")}>
            {T("查看报价", "View quotes")} ({quotes.length})
          </button>
          <button className="btn" onClick={() => onGo("orders", "confirmed")}>
            {T("履约中订单", "Active orders")} (
            {orders.filter((o) => o.status === "confirmed").length})
          </button>
          <button className="btn" onClick={() => onGo("orders", "completed")}>
            {T("已完成合作", "Completed")} (
            {orders.filter((o) => o.status === "completed").length})
          </button>
        </div>
      </details>
    );
  return (
    <section className="portal-welcome">
      <div>
        <h2>{T("采购，从一份清单开始。", "Your next order starts here.")}</h2>
        <p>
          {T(
            "挑选商品、填写数量与定制要求。专属销售跟进报价，你可以在这里查看每一笔订单的交付进度。",
            "Choose products, quantities and customisation. Your contact prepares the quote. Follow each delivery from this workspace.",
          )}
        </p>
        <div className="portal-benefits">
          <span>✓ {T("专属销售服务", "Dedicated support")}</span>
          <span>✓ {T("审批后正式报价", "Approved quotations")}</span>
          <span>✓ {T("订单全程可追踪", "Track every milestone")}</span>
        </div>
        <a className="btn primary portal-start" href="#product-selection">
          {T("浏览产品", "Browse products")} <span aria-hidden="true">↗</span>
        </a>
      </div>
      <div className="portal-company">
        <small>
          {T("欢迎回来 / YOUR COMPANY", "WELCOME BACK / YOUR COMPANY")}
        </small>
        <h3>{en ? c?.en : c?.name}</h3>
        <p>
          {T("专属业务", "Your contact")}: {c?.assignedContact?.name || "—"} ·{" "}
          {c?.currency}
        </p>
        <div>
          <button onClick={() => onGo("quotes", "可确认")}>
            <strong>{quotes.length}</strong>
            {T("可确认报价", "Open quotes")}
          </button>
          <button onClick={() => onGo("orders", "confirmed")}>
            <strong>
              {orders.filter((o) => o.status === "confirmed").length}
            </strong>
            {T("履约中订单", "Active orders")}
          </button>
          <button onClick={() => onGo("orders", "completed")}>
            <strong>
              {orders.filter((o) => o.status === "completed").length}
            </strong>
            {T("已完成合作", "Completed")}
          </button>
        </div>
      </div>
    </section>
  );
}

export const fmt = (n: number | null, c = "CNY") =>
  n == null
    ? "—"
    : new Intl.NumberFormat(c === "CNY" ? "zh-CN" : "en-US", {
        style: "currency",
        currency: c,
      }).format(n || 0);
const date = (v?: string) =>
  v
    ? new Date(v).toLocaleDateString("en-CA", { timeZone: "Asia/Shanghai" })
    : "—";
function stageText(o: Row) {
  if (o.status === "cancelled") return "已取消";
  if (o.status === "completed") return "已完成";
  if (o.items.every((i: any) => i.delivered >= i.qty)) return "已签收待尾款";
  if (!o.released)
    return o.paid >= (o.total * o.depositPct) / 100
      ? "待生产释放"
      : "待收预付款";
  if (o.items.some((i: any) => i.shipped > 0)) return "运输 / 分批发货";
  if (o.items.every((i: any) => i.produced + (i.reservedStock || 0) >= i.qty))
    return "待发运";
  return "生产 / 备货";
}
export function orderStage(o: Row, en = false) {
  const stage = stageText(o);
  return en
    ? {
        已取消: "Cancelled",
        已完成: "Completed",
        已签收待尾款: "Delivered, unpaid",
        待生产释放: "Ready to release",
        待收预付款: "Awaiting deposit",
        "运输 / 分批发货": "In transit / partial shipment",
        待发运: "Ready to ship",
        "生产 / 备货": "Production",
      }[stage] || stage
    : stage;
}
export function Stats({
  items,
}: {
  items: {
    label: string;
    value: React.ReactNode;
    hint: string;
    icon?: any;
    onClick?: () => void;
  }[];
}) {
  return (
    <div
      className="crm-stats"
      style={{ gridTemplateColumns: `repeat(${items.length},minmax(0,1fr))` }}
    >
      {items.map(({ label, value, hint, icon: Icon = FileText, onClick }) => {
        const Tag = onClick ? "button" : "div";
        return (
          <Tag
            className="card crm-stat"
            key={label}
            onClick={onClick}
            style={{ textAlign: "left" }}
          >
            <div className="stat-label">
              {label}
              <span>
                <Icon size={19} />
              </span>
            </div>
            <strong>{value}</strong>
            <small>{hint}</small>
          </Tag>
        );
      })}
    </div>
  );
}
export function GridTable({
  heads,
  body,
  mobileCards = false,
  empty,
}: {
  heads: string[];
  body: React.ReactNode[][];
  mobileCards?: boolean;
  empty?: React.ReactNode;
}) {
  return (
    <RecordsTable
      heads={heads}
      rows={body}
      empty={empty}
      className={"table-scroll" + (mobileCards ? " mobile-records" : "")}
    />
  );
}
export function Customers({
  data,
  user,
  onFollow,
  onEdit,
  onOrder,
  onImport,
  openCustomer,
  onNewTask,
  newTaskLabel,
}: {
  data: Data;
  user: any;
  onFollow: (c: Row) => void;
  onEdit: (c?: Row) => void;
  onOrder: (o: Row, scope?: Row[]) => void;
  onImport: () => void;
  openCustomer?: string;
  onNewTask: (c: Row) => void;
  newTaskLabel: string;
}) {
  const [query, setQuery] = useState(""),
    [status, setStatus] = useState("all"),
    [selected, setSelected] = useState<string | null>(null),
    [selectionIds, setSelectionIds] = useState<string[]>([]);
  useEffect(() => {
    if (openCustomer && data.customers?.some((c) => c.id === openCustomer)) {
      setSelectionIds([openCustomer]);
      setSelected(openCustomer);
    }
  }, [openCustomer]);
  const customers = data.customers || [],
    orders = (data.orders || []).filter((o) => o.status !== "cancelled"),
    rules = (data.settings || []).find((r) => r.id === "rules");
  const won = (c: Row) => orders.some((o) => o.customer === c.id);
  const due = (c: Row) =>
    c.maintenanceDue ||
    c.next ||
    (c.lastFollow
      ? new Date(
          Date.parse(c.lastFollow) +
            (won(c)
              ? rules?.customerActive || 30
              : rules?.customerProspect || 7) *
              86400000,
        )
          .toISOString()
          .slice(0, 10)
      : null);
  const overdue = (c: Row) =>
    due(c) && date(due(c)) <= date(businessNow().toISOString());
  const name = (id: string) =>
    data.salesDirectory?.find((u) => u.id === id)?.name ||
    (id === user.id ? user.name : id);
  const tier = (c: Row) =>
    ({ A: "A · 重点客户", B: "B · 成长客户", C: "C · 普通客户" })[
      c.tier as string
    ] || "未分级";
  const matching = customers.filter(
    (c) =>
      [c.name, c.en, c.contact, c.country, c.email, c.industry]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()) &&
      (status === "all" ||
        (status === "won" ? won(c) : status === "due" ? overdue(c) : !won(c))),
  );
  const openProfile = (id: string) => {
    setSelectionIds(matching.map((row) => row.id));
    setSelected(id);
  };
  const c = customers.find((c) => c.id === selected),
    history = c
      ? orders
          .filter((o) => o.customer === c.id)
          .sort((a, b) =>
            a.referenceIndex != null && b.referenceIndex != null
              ? a.referenceIndex - b.referenceIndex
              : String(b.confirmedAt || b.createdAt).localeCompare(
                  a.confirmedAt || a.createdAt,
                ),
          )
      : [],
    annual = history.filter((o) =>
      date(o.confirmedAt || o.createdAt).startsWith(
        String(businessNow().getFullYear()),
      ),
    );
  const communication = c
    ? (data.follows || [])
        .filter((f) => f.customer === c.id)
        .sort(
          (a, b) =>
            Date.parse(b.occurred || b.at) - Date.parse(a.occurred || a.at),
        )
    : [];
  return (
    <>
      <Stats
        items={[
          {
            label: "客户总数",
            onClick: () => {
              setQuery("");
              setStatus("all");
            },
            value: customers.length,
            hint: "当前授权范围内的客户档案",
            icon: Users,
          },
          {
            label: "已成交客户",
            onClick: () => {
              setQuery("");
              setStatus("won");
            },
            value: customers.filter(won).length,
            hint: "至少有一笔非取消正式订单",
            icon: Check,
          },
          {
            label: "维护已到期",
            onClick: () => {
              setQuery("");
              setStatus("due");
            },
            value: customers.filter(overdue).length,
            hint: "日常维护与订单跟进独立计时",
            icon: Clock,
          },
        ]}
      />
      <section className="card">
        <div className="crm-toolbar">
          <div className="search">
            <Search size={16} />
            <input
              aria-label="搜索客户"
              placeholder="搜索客户、联系人、地区…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <select
            aria-label="客户状态"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="all">全部状态</option>
            <option value="won">已成交</option>
            <option value="prospect">未成交</option>
            <option value="due">维护已到期</option>
          </select>
          <span className="count">
            {matching.length} 条记录 ·{" "}
            {user.role === "sales" ? "本人负责客户" : "企业全量业务数据"}
          </span>
          <a className="btn" href="/api/v1/export/customers">
            导出
          </a>
          <button className="btn" onClick={onImport}>
            导入
          </button>
        </div>
        <GridTable
          mobileCards
          empty={
            <EmptyState
              filtered={Boolean(query || status !== "all")}
              title={
                query || status !== "all"
                  ? "没有符合条件的客户"
                  : "还没有客户档案"
              }
              description={
                query || status !== "all"
                  ? "可清除搜索和状态筛选，重新查看当前授权范围内的客户。"
                  : "先建立客户档案，再记录联系信息、报价和维护计划。"
              }
              action={
                query || status !== "all"
                  ? {
                      label: "清除筛选",
                      onClick: () => {
                        setQuery("");
                        setStatus("all");
                      },
                    }
                  : { label: "新增客户", onClick: () => onEdit() }
              }
            />
          }
          heads={[
            "客户名称 / 地区",
            "联系人",
            "交易状态 / 分级",
            "负责人",
            "最近维护 / 下次计划",
            "操作",
          ]}
          body={matching.map((c) => [
            <div className="crm-identity">
              <span className="crm-avatar">
                {(c.en || c.name).slice(0, 2).toUpperCase()}
              </span>
              <div>
                <button className="link" onClick={() => openProfile(c.id)}>
                  {c.name}
                </button>
                <small className="sub">
                  {c.country} · {c.industry || "行业待补充"}
                  {c.demo ? " · 模拟" : ""}
                </small>
              </div>
            </div>,
            <>
              {c.contact}
              <small className="sub">{c.email}</small>
            </>,
            <>
              <span className={`badge ${won(c) ? "approved" : "pending"}`}>
                {won(c) ? "已成交" : "未成交"}
              </span>
              <small className="sub">{tier(c)}</small>
            </>,
            name(c.owner),
            <>
              {date(c.lastFollow)}
              <small className={overdue(c) ? "sub overdue" : "sub"}>
                下次 {date(due(c))}
              </small>
            </>,
            <div className="actions">
              <button className="btn" onClick={() => openProfile(c.id)}>
                档案
              </button>
              <button className="btn soft" onClick={() => onFollow(c)}>
                跟进
              </button>
            </div>,
          ])}
        />
      </section>
      {c && (
        <div className="modal-backdrop">
          <section
            className="modal crm-profile"
            role="dialog"
            aria-modal="true"
            aria-label="客户档案"
          >
            <div className="modal-head">
              <div>
                <h2>客户档案 · {c.name}</h2>
              </div>
              <button
                className="icon-btn"
                aria-label="关闭档案"
                onClick={() => setSelected(null)}
              >
                <X />
              </button>
            </div>
            <RecordNavigation
              ids={selectionIds.filter((id) =>
                customers.some((row) => row.id === id),
              )}
              current={c.id}
              onSelect={setSelected}
            />
            <div className="modal-body">
              <div className="profile-summary">
                <span className="crm-avatar">
                  {(c.en || c.name).slice(0, 2).toUpperCase()}
                </span>
                <div>
                  <h3>{c.name}</h3>
                  <p>
                    {c.country} · {c.industry || "行业待补充"} · 建档{" "}
                    {date(c.since || c.createdAt)}
                  </p>
                </div>
                <span className={`badge ${won(c) ? "approved" : "pending"}`}>
                  {won(c) ? "已成交" : "未成交"}
                </span>
                {(c.tags || []).map((tag: string) => (
                  <span className="badge" key={tag}>
                    {tag}
                  </span>
                ))}
              </div>
              <div className="profile-kv">
                {[
                  ["联系人", c.contact],
                  ["电子邮箱", c.email],
                  ["联系电话", c.phone || "待补充"],
                  ["负责人", name(c.owner)],
                  ["最近有效维护", date(c.lastFollow)],
                  ["下次维护计划", date(due(c))],
                ].map(([label, value]) => (
                  <div key={label}>
                    <small>{label}</small>
                    <strong>
                      {value}
                      {label === "下次维护计划" && overdue(c) && (
                        <span className="badge rejected">已到期</span>
                      )}
                    </strong>
                  </div>
                ))}
              </div>
              <h3>客户年度小结 · {businessNow().getFullYear()}</h3>
              <div className="profile-totals">
                {["CNY", "USD"]
                  .filter((currency) =>
                    annual.some((o) => o.currency === currency),
                  )
                  .map((currency) => {
                    const os = annual.filter((o) => o.currency === currency),
                      total = os.reduce((s, o) => s + o.total, 0),
                      paid = os.reduce((s, o) => s + o.paid, 0);
                    return (
                      <div className="card" key={currency}>
                        <h4>
                          {currency} · {businessNow().getFullYear()} 年{" "}
                          <span className="badge approved annual-count">
                            {os.length} 笔订单
                          </span>
                        </h4>
                        <div className="profile-kv">
                          {[
                            ["订单金额", total],
                            ["已核实回款", paid],
                            ["未结余额", total - paid],
                          ].map(([k, v]) => (
                            <div key={k}>
                              <small>{k}</small>
                              <strong>{fmt(Number(v), currency)}</strong>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
              </div>
              <p className="muted">
                统计口径：本年确认的非取消订单，按原币分别统计；已收为这些订单当前有效核销额。
              </p>
              <p className="purchase-summary">
                本年采购商品：
                {Object.entries(
                  annual
                    .flatMap((o) => o.items)
                    .reduce(
                      (r: any, i: any) => ({
                        ...r,
                        [i.name]: (r[i.name] || 0) + i.qty,
                      }),
                      {},
                    ),
                )
                  .map(([n, q]) => `${n} × ${q} 件`)
                  .join(" / ") || "暂无订单"}
              </p>
              <h3>订单历史</h3>
              <GridTable
                heads={["订单", "状态", "金额", "已收 / 余额", "操作"]}
                body={history.map((o) => [
                  o.id,
                  <span
                    className={
                      "badge " +
                      (o.status === "completed" ||
                      (o.items || []).every((i: any) => i.delivered >= i.qty)
                        ? "approved"
                        : "confirmed")
                    }
                  >
                    {orderStage(o)}
                  </span>,
                  fmt(o.total, o.currency),
                  `${fmt(o.paid, o.currency)} / ${fmt(o.total - o.paid, o.currency)}`,
                  <button
                    className="btn"
                    onClick={() => {
                      onOrder(o, history);
                    }}
                  >
                    查看
                  </button>,
                ])}
              />
              <h3 className="section-gap">沟通时间线</h3>
              <div className="crm-timeline">
                {communication.map((f) => (
                  <article key={f.id}>
                    <p>{f.note}</p>
                    <small>
                      {f.channel || "历史记录"} · {name(f.actor)} ·{" "}
                      {new Date(f.occurred || f.at).toLocaleString()} ·{" "}
                      {{
                        customers: "客户维护",
                        quotes: "报价跟进",
                        orders: "订单跟进",
                      }[f.kind as string] || f.kind}{" "}
                      {f.kind !== "customers" ? f.entity : ""}
                    </small>
                    <small>
                      下次计划 {f.next}{" "}
                      {f.syncCustomer ? "· 已同步客户维护" : ""}
                    </small>
                  </article>
                ))}
                {!communication.length && <p className="empty">暂无沟通记录</p>}
              </div>
            </div>
            <div className="modal-foot">
              <button className="btn" onClick={() => setSelected(null)}>
                关闭
              </button>
              <button
                className="btn"
                onClick={() => {
                  setSelected(null);
                  onEdit(c);
                }}
              >
                编辑资料
              </button>
              <button
                className="btn"
                onClick={() => {
                  setSelected(null);
                  onNewTask(c);
                }}
              >
                {newTaskLabel}
              </button>
              <button
                className="btn primary"
                onClick={() => {
                  setSelected(null);
                  onFollow(c);
                }}
              >
                记录客户维护
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
export function Overview({
  data,
  onGo,
  onOrder,
  onTask,
  en = false,
}: {
  data: Data;
  onGo: (s: string, filter?: string) => void;
  onOrder: (o: Row) => void;
  onTask: (n: Row) => void;
  en?: boolean;
}) {
  const [currency, setCurrency] = useState("CNY"),
    orders = (data.orders || []).filter((o) => o.status !== "cancelled"),
    os = orders.filter((o) => o.currency === currency),
    active = orders.filter((o) => o.status === "confirmed"),
    T = (zh: string, eng: string) => (en ? eng : zh);
  const total = os.reduce((s, o) => s + o.total, 0),
    paid = os.reduce((s, o) => s + o.paid, 0),
    tasks = (data.notifications || []).filter((n) => !n.resolved);
  const [metricRows, setMetricRows] = useState<{
    title: string;
    rows: React.ReactNode[][];
  } | null>(null);
  const drill = (
    title: string,
    records: Row[],
    value: (r: Row) => React.ReactNode,
  ) => setMetricRows({ title, rows: records.map((r) => [r.id, value(r)]) });
  const posted = data.cashEntries || [];
  const recordedReceipts = new Set(
    posted.filter((e) => e.action === "receipt-verify").map((e) => e.receipt),
  );
  const cashMovements = [
    ...posted,
    ...(data.receipts || [])
      .filter(
        (r) =>
          !recordedReceipts.has(r.id) &&
          (r.status === "verified" ||
            (r.status === "reversed" && r.reversedAt)),
      )
      .flatMap((r) => [
        { currency: r.currency, effectiveDate: r.receivedAt, amount: r.amount },
        ...(r.status === "reversed" &&
        !posted.some(
          (e) => e.receipt === r.id && e.action === "receipt-reverse",
        )
          ? [
              {
                currency: r.currency,
                effectiveDate: r.reversedAt,
                amount: -r.amount,
              },
            ]
          : []),
      ]),
  ];
  const months = Array.from({ length: 6 }, (_, i) => {
      const d = businessNow();
      d.setDate(1);
      d.setMonth(d.getMonth() - 5 + i);
      const key = d.toISOString().slice(0, 7),
        rows = os.filter((o) =>
          (o.confirmedAt || o.createdAt)?.startsWith(key),
        );
      return {
        key,
        total: rows.reduce((s, o) => s + o.total, 0),
        paid: cashMovements
          .filter(
            (r) => r.currency === currency && r.effectiveDate?.startsWith(key),
          )
          .reduce((s, r) => s + r.amount, 0),
      };
    }),
    max = Math.max(
      1,
      ...months.map((m) => Math.max(m.total, Math.abs(m.paid))),
    );
  return (
    <>
      <div className="overview-control">
        <span>
          {T(
            "按订单原币统计，不混合人民币和美元",
            "Totals in original currency",
          )}
        </span>
        <select
          aria-label="统计币种"
          value={currency}
          onChange={(e) => setCurrency(e.target.value)}
        >
          <option>CNY</option>
          <option>USD</option>
        </select>
      </div>
      <Stats
        items={[
          {
            label: T("已确认订单金额", "Confirmed orders"),
            onClick: () =>
              drill(T("已确认订单金额", "Confirmed orders"), os, (o) =>
                fmt(o.total, currency),
              ),
            value: fmt(total, currency),
            hint: `${os.length} ${T("笔非取消订单", "orders")}`,
            icon: FileText,
          },
          {
            label: T("已核实回款", "Verified payments"),
            onClick: () =>
              drill(T("已核实回款", "Verified payments"), os, (o) =>
                fmt(o.paid, currency),
              ),
            value: fmt(paid, currency),
            hint: `${T("回款覆盖率", "Payment coverage")} ${total ? ((100 * paid) / total).toFixed(1) : 0}%`,
            icon: Wallet,
          },
          {
            label: T("逾期未结金额", "Overdue balance"),
            onClick: () =>
              drill(
                T("逾期未结金额", "Overdue balance"),
                os.filter(
                  (o) =>
                    o.balanceDue &&
                    o.balanceDue < businessDay() &&
                    o.total > o.paid,
                ),
                (o) => fmt(o.total - o.paid, currency),
              ),
            value: fmt(
              os
                .filter((o) => o.balanceDue && o.balanceDue < businessDay())
                .reduce((s, o) => s + Math.max(0, o.total - o.paid), 0),
              currency,
            ),
            hint: T("签收和收款独立记录", "Delivery and payment are separate"),
            icon: Clock,
          },
          {
            label: T("待处理事项", "Pending tasks"),
            onClick: () =>
              drill(T("待处理事项", "Pending tasks"), tasks, (o) =>
                notificationTitle(o, en),
              ),
            value: tasks.length,
            hint: T(
              "生产、发货和签收进度",
              "Production, shipments and delivery",
            ),
            icon: Truck,
          },
        ]}
      />
      {metricRows && (
        <section className="card">
          <h3>{metricRows.title}</h3>
          <GridTable
            heads={[T("记录", "Record"), T("明细", "Value")]}
            body={metricRows.rows}
          />
          <button className="btn" onClick={() => setMetricRows(null)}>
            {T("收起", "Close")}
          </button>
        </section>
      )}
      <div className="stage-flow">
        {[
          [
            "inquiries",
            T("询价申请", "Requests"),
            (data.inquiries || []).filter((i) => i.status === "new").length,
          ],
          [
            "quotes",
            T("报价审批", "Approvals"),
            (data.quotes || []).filter((q) => q.status === "pending").length,
          ],
          [
            "orders",
            T("待生产释放", "Awaiting release"),
            active.filter((o) => !o.released).length,
          ],
          [
            "orders",
            T("生产 / 备货", "Production"),
            active.filter(
              (o) =>
                o.released &&
                o.items.some(
                  (i: any) => i.produced + (i.reservedStock || 0) < i.qty,
                ),
            ).length,
          ],
          [
            "orders",
            T("发货 / 签收", "Delivery"),
            active.filter((o) =>
              o.items.some((i: any) => i.shipped > i.delivered),
            ).length,
          ],
          [
            "orders",
            T("已签收待结清", "Delivered, unpaid"),
            active.filter(
              (o) =>
                o.items.every((i: any) => i.delivered === i.qty) &&
                o.paid < o.total,
            ).length,
          ],
        ].map(([page, label, n], i) => (
          <button
            key={i}
            onClick={() =>
              onGo(
                String(page),
                [
                  "new",
                  "pending",
                  "待释放",
                  "待生产",
                  "待签收",
                  "已签收待尾款",
                ][i],
              )
            }
          >
            <small>{label}</small>
            <strong>{n}</strong>
            <span>0{i + 1}</span>
          </button>
        ))}
      </div>
      <div className="dashboard-grid">
        <section className="card">
          <div className="card-head">
            <h2>
              {T("订单与回款趋势", "Orders and payments")} · {currency}
            </h2>
            <small>
              {T(
                "订单按确认月，核实收款按实际到账月",
                "Last six months of orders",
              )}
            </small>
          </div>
          <div className="crm-chart" aria-label="订单与回款趋势">
            {months.map((m) => (
              <div className="chart-month" key={m.key}>
                <div className="bars">
                  <i
                    title={`${m.key} ${fmt(m.total, currency)}`}
                    style={{ height: `${(m.total / max) * 100}%` }}
                  />
                  <i
                    title={fmt(m.paid, currency)}
                    style={{
                      height: `${(Math.abs(m.paid) / max) * 100}%`,
                      ...(m.paid < 0 ? { background: "#b8433e" } : {}),
                    }}
                  />
                </div>
                <small>
                  {m.key.slice(5)}
                  {T("月", "")}
                </small>
              </div>
            ))}
          </div>
          <div className="chart-legend">
            <span>● {T("订单金额", "Orders")}</span>
            <span>● {T("当月到账净额", "Net receipts")}</span>
            {months.some((m) => m.paid < 0) && (
              <span style={{ color: "#b8433e" }}>
                ● {T("净冲正", "Net reversals")}
              </span>
            )}
          </div>
          <details className="chart-details">
            <summary>{T("查看每月金额明细", "View monthly amounts")}</summary>
            <div className="table-scroll">
              <table>
                <caption>
                  {T(
                    "近六个月订单与已收金额",
                    "Orders and receipts for the last six months",
                  )}{" "}
                  · {currency}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{T("月份", "Month")}</th>
                    <th scope="col">{T("订单金额", "Orders")}</th>
                    <th scope="col">{T("当月到账净额", "Net receipts")}</th>
                  </tr>
                </thead>
                <tbody>
                  {months.map((m) => (
                    <tr key={m.key}>
                      <th scope="row">{m.key}</th>
                      <td>{fmt(m.total, currency)}</td>
                      <td>{fmt(m.paid, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </section>
        <section className="card">
          <div className="card-head">
            <h2 className="priority-title">
              {T("优先处理", "Priority tasks")}
            </h2>
            <button className="link" onClick={() => onGo("notifications")}>
              {T("全部待办", "All tasks")} →
            </button>
          </div>
          <div className="priority-tasks">
            {tasks.slice(0, 4).map((n) => (
              <button key={n.id} onClick={() => onTask(n)}>
                <Clock size={18} />
                <div>
                  <strong>{notificationEntity(n, data, en)}</strong>
                  <small>{notificationTitle(n, en)}</small>
                  <small>
                    {n.due &&
                      (new Date(n.due).getTime() < businessNow().getTime()
                        ? T("已到期", "Overdue")
                        : T("到期", "Due"))}{" "}
                    {date(n.due)}
                  </small>
                </div>
              </button>
            ))}
            {!tasks.length && (
              <p className="empty">
                {T("当前没有未读待办", "No unread tasks")}
              </p>
            )}
          </div>
        </section>
      </div>
      <section className="card section-gap">
        <div className="card-head">
          <h2>{T("重点订单跟踪", "Priority orders")}</h2>
          <button className="link" onClick={() => onGo("orders")}>
            {T("全部订单", "All orders")} →
          </button>
        </div>
        <GridTable
          mobileCards
          heads={[
            T("订单 / 客户", "Order / Customer"),
            T("履约状态", "Fulfillment"),
            T("金额", "Amount"),
            T("已收 / 余额", "Paid / Balance"),
            T("交期", "Delivery"),
          ]}
          body={active
            .slice()
            .sort((a, b) =>
              String(a.lastFollow || a.createdAt).localeCompare(
                b.lastFollow || b.createdAt,
              ),
            )
            .slice(0, 5)
            .map((o) => [
              <button className="link" onClick={() => onOrder(o)}>
                {o.id}
                <small className="sub">
                  {data.customers?.find((c) => c.id === o.customer)?.name}
                </small>
              </button>,
              orderStage(o),
              fmt(o.total, o.currency),
              `${fmt(o.paid, o.currency)} / ${fmt(o.total - o.paid, o.currency)}`,
              o.eta,
            ])}
        />
      </section>
    </>
  );
}
