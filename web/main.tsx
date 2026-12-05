import FormModal from "./form-loader";
import { Login } from "./login";
import type { Form, Field } from "./form-types";
import {
  PricingNote,
  displayCurrency,
  productPrice,
  productUnit,
  quantitySummary,
} from "./pricing";
import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutDashboard,
  Percent,
  ReceiptText,
  Ship,
  Users,
  Package,
  FileText,
  Truck,
  Wallet,
  Bell,
  Settings,
  ArrowUpRight,
  Plus,
  Search,
  RefreshCw,
  LogOut,
  ChevronRight,
  Globe,
  X,
  Check,
  Shield,
  Download,
  Clock,
  Layers,
  Mail,
  Activity,
  Menu,
} from "lucide-react";
import "./tokens.css";
import "./screen.css";
import "./login.css";
import "./print.css";
import { ModalAccess } from "./modal-access";
import { useMobileNavigation } from "./mobile-navigation";
import { RecordsTable, EmptyState, RecordsLanguage } from "./records-table";
import { RecordNavigation } from "./record-navigation";
import { businessDay, businessNow, setReferenceDate } from "./clock";
import {
  BusinessDetail,
  QuoteDocument,
  RequestDialog,
  type RequestDraft,
  Dialog,
  Table as ParityTable,
  KV,
  DataCenter,
  duePayment,
} from "./parity";
import {
  Customers,
  Overview,
  PortalHome,
  Stats,
  orderStage,
  notificationTitle,
  notificationEntity,
} from "./workspace";

type Row = { id: string; [key: string]: any };
type User = {
  id: string;
  name: string;
  role: string;
  customer?: string;
  csrf: string;
};
const ruleNames: Record<string, string> = {
  orderDays: "订单跟进周期（天）",
  quoteDays: "报价跟进周期（天）",
  customerProspect: "未成交客户维护（天）",
  customerActive: "已成交客户维护（天）",
  escalationDays: "逾期升级间隔（天）",
  approvalHours: "审批时限（小时）",
  riskAmount: "风险金额阈值（CNY）",
  discount: "折扣审批阈值（0–1）",
  margin: "毛利审批阈值（0–1）",
  depositPct: "预付款审批阈值（%）",
};
const money = (n: any, c = "CNY") =>
  new Intl.NumberFormat(c === "CNY" ? "zh-CN" : "en-US", {
    style: "currency",
    currency: c,
  }).format(Number(n || 0));
const today = businessDay;
const future = (n = 30) =>
  new Date(businessNow().getTime() + n * 86400000).toISOString().slice(0, 10);
const statuses: Record<string, string> = {
  cancelled: "已取消",
  void: "已作废",
  quoted: "已报价",
  closed: "已关闭",
  ordered: "已转订单",
  new: "待受理",
  draft: "草稿",
  pending: "待审批 / 核实",
  approved: "已批准",
  accepted: "已接受",
  rejected: "已退回",
  confirmed: "履约中",
  completed: "已完成",
  verified: "已核实",
  reversed: "已冲正",
  signed: "已签署",
  captured: "本地已捕获",
};
const productKinds: Record<string, string> = {
  "VT-TM500": "cup",
  "VT-BP156": "bag",
  "VT-NB-A5": "book",
  "VT-UM03": "umbrella",
  "VT-CB12": "tote",
  "VT-GBOX": "box",
};
const categoryNames: Record<string, string> = {
  日用礼品: "Everyday gifts",
  商务出行: "Travel",
  办公文具: "Office",
  包装配套: "Packaging",
};
const categoryLabel = (category: string, en: boolean) =>
  en ? categoryNames[category] || category : category;
