import Decimal from "decimal.js";
import { WorkspaceNavigation } from "./workspace-navigation";

import { useRequestDraft } from "./request-draft";
import { workItems } from "./work-items";
import FormModal from "./form-loader";
import { Login } from "./login";
import type { Form, Field } from "./form-types";
import {
  TodayRate,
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
import {
  businessDay,
  businessNow,
  displayTime,
  setReferenceDate,
} from "./clock";
import {
  BusinessDetail,
  QuoteDocument,
  RequestDialog,
  Dialog,
  Table as ParityTable,
  KV,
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
const pageDescriptions: Record<string, string> = {
  dashboard: "订单、交付、回款与待办，掌握当前业务进展。",
  customers: "一客一档，把每次沟通、历史订单和维护计划沉淀在一起。",
  products: "共享产品资料、销售价与交期；成本仅对管理角色开放。",
  inquiries: "受理采购需求，按申请中的客户和商品创建报价。",
  quotes: "草稿 → 提交审批 → 版本冻结 → 对客发布。正式报价始终有据可查。",
  orders: "从预付款到生产、分批发货与签收，履约和资金状态独立记录。",
  receipts: "到账线索、管理核实与订单核销分开记录，按原币追踪每一笔收款。",
  inventory:
    "库存 = 期初 + 入库 − 出库；经理登记生产、出库与调整申请，管理审批调整。",
  contracts: "以订单归档合同与版本，授权查看和下载。",
  notifications: "客户维护、报价审批、订单交付与尾款提醒；已读不等于完成跟进。",
  mails: "查看提醒、账号邮件、投递结果与重试状态。",
  audits: "追溯每次业务操作的时间、操作者和关联对象。",
  settings: "管理、经理、销售、客户四类角色，各司其职，独立审批。",
};
const englishDescriptions: Record<string, string> = {
  dashboard:
    "Review your next actions, then track orders, deliveries and payments.",
  customers: "Review account contacts, follow-ups and order history.",
  products: "Review specifications, selling prices and lead times.",
  inquiries: "Review purchase requests and prepare linked quotations.",
  quotes: "Prepare, submit and publish versioned quotations.",
  orders: "Track delivery progress and payment status for each order.",
  receipts:
    "Verify payment leads and reconcile allocations in the original currency.",
  inventory: "Review stock on hand, reservations, adjustments and movements.",
  contracts: "Find contract versions and signatures by order.",
  settings: "Review account roles, responsibilities and data access.",
  mails: "Check delivery status and investigate failed notifications.",
  audits: "Trace business actions by date, actor and record.",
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
  quotes: ["询价与报价", "Requests & quotations"],
  orders: ["我的订单", "My orders"],
  contracts: ["我的合同", "My contracts"],
  notifications: ["消息中心", "Notifications"],
  profile: ["公司资料", "Company profile"],
};
import { TradeLanguage, errorText, type TradeError } from "./trade-language";
import { Pricing, Identifiers } from "./trade-forms";
import { Finance } from "./trade-finance";
const AuditLog = React.lazy(async () => ({
  default: (await import("./system-pages")).AuditLog,
}));
const MailLog = React.lazy(async () => ({
  default: (await import("./system-pages")).MailLog,
}));
const DataOperations = React.lazy(async () => ({
  default: (await import("./system-pages")).DataOperations,
}));
const GlobalSearch = React.lazy(async () => ({
  default: (await import("./system-pages")).GlobalSearch,
}));
const Grants = React.lazy(async () => ({
  default: (await import("./member-access")).Grants,
}));
import { NewTask, QuickEntry, TaskPanel } from "./tasks";
const Inventory = React.lazy(async () => ({
  default: (await import("./inventory")).Inventory,
}));
const Commissions = React.lazy(async () => ({
  default: (await import("./commissions")).Commissions,
}));
import {
  ProductCatalogue,
  ProductInfo,
  StaffCatalogue,
  productImage,
  categoryLabel,
} from "./product-catalogue";
const navigation = [
  ["dashboard", "经营总览", "Overview", LayoutDashboard],
  ["customers", "客户管理", "Customers", Users],
  ["products", "产品与价格", "Products", Package],
  ["quotes", "询价与报价", "Requests & quotations", FileText],
  ["orders", "订单履约", "Orders", Truck],
  ["receipts", "客户回款", "Payments", Wallet],
  ["commissions", "销售提成", "Sales commissions", Percent],
  ["finance", "供应商应付", "Supplier payables", ReceiptText],
  ["freight", "海运费", "Ocean freight", Ship],
  ["inventory", "库存台账", "Inventory", Layers],
  ["contracts", "合同档案", "Contracts", FileText],
  ["notifications", "我的待办", "My tasks", Bell],
  ["mails", "系统通知日志", "Notification log", Mail],
  ["audits", "操作审计", "Audit trail", Activity],
  ["data", "数据导入导出", "Data import & export", Download],
  ["search", "全局搜索", "Global search", Search],
  ["rules", "提醒规则", "Reminder rules", Bell],
  ["profile", "公司资料", "Company profile", Users],
  ["settings", "账号与权限", "Accounts & access", Settings],
] as const;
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
    [portalQuoteTab, setPortalQuoteTab] = useState("quotes"),
    [selectedCurrency, setSelectedCurrency] = useState<string | null>(null),
    [basketUndo, setBasketUndo] = useState<any[] | null>(null),
    [aux, setAux] = useState<{ kind: string; row: Row } | null>(null),
    [printQuote, setPrintQuote] = useState<Row | null>(null),
    [paymentTab, setPaymentTab] = useState("receivables"),
    [receivableView, setReceivableView] = useState("all"),
    [receiptView, setReceiptView] = useState("all"),
    [paymentCurrency, setPaymentCurrency] = useState("CNY"),
    [taskTab, setTaskTab] = useState("assigned"),
    [taskTarget, setTaskTarget] = useState(""),
    [adjustmentTarget, setAdjustmentTarget] = useState(false),
    [entry, setEntry] = useState<{
      mode: "task" | "quick";
      customer?: string;
      order?: Row;
    } | null>(null),
    [reference, setReference] = useState<string | null>(null);
  const {
    items: basket,
    setItems: setBasket,
    draft: requestDraft,
    setDraft: setRequestDraft,
    saved: requestSaved,
  } = useRequestDraft(user ?? undefined);
  const portalRequests =
    user?.role === "customer" &&
    page === "quotes" &&
    portalQuoteTab === "requests";
  const staffSalesDocuments =
    user?.role !== "customer" && (page === "inquiries" || page === "quotes");
  const navigationPage = staffSalesDocuments ? "quotes" : page;
  const lastStaffDocumentTab = useRef<"inquiries" | "quotes">("inquiries");
  const toolbarKind =
    page === "inventory" ? "products" : portalRequests ? "inquiries" : page;
  const catalogueCurrency =
    selectedCurrency ||
    (user?.role === "customer" ? data.customers?.[0]?.currency : null) ||
    "CNY";
  const [catalogueOpen, setCatalogueOpen] = useState(false);
  const searchTrigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!user || user.role === "customer" || catalogueOpen) return;
    const shortcut = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "k" &&
        !document.querySelector('[aria-modal="true"]')
      ) {
        event.preventDefault();
        searchTrigger.current?.click();
      }
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [user, catalogueOpen]);
  const catalogueTrigger = useRef<HTMLButtonElement>(null);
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
    setBasketUndo(null);
    setSelectedCurrency(null);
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
  const [serviceUnavailable, setServiceUnavailable] = useState(false);
  const [operating, setOperating] = useState(false);
  const [lastSync, setLastSync] = useState("");
  const healthRequest = useRef(0);
  async function checkHealth() {
    const request = ++healthRequest.current;
    try {
      const status = await api("health");
      if (request === healthRequest.current) {
        setConnected(true);
        setServiceUnavailable(false);
      }
      return status;
    } catch (error) {
      if (request === healthRequest.current) {
        setConnected(false);
        setServiceUnavailable(true);
      }
      throw error;
    }
  }
  const marketRequest = useRef(0);
  async function refreshReferenceRate() {
    if (!user) return;
    const request = ++marketRequest.current;
    const current = () =>
      request === marketRequest.current && user.csrf === activeSession.current;
    try {
      const rate = await api("reference-rate");
      if (current())
        setData((previous) => ({ ...previous, referenceRate: [rate] }));
    } catch {
      if (current())
        setData((previous) => ({
          ...previous,
          referenceRate: [
            { ...previous.referenceRate?.[0], updateFailed: true },
          ],
        }));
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
            "tasks",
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
      const [loaded] = await Promise.all([
        Promise.all(requests),
        refreshReferenceRate(),
      ]);
      const next = Object.fromEntries(loaded);

      if (current()) {
        setOperating(health.mode === "operations");
        setReferenceDate(health.referenceDate);
        setReference(health.referenceDate);
        setData((previous) => ({
          ...next,
          referenceRate: previous.referenceRate || [],
        }));
        if (portal) setError("");
        setDetail((previous) => {
          if (!previous?.id) return previous;
          const kind =
            previous.detailKind ||
            (String(previous.id).startsWith("QT-") ? "quotes" : "");
          if (kind !== "quotes" && kind !== "orders") return previous;
          const updated = next[kind]?.find((r: Row) => r.id === previous.id);
          return updated
            ? {
                ...updated,
                detailKind: kind,
                returnToOrder: previous.returnToOrder,
              }
            : null;
        });
        setLastSync(displayTime(new Date(), en));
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
    if (user && user.role !== "customer") {
      const routeCustomer = () => {
        if (/^#customers?$|^#customer\//.test(location.hash))
          setPage("customers");
      };
      routeCustomer();
      window.addEventListener("hashchange", routeCustomer);
      return () => window.removeEventListener("hashchange", routeCustomer);
    }
  }, [user]);
  useEffect(() => {
    if (!user || catalogueOpen) return;
    let active = true;
    const refreshProducts = async () => {
      void refreshReferenceRate();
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
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refreshProducts();
    }, 60000);
    window.addEventListener("focus", refreshProducts);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("focus", refreshProducts);
    };
  }, [user, lang, catalogueOpen]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(timer);
  }, [notice]);
  const section =
    [
      "settings",
      "notifications",
      "customers",
      "finance",
      "freight",
      "commissions",
    ].includes(page) && !portal
      ? page === "freight"
        ? "finance"
        : ["notifications", "customers"].includes(page)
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
    ) {
      setDetail(detail?.returnToOrder || null);
    }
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
    customer: o.customer,
    currency: o.currency,
    collectible: o.status === "confirmed" && o.total > o.paid,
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
        {
          key: "spec",
          label: T("对外规格", "Public specifications"),
          value: p?.spec || "",
          required: false,
        },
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
        {
          key: "internalNotes",
          label: T("内部来源备注", "Internal source notes"),
          value: p?.internalNotes || "",
          required: false,
        },
        {
          key: "termsConfirmed",
          label: T("起订量与交期", "MOQ and lead time"),
          value: p && p.termsConfirmed !== false ? "yes" : "no",
          options: [
            {
              value: "yes",
              label: T("已确认，可对客展示", "Confirmed for customers"),
            },
            {
              value: "no",
              label: T("待确认，对客显示询价确认", "Confirm on request"),
            },
          ],
        },
        { key: "category", label: "分类 / Category", value: p?.category },
        {
          key: "categoryEn",
          label: "English category",
          value: p?.categoryEn || "",
          required: false,
        },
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
          termsConfirmed: values.termsConfirmed === "yes",
          cost: values.cost === "" ? undefined : values.cost,
        }),
    });
  }
  function inquiry(p?: Row) {
    if (p && !basket.some((i) => i.product === p.id))
      setBasket([...basket, { product: p.id, qty: p.moq || 1 }]);
    else if (
      !portal &&
      !basket.length &&
      !requestDraft &&
      rows("products")[0]
    ) {
      const first = rows("products")[0];
      setBasket([{ product: first.id, qty: first.moq }]);
    }
    if (!requestDraft)
      setRequestDraft({
        customer: rows("customers")[0]?.id || "",
        currency: rows("customers")[0]?.currency || "CNY",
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
    if (!portal && n.kind === "tasks") {
      go("notifications");
      setTaskTab("assigned");
      setTaskTarget(n.entity);
      return;
    }
    if (!portal && n.kind === "adjustments") {
      go("inventory");
      setAdjustmentTarget(true);
      setQuery(n.product);
      setStatusFilter("all");
      return;
    }
    if (!portal && n.kind === "receipts") {
      const row = rows("receipts").find((r) => r.id === n.entity);
      if (row) {
        setAux({ kind: "verify-receipt", row });
        return;
      }
    }
    if (!portal && n.kind === "inquiries") {
      go("inquiries", "all");
      setQuery(n.entity);
      const row = rows("inquiries").find((i) => i.id === n.entity);
      if (row) setAux({ kind: "inquiries", row });
      return;
    }
    if (portal && n.kind === "inquiries") {
      const row = rows("inquiries").find((i) => i.id === n.entity);
      if (row) {
        go("quotes");
        setPortalQuoteTab("requests");
        setAux({ kind: "inquiries", row });
        return;
      }
    }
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
        if (portal) {
          go("profile");
          return;
        }
        location.hash = "#customer/" + encodeURIComponent(row.id);
      } else if (kind === "orders") openOrder(row);
      else {
        if (!portal) go("quotes", "all");
        setDetail({ ...row, detailKind: kind });
      }
      return;
    }
    setTaskTab("todo");
    go("notifications");
    setQuery(n.entity || "");
  }
  function quote(q?: Row, source?: Row, account?: Row) {
    const requestCustomer =
      source?.customer || (q?.inquiry ? q.customer : undefined);
    const referenceFx = rows("referenceRate")[0];
    const savedFx = q?.status === "draft" ? q.fx : undefined;
    const initialPrice = (productId: string) => {
      const product = rows("products").find((p) => p.id === productId);
      if (!product) return "";
      if (source?.currency !== "USD") return product.price;
      return referenceFx?.rate
        ? new Decimal(product.price)
            .div(referenceFx.rate)
            .toDecimalPlaces(2)
            .toNumber()
        : "";
    };
    window.scrollTo({ top: 0 });
    setDetail(null);
    setForm({
      title: T(
        q ? "编辑 / 修订报价" : "新建报价",
        q ? "Edit / revise quotation" : "New quotation",
      ),
      quote: true,
      referenceFx,
      savedFx,
      savedDraft: q?.status === "draft" ? q.id : undefined,
      sourceLabel: source?.id || q?.inquiry,
      items: q?.items ||
        source?.items?.map((i: any) => ({
          ...i,
          price: initialPrice(i.product),
        })) || [
          {
            product: source?.product || "",
            qty: source?.qty || "",
            price: source?.product ? initialPrice(source.product) : "",
          },
        ],
      fields: [
        {
          key: "customer",
          label: T("客户", "Customer"),
          options: requestCustomer
            ? customerOptions.filter((c) => c.value === requestCustomer)
            : [
                { value: "", label: T("选择客户", "Choose customer") },
                ...customerOptions,
              ],
          value: q?.customer || source?.customer || account?.id || "",
        },
        {
          key: "currency",
          label: T("币种", "Currency"),
          options: ["USD", "CNY"].map((v) => ({ value: v, label: v })),
          value: q?.currency || source?.currency || account?.currency || "CNY",
        },
        {
          key: "depositPct",
          label: T("预付款 %", "Deposit %"),
          type: "number",
          value: q?.depositPct ?? 30,
        },
        {
          key: "valid",
          label: T("有效期至", "Valid until"),
          type: "date",
          value: q?.valid || future(14),
        },
        {
          key: "eta",
          label: T("交期", "Delivery"),
          type: "date",
          value: q?.eta || source?.eta || future(),
        },
        {
          key: "balanceDue",
          label: T("尾款到期", "Balance due"),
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
          label: T("付款条款", "Payment terms"),
          value:
            q?.paymentTerms ??
            T(
              "预付款到账安排生产，余款于约定日期结清",
              "Production begins after the deposit is received. The balance is due on the agreed date.",
            ),
          required: false,
        },
        {
          key: "freight",
          label: T("运费", "Freight"),
          type: "number",
          value: q?.freight || 0,
        },
        {
          key: "fees",
          label: T("其他费用", "Other fees"),
          type: "number",
          value: q?.fees || 0,
        },
        {
          key: "discount",
          label: T("优惠金额", "Discount"),
          type: "number",
          value: q?.discount || 0,
        },
        {
          key: "taxNotes",
          label: T("税费说明", "Taxes"),
          value: q?.taxNotes || "",
          required: false,
        },
        {
          key: "terms",
          label: T("贸易条款", "Terms"),
          value: q?.terms || "FOB",
        },
        {
          key: "port",
          label: T("装运港", "Port"),
          value: q?.port || "Shanghai",
        },
        {
          key: "destination",
          label: T("目的地", "Destination"),
          value: q?.destination || source?.address || account?.address || "",
        },
        {
          key: "note",
          label: T("对客说明", "Notes"),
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
        }).then((saved) => {
          if (source || (page === "quotes" && q && q.status !== "draft")) {
            go("quotes", "all");
            setQuery(saved.inquiry || saved.id);
          }
          setNotice(
            T(
              `已保存报价草稿 ${saved.id}`,
              `Quotation draft ${saved.id} saved`,
            ),
          );
          return saved;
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
          label: T("付款客户", "Paying customer"),
          options: customerOptions,
          value: o?.customer,
        },
        {
          key: "currency",
          label: T("币种", "Currency"),
          options: ["USD", "CNY"].map((v) => ({ value: v, label: v })),
          value: o?.currency,
        },
        {
          key: "amount",
          label: T("金额", "Amount"),
          type: "number",
          value: o ? Math.max(0, o.total - o.paid) : 0,
        },
        {
          key: "receivedAt",
          label: T("实际收款日期", "Received date"),
          type: "date",
          value: today(),
        },
        {
          key: "settlementRate",
          label: T("实际结算汇率（如有）", "Settlement rate (if available)"),
          required: false,
          type: "number",
        },
        {
          key: "collectionKind",
          label: T("回款性质", "Payment type"),
          options: [
            { value: "deposit", label: T("定金", "Deposit") },
            { value: "balance", label: T("尾款", "Balance") },
          ],
          value: o?.paid ? "balance" : "deposit",
        },
        { key: "transaction", label: T("银行交易号", "Transaction ID") },
        { key: "note", label: T("说明", "Note"), type: "textarea" },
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
  function contractUpload(order?: Row) {
    return (
      <details className="contract-upload">
        <summary className="btn">
          {T("上传合同文件", "Upload contract file")}
        </summary>
        <ContractUpload
          en={en}
          orders={
            order
              ? orderOptions.filter((o) => o.value === order.id)
              : orderOptions
          }
          contracts={rows("contracts")}
          send={async (b) => {
            await api("contracts", b);
            await load();
            setNotice(T("合同已保存", "Contract saved"));
          }}
          onError={setError}
        />
      </details>
    );
  }
  function signContract(c: Row) {
    openForm(
      T("登记人工签署", "Record signature"),
      [
        {
          key: "signedAt",
          label: T("实际签署日期", "Date signed"),
          type: "date",
          value: today(),
        },
      ],
      "contract-sign",
      { id: c.id },
    );
  }
  function contract(c?: Row) {
    openForm(
      c
        ? T("创建合同新版本", "New contract version")
        : T("创建合同档案", "Create contract record"),
      [
        {
          key: "order",
          label: "关联订单",
          options: c ? [{ value: c.order, label: c.order }] : orderOptions,
          value: c?.order,
        },
        {
          key: "name",
          label: T("合同标题", "Contract title"),
          value: c?.name || "采购合同",
        },
        {
          key: "valid",
          label: T("有效期", "Valid until"),
          type: "date",
          value: c?.valid || future(90),
        },
        {
          key: "terms",
          label: T("合同条款 / 说明", "Contract terms / Notes"),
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
              : ["settings", "rules", "data"].includes(id)
                ? ["owner", "manager"].includes(user?.role || "")
                : id !== "profile";
  const savedListViews = useRef<
    Record<string, { query: string; filter: string }>
  >({});
  const go = (id: string, filter?: string) => {
    if (location.hash.startsWith("#customer")) {
      history.replaceState(null, "", location.pathname + location.search);
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    }
    if (form?.quote) setForm(null);
    setFinanceTarget(null);
    setTaskTarget("");
    setAdjustmentTarget(false);
    window.scrollTo({ top: 0 });
    setSummaryDetail(null);
    if (!portal) savedListViews.current[page] = { query, filter: statusFilter };
    const previous =
      !portal && filter === undefined ? savedListViews.current[id] : undefined;
    if (!portal && (id === "inquiries" || id === "quotes"))
      lastStaffDocumentTab.current = id;
    setPage(id);
    if (portal && id === "quotes") setPortalQuoteTab("quotes");
    setQuery(previous?.query || "");
    if (id === "notifications" && filter === "todo") setTaskTab("todo");
    setStatusFilter(
      (filter === "todo" ? "all" : filter) || previous?.filter || "all",
    );
    setDetail(null);
    setMobile(false);
  };
  const allocationTotal = (r: Row) =>
    (r.allocations || []).reduce(
      (sum: number, a: { amount: number }) => sum + Number(a.amount),
      0,
    );
  const unallocated = (r: Row) =>
    Math.round((r.amount - allocationTotal(r)) * 100) / 100;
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
          (kind === "quotes" &&
            statusFilter === "awaiting_publication" &&
            r.status === "approved" &&
            !r.published) ||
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
        heads: [T("记录", "Record"), T("状态 / 资料", "Status / Details")],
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
  const actionable = user && !portal ? workItems(data, user, en, today()) : [];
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
      numberCard(
        T("全部询价", "Purchase requests"),
        rows("inquiries"),
        T("当前授权范围", "In your scope"),
      ),
      numberCard(
        T("待受理", "Awaiting review"),
        rows("inquiries").filter((r) => r.status === "new"),
        T("等待创建报价", "Ready to quote"),
      ),
      numberCard(
        T("已报价 / 转订单", "Quoted / ordered"),
        rows("inquiries").filter((r) =>
          ["quoted", "ordered"].includes(r.status),
        ),
        T("已有后续业务", "Linked to a quotation or order"),
      ),
    ],
    quotes: [
      numberCard(
        T("待发布", "Awaiting publication"),
        rows("quotes").filter((r) => r.status === "approved" && !r.published),
        T("已批准，等待对客发布", "Approved, ready to publish"),
      ),
      numberCard(
        T("待审批", "Awaiting approval"),
        rows("quotes").filter((r) => r.status === "pending"),
        T("独立审批", "Awaiting independent review"),
      ),
      numberCard(
        T("客户已接受", "Accepted quotations"),
        rows("quotes").filter((r) => r.status === "accepted"),
        T("已确认转单", "Converted to orders"),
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
      numberCard(
        T("库存商品", "Stocked products"),
        stock,
        T("单仓成品库存 SKU", "Finished-goods SKUs"),
        "sku",
      ),
      {
        label: T("实物 / 预留", "On hand / reserved"),
        hint: T("按商品计价单位分别统计", "Totals by product unit"),
        value:
          (quantitySummary(
            stock.map((p) => ({ ...p, qty: p.stock })),
            en,
          ) || "0") +
          " / " +
          (quantitySummary(
            stock.map((p) => ({ ...p, qty: p.reserved })),
            en,
          ) || "0"),
        onClick: () =>
          setSummaryDetail({
            page,
            label: T("库存数量", "Stock quantities"),
            heads: [
              "SKU",
              T("实物", "On hand"),
              T("预留", "Reserved"),
              T("可用", "Available"),
            ],
            cells: stock.map((r) => [
              r.sku,
              `${r.stock} ${productUnit(r, en)}`,
              `${r.reserved} ${productUnit(r, en)}`,
              `${r.stock - r.reserved} ${productUnit(r, en)}`,
            ]),
          }),
      },
      numberCard(
        T("低库存商品", "Low-stock products"),
        stock.filter((p) => p.stock - p.reserved < (p.safe || 0)),
        T("可用库存低于安全库存", "Available quantity is below safety stock"),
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
      numberCard("待处理", actionable, "本人可处理的业务事项", "title"),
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
  if (catalogueOpen && user && !portal)
    return (
      <StaffCatalogue
        en={en}
        read={() => api("portal-catalogue")}
        close={() => {
          setCatalogueOpen(false);
          requestAnimationFrame(() => catalogueTrigger.current?.focus());
        }}
      />
    );
  const pageLabel = (id: string, zh: string, english: string) => {
    if (id === "settings" && user?.role === "manager")
      return T("权限说明", "Access guide");
    if (id === "rules" && user?.role === "manager")
      return T("提醒规则说明", "Reminder rules");
    if (id === "commissions" && user?.role === "sales")
      return T("我的销售业绩", "My sales performance");
    return T(zh, english);
  };
  const title = navigation.find((n) => n[0] === navigationPage);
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
      key={JSON.stringify([page, query, statusFilter])}
      paginate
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
                    "接受已发布报价后生成正式订单。可在「询价与报价」查看采购需求。",
                    "Accept a published quotation to create an order. Track purchase requests in Requests & quotations.",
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
          {portal
            ? T("客户门户", "CUSTOMER PORTAL")
            : T("业务导航", "BUSINESS OPERATIONS")}
        </div>
        <nav
          id="workspace-navigation"
          aria-label={T("主导航", "Main navigation")}
        >
          {portal ? (
            navigation
              .filter(([id]) => allowed(id))
              .map(([id, , , Icon]) => (
                <button
                  key={id}
                  className={
                    "nav-item" +
                    (page === id || (id === "orders" && page === "contracts")
                      ? " active"
                      : "")
                  }
                  aria-current={
                    page === id || (id === "orders" && page === "contracts")
                      ? "page"
                      : undefined
                  }
                  onClick={() => go(id)}
                >
                  <Icon size={18} />
                  <span>{T(...portalTitles[id])}</span>
                </button>
              ))
          ) : (
            <WorkspaceNavigation
              userId={user.id}
              page={navigationPage}
              en={en}
              onGo={(id) =>
                go(id === "quotes" ? lastStaffDocumentTab.current : id)
              }
              links={navigation
                .filter(([id]) => allowed(id))
                .map(([id, zh, eng, icon]) => ({
                  id,
                  label: pageLabel(id, zh, eng),
                  icon,
                }))}
            />
          )}
        </nav>
        <div className="side-foot">
          {!portal && (
            <div className="local-label">
              <span />
              {operating ? "VESTA CRM" : "LOCAL DEMO"}{" "}
              <small>
                {operating
                  ? T("本机运营", "Local operations")
                  : T("仅本地 · 虚构数据", "Local fictional data")}
              </small>
            </div>
          )}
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
            <span>
              {portal
                ? T("客户门户", "Customer portal")
                : T("工作台", "Workspace")}
            </span>
            <ChevronRight size={14} />
            <strong>
              {portal
                ? T(...portalTitles[page])
                : pageLabel(navigationPage, title?.[1] || "", title?.[2] || "")}
            </strong>
          </div>
          <TodayRate rate={data.referenceRate?.[0]} en={en} />
          <div className="top-actions">
            {!portal && (
              <button
                className="icon-btn"
                aria-label={T("查看我的待办", "Open my tasks")}
                onClick={() => go("notifications")}
              >
                <Bell size={17} />
              </button>
            )}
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
                  go("search");
                }}
              >
                <button
                  ref={searchTrigger}
                  className="btn compact"
                  aria-keyshortcuts="Control+k Meta+k"
                  title={T(
                    "全局搜索 (Ctrl / ⌘ + K)",
                    "Global search (Ctrl / ⌘ + K)",
                  )}
                >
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
            {!portal && (
              <button
                type="button"
                className="btn compact"
                ref={catalogueTrigger}
                onClick={() => {
                  setCatalogueOpen(true);
                  setMobile(false);
                  window.scrollTo({ top: 0 });
                }}
              >
                {T("客户门户", "Customer portal")}
              </button>
            )}
            {!portal && !connected && (
              <span className="connection" role="status">
                <i />
                {T("连接失败，上次同步 ", "Connection failed. Last sync ") +
                  (lastSync || "—")}
              </span>
            )}
            {portal && (
              <>
                {(basket.length > 0 || requestDraft) && (
                  <button className="btn compact" onClick={() => inquiry()}>
                    {T("需求清单", "Basket")} ({basket.length})
                  </button>
                )}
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
        {form?.quote && (
          <div className="content quote-workspace" id="quote-editor">
            <FormModal
              en={en}
              form={form}
              products={rows("products")}

              orders={orderOptions}
              onClose={() => setForm(null)}
              onError={setError}
              onSuccess={() => {
                setForm(null);
              }}
            />
          </div>
        )}
        <div
          className="content"
          id="workspace-content"
          tabIndex={-1}
          hidden={!!form?.quote}
        >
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
                    : pageLabel(
                        navigationPage,
                        title?.[1] || "",
                        title?.[2] || "",
                      )}
                </h1>
                {!portal &&
                  pageDescriptions[page] &&
                  englishDescriptions[page] && (
                    <p>
                      {T(pageDescriptions[page], englishDescriptions[page])}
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
                          setNotice(r.message || T("账号已创建", "Account created"));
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
                {page === "quotes" &&
                  sales &&
                  btn(T("+ 新建报价", "+ New quotation"), () => quote(), true)}
                {page === "receipts" &&
                  (sales || finance) &&
                  btn(
                    T("+ 提交回款线索", "+ Submit payment lead"),
                    () => receipt(),
                    true,
                  )}
              </div>
            </div>
          )}
          {portal && serviceUnavailable && (
            <div role="alert" className="alert error">
              {T(
                "暂时无法同步，请稍后点击刷新。",
                "Unable to sync. Use Refresh to try again.",
              )}
            </div>
          )}
          {error && !(portal && serviceUnavailable) && (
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
              tasks={actionable}
              role={user.role}
              data={data}
              en={en}
              onGo={go}
              onTask={openTask}
              onOrder={openOrder}
            />
          )}
          {staffSalesDocuments && (
            <div
              className="tabs"
              role="tablist"
              aria-label={T("询价与报价", "Requests & quotations")}
            >
              {(["inquiries", "quotes"] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  id={"sales-tab-" + id}
                  aria-controls="sales-document-list"
                  aria-selected={page === id}
                  tabIndex={page === id ? 0 : -1}
                  className={page === id ? "active" : ""}
                  onClick={() => {
                    if (page !== id) go(id);
                  }}
                  onKeyDown={(event) => {
                    if (
                      !["ArrowLeft", "ArrowRight", "Home", "End"].includes(
                        event.key,
                      )
                    )
                      return;
                    event.preventDefault();
                    const next =
                      event.key === "Home"
                        ? "inquiries"
                        : event.key === "End"
                          ? "quotes"
                          : id === "quotes"
                            ? "inquiries"
                            : "quotes";
                    if (next !== id) go(next);
                    document.getElementById("sales-tab-" + next)?.focus();
                  }}
                >
                  {id === "inquiries"
                    ? T("询价申请", "Purchase requests")
                    : T("报价管理", "Quotations")}
                </button>
              ))}
            </div>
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
          {portal && ["orders", "contracts"].includes(page) && (
            <div
              className="tabs"
              role="group"
              aria-label={T("订单视图", "Order views")}
            >
              {[
                ["orders", T("正式订单", "Formal orders")],
                ["contracts", T("合同档案", "Contracts")],
              ].map(([key, label]) => (
                <button
                  key={key}
                  className={page === key ? "active" : ""}
                  aria-pressed={page === key}
                  onClick={() => go(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {portal && page === "quotes" && (
            <div
              className="tabs"
              role="group"
              aria-label={T("需求与报价视图", "Request and quotation views")}
            >
              {[
                ["requests", T("我的需求", "My requests")],
                ["quotes", T("收到的报价", "Received quotations")],
              ].map(([key, label]) => (
                <button
                  key={key}
                  className={portalQuoteTab === key ? "active" : ""}
                  aria-pressed={portalQuoteTab === key}
                  onClick={() => {
                    setPortalQuoteTab(key);
                    setQuery("");
                    setStatusFilter("all");
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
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
              "search",
              "audits",
              "mails",
              "rules",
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
                  {page === "quotes" && !portal && (
                    <option value="awaiting_publication">
                      {T("待发布", "Awaiting publication")}
                    </option>
                  )}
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
                      rows(toolbarKind)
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
                              低库存: "Low stock",
                              正常: "Normal",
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
                  {filtered(toolbarKind).length}{" "}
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
                {user.role === "sales" &&
                  ["products", "orders"].includes(page) && (
                    <a className="btn" href={"/api/v1/templates/" + page}>
                      {T("CSV 字段模板", "CSV template")}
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
          {page === "products" && !portal && (
            <div className="staff-product-prices">
              <label>
                {T("参考币种", "Reference currency")}{" "}
                <select
                  value={catalogueCurrency}
                  onChange={(e) => setSelectedCurrency(e.target.value)}
                >
                  <option value="CNY">CNY</option>
                  <option value="USD">USD</option>
                </select>
              </label>
            </div>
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
                          (en && p.categoryEn) || categoryLabel(p.category, en),
                          en ? p.specEn || p.spec : p.spec,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </div>
                  </div>,
                  <>
                    {productPrice(p, catalogueCurrency) === null
                      ? T("暂无美元参考价", "USD price unavailable")
                      : money(
                          productPrice(p, catalogueCurrency)!,
                          catalogueCurrency,
                        )}
                    <small className="sub">{catalogueCurrency}</small>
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
            <ProductCatalogue
              en={en}
              currency={catalogueCurrency}
              setCurrency={setSelectedCurrency}
              products={rows("products")}
              busy={busy}
              onContact={() => go("profile")}
              onDetails={(p) => setAux({ kind: "products", row: p })}
              onAdd={(p) => {
                setBasketUndo(basket);
                setBasket(
                  basket.some((i) => i.product === p.id)
                    ? basket.map((i) =>
                        i.product === p.id
                          ? { ...i, qty: i.qty + (p.moq || 1) }
                          : i,
                      )
                    : [...basket, { product: p.id, qty: p.moq || 1 }],
                );
                setNotice(
                  en
                    ? `${p.en || p.name}: ${p.moq || 1} ${productUnit(p, en)} added to your request.`
                    : `${p.name}：已加入 ${p.moq || 1} ${productUnit(p)}，可在清单中调整数量。`,
                );
              }}
            />
          )}
          {portal &&
            page === "products" &&
            (basket.length > 0 || requestDraft) && (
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
          {page === "data" && !portal && allowed("data") && (
            <React.Suspense
              fallback={<p role="status">{T("正在加载…", "Loading…")}</p>}
            >
              <DataOperations
                en={en}
                role={user.role}
                onImport={setImportKind}
              />
            </React.Suspense>
          )}
          {page === "search" && !portal && (
            <React.Suspense
              fallback={<p role="status">{T("正在加载…", "Loading…")}</p>}
            >
              <GlobalSearch
                en={en}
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
                    location.hash = "#customer/" + encodeURIComponent(id);
                    return;
                  }
                  go(kind);
                  if (kind === "orders") openOrder(row);
                  else if (kind === "inquiries") setAux({ kind, row });
                  else setDetail({ ...row, detailKind: kind });
                }}
              />
            </React.Suspense>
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
          {page === "customers" && currentTrade && trade.error && tradeFeedback}
          {page === "customers" && (
            <Customers
              en={en}
              data={pageData || data}
              tasksReady={!!pageData}
              onRelated={(kind, row) =>
                kind === "quotes"
                  ? setDetail({ ...row, detailKind: kind })
                  : setAux({ kind, row })
              }
              onQuote={(c) => quote(undefined, undefined, c)}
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
          {page === "inquiries" && !portal && (
            <section
              className="card"
              role="tabpanel"
              id="sales-document-list"
              aria-labelledby="sales-tab-inquiries"
            >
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
                        {btn(T("创建报价", "Create quotation"), () =>
                          quote(undefined, i),
                        )}
                        {btn(T("关闭申请", "Close request"), () =>
                          openForm(
                            T("关闭申请", "Close request"),
                            [
                              {
                                key: "reason",
                                label: T("关闭原因", "Reason for closing"),
                              },
                            ],
                            "inquiry-close",
                            { id: i.id },
                          ),
                        )}
                      </>
                    ) : (
                      rows("quotes").some((q) => q.inquiry === i.id) &&
                      btn(T("查看关联报价", "View quotations"), () => {
                        go("quotes", "all");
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
                <React.Suspense fallback={tradeFeedback}>
                  <Commissions
                    openOrder={openOrder}
                    data={pageData}
                    run={runInline}
                    user={user}
                  />
                </React.Suspense>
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
          {page === "quotes" && (!portal || portalQuoteTab === "quotes") && (
            <section
              className="card"
              role={portal ? undefined : "tabpanel"}
              id={portal ? undefined : "sales-document-list"}
              aria-labelledby={portal ? undefined : "sales-tab-quotes"}
            >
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
                      {!portal &&
                        q.inquiry &&
                        rows("inquiries").some((i) => i.id === q.inquiry) && (
                          <button
                            type="button"
                            className="link"
                            onClick={() => {
                              go("inquiries", "all");
                              setQuery(q.inquiry);
                              setAux({
                                kind: "inquiries",
                                row: rows("inquiries").find(
                                  (i) => i.id === q.inquiry,
                                )!,
                              });
                            }}
                          >
                            {T("来源询价", "Source request")} {q.inquiry}
                          </button>
                        )}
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
                      {btn(T("查看详情", "View details"), () =>
                        setDetail({ ...q, detailKind: "quotes" }),
                      )}
                      {sales &&
                        q.status === "draft" &&
                        btn(T("编辑草稿", "Edit draft"), () => quote(q))}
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
          {page === "quotes" && portal && portalQuoteTab === "requests" && (
            <section className="card section-gap">
              <div className="card-head">
                <h3>{T("已提交的申请", "Submitted requests")}</h3>
                {btn(
                  T("选择产品", "Browse products"),
                  () => go("products"),
                  true,
                )}
              </div>
              <RecordsTable
                empty={
                  <EmptyState
                    filtered={Boolean(query || statusFilter !== "all")}
                    title={
                      query || statusFilter !== "all"
                        ? T("没有符合条件的申请", "No matching requests")
                        : T("还没有采购申请", "No requests yet")
                    }
                    description={
                      query || statusFilter !== "all"
                        ? T(
                            "调整关键词或状态后重试。",
                            "Try another search or status.",
                          )
                        : T(
                            "在产品目录选择商品，提交后可在这里跟踪销售处理进度。",
                            "Select products in the catalogue and follow your request here after submitting it.",
                          )
                    }
                  />
                }
                heads={[
                  T("申请编号", "Reference"),
                  T("类型", "Type"),
                  T("提交日期", "Submitted"),
                  T("状态", "Status"),
                  T("操作", "Action"),
                ]}
                rows={filtered("inquiries")
                  .slice()
                  .reverse()
                  .map((i) => [
                    i.id,
                    i.type === "order_request"
                      ? T("订单申请", "Order request")
                      : T("询价申请", "Inquiry"),
                    i.createdAt?.slice(0, 10) || "—",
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
                  ["receivables", T("订单应收", "Order receivables")],
                  ["ledger", T("回款流水", "Payment ledger")],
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
                  aria-label={T("回款视图", "Payment filter")}
                  value={paymentTab === "ledger" ? receiptView : receivableView}
                  onChange={(e) =>
                    paymentTab === "ledger"
                      ? setReceiptView(e.target.value)
                      : setReceivableView(e.target.value)
                  }
                >
                  <option value="all">{T("全部", "All")}</option>
                  {paymentTab === "ledger" ? (
                    <>
                      <option value="pending">
                        {T("待核实", "Pending verification")}
                      </option>
                      <option value="unallocated">
                        {T("已核实待分配", "Verified, still to allocate")}
                      </option>
                    </>
                  ) : (
                    <>
                      <option value="open">{T("未结清", "Outstanding")}</option>
                      <option value="overdue">{T("已逾期", "Overdue")}</option>
                    </>
                  )}
                </select>
                <select
                  aria-label={T("回款币种", "Currency")}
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
                      T("订单 / 客户", "Order / Customer"),
                      T("订单金额", "Order total"),
                      T("已核实", "Verified"),
                      T("余额", "Balance"),
                      T("尾款到期", "Balance due"),
                      T("操作", "Actions"),
                    ]}
                    rows={rows("orders")
                      .filter(
                        (o) =>
                          o.currency === paymentCurrency &&
                          o.status !== "cancelled" &&
                          (receivableView === "all" ||
                            (receivableView === "open"
                              ? o.paid < o.total
                              : duePayment(o))),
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
                          {o.balanceDue || T("待补充", "Not recorded")}
                        </span>,
                        o.total > o.paid &&
                          btn(T("提交回款线索", "Submit payment lead"), () =>
                            receipt(o),
                          ),
                      ])}
                  />
                </section>
              )}
            </>
          )}
          {page === "receipts" && paymentTab === "ledger" && (
            <section className="card">
              {table(
                [
                  T("交易号 / 单据", "Transaction / Receipt"),
                  T("客户", "Customer"),
                  T("金额", "Amount"),
                  T("拟分配 / 有效核销", "Proposed / Effective allocation"),
                  T("待分配余额", "Available to allocate"),
                  T("状态", "Status"),
                  T("操作", "Actions"),
                ],
                rows("receipts")
                  .filter(
                    (r) =>
                      r.currency === paymentCurrency &&
                      (receiptView === "all" ||
                        (receiptView === "unallocated"
                          ? r.status === "verified" && unallocated(r) > 0
                          : r.status === "pending")),
                  )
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
                    r.status === "reversed"
                      ? "—"
                      : (r.status === "pending"
                          ? T("拟分配 ", "Proposed ")
                          : T("已核销 ", "Allocated ")) +
                        money(allocationTotal(r), r.currency),
                    r.status === "verified"
                      ? money(unallocated(r), r.currency)
                      : "—",
                    badge(r.status),
                    <div className="actions">
                      {finance &&
                        r.status === "pending" &&
                        btn(
                          T("核实到账", "Verify receipt"),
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
                                  ? T("补分配", "Allocate")
                                  : T("部分冲销", "Release allocation"),
                                () =>
                                  openForm(
                                    action === "receipt-allocate"
                                      ? T("补分配", "Allocate")
                                      : T("部分冲销", "Release allocation"),
                                    [
                                      {
                                        key: "order",
                                        label: T("订单", "Order"),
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
                                        label: T("金额", "Amount"),
                                        type: "number",
                                      },
                                      ...(action === "receipt-unallocate"
                                        ? [
                                            {
                                              key: "reason",
                                              label: T(
                                                "冲销原因",
                                                "Reason for release",
                                              ),
                                            },
                                          ]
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
                        btn(T("冲正", "Reverse"), () =>
                          openForm(
                            T("回款冲正", "Reverse receipt"),
                            [
                              {
                                key: "reason",
                                label: T("冲正原因", "Reason for reversal"),
                              },
                            ],
                            "receipt-reverse",
                            { id: r.id, key: crypto.randomUUID() },
                          ),
                        )}
                    </div>,
                  ]),
              )}
            </section>
          )}
          {page === "inventory" && !portal && (
            <React.Suspense
              fallback={
                <p role="status">{T("正在加载库存…", "Loading inventory…")}</p>
              }
            >
              <Inventory
                initialView={adjustmentTarget ? "adjustments" : "stock"}
                products={rows("products")}
                visible={filtered("products")}
                ledger={rows("ledger")}
                adjustments={rows("adjustments")}
                busy={busy}
                role={user.role}
                en={en}
                onProduct={(p) => setAux({ kind: "products", row: p })}
                onRequest={(payload) => runInline("adjustment-create", payload)}
                onApprove={(id) => perform("adjustment-approve", { id })}
                filtered={Boolean(query.trim() || statusFilter !== "all")}
                onClear={() => {
                  setQuery("");
                  setStatusFilter("all");
                }}
              />
            </React.Suspense>
          )}
          {page === "contracts" && sales && (
            <div className="section-gap">
              {orderOptions.length ? (
                btn("+ 创建合同档案", () => contract(), true)
              ) : (
                <p>有了正式订单后，可在此建立合同档案。</p>
              )}
            </div>
          )}
          {page === "contracts" && (
            <>
              <div className="notice-box">
                {portal
                  ? T(
                      "查看订单合同的版本与签署状态，可下载已有附件。",
                      "Review contract versions and signing status, and download available files.",
                    )
                  : T(
                      "合同档案：仅上传 PDF，最大 5MB。签署状态是人工登记，不代表电子签章。",
                      "PDF archives only, up to 5MB. Signing status is recorded manually.",
                    )}
              </div>
              {sales && !!orderOptions.length && contractUpload()}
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
                        btn(T("登记签署", "Record signature"), () =>
                          signContract(c),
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
          {page === "notifications" && !portal && taskTab === "todo" && (
            <section className="card section-gap">
              <RecordsTable
                heads={[
                  T("下一步", "Next action"),
                  T("关联记录", "Record"),
                  T("期限", "Due date"),
                ]}
                rows={actionable.map((n) => [
                  <button className="link" onClick={() => openTask(n)}>
                    {n.title}
                  </button>,
                  notificationEntity(n, data, en),
                  n.due || "—",
                ])}
                empty={
                  <EmptyState
                    title={T(
                      "当前没有需要您处理的事项",
                      "You have no pending actions",
                    )}
                  />
                }
              />
            </section>
          )}
          {page === "notifications" && !portal && taskTab === "assigned" && (
            <TradeLanguage.Provider value={T}>
              {pageData ? (
                <TaskPanel
                  target={taskTarget}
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
          {page === "notifications" && (portal || taskTab === "history") && (
            <>
              <div className="notice-box">
                {portal
                  ? T(
                      "打开关联记录查看详情，已读消息可在历史中查阅。",
                      "Open the related record for details. Find past messages in history.",
                    )
                  : T(
                      "标记已读后仍可打开原记录继续跟进。",
                      "Open the linked record to follow up, including after marking a reminder as read.",
                    )}
              </div>
              {["owner", "manager"].includes(user.role) && (
                <div className="actions section-gap">
                  {btn(T("查看提醒规则", "View reminder rules"), () =>
                    go("rules"),
                  )}
                  {btn(T("立即扫描", "Scan reminders"), () =>
                    perform("scan", {}),
                  )}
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
                          {n.due ? displayTime(n.due, en) : ""} ·{" "}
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
          {page === "mails" && allowed("mails") && (
            <React.Suspense
              fallback={<p role="status">{T("正在加载…", "Loading…")}</p>}
            >
              <MailLog
                en={en}
                rows={rows("mails")}
                retry={
                  finance ? (id) => perform("mail-retry", { id }) : undefined
                }
              />
            </React.Suspense>
          )}
          {page === "audits" && allowed("audits") && (
            <React.Suspense
              fallback={<p role="status">{T("正在加载…", "Loading…")}</p>}
            >
              <AuditLog en={en} data={data} />
            </React.Suspense>
          )}
          {["settings", "rules"].includes(page) && allowed(page) && (
            <>
              {page === "settings" && (
                <>
                  {user.role === "owner" &&
                    (pageData ? (
                      <TradeLanguage.Provider value={T}>
                        <React.Suspense fallback={tradeFeedback}>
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
                        </React.Suspense>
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
                          "本团队负责客户及关联业务；不能查看成本或核实回款",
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
              {user.role === "owner" && page === "settings" && (
                <section className="card">
                  <h3>{T("系统状态", "System status")}</h3>
                  <p>
                    {connected
                      ? T("数据库已连接", "Database connected")
                      : T("连接失败", "Connection unavailable")}
                  </p>
                  <h3>{T("最近备份", "Latest backup")}</h3>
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
              {page === "rules" && (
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
            </>
          )}
          {reference && !portal && (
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
            {portal ? "VESTA" : "VESTA TRADE WORKSPACE"}{" "}
            {!portal && (
              <span>
                {T(
                  "本机工作空间 · 数据保存在 PostgreSQL",
                  "Local workspace · Data stored in PostgreSQL",
                )}
              </span>
            )}
          </footer>
        </div>
      </main>
      {form && !form.quote && (
        <FormModal
          en={en}
          form={form}
          products={rows("products")}

          orders={orderOptions}
          onClose={() => setForm(null)}
          onError={setError}
          onSuccess={() => {
            setForm(null);
          }}
        />
      )}
      {importKind && (
        <ImportModal
          en={en}
          kind={importKind}
          api={api}
          onClose={() => setImportKind(null)}
          onDone={async (count) => {
            await load();
            setNotice(
              T(
                "已成功导入 " + count + " 行。",
                "Imported " + count + " rows.",
              ),
            );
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
          catalogueCurrency={catalogueCurrency}
          saved={requestSaved}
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
            const created = await api("actions/inquiry-create", v);
            setData((previous) => ({
              ...previous,
              inquiries: [
                ...(previous.inquiries || []).filter(
                  (i) => i.id !== created.id,
                ),
                created,
              ],
            }));
            if (portal) {
              go("quotes");
              setPortalQuoteTab("requests");
            }
            void load().catch(() =>
              setError(
                T(
                  "申请已保存，暂时无法同步其他记录。请点击刷新。",
                  "Request saved. Use Refresh to sync the remaining records.",
                ),
              ),
            );
            setBasket([]);
            setBasketUndo(null);
            setRequestDraft(null);
            setNotice(
              T(
                `申请 ${created.id} 已提交，等待销售处理。确认已发布的报价后才生成正式订单。`,
                `Request ${created.id} submitted for sales review. Accept a published quotation to create a formal order.`,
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
                {T(
                  "确认核实到账并核销",
                  "Confirm receipt and apply allocations",
                )}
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
            ) : aux.kind === "products" && !portal ? (
              <button
                className="btn"
                onClick={() => {
                  setAux(null);
                  go("inventory");
                  setQuery(aux.row.sku);
                }}
              >
                {T("查看此 SKU 的库存记录", "View inventory for this SKU")}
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
                  : (title?.[en ? 2 : 1] as string)}
              </h3>
              <p>
                {portal
                  ? T(
                      "选品后加入需求清单；尚在比较方案时选“询价”，已有具体采购计划时选“订单申请”。两者都不是正式订单。草稿保存后，可在此浏览器登录同一账号继续。",
                      "Add products to your basket. Choose Inquiry to compare pricing, or Order request when quantities and delivery needs are planned. Neither creates an order. Resume a saved draft in this browser using the same account.",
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
                      "报价页核对金额和付款条款后确认；在我的需求中跟踪申请，订单页查看交付进度与合同。",
                      "Review amounts and payment terms on Quotations before accepting. See My requests for applications, and My orders for delivery progress and contracts.",
                    )
                  : pageDescriptions[page] && !en
                    ? pageDescriptions[page]
                    : T(
                        "可从待办或记录详情进入下一步操作。",
                        "Use task links or record details to take the next action.",
                      )}
              </p>
              {user.role === "sales" && (
                <details className="workflow-help">
                  <summary>{T("提醒规则", "Reminder rules")}</summary>
                  <KV
                    items={Object.entries(
                      rows("settings").find((r) => r.id === "rules") || {},
                    )
                      .filter(([k]) => k !== "id")
                      .map(([k, v]) => [ruleNames[k] || k, String(v)])}
                  />
                </details>
              )}
              {!portal && (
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
              )}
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
            <ProductInfo
              product={aux.row}
              en={en}
              currency={catalogueCurrency}
              showCost={!portal && user.role === "owner"}
            />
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
                  (en ? i.en || i.name : i.name) ||
                    rows("products").find((p) => p.id === i.product)?.name,
                  i.qty,
                ])}
              />
              <p>{aux.row.note}</p>
              {rows("quotes")
                .filter((q) => q.inquiry === aux.row.id)
                .map((q) => (
                  <button
                    key={q.id}
                    className="link"
                    onClick={() => {
                      go("quotes", "all");
                      if (!portal) setQuery(aux.row.id);
                      setAux(null);
                      setDetail({ ...q, detailKind: "quotes" });
                    }}
                  >
                    {T("查看关联报价", "View quotation")} {q.id}
                  </button>
                ))}
              {portal &&
                aux.row.order &&
                rows("orders").some((o) => o.id === aux.row.order) && (
                  <button
                    className="link"
                    onClick={() => {
                      go("orders");
                      openOrder(
                        rows("orders").find((o) => o.id === aux.row.order)!,
                      );
                      setAux(null);
                    }}
                  >
                    {T("查看正式订单", "View formal order")} {aux.row.order}
                  </button>
                )}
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
                  heads={[
                    "订单",
                    aux.row.status === "verified"
                      ? "有效核销金额"
                      : aux.row.status === "pending"
                        ? "拟分配金额"
                        : "冲正前分配金额",
                  ]}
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
                      referenceRate={data.referenceRate?.[0]?.rate}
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
                onRelated={(kind, row) => {
                  if (kind === "quotes") {
                    setDetail({
                      ...row,
                      detailKind: "quotes",
                      returnToOrder: detail,
                    });
                  } else setAux({ kind, row });
                }}
                contractActions={sales ? contractUpload(detail) : undefined}
                contractRowActions={
                  sales
                    ? (c) => (
                        <div className="actions">
                          {btn(T("新版本", "New version"), () => contract(c))}
                          {c.status === "draft" && c.bytes
                            ? btn(T("登记签署", "Record signature"), () =>
                                signContract(c),
                              )
                            : null}
                        </div>
                      )
                    : undefined
                }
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
                    href={
                      "/api/v1/quotes/" +
                      detail.id +
                      "/items.csv?lang=" +
                      (en ? "en" : "zh")
                    }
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
                btn(
                  T("提交回款线索", "Submit payment lead"),
                  () => receipt(detail),
                  true,
                )}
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
  const T = (zh: string, english: string) => (en ? english : zh);
  const [busy, setBusy] = useState(false);
  const [orderId, setOrderId] = useState(orders[0]?.value || "");
  return (
    <form
      className="upload-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const v = new FormData(e.currentTarget),
          file = v.get("file") as File;
        if (!file.size || file.size > 5 * 1024 * 1024) {
          onError(T("请选择 5MB 内 PDF", "Choose a PDF up to 5 MB"));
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
      <select
        name="order"
        required
        aria-label={T("关联订单", "Related order")}
        value={orderId}
        onChange={(e) => setOrderId(e.target.value)}
      >
        {orders.map((o) => (
          <option value={o.value} key={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <select
        key={orderId}
        name="contract"
        aria-label={T("合同档案", "Contract record")}
      >
        <option value="">{T("新建独立附件档案", "New document")}</option>
        {contracts
          .filter(
            (c) => c.order === orderId && !c.bytes && c.status !== "signed",
          )
          .map((c) => (
            <option key={c.id} value={c.id}>
              {c.order} · {c.name} V{c.version}
            </option>
          ))}
      </select>
      <label>
        {T(
          "实际签署日期（已签署必填）",
          "Date signed (required for signed contracts)",
        )}
        <input name="signedAt" type="date" />
      </label>
      <select name="status" aria-label={T("签署状态", "Signing status")}>
        <option value="draft">{T("待签署", "Awaiting signature")}</option>
        <option value="signed">{T("已签署", "Signed")}</option>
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
        {T("上传合同", "Upload contract")}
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
  onDone: (count: number) => Promise<void>;
}) {
  const [preview, setPreview] = useState<any>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const T = (zh: string, english: string) => (en ? english : zh);
  const failures =
    preview?.rows.filter((r: { errors: unknown[] }) => r.errors.length)
      .length || 0;
  return (
    <div className="modal-backdrop">
      <section className="modal wide">
        <div className="modal-head">
          <h2>
            {
              {
                products: T("产品", "Product"),
                customers: T("客户", "Customer"),
                orders: T("历史订单", "Historical order"),
                openingAR: T("期初应收", "Opening receivables"),
                openingStock: T("期初库存", "Opening stock"),
              }[kind]
            }{" "}
            {T("CSV 导入", "CSV import")}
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
            {T(
              "按模板填写业务记录，每批最多 500 行。预检通过后可确认导入新增记录。",
              "Use the CSV template for batches of up to 500 rows. Review the results before importing new records.",
            )}
          </div>
          <div className="upload-form">
            <a className="btn" href={"/api/v1/templates/" + kind}>
              {T("下载模板", "Download template")}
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
                {T("查看预检样例", "Preview sample")}
              </button>
            )}
            <input
              aria-label={T("选择 CSV 文件", "Choose CSV file")}
              type="file"
              accept=".csv,text/csv"
              disabled={busy}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setError("");
                setPreview(null);
                if (file.size > 1024 * 1024) {
                  setError(T("文件不得超过 1 MB。", "The file exceeds 1 MB."));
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
                {preview.status === "committed"
                  ? T(
                      "已成功导入 " + preview.count + " 行。",
                      "Imported " + preview.count + " rows.",
                    )
                  : T(
                      "可导入 " +
                        (preview.count - failures) +
                        " 行，需修正 " +
                        failures +
                        " 行。",
                      preview.count -
                        failures +
                        " valid rows, " +
                        failures +
                        " rows need correction.",
                    )}
              </p>
              <div className="table-scroll section-gap">
                <table>
                  <thead>
                    <tr>
                      <th>{T("文件行号", "CSV line")}</th>
                      <th>{T("结果", "Result")}</th>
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
                            : preview.status === "committed"
                              ? T("已导入", "Imported")
                              : T("可导入", "Valid")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {error && (
            <div role="alert" className="alert error section-gap">
              {error}
            </div>
          )}
        </div>
        <div className="modal-actions">
          <button className="btn" onClick={onClose}>
            {T("关闭", "Close")}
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
                await onDone(preview.count);
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            {T("确认导入", "Confirm import")}
          </button>
        </div>
      </section>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
