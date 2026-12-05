import { useTradeLanguage } from "./trade-language";
import React, { useState } from "react";
import { commissionAmounts } from "../server/commission-calculation";
import { TradeForm, type Entry, type Execute } from "./trade-forms";
export function Commissions({
  data,
  user,
  openOrder,
  run,
}: {
  data: Record<string, Entry[]>;
  user: Entry;
  openOrder: (order: { id: string; [key: string]: any }) => void;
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
  const [reportOpen, setReportOpen] = useState(false);
  const money = (value: number) =>
    Number(value).toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  const totals = ["CNY", "USD"].map((currency) => {
    const group = rows.filter((row) => row.currency === currency);
    const sum = (field: string) =>
      group.reduce((n, row) => n + Math.round(row[field] * 100), 0) / 100;
    return {
      currency,
      payable: sum("payable"),
      earned: sum("earned"),
      paid: sum("paid"),
      overpaid: sum("overpaid"),
    };
  });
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
      <table className="commission-rollup">
        <caption>{T("提成汇总", "Commission summary")}</caption>
        <thead>
          <tr>
            {[
              T("币种", "Currency"),
              T("当前可发", "Payable now"),
              T("已释放", "Released"),
              T("已发放", "Paid"),
            ].map((h) => (
              <th scope="col" key={h}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {totals.map((g) => (
            <tr key={g.currency}>
              <th scope="row">{g.currency}</th>
              <td className="payable-value">{money(g.payable)}</td>
              <td>{money(g.earned)}</td>
              <td>{money(g.paid)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {totals
        .filter((g) => g.overpaid > 0)
        .map((g) => (
          <p className="ledger-warning" key={g.currency}>
            {T("已发超出释放额，待核对", "Excess payouts to reconcile")} ·{" "}
            {g.currency} {money(g.overpaid)}
          </p>
        ))}
      <div className="ledger-heading">
        <h2>{T("订单提成明细", "Commission by order")}</h2>
        <div className="ledger-actions">
          {user.role === "owner" && (
            <button
              className="btn"
              aria-expanded={editRates}
              onClick={() => setEditRates(!editRates)}
            >
              {T("默认提成率", "Default commission rates")}
            </button>
          )}
          <button
            className="btn"
            disabled={!rows.length}
            aria-expanded={reportOpen}
            onClick={() => setReportOpen(!reportOpen)}
          >
            {T("导出 Excel", "Export Excel")}
          </button>
        </div>
      </div>
      {reportOpen && (
        <fieldset className="ledger-export">
          <legend>
            {T("选择要导出的销售", "Select salespeople to export")}
          </legend>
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
        </fieldset>
      )}
      {user.role === "owner" && editRates && (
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
      {!rows.length && (
        <p className="trade-empty">
          {T(
            "暂无可见订单。已有订单会自动列入提成明细。",
            "Orders in your scope will appear here automatically.",
          )}
        </p>
      )}
      {rows.length > 0 && (
        <div className="commission-ledger">
          {rows.slice(index * 25, (index + 1) * 25).map((r) => {
            const order = data.orders?.find((o) => o.id === r.id);
            return (
              <article className="commission-record" key={r.id}>
                <div className="commission-line">
                  <div>
                    <small>{T("销售 / 订单", "Sales / order")}</small>
                    <strong>{name(r.salesperson)}</strong>
                    {order ? (
                      <button
                        className="ledger-link"
                        onClick={() => openOrder({ ...order, id: r.id })}
                      >
                        {r.pi || r.id}
                      </button>
                    ) : (
                      <span>{r.pi || r.id}</span>
                    )}
                  </div>
                  <div>
                    <small>{T("核实回款", "Verified receipts")}</small>
                    {r.currency} {money(r.collected)}
                  </div>
                  <div>
                    <small>{T("费率", "Rate")}</small>
                    {r.category ? r.rate + "%" : T("未设置", "Not set")}
                  </div>
                  <div>
                    <small>{T("当前可发", "Payable now")}</small>
                    <strong className="payable-value">
                      {r.currency} {money(r.payable)}
                    </strong>
                  </div>
                  <button
                    className="btn"
                    aria-expanded={expanded === r.id}
                    onClick={() => setExpanded(expanded === r.id ? null : r.id)}
                  >
                    {expanded === r.id
                      ? T("收起", "Close")
                      : T("提成详情", "Commission details")}
                  </button>
                </div>
                {expanded === r.id && (
                  <div className="commission-detail">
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
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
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
