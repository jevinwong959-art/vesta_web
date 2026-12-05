import React, { useState } from "react";
import { Search } from "lucide-react";
import { EmptyState, RecordsTable } from "./records-table";

type Row = { id: string; [key: string]: any };
type Translator = (zh: string, en: string) => string;
const translate =
  (english: boolean): Translator =>
  (zh, en) =>
    english ? en : zh;
const titles: Record<string, [string, string]> = {
  products: ["商品", "Products"],
  customers: ["客户", "Customers"],
  inquiries: ["询价申请", "Purchase requests"],
  quotes: ["报价", "Quotations"],
  orders: ["订单", "Orders"],
  bills: ["供应商账单", "Supplier bills"],
  remittances: ["对外汇款", "Remittances"],
  freights: ["海运费", "Ocean freight"],
  freightPayments: ["海运付款", "Freight payments"],
  openingStock: ["期初库存", "Opening stock"],
  openingAR: ["期初应收", "Opening receivables"],
};
export function GlobalSearch({
  en,
  onOpen,
}: {
  en: boolean;
  onOpen: (kind: string, id: string) => void;
}) {
  const T = translate(en);
  const [query, setQuery] = useState(""),
    [results, setResults] = useState<Row[] | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <>
      <form
        className="crm-toolbar card"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!query.trim() || busy) return;
          setError("");
          setResults(null);
          setBusy(true);
          try {
            const res = await fetch(
              "/api/v1/search?q=" + encodeURIComponent(query.trim()),
            );
            const value = await res.json();
            if (!res.ok)
              throw Error(value.message || T("搜索失败", "Search failed"));
            setResults(value);
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Search size={18} />
        <input
          autoFocus
          required
          type="search"
          aria-label={T("全局搜索", "Global search")}
          placeholder={T(
            "客户、SKU、单据编号…",
            "Customer, SKU or document number…",
          )}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setResults(null);
          }}
          disabled={busy}
        />
        <button className="btn primary" disabled={busy || !query.trim()}>
          {busy ? T("搜索中…", "Searching…") : T("搜索", "Search")}
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {results?.length === 0 && (
        <EmptyState
          filtered
          title={T("没有匹配的记录", "No matching records")}
          description={T(
            "可更换名称或单据编号再试。",
            "Try another name or document number.",
          )}
        />
      )}
      {Object.entries(titles).map(([kind, title]) => {
        const group = results?.filter((r) => r.kind === kind);
        return group?.length ? (
          <section className="card section-gap" key={kind}>
            <h2>
              {T(...title)} · {group.length}
            </h2>
            <RecordsTable
              paginate
              heads={[
                T("名称 / 编号", "Name / number"),
                T("说明", "Description"),
                T("操作", "Action"),
              ]}
              rows={group.map((r) => [
                r.title,
                r.description || "—",
                <button className="btn" onClick={() => onOpen(r.kind, r.id)}>
                  {T("查看", "View")}
                </button>,
              ])}
            />
          </section>
        ) : null;
      })}
    </>
  );
}

export function DataOperations({
  en,
  role,
  onImport,
}: {
  en: boolean;
  role: string;
  onImport: (kind: string) => void;
}) {
  const T = translate(en);
  return (
    <div className="data-cards">
      {[
        "customers",
        "products",
        "orders",
        ...(role === "owner" ? ["openingStock", "openingAR"] : []),
      ].map((kind) => (
        <section className="card" key={kind}>
          <h2>{T(...titles[kind])}</h2>
          <div className="actions">
            {!kind.startsWith("opening") && (
              <a className="btn" href={"/api/v1/export/" + kind}>
                {T("导出 CSV", "Export CSV")}
              </a>
            )}
            <a className="btn" href={"/api/v1/templates/" + kind}>
              {T("字段模板", "CSV template")}
            </a>
            {(role === "owner" || ["customers", "products"].includes(kind)) && (
              <button className="btn" onClick={() => onImport(kind)}>
                {T("导入预检", "Preview import")}
              </button>
            )}
          </div>
          {kind === "orders" && role === "owner" && (
            <p>
              {T(
                "同一外部订单编号的商品行合并为一单。请先导入客户与产品。",
                "Import customers and products first. Lines sharing an external order number form one order.",
              )}
            </p>
          )}
        </section>
      ))}
    </div>
  );
}

