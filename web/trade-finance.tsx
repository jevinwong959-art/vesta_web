import { useTradeLanguage, errorText, type TradeError } from "./trade-language";
import React, { useState } from "react";
import { TradeForm, type Execute, type Entry, type Field } from "./trade-forms";
export const currencies: [string, string][] = [
  ["CNY", "CNY"],
  ["USD", "USD"],
];
export const options = (
  rows: Entry[],
  field: string = "name",
): [string, string][] =>
  rows.map((r) => [r.id, r[field] ? r[field] + " · " + r.id : r.id]);
export function Attachment({
  kind,
  row,
  run,
}: {
  kind: string;
  row: Entry;
  run: Execute;
}) {
  const T = useTradeLanguage();
  const [error, setError] = useState<TradeError | null>(null);
  const files: Entry[] =
    row.attachments ?? (row.attachment ? [row.attachment] : []);
  return (
    <div>
      {files.map((file) => (
        <p key={file.id}>
          <a
            href={
              "/api/v1/trade/" +
              kind +
              "/" +
              row.id +
              "/file?fileId=" +
              encodeURIComponent(file.id)
            }
          >
            {file.name}
          </a>
        </p>
      ))}
      <label>
        {T("附 PDF", "Attach PDF")}{" "}
        <input
          type="file"
          accept="application/pdf"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            try {
              if (file.size > 5 * 1024 * 1024)
                throw Object.assign(Error("请选择 5MB 内 PDF"), {
                  english: "Choose a PDF up to 5 MB.",
                });
              const content = await new Promise<string>((ok, no) => {
                const reader = new FileReader();
                reader.onload = () => ok(String(reader.result).split(",")[1]);
                reader.onerror = () =>
                  no(
                    Object.assign(Error("文件读取失败，请重新选择。"), {
                      english: "The file could not be read. Select it again.",
                    }),
                  );
                reader.readAsDataURL(file);
              });
              await run(kind === "tasks" ? "task-file" : "trade-file", {
                id: row.id,
                kind,
                name: file.name,
                content,
              });
              setError(null);
            } catch (err) {
              setError(err as TradeError);
            }
          }}
        />
      </label>
      {error && <span role="alert">{errorText(error, T)}</span>}
    </div>
  );
}
function chargeTotal(values: Entry, keys: string[]) {
  if (!keys.some((k) => values[k] !== "" && values[k] !== undefined))
    return Number(values.amount || 0);
  return (
    keys.reduce((sum, k) => sum + Math.round(Number(values[k] || 0) * 100), 0) /
    100
  );
}

