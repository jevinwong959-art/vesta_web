import React, { useState } from "react";
import { TradeForm, type Entry, type Execute } from "./trade-forms";
export function Commissions({
  data,
  user,
  run,
}: {
  data: Record<string, Entry[]>;
  user: Entry;
  run: Execute;
}) {
  const rows = data.commissionSummary || [],
    rates = data.commissionRates?.[0] || {},
    finance = data.tradeAccess?.[0]?.finance;
  const [selected, setSelected] = useState<string[]>([]);
  const name = (id: string) =>
    data.tradeStaff?.find((s) => s.id === id)?.name || id;
  return (
    <section className="card trade-panel">
      <h3>按销售导出工作簿</h3>
      {Array.from(new Set(rows.map((r) => r.salesperson))).map((id) => (
        <label key={id}>
          <input
            type="checkbox"
            checked={selected.includes(id)}
            onChange={(e) =>
              setSelected(
                e.target.checked
                  ? [...selected, id]
                  : selected.filter((v) => v !== id),
              )
            }
          />
          {name(id)}{" "}
        </label>
      ))}
      {selected.length > 0 && (
        <a
          className="btn"
          href={
            "/api/v1/sales-report.xlsx?sales=" +
            encodeURIComponent(selected.join(","))
          }
        >
          下载 Excel
        </a>
      )}
      {user.role === "owner" && (
        <details>
          <summary>默认提成率</summary>
          <TradeForm
            title="新分类订单适用"
            fields={[
              {
                key: "custom",
                label: "定制品 %",
                value: rates.custom,
                type: "number",
              },
              {
                key: "standard",
                label: "普通品 %",
                value: rates.standard,
                type: "number",
              },
            ]}
            save={(v) => run("commission-rates", v)}
          />
        </details>
      )}
      {rows.map((r) => (
        <details key={r.id}>
          <summary>
            {r.id} · {name(r.salesperson)} ·{" "}
            {r.category ? r.rate + "%" : "未设置"} · 可发 {r.currency}{" "}
            {r.payable}
          </summary>
          <p>
            订单 {r.orderTotal} · 核实回款 {r.collected} · 总提成 {r.due} ·
            已释放 {r.earned} · 已发 {r.paid} · 待核对 {r.overpaid}
          </p>
          {r.payouts.map((p: Entry) => (
            <p key={p.id}>
              {p.date} · {p.reference} · {p.amount}
            </p>
          ))}
          {finance && !r.category && (
            <TradeForm
              title="确定订单提成"
              fields={[
                {
                  key: "category",
                  label: "订单类别",
                  choices: [
                    ["custom", "定制品"],
                    ["standard", "普通品"],
                  ],
                },
              ]}
              save={(v) => run("commission-classify", { ...v, id: r.id })}
            />
          )}
          {finance && r.payable > 0 && (
            <TradeForm
              title="登记发放"
              fields={[
                { key: "reference", label: "付款参考号" },
                { key: "amount", label: "发放金额", type: "number" },
                { key: "date", label: "付款日期", type: "date" },
              ]}
              save={(v) => run("commission-pay", { ...v, id: r.id })}
            />
          )}
        </details>
      ))}
    </section>
  );
}