const auditLabels: Record<string, [string, string]> = {
  "user-create": ["创建账号", "Created account"],
  "user-active": ["更新账号状态", "Changed account status"],
  "staff-team": ["调整员工团队", "Changed staff team"],
  "verified-registration": ["验证注册邮箱", "Verified registration"],
  "password-reset": ["重设密码", "Reset password"],
  "customer-invite": ["邀请联系人", "Invited contact"],
  "customer-save": ["保存客户档案", "Saved customer"],
  "customer-profile": ["修改联系资料", "Updated contact details"],
  "follow-create": ["记录跟进", "Recorded follow-up"],
  "product-save": ["保存商品", "Saved product"],
  "product-photo": ["更新商品图片", "Updated product image"],
  "product-listing": ["修改上架状态", "Changed listing status"],
  "inquiry-create": ["提交采购需求", "Submitted purchase request"],
  "inquiry-close": ["关闭采购需求", "Closed purchase request"],
  "quote-save": ["保存报价草稿", "Saved draft quotation"],
  "quote-submit": ["提交报价审批", "Submitted for approval"],
  "quote-decide": ["处理报价审批", "Reviewed quotation"],
  "quote-publish": ["发布报价", "Published quotation"],
  "quote-accept": ["接受报价", "Accepted quotation"],
  "quote-reassign": ["改派审批人", "Reassigned reviewer"],
  "quote-void": ["作废报价", "Voided quotation"],
  "receipt-create": ["提交回款线索", "Submitted payment lead"],
  "receipt-verify": ["核实回款", "Verified receipt"],
  "receipt-reverse": ["冲正回款", "Reversed receipt"],
  "receipt-allocate": ["追加核销", "Allocated receipt"],
  "receipt-unallocate": ["解除核销", "Unallocated receipt"],
  "order-release": ["释放生产", "Released production"],
  "order-ship": ["登记发运", "Recorded shipment"],
  "order-produce": ["登记生产", "Recorded production"],
  "order-identifiers": ["修改订单编号", "Updated order references"],
  "shipment-deliver": ["登记签收", "Recorded delivery"],
  "contract-upload": ["上传合同", "Uploaded contract"],
  "contract-sign": ["登记合同签署", "Recorded signature"],
  "adjustment-create": ["申请库存调整", "Requested adjustment"],
  "adjustment-approve": ["批准库存调整", "Approved adjustment"],
  "rules-save": ["修改提醒规则", "Changed rules"],
  "task-save": ["保存任务", "Saved task"],
  "task-status": ["修改任务状态", "Updated task status"],
  "trade-grant": ["修改成员授权", "Changed permissions"],
  "commission-pay": ["发放提成", "Paid commission"],
  "freight-pay": ["登记海运付款", "Recorded freight payment"],
  "bill-create": ["登记供应商账单", "Recorded supplier bill"],
  "trade-file": ["上传业务凭证", "Attached supporting file"],
  "task-file": ["上传任务附件", "Attached task file"],
  "commission-classify": ["确认订单提成分类", "Classified commission"],
  "commission-rates": ["更新提成率", "Updated commission rates"],
  "freight-save": ["保存海运资料", "Saved freight record"],
  "freight-approve": ["确认海运费用", "Approved freight costs"],
  "remittance-create": ["登记对外汇款", "Recorded remittance"],
  "remittance-allocate": ["分摊对外汇款", "Allocated remittance"],
  "container-apply": ["采用整柜核价", "Applied container pricing"],
  "order-cancel": ["取消订单", "Cancelled order"],
  "order-cancel-remainder": ["取消剩余数量", "Cancelled unfulfilled quantity"],
  "contract-save": ["维护合同资料", "Updated contract"],
  "stock-reserve": ["分配现货", "Reserved stock"],
  "stock-release": ["释放现货", "Released stock"],
  "notification-read": ["标记提醒已读", "Read reminder"],
  "fx-manual": ["录入参考汇率", "Recorded exchange rate"],
  "fx-confirm": ["确认采用汇率", "Confirmed exchange rate"],
  "fx-refresh": ["查询参考汇率", "Fetched reference rates"],
  "mail-retry": ["重新投递通知", "Retried notification"],
  "restore-backup": ["恢复备份", "Restored backup"],
  "seed-demo-scenarios": ["导入演示场景", "Loaded demo scenarios"],
  "seed fictional demo": ["初始化演示资料", "Initialized demo records"],
  export: ["导出数据", "Exported records"],
  "refresh reference exchange rate": [
    "查询参考汇率",
    "Fetched reference rates",
  ],
};
const time = (v: any, en: boolean) =>
  v
    ? new Intl.DateTimeFormat(en ? "en-GB" : "zh-CN", {
        dateStyle: "short",
        timeStyle: "short",
        timeZone: "Asia/Shanghai",
      }).format(new Date(v))
    : "—";
