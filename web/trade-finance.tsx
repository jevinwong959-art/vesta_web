import React, { useState } from "react";
import { TradeForm, type Execute, type Entry, type Field } from "./trade-forms";
export const currencies: [string, string][] = [
  ["CNY", "CNY"],
  ["USD", "USD"],
];
const curr: Field = { key: "currency", label: "币种", choices: currencies },
  amount: Field = { key: "amount", label: "金额", type: "number" };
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
  const [error, setError] = useState("");
  return (
    <div>
      {row.attachment && (
        <a href={"/api/v1/trade/" + kind + "/" + row.id + "/file"}>
          {row.attachment.name}
        </a>
      )}{" "}
      <label>
        附 PDF{" "}
        <input
          type="file"
          accept="application/pdf"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            try {
              if (file.size > 5 * 1024 * 1024) throw Error("请选择 5MB 内 PDF");
              const content = await new Promise<string>((ok, no) => {
                const reader = new FileReader();
                reader.onload = () => ok(String(reader.result).split(",")[1]);
                reader.onerror = no;
                reader.readAsDataURL(file);
              });
              await run(kind === "tasks" ? "task-file" : "trade-file", {
                id: row.id,
                kind,
                name: file.name,
                content,
              });
              setError("");
            } catch (err) {
              setError(String(err));
            }
          }}
        />
      </label>
      {error}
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
  const access = data.tradeAccess?.[0] || {},
    [query, setQuery] = useState(target?.id || ""),
    [status, setStatus] = useState(""),
    [freightId, setFreight] = useState(""),
    [allocationCount, count] = useState(1);
  const [tab, setTab] = useState(
    target?.kind || (access.finance ? "bills" : "freights"),
  );
  const finance = !!access.finance;
  const names: Record<string, string> = {
    bills: "供应商账单",
    remittances: "汇款分摊",
    freights: "海运费",
    freightPayments: "海运付款",
  };
  const rows = data[tab] || [],
    bills = data.bills || [],
    freights = data.freights || [],
    old = freights.find((f) => f.id === freightId);
  const common = [
    { key: "reference", label: "付款参考号" },
    { key: "date", label: "付款日期", type: "date" },
    curr,
    amount,
  ];
  const freightFields: Field[] = [
    { key: "forwarder", label: "货代" },
    { key: "workNo", label: "工作号" },
    ...Object.entries({
      carrier: "船公司",
      blNo: "提单号",
      origin: "起运港",
      destination: "目的港",
      container: "柜型／柜号",
    }).map(([key, label]) => ({ key, label, optional: true })),
    { key: "etd", label: "预计起运", type: "date" },
    { key: "eta", label: "预计到达", type: "date" },
    {
      key: "handler",
      label: "负责人",
      choices: options(data.tradeStaff || []),
    },
    curr,
    amount,
  ];
  return (
    <section className="card trade-panel">
      <div className="toolbar">
        {Object.entries(names)
          .filter(([k]) => finance || k.startsWith("freight"))
          .map(([k, n]) => (
            <button
              aria-pressed={tab === k}
              className="btn"
              key={k}
              onClick={() => {
                setTab(k);
                setQuery("");
                setStatus("");
              }}
            >
              {n}
            </button>
          ))}
      </div>
      {(finance || tab !== "freightPayments") && (
        <details key={tab}>
          <summary>
            {tab === "freights" ? "登记或编辑海运费" : "新增" + names[tab]}
          </summary>
          {tab === "bills" && (
            <TradeForm
              title="供应商发票"
              fields={[
                { key: "company", label: "收款公司" },
                { key: "invoice", label: "发票号" },
                { key: "issued", label: "开票日期", type: "date" },
                { key: "due", label: "到期日", type: "date" },
                curr,
                amount,
              ]}
              save={(v) => run("bill-create", v)}
            />
          )}
          {tab === "freights" && (
            <>
              <select
                aria-label="待编辑费用"
                value={freightId}
                onChange={(e) => setFreight(e.target.value)}
              >
                <option value="">新建海运费</option>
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
                title="航次与费用"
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
              title="对外汇款"
              fields={[
                { key: "company", label: "收款公司" },
                ...common,
                ...Array.from({ length: allocationCount }, (_, i): Field[] => [
                  {
                    key: "bill" + i,
                    label: "分摊账单 " + (i + 1),
                    choices: options(
                      bills.filter((b) => b.paid < b.amount),
                      "invoice",
                    ),
                  },
                  { key: "part" + i, label: "分摊金额", type: "number" },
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
                onClick={() => count((n) => Math.min(100, n + 1))}
              >
                添加分摊行
              </button>
              {allocationCount > 1 && (
                <button type="button" onClick={() => count((n) => n - 1)}>
                  移除末行
                </button>
              )}
            </TradeForm>
          )}
          {tab === "freightPayments" && finance && (
            <TradeForm
              title="登记已确认海运费的付款"
              fields={[
                {
                  key: "id",
                  label: "海运费",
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
      <div className="toolbar">
        <input
          aria-label="查找账单或货代"
          placeholder="搜索货代、发票、工作号或参考号"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {["freights", "bills"].includes(tab) && (
          <select
            aria-label="付款状态"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">全部状态</option>
            {["未付", "部分付款", "已付"].map((s) => (
              <option key={s}>{s}</option>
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
          导出 CSV
        </a>
      </div>
      {rows
        .filter((r) =>
          JSON.stringify(r).toLowerCase().includes(query.toLowerCase()),
        )
        .map((r) => {
          const state =
            r.paid === undefined
              ? ""
              : r.paid >= r.amount
                ? "已付"
                : r.paid
                  ? "部分付款"
                  : "未付";
          if (status && status !== state) return null;
          return (
            <details key={r.id} open={target?.id === r.id || undefined}>
              <summary>
                {r.company || r.forwarder || r.reference} ·{" "}
                {r.invoice || r.workNo || r.date} · {r.currency} {r.amount}{" "}
                {state}
              </summary>
              <p>
                {r.id} ·{" "}
                {r.paid !== undefined
                  ? "未付 " + (r.amount - r.paid).toFixed(2)
                  : r.reference}{" "}
                {r.due || r.eta} {r.approvedBy && "已确认"}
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
                    run("freight-approve", { id: r.id }).catch(() => {})
                  }
                >
                  确认海运费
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
  const [id, setId] = useState("");
  const g = (data.tradeGrants || []).find((r) => r.id === id);
  return (
    <details className="card trade-panel">
      <summary>财务与货代授权</summary>
      <select
        aria-label="内部账号"
        value={id}
        onChange={(e) => setId(e.target.value)}
      >
        <option value="">选择账号</option>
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
          title="业务授权"
          fields={["finance", "freight"].map((k): Field => ({
            key: k,
            label: k === "finance" ? "财务" : "货代",
            choices: [
              ["yes", "允许"],
              ["no", "关闭"],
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
