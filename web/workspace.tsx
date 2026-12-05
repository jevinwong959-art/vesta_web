import "./record-pages.css";
import { productUnit } from "./pricing";
import { businessNow, businessDay, displayTime } from "./clock";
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

export const fmt = (n: number | null, c = "CNY", en?: boolean) =>
  n == null
    ? "—"
    : new Intl.NumberFormat(
        (en === undefined ? c !== "CNY" : en) ? "en-US" : "zh-CN",
        {
          style: "currency",
          currency: c,
        },
      ).format(n || 0);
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
  en,
  onFollow,
  onEdit,
  onOrder,
  onRelated,
  onQuote,
  tasksReady,
  onImport,
  openCustomer,
  onNewTask,
  newTaskLabel,
}: {
  data: Data;
  user: any;
  en: boolean;
  onFollow: (c: Row) => void;
  onEdit: (c?: Row) => void;
  onOrder: (o: Row, scope?: Row[]) => void;
  onRelated: (kind: string, row: Row) => void;
  onQuote: (customer: Row) => void;
  tasksReady: boolean;
  onImport: () => void;
  openCustomer?: string;
  onNewTask: (c: Row) => void;
  newTaskLabel: string;
}) {
  const T = (zh: string, english: string) => (en ? english : zh);
  const viewKey = "vesta-customer-view:" + user.id;
  const [savedView, setSavedView] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem(viewKey) || "null") || {};
    } catch {
      return {};
    }
  });
  const [query, setQuery] = useState<string>(savedView.query || ""),
    [status, setStatus] = useState<string>(savedView.status || "all"),
    [sort, setSort] = useState<string>(savedView.sort || "original"),
    [selected, setSelected] = useState<string | null>(null),
    [preview, setPreview] = useState<Row | null>(null),
    [profileTab, setProfileTab] = useState("overview"),
    [selectionIds, setSelectionIds] = useState<string[]>([]);
  useEffect(() => {
    if (openCustomer && data.customers?.some((c) => c.id === openCustomer)) {
      setSelectionIds([openCustomer]);
      window.location.hash = "customer/" + encodeURIComponent(openCustomer);
    }
  }, [openCustomer]);
  useEffect(() => {
    const sync = () => {
      const match = /^#customer\/([^/]+)$/.exec(window.location.hash);
      setSelected(match?.[1] || null);
      setPreview(null);
      setProfileTab("overview");
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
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
    ({
      A: T("A · 重点客户", "A · Key account"),
      B: T("B · 成长客户", "B · Growth account"),
      C: T("C · 普通客户", "C · Standard account"),
    })[c.tier as string] || T("未分级", "Unclassified");
  const matching = customers.filter(
    (c) =>
      [c.name, c.en, c.contact, c.country, c.email, c.industry]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()) &&
      (status === "all" ||
        (status === "won" ? won(c) : status === "due" ? overdue(c) : !won(c))),
  );
  if (sort === "due")
    matching.sort((a, b) => (due(a) || "9999").localeCompare(due(b) || "9999"));
  if (sort === "name") matching.sort((a, b) => a.name.localeCompare(b.name));
  const savedMatches =
    savedView.query === query &&
    savedView.status === status &&
    savedView.sort === sort;
  const openProfile = (id: string) => {
    setSelectionIds(matching.map((row) => row.id));
    window.location.hash = "customer/" + encodeURIComponent(id);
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
  const tasks = (data.tasks || []).filter(
    (t) => t.customer === c?.id && t.status !== "completed",
  );
  const related = (kind: string) =>
    (data[kind] || []).filter((r) => r.customer === c?.id);
  const back = () => {
    window.location.hash = "customers";
  };
  if (selected && data.customers && !c)
    return (
      <section className="card">
        <p>
          {T(
            "当前账号无法查看此客户档案。",
            "This customer record is unavailable to your account.",
          )}
        </p>
        <button className="btn" onClick={back}>
          {T("返回客户列表", "Back to customers")}
        </button>
      </section>
    );
  return (
    <>
      <div hidden={!!c}>
        <Stats
          items={[
            {
              label: T("客户总数", "Customers"),
              onClick: () => {
                setQuery("");
                setStatus("all");
              },
              value: customers.length,
              hint: T(
                "当前授权范围内的客户档案",
                "Customer records in your scope",
              ),
              icon: Users,
            },
            {
              label: T("已成交客户", "Trading customers"),
              onClick: () => {
                setQuery("");
                setStatus("won");
              },
              value: customers.filter(won).length,
              hint: T(
                "至少有一笔非取消正式订单",
                "At least one active or completed order",
              ),
              icon: Check,
            },
            {
              label: T("维护已到期", "Follow-up due"),
              onClick: () => {
                setQuery("");
                setStatus("due");
              },
              value: customers.filter(overdue).length,
              hint: T(
                "日常维护与订单跟进独立计时",
                "Account follow-ups are scheduled separately from orders",
              ),
              icon: Clock,
            },
          ]}
        />
        <section className="card">
          <div className="crm-toolbar">
            <div className="search">
              <Search size={16} />
              <input
                aria-label={T("搜索客户", "Search customers")}
                placeholder={T(
                  "搜索客户、联系人、地区…",
                  "Search by customer, contact or region…",
                )}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <select
              aria-label={T("客户状态", "Customer status")}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="all">{T("全部状态", "All statuses")}</option>
              <option value="won">{T("已成交", "Trading")}</option>
              <option value="prospect">{T("未成交", "Prospect")}</option>
              <option value="due">{T("维护已到期", "Follow-up due")}</option>
            </select>
            <select
              aria-label={T("客户排序", "Sort customers")}
              value={sort}
              onChange={(e) => setSort(e.target.value)}
            >
              <option value="original">{T("默认顺序", "Default order")}</option>
              <option value="due">
                {T("下次跟进最早", "Next follow-up first")}
              </option>
              <option value="name">{T("客户名称", "Customer name")}</option>
            </select>
            <button
              type="button"
              className="btn"
              disabled={savedMatches}
              onClick={() => {
                const view = { query, status, sort };
                try {
                  sessionStorage.setItem(viewKey, JSON.stringify(view));
                  setSavedView(view);
                } catch {}
              }}
            >
              {savedMatches
                ? T("视图已保存", "View saved")
                : T("保存当前视图", "Save current view")}
            </button>
            <span className="count">
              {matching.length} {T("条记录 ·", "records ·")}{" "}
              {user.role === "sales"
                ? T("本人负责客户", "My customers")
                : user.role === "manager"
                  ? T("本团队负责客户", "Team customers")
                  : T("企业客户", "All company customers")}
            </span>
            <a className="btn" href="/api/v1/export/customers">
              {T("导出", "Export")}
            </a>
            <button className="btn" onClick={onImport}>
              {T("导入", "Import")}
            </button>
          </div>
          <GridTable
            mobileCards
            empty={
              <EmptyState
                filtered={Boolean(query || status !== "all")}
                title={
                  query || status !== "all"
                    ? T("没有符合条件的客户", "No matching customers")
                    : T("还没有客户档案", "No customers yet")
                }
                description={
                  query || status !== "all"
                    ? T(
                        "可清除搜索和状态筛选，重新查看当前授权范围内的客户。",
                        "Clear search and status filters to see customers in your scope.",
                      )
                    : T(
                        "先建立客户档案，再记录联系信息、报价和维护计划。",
                        "Create a customer record to track contacts, quotations and follow-ups.",
                      )
                }
                action={
                  query || status !== "all"
                    ? {
                        label: T("清除筛选", "Clear filters"),
                        onClick: () => {
                          setQuery("");
                          setStatus("all");
                        },
                      }
                    : {
                        label: T("新增客户", "New customer"),
                        onClick: () => onEdit(),
                      }
                }
              />
            }
            heads={[
              T("客户名称 / 地区", "Customer / Region"),
              T("联系人", "Contact"),
              T("交易状态 / 分级", "Status / Tier"),
              T("负责人", "Account owner"),
              T("最近维护 / 下次计划", "Last / next follow-up"),
              T("操作", "Actions"),
            ]}
            body={matching.map((c) => [
              <div className="crm-identity">
                <span className="crm-avatar">
                  {(c.en || c.name).slice(0, 2).toUpperCase()}
                </span>
                <div>
                  <a
                    className="link"
                    href={"#customer/" + encodeURIComponent(c.id)}
                    onClick={() =>
                      setSelectionIds(matching.map((row) => row.id))
                    }
                  >
                    {en ? c.en || c.name : c.name}
                  </a>
                  <small className="sub">
                    {c.country} ·{" "}
                    {c.industry || T("行业待补充", "Industry not recorded")}
                    {c.demo ? T(" · 模拟", " · Demo") : ""}
                  </small>
                </div>
              </div>,
              <>
                {c.contact}
                <small className="sub">{c.email}</small>
              </>,
              <>
                <span className={`badge ${won(c) ? "approved" : "pending"}`}>
                  {won(c) ? T("已成交", "Trading") : T("未成交", "Prospect")}
                </span>
                <small className="sub">{tier(c)}</small>
              </>,
              name(c.owner),
              <>
                {date(c.lastFollow)}
                <small className={overdue(c) ? "sub overdue" : "sub"}>
                  {T("下次", "Next")} {date(due(c))}
                </small>
              </>,
              <div className="actions">
                <button className="btn" onClick={() => setPreview(c)}>
                  {T("快速预览", "Preview")}
                </button>
                <button className="btn soft" onClick={() => onFollow(c)}>
                  {T("跟进", "Follow up")}
                </button>
              </div>,
            ])}
          />
        </section>
      </div>
      {preview && !c && (
        <div className="modal-backdrop customer-preview">
          <section
            className="modal narrow"
            role="dialog"
            aria-label={T("客户预览", "Customer preview")}
          >
            <div className="modal-head">
              <h2>{en ? preview.en || preview.name : preview.name}</h2>
              <button
                className="icon-btn"
                aria-label={T("关闭", "Close")}
                onClick={() => setPreview(null)}
              >
                <X />
              </button>
            </div>
            <div className="modal-body">
              <p>
                {preview.contact} · {preview.email}
              </p>
              <p>
                {T("负责人", "Account owner")} {name(preview.owner)}
              </p>
              <p>
                {T("下次跟进", "Next follow-up")} {date(due(preview))}
              </p>
            </div>
            <div className="modal-actions">
              <button
                className="btn primary"
                onClick={() => openProfile(preview.id)}
              >
                {T("打开完整档案", "Open customer record")}
              </button>
            </div>
          </section>
        </div>
      )}
      {c && (
        <section
          className="card customer-record"
          aria-label={T("客户档案", "Customer record")}
        >
          <div className="record-title">
            <div>
              <button className="link" onClick={back}>
                {T("返回客户列表", "Back to customers")}
              </button>
              <h2>{en ? c.en || c.name : c.name}</h2>
            </div>
            <div className="actions">
              <button className="btn" onClick={() => onEdit(c)}>
                {T("编辑资料", "Edit profile")}
              </button>
              <button className="btn" onClick={() => onQuote(c)}>
                {T("新建报价", "New quotation")}
              </button>
              <button className="btn" onClick={() => onNewTask(c)}>
                {newTaskLabel}
              </button>
              <button className="btn primary" onClick={() => onFollow(c)}>
                {T("记录客户维护", "Log follow-up")}
              </button>
            </div>
          </div>
          <RecordNavigation
            ids={selectionIds.filter((id) =>
              customers.some((row) => row.id === id),
            )}
            current={c.id}
            en={en}
            onSelect={(id) => {
              window.location.hash = "customer/" + encodeURIComponent(id);
            }}
          />
          <div className="record-body">
            <div className="profile-summary">
              <span className="crm-avatar">
                {(c.en || c.name).slice(0, 2).toUpperCase()}
              </span>
              <div>
                <p>
                  {c.country} ·{" "}
                  {c.industry || T("行业待补充", "Industry not recorded")}{" "}
                  {T("· 建档", "· Created")} {date(c.since || c.createdAt)}
                </p>
              </div>
              <span className={`badge ${won(c) ? "approved" : "pending"}`}>
                {won(c) ? T("已成交", "Trading") : T("未成交", "Prospect")}
              </span>
              {(c.tags || []).map((tag: string) => (
                <span className="badge" key={tag}>
                  {tag}
                </span>
              ))}
            </div>
            <div className="profile-kv">
              {[
                [T("联系人", "Contact"), c.contact],
                [
                  T("未完成任务", "Open tasks"),
                  tasksReady ? String(tasks.length) : T("读取中", "Loading…"),
                ],
                [T("电子邮箱", "Email"), c.email],
                [
                  T("联系电话", "Phone"),
                  c.phone || T("待补充", "Not recorded"),
                ],
                [T("负责人", "Account owner"), name(c.owner)],
                [T("最近有效维护", "Last follow-up"), date(c.lastFollow)],
                [T("下次维护计划", "Next follow-up"), date(due(c))],
              ].map(([label, value]) => (
                <div key={label}>
                  <small>{label}</small>
                  <strong>
                    {value}
                    {label === T("下次维护计划", "Next follow-up") &&
                      overdue(c) && (
                        <span className="badge rejected">
                          {T("已到期", "Due")}
                        </span>
                      )}
                  </strong>
                </div>
              ))}
            </div>
            <nav
              className="tabs record-tabs"
              aria-label={T("档案内容", "Customer sections")}
            >
              {[
                ["overview", T("概览", "Overview")],
                ["follow", T("跟进与任务", "Follow-ups & tasks")],
                ["quotes", T("询价与报价", "Requests & quotations")],
                ["orders", T("订单", "Orders")],
                ["files", T("相关文件", "Files")],
              ].map(([id, label]) => (
                <button
                  key={id}
                  className={profileTab === id ? "active" : ""}
                  aria-pressed={profileTab === id}
                  onClick={() => setProfileTab(id)}
                >
                  {label}
                </button>
              ))}
            </nav>
            {profileTab === "overview" && (
              <>
                <h3>
                  {T("客户年度小结 ·", "Annual summary ·")}{" "}
                  {businessNow().getFullYear()}
                </h3>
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
                            {currency} · {businessNow().getFullYear()}{" "}
                            {T("年", "")}{" "}
                            <span className="badge approved annual-count">
                              {os.length} {T("笔订单", "orders")}
                            </span>
                          </h4>
                          <div className="profile-kv">
                            {[
                              [T("订单金额", "Order total"), total],
                              [T("已核实回款", "Verified payments"), paid],
                              [T("未结余额", "Balance due"), total - paid],
                            ].map(([k, v]) => (
                              <div key={k}>
                                <small>{k}</small>
                                <strong>{fmt(Number(v), currency, en)}</strong>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                </div>
                <p className="muted">
                  {T(
                    "统计口径：本年确认的非取消订单，按原币分别统计；已收为这些订单当前有效核销额。",
                    "Totals cover non-cancelled orders confirmed this year, grouped by currency. Payments include effective allocations to these orders.",
                  )}
                </p>
                <p className="purchase-summary">
                  {T("本年采购商品：", "Items purchased this year:")}
                  {Object.entries(
                    annual
                      .flatMap((o) => o.items)
                      .reduce(
                        (r: any, i: any) => ({
                          ...r,
                          [i.name + "（" + productUnit(i, en) + "）"]:
                            (r[i.name + "（" + productUnit(i) + "）"] || 0) +
                            i.qty,
                        }),
                        {},
                      ),
                  )
                    .map(([n, q]) => `${n} × ${q}`)
                    .join(" / ") || T("暂无订单", "No orders")}
                </p>
              </>
            )}
            {profileTab === "orders" && (
              <>
                <h3>{T("订单历史", "Order history")}</h3>
                <GridTable
                  heads={[
                    T("订单", "Orders"),
                    T("状态", "Status"),
                    T("金额", "Amount"),
                    T("已收 / 余额", "Paid / Balance"),
                    T("操作", "Actions"),
                  ]}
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
                      {orderStage(o, en)}
                    </span>,
                    fmt(o.total, o.currency),
                    `${fmt(o.paid, o.currency)} / ${fmt(o.total - o.paid, o.currency)}`,
                    <button
                      className="btn"
                      onClick={() => {
                        onOrder(o, history);
                      }}
                    >
                      {T("查看", "View")}
                    </button>,
                  ])}
                />
              </>
            )}
            {profileTab === "quotes" &&
              ["inquiries", "quotes"].map((kind) => (
                <section key={kind}>
                  <h3>
                    {kind === "quotes"
                      ? T("关联报价", "Related quotations")
                      : T("采购需求", "Purchase requests")}
                  </h3>
                  <GridTable
                    heads={[
                      T("编号", "Reference"),
                      T("日期", "Date"),
                      T("状态", "Status"),
                    ]}
                    body={related(kind).map((r) => [
                      <button
                        className="link"
                        onClick={() => onRelated(kind, r)}
                      >
                        {r.id}
                      </button>,
                      date(r.createdAt || r.at),
                      recordStatus(r.status, T),
                    ])}
                  />
                </section>
              ))}
            {profileTab === "files" && (
              <GridTable
                heads={[
                  T("合同", "Contract"),
                  T("关联订单", "Related order"),
                  T("版本", "Version"),
                  T("签署状态", "Signing status"),
                ]}
                body={related("contracts").map((r) => [
                  <button
                    className="link"
                    onClick={() => onRelated("contracts", r)}
                  >
                    {r.name}
                  </button>,
                  r.order,
                  "V" + r.version,
                  recordStatus(r.status, T),
                ])}
              />
            )}
            {profileTab === "follow" && (
              <>
                <h3>{T("未完成任务", "Open tasks")}</h3>
                {tasksReady ? (
                  <GridTable
                    heads={[
                      T("任务", "Task"),
                      T("负责人", "Account owner"),
                      T("截止日期", "Due date"),
                    ]}
                    body={tasks.map((t) => [
                      t.title,
                      name(t.assignee),
                      date(t.due),
                    ])}
                  />
                ) : (
                  <p role="status">
                    {T("正在读取跟进任务…", "Loading follow-up tasks…")}
                  </p>
                )}
                <h3 className="section-gap">
                  {T("沟通时间线", "Communication history")}
                </h3>
                <div className="crm-timeline">
                  {communication.map((f) => (
                    <article key={f.id}>
                      <p>{f.note}</p>
                      <small>
                        {f.channel || T("历史记录", "Historical entry")} ·{" "}
                        {name(f.actor)} · {displayTime(f.occurred || f.at, en)}{" "}
                        ·{" "}
                        {{
                          customers: T("客户维护", "Account follow-up"),
                          quotes: T("报价跟进", "Quotation follow-up"),
                          orders: T("订单跟进", "Order follow-up"),
                        }[f.kind as string] || f.kind}{" "}
                        {f.kind !== "customers" ? f.entity : ""}
                      </small>
                      <small>
                        {T("下次计划", "Next follow-up")} {f.next}{" "}
                        {f.syncCustomer
                          ? T("· 已同步客户维护", "· Account plan updated")
                          : ""}
                      </small>
                    </article>
                  ))}
                  {!communication.length && (
                    <p className="empty">
                      {T("暂无沟通记录", "No communication history yet")}
                    </p>
                  )}
                </div>
              </>
            )}
          </div>
        </section>
      )}
    </>
  );
}
const recordStatus = (key: string, T: (zh: string, en: string) => string) =>
  ({
    new: T("待处理", "Awaiting review"),
    open: T("待处理", "Awaiting review"),
    quoted: T("已报价", "Quoted"),
    draft: T("草稿", "Draft"),
    pending: T("待审批", "Awaiting approval"),
    approved: T("已批准", "Approved"),
    accepted: T("已接受", "Accepted"),
    rejected: T("已退回", "Returned"),
    void: T("已作废", "Voided"),
    signed: T("已签署", "Signed"),
    processed: T("已处理", "Processed"),
  })[key] || key;
export function Overview({
  data,
  tasks,
  role,
  onGo,
  onOrder,
  onTask,
  en = false,
}: {
  data: Data;
  tasks: Row[];
  role: string;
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
    paid = os.reduce((s, o) => s + o.paid, 0);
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
      <section className="card dashboard-actions">
        <div className="card-head">
          <h2 className="priority-title">
            {T("需要我处理", "My next actions")}
          </h2>
          <button
            className="link"
            onClick={() => onGo("notifications", "todo")}
          >
            {T("全部待办", "All tasks")} →
          </button>
        </div>
        <div className="priority-tasks">
          {tasks.slice(0, 5).map((n) => (
            <button key={n.id} onClick={() => onTask(n)}>
              <Clock size={18} />
              <div>
                <strong>{notificationEntity(n, data, en)}</strong>
                <small>{n.title}</small>
                <small>
                  {n.due &&
                    (new Date(n.due).getTime() < businessNow().getTime()
                      ? T("已到期", "Overdue")
                      : T("到期", "Due"))}{" "}
                  {n.due}
                </small>
              </div>
            </button>
          ))}
          {!tasks.length && (
            <p className="empty">
              {T("当前没有需要您处理的事项。", "You have no pending actions.")}{" "}
              <button
                className="link"
                onClick={() =>
                  onGo(
                    role === "manager"
                      ? "orders"
                      : role === "sales"
                        ? "customers"
                        : "receipts",
                  )
                }
              >
                {role === "manager"
                  ? T("查看团队订单", "View team orders")
                  : role === "sales"
                    ? T("查看我的客户", "View my customers")
                    : T("查看客户回款", "View customer payments")}
              </button>
            </p>
          )}
        </div>
      </section>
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
              "当前账号可处理的业务事项",
              "Actions available to your account",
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
      {(os.length > 0 ||
        cashMovements.some((r) => r.currency === currency)) && (
        <div className="dashboard-trend">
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
        </div>
      )}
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
