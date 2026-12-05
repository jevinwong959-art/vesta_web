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
  return (
    <div>
      {row.attachment && (
        <a href={"/api/v1/trade/" + kind + "/" + row.id + "/file"}>
          {row.attachment.name}
        </a>
      )}{" "}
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
  const selectedBills = bills.filter(
    (b) => selectedIds.includes(b.id) && b.amount > b.paid,
  );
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
      container: T("柜型／柜号", "Container type / number"),
    }).map(([key, label]) => ({ key, label, optional: true })),
    { key: "etd", label: T("预计起运", "Estimated departure"), type: "date" },
    { key: "eta", label: T("预计到达", "Estimated arrival"), type: "date" },
    {
      key: "handler",
      label: T("负责人", "Assignee"),
      choices: options(data.tradeStaff || []),
    },
    curr,
    amount,
  ];
  return (
    <section className="card trade-panel">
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
                { key: "company", label: T("收款公司", "Payee company") },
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
                  value: old?.[f.key] ?? (f.key === "handler" ? user.id : ""),
                }))}
                save={(v) =>
                  run("freight-save", { ...v, id: freightId || undefined })
                }
              />
            </>
          )}
          {tab === "remittances" && (
            <Remittance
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
                  choices: options(
                    freights.filter((f) => f.approvedBy && f.paid < f.amount),
                    "workNo",
                  ),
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
              new URLSearchParams({ q: query, status }).toString()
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
            {query || status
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
                      r.invoice || r.workNo || r.reference,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </strong>
                  {r.paid !== undefined ? (
                    <span className="ledger-facts">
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
                    </span>
                  )}
                </span>
              </summary>
              <p>
                {r.id} · {T("金额", "Amount")} {r.currency}{" "}
                {Number(r.amount).toFixed(2)} ·{" "}
                {r.paid !== undefined
                  ? T("未付 ", "Unpaid ") + (r.amount - r.paid).toFixed(2)
                  : r.reference}{" "}
                {r.due || r.eta} {r.approvedBy && T("已确认", "Approved")}
              </p>
              <p>
                {[r.carrier, r.blNo, r.origin, r.destination, r.container]
                  .filter(Boolean)
                  .join(" · ")}{" "}
                {r.allocations
                  ?.map((a: Entry) => a.id + " " + a.amount)
                  .join(" / ")}
              </p>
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
                        expected: {
                          forwarder: r.forwarder,
                          workNo: r.workNo,
                          currency: r.currency,
                          amount: r.amount,
                          at: r.at,
                        },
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
  initial,
  bills,
  common,
  run,
}: {
  bills: Entry[];
  initial: Entry[];
  common: Field[];
  run: Execute;
}) {
  const T = useTradeLanguage();
  const [rowCount, setRowCount] = useState(initial.length || 1);
  const [scope, setScope] = useState({
    company: initial[0]?.company || "",
    currency: initial[0]?.currency || "",
  });
  const unpaid = bills.filter((b) => b.paid < b.amount);
  const companies = [...new Set<string>(unpaid.map((b) => b.company))].sort();
  const eligible = unpaid.filter(
    (b) => b.company === scope.company && b.currency === scope.currency,
  );
  const rows = Array.from({ length: rowCount }, (_, i) => i);
  const balance = (b: Entry) =>
    (Math.round(b.amount * 100) - Math.round(b.paid * 100)) / 100;
  return (
    <TradeForm
      title={T("对外汇款", "Outgoing remittance")}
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
          if (v.amount && allocated > Math.round(Number(v.amount) * 100))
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
          company: String(values.get("company") || ""),
          currency: String(values.get("currency") || ""),
        });
        for (const i of rows) {
          (form.elements.namedItem("bill" + i) as HTMLSelectElement).value = "";
          (form.elements.namedItem("part" + i) as HTMLInputElement).value = "";
        }
      }}
      fields={[
        {
          key: "company",
          label: T("收款公司", "Payee company"),
          value: initial[0]?.company,
          choices: companies.map((c) => [c, c] as [string, string]),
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
        const remaining = Math.round(Number(v.amount) * 100) - allocated;
        return (
          <div className="trade-preview" aria-live="polite">
            {!unpaid.length ? (
              <p>
                {T(
                  "当前没有可分摊的待付账单。",
                  "There are no outstanding bills to allocate.",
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
            {scope.currency && v.amount && (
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
      save={(v) =>
        run("remittance-create", {
          ...v,
          allocations: rows.map((i) => ({
            id: v["bill" + i],
            amount: v["part" + i],
          })),
        })
      }
    >
      <button
        type="button"
        className="btn"
        disabled={rowCount >= 100}
        onClick={() => setRowCount((n) => n + 1)}
      >
        {T("添加分摊行", "Add allocation")}
      </button>
      {rowCount > 1 && (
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
export function Grants({
  data,
  run,
}: {
  data: Record<string, Entry[]>;
  run: Execute;
}) {
  const T = useTradeLanguage();
  const [id, setId] = useState("");
  const g = (data.tradeGrants || []).find((r) => r.id === id);
  return (
    <details className="card trade-panel">
      <summary>
        {T("财务与货代授权", "Finance and freight permissions")}
      </summary>
      <select
        aria-label={T("内部账号", "Staff account")}
        value={id}
        onChange={(e) => setId(e.target.value)}
      >
        <option value="">{T("选择账号", "Select an account")}</option>
        {(data.users || [])
          .filter((u) => u.active && ["sales", "manager"].includes(u.role))
          .map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
      </select>
      {id && (
        <TradeForm
          key={id}
          title={T("业务授权", "Business permissions")}
          fields={["finance", "freight"].map((k): Field => ({
            key: k,
            label:
              k === "finance" ? T("财务", "Finance") : T("货代", "Forwarder"),
            choices: [
              ["yes", T("允许", "Allow")],
              ["no", T("关闭", "Off")],
            ],
            value: g?.[k] ? "yes" : "no",
          }))}
          save={(v) =>
            run("trade-grant", {
              id,
              finance: v.finance === "yes",
              freight: v.freight === "yes",
            })
          }
        />
      )}
    </details>
  );
}
