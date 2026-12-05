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
  target,
  data,
  run,
  user,
}: {
  data: Record<string, Entry[]>;
  run: Execute;
  user: Entry;
  target: { kind: string; id: string } | null;
}) {
  const T = useTradeLanguage();
  const access = data.tradeAccess?.[0] || {},
    [query, setQuery] = useState(target?.id || ""),
    [status, setStatus] = useState(""),
    [freightId, setFreight] = useState(""),
    [allocationCount, count] = useState(1);
  const [tab, setTab] = useState(
    target?.kind || (access.finance ? "bills" : "freights"),
  );
  const [approvalError, setApprovalError] = useState<TradeError | null>(null);
  const searchField = React.useRef<HTMLInputElement>(null);
  const finance = !!access.finance;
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
    remittances: T("汇款分摊", "Remittance allocations"),
    freights: T("海运费", "Ocean freight"),
    freightPayments: T("海运付款", "Freight payments"),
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
          .filter(([k]) => finance || k.startsWith("freight"))
          .map(([k, n]) => (
            <button
              aria-pressed={tab === k}
              className="btn"
              key={k}
              onClick={() => {
                if (k === tab) return;
                setTab(k);
                setQuery("");
                setStatus("");
                setApprovalError(null);
              }}
            >
              {n}
            </button>
          ))}
      </div>
      {(finance || tab !== "freightPayments") && (
        <details
          key={tab}
          className={tab === "bills" ? "trade-invoice" : undefined}
        >
          <summary>{createLabels[tab]}</summary>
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
            <TradeForm
              title={T("对外汇款", "Outgoing remittance")}
              fields={[
                { key: "company", label: T("收款公司", "Payee company") },
                ...common,
                ...Array.from({ length: allocationCount }, (_, i): Field[] => [
                  {
                    key: "bill" + i,
                    label: T("分摊账单 ", "Bill to allocate ") + (i + 1),
                    choices: options(
                      bills.filter((b) => b.paid < b.amount),
                      "invoice",
                    ),
                  },
                  {
                    key: "part" + i,
                    label: T("分摊金额", "Allocation amount"),
                    type: "number",
                  },
                ]).flat(),
              ]}
              save={(v) =>
                run("remittance-create", {
                  ...v,
                  allocations: Array.from(
                    { length: allocationCount },
                    (_, i) => ({ id: v["bill" + i], amount: v["part" + i] }),
                  ),
                })
              }
            >
              <button
                type="button"
                className="btn"
                disabled={allocationCount >= 100}
                onClick={() => count((n) => Math.min(100, n + 1))}
              >
                {T("添加分摊行 ", "Add allocation ")}
              </button>
              {allocationCount > 1 && (
                <button
                  className="btn"
                  type="button"
                  onClick={() => count((n) => n - 1)}
                >
                  {T("移除末行 ", "Remove last allocation ")}
                </button>
              )}
            </TradeForm>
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
        </details>
      )}
      <div className="trade-filters">
        <input
          ref={searchField}
          type="search"
          aria-label={T("查找账单或货代", "Find a bill or forwarder")}
          placeholder={T(
            "搜索货代、发票、工作号或参考号",
            "Search forwarder, invoice, job or reference",
          )}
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
      {visibleRows.length === 0 && (
        <div className="trade-empty">
          <p role="status">
            {query || status
              ? T("没有符合筛选条件的记录。", "No records match these filters.")
              : T("当前视图暂无记录。", "There are no records in this view.")}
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
          <details key={r.id} open={target?.id === r.id || undefined}>
            <summary>
              {r.company || r.forwarder || r.reference} ·{" "}
              {r.invoice || r.workNo || r.date} · {r.currency} {r.amount}{" "}
              {state && T(state, paidLabels[state])}
            </summary>
            <p>
              {r.id} ·{" "}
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
              <button
                className="btn"
                onClick={() =>
                  run("freight-approve", { id: r.id })
                    .then(() => setApprovalError(null))
                    .catch(setApprovalError)
                }
              >
                {T("确认海运费 ", "Approve freight ")}
              </button>
            )}
            <Attachment kind={tab} row={r} run={run} />
          </details>
        );
      })}
    </section>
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