export function AuditLog({
  en,
  data,
}: {
  en: boolean;
  data: Record<string, Row[]>;
}) {
  const T = translate(en);
  const [text, setText] = useState(""),
    [actor, setActor] = useState(""),
    [date, setDate] = useState(""),
    [source, setSource] = useState("");
  const records = new Map(
    ["customers", "products", "users", "orders", "quotes", "contracts"].flatMap(
      (kind) => (data[kind] || []).map((r) => [r.id, r] as const),
    ),
  );
  const person = (id: string) =>
    id === "system" ? T("系统", "System") : records.get(id)?.name || id;
  const action = (code: string) =>
    auditLabels[code]
      ? T(...auditLabels[code])
      : code.startsWith("import-")
        ? T("导入数据", "Imported data")
        : T("业务记录变更", "Business record changed");
  const list = (data.audits || [])
    .slice()
    .sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const visible = list.filter(
    (r) =>
      (!actor || r.actor === actor) &&
      (!source || (source === "system") === (r.actor === "system")) &&
      (!date ||
        new Date(r.at).toLocaleDateString("en-CA", {
          timeZone: "Asia/Shanghai",
        }) === date) &&
      [r.entity, records.get(r.entity)?.name, r.action, action(r.action)]
        .join(" ")
        .toLowerCase()
        .includes(text.trim().toLowerCase()),
  );
  return (
    <section className="card">
      <div className="crm-toolbar">
        <input
          type="search"
          aria-label={T("业务对象或操作", "Record or action")}
          placeholder={T("搜索业务对象或操作", "Find record or action")}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <select
          aria-label={T("操作人", "Actor")}
          value={actor}
          onChange={(e) => setActor(e.target.value)}
        >
          <option value="">{T("全部操作人", "All actors")}</option>
          {Array.from(new Set(list.map((r) => r.actor))).map((id) => (
            <option key={id} value={id}>
              {person(id)}
            </option>
          ))}
        </select>
        <select
          aria-label={T("操作来源", "Action source")}
          value={source}
          onChange={(e) => setSource(e.target.value)}
        >
          <option value="">{T("全部来源", "All sources")}</option>
          <option value="system">{T("系统操作", "System actions")}</option>
          <option value="manual">{T("人工操作", "Manual actions")}</option>
        </select>
        <input
          type="date"
          aria-label={T("操作日期", "Event date")}
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
      </div>
      <RecordsTable
        paginate
        key={[actor, date, text, source].join("|")}
        heads={[
          T("时间（北京时间）", "Time (Shanghai)"),
          T("操作人", "Actor"),
          T("操作", "Action"),
          T("对象", "Record"),
        ]}
        rows={visible.map((r) => [
          time(r.at, en),
          person(r.actor),
          action(r.action),
          <details>
            <summary>
              {records.get(r.entity)?.name ||
                (titles[r.entity] && T(...titles[r.entity])) ||
                r.entity}
            </summary>
            <small>
              {r.entity} · {r.action} · {r.actor}
            </small>
          </details>,
        ])}
        empty={
          <EmptyState
            filtered={!!(text || actor || date || source)}
            title={
              text || actor || date || source
                ? T("没有匹配的操作记录", "No matching events")
                : T("暂无操作记录", "No audit events yet")
            }
          />
        }
      />
    </section>
  );
}

export function MailLog({
  en,
  rows,
  retry,
}: {
  en: boolean;
  rows: Row[];
  retry?: (id: string) => void;
}) {
  const T = translate(en);
  const [status, setStatus] = useState(""),
    [query, setQuery] = useState("");
  const labels: Record<string, [string, string]> = {
    sent: ["已发送", "Sent"],
    queued: ["等待投递", "Queued"],
    sending: ["投递中", "Sending"],
    failed: ["投递失败", "Failed"],
    captured: ["本地已捕获", "Captured locally"],
    "missing-address": ["缺少邮箱", "Missing address"],
    "restore-review": ["待复核", "Needs review"],
  };
  const visible = rows
    .filter(
      (r) =>
        (!status || r.status === status) &&
        [r.subject, r.body, r.recipient, r.id]
          .join(" ")
          .toLowerCase()
          .includes(query.toLowerCase()),
    )
    .sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return (
    <section className="card">
      <div className="crm-toolbar">
        <input
          aria-label={T("搜索投递记录", "Find delivery")}
          placeholder={T("收件人、主题或编号", "Recipient, subject or number")}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          aria-label={T("投递状态", "Delivery status")}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">{T("全部状态", "All statuses")}</option>
          {Object.entries(labels).map(([key, label]) => (
            <option key={key} value={key}>
              {T(...label)}
            </option>
          ))}
        </select>
      </div>
      <RecordsTable
        paginate
        key={status + query}
        heads={[
          T("主题 / 关联信息", "Event / details"),
          T("收件账号", "Recipient"),
          T("投递状态", "Delivery status"),
          T("时间（北京时间）", "Time (Shanghai)"),
        ]}
        rows={visible.map((m) => [
          <details>
            <summary>{m.subject}</summary>
            <p>{m.body}</p>
          </details>,
          m.recipient,
          <>
            {labels[m.status] ? T(...labels[m.status]) : m.status}
            {m.error && <small className="sub">{m.error}</small>}
            {retry &&
              !m.sensitive &&
              ["failed", "restore-review"].includes(m.status) && (
                <button className="btn" onClick={() => retry(m.id)}>
                  {T("重新投递", "Retry delivery")}
                </button>
              )}
          </>,
          time(m.finishedAt || m.at, en),
        ])}
        empty={
          <EmptyState
            filtered={!!(status || query)}
            title={
              status || query
                ? T("没有匹配的投递记录", "No matching deliveries")
                : T("暂无系统通知", "No notifications yet")
            }
          />
        }
      />
    </section>
  );
}