type Balance = {
  company: string;
  currency: string;
  billed: number;
  applied: number;
  sent: number;
  unallocated: number;
};
function SupplierBalances({
  bills,
  transfers,
  onSelect,
}: {
  bills: Entry[];
  transfers: Entry[];
  onSelect: (company: string, currency: string) => void;
}) {
  const T = useTradeLanguage();
  const groups = new Map<string, Balance>();
  const group = (r: Entry) => {
    const key = JSON.stringify([r.company, r.currency]);
    let g = groups.get(key);
    if (!g) {
      g = {
        company: r.company,
        currency: r.currency,
        billed: 0,
        applied: 0,
        sent: 0,
        unallocated: 0,
      };
      groups.set(key, g);
    }
    return g;
  };
  for (const b of bills) {
    const g = group(b);
    g.billed += Math.round(b.amount * 100);
    g.applied += Math.round(b.paid * 100);
  }
  for (const r of transfers) {
    const g = group(r);
    g.sent += Math.round(r.amount * 100);
    g.unallocated += Math.round(r.unallocated * 100);
  }
  if (!groups.size) return null;
  return (
    <section className="finance-balances">
      <h2>{T("供应商往来余额", "Supplier balances")}</h2>
      {[...groups.values()]
        .sort(
          (a, b) =>
            a.company.localeCompare(b.company) ||
            a.currency.localeCompare(b.currency),
        )
        .map((g) => (
          <article key={JSON.stringify([g.company, g.currency])}>
            <button
              className="ledger-link"
              onClick={() => onSelect(g.company, g.currency)}
            >
              {g.company} · {g.currency}
            </button>
            <dl>
              {[
                [T("账单总额", "Billed"), g.billed],
                [T("已分配", "Applied"), g.applied],
                [T("待付", "Outstanding"), g.billed - g.applied],
                [T("已汇出", "Transferred"), g.sent],
                [T("未分配", "Unallocated"), g.unallocated],
              ].map(([name, n]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{(Number(n) / 100).toFixed(2)}</dd>
                </div>
              ))}
            </dl>
          </article>
        ))}
    </section>
  );
}
function OceanBalances({ freights }: { freights: Entry[] }) {
  const T = useTradeLanguage();
  if (!freights.length) return null;
  return (
    <section className="finance-balances">
      <h2>{T("海运费余额", "Freight balances")}</h2>
      {["CNY", "USD"].map((currency) => {
        const rows = freights.filter((f) => f.currency === currency);
        if (!rows.length) return null;
        const total = rows.reduce(
          (sum, r) => sum + Math.round(r.amount * 100),
          0,
        );
        const paid = rows.reduce((sum, r) => sum + Math.round(r.paid * 100), 0);
        return (
          <article key={currency}>
            <strong>{currency}</strong>
            <dl>
              {[
                [T("费用合计", "Total charges"), total],
                [T("已付", "Paid"), paid],
                [T("待付", "Outstanding"), total - paid],
              ].map(([label, n]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{(Number(n) / 100).toFixed(2)}</dd>
                </div>
              ))}
            </dl>
          </article>
        );
      })}
    </section>
  );
}
export function Finance({
  ocean,
  target,
  data,
  run,
  user,
}: {
  data: Record<string, Entry[]>;
  run: Execute;
  user: Entry;
  target: { kind: string; id: string } | null;
  ocean: boolean;
}) {
  const T = useTradeLanguage();
  const access = data.tradeAccess?.[0] || {},
    [query, setQuery] = useState(target?.id || ""),
    [status, setStatus] = useState(""),
    [freightId, setFreight] = useState("");
  const [tab, setTab] = useState(
    target?.kind || (ocean ? "freights" : "bills"),
  );
  const [approvalError, setApprovalError] = useState<TradeError | null>(null);
  const searchField = React.useRef<HTMLInputElement>(null);
  const finance = !!access.finance;
  const [creating, setCreating] = useState(false);
  const [account, setAccount] = useState<Pick<
    Balance,
    "company" | "currency"
  > | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [prefill, setPrefill] = useState<Entry[]>([]);
  const curr: Field = {
      key: "currency",
      label: T("币种", "Currency"),
      choices: currencies,
    },
    amount: Field = {
      key: "amount",
      label: T("金额", "Amount"),
      type: "number",
    };

  const paidLabels: Record<string, string> = {
    未付: "Unpaid",
    部分付款: "Partially paid",
    已付: "Paid",
  };
  const names: Record<string, string> = {
    bills: T("供应商账单", "Supplier bills"),
    remittances: T("汇款记录", "Remittances"),
    freights: T("海运费", "Ocean freight"),
    freightPayments: T("付款记录", "Payments"),
  };
  const createLabels: Record<string, string> = {
    bills: T("新增供应商账单", "Add supplier bill"),
    remittances: T("新增汇款分摊", "Record remittance"),
    freightPayments: T("新增海运付款", "Record freight payment"),
    freights: T("登记或编辑海运费", "Add or edit freight charges"),
  };
  const rows = data[tab] || [],
    bills = data.bills || [],
    freights = data.freights || [],
    old = freights.find((f) => f.id === freightId);
  const staffName = (id: string) =>
    data.tradeStaff?.find((s) => s.id === id)?.name || id;
  const chargeLabels: Record<string, string> = {
    freight: T("运费", "Freight"),
    duty: T("关税", "Duty"),
    inspection: T("查验费", "Inspection"),
    port: T("港前费", "Pre-port charges"),
  };
  const selectedBills = bills.filter(
    (b) => selectedIds.includes(b.id) && b.amount > b.paid,
  );
  const suppliers = [
    ...new Set<string>(
      [...bills, ...(data.remittances || [])].map((r) => r.company),
    ),
  ].sort();
  const searchLabels: Record<string, string> = {
    bills: T("搜索供应商或发票号", "Search supplier or invoice"),
    remittances: T(
      "搜索收款方或付款参考号",
      "Search payee or payment reference",
    ),
    freights: T(
      "搜索货代、工作号或提单号",
      "Search forwarder, job or bill of lading",
    ),
    freightPayments: T("搜索付款参考号", "Search payment reference"),
  };
  const emptyLabels: Record<string, string> = {
    bills: T("还没有供应商账单。", "No supplier bills yet."),
    remittances: T("还没有汇款记录。", "No remittances yet."),
    freights: T("还没有海运费记录。", "No freight charges yet."),
    freightPayments: T("还没有海运付款记录。", "No freight payments yet."),
  };
  const switchView = (next: string) => {
    setTab(next);
    setStatus("");
    setQuery("");
    setApprovalError(null);
    setCreating(false);
    setPrefill([]);
    setSelectedIds([]);
  };
  const paymentState = (r: Entry) =>
    r.paid === undefined
      ? ""
      : r.paid >= r.amount
        ? "已付"
        : r.paid
          ? "部分付款"
          : "未付";
  const needle = query.toLowerCase();
  const visibleRows = rows.filter(
    (r) =>
      (!account ||
        (r.company === account.company && r.currency === account.currency)) &&
      (!status || paymentState(r) === status) &&
      (!needle || JSON.stringify(r).toLowerCase().includes(needle)),
  );
  const common = [
    { key: "reference", label: T("付款参考号", "Payment reference") },
    { key: "date", label: T("付款日期", "Payment date"), type: "date" },
    curr,
    amount,
  ];
  const freightFields: Field[] = [
    { key: "forwarder", label: T("货代", "Forwarder") },
    { key: "workNo", label: T("工作号", "Job number") },
    ...Object.entries({
      carrier: T("船公司", "Shipping line"),
      blNo: T("提单号", "Bill of lading"),
      origin: T("起运港", "Origin port"),
      destination: T("目的港", "Destination port"),
      container: T("柜型／数量", "Container type / count"),
      containerNumber: T("柜号", "Container numbers"),
      invoice: T("货代发票号", "Forwarder invoice"),
      notes: T("备注", "Notes"),
    }).map(([key, label]) => ({ key, label, optional: true })),
    { key: "etd", label: T("预计起运", "Estimated departure"), type: "date" },
    { key: "eta", label: T("预计到达", "Estimated arrival"), type: "date" },
    {
      key: "handler",
      label: T("负责人", "Assignee"),
      choices: options(
        (data.tradeStaff || []).filter((s) => finance || s.id === user.id),
      ),
    },
    curr,
    ...Object.entries(chargeLabels).map(([key, label]) => ({
      key,
      label,
      type: "number",
      optional: true,
    })),
    ...(old && !old.charges ? [amount] : []),
  ];
  return (
    <section className="card trade-panel">
      {ocean ? (
        <OceanBalances freights={freights} />
      ) : (
        <SupplierBalances
          bills={bills}
          transfers={data.remittances || []}
          onSelect={(company, currency) => {
            setAccount({ company, currency });
            setQuery("");
            setStatus("");
            setSelectedIds([]);
          }}
        />
      )}
      {account && (
        <p>
          {account.company} · {account.currency}{" "}
          <button className="btn" onClick={() => setAccount(null)}>
            {T("查看全部供应商", "Show all suppliers")}
          </button>
        </p>
      )}
      {approvalError && <p role="alert">{errorText(approvalError, T)}</p>}
      <div
        className="trade-views"
        role="group"
        aria-label={T("财务视图", "Finance views")}
      >
        {Object.entries(names)
          .filter(([k]) => ocean === k.startsWith("freight"))
          .map(([k, n]) => (
            <button
              aria-pressed={tab === k}
              className="btn"
              key={k}
              onClick={() => {
                if (k === tab) return;
                switchView(k);
              }}
            >
              {n}
            </button>
          ))}
        {(finance || tab === "freights") && (
          <button
            className="btn primary ledger-create"
            aria-expanded={creating}
            onClick={() => {
              setPrefill([]);
              setCreating(!creating);
            }}
          >
            {creating ? T("收起表单", "Close form") : createLabels[tab]}
          </button>
        )}
      </div>
      {creating && (finance || tab !== "freightPayments") && (
        <div
          key={tab}
          className={tab === "bills" ? "trade-invoice" : undefined}
        >
          {tab === "bills" && (
            <TradeForm
              title={T("供应商发票", "Supplier invoice")}
              fields={[
                {
                  key: "company",
                  label: T("收款公司", "Payee company"),
                  suggestions: suppliers,
                },
                { key: "invoice", label: T("发票号", "Invoice number") },
                {
                  key: "issued",
                  label: T("开票日期", "Invoice date"),
                  type: "date",
                },
                { key: "due", label: T("到期日", "Due date"), type: "date" },
                curr,
                amount,
              ]}
              save={(v) => run("bill-create", v)}
            />
          )}
          {tab === "freights" && (
            <>
              <select
                aria-label={T("待编辑费用", "Freight charge to edit")}
                value={freightId}
                onChange={(e) => setFreight(e.target.value)}
              >
                <option value="">
                  {T("新建海运费", "New freight charge")}
                </option>
                {freights
                  .filter((f) => !f.approvedBy)
                  .map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.forwarder} · {f.workNo}
                    </option>
                  ))}
              </select>
              <TradeForm
                key={freightId}
                title={T("航次与费用", "Voyage and charges")}
                fields={freightFields.map((f) => ({
                  ...f,
                  value:
                    (Object.hasOwn(chargeLabels, f.key)
                      ? old?.charges?.[f.key]
                      : old?.[f.key]) ?? (f.key === "handler" ? user.id : ""),
                }))}
                preview={(v) => (
                  <p>
                    {T("费用合计", "Total charge")} {v.currency}{" "}
                    {chargeTotal(v, Object.keys(chargeLabels)).toFixed(2)}
                  </p>
                )}
                save={(v) => {
                  const itemized = Object.keys(chargeLabels).some(
                    (k) => v[k] !== "",
                  );
                  return run("freight-save", {
                    ...v,
                    amount: itemized ? undefined : v.amount,
                    id: freightId || undefined,
                    charges:
                      itemized || !old
                        ? Object.fromEntries(
                            Object.keys(chargeLabels).map((k) => [
                              k,
                              Number(v[k] || 0),
                            ]),
                          )
                        : undefined,
                  });
                }}
              />
            </>
          )}
          {tab === "remittances" && (
            <Remittance
              suppliers={suppliers}
              initial={prefill}
              bills={bills}
              common={common}
              run={run}
            />
          )}
          {tab === "freightPayments" && finance && (
            <TradeForm
              title={T(
                "登记已确认海运费的付款",
                "Record a payment for approved freight",
              )}
              fields={[
                {
                  key: "id",
                  label: T("海运费", "Ocean freight"),
                  choices: freights
                    .filter((f) => f.approvedBy && f.paid < f.amount)
                    .map((f) => [
                      f.id,
                      f.forwarder +
                        " · " +
                        f.workNo +
                        " · " +
                        f.currency +
                        " " +
                        (f.amount - f.paid).toFixed(2),
                    ]),
                },
                ...common,
              ]}
              save={(v) => run("freight-pay", v)}
            />
          )}
        </div>
      )}
      {rows.length > 0 && (
        <div className="trade-filters">
          <input
            ref={searchField}
            type="search"
            aria-label={searchLabels[tab]}
            placeholder={searchLabels[tab]}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {["freights", "bills"].includes(tab) && (
            <select
              aria-label={T("付款状态", "Payment status")}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="">{T("全部状态", "All statuses")}</option>
              {["未付", "部分付款", "已付"].map((s) => (
                <option key={s} value={s}>
                  {T(s, paidLabels[s])}
                </option>
              ))}
            </select>
          )}
          <a
            className="btn"
            href={
              "/api/v1/export/" +
              tab +
              "?" +
              new URLSearchParams({ q: query, status, ...account }).toString()
            }
          >
            {T("导出 CSV ", "Export CSV ")}
          </a>
        </div>
      )}
      {tab === "bills" && selectedBills.length > 0 && (
        <div className="ledger-selection">
          <span>
            {selectedBills[0].company} · {selectedBills[0].currency}{" "}
            {(
              selectedBills.reduce(
                (n, b) =>
                  n + Math.round(b.amount * 100) - Math.round(b.paid * 100),
                0,
              ) / 100
            ).toFixed(2)}{" "}
            · {T("已选账单", "Selected bills")} {selectedBills.length}
          </span>
          <button
            className="btn primary"
            onClick={() => {
              switchView("remittances");
              setPrefill(selectedBills);
              setCreating(true);
            }}
          >
            {T("登记汇款", "Record remittance")}
          </button>
          <button className="btn" onClick={() => setSelectedIds([])}>
            {T("清除选择", "Clear selection")}
          </button>
        </div>
      )}
      {visibleRows.length === 0 && (
        <div className="trade-empty">
          <p role="status">
            {query || status || account
              ? T("没有符合筛选条件的记录。", "No records match these filters.")
              : emptyLabels[tab]}
          </p>
          {(query || status) && (
            <button
              className="btn"
              onClick={() => {
                setQuery("");
                setStatus("");
                searchField.current?.focus();
              }}
            >
              {T("清除筛选", "Clear filters")}
            </button>
          )}
        </div>
      )}
      {visibleRows.map((r) => {
        const state = paymentState(r);
        return (
          <div
            key={r.id}
            className={
              "payable-record " + (ocean ? "ocean-record" : "supplier-record")
            }
          >
            {tab === "bills" && r.paid < r.amount && (
              <input
                type="checkbox"
                aria-label={T("选择账单 ", "Select bill ") + r.invoice}
                checked={selectedIds.includes(r.id)}
                disabled={
                  selectedBills.length > 0 &&
                  (r.company !== selectedBills[0].company ||
                    r.currency !== selectedBills[0].currency ||
                    (selectedBills.length >= 100 &&
                      !selectedIds.includes(r.id)))
                }
                onChange={(e) =>
                  setSelectedIds(
                    e.target.checked
                      ? [...selectedIds, r.id]
                      : selectedIds.filter((id) => id !== r.id),
                  )
                }
              />
            )}
            <details open={target?.id === r.id || undefined}>
              <summary>
                <span className="ledger-row">
                  <strong>
                    {[
                      r.company || r.forwarder,
                      (tab === "freights" ? r.workNo : r.invoice) ||
                        r.reference,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </strong>
                  {r.paid !== undefined ? (
                    <span className="ledger-facts">
                      {tab === "freights" && (
                        <>
                          <span>
                            {r.origin || "—"} → {r.destination || "—"}
                          </span>
                          <span>
                            {T("起运", "ETD")} {r.etd} · {staffName(r.handler)}
                          </span>
                          <span>
                            {T("总额", "Total")} {r.currency}{" "}
                            {Number(r.amount).toFixed(2)}
                          </span>
                        </>
                      )}
                      <span>
                        {tab === "bills"
                          ? T("到期日", "Due")
                          : T("预计到港", "ETA")}{" "}
                        {r.due || r.eta || "—"}
                      </span>
                      <span>
                        {T("已付", "Paid")} {r.currency}{" "}
                        {Number(r.paid).toFixed(2)}
                      </span>
                      <b>
                        {T("待付", "Outstanding")} {r.currency}{" "}
                        {(r.amount - r.paid).toFixed(2)}
                      </b>
                      <span>
                        {state && T(state, paidLabels[state])}
                        {tab === "freights" &&
                          (r.approvedBy
                            ? T(" · 已审批", " · Approved")
                            : T(" · 待审批", " · Awaiting approval"))}
                      </span>
                    </span>
                  ) : (
                    <span className="ledger-facts">
                      {r.date} · {r.currency} {Number(r.amount).toFixed(2)}
                      {tab === "remittances" && (
                        <>
                          <span>
                            {T("已分配", "Allocated")} {r.currency}{" "}
                            {(r.amount - r.unallocated).toFixed(2)}
                          </span>
                          <b>
                            {T("未分配", "Unallocated")} {r.currency}{" "}
                            {Number(r.unallocated).toFixed(2)}
                          </b>
                        </>
                      )}
                    </span>
                  )}
                </span>
              </summary>
              {r.paid !== undefined && (
                <p>
                  {r.id} · {T("金额", "Amount")} {r.currency}{" "}
                  {Number(r.amount).toFixed(2)} ·{" "}
                  {r.paid !== undefined
                    ? T("未付 ", "Unpaid ") + (r.amount - r.paid).toFixed(2)
                    : r.reference}{" "}
                  {r.due || r.eta} {r.approvedBy && T("已确认", "Approved")}
                </p>
              )}
              {!!r.allocations?.length && (
                <section className="finance-allocations">
                  <h3>
                    {ocean
                      ? T("付款对应工作号", "Freight job paid")
                      : T("发票分摊明细", "Invoice allocations")}
                  </h3>
                  <dl>
                    {r.allocations.map((a: Entry, index: number) => {
                      const linked = (ocean ? freights : bills).find(
                        (doc) => doc.id === a.id,
                      );
                      return (
                        <div key={a.id + "/" + index}>
                          <dt>
                            {(ocean ? linked?.workNo : linked?.invoice) || a.id}
                          </dt>
                          <dd>
                            {r.currency} {Number(a.amount).toFixed(2)}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                </section>
              )}
              {tab === "remittances" &&
                r.unallocated > 0 &&
                (bills.some(
                  (b) =>
                    b.company === r.company &&
                    b.currency === r.currency &&
                    b.paid < b.amount,
                ) ? (
                  <details>
                    <summary>
                      {T("分摊剩余汇款", "Allocate remaining transfer")}
                    </summary>
                    <Remittance
                      key={r.id + "/" + r.unallocated}
                      transfer={r}
                      initial={[]}
                      bills={bills}
                      common={common}
                      run={run}
                    />
                  </details>
                ) : (
                  <p>
                    {T(
                      "该供应商当前没有此币种的待付账单。新增账单后可继续分摊。",
                      "This supplier has no outstanding bills in this currency. You can allocate the balance when an invoice arrives.",
                    )}
                  </p>
                ))}
              {tab === "freights" && (
                <>
                  {[
                    {
                      title: T("运输资料", "Voyage details"),
                      fields: [
                        [
                          T("船公司 / 提单", "Carrier / B/L"),
                          [r.carrier, r.blNo].filter(Boolean).join(" · "),
                        ],
                        [
                          T("航线", "Route"),
                          [r.origin, r.destination].filter(Boolean).join(" → "),
                        ],
                        [T("起运 / 到港", "ETD / ETA"), r.etd + " → " + r.eta],
                        [T("负责人", "Assignee"), staffName(r.handler)],
                        [
                          T("柜型 / 柜号", "Container / number"),
                          [r.container, r.containerNumber]
                            .filter(Boolean)
                            .join(" · "),
                        ],
                        [T("货代发票号", "Forwarder invoice"), r.invoice],
                        [T("备注", "Notes"), r.notes],
                      ],
                    },
                    {
                      title: T("费用明细", "Charge breakdown"),
                      fields: r.charges
                        ? Object.entries(chargeLabels).map(([k, v]) => [
                            v,
                            r.currency + " " + Number(r.charges[k]).toFixed(2),
                          ])
                        : [
                            [
                              T(
                                "历史总价（未拆分）",
                                "Historical unitemized total",
                              ),
                              r.currency + " " + Number(r.amount).toFixed(2),
                            ],
                          ],
                    },
                  ].map((group) => (
                    <section key={group.title}>
                      <h3>{group.title}</h3>
                      <dl className="finance-detail-grid">
                        {group.fields.map(([label, value]) => (
                          <div key={label}>
                            <dt>{label}</dt>
                            <dd>{value || "—"}</dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                  ))}
                </>
              )}
              {tab === "freights" && !r.approvedBy && user.role === "owner" && (
                <div className="trade-preview">
                  <dl className="trade-decision">
                    <div className="trade-decision-primary">
                      <dt>{T("待锁定海运费", "Freight charge to lock")}</dt>
                      <dd>
                        {r.currency} {Number(r.amount).toFixed(2)}
                      </dd>
                    </div>
                    <div>
                      <dt>{T("货代 / 工作号", "Forwarder / job number")}</dt>
                      <dd>
                        {r.forwarder} · {r.workNo}
                      </dd>
                    </div>
                  </dl>
                  <p>
                    {T(
                      "确认后航次与费用将锁定，随后可分次登记付款。",
                      "Approval locks the voyage and charge and enables payment in instalments.",
                    )}
                  </p>
                  <button
                    className="btn"
                    onClick={() =>
                      run("freight-approve", {
                        id: r.id,
                        expected: r,
                      })
                        .then(() => setApprovalError(null))
                        .catch(setApprovalError)
                    }
                  >
                    {T("确认并锁定海运费", "Approve and lock freight charge")}
                  </button>
                </div>
              )}
              {tab === "freights" && (
                <>
                  <h3>{T("付款记录", "Payments")}</h3>
                  {(data.freightPayments || [])
                    .filter((p) =>
                      p.allocations?.some((a: Entry) => a.id === r.id),
                    )
                    .map((p) => (
                      <p key={p.id}>
                        {p.date} · {p.reference} · {p.currency}{" "}
                        {Number(p.amount).toFixed(2)}
                      </p>
                    ))}
                  {finance && r.approvedBy && r.paid < r.amount && (
                    <details>
                      <summary>{T("登记付款", "Record payment")}</summary>
                      <TradeForm
                        title={T("海运付款", "Freight payment")}
                        fields={common.filter((f) => f.key !== "currency")}
                        save={(v) =>
                          run("freight-pay", {
                            ...v,
                            id: r.id,
                            currency: r.currency,
                          })
                        }
                      />
                    </details>
                  )}
                </>
              )}
              <Attachment kind={tab} row={r} run={run} />
            </details>
          </div>
        );
      })}
    </section>
  );
}
function Remittance({
  suppliers,
  initial,
  transfer,
  bills,
  common,
  run,
}: {
  bills: Entry[];
  initial: Entry[];
  transfer?: Entry;
  suppliers?: string[];
  common: Field[];
  run: Execute;
}) {
  const T = useTradeLanguage();
  const [rowCount, setRowCount] = useState(
    initial.length || (transfer ? 1 : 0),
  );
  const [operationKey] = useState(() => crypto.randomUUID());
  const [scope, setScope] = useState({
    company: transfer?.company || initial[0]?.company || "",
    currency: transfer?.currency || initial[0]?.currency || "",
  });
  const unpaid = bills.filter((b) => b.paid < b.amount);
  const eligible = unpaid.filter(
    (b) => b.company === scope.company && b.currency === scope.currency,
  );
  const rows = Array.from({ length: rowCount }, (_, i) => i);
  const balance = (b: Entry) =>
    (Math.round(b.amount * 100) - Math.round(b.paid * 100)) / 100;
  return (
    <TradeForm
      title={
        transfer
          ? T("分摊剩余汇款", "Allocate remaining transfer")
          : T("对外汇款", "Outgoing remittance")
      }
      validate={(v) => {
        const issue = (field: string, zh: string, en: string) =>
          Object.assign(new Error(zh), { field, english: en });
        const seen = new Set<string>();
        let allocated = 0;
        for (const i of rows) {
          const id = v["bill" + i],
            raw = v["part" + i];
          if (id && seen.has(id))
            return issue(
              "bill" + i,
              "此账单已在另一行分摊。",
              "This bill is already allocated on another row.",
            );
          if (id) seen.add(id);
          const bill = eligible.find((b) => b.id === id);
          if (id && !bill)
            return issue(
              "bill" + i,
              "请重新选择当前收款方和币种的待付账单。",
              "Select an outstanding bill for the current payee and currency.",
            );
          if (!raw) continue;
          const amount = Number(raw);
          if (!(amount > 0) || Number(amount.toFixed(2)) !== amount)
            return issue(
              "part" + i,
              "请输入正数，最多两位小数。",
              "Enter a positive amount with up to two decimal places.",
            );
          if (bill && amount > balance(bill))
            return issue(
              "part" + i,
              "分摊金额超过此账单的待付余额。",
              "The allocation exceeds this bill’s outstanding balance.",
            );
          allocated += Math.round(amount * 100);
          const limit = transfer?.unallocated ?? v.amount;
          if (limit && allocated > Math.round(Number(limit) * 100))
            return issue(
              "part" + i,
              "此行使分摊合计超过汇款金额。",
              "This allocation takes the total over the remittance amount.",
            );
        }
        return null;
      }}
      onEdit={(form, name) => {
        if (name !== "company" && name !== "currency") return;
        const values = new FormData(form);
        setScope({
          company: String(values.get("company") || "").trim(),
          currency: String(values.get("currency") || ""),
        });
        for (const i of rows) {
          (form.elements.namedItem("bill" + i) as HTMLSelectElement).value = "";
          (form.elements.namedItem("part" + i) as HTMLInputElement).value = "";
        }
      }}
      fields={[
        ...(transfer
          ? []
          : [
              {
                key: "company",
                label: T("收款公司", "Payee company"),
                value: initial[0]?.company,
                suggestions: suppliers,
              },
              ...common.map((f) => ({
                ...f,
                value:
                  f.key === "currency"
                    ? initial[0]?.currency
                    : f.key === "amount" && initial.length
                      ? (
                          initial.reduce(
                            (n, b) => n + Math.round(balance(b) * 100),
                            0,
                          ) / 100
                        ).toFixed(2)
                      : undefined,
              })),
            ]),
        ...rows.flatMap((i): Field[] => [
          {
            key: "bill" + i,
            value: initial[i]?.id,
            label: T("分摊账单 ", "Bill to allocate ") + (i + 1),
            choices: eligible.map((b) => [
              b.id,
              b.invoice +
                " · " +
                b.company +
                " · " +
                T("待付 ", "Outstanding ") +
                b.currency +
                " " +
                balance(b).toFixed(2),
            ]),
          },
          {
            key: "part" + i,
            value: initial[i] ? balance(initial[i]).toFixed(2) : undefined,
            label: T("分摊金额 ", "Allocation amount ") + (i + 1),
            type: "number",
            hint: (values) => {
              const bill = eligible.find((b) => b.id === values["bill" + i]);
              return (
                bill && (
                  <>
                    {T("账单待付", "Bill outstanding")}{" "}
                    <strong>
                      {bill.currency} {balance(bill).toFixed(2)}
                    </strong>
                  </>
                )
              );
            },
          },
        ]),
      ]}
      preview={(v) => {
        const allocated = rows.reduce(
          (n, i) => n + Math.round(Number(v["part" + i] || 0) * 100),
          0,
        );
        const available = transfer?.unallocated ?? v.amount;
        const remaining = Math.round(Number(available) * 100) - allocated;
        return (
          <div className="trade-preview" aria-live="polite">
            {!unpaid.length ? (
              <p>
                {T(
                  "当前没有待付账单。汇款可先登记为未分配款。",
                  "No outstanding bills. You can record a transfer before its invoice arrives.",
                )}
              </p>
            ) : !scope.company || !scope.currency ? (
              <p>
                {T(
                  "先选择收款公司和汇款币种，再分摊账单。",
                  "Select the payee and currency to find outstanding bills.",
                )}
              </p>
            ) : (
              !eligible.length && (
                <p>
                  {T(
                    "该收款方没有此币种的待付账单。",
                    "This payee has no outstanding bills in this currency.",
                  )}
                </p>
              )
            )}
            {scope.currency && available && (
              <dl className="trade-decision">
                <div className="trade-decision-primary">
                  <dt>{T("未分配", "Unallocated")}</dt>
                  <dd className={remaining < 0 ? "trade-negative" : undefined}>
                    {scope.currency} {(remaining / 100).toFixed(2)}
                  </dd>
                </div>
                <div>
                  <dt>{T("已分摊", "Allocated")}</dt>
                  <dd>
                    {scope.currency} {(allocated / 100).toFixed(2)}
                  </dd>
                </div>
              </dl>
            )}
          </div>
        );
      }}
      save={(v) => {
        return run(transfer ? "remittance-allocate" : "remittance-create", {
          ...v,
          ...(transfer ? { id: transfer.id, key: operationKey } : {}),
          allocations: rows.map((i) => ({
            id: v["bill" + i],
            amount: v["part" + i],
          })),
        });
      }}
    >
      <button
        type="button"
        className="btn"
        disabled={rowCount >= 100}
        onClick={() => setRowCount((n) => n + 1)}
      >
        {T("添加分摊行", "Add allocation")}
      </button>
      {rowCount > (transfer ? 1 : 0) && (
        <button
          type="button"
          className="btn"
          onClick={() => setRowCount((n) => n - 1)}
        >
          {T("移除末行", "Remove last allocation")}
        </button>
      )}
    </TradeForm>
  );
}
