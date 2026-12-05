import { useTradeLanguage } from "./trade-language";
import React, { useState } from "react";
import { commissionAmounts } from "../server/commission-calculation";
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
  const T = useTradeLanguage();
  const rows = data.commissionSummary || [],
    rates = data.commissionRates?.[0] || {},
    finance = data.tradeAccess?.[0]?.finance;
  const [selected, setSelected] = useState<string[]>([]);
  const [page, setPage] = useState(0),
    [expanded, setExpanded] = useState<string | null>(null),
    [editRates, setEditRates] = useState(false);
  const pages = Math.max(1, Math.ceil(rows.length / 25)),
    index = Math.min(page, pages - 1);
  const name = (id: string) =>
    data.tradeStaff?.find((s) => s.id === id)?.name || id;
  const classification = (row: Entry, category: string) => {
    const rate = rates[category];
    return {
      rate,
      ...commissionAmounts(
        row.orderTotal,
        rate,
        row.releaseBasisCents,
        Math.round(row.paid * 100),
      ),
    };
  };
  return (
    <section className="card trade-panel">
      <h3>{T("按销售导出工作簿", "Export workbook by salesperson")}</h3>
      <p>
        {!rows.length
          ? T(
              "当前可见范围内没有订单。订单建立后可按销售导出报表。",
              "There are no orders in your scope. Once an order is created, you can export a report by salesperson.",
            )
          : !selected.length
            ? T(
                "请选择要导出的销售。",
                "Select the salespeople to include in the report.",
              )
            : null}
      </p>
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
          {T("下载 Excel ", "Download Excel ")}
        </a>
      )}
      {user.role === "owner" && (
        <details onToggle={(e) => setEditRates(e.currentTarget.open)}>
          <summary>{T("默认提成率", "Default commission rates")}</summary>
          {editRates && (
            <TradeForm
              title={T("新分类订单适用", "Rates for newly classified orders")}
              fields={[
                {
                  key: "custom",
                  label: T("定制品 %", "Custom items (%)"),
                  value: rates.custom,
                  type: "number",
                },
                {
                  key: "standard",
                  label: T("普通品 %", "Standard items (%)"),
                  value: rates.standard,
                  type: "number",
                },
              ]}
              save={(v) => run("commission-rates", v)}
            />
          )}
        </details>
      )}
      {rows.slice(index * 25, (index + 1) * 25).map((r) => (
        <details
          key={r.id}
          open={expanded === r.id}
          onToggle={(e) => {
            if (e.currentTarget.open) setExpanded(r.id);
            else setExpanded((id) => (id === r.id ? null : id));
          }}
        >
          <summary>
            {r.id} · {name(r.salesperson)} ·{" "}
            {r.category ? r.rate + "%" : T("未设置", "Not set")}
            {T(" · 可发 ", " · Payable ")}
            {r.currency} {r.payable}
          </summary>
          {expanded === r.id && (
            <>
              <p>
                {T("订单 ", "Order ")}
                {r.orderTotal}
                {T(" · 核实回款 ", " · Verified receipts ")}
                {r.collected}
                {T(" · 总提成 ", " · Total commission ")}
                {r.due}
                {T(" · 已释放 ", " · Released ")}
                {r.earned}
                {T(" · 已发 ", " · Paid ")}
                {r.paid}
                {T(" · 待核对 ", " · Excess to reconcile ")}
                {r.overpaid}
              </p>
              {r.payouts.map((p: Entry) => (
                <p key={p.id}>
                  {p.date} · {p.reference} · {p.amount}
                </p>
              ))}
              {finance && !r.category && (
                <TradeForm
                  title={T("确定订单提成", "Set order commission")}
                  submit={T("确认并锁定费率", "Confirm and lock rate")}
                  preview={(v) => {
                    if (!v.category) return null;
                    const amounts = classification(r, v.category);
                    return (
                      <div className="trade-preview" aria-live="polite">
                        <dl className="trade-decision">
                          <div className="trade-decision-primary">
                            <dt>{T("锁定费率", "Rate to lock")}</dt>
                            <dd>{amounts.rate}%</dd>
                          </div>
                          <div>
                            <dt>{T("当前可发", "Currently payable")}</dt>
                            <dd>
                              {r.currency} {amounts.payable.toFixed(2)}
                            </dd>
                          </div>
                          <div>
                            <dt>{T("总提成", "Total commission")}</dt>
                            <dd>
                              {r.currency} {amounts.due.toFixed(2)}
                            </dd>
                          </div>
                        </dl>
                        <p>
                          {T(
                            "确认后类别与费率将锁定。",
                            "Confirmation locks the category and rate.",
                          )}
                        </p>
                      </div>
                    );
                  }}
                  fields={[
                    {
                      key: "category",
                      label: T("订单类别", "Order category"),
                      choices: [
                        ["custom", T("定制品", "Custom")],
                        ["standard", T("普通品", "Standard")],
                      ],
                    },
                  ]}
                  save={(v) =>
                    run("commission-classify", {
                      ...v,
                      id: r.id,
                      expected: classification(r, v.category),
                    })
                  }
                />
              )}
              {finance && r.payable > 0 && (
                <TradeForm
                  title={T("登记发放", "Record payout")}
                  fields={[
                    {
                      key: "reference",
                      label: T("付款参考号", "Payment reference"),
                    },
                    {
                      key: "amount",
                      label: T("发放金额", "Payout amount"),
                      type: "number",
                    },
                    {
                      key: "date",
                      label: T("付款日期", "Payment date"),
                      type: "date",
                    },
                  ]}
                  save={(v) => run("commission-pay", { ...v, id: r.id })}
                />
              )}
            </>
          )}
        </details>
      ))}
      {pages > 1 && (
        <nav aria-label={T("提成分页", "Commission pages")}>
          <button
            className="btn"
            disabled={index === 0}
            onClick={() => {
              setPage(index - 1);
              setExpanded(null);
            }}
          >
            {T("上一页", "Previous")}
          </button>{" "}
          {index + 1} / {pages}{" "}
          <button
            className="btn"
            disabled={index + 1 >= pages}
            onClick={() => {
              setPage(index + 1);
              setExpanded(null);
            }}
          >
            {T("下一页", "Next")}
          </button>
        </nav>
      )}
    </section>
  );
}