const pageDescriptions: Record<string, string> = {
  dashboard: "订单、交付、回款与待办，掌握当前业务进展。",
  customers: "一客一档，把每次沟通、历史订单和维护计划沉淀在一起。",
  products: "共享产品资料、销售价与交期；成本仅对管理角色开放。",
  inquiries:
    "产品页发起的询价统一汇总于此。客户自行提交，内部人员可代客户登记，受理后创建报价。",
  quotes: "草稿 → 提交审批 → 版本冻结 → 对客发布。正式报价始终有据可查。",
  orders: "从预付款到生产、分批发货与签收，履约和资金状态独立记录。",
  receipts: "到账线索、管理核实与订单核销分开记录，按原币追踪每一笔收款。",
  inventory:
    "库存 = 期初 + 入库 − 出库；经理登记生产、出库与调整申请，管理审批调整。",
  contracts: "以订单归档合同与版本，授权查看和下载。",
  notifications: "客户维护、报价审批、订单交付与尾款提醒；已读不等于完成跟进。",
  rates: "每日参考汇率自动查询，保留来源、数据日期和版本；历史单据保持锁定。",
  mails: "查看提醒、账号邮件、投递结果与重试状态。",
  audits: "追溯每次业务操作的时间、操作者和关联对象。",
  settings: "管理、经理、销售、客户四类角色，各司其职，独立审批。",
};
const roles: Record<string, string> = {
  owner: "管理",
  manager: "经理",
  sales: "销售人员",
  customer: "客户门户",
};
const portalTitles: Record<string, [string, string]> = {
  dashboard: ["客户中心", "Customer centre"],
  products: ["产品目录", "Products"],
  inquiries: ["我的询价", "My requests"],
  quotes: ["我的报价", "My quotations"],
  orders: ["我的订单", "My orders"],
  contracts: ["我的合同", "My contracts"],
  notifications: ["消息中心", "Notifications"],
  profile: ["公司资料", "Company profile"],
};
import { TradeLanguage, errorText, type TradeError } from "./trade-language";
import { Pricing, Identifiers } from "./trade-forms";
import { Finance } from "./trade-finance";
import { Grants } from "./member-access";
import { NewTask, QuickEntry, TaskPanel } from "./tasks";
import { Commissions } from "./commissions";
const navigation = [
  ["dashboard", "经营总览", "Overview", LayoutDashboard],
  ["customers", "客户与跟进", "Customers", Users],
  ["products", "产品与价格", "Products", Package],
  ["inquiries", "询价申请", "Requests", Mail],
  ["quotes", "报价与审批", "Quotations", FileText],
  ["orders", "订单履约", "Orders", Truck],
  ["receipts", "回款管理", "Payments", Wallet],
  ["commissions", "销售提成", "Sales commissions", Percent],
  ["finance", "供应商应付", "Supplier payables", ReceiptText],
  ["freight", "海运费", "Ocean freight", Ship],
  ["inventory", "库存台账", "Inventory", Layers],
  ["contracts", "合同档案", "Contracts", FileText],
  ["notifications", "待办与提醒", "Notifications", Bell],
  ["rates", "参考汇率", "Exchange rates", Globe],
  ["mails", "邮件记录", "Mail delivery", Mail],
  ["audits", "操作审计", "Audit trail", Activity],
  ["data", "数据中心", "Data centre", Search],
  ["profile", "公司资料", "Company profile", Users],
  ["settings", "权限与设置", "Settings", Settings],
] as const;
function productImage(p: Row) {
  return p.photo
    ? "/api/v1/products/" +
        encodeURIComponent(p.id) +
        "/photo?v=" +
        encodeURIComponent(p.photo)
    : p.kind || productKinds[p.sku]
      ? "/products/" + (p.kind || productKinds[p.sku]) + ".svg"
      : undefined;
}
function App() {
  const [generation, renew] = useState(0);
  return <Session key={generation} end={() => renew((x) => x + 1)} />;
}
function Session({ end }: { end: () => void }) {
  const [user, setUser] = useState<User | null>(null),
    [ready, setReady] = useState(false),
    [page, setPage] = useState("dashboard"),
    [lang, setLang] = useState(localStorage.getItem("vesta-language") || "zh"),
    [data, setData] = useState<Record<string, Row[]>>({}),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [query, setQuery] = useState(""),
    [financeTarget, setFinanceTarget] = useState<{
      kind: string;
      id: string;
    } | null>(null),
    [statusFilter, setStatusFilter] = useState("all"),
    [form, setForm] = useState<Form | null>(null),
    [importKind, setImportKind] = useState<string | null>(null),
    [detail, setDetail] = useState<Row | null>(null),
    [detailIds, setDetailIds] = useState<string[]>([]),
    [mobile, setMobile] = useState(false),
    [requestOpen, setRequestOpen] = useState(false),
    [requestDraft, setRequestDraft] = useState<RequestDraft | null>(null),
    [basket, setBasket] = useState<any[]>([]),
    [basketUndo, setBasketUndo] = useState<any[] | null>(null),
    [aux, setAux] = useState<{ kind: string; row: Row } | null>(null),
    [printQuote, setPrintQuote] = useState<Row | null>(null),
    [paymentTab, setPaymentTab] = useState("receivables"),
    [paymentCurrency, setPaymentCurrency] = useState("CNY"),
    [taskTab, setTaskTab] = useState("assigned"),
    [entry, setEntry] = useState<{
      mode: "task" | "quick";
      customer?: string;
      order?: Row;
    } | null>(null),
    [settingsTab, setSettingsTab] = useState("permissions"),
    [reference, setReference] = useState<string | null>(null);
  const activeSession = useRef(user?.csrf);
  const loadVersion = useRef(0);
  const [refreshing, setRefreshing] = useState(false);
  activeSession.current = user?.csrf;
  const en = lang === "en",
    T = (zh: string, english: string) => (en ? english : zh);
  const portal = user?.role === "customer",
    sales = ["owner", "manager", "sales"].includes(user?.role || ""),
    canEditProducts = ["owner", "manager"].includes(user?.role || ""),
    finance = user?.role === "owner",
    warehouse = user?.role === "manager";
  const { navigationRef, triggerRef } = useMobileNavigation(
    mobile,
    setMobile,
    Boolean(user && !portal),
  );
  useEffect(() => {
    document.documentElement.lang = user && en ? "en" : "zh-CN";
  }, [user, en]);
  useEffect(() => {
    setRequestOpen(false);
    setEntry(null);
    setRequestDraft(null);
    setBasket([]);
    setBasketUndo(null);
  }, [user?.id]);
  async function api(path: string, body?: any) {
    const r = await fetch("/api/v1/" + path, {
      method: body === undefined ? "GET" : "POST",
      headers:
        body === undefined
          ? {}
          : {
              "Content-Type": "application/json",
              "X-CSRF-Token": user?.csrf || "",
            },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const payload = await r.json();
    if (!r.ok) {
      if (
        r.status === 401 &&
        path !== "login" &&
        user?.csrf === activeSession.current
      )
        end();
      throw Object.assign(new Error(payload.message || "Request failed"), {
        code: payload.code,
        field: payload.field,
        english: payload.english,
        status: r.status,
      });
    }
    return payload;
  }
  const [connected, setConnected] = useState(false);
  const [operating, setOperating] = useState(false);
  const [lastSync, setLastSync] = useState("");
  const healthRequest = useRef(0);
  async function checkHealth() {
    const request = ++healthRequest.current;
    try {
      const status = await api("health");
      if (request === healthRequest.current) setConnected(true);
      return status;
    } catch (error) {
      if (request === healthRequest.current) setConnected(false);
      throw error;
    }
  }
  async function load() {
    if (!user) return;
    const version = ++loadVersion.current;
    setRefreshing(true);
    const current = () =>
      version === loadVersion.current && user.csrf === activeSession.current;
    try {
      const health = await checkHealth();
      if (!current()) return;
      const kinds = portal
        ? [
            "customers",
            "products",
            "inquiries",
            "quotes",
            "orders",
            "shipments",
            "contracts",
            "notifications",
          ]
        : [
            "customers",
            "products",
            "inquiries",
            "quotes",
            "orders",
            "receipts",
            "paymentEntries",
            "cashEntries",
            "shipments",
            "contracts",
            "follows",
            "rates",
            "ledger",
            "adjustments",
            "notifications",
            ...(["owner", "manager"].includes(user.role)
              ? ["settings", "mails"]
              : ["settings"]),
            ...(user.role === "owner" ? ["audits"] : []),
          ];
      const requests = kinds.map(async (k) => [k, await api("data/" + k)]);
      if (!portal) {
        requests.push(
          api("data/tradeAccess").then((v) => ["tradeAccess", v]),
          api("sales-directory").then((v) => ["salesDirectory", v]),
        );
        if (user.role === "owner")
          requests.push(
            api("users").then((v) => ["users", v]),
            api("customer-directory").then((v) => ["customerDirectory", v]),
          );
      }
      const next = Object.fromEntries(await Promise.all(requests));

      if (current()) {
        setOperating(health.mode === "operations");
        setReferenceDate(health.referenceDate);
        setReference(health.referenceDate);
        setData(next);
        setDetail((previous) => {
          if (!previous?.id) return previous;
          const kind =
            previous.detailKind ||
            (String(previous.id).startsWith("QT-") ? "quotes" : "");
          if (kind !== "quotes" && kind !== "orders") return previous;
          const updated = next[kind]?.find((r: Row) => r.id === previous.id);
          return updated ? { ...updated, detailKind: kind } : null;
        });
        setLastSync(new Date().toLocaleString());
      }
    } catch (error) {
      if (current()) throw error;
    } finally {
      if (current()) setRefreshing(false);
    }
  }
  useEffect(() => {
    fetch("/api/v1/me")
      .then(async (r) => {
        if (
          r.ok &&
          !["reset", "verify", "invite"].some((k) =>
            new URLSearchParams(location.search).has(k),
          )
        )
          setUser(await r.json());
      })
      .catch(() =>
        setError(
          "无法连接本机服务，请检查服务后重新登录。 / Unable to reach the server. Please try again.",
        ),
      )
      .finally(() => setReady(true));
  }, []);
  useEffect(() => {
    if (user) {
      load().catch((e) => setError(e.message));
      if (user.role === "customer") setPage("products");
    }
  }, [user]);
  useEffect(() => {
    if (!user) return;
    let active = true;
    const refreshProducts = async () => {
      try {
        await checkHealth();
        if (!active) return;
        const products = await api("data/products");
        if (active) {
          setData((previous) =>
            previous.products ? { ...previous, products } : previous,
          );
        }
      } catch {
        /* Existing values remain visible; explicit refresh reports network failures. */
      }
    };
    void refreshProducts();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refreshProducts();
    }, 60000);
    window.addEventListener("focus", refreshProducts);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("focus", refreshProducts);
    };
  }, [user, lang]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(timer);
  }, [notice]);
  const section =
    ["settings", "notifications", "finance", "freight", "commissions"].includes(
      page,
    ) && !portal
      ? page === "freight"
        ? "finance"
        : page === "notifications"
          ? "tasks"
          : page
      : "";
  const [trade, setTrade] = useState<{
    section: string;
    rows?: Record<string, Row[]>;
    session?: string;
    error?: TradeError;
  }>({ section: "" });
  const [retryTrade, setRetryTrade] = useState(0);
  useEffect(() => {
    let active = true;
    if (!section || !user || !data.tradeAccess) {
      setTrade({ section: "" });
      return;
    }
    api("trade/workspace?section=" + section)
      .then((rows) => {
        if (active) setTrade({ section, session: user.csrf, rows });
      })
      .catch((err) => {
        if (active) setTrade({ section, session: user.csrf, error: err });
      });
    return () => {
      active = false;
    };
  }, [section, user, data.tradeAccess, retryTrade]);
  const currentTrade =
    trade.section === section && trade.session === user?.csrf;
  const pageData =
    currentTrade && trade.rows ? { ...data, ...trade.rows } : null;
  const tradeFeedback =
    currentTrade && trade.error ? (
      <p role="alert">
        {errorText(trade.error, T)}{" "}
        <button className="btn" onClick={() => setRetryTrade((v) => v + 1)}>
          {T("重试", "Retry")}
        </button>
      </p>
    ) : (
      <p role="status">{T("正在加载业务记录…", "Loading records…")}</p>
    );
  const [pricingDirty, setPricingDirty] = useState(false);
  const [pricingReset, setPricingReset] = useState(0);
  function closeDetail() {
    if (pricingDirty && busy) return;
    if (
      !pricingDirty ||
      window.confirm(
        T(
          "放弃本次尚未采用的核价修改并关闭？",
          "Discard unapplied pricing changes and close?",
        ),
      )
    )
      setDetail(null);
  }
  const runInline = (name: string, payload: any) => run(name, payload, true);
  const [entryStaff, setEntryStaff] = useState<Row[] | null>(null);
  const [entryLoadError, setEntryLoadError] = useState(false);
  const [entryRetry, setEntryRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setEntryStaff(null);
    setEntryLoadError(false);
    if (entry && user && !portal)
      api("trade/workspace?section=task-entry")
        .then((rows) => {
          if (active) setEntryStaff(rows.tradeStaff);
        })
        .catch(() => {
          if (active) setEntryLoadError(true);
        });
    return () => {
      active = false;
    };
  }, [entry, user, entryRetry]);
  async function run(name: string, payload: any, inline = false) {
    setBusy(true);
    setError("");
    try {
      const r = await api("actions/" + name, payload);
      await load();
      setNotice(T("已保存，业务记录已更新。", "Saved successfully."));
      return r;
    } catch (e) {
      if (!inline) setError((e as Error).message);
      throw e;
    } finally {
      setBusy(false);
    }
  }
  const perform = (name: string, payload: any) => {
    void run(name, payload)
      .then(() => setDetail(null))
      .catch(() => {});
  };
  const rows = (kind: string) => data[kind] || [];
  const customer = (id: string) => {
    const c = rows("customers").find((c) => c.id === id);
    return c ? (en ? c.en : c.name) : id;
  };
  const productOptions = rows("products").map((p) => ({
    value: p.id,
    label: `${p.sku} · ${en ? p.en : p.name}`,
  }));
  const customerOptions = rows("customers").map((c) => ({
    value: c.id,
    label: en ? c.en : c.name,
  }));
  const orderOptions = rows("orders").map((o) => ({
    value: o.id,
    label: `${o.id} · ${customer(o.customer)}`,
  }));
  function openForm(
    title: string,
    fields: Field[],
    name: string,
    extra: any = {},
  ) {
    setDetail(null);
    setForm({
      title,
      fields,
      submit: (v) =>
        run(name, {
          ...extra,
          ...v,
          ...(name === "customer-save"
            ? {
                tags: String(v.tags || "")
                  .split(/[,，]/)
                  .map((x) => x.trim())
                  .filter(Boolean),
              }
            : {}),
        }),
    });
  }
  function createCustomer(c?: Row) {
    openForm(
      T("客户档案", "Customer profile"),
      [
        {
          key: "name",
          label: T("公司名称", "Company name"),
          section: T("公司资料", "Company details"),
          value: c?.name,
        },
        {
          key: "en",
          label: T("公司英文名", "Company name (English)"),
          value: c?.en,
        },
        {
          key: "country",
          label: T("国家 / 地区", "Country / Region"),
          value: c?.country,
        },
        {
          key: "industry",
          label: T("行业", "Industry"),
          value: c?.industry || "",
          required: false,
        },
        {
          key: "tier",
          label: T("客户分级", "Customer tier"),
          value: c?.tier || "B",
          options: [
            { value: "A", label: T("A · 重点客户", "A · Key account") },
            { value: "B", label: T("B · 成长客户", "B · Growth account") },
            { value: "C", label: T("C · 普通客户", "C · Standard account") },
          ],
        },
        {
          key: "tags",
          label: T("客户标签（逗号分隔）", "Tags (comma separated)"),
          value: (c?.tags || []).join("，"),
          required: false,
        },
        {
          key: "since",
          label: T("建档日期", "Account since"),
          type: "date",
          value: c?.since || c?.createdAt?.slice(0, 10) || today(),
        },
        {
          key: "contact",
          label: T("联系人", "Contact"),
          section: T("联系信息", "Contact details"),
          value: c?.contact,
        },
        {
          key: "email",
          label: T("电子邮箱", "Email"),
          type: "email",
          value: c?.email,
        },
        {
          key: "phone",
          label: T("电话", "Phone"),
          value: c?.phone || "",
          required: false,
        },
        {
          key: "address",
          label: T("收货地址", "Delivery address"),
          value: c?.address,
        },
        {
          key: "currency",
          section: T("交易与负责人员", "Trade & account ownership"),
          label: T("约定币种", "Agreed currency"),
          options: ["USD", "CNY"].map((v) => ({ value: v, label: v })),
          value: c?.currency,
        },
        ...(["owner", "manager"].includes(user?.role || "")
          ? [
              {
                key: "owner",
                label: T("业务负责人", "Account owner"),
                options: rows("salesDirectory").map((s) => ({
                  value: s.id,
                  label: s.name,
                })),
                value: c?.owner || rows("salesDirectory")[0]?.id,
              },
            ]
          : []),
      ],
      "customer-save",
      c ? { id: c.id } : {},
    );
  }
  function createProduct(p?: Row) {
    setForm({
      title: p ? T("编辑商品", "Edit product") : T("新增商品", "New product"),
      productPhoto: { src: p && productImage(p) },
      fields: [
        {
          key: "sku",
          label: "SKU",
          value: p?.sku,
          section: T("商品资料", "Product details"),
        },
        { key: "name", label: T("中文名称", "Chinese name"), value: p?.name },
        { key: "en", label: "English name", value: p?.en },
        { key: "spec", label: "规格", value: p?.spec || "", required: false },
        {
          key: "specEn",
          label: "English specifications",
          value: p?.specEn || "",
          required: false,
        },
        {
          key: "safe",
          label: T("安全库存", "Safety stock"),
          type: "number",
          value: p?.safe || 0,
        },
        {
          key: "warehouse",
          label: T("仓位", "Warehouse"),
          value: p?.warehouse || "",
          required: false,
        },
        ...(user?.role === "owner"
          ? [
              {
                key: "costReason",
                label: "成本维护原因（修改成本必填）",
                required: false,
              },
            ]
          : []),
        { key: "category", label: "分类 / Category", value: p?.category },
        {
          key: "listed",
          label: T("上架状态", "Catalogue visibility"),
          value: p?.listed === false ? "no" : "yes",
          options: [
            { value: "yes", label: T("已上架", "Listed") },
            { value: "no", label: T("已下架", "Unlisted") },
          ],
        },
        {
          key: "unit",
          label: "计价单位 / Pricing unit",
          value: p?.unit || "件",
        },
        { key: "moq", label: "MOQ", type: "number", value: p?.moq || 100 },
        {
          key: "price",
          label: "人民币标准价 CNY（美元按汇率换算）",
          type: "number",
          value: p?.price || 0,
        },

        ...(user?.role === "owner"
          ? [
              {
                key: "cost",
                label: "成本 CNY（受限）",
                type: "number",
                value: p?.cost ?? "",
                required: false,
              },
            ]
          : []),
        {
          key: "lead",
          label: "交期（天）",
          type: "number",
          value: p?.lead || 15,
        },
      ],
      submit: (values) =>
        run("product-save", {
          ...values,
          id: p?.id,
          listed: values.listed === "yes",
          cost: values.cost === "" ? undefined : values.cost,
        }),
    });
  }
  function inquiry(p?: Row) {
    if (p && !basket.some((i) => i.product === p.id))
      setBasket([...basket, { product: p.id, qty: p.moq }]);
    else if (!basket.length && !requestDraft && rows("products")[0]) {
      const first = rows("products")[0];
      setBasket([{ product: first.id, qty: first.moq }]);
    }
    if (!requestDraft)
      setRequestDraft({
        customer: rows("customers")[0]?.id || "",
        currency: displayCurrency(en),
        type: "inquiry",
        eta: future(),
        address: rows("customers")[0]?.address || "",
        note: "",
      });
    setRequestOpen(true);
  }
  function openOrder(order: Row, scope: Row[] = [order]) {
    setDetailIds(scope.map((row) => row.id));
    setDetail({ ...order, detailKind: "orders" });
  }
  function openTask(n: Row) {
    if (n.kind === "contracts") {
      const c = rows("contracts").find((c) => c.id === n.entity);
      if (c) {
        setAux({ kind: "contracts", row: c });
        return;
      }
    }
    for (const kind of ["customers", "orders", "quotes"]) {
      const row = rows(kind).find((r) => r.id === n.entity);
      if (!row) continue;
      if (kind === "customers") {
        go(kind);
        setQuery(row.id);
      } else if (kind === "orders") openOrder(row);
      else setDetail({ ...row, detailKind: kind });
      return;
    }
    setTaskTab("todo");
    go("notifications");
    setQuery(n.entity || "");
  }
  function quote(q?: Row, source?: Row) {
    setDetail(null);
    setForm({
      title: T(
        q ? "编辑 / 修订报价" : "新建报价",
        q ? "Edit / revise quotation" : "New quotation",
      ),
      quote: true,
      items: q?.items ||
        source?.items?.map((i: any) => ({
          ...i,
          price:
            (source.currency === "CNY"
              ? rows("products").find((p) => p.id === i.product)?.price
              : rows("products").find((p) => p.id === i.product)?.usd) || 0,
        })) || [
          {
            product: source?.product || rows("products")[0]?.id,
            qty: source?.qty || 100,
            price:
              productPrice(
                rows("products").find(
                  (p) => p.id === (source?.product || rows("products")[0]?.id),
                ),
                source?.currency || displayCurrency(en),
              ) ?? 0,
          },
        ],
      fields: [
        {
          key: "customer",
          label: "客户 / Customer",
          options: customerOptions,
          value: q?.customer || source?.customer,
        },
        {
          key: "currency",
          label: "币种 / Currency",
          options: ["USD", "CNY"].map((v) => ({ value: v, label: v })),
          value: q?.currency || source?.currency || displayCurrency(en),
        },
        {
          key: "depositPct",
          label: "预付款 %",
          type: "number",
          value: q?.depositPct ?? 30,
        },
        {
          key: "valid",
          label: "有效期至 / Valid until",
          type: "date",
          value: q?.valid || future(14),
        },
        {
          key: "eta",
          label: "交期 / Delivery",
          type: "date",
          value: q?.eta || source?.eta || future(),
        },
        {
          key: "balanceDue",
          label: "尾款到期 / Balance due",
          type: "date",
          value:
            q?.balanceDue ||
            new Date(
              Date.parse(q?.eta || source?.eta || future()) + 7 * 86400000,
            )
              .toISOString()
              .slice(0, 10),
        },
        {
          key: "paymentTerms",
          label: "付款条款 / Payment terms",
          value: q?.paymentTerms || "预付款到账安排生产，余款于约定日期结清",
          required: false,
        },
        {
          key: "freight",
          label: "运费 / Freight",
          type: "number",
          value: q?.freight || 0,
        },
        {
          key: "fees",
          label: "其他费用 / Other fees",
          type: "number",
          value: q?.fees || 0,
        },
        {
          key: "discount",
          label: "优惠金额 / Discount",
          type: "number",
          value: q?.discount || 0,
        },
        {
          key: "fxId",
          label: "汇率版本 / FX version",
          required: false,
          options: [
            { value: "", label: "最新参考值 / Latest reference" },
            ...rows("rates")
              .filter((r) => !r.invalid || r.id === q?.fx?.id)
              .map((r) => ({
                value: r.id,
                label: `${r.date} · ${r.rate} · ${r.source}`,
              })),
          ],
          value: q?.fx?.id || rows("products")[0]?.pricingFx?.id || "",
        },
        {
          key: "taxNotes",
          label: "税费说明 / Taxes",
          value: q?.taxNotes || "",
          required: false,
        },
        { key: "terms", label: "贸易条款 / Terms", value: q?.terms || "FOB" },
        { key: "port", label: "装运港 / Port", value: q?.port || "Shanghai" },
        {
          key: "destination",
          label: "目的地 / Destination",
          value: q?.destination || source?.address || "",
        },
        {
          key: "note",
          label: "对客说明 / Notes",
          type: "textarea",
          required: false,
          value: q?.note || "",
        },
      ],
      submit: (v) =>
        run("quote-save", {
          ...v,
          inquiry: source?.id || q?.inquiry,
          fxId: v.fxId || undefined,
          ...(q
            ? q.status === "draft"
              ? { id: q.id }
              : { revisionOf: q.id }
            : {}),
        }),
    });
  }
  function receipt(o?: Row) {
    const key = crypto.randomUUID();
    setDetail(null);
    setForm({
      title: T("提交回款线索", "Record receipt"),
      allocations: o
        ? [
            {
              order: o?.id || orderOptions[0]?.value || "",
              amount: o ? Math.max(0, o.total - o.paid) : 0,
            },
          ]
        : [],
      fields: [
        {
          key: "customer",
          label: "付款客户",
          options: customerOptions,
          value: o?.customer,
        },
        {
          key: "currency",
          label: "币种",
          options: ["USD", "CNY"].map((v) => ({ value: v, label: v })),
          value: o?.currency,
        },
        {
          key: "amount",
          label: "金额 / Amount",
          type: "number",
          value: o ? Math.max(0, o.total - o.paid) : 0,
        },
        {
          key: "receivedAt",
          label: "实际收款日期 / Received date",
          type: "date",
          value: today(),
        },
        {
          key: "settlementRate",
          label: "实际结算汇率（如有）",
          required: false,
          type: "number",
        },
        {
          key: "collectionKind",
          label: "回款性质",
          options: [
            { value: "deposit", label: "定金" },
            { value: "balance", label: "尾款" },
          ],
          value: o?.paid ? "balance" : "deposit",
        },
        { key: "transaction", label: "银行交易号 / Transaction ID" },
        { key: "note", label: "说明 / Note", type: "textarea" },
      ],
      submit: (v) =>
        run("receipt-create", {
          key,
          customer: v.customer,
          receivedAt: v.receivedAt,
          collectionKind: v.collectionKind,
          transaction: v.transaction,
          settlementRate: v.settlementRate || undefined,
          currency: v.currency,
          amount: v.amount,
          note: v.note,
          allocations: v.allocations,
        }),
    });
  }
  function contract(c?: Row) {
    openForm(
      c ? "创建合同新版本" : "创建合同档案",
      [
        {
          key: "order",
          label: "关联订单",
          options: c ? [{ value: c.order, label: c.order }] : orderOptions,
          value: c?.order,
        },
        { key: "name", label: "合同标题", value: c?.name || "采购合同" },
        {
          key: "valid",
          label: "有效期",
          type: "date",
          value: c?.valid || future(90),
        },
        {
          key: "terms",
          label: "合同条款 / 说明",
          type: "textarea",
          value: c?.terms || "",
          required: false,
        },
      ],
      "contract-save",
      c ? { revisionOf: c.id } : {},
    );
  }
  function batch(o: Row, ship: boolean) {
    openForm(
      ship ? "登记分批发运 / Ship batch" : "登记分批生产入库 / Produce batch",
      [
        {
          key: "product",
          label: "商品 / Product",
          options: o.items.map((i: any) => ({
            value: i.product,
            label: `${i.sku} · ${i.produced}/${i.qty} produced, ${i.shipped} shipped`,
          })),
        },
        {
          key: "qty",
          label: "本批数量 / Batch quantity",
          type: "number",
          value: 1,
        },
        ...(ship
          ? [
              {
                key: "mode",
                label: "运输方式 / Mode",
                options: [
                  { value: "express", label: "快递 / Express" },
                  { value: "sea", label: "海运 / Sea" },
                  { value: "pickup", label: "自提 / Pickup" },
                ],
              },
              {
                key: "container",
                label: "柜号（海运必填） / Container",
                required: false,
              },
              {
                key: "eta",
                label: "预计到达 / Arrival",
                type: "date",
                value: o.eta,
              },
              { key: "carrier", label: "承运商 / Carrier" },
              { key: "tracking", label: "运单 / Tracking" },
            ]
          : []),
      ],
      ship ? "order-ship" : "order-produce",
      { id: o.id, key: crypto.randomUUID() },
    );
  }
  function follow(c: Row, kind = "customers") {
    const isCustomer = kind === "customers";
    const customerId = isCustomer ? c.id : c.customer;
    const hasOrder = rows("orders").some(
      (o) => o.customer === customerId && o.status !== "cancelled",
    );
    const rules = rows("settings").find((r) => r.id === "rules");
    const now = businessNow();
    const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    setDetail(null);
    setForm({
      title: isCustomer ? "记录客户维护" : "记录单据跟进",
      fields: [
        {
          key: "channel",
          label: "沟通方式",
          options: [
            "电话",
            "邮件",
            "即时消息",
            "拜访",
            "视频会议",
            ...(!isCustomer ? ["内部进度"] : []),
          ].map((v) => ({ value: v, label: v })),
        },
        {
          key: "occurred",
          label: "实际发生时间",
          type: "datetime-local",
          value: local,
        },
        {
          key: "note",
          label: "沟通摘要与下一步动作（至少5字）",
          type: "textarea",
        },
        {
          key: "next",
          label: "下次计划跟进",
          type: "date",
          value: future(
            isCustomer
              ? hasOrder
                ? rules?.customerActive || 30
                : rules?.customerProspect || 7
              : 3,
          ),
        },
        ...(!isCustomer
          ? [
              {
                key: "syncCustomer",
                label: "同步为客户维护（确实与客户沟通时选择）",
                options: [
                  { value: "no", label: "不同步，独立记录单据进度" },
                  { value: "yes", label: "同步，确实与客户进行了沟通" },
                ],
              },
            ]
          : []),
      ],
      submit: (v) =>
        run("follow-create", {
          ...v,
          customer: customerId,
          kind,
          entity: c.id,
          occurred: new Date(v.occurred).toISOString(),
          syncCustomer: v.syncCustomer === "yes",
        }),
    });
  }
  const allowed = (id: string) =>
    portal
      ? ["products", "quotes", "orders", "profile"].includes(id)
      : id === "finance"
        ? !!data.tradeAccess?.[0]?.finance
        : id === "freight"
          ? !!(data.tradeAccess?.[0]?.finance || data.tradeAccess?.[0]?.freight)
          : id === "audits"
            ? user?.role === "owner"
            : id === "mails"
              ? ["owner", "manager"].includes(user?.role || "")
              : id === "settings"
                ? ["owner", "manager"].includes(user?.role || "")
                : id !== "profile";
  const go = (id: string, filter = "all") => {
    setFinanceTarget(null);
    window.scrollTo({ top: 0 });
    setSummaryDetail(null);
    setPage(id);
    setQuery("");
    setStatusFilter(filter);
    setDetail(null);
    setMobile(false);
  };
  const filtered = (kind: string) =>
    rows(kind).filter(
      (r) =>
        (
          JSON.stringify(r) +
          " " +
          customer(r.customer) +
          " " +
          (kind === "orders"
            ? rows("shipments")
                .filter((s) => s.order === r.id)
                .map((s) => [s.tracking, s.container].join(" "))
                .join(" ")
            : "")
        )
          .toLowerCase()
          .includes(query.toLowerCase()) &&
        (statusFilter === "all" ||
          (statusFilter === "可确认" &&
            r.status === "approved" &&
            r.published &&
            r.valid >= today()) ||
          (kind === "orders" &&
            (statusFilter === r.status ||
              (r.status === "confirmed" &&
                ((statusFilter === "待释放" && !r.released) ||
                  (statusFilter === "待生产" &&
                    r.released &&
                    r.items.some(
                      (i: any) => i.produced + (i.reservedStock || 0) < i.qty,
                    )) ||
                  (statusFilter === "待签收" &&
                    r.items.some((i: any) => i.shipped > i.delivered)))))) ||
          (kind === "products"
            ? page === "inventory"
              ? (r.stock - r.reserved < (r.safe || 0) ? "低库存" : "正常") ===
                statusFilter
              : r.category === statusFilter
            : kind === "orders"
              ? orderStage(r) === statusFilter
              : r.status === statusFilter)),
    );
  const [summaryDetail, setSummaryDetail] = useState<{
    page: string;
    label: string;
    heads: string[];
    cells: any[][];
  } | null>(null);
  const sum = (kind: string, key: string) =>
    rows(kind).reduce((n, r) => n + Number(r[key] || 0), 0);
  const numberCard = (
    label: string,
    records: Row[],
    hint: string,
    field?: string,
  ) => ({
    label,
    value: records.length,
    hint,
    onClick: () =>
      setSummaryDetail({
        page,
        label,
        heads: ["记录", "状态 / 资料"],
        cells: records.map((r) => [
          r.id,
          field ? r[field] : r.name || r.status || r.title || "—",
        ]),
      }),
  });
  const stock = rows("products"),
    contracts = rows("contracts"),
    orders = rows("orders"),
    notifications = rows("notifications");
  const ar = orders.filter(
    (o) =>
      o.currency === paymentCurrency &&
      o.status !== "cancelled" &&
      o.total > o.paid,
  );
  const balanceCard = (label: string, records: Row[]) => ({
    label,
    hint: "按订单原币统计",
    value: money(
      records.reduce((sum, r) => sum + r.total - r.paid, 0),
      paymentCurrency,
    ),
    onClick: () =>
      setSummaryDetail({
        page,
        label,
        heads: ["订单", "未结余额"],
        cells: records.map((r) => [r.id, money(r.total - r.paid, r.currency)]),
      }),
  });
  const summaries: Record<string, any[]> = {
    inquiries: [
      numberCard("全部询价", rows("inquiries"), "当前授权范围"),
      numberCard(
        "待受理",
        rows("inquiries").filter((r) => r.status === "new"),
        "等待创建报价",
      ),
      numberCard(
        "已报价 / 转订单",
        rows("inquiries").filter((r) =>
          ["quoted", "ordered"].includes(r.status),
        ),
        "已有后续业务",
      ),
    ],
    quotes: [
      numberCard(
        "待发布",
        rows("quotes").filter((r) => r.status === "approved" && !r.published),
        "已批准，等待对客发布",
      ),
      numberCard(
        "待审批",
        rows("quotes").filter((r) => r.status === "pending"),
        "独立审批",
      ),
      numberCard(
        "客户已接受",
        rows("quotes").filter((r) => r.status === "accepted"),
        "已确认转单",
      ),
    ],
    orders: [
      numberCard(
        "履约中",
        orders.filter((r) => r.status === "confirmed"),
        "有效订单",
      ),
      numberCard(
        "待生产释放",
        orders.filter((r) => r.status === "confirmed" && !r.released),
        "先核实预付款",
      ),
      numberCard(
        "已完成",
        orders.filter((r) => r.status === "completed"),
        "全部签收且应收结清",
      ),
    ],
    inventory: [
      numberCard("库存商品", stock, "单仓成品库存 SKU", "sku"),
      {
        label: "实物 / 预留",
        hint: "按商品计价单位分别统计",
        value:
          quantitySummary(stock.map((p) => ({ ...p, qty: p.stock }))) +
          " / " +
          quantitySummary(stock.map((p) => ({ ...p, qty: p.reserved }))),
        onClick: () =>
          setSummaryDetail({
            page,
            label: "库存数量",
            heads: ["SKU", "实物", "预留", "可用"],
            cells: stock.map((r) => [
              r.sku,
              `${r.stock} ${productUnit(r)}`,
              `${r.reserved} ${productUnit(r)}`,
              `${r.stock - r.reserved} ${productUnit(r)}`,
            ]),
          }),
      },
      numberCard(
        "低库存商品",
        stock.filter((p) => p.stock - p.reserved < (p.safe || 0)),
        "可用库存低于安全库存",
        "sku",
      ),
    ],
    contracts: [
      numberCard("合同版本", contracts, "按版本统计"),
      numberCard(
        "已签署",
        contracts.filter((r) => r.status === "signed"),
        "人工登记",
      ),
      numberCard(
        "关联订单",
        orders.filter((o) => contracts.some((c) => c.order === o.id)),
        "按订单去重",
      ),
    ],
    receipts: [
      balanceCard(paymentCurrency + " · 待收余额", ar),
      balanceCard(
        "逾期未结金额",
        ar.filter((o) => duePayment(o)),
      ),
      numberCard(
        "待核实线索",
        rows("receipts").filter(
          (r) => r.currency === paymentCurrency && r.status === "pending",
        ),
        "按原币统计",
      ),
    ],
    notifications: [
      numberCard(
        "待处理",
        notifications.filter((n) => !n.resolved),
        "业务处理后解除",
        "title",
      ),
      numberCard(
        "未读",
        notifications.filter((n) => !n.read && !n.resolved),
        "当前未读提醒",
        "title",
      ),
      numberCard(
        "已升级",
        notifications.filter((n) => n.level === "escalation" && !n.resolved),
        "逾期升级提醒",
        "title",
      ),
    ],
  };
  const title = navigation.find((n) => n[0] === page);
  if (!ready) return <div className="loading">VESTA · Loading workspace…</div>;
  if (user && !data.products && !error)
    return (
      <div className="loading">
        {T("正在加载授权业务数据…", "Loading your workspace…")}
      </div>
    );
  if (!user)
    return (
      <Login
        onLogin={async (v) => {
          setError("");
          try {
            const logged = await api("login", v);
            setLang(localStorage.getItem("vesta-language") || "zh");
            setUser(logged);
            setPage(logged.role === "customer" ? "products" : "dashboard");
          } catch (e) {
            setError((e as Error).message);
          }
        }}
        error={error}
      />
    );
  const btn = (label: string, onClick: () => void, primary = false) => (
    <button
      disabled={busy}
      className={primary ? "btn primary" : "btn"}
      onClick={onClick}
    >
      {label}
    </button>
  );
  const badge = (status: string) => (
    <span className={"badge " + status}>
      {en
        ? {
            draft: "Draft",
            pending: "Pending",
            approved: "Approved",
            accepted: "Accepted",
            confirmed: "Active",
            completed: "Completed",
            new: "Under review",
            quoted: "Quoted",
            ordered: "Ordered",
            closed: "Closed",
            signed: "Signed",
            verified: "Verified",
            reversed: "Reversed",
            rejected: "Rejected",
            cancelled: "Cancelled",
            void: "Voided",
          }[status as string] || status
        : statuses[status] || status}
    </span>
  );
  const table = (heads: string[], body: React.ReactNode[][]) => (
    <RecordsTable
      heads={heads}
      rows={body}
      empty={
        <EmptyState
          filtered={Boolean(query.trim() || statusFilter !== "all")}
          title={
            query.trim() || statusFilter !== "all"
              ? T("没有符合条件的记录", "No matching records")
              : T("这里还没有业务记录", "No records yet")
          }
          description={
            query.trim() || statusFilter !== "all"
              ? T(
                  "清除搜索和筛选后，可重新查看当前授权范围的记录。",
                  "Clear your search and filters to see records available to your account.",
                )
              : portal && page === "orders"
                ? T(
                    "接受已发布报价后生成正式订单；已提交的采购需求显示在申请区。",
                    "Accept a published quotation to create an order. Purchase requests appear in Submitted requests.",
                  )
                : portal && page === "quotes"
                  ? T(
                      "提交采购需求后，销售会准备报价；已发布的报价会显示在这里。",
                      "Send a purchase request so sales can prepare a quotation. Published quotations will appear here.",
                    )
                  : T(
                      "此处显示当前账号可查看的业务记录，可从使用指引查看下一步。",
                      "This area shows records available to your account. Open Guide to find your next step.",
                    )
          }
          action={
            query.trim() || statusFilter !== "all"
              ? {
                  label: T("清除筛选", "Clear filters"),
                  onClick: () => {
                    setQuery("");
                    setStatusFilter("all");
                  },
                }
              : portal && ["orders", "quotes"].includes(page)
                ? {
                    label:
                      page === "orders"
                        ? T("查看报价", "View quotations")
                        : T("选择产品", "Browse products"),
                    onClick: () =>
                      go(page === "orders" ? "quotes" : "products"),
                  }
                : {
                    label: T("查看使用指引", "Open guide"),
                    onClick: () =>
                      setAux({
                        kind: "guide",
                        row: { id: T("使用指引", "Guide") },
                      }),
                  }
          }
        />
      }
    />
  );
  const showMoney = true;
  const workspace = (
    <div className={portal ? "workspace portal-layout" : "workspace"}>
      <a className="skip-link" href="#workspace-content">
        {T("跳转到页面内容", "Skip to content")}
      </a>
      <ModalAccess />
      {mobile && !portal && (
        <button
          className="navigation-shade"
          tabIndex={-1}
          aria-label={T("收起导航", "Dismiss navigation")}
          onClick={() => setMobile(false)}
        />
      )}
      <aside
        ref={navigationRef}
        className={mobile ? "sidebar mobile-open" : "sidebar"}
        role={mobile && !portal ? "dialog" : undefined}
        aria-modal={mobile && !portal ? true : undefined}
        aria-label={T("主导航", "Main navigation")}
      >
        {!portal && (
          <button
            className="icon-btn navigation-close"
            aria-label={T("关闭导航菜单", "Close navigation")}
            onClick={() => setMobile(false)}
          >
            <X size={20} />
          </button>
        )}
        <a
          className="brand"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            go(portal ? "products" : "dashboard");
          }}
        >
          <span className="brand-symbol">V</span>
          <div>
            VESTA<small>TRADE WORKSPACE</small>
          </div>
        </a>
        <div className="nav-caption">
          {portal ? "CUSTOMER PORTAL" : "BUSINESS OPERATIONS"}
        </div>
        <nav
          id="workspace-navigation"
          aria-label={T("主导航", "Main navigation")}
        >
          {navigation
            .filter((n) => allowed(n[0]))
            .map(([id, zh, eng, Icon]) => (
              <React.Fragment key={id}>
                {!portal && id === "notifications" && (
                  <div className="nav-section">
                    {T("协作与管理", "Workspace tools")}
                  </div>
                )}
                <button
                  aria-current={page === id ? "page" : undefined}
                  className={page === id ? "nav-item active" : "nav-item"}
                  onClick={() => go(id)}
                >
                  <Icon size={18} />
                  <span>{portal ? T(...portalTitles[id]) : T(zh, eng)}</span>
                  {id === "notifications" &&
                    rows("notifications").some((n) => !n.read) && <i />}
                </button>
              </React.Fragment>
            ))}
        </nav>
        <div className="side-foot">
          <div className="local-label">
            <span />
            {operating ? "VESTA CRM" : "LOCAL DEMO"}{" "}
            <small>
              {operating
                ? T("本机运营", "Local operations")
                : T("仅本地 · 虚构数据", "Local fictional data")}
            </small>
          </div>
          <div className="profile">
            <span className="avatar">{user.name.slice(0, 1)}</span>
            <div>
              <strong>{user.name}</strong>
              <small>
                {en
                  ? {
                      owner: "Management",
                      manager: "Manager",
                      sales: "Sales",
                      customer: "Customer portal",
                    }[user.role]
                  : roles[user.role]}
              </small>
            </div>
            <button
              aria-label={T("退出登录", "Sign out")}
              className="icon-btn"
              onClick={() => {
                void api("logout", {})
                  .then(() => {
                    end();
                    setData({});
                  })
                  .catch((e) => setError(e.message));
              }}
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>
      <main>
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-btn mobile-toggle"
              ref={triggerRef}
              aria-label={
                mobile
                  ? T("关闭导航菜单", "Close navigation")
                  : T("打开导航菜单", "Open navigation")
              }
              aria-expanded={mobile}
              aria-controls="workspace-navigation"
              onClick={() => setMobile(!mobile)}
            >
              <Menu size={20} />
            </button>
            <span>{portal ? "Customer portal" : "Workspace"}</span>
            <ChevronRight size={14} />
            <strong>
              {portal
                ? T(...portalTitles[page])
                : T(title?.[1] || "", title?.[2] || "")}
            </strong>
          </div>
          <div className="top-actions">
            {!portal && (
              <button
                className="btn compact entry-trigger"
                onClick={() => setEntry({ mode: "quick" })}
              >
                {T("快速录入", "Quick entry")}
              </button>
            )}
            {!portal && (
              <form
                className="top-search"
                onSubmit={(e) => {
                  e.preventDefault();
                  go("data");
                }}
              >
                <button className="btn compact">
                  <Search size={14} />
                  {T("全局检索", "Global search")}
                </button>
              </form>
            )}
            <button
              className="btn compact"
              onClick={() => setAux({ kind: "guide", row: { id: "使用指引" } })}
            >
              {T("使用指引", "Guide")}
            </button>
            <span className="connection">
              <i />
              {connected
                ? T("本地数据库已连接", "Database connected")
                : T("连接失败，上次同步 ", "Connection failed. Last sync ") +
                  (lastSync || "—")}
            </span>
            {portal && (
              <>
                <button className="btn compact" onClick={() => go("contracts")}>
                  {T("合同", "Contracts")}
                </button>
                <button
                  className="btn compact"
                  onClick={() => go("notifications")}
                >
                  {T("消息", "Messages")}
                </button>
              </>
            )}
            <button
              className="btn compact"
              onClick={() => {
                const next = en ? "zh" : "en";
                localStorage.setItem("vesta-language", next);
                setLang(next);
              }}
            >
              <Globe size={15} />
              {en ? "中文" : "EN"}
            </button>
            <button
              className="icon-btn"
              disabled={refreshing}
              aria-label={T("刷新", "Refresh")}
              onClick={() => load().catch((e) => setError(e.message))}
            >
              <RefreshCw size={17} />
            </button>
          </div>
        </header>
        <div className="content" id="workspace-content" tabIndex={-1}>
          {!(portal && page === "products") && (
            <div
              className={
                page === "dashboard"
                  ? "page-heading overview-heading"
                  : "page-heading"
              }
            >
              <div>
                <h1>
                  {portal
                    ? T(...portalTitles[page])
                    : T(title?.[1] || "", title?.[2] || "")}
                </h1>
                {![
                  "finance",
                  "freight",
                  "commissions",
                  "notifications",
                ].includes(page) && (
                  <p>
                    {T(
                      (portal
                        ? "浏览产品、提交询价、确认报价，跟踪您公司的订单与交付。"
                        : pageDescriptions[page]) ||
                        "从每一次询价，到每一份如期交付。",
                      "From the first inquiry to every delivery on time.",
                    )}
                  </p>
                )}
              </div>
              <div className="heading-actions">
                {page === "customers" &&
                  sales &&
                  btn("邀请公司联系人", () =>
                    setForm({
                      title: "邀请公司联系人",
                      fields: [
                        {
                          key: "customer",
                          label: "客户公司",
                          options: customerOptions,
                        },
                        { key: "email", label: "邀请邮箱", type: "email" },
                      ],
                      submit: async (v) => {
                        await api("invites", v);
                        await load();
                        setNotice("邀请已加入邮件队列");
                      },
                    }),
                  )}
                {page === "settings" &&
                  user.role === "owner" &&
                  btn(
                    "+ 创建账号",
                    () =>
                      setForm({
                        title: "创建本地账号",
                        fields: [
                          {
                            key: "username",
                            label: "登录账号（小写字母开头）",
                          },
                          { key: "name", label: "显示姓名" },
                          { key: "email", label: "账号邮箱", type: "email" },
                          { key: "team", label: "团队编号", value: "default" },
                          {
                            key: "role",
                            label: "角色",
                            options: [
                              { value: "sales", label: "销售" },
                              ...(!operating
                                ? [{ value: "customer", label: "客户门户" }]
                                : []),
                              { value: "owner", label: "管理" },
                              { value: "manager", label: "经理" },
                            ],
                          },
                          {
                            key: "customer",
                            label: "关联客户公司（客户账号必选）",
                            required: false,
                            options: [
                              { value: "", label: "员工账号无需选择" },
                              ...rows("customerDirectory").map((c) => ({
                                value: c.id,
                                label: c.name,
                              })),
                            ],
                          },
                          {
                            key: "password",
                            label: "初始密码（至少10位）",
                            type: "password",
                            value: "",
                          },
                        ],
                        submit: async (v) => {
                          const r = await api("users", v);
                          await load();
                          setNotice("账号已创建");
                          return r;
                        },
                      }),
                    true,
                  )}
                {portal &&
                  page === "profile" &&
                  btn(T("修改联系资料", "Edit contact details"), () => {
                    const c = rows("customers")[0];
                    if (c)
                      openForm(
                        T("联系资料", "Contact details"),
                        [
                          {
                            key: "contact",
                            label: "联系人 / Contact",
                            value: c.contact,
                          },
                          {
                            key: "email",
                            label: "Email",
                            type: "email",
                            value: c.email,
                          },
                          {
                            key: "address",
                            label: "地址 / Address",
                            value: c.address,
                          },
                          {
                            key: "phone",
                            label: "电话 / Phone",
                            value: c.phone || "",
                            required: false,
                          },
                        ],
                        "customer-profile",
                      );
                  })}
                {page === "customers" &&
                  sales &&
                  btn("+ 新增客户", () => createCustomer(), true)}
                {page === "products" &&
                  ["owner", "manager"].includes(user.role) &&
                  btn("+ 新增产品", () => createProduct(), true)}
                {page === "inquiries" &&
                  (sales || portal) &&
                  btn(T("+ 新建询价", "+ New request"), () => inquiry(), true)}
                {(detail?.detailKind || page) === "quotes" &&
                  sales &&
                  btn("+ 新建报价", () => quote(), true)}
                {page === "receipts" &&
                  (sales || finance) &&
                  btn("+ 登记回款", () => receipt(), true)}
                {page === "rates" &&
                  finance &&
                  btn(
                    "立即查询参考汇率",
                    () => perform("fx-refresh", {}),
                    true,
                  )}
              </div>
            </div>
          )}
          {error && (
            <div role="alert" className="alert error">
              <span>{error}</span>
              <button
                aria-label={T("关闭错误提示", "Dismiss error")}
                onClick={() => setError("")}
              >
                <X size={16} />
              </button>
            </div>
          )}
          {notice && (
            <div role="status" className="toast">
              <Check size={16} />
              {notice}
            </div>
          )}
          {page === "dashboard" && portal && (
            <PortalHome data={data} en={en} onGo={go} />
          )}
          {page === "dashboard" && !portal && (
            <Overview
              data={data}
              en={en}
              onGo={go}
              onTask={openTask}
              onOrder={openOrder}
            />
          )}
          {summaries[page] &&
            !portal &&
            !(page === "notifications" && taskTab === "assigned") && (
              <Stats items={summaries[page]} />
            )}
          {summaryDetail?.page === page && (
            <Dialog
              title={summaryDetail.label}
              onClose={() => setSummaryDetail(null)}
            >
              <ParityTable
                heads={summaryDetail.heads}
                rows={summaryDetail.cells}
              />
            </Dialog>
          )}
          {page !== "dashboard" &&
            page !== "customers" &&
            page !== "settings" &&
            !(portal && page === "products") &&
            ![
              "commissions",
              "finance",
              "freight",
              "data",
              "profile",
              "notifications",
              "receipts",
            ].includes(page) && (
              <div
                className={
                  "toolbar" +
                  (page === "orders"
                    ? " order-toolbar"
                    : page === "products"
                      ? " product-toolbar"
                      : "")
                }
              >
                <div className="search">
                  <Search size={16} />
                  <input
                    aria-label={T("搜索", "Search")}
                    placeholder={
                      page === "orders" && !portal
                        ? T(
                            "搜索客户、订单、PI、PO 或发票号",
                            "Search customer, order, PI, PO or invoice",
                          )
                        : page === "products"
                          ? T("搜索商品或 SKU", "Search products or SKU")
                          : T("搜索当前记录…", "Search records…")
                    }
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>
                <select
                  aria-label={T("记录筛选", "Filter records")}
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value="all">
                    {page === "products"
                      ? T("全部分类", "All categories")
                      : T("全部状态 / 分类", "All states / categories")}
                  </option>
                  {[
                    "confirmed",
                    "completed",
                    "待释放",
                    "待生产",
                    "待签收",
                    "可确认",
                  ].includes(statusFilter) && (
                    <option value={statusFilter}>{statusFilter}</option>
                  )}
                  {Array.from(
                    new Set(
                      rows(page === "inventory" ? "products" : page)
                        .map((r) =>
                          page === "products"
                            ? r.category
                            : page === "orders"
                              ? orderStage(r)
                              : page === "inventory"
                                ? r.stock - r.reserved < (r.safe || 0)
                                  ? "低库存"
                                  : "正常"
                                : r.status,
                        )
                        .filter(Boolean),
                    ),
                  ).map((v) => (
                    <option key={v} value={v}>
                      {en
                        ? (
                            {
                              已完成: "Completed",
                              已签收待尾款: "Delivered, unpaid",
                              "生产 / 备货": "Production",
                              待发运: "Ready to ship",
                              "运输 / 分批发货": "In transit / Split shipments",
                              待收预付款: "Awaiting deposit",
                              approved: "Approved",
                              accepted: "Accepted",
                              pending: "Pending",
                              draft: "Draft",
                              rejected: "Returned",
                              cancelled: "Cancelled",
                              signed: "Signed",
                              new: "New",
                              quoted: "Quoted",
                              ordered: "Ordered",
                              closed: "Closed",
                            } as Record<string, string>
                          )[v] || v
                        : statuses[v] || v}
                    </option>
                  ))}
                </select>
                <span className="muted">
                  {filtered(page === "inventory" ? "products" : page).length}{" "}
                  {T("条记录 · 当前授权范围", "records in scope")}
                </span>
                {["customers", "products", "quotes", "orders"].includes(page) &&
                  showMoney &&
                  !portal && (
                    <a className="btn" href={"/api/v1/export/" + page}>
                      <Download size={15} />
                      {page === "products"
                        ? T("导出 CSV", "Export CSV")
                        : "CSV"}
                    </a>
                  )}
                {((page === "customers" && sales) ||
                  (page === "products" &&
                    ["owner", "manager"].includes(user.role))) && (
                  <button className="btn" onClick={() => setImportKind(page)}>
                    {T("导入 CSV", "Import CSV")}
                  </button>
                )}
              </div>
            )}
          {page === "products" && (
            <PricingNote product={rows("products")[0]} en={en} />
          )}
          {page === "products" && !portal && (
            <section className="card mobile-records product-catalogue">
              {table(
                [
                  T("商品 / 规格", "Product / specifications"),
                  T("标准售价", "List price"),
                  T("起订量 / 交期", "MOQ / lead time"),
                  T("可用库存", "Available stock"),
                  ...(user.role === "owner"
                    ? [T("成本（受限）", "Cost (restricted)")]
                    : []),
                  ...(canEditProducts ? [T("操作", "Actions")] : []),
                ],
                filtered("products").map((p) => [
                  <div className="crm-identity">
                    <span className="product-mini">
                      {productImage(p) ? (
                        <img src={productImage(p)} alt="" />
                      ) : (
                        <Package size={20} aria-hidden="true" />
                      )}
                    </span>
                    <div>
                      <button
                        className="link product-name"
                        onClick={() => setAux({ kind: "products", row: p })}
                      >
                        {en ? p.en || p.name : p.name}
                      </button>
                      {p.listed === false && (
                        <span className="product-unlisted">
                          {T("已下架", "Unlisted")}
                        </span>
                      )}
                      <small className="sub">
                        {[
                          p.sku,
                          categoryLabel(p.category, en),
                          en ? p.specEn || p.spec : p.spec,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </div>
                  </div>,
                  <>
                    {productPrice(p, displayCurrency(en)) === null
                      ? T("暂无美元参考价", "USD price unavailable")
                      : money(
                          productPrice(p, displayCurrency(en))!,
                          displayCurrency(en),
                        )}
                    <small className="sub">{displayCurrency(en)}</small>
                  </>,
                  <>
                    {p.moq} {productUnit(p)}
                    <small className="sub">
                      {p.lead} {T("天", "days")}
                    </small>
                  </>,
                  <>
                    {p.stock - p.reserved}
                    <small
                      className={
                        p.stock - p.reserved < (p.safe || 0)
                          ? "sub overdue"
                          : "sub"
                      }
                    >
                      {p.stock - p.reserved < (p.safe || 0) ? "低库存 · " : ""}
                      {T("安全库存", "Safety stock")} {p.safe ?? "—"} ·{" "}
                      {p.warehouse || "—"}
                    </small>
                  </>,
                  ...(user.role === "owner"
                    ? [p.cost == null ? "待核价" : money(p.cost)]
                    : []),
                  ...(canEditProducts
                    ? [btn(T("编辑", "Edit"), () => createProduct(p))]
                    : []),
                ]),
              )}
            </section>
          )}
          {page === "products" && portal && (
            <PortalHome data={data} en={en} onGo={go} compact />
          )}
          {page === "products" && portal && (
            <>
              <div
                className="catalog-heading"
                id="product-selection"
                tabIndex={-1}
              >
                <div>
                  <h1>{T("产品目录", "Products")}</h1>
                  <p className="muted">
                    {T(
                      "登录客户参考价 · 正式价格以审批后的报价为准",
                      "Account reference prices · Approved quotations are authoritative",
                    )}
                  </p>
                </div>
                <input
                  aria-label={T("搜索产品", "Search products")}
                  placeholder={T("搜索产品、型号…", "Search products or SKU…")}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
              <div className="filter-chips">
                {[
                  "all",
                  ...new Set(rows("products").map((p) => p.category)),
                ].map((c) => (
                  <button
                    key={c}
                    className={statusFilter === c ? "active" : ""}
                    aria-pressed={statusFilter === c}
                    onClick={() => setStatusFilter(c)}
                  >
                    {c === "all"
                      ? T("全部产品", "All products")
                      : categoryLabel(c, en)}
                  </button>
                ))}
              </div>
            </>
          )}
          {page === "products" && portal && (
            <div className="product-grid">
              {!filtered("products").length && (
                <EmptyState
                  filtered={Boolean(query || statusFilter !== "all")}
                  title={
                    query || statusFilter !== "all"
                      ? T("没有匹配的产品", "No matching products")
                      : T("暂无可选产品", "No products available")
                  }
                  description={
                    query || statusFilter !== "all"
                      ? T(
                          "试试其他关键词，或清除筛选查看全部产品。",
                          "Try another search or clear filters to see all products.",
                        )
                      : T(
                          "可在公司资料查看专属联系人，确认产品供应情况。",
                          "Find your contact in Company profile to ask about product availability.",
                        )
                  }
                  action={
                    query || statusFilter !== "all"
                      ? {
                          label: T("清除筛选", "Clear filters"),
                          onClick: () => {
                            setQuery("");
                            setStatusFilter("all");
                          },
                        }
                      : {
                          label: T("联系资料", "Contact details"),
                          onClick: () => go("profile"),
                        }
                  }
                />
              )}
              {filtered("products").map((p, i) => (
                <article className="product-card" key={p.id}>
                  <div className={"product-art art-" + (i % 6)}>
                    <img
                      src={productImage(p)}
                      alt={
                        !productImage(p)
                          ? T("暂无照片", "No photo")
                          : (en ? p.en : p.name) +
                            (p.photo ? "" : T(" 示意图", " illustration"))
                      }
                    />
                    <span>{p.sku}</span>
                  </div>
                  <div className="product-info">
                    <small>{categoryLabel(p.category, en)}</small>
                    <h2>{en ? p.en : p.name}</h2>
                    {(!en || p.specEn) && (
                      <p>{en ? p.specEn : p.spec || p.en}</p>
                    )}
                    <div className="product-meta">
                      <span>
                        {T("起订量", "MOQ")}{" "}
                        <strong>
                          {p.moq} {productUnit(p, en)}
                        </strong>
                      </span>
                      <span>
                        {T("交期", "Lead time")}{" "}
                        <strong>
                          {p.lead}
                          {T(" 天", " days")}
                        </strong>
                      </span>
                    </div>
                    {showMoney && (
                      <div className="product-price">
                        {productPrice(p, displayCurrency(en)) === null
                          ? T("暂无美元参考价", "USD price unavailable")
                          : money(
                              productPrice(p, displayCurrency(en))!,
                              displayCurrency(en),
                            )}{" "}
                        <small>/ {productUnit(p, en)}</small>
                      </div>
                    )}
                    {user.role === "owner" && (
                      <small className="muted">
                        成本 CNY {p.cost ?? "待核价"}
                      </small>
                    )}
                    <div className="card-actions">
                      {btn(T("产品资料", "Details"), () =>
                        setAux({ kind: "products", row: p }),
                      )}
                      {(portal || sales) &&
                        btn(
                          T("加入需求清单", "Add to basket"),
                          () => {
                            setBasketUndo(basket);
                            setBasket(
                              basket.some((i) => i.product === p.id)
                                ? basket.map((i) =>
                                    i.product === p.id
                                      ? { ...i, qty: i.qty + p.moq }
                                      : i,
                                  )
                                : [...basket, { product: p.id, qty: p.moq }],
                            );
                            setNotice(
                              en
                                ? `${p.en || p.name}: ${p.moq} ${productUnit(p, en)} added to your request.`
                                : `${p.name}：已加入 ${p.moq} ${productUnit(p)}，可在清单中调整数量。`,
                            );
                          },
                          true,
                        )}
                      {["owner", "manager"].includes(user.role) &&
                        btn("编辑", () => createProduct(p))}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
          {portal && (basket.length > 0 || requestDraft) && (
            <div className="basket-bar">
              <span>
                {basket.length} {T("种商品", "products")} ·{" "}
                <strong
                  className="basket-count"
                  key={basket.reduce((s, i) => s + i.qty, 0)}
                >
                  {quantitySummary(
                    basket.map((i) => ({
                      ...rows("products").find((p) => p.id === i.product),
                      qty: i.qty,
                    })),
                    en,
                  )}
                </strong>{" "}
              </span>
              <div className="basket-actions">
                {basketUndo && (
                  <button
                    className="btn"
                    onClick={() => {
                      setBasket(basketUndo);
                      setBasketUndo(null);
                      setNotice(
                        T(
                          "已撤销上次添加，清单已恢复。",
                          "Last addition undone. Your previous basket is restored.",
                        ),
                      );
                    }}
                  >
                    {T("撤销上次添加", "Undo last addition")}
                  </button>
                )}
                <button className="btn primary" onClick={() => inquiry()}>
                  {T("查看清单并提交需求", "Review and submit")}
                </button>
              </div>
            </div>
          )}
          {page === "data" && !portal && (
            <DataCenter
              onImport={setImportKind}
              canImportProducts={user.role === "owner"}
              onOpen={(kind, id) => {
                if (
                  [
                    "bills",
                    "remittances",
                    "freights",
                    "freightPayments",
                  ].includes(kind)
                ) {
                  go(kind.startsWith("freight") ? "freight" : "finance");
                  setFinanceTarget({ kind, id });
                  return;
                }
                const row = rows(kind).find((r) => r.id === id);
                if (!row) return;
                if (kind === "products") {
                  setAux({ kind, row });
                  return;
                }
                if (kind === "customers") {
                  go("customers");
                  setQuery(id);
                  return;
                }
                go(kind);
                setDetail(row);
              }}
            />
          )}
          {page === "profile" && portal && (
            <section className="card profile-page">
              <h2>
                {en ? rows("customers")[0]?.en : rows("customers")[0]?.name}
              </h2>
              <KV
                items={[
                  [T("联系人", "Contact"), rows("customers")[0]?.contact],
                  [T("电子邮箱", "Email"), rows("customers")[0]?.email],
                  [T("联系电话", "Phone"), rows("customers")[0]?.phone],
                  [T("地区", "Region"), rows("customers")[0]?.country],
                  [T("地址", "Address"), rows("customers")[0]?.address],
                  [T("约定币种", "Currency"), rows("customers")[0]?.currency],
                  [
                    T("专属联系人", "Account contact"),
                    rows("customers")[0]?.assignedContact?.name || "—",
                  ],
                ]}
              />
            </section>
          )}
          {page === "customers" && (
            <Customers
              data={data}
              user={user}
              openCustomer={query}
              onNewTask={(c) => setEntry({ mode: "task", customer: c.id })}
              newTaskLabel={T("新建跟进任务", "Create follow-up task")}
              onFollow={follow}
              onEdit={createCustomer}
              onImport={() => setImportKind("customers")}
              onOrder={openOrder}
            />
          )}
          {page === "inquiries" && (
            <section className="card">
              {table(
                [
                  T("申请编号", "Request"),
                  T("客户", "Customer"),
                  T("商品 / 数量", "Product / Quantity"),
                  T("交期", "Delivery"),
                  T("状态", "Status"),
                  T("操作", "Action"),
                ],
                filtered("inquiries").map((i) => [
                  <button
                    className="link"
                    onClick={() => setAux({ kind: "inquiries", row: i })}
                  >
                    {i.id}
                  </button>,
                  customer(i.customer),
                  <>
                    {(i.items || [{ product: i.product, qty: i.qty }])
                      .map(
                        (x: any) =>
                          `${x.sku || rows("products").find((p) => p.id === x.product)?.sku} × ${x.qty}`,
                      )
                      .join(" / ")}
                    <small className="sub">{i.note}</small>
                  </>,
                  i.eta,
                  badge(i.status),
                  sales ? (
                    i.status === "new" ? (
                      <>
                        {btn("创建报价", () => quote(undefined, i))}
                        {btn("关闭申请", () =>
                          openForm(
                            "关闭申请",
                            [{ key: "reason", label: "关闭原因" }],
                            "inquiry-close",
                            { id: i.id },
                          ),
                        )}
                      </>
                    ) : (
                      btn("查看关联报价", () => {
                        go("quotes");
                        setQuery(i.id);
                      })
                    )
                  ) : (
                    badge(i.status)
                  ),
                ]),
              )}
            </section>
          )}
          <TradeLanguage.Provider value={T}>
            {page === "commissions" &&
              !portal &&
              (pageData ? (
                <Commissions
                  openOrder={openOrder}
                  data={pageData}
                  run={runInline}
                  user={user}
                />
              ) : (
                tradeFeedback
              ))}
            {(page === "finance" || page === "freight") &&
              !portal &&
              (pageData ? (
                <Finance
                  key={page}
                  ocean={page === "freight"}
                  data={pageData}
                  run={runInline}
                  user={user}
                  target={financeTarget}
                />
              ) : (
                tradeFeedback
              ))}
          </TradeLanguage.Provider>
          {page === "quotes" && (
            <section className="card">
              {table(
                [
                  T("报价 / 版本", "Quotation / Version"),
                  portal
                    ? T("商品与数量", "Products / quantities")
                    : T("客户", "Customer"),
                  T("金额", "Amount"),
                  T("状态", "Status"),
                  T("有效期", "Valid until"),
                  T("操作", "Action"),
                ],
                filtered("quotes")
                  .slice()
                  .reverse()
                  .map((q) => [
                    <strong>
                      {q.id}
                      <small className="sub">V{q.revision}</small>
                    </strong>,
                    portal ? (
                      <>
                        {q.items.map((i: any) => (
                          <small className="sub" key={i.product}>
                            {en ? i.en : i.name} × {i.qty}
                          </small>
                        ))}
                      </>
                    ) : (
                      customer(q.customer)
                    ),
                    money(q.total, q.currency),
                    <>
                      {badge(q.status)}
                      <small className="sub">
                        {q.published
                          ? T("已发布", "Published")
                          : T("未发布", "Unpublished")}{" "}
                        · {q.depositPct}% {T("预付", "deposit")}
                      </small>
                      {!portal && (
                        <small className="sub">
                          {rows("salesDirectory").find(
                            (u) => u.id === q.createdBy,
                          )?.name || q.createdBy}{" "}
                          ·{" "}
                          {rows("salesDirectory").find(
                            (u) => u.id === q.approvers?.[q.step],
                          )?.name ||
                            q.approvers?.[q.step] ||
                            ""}
                        </small>
                      )}
                    </>,
                    q.valid,
                    <div className="actions">
                      {btn(T("查看详情", "View details"), () => setDetail(q))}
                      {user.role === "owner" &&
                        q.status === "draft" &&
                        btn(T("整柜核价", "Container pricing"), () =>
                          setDetail({ ...q, detailKind: "quotes" }),
                        )}
                    </div>,
                  ]),
              )}
            </section>
          )}
          {page === "orders" && portal && (
            <section className="card section-gap">
              <div className="card-head">
                <h3>{T("已提交的申请", "Submitted requests")}</h3>
                {btn(
                  T("新建订单申请", "New order request"),
                  () => go("products"),
                  true,
                )}
              </div>
              <ParityTable
                heads={[
                  T("申请编号", "Reference"),
                  T("类型", "Type"),
                  T("商品数量", "Units"),
                  T("状态", "Status"),
                  T("操作", "Action"),
                ]}
                rows={rows("inquiries").map((i) => [
                  i.id,
                  i.type === "order_request"
                    ? T("订单申请", "Order request")
                    : T("询价申请", "Inquiry"),
                  (i.items || [{ qty: i.qty }]).reduce(
                    (s: number, x: any) => s + x.qty,
                    0,
                  ),
                  badge(i.status),
                  btn(T("详情", "Details"), () =>
                    setAux({ kind: "inquiries", row: i }),
                  ),
                ])}
              />
            </section>
          )}
          {page === "orders" && (
            <section className="card mobile-records">
              {table(
                [
                  T("订单", "Order"),
                  T("客户", "Customer"),
                  T("履约进度", "Fulfillment"),
                  ...(showMoney ? [T("金额 / 已收", "Amount / Paid")] : []),
                  T("操作", "Action"),
                ],
                filtered("orders")
                  .slice()
                  .reverse()
                  .map((o) => [
                    <strong>
                      {o.id}
                      <small className="sub">{o.eta}</small>
                      {!portal && (
                        <small className="sub">
                          {[
                            o.piNumber,
                            o.poNumber && "PO " + o.poNumber,
                            o.invoiceNumber &&
                              T("发票 ", "Invoice ") + o.invoiceNumber,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                      )}
                    </strong>,
                    <>
                      {customer(o.customer)}
                      {!portal && (
                        <small className="sub">
                          {rows("salesDirectory").find(
                            (u) => u.id === o.createdBy,
                          )?.name || o.createdBy}
                        </small>
                      )}
                    </>,
                    <>
                      <span className="badge approved">
                        {orderStage(o, en)}
                      </span>
                      {duePayment(o) && (
                        <span className="badge rejected">
                          {T("尾款逾期", "Payment overdue")}
                        </span>
                      )}
                      <small className="sub">
                        {rows("shipments")
                          .filter((s) => s.order === o.id)
                          .map((s) =>
                            [s.tracking, s.container]
                              .filter(Boolean)
                              .join(" / "),
                          )
                          .join("；")}
                      </small>
                      {!portal && (
                        <small className="sub">
                          最近跟进 {o.lastFollow?.slice(0, 10) || "—"} · 下次{" "}
                          {o.next || "—"}
                        </small>
                      )}
                      <small className="sub">
                        {o.items.reduce(
                          (s: number, i: any) => s + i.shipped,
                          0,
                        )}{" "}
                        / {o.items.reduce((s: number, i: any) => s + i.qty, 0)}{" "}
                        {T("已发货", "shipped")}
                      </small>
                      <div className="crm-progress">
                        <i
                          style={{
                            width: `${
                              (o.items.reduce(
                                (s: number, i: any) => s + i.shipped,
                                0,
                              ) /
                                Math.max(
                                  1,
                                  o.items.reduce(
                                    (s: number, i: any) => s + i.qty,
                                    0,
                                  ),
                                )) *
                              100
                            }%`,
                          }}
                        />
                      </div>
                    </>,
                    ...(showMoney
                      ? [
                          <>
                            {money(o.total, o.currency)}
                            <small className="sub">
                              {money(o.paid, o.currency)} {T("已收", "paid")}
                            </small>
                          </>,
                        ]
                      : []),
                    <div className="actions">
                      {btn(T("查看详情", "View details"), () =>
                        openOrder(o, filtered("orders").slice().reverse()),
                      )}
                      {sales &&
                        o.status === "confirmed" &&
                        btn("跟进", () => follow(o, "orders"))}
                    </div>,
                  ]),
              )}
            </section>
          )}
          {page === "receipts" && (
            <>
              <div className="tabs">
                {[
                  ["receivables", "订单应收"],
                  ["ledger", "回款流水"],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    className={paymentTab === key ? "active" : ""}
                    onClick={() => setPaymentTab(key)}
                  >
                    {label}
                  </button>
                ))}
                <select
                  aria-label="回款币种"
                  value={paymentCurrency}
                  onChange={(e) => setPaymentCurrency(e.target.value)}
                >
                  <option>CNY</option>
                  <option>USD</option>
                </select>
              </div>
              {paymentTab === "receivables" && (
                <section className="card">
                  <ParityTable
                    heads={[
                      "订单 / 客户",
                      "订单金额",
                      "已核实",
                      "余额",
                      "尾款到期",
                      "操作",
                    ]}
                    rows={rows("orders")
                      .filter(
                        (o) =>
                          o.currency === paymentCurrency &&
                          o.status !== "cancelled",
                      )
                      .map((o) => [
                        <button className="link" onClick={() => openOrder(o)}>
                          {o.id}
                          <small className="sub">{customer(o.customer)}</small>
                        </button>,
                        money(o.total, o.currency),
                        money(o.paid, o.currency),
                        money(o.total - o.paid, o.currency),
                        <span className={duePayment(o) ? "overdue" : ""}>
                          {o.balanceDue || "待补充"}
                        </span>,
                        o.total > o.paid && btn("登记回款", () => receipt(o)),
                      ])}
                  />
                </section>
              )}
            </>
          )}
          {page === "receipts" && paymentTab === "ledger" && (
            <section className="card">
              {table(
                ["交易号 / 单据", "客户", "金额", "状态", "操作"],
                filtered("receipts")
                  .filter((r) => r.currency === paymentCurrency)
                  .map((r) => [
                    <>
                      <button
                        className="link"
                        onClick={() => setAux({ kind: "receipts", row: r })}
                      >
                        {r.transaction}
                      </button>
                      <small className="sub">
                        {r.id} · {r.receivedAt || "收款日期待补充"}
                      </small>
                    </>,
                    customer(r.customer),
                    money(r.amount, r.currency),
                    badge(r.status),
                    <div className="actions">
                      {finance &&
                        r.status === "pending" &&
                        btn(
                          "核实到账",
                          () => setAux({ kind: "verify-receipt", row: r }),
                          true,
                        )}
                      {finance &&
                        r.status === "verified" &&
                        ["receipt-allocate", "receipt-unallocate"].map(
                          (action) => (
                            <React.Fragment key={action}>
                              {btn(
                                action === "receipt-allocate"
                                  ? "补分配"
                                  : "部分冲销",
                                () =>
                                  openForm(
                                    action === "receipt-allocate"
                                      ? "补分配"
                                      : "部分冲销",
                                    [
                                      {
                                        key: "order",
                                        label: "订单",
                                        options: rows("orders")
                                          .filter(
                                            (o) =>
                                              o.customer === r.customer &&
                                              o.currency === r.currency &&
                                              (action === "receipt-allocate"
                                                ? o.status === "confirmed"
                                                : r.allocations.some(
                                                    (a: any) =>
                                                      a.order === o.id,
                                                  )),
                                          )
                                          .map((o) => ({
                                            value: o.id,
                                            label: o.id,
                                          })),
                                      },
                                      {
                                        key: "amount",
                                        label: "金额",
                                        type: "number",
                                      },
                                      ...(action === "receipt-unallocate"
                                        ? [{ key: "reason", label: "冲销原因" }]
                                        : []),
                                    ],
                                    action,
                                    { id: r.id, key: crypto.randomUUID() },
                                  ),
                              )}
                            </React.Fragment>
                          ),
                        )}
                      {finance &&
                        r.status === "verified" &&
                        btn("冲正", () =>
                          openForm(
                            "回款冲正",
                            [{ key: "reason", label: "冲正原因" }],
                            "receipt-reverse",
                            { id: r.id, key: crypto.randomUUID() },
                          ),
                        )}
                    </div>,
                  ]),
              )}
            </section>
          )}
          {page === "inventory" && (
            <>
              <section className="card">
                {table(
                  ["SKU / 商品", "实物库存", "预留", "可用 / 安全库存", "操作"],
                  filtered("products").map((p) => [
                    <>
                      {p.sku}
                      <small className="sub">{p.name}</small>
                    </>,
                    p.stock,
                    p.reserved,
                    <>
                      {p.stock - p.reserved}
                      <small
                        className={
                          p.stock - p.reserved < (p.safe || 0)
                            ? "sub overdue"
                            : "sub"
                        }
                      >
                        {p.stock - p.reserved < (p.safe || 0)
                          ? "低库存 · "
                          : ""}
                        安全库存 {p.safe ?? "待补充"} ·{" "}
                        {p.warehouse || "未登记"}
                      </small>
                    </>,
                    warehouse
                      ? btn("申请调整", () =>
                          openForm(
                            "库存调整申请",
                            [
                              {
                                key: "qty",
                                label: "数量（增加填正数，减少填负数）",
                                type: "number",
                              },
                              { key: "reason", label: "调整依据" },
                            ],
                            "adjustment-create",
                            { product: p.id, key: crypto.randomUUID() },
                          ),
                        )
                      : "—",
                  ]),
                )}
              </section>
              <section className="card section-gap">
                <div className="card-head">
                  <h3>库存调整审批</h3>
                </div>
                {table(
                  ["商品", "数量", "原因", "状态", "操作"],
                  rows("adjustments").map((r) => [
                    r.product,
                    r.qty,
                    r.reason,
                    badge(r.status),
                    user.role === "owner" && r.status === "pending"
                      ? btn("批准调整", () =>
                          perform("adjustment-approve", { id: r.id }),
                        )
                      : "—",
                  ]),
                )}
              </section>
              <section className="card section-gap">
                <div className="card-head">
                  <h3>库存流水</h3>
                </div>
                {table(
                  ["时间", "商品", "数量", "依据"],
                  rows("ledger")
                    .slice()
                    .reverse()
                    .map((r) => [
                      new Date(r.at).toLocaleString(),
                      r.product,
                      r.qty,
                      r.order || r.type,
                    ]),
                )}
              </section>
            </>
          )}
          {page === "rates" && (
            <>
              <div className="notice-box">
                每日参考汇率，不是银行成交价。查询时间与数据日期分别记录；已经提交的单据不会随更新重算。
              </div>
              <section className="card section-gap">
                {table(
                  ["版本 / 来源", "USD → CNY", "数据日期", "抓取时间", "操作"],
                  filtered("rates")
                    .slice()
                    .reverse()
                    .map((r) => [
                      <>
                        {r.id}
                        <small className="sub">
                          {r.source}
                          {r.simulated ? " · 模拟" : ""}
                          {r.invalid ? " · 数据日期异常（不可采用）" : ""}
                        </small>
                      </>,
                      <strong>{r.rate}</strong>,
                      r.date,
                      new Date(r.fetchedAt).toLocaleString(),
                      finance
                        ? btn("管理确认采用", () =>
                            openForm(
                              "确认旧参考值",
                              [{ key: "reason", label: "确认原因" }],
                              "fx-confirm",
                              { id: r.id },
                            ),
                          )
                        : "—",
                    ]),
                )}
              </section>
              {finance && (
                <div className="section-gap">
                  {btn("录入人工汇率", () =>
                    openForm(
                      "人工汇率（管理）",
                      [
                        {
                          key: "rate",
                          label: "1 USD = ? CNY",
                          type: "number",
                        },
                        {
                          key: "date",
                          label: "数据日期",
                          type: "date",
                          value: today(),
                        },
                        { key: "reason", label: "来源 / 指定原因" },
                      ],
                      "fx-manual",
                    ),
                  )}
                </div>
              )}
              {rows("settings").find((s) => s.id === "fx-status")?.error && (
                <div className="alert error section-gap">
                  上次查询失败：
                  {rows("settings").find((s) => s.id === "fx-status")?.error}
                  ；已保留旧值。
                </div>
              )}
            </>
          )}
          {page === "contracts" && sales && (
            <div className="section-gap">
              {btn("+ 创建合同档案", () => contract(), true)}
            </div>
          )}
          {page === "contracts" && (
            <>
              <div className="notice-box">
                {T(
                  "合同档案：仅上传 PDF，最大 5MB。签署状态是人工登记，不代表电子签章。",
                  "PDF archives only, up to 5MB. Signing status is recorded manually.",
                )}
              </div>
              {sales && (
                <ContractUpload
                  en={en}
                  orders={orderOptions}
                  contracts={rows("contracts")}
                  send={async (b) => {
                    await api("contracts", b);
                    await load();
                    setNotice("合同已保存");
                  }}
                  onError={setError}
                />
              )}
              <section className="card section-gap">
                {table(
                  [
                    T("合同", "Contract"),
                    T("订单", "Order"),
                    T("版本", "Version"),
                    T("状态", "Status"),
                    T("下载", "Download"),
                  ],
                  filtered("contracts").map((c) => [
                    <button
                      className="link"
                      onClick={() => setAux({ kind: "contracts", row: c })}
                    >
                      {c.name}
                      <small className="sub">
                        {c.id} ·{" "}
                        {c.valid || T("有效期待补充", "Validity not recorded")}
                      </small>
                    </button>,
                    <>
                      {c.order}
                      <small className="sub">
                        {customer(c.customer)} · {money(c.amount, c.currency)}
                      </small>
                    </>,
                    "V" + c.version,
                    badge(c.status),
                    <div className="actions">
                      {c.bytes ? (
                        <a
                          className="btn"
                          href={"/api/v1/contracts/" + c.id + "/download"}
                        >
                          <Download size={14} />
                          PDF
                        </a>
                      ) : (
                        <small>{T("附件待补充", "No attachment")}</small>
                      )}
                      {sales && btn("新版本", () => contract(c))}
                      {sales &&
                        c.status === "draft" &&
                        !!c.bytes &&
                        btn("登记签署", () =>
                          openForm(
                            "登记人工签署",
                            [
                              {
                                key: "signedAt",
                                label: "实际签署日期",
                                type: "date",
                                value: today(),
                              },
                            ],
                            "contract-sign",
                            { id: c.id },
                          ),
                        )}
                    </div>,
                  ]),
                )}
              </section>
            </>
          )}
          {page === "notifications" && (
            <div className="tabs">
              {[
                ...(!portal
                  ? [["assigned", T("跟进任务", "Follow-up tasks")]]
                  : []),
                ["todo", T("待处理", "To do")],
                ["history", T("提醒历史", "History")],
                ...(!portal ? [["rules", T("提醒规则", "Rules")]] : []),
              ].map(([key, label]) => (
                <button
                  className={
                    taskTab === key ||
                    (portal && taskTab === "assigned" && key === "todo")
                      ? "active"
                      : ""
                  }
                  key={key}
                  onClick={() => setTaskTab(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {page === "notifications" && !portal && taskTab === "assigned" && (
            <TradeLanguage.Provider value={T}>
              {pageData ? (
                <TaskPanel
                  data={pageData}
                  user={user}
                  run={runInline}
                  onNew={() => setEntry({ mode: "task" })}
                />
              ) : (
                tradeFeedback
              )}
            </TradeLanguage.Provider>
          )}
          {page === "notifications" && taskTab === "rules" && (
            <section className="card profile-page">
              <h3>跟进与升级规则</h3>
              <KV
                items={Object.entries(
                  rows("settings").find((r) => r.id === "rules") || {},
                )
                  .filter(([k]) => k !== "id")
                  .map(([k, v]) => [ruleNames[k] || k, String(v)])}
              />
              {["owner", "manager"].includes(user.role) &&
                btn("配置提醒规则", () => {
                  go("settings");
                  setSettingsTab("rules");
                })}
              {user.role === "sales" && (
                <p>客户维护与单据跟进分别计时，已读不重置到期时间。</p>
              )}
            </section>
          )}
          {page === "notifications" &&
            taskTab !== "rules" &&
            (portal || taskTab !== "assigned") && (
              <>
                <div className="notice-box">
                  {T(
                    "提醒由后端持续扫描。已读不会重置业务跟进时间。",
                    "Reminders run on the server. Reading does not reset follow-up dates.",
                  )}
                </div>
                {["owner", "manager"].includes(user.role) && (
                  <div className="section-gap">
                    {btn("立即扫描", () => perform("scan", {}))}
                  </div>
                )}
                <section className="card section-gap">
                  {table(
                    [
                      T("提醒", "Notification"),
                      T("关联记录", "Record"),
                      T("状态", "Status"),
                      T("操作", "Action"),
                    ],
                    filtered("notifications")
                      .filter((n) => taskTab === "history" || !n.resolved)
                      .map((n) => [
                        <>
                          {notificationTitle(n, en)}
                          <small className="sub">
                            {n.due ? new Date(n.due).toLocaleString() : ""} ·{" "}
                            {n.level === "escalation"
                              ? T("升级提醒", "Escalated")
                              : T("常规提醒", "Standard")}{" "}
                            ·{" "}
                            {rows("salesDirectory").find(
                              (s) => s.id === n.recipient,
                            )?.name ||
                              {
                                owner: T("管理", "Owner"),
                                manager: T("经理", "Manager"),
                                sales: T("销售", "Sales"),
                              }[n.recipient as string] ||
                              n.recipient}
                          </small>
                        </>,
                        <button className="link" onClick={() => openTask(n)}>
                          {notificationEntity(n, data, en)}
                        </button>,
                        n.resolved
                          ? T("已解除", "Resolved")
                          : n.read
                            ? T("已读，待处理", "Read, pending")
                            : T("未读", "Unread"),
                        !n.read
                          ? btn(T("标记已读", "Mark as read"), () =>
                              perform("notification-read", { id: n.id }),
                            )
                          : "—",
                      ]),
                  )}
                </section>
              </>
            )}
          {page === "mails" && (
            <>
              <div className="notice-box">
                邮件投递记录。SMTP
                返回接受后标记已发送；本地捕获记录可按状态区分。
              </div>
              <section className="card section-gap">
                {table(
                  ["收件账号", "主题", "正文", "投递状态", "时间"],
                  filtered("mails").map((m) => [
                    m.recipient,
                    m.subject,
                    m.body,
                    <>
                      {m.status}
                      {user.role === "owner" &&
                        !m.sensitive &&
                        ["failed", "restore-review"].includes(m.status) &&
                        btn("重新投递", () =>
                          perform("mail-retry", { id: m.id }),
                        )}
                    </>,
                    new Date(m.at).toLocaleString(),
                  ]),
                )}
              </section>
            </>
          )}
          {page === "audits" && (
            <section className="card">
              {table(
                ["时间", "操作人", "操作", "对象"],
                filtered("audits")
                  .slice()
                  .reverse()
                  .map((a) => [
                    new Date(a.at).toLocaleString(),
                    a.actor,
                    a.action,
                    a.entity,
                  ]),
              )}
            </section>
          )}
          {page === "settings" && (
            <>
              <div className="tabs">
                {[
                  ["permissions", "角色与数据范围"],
                  ["rules", "提醒规则"],
                  ...(user.role === "owner" ? [["audit", "操作审计"]] : []),
                ].map(([key, label]) => (
                  <button
                    key={key}
                    className={settingsTab === key ? "active" : ""}
                    onClick={() => setSettingsTab(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {settingsTab === "permissions" && (
                <>
                  {user.role === "owner" &&
                    (pageData ? (
                      <TradeLanguage.Provider value={T}>
                        <Grants
                          data={pageData}
                          run={runInline}
                          currentUser={user.id}
                          editTeam={(member) =>
                            openForm(
                              T("调整员工团队", "Change staff team"),
                              [
                                {
                                  key: "team",
                                  label: T("团队编号", "Team ID"),
                                  value: member.team,
                                },
                              ],
                              "staff-team",
                              { id: member.id },
                            )
                          }
                          toggleActive={(member) =>
                            void api("users/" + member.id + "/active", {
                              active: !member.active,
                            })
                              .then(load)
                              .catch((e) => setError(e.message))
                          }
                        />
                      </TradeLanguage.Provider>
                    ) : (
                      tradeFeedback
                    ))}
                  <section className="card">
                    <div className="card-head">
                      <h3>四类角色与职责</h3>
                    </div>
                    {table(
                      ["角色", "主要职责", "数据与限制"],
                      [
                        [
                          "管理",
                          "成本、风险审批、回款核实/冲正、汇率、账号",
                          "全量业务；禁止自批",
                        ],
                        [
                          "经理",
                          "团队客户、报价审批、生产、发货、签收",
                          "全量业务，无成本；不能核实回款",
                        ],
                        [
                          "销售",
                          "客户维护、询价、报价、订单与回款线索",
                          "仅本人客户；不能审批、核款或扣减库存",
                        ],
                        [
                          "客户",
                          "询价、确认报价、查询订单和合同",
                          "仅所属公司；无内部备注和成本",
                        ],
                      ],
                    )}
                  </section>
                </>
              )}
              {user.role === "owner" && settingsTab === "rules" && (
                <section className="card">
                  <h3>最近备份</h3>
                  <p>
                    {rows("settings").find((s) => s.id === "backup-status")
                      ?.error ||
                      rows("settings").find((s) => s.id === "backup-status")
                        ?.at ||
                      "尚无备份记录"}
                  </p>
                  <h3>迁移待核对</h3>
                  {table(
                    ["单据", "需核对内容"],
                    (
                      rows("settings").find((s) => s.id === "migration-review")
                        ?.issues || []
                    ).map((i: any) => [i.id, i.reason]),
                  )}
                </section>
              )}
              {settingsTab === "rules" && (
                <section className="card section-gap">
                  <div className="card-head">
                    <h3>业务规则（当前配置）</h3>
                    {user.role === "owner" &&
                      btn("修改规则", () =>
                        openForm(
                          "业务规则",
                          Object.entries(
                            rows("settings").find((r) => r.id === "rules") ||
                              {},
                          )
                            .filter(([k]) => k !== "id")
                            .map(([key, value]) => ({
                              key,
                              label: ruleNames[key] || key,
                              type: "number",
                              value,
                            })),
                          "rules-save",
                        ),
                      )}
                  </div>
                  <div className="rule-grid">
                    {Object.entries(
                      rows("settings").find((r) => r.id === "rules") || {},
                    )
                      .filter(([k]) => k !== "id")
                      .map(([k, v]) => (
                        <div key={k}>
                          <small>{ruleNames[k] || k}</small>
                          <strong>{String(v)}</strong>
                        </div>
                      ))}
                  </div>
                </section>
              )}
              {settingsTab === "audit" && (
                <ParityTable
                  heads={["时间", "操作人", "操作", "对象"]}
                  rows={rows("audits")
                    .slice()
                    .reverse()
                    .map((a) => [a.at, a.actor, a.action, a.entity])}
                />
              )}
            </>
          )}
          {reference && (
            <div className="reference-banner">
              {T("原型参考库 · 演示日期", "Prototype reference · Demo date")}{" "}
              {reference} ·{" "}
              {T("与日常本地库隔离", "Separate from your local workspace")}
              {user.role === "owner" && (
                <button
                  className="btn compact"
                  onClick={() =>
                    setForm({
                      title: "恢复原型参考数据（仅隔离参考库）",
                      fields: [
                        {
                          key: "confirm",
                          label: "输入 RESET 确认清除本参考库的测试改动",
                        },
                      ],
                      submit: async (v) => {
                        if (v.confirm !== "RESET") throw Error("请输入 RESET");
                        await api("reference/reset", {});
                        await load();
                      },
                    })
                  }
                >
                  恢复参考数据
                </button>
              )}
            </div>
          )}
          <footer>
            VESTA TRADE WORKSPACE{" "}
            <span>
              {T(
                "本机工作空间 · 数据保存在 PostgreSQL",
                "Local workspace · Data stored in PostgreSQL",
              )}
            </span>
          </footer>
        </div>
      </main>
      {importKind && (
        <ImportModal
          en={en}
          kind={importKind}
          api={api}
          onClose={() => setImportKind(null)}
          onDone={async () => {
            await load();
            setNotice("导入完成，数据已写入数据库");
          }}
        />
      )}
      {form && (
        <FormModal
          en={en}
          form={form}
          products={rows("products")}
          rates={rows("rates")}
          orders={orderOptions}
          onClose={() => setForm(null)}
          onError={setError}
          onSuccess={() => {
            setForm(null);
          }}
        />
      )}
      {requestOpen && requestDraft && (
        <RequestDialog
          products={rows("products")}
          customers={rows("customers")}
          portal={!!portal}
          en={en}
          items={basket}
          setItems={(items) => {
            setBasket(items);
            setBasketUndo(null);
          }}
          draft={requestDraft}
          onChange={setRequestDraft}
          onClose={() => setRequestOpen(false)}
          onDiscard={() => {
            setBasket([]);
            setBasketUndo(null);
            setRequestDraft(null);
            setRequestOpen(false);
          }}
          submit={async (v) => {
            await run("inquiry-create", v);
            setBasket([]);
            setBasketUndo(null);
            setRequestDraft(null);
            setNotice(
              T(
                "采购需求已提交。可在“我的订单”的申请区查看，正式订单需确认已发布报价后生成。",
                "Purchase request submitted. Find it in My orders under Submitted requests. A formal order requires accepting a published quotation.",
              ),
            );
          }}
        />
      )}
      {entry && !portal && (
        <Dialog
          title={
            entry.mode === "quick"
              ? T("文字／语音快速录入", "Quick entry by text or voice")
              : T("新建跟进任务", "Create follow-up task")
          }
          onClose={() => setEntry(null)}
        >
          <TradeLanguage.Provider value={T}>
            {entryStaff ? (
              entry.mode === "quick" ? (
                <QuickEntry
                  data={{ ...data, tradeStaff: entryStaff }}
                  user={user}
                  run={runInline}
                  order={entry.order}
                />
              ) : (
                <NewTask
                  data={{ ...data, tradeStaff: entryStaff }}
                  user={user}
                  run={runInline}
                  customer={entry.customer}
                  onSaved={() => setEntry(null)}
                />
              )
            ) : entryLoadError ? (
              <p role="alert">
                {T("无法加载可选负责人。", "Could not load assignees.")}{" "}
                <button
                  className="btn"
                  onClick={() => setEntryRetry((v) => v + 1)}
                >
                  {T("重试", "Retry")}
                </button>
              </p>
            ) : (
              <p role="status">{T("正在加载…", "Loading…")}</p>
            )}
          </TradeLanguage.Provider>
        </Dialog>
      )}
      {printQuote && (
        <QuoteDocument
          q={printQuote}
          en={en}
          onClose={() => setPrintQuote(null)}
        />
      )}
      {aux && (
        <Dialog
          title={
            T("业务资料", "Business details") +
            " · " +
            (aux.row.name || aux.row.id)
          }
          onClose={() => setAux(null)}
          footer={
            aux.kind === "verify-receipt" ? (
              <button
                className="btn primary"
                disabled={busy}
                onClick={async () => {
                  try {
                    await run("receipt-verify", {
                      id: aux.row.id,
                      key: crypto.randomUUID(),
                    });
                    setAux(null);
                  } catch {}
                }}
              >
                确认核实到账并核销
              </button>
            ) : aux.kind === "accept" ? (
              <button
                className="btn primary"
                disabled={busy}
                onClick={async () => {
                  try {
                    await run("quote-accept", { id: aux.row.id });
                    setAux(null);
                    setDetail(null);
                    go("orders");
                  } catch {}
                }}
              >
                {T("确认接受并生成订单", "Confirm and create order")}
              </button>
            ) : aux.kind === "products" && portal ? (
              <button
                className="btn primary"
                onClick={() => {
                  inquiry(aux.row);
                  setAux(null);
                }}
              >
                {T("发起询价", "Request quotation")}
              </button>
            ) : aux.kind === "inquiries" &&
              sales &&
              aux.row.status === "new" ? (
              <button
                className="btn primary"
                onClick={() => {
                  quote(undefined, aux.row);
                  setAux(null);
                }}
              >
                创建报价
              </button>
            ) : undefined
          }
        >
          {aux.kind === "contracts" && (
            <>
              <h3>{T("合同版本", "Contract versions")}</h3>
              <ParityTable
                heads={[
                  T("版本", "Version"),
                  T("日期", "Date"),
                  T("状态", "Status"),
                  T("附件", "Attachment"),
                ]}
                rows={rows("contracts")
                  .filter(
                    (c) => (c.group || c.id) === (aux.row.group || aux.row.id),
                  )
                  .map((c) => [
                    "V" + c.version,
                    c.at,
                    badge(c.status),
                    c.bytes ? (
                      <a href={"/api/v1/contracts/" + c.id + "/download"}>
                        PDF
                      </a>
                    ) : (
                      "待补充"
                    ),
                  ])}
              />
            </>
          )}
          {aux.kind === "guide" ? (
            <>
              <h3>
                {T("当前任务", "Your current task")} ·{" "}
                {portal
                  ? portalTitles[page]?.[en ? 1 : 0]
                  : (navigation.find((n) => n[0] === page)?.[
                      en ? 2 : 1
                    ] as string)}
              </h3>
              <p>
                {portal
                  ? T(
                      "选品后加入需求清单；尚在比较方案时选“询价”，已有具体采购计划时选“订单申请”。两者都不是正式订单。关闭草稿可继续选品，刷新或退出会清空。",
                      "Add products to your basket. Choose Inquiry to compare pricing, or Order request when quantities and delivery needs are planned. Neither creates an order. Closing keeps your draft; refreshing or signing out clears it.",
                    )
                  : user.role === "sales"
                    ? T(
                        "从优先待办进入本人客户或单据，记录本次沟通与下次日期。询价受理后创建报价并提交审批；回款先登记线索，等待管理核实。",
                        "Open your customer or document from a priority task, record the conversation and next date. Prepare quotations from requests and submit for approval. Record payment leads for management to verify.",
                      )
                    : user.role === "manager"
                      ? T(
                          "处理待审批报价与团队跟进。订单满足预付款条件后释放生产，再按实际数量分批入库、发运和签收；回款核实由管理完成。",
                          "Review pending quotations and team follow-ups. Release eligible orders after the deposit requirement is met, then record production, shipments and delivery. Management verifies payments.",
                        )
                      : T(
                          "优先核对风险审批、预付款与尾款提醒。回款核实后才改变已收金额；审批须由非发起人完成，库存与订单状态由实际业务动作更新。",
                          "Review risk approvals, deposits and balance reminders. Only verified payments change received amounts. Approvals require a different reviewer; business actions update inventory and order states.",
                        )}
              </p>
              <p>
                {portal
                  ? T(
                      "报价页核对金额和付款条款后确认；订单页查看交付进度、已提交申请与相关文件。",
                      "Review amounts and payment terms on Quotations before accepting. Orders shows delivery progress, submitted requests and related files.",
                    )
                  : pageDescriptions[page] && !en
                    ? pageDescriptions[page]
                    : T(
                        "可从待办或记录详情进入下一步操作。",
                        "Use task links or record details to take the next action.",
                      )}
              </p>
              <details className="workflow-help">
                <summary>
                  {T("查看完整业务流程", "View the full workflow")}
                </summary>
                <h3>{T("从选品到交付", "From products to delivery")}</h3>
                <ol>
                  {[
                    T(
                      "客户选品并提交需求，销售集中受理。",
                      "Customers submit requests; sales receive them.",
                    ),
                    T(
                      "销售创建报价并提交独立审批，批准后发布。",
                      "Sales create quotations for independent approval and publication.",
                    ),
                    T(
                      "客户确认报价生成订单；管理核实预付款。",
                      "Customers accept quotations; management verifies deposits.",
                    ),
                    T(
                      "经理释放生产、分批入库发货并记录签收。",
                      "Managers release production, ship batches and record delivery.",
                    ),
                    T(
                      "管理核实回款；全部签收且结清后完成。",
                      "Management verifies payments; delivered and settled orders complete.",
                    ),
                    T(
                      "客户维护和单据跟进独立计时，待办可进入业务记录。",
                      "Customer maintenance and document follow-ups have independent schedules.",
                    ),
                  ].map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ol>
              </details>
            </>
          ) : aux.kind === "accept" ? (
            <>
              <p>
                {T(
                  "请核对金额和付款条款，确认后生成正式订单。",
                  "Review the amount and payment terms before creating an order.",
                )}
              </p>
              <KV
                items={[
                  [T("金额", "Amount"), money(aux.row.total, aux.row.currency)],
                  [T("预付款", "Deposit"), aux.row.depositPct + "%"],
                  [T("尾款到期", "Balance due"), aux.row.balanceDue],
                ]}
              />
            </>
          ) : aux.kind === "products" ? (
            <>
              <PricingNote product={aux.row} en={en} />
              <img
                className="detail-product-art"
                src={productImage(aux.row)}
                alt=""
              />
              <KV
                items={[
                  ["SKU", aux.row.sku],
                  [
                    T("规格", "Specifications"),
                    en ? aux.row.specEn || aux.row.spec : aux.row.spec,
                  ],
                  [T("计价单位", "Pricing unit"), productUnit(aux.row, en)],
                  [
                    T("起订量", "MOQ"),
                    `${aux.row.moq} ${productUnit(aux.row, en)}`,
                  ],
                  [
                    displayCurrency(en),
                    productPrice(aux.row, displayCurrency(en)) === null
                      ? T("暂无美元参考价", "USD price unavailable")
                      : money(
                          productPrice(aux.row, displayCurrency(en))!,
                          displayCurrency(en),
                        ),
                  ],
                  [
                    T("可用库存", "Available"),
                    String(aux.row.stock - aux.row.reserved),
                  ],
                  [T("交期（天）", "Lead days"), aux.row.lead],
                  ...(!portal && user.role === "owner"
                    ? [
                        [
                          "成本 CNY",
                          aux.row.cost == null
                            ? T("待核价", "Not set")
                            : money(aux.row.cost),
                        ] as [string, React.ReactNode],
                      ]
                    : []),
                ]}
              />
            </>
          ) : aux.kind === "inquiries" ? (
            <>
              <KV
                items={[
                  [
                    T("类型", "Type"),
                    aux.row.type === "order_request"
                      ? T("订单申请", "Order request")
                      : T("询价", "Inquiry"),
                  ],
                  [T("客户", "Customer"), customer(aux.row.customer)],
                  [T("币种", "Currency"), aux.row.currency],
                  [T("期望交期", "Delivery"), aux.row.eta],
                  [T("地址", "Address"), aux.row.address],
                  [T("状态", "Status"), badge(aux.row.status)],
                ]}
              />
              <ParityTable
                heads={[T("商品", "Product"), T("数量", "Quantity")]}
                rows={(
                  aux.row.items || [
                    { product: aux.row.product, qty: aux.row.qty },
                  ]
                ).map((i: any) => [
                  i.name ||
                    rows("products").find((p) => p.id === i.product)?.name,
                  i.qty,
                ])}
              />
              <p>{aux.row.note}</p>
              <p className="notice-box">
                {T(
                  "申请不是正式订单，确认已发布报价后转单。",
                  "Requests become orders only after accepting a published quotation.",
                )}
              </p>
            </>
          ) : (
            <>
              <KV
                items={Object.entries(aux.row)
                  .filter(
                    ([k, v]) =>
                      [
                        "name",
                        "order",
                        "version",
                        "status",
                        "valid",
                        "amount",
                        "currency",
                        "receivedAt",
                        "settlementRate",
                        "signedAt",
                        "verifiedBy",
                        "reversedBy",
                        "signedBy",
                        "reason",
                        "transaction",
                        "note",
                        "terms",
                      ].includes(k) && typeof v !== "object",
                  )
                  .map(([k, v]) => [
                    (
                      {
                        name: T("标题", "Title"),
                        order: T("订单", "Order"),
                        version: T("版本", "Version"),
                        status: T("状态", "Status"),
                        valid: T("有效期", "Valid until"),
                        amount: T("金额", "Amount"),
                        currency: T("币种", "Currency"),
                        receivedAt: T("实际收款日期", "Received on"),
                        settlementRate: T("实际结算汇率", "Settlement rate"),
                        signedAt: T("签署日期", "Signed on"),
                        verifiedBy: T("核实人", "Verified by"),
                        reversedBy: T("冲正人", "Reversed by"),
                        signedBy: T("签署登记人", "Recorded by"),
                        reason: T("冲正原因", "Reversal reason"),
                        transaction: T("银行流水号", "Transaction"),
                        note: T("备注", "Note"),
                        terms: T("条款", "Terms"),
                      } as Record<string, string>
                    )[k],
                    k === "status" ? badge(String(v)) : String(v),
                  ])}
              />
              {aux.kind === "receipts" &&
                table(
                  ["资金生效日期", "资金动作", "原币金额", "操作人", "原因"],
                  rows("cashEntries")
                    .filter((e) => e.receipt === aux.row.id)
                    .map((e) => [
                      e.effectiveDate || "待核对",
                      e.action === "receipt-verify" ? "核实到账" : "冲正",
                      money(e.amount, e.currency),
                      e.actor,
                      e.reason || "—",
                    ]),
                )}
              {aux.kind === "receipts" &&
                table(
                  ["核销日期", "订单", "核销/冲正", "操作人"],
                  rows("paymentEntries")
                    .filter((e) => e.receipt === aux.row.id)
                    .map((e) => [
                      e.at,
                      e.order,
                      money(e.amount, e.currency),
                      e.actor,
                    ]),
                )}
              {aux.row.allocations && (
                <ParityTable
                  heads={["订单", "分配金额"]}
                  rows={aux.row.allocations.map((a: any) => [
                    a.order,
                    money(a.amount, aux.row.currency),
                  ])}
                />
              )}
            </>
          )}
        </Dialog>
      )}
      {detail && (
        <div className="modal-backdrop">
          <section className="modal wide">
            <div className="modal-head">
              <div>
                <small>
                  {(detail.detailKind || page) === "quotes"
                    ? "QUOTATION"
                    : "SALES ORDER"}
                </small>
                <h2>
                  {(detail.detailKind || page) === "quotes"
                    ? T("报价详情", "Quotation details")
                    : T("订单详情", "Order details")}{" "}
                  · {detail.id}
                </h2>
              </div>
              <button
                className="icon-btn"
                aria-label={T("关闭", "Close")}
                onClick={closeDetail}
              >
                <X />
              </button>
            </div>
            {(detail.detailKind || page) === "orders" && (
              <RecordNavigation
                ids={detailIds.filter((id) =>
                  rows("orders").some((row) => row.id === id),
                )}
                current={detail.id}
                en={en}
                onSelect={(id) => {
                  const row = rows("orders").find((row) => row.id === id);
                  if (row) setDetail({ ...row, detailKind: "orders" });
                }}
              />
            )}
            <div className="modal-body">
              <TradeLanguage.Provider value={T}>
                {(detail.detailKind || page) === "quotes" &&
                  user.role === "owner" && (
                    <Pricing
                      key={detail.id + "/" + pricingReset}
                      quote={detail}
                      run={runInline}
                      onDirty={setPricingDirty}
                    />
                  )}
                {(detail.detailKind || page) === "orders" && !portal && (
                  <Identifiers key={detail.id} order={detail} run={runInline} />
                )}
              </TradeLanguage.Provider>
              <BusinessDetail
                record={detail}
                kind={detail.detailKind || page}
                data={data}
                portal={!!portal}
                en={en}
                role={user.role}
                onDeliver={(s) =>
                  openForm(
                    "登记签收 / Record delivery",
                    [
                      {
                        key: "deliveredAt",
                        label: "实际签收日期 / Delivered date",
                        type: "date",
                        value: today(),
                      },
                      {
                        key: "note",
                        label: "签收说明 / Note",
                        required: false,
                      },
                    ],
                    "shipment-deliver",
                    { id: s.id },
                  )
                }
              />
            </div>
            {pricingDirty && (
              <div className="modal-actions quote-pending">
                <small role="status">
                  {T(
                    "核价修改尚未采用。请先核对并采用，或放弃修改后继续处理报价。",
                    "Review and apply pricing, or discard the changes before editing or submitting this quote.",
                  )}
                </small>
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={() => setPricingReset((n) => n + 1)}
                >
                  {T("放弃本次核价修改", "Discard pricing changes")}
                </button>
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => {
                    const totals = document.getElementById(
                      "quote-review-totals",
                    );
                    if (totals) {
                      totals.closest("details")?.setAttribute("open", "");
                      totals.focus();
                      totals.scrollIntoView({ block: "center" });
                    }
                  }}
                >
                  {T("核对并采用", "Review pricing")}
                </button>
                {btn(T("关闭", "Close"), closeDetail)}
              </div>
            )}
            <div
              className="modal-actions"
              hidden={pricingDirty}
              inert={pricingDirty}
            >
              {!portal && (detail.detailKind || page) === "orders" && (
                <button
                  className="btn"
                  onClick={() => {
                    setEntry({ mode: "quick", order: detail });
                    setDetail(null);
                  }}
                >
                  {T("本单快速录入", "Quick entry for this order")}
                </button>
              )}
              {(detail.detailKind || page) === "quotes" &&
                sales &&
                detail.status === "draft" && (
                  <>
                    {btn("编辑草稿", () => quote(detail))}
                    {btn(
                      "提交审批",
                      () => perform("quote-submit", { id: detail.id }),
                      true,
                    )}
                  </>
                )}
              {(detail.detailKind || page) === "quotes" &&
                user.role === "owner" &&
                detail.status === "pending" &&
                btn("改派审批人", () =>
                  openForm(
                    "改派审批人",
                    [
                      {
                        key: "approver",
                        label: "替代审批人",
                        options: rows("users")
                          .filter(
                            (u) =>
                              u.active &&
                              u.role ===
                                rows("users").find(
                                  (a) => a.id === detail.approvers[detail.step],
                                )?.role &&
                              ![
                                detail.createdBy,
                                detail.submittedBy,
                                ...detail.approvers,
                              ].includes(u.id),
                          )
                          .map((u) => ({ value: u.id, label: u.name })),
                      },
                      { key: "reason", label: "改派原因" },
                    ],
                    "quote-reassign",
                    { id: detail.id },
                  ),
                )}
              {(detail?.detailKind || page) === "quotes" &&
                detail.status === "pending" &&
                detail.approvers?.[detail.step] === user.id && (
                  <>
                    {btn(
                      "审批通过",
                      () =>
                        openForm(
                          "审批通过 · " +
                            detail.id +
                            " · " +
                            money(detail.total, detail.currency),
                          [{ key: "note", label: "审批意见" }],
                          "quote-decide",
                          { id: detail.id, approve: true },
                        ),
                      true,
                    )}
                    {btn("退回修改", () =>
                      openForm(
                        "退回报价",
                        [{ key: "note", label: "退回原因" }],
                        "quote-decide",
                        { id: detail.id, approve: false },
                      ),
                    )}
                  </>
                )}
              {(detail?.detailKind || page) === "quotes" &&
                sales &&
                detail.status === "approved" &&
                !detail.published &&
                btn(
                  "发布给客户",
                  () => perform("quote-publish", { id: detail.id }),
                  true,
                )}
              {(detail?.detailKind || page) === "quotes" &&
                sales &&
                ["rejected", "approved"].includes(detail.status) &&
                btn("创建修订版本", () => quote(detail))}
              {(detail?.detailKind || page) === "quotes" &&
                portal &&
                detail.status === "approved" &&
                detail.published &&
                detail.valid >= today() &&
                btn(
                  T("接受报价并生成订单", "Accept and create order"),
                  () => setAux({ kind: "accept", row: detail }),
                  true,
                )}
              {(detail?.detailKind || page) === "quotes" &&
                ["approved", "accepted"].includes(detail.status) &&
                btn(T("正式报价 / PDF", "Quotation / PDF"), () =>
                  setPrintQuote(detail),
                )}
              {(detail.detailKind || page) === "quotes" &&
                ["approved", "accepted"].includes(detail.status) && (
                  <a
                    className="btn"
                    href={"/api/v1/quotes/" + detail.id + "/items.csv"}
                  >
                    {T("商品明细 CSV", "Item details CSV")}
                  </a>
                )}
              {(detail.detailKind || page) === "quotes" &&
                ["approved", "accepted"].includes(detail.status) && (
                  <a
                    className="btn"
                    href={
                      "/api/v1/quotes/" +
                      detail.id +
                      "/document.pdf?lang=" +
                      (en ? "en" : "zh")
                    }
                  >
                    {T("下载正式 PDF", "Download PDF")}
                  </a>
                )}
              {(detail.detailKind || page) === "orders" &&
                warehouse &&
                detail.status === "confirmed" && (
                  <>
                    {!detail.released ? (
                      btn(
                        "释放生产",
                        () => perform("order-release", { id: detail.id }),
                        true,
                      )
                    ) : (
                      <>
                        {["stock-reserve", "stock-release"].map((action) => (
                          <React.Fragment key={action}>
                            {btn(
                              action === "stock-reserve"
                                ? "分配现货"
                                : "释放现货",
                              () =>
                                openForm(
                                  action === "stock-reserve"
                                    ? "分配现货"
                                    : "释放现货",
                                  [
                                    {
                                      key: "product",
                                      label: "商品",
                                      options: detail.items.map((i: any) => ({
                                        value: i.product,
                                        label: i.sku,
                                      })),
                                    },
                                    {
                                      key: "qty",
                                      label: "数量",
                                      type: "number",
                                      value: 1,
                                    },
                                  ],
                                  action,
                                  { id: detail.id, key: crypto.randomUUID() },
                                ),
                            )}
                          </React.Fragment>
                        ))}
                        {detail.items.some(
                          (i: any) =>
                            i.produced + (i.reservedStock || 0) < i.qty,
                        ) && btn("分批生产入库", () => batch(detail, false))}
                        {detail.items.some(
                          (i: any) =>
                            i.shipped < i.produced + (i.reservedStock || 0),
                        ) && btn("分批发运", () => batch(detail, true), true)}
                      </>
                    )}
                  </>
                )}
              {(detail?.detailKind || page) === "orders" &&
                (sales || finance) &&
                detail.total > detail.paid &&
                detail.status !== "cancelled" &&
                btn("登记回款", () => receipt(detail), true)}
              {sales &&
                ["confirmed", "draft", "pending", "approved"].includes(
                  detail.status,
                ) &&
                btn("记录跟进", () =>
                  follow(detail, detail.detailKind || page),
                )}
              {(detail?.detailKind || page) === "quotes" &&
                sales &&
                detail.status !== "accepted" &&
                btn("作废报价", () =>
                  openForm(
                    "作废报价",
                    [{ key: "reason", label: "作废原因" }],
                    "quote-void",
                    { id: detail.id },
                  ),
                )}
              {(detail?.detailKind || page) === "orders" &&
                ["owner", "manager"].includes(user.role) &&
                detail.status === "confirmed" &&
                detail.items.some(
                  (i: any) => i.qty > i.produced + (i.reservedStock || 0),
                ) && (
                  <details className="more-actions">
                    <summary className="btn">
                      {T("更多操作", "More actions")}
                    </summary>
                    <div>
                      {(detail?.detailKind || page) === "orders" &&
                        ["owner", "manager"].includes(user.role) &&
                        detail.status === "confirmed" &&
                        !detail.paid &&
                        detail.items.every((i: any) => !i.produced) &&
                        btn("取消未履约订单", () =>
                          openForm(
                            "取消订单",
                            [{ key: "reason", label: "取消原因" }],
                            "order-cancel",
                            { id: detail.id },
                          ),
                        )}
                      {(detail?.detailKind || page) === "orders" &&
                        ["owner", "manager"].includes(user.role) &&
                        detail.status === "confirmed" &&
                        detail.items.some(
                          (i: any) =>
                            i.qty > i.produced + (i.reservedStock || 0),
                        ) &&
                        btn("取消部分未生产数量", () =>
                          openForm(
                            "取消剩余数量",
                            [
                              {
                                key: "product",
                                label: "商品",
                                options: detail.items
                                  .filter(
                                    (i: any) =>
                                      i.qty >
                                      i.produced + (i.reservedStock || 0),
                                  )
                                  .map((i: any) => ({
                                    value: i.product,
                                    label: `${i.sku} · 可取消 ${i.qty - i.produced - (i.reservedStock || 0)}`,
                                  })),
                              },
                              {
                                key: "qty",
                                label: "取消数量",
                                type: "number",
                                value: 1,
                              },
                              { key: "reason", label: "客户沟通依据 / 原因" },
                            ],
                            "order-cancel-remainder",
                            { id: detail.id, key: crypto.randomUUID() },
                          ),
                        )}
                    </div>
                  </details>
                )}
              {btn(T("关闭", "Close"), closeDetail)}
            </div>
          </section>
        </div>
      )}
    </div>
  );
  return (
    <RecordsLanguage.Provider value={en}>{workspace}</RecordsLanguage.Provider>
  );
}
function ContractUpload({
  en,
  orders,
  contracts,
  send,
  onError,
}: {
  en: boolean;
  orders: { value: string; label: string }[];
  contracts: Row[];
  send: (v: any) => Promise<void>;
  onError: (v: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="upload-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const v = new FormData(e.currentTarget),
          file = v.get("file") as File;
        if (!file.size || file.size > 5 * 1024 * 1024) {
          onError("请选择 5MB 内 PDF");
          return;
        }
        setBusy(true);
        try {
          const reader = new FileReader();
          const content = await new Promise<string>((resolve, reject) => {
            reader.onload = () => resolve(String(reader.result).split(",")[1]);
            reader.onerror = reject;
            reader.readAsDataURL(file);
          });
          await send({
            order: v.get("order"),
            contract: v.get("contract") || undefined,
            name: file.name,
            content,
            status: v.get("status"),
            signedAt: v.get("signedAt") || undefined,
          });
        } catch (e) {
          onError((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <select name="order" required aria-label="关联订单">
        {orders.map((o) => (
          <option value={o.value} key={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <select name="contract" aria-label="合同档案">
        <option value="">新建独立附件档案</option>
        {contracts
          .filter((c) => !c.bytes && c.status !== "signed")
          .map((c) => (
            <option key={c.id} value={c.id}>
              {c.order} · {c.name} V{c.version}
            </option>
          ))}
      </select>
      <label>
        实际签署日期（已签署必填）
        <input name="signedAt" type="date" />
      </label>
      <select name="status" aria-label="签署状态">
        <option value="draft">待签署</option>
        <option value="signed">已签署</option>
      </select>
      <label className="upload-file">
        {en ? "Contract PDF" : "合同 PDF 文件"}
        <input
          name="file"
          type="file"
          accept="application/pdf"
          required
          aria-describedby="contract-file-hint"
        />
        <small id="contract-file-hint">
          {en ? "PDF only, up to 5 MB." : "仅支持 PDF，最大 5 MB。"}
        </small>
      </label>
      <button className="btn primary" disabled={busy || !orders.length}>
        上传合同
      </button>
    </form>
  );
}

function ImportModal({
  en,
  kind,
  api,
  onClose,
  onDone,
}: {
  en: boolean;
  kind: string;
  api: (path: string, body?: any) => Promise<any>;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const [preview, setPreview] = useState<any>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <div className="modal-backdrop">
      <section className="modal wide">
        <div className="modal-head">
          <h2>
            {
              {
                products: "产品",
                customers: "客户",
                orders: "历史订单",
                openingAR: "期初应收",
                openingStock: "期初库存",
              }[kind]
            }{" "}
            CSV 导入
          </h2>
          <button
            className="icon-btn"
            aria-label={en ? "Close" : "关闭"}
            onClick={onClose}
          >
            <X />
          </button>
        </div>
        <div className="modal-body">
          <div className="notice-box">
            先下载模板填写业务记录，再预检。每批最多 500
            行，仅新增；已存在的编号不会被覆盖。产品成本需管理人员在导入后单独核定。
          </div>
          <div className="upload-form">
            <a className="btn" href={"/api/v1/templates/" + kind}>
              下载模板
            </a>
            {kind === "products" && (
              <button
                className="btn"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    setPreview(
                      await api("imports/products/preview", {
                        content:
                          "sku,name,en,category,moq,price,usd,lead\nDEMO-PREVIEW-A,预检样例,Preview,gifts,100,48,6.8,15\nDEMO-PREVIEW-B,错误MOQ,Invalid MOQ,gifts,0,48,6.8,15\nDEMO-PREVIEW-A,重复编号,Duplicate,gifts,100,48,6.8,15",
                      }),
                    );
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                查看预检样例
              </button>
            )}
            <input
              aria-label="选择 CSV 文件"
              type="file"
              accept=".csv,text/csv"
              disabled={busy}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setError("");
                setPreview(null);
                if (file.size > 1024 * 1024) {
                  setError("文件不得超过 1MB");
                  return;
                }
                setBusy(true);
                try {
                  setPreview(
                    await api("imports/" + kind + "/preview", {
                      content: await file.text(),
                    }),
                  );
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            />
          </div>
          {preview && (
            <>
              <p className="section-gap">
                {preview.count} 行 ·{" "}
                {preview.status === "committed"
                  ? "此文件已成功导入，不会重复新增"
                  : "预检完成"}
              </p>
              <div className="table-scroll section-gap">
                <table>
                  <thead>
                    <tr>
                      <th>文件行号</th>
                      <th>结果</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((r: any) => (
                      <tr key={r.line}>
                        <td>{r.line}</td>
                        <td>
                          {r.errors.length
                            ? r.errors
                                .map((e: any) => `${e.column}: ${e.message}`)
                                .join("；")
                            : "可导入"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {error && <div className="alert error section-gap">{error}</div>}
        </div>
        <div className="modal-actions">
          <button className="btn" onClick={onClose}>
            关闭
          </button>
          <button
            className="btn primary"
            disabled={
              busy ||
              !preview ||
              preview.status === "committed" ||
              preview.rows.some((r: any) => r.errors.length)
            }
            onClick={async () => {
              setBusy(true);
              try {
                await api("imports/" + preview.id + "/commit", {});
                setPreview({ ...preview, status: "committed" });
                await onDone();
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            确认导入
          </button>
        </div>
      </section>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
