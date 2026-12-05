import React, { useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronRight,
  Download,
  SlidersHorizontal,
} from "lucide-react";
import { commissionAmounts } from "../server/commission-calculation";
import { TradeForm, type Entry, type Execute } from "./trade-forms";
import { useTradeLanguage, type Translate } from "./trade-language";
import "./commissions.css";

type Totals = {
  currency: string;
  orderCount: number;
  salesTotal: number;
  due: number;
  payable: number;
  paid: number;
  overpaid: number;
  unclassifiedCount: number;
};
type Person = { id: string; name: string; active: boolean; totals: Totals[] };
const formatMoney = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const money = (value: number) => formatMoney.format(value);
const pendingOnly = (g: Totals) =>
  g.unclassifiedCount > 0 && g.unclassifiedCount === g.orderCount;

function payoutState(g: Totals, T: Translate) {
  if (g.overpaid > 0) return { label: T("待核对", "Reconcile"), tone: "warn" };
  if (pendingOnly(g))
    return { label: T("待分类", "Awaiting rate"), tone: "muted" };
  if (g.paid > 0 && (g.paid < g.due || g.unclassifiedCount))
    return { label: T("部分发放", "Partially paid"), tone: "partial" };
  if (g.paid > 0) return { label: T("已发放", "Paid"), tone: "paid" };
  if (g.payable > 0)
    return { label: T("待发放", "Ready to pay"), tone: "partial" };
  if (g.due > 0)
    return { label: T("待回款释放", "Awaiting receipts"), tone: "muted" };
  if (g.unclassifiedCount)
    return { label: T("待分类", "Awaiting rate"), tone: "muted" };
  return { label: T("无应发提成", "No commission due"), tone: "muted" };
}

function PersonAmounts({
  group,
  personal = false,
}: {
  group: Totals;
  personal?: boolean;
}) {
  const T = useTradeLanguage();
  const g = group;
  const state = payoutState(g, T);
  return (
    <dl className={"comm-amounts" + (personal ? " personal" : "")}>
      <div className="comm-currency">
        <dt>{T("币种", "Currency")}</dt>
        <dd>{g.currency}</dd>
      </div>
      <div className="comm-sales">
        <dt>{T("销售额", "Sales")}</dt>
        <dd>{money(g.salesTotal)}</dd>
      </div>
      <div>
        <dt>{T("订单提成", "Commission")}</dt>
        <dd>{pendingOnly(g) ? "—" : money(g.due)}</dd>
        {g.unclassifiedCount > 0 && (
          <small>
            {g.unclassifiedCount} {T("单待分类", "awaiting rate")}
          </small>
        )}
      </div>
      <div>
        <dt>{T("已发放", "Paid")}</dt>
        <dd>{money(g.paid)}</dd>
      </div>
      <div className="comm-payment-state">
        <dt>{T("发放状态", "Payout status")}</dt>
        <dd>
          <span className={"comm-state " + state.tone}>{state.label}</span>
        </dd>
        {(g.payable > 0 || g.overpaid > 0) && (
          <small>
            {g.overpaid > 0 ? T("超发", "Excess") : T("可发", "Payable")}{" "}
            {money(g.overpaid || g.payable)}
          </small>
        )}
      </div>
    </dl>
  );
}

function PeopleLedger({
  people,
  onSelect,
}: {
  people: Person[];
  onSelect: (id: string) => void;
}) {
  const T = useTradeLanguage();
  return (
    <div className="comm-roster">
      <div className="comm-roster-head" aria-hidden="true">
        <span>{T("销售人员", "Salesperson")}</span>
        <div>
          {[
            T("币种", "Currency"),
            T("销售额", "Sales"),
            T("订单提成", "Commission"),
            T("已发放", "Paid"),
            T("发放状态", "Payout status"),
          ].map((title) => (
            <span key={title}>{title}</span>
          ))}
        </div>
      </div>
      {people.map((person) => (
        <article key={person.id} className="comm-person">
          <div className="comm-person-name">
            <button
              className="comm-open"
              data-person={person.id}
              onClick={() => onSelect(person.id)}
            >
              {person.name}
              <ChevronRight size={16} aria-hidden="true" />
            </button>
            <small>
              {person.totals.reduce((n, g) => n + g.orderCount, 0)}{" "}
              {T("笔销售订单", "sales orders")}
              {person.active === false && " · " + T("已停用", "Inactive")}
            </small>
          </div>
          <div className="comm-person-totals">
            {person.totals.map((g) => (
              <PersonAmounts key={g.currency} group={g} />
            ))}
            {!person.totals.length && (
              <span className="comm-empty-metrics">
                {T("暂无销售业绩", "No sales yet")}
              </span>
            )}
          </div>
        </article>
      ))}
      {!people.length && (
        <p className="trade-empty">
          {T("当前范围内没有销售人员。", "No salespeople in this scope.")}
        </p>
      )}
    </div>
  );
}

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
  const people = (data.commissionPeople || []) as Person[];
  const rows = data.commissionSummary || [];
  const rates = data.commissionRates?.[0] || {};
  const finance = data.tradeAccess?.[0]?.finance;
  const [salesperson, setSalesperson] = useState("");
  const isSales = user.role === "sales";
  const person = people.find((p) => p.id === (isSales ? user.id : salesperson));
  const directory = !isSales && !person;
  const personNames = new Map(people.map((p) => [p.id, p.name]));
  const [view, setView] = useState<"orders" | "payments">("orders");
  const [selected, setSelected] = useState<string[]>([]);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [editRates, setEditRates] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const openPerson = (id: string) => {
    setSalesperson(id);
    setSearch("");
    setExpanded(null);
    setPage(0);
    setSelected([]);
    setEditRates(false);
    setReportOpen(false);
    setView("orders");
    requestAnimationFrame(() => {
      if (!id) {
        const button = Array.from(
          panel.current?.querySelectorAll<HTMLButtonElement>(".comm-open") ||
            [],
        ).find((b) => b.dataset.person === person?.id);
        if (button) {
          button.focus();
          return;
        }
      }
      heading.current?.focus();
    });
  };
  const currentRows = rows.filter((row) => row.salesperson === person?.id);
  const ids = Array.from(
    new Set<string>(
      (directory ? rows : currentRows).map((row) => row.salesperson),
    ),
  );
  const exportIds = ids.filter((id) => selected.includes(id));
  const needle = search.trim().toLocaleLowerCase();
  const filtered = currentRows
    .filter((row) =>
      [
        row.pi,
        row.po,
        row.invoice,
        row.id,
        row.customerName,
        row.customerNameEn,
      ].some((v) =>
        String(v || "")
          .toLocaleLowerCase()
          .includes(needle),
      ),
    )
    .sort(
      (a, b) =>
        String(b.orderDate || "").localeCompare(String(a.orderDate || "")) ||
        String(a.id).localeCompare(String(b.id)),
    );
  const payouts =
    view === "payments"
      ? filtered
          .flatMap((row) =>
            (row.payouts as Entry[]).map((payment) => ({ row, payment })),
          )
          .sort((a, b) =>
            String(b.payment.date).localeCompare(String(a.payment.date)),
          )
      : [];
  const count = view === "orders" ? filtered.length : payouts.length;
  const pages = Math.max(1, Math.ceil(count / 25));
  const index = Math.min(page, pages - 1);
  const customer = (r: Entry) =>
    T(r.customerName, r.customerNameEn || r.customerName) || r.customer;
  const classification = (row: Entry, category: string) => ({
    rate: rates[category],
    ...commissionAmounts(
      row.orderTotal,
      rates[category],
      row.releaseBasisCents,
      Math.round(row.paid * 100),
    ),
  });
  return (
    <section ref={panel} className="card trade-panel comm-panel">
      {!directory && !isSales && (
        <button className="comm-back" onClick={() => openPerson("")}>
          <ArrowLeft size={15} aria-hidden="true" />
          {T("返回人员总览", "Back to salespeople")}
        </button>
      )}
      <div className="comm-heading">
        <div>
          <h2 tabIndex={-1} ref={heading}>
            {directory
              ? T("销售人员业绩", "Sales performance by person")
              : isSales
                ? T("业绩与提成明细", "Performance and commission details")
                : person?.name}
          </h2>
          <p>
            {directory
              ? people.length + " " + T("位销售人员", "salespeople")
              : (isSales ? (person?.name || user.name) + " · " : "") +
                currentRows.length +
                " " +
                T("笔订单", "orders")}
          </p>
        </div>
        <div className="ledger-actions">
          <details className="comm-basis">
            <summary>{T("提成结算说明", "How commission is settled")}</summary>
            <p>
              {T(
                "订单分类后锁定费率。订单总额乘以锁定费率得到订单提成。结清前按已核实并核销的预付款比例释放，结清后释放全部；当前可发为已释放金额扣除已发放金额，各币种分别结算。",
                "Classification locks the rate. Total commission equals the order value times that rate. Verified and allocated deposits release a proportional amount. Full settlement releases the balance. Currently payable is the released amount less payouts, tracked separately by currency.",
              )}
            </p>
          </details>
          {user.role === "owner" && (
            <button
              className="btn"
              aria-expanded={editRates}
              onClick={() => setEditRates(!editRates)}
            >
              <SlidersHorizontal size={15} aria-hidden="true" />
              {T("默认提成率", "Default commission rates")}
            </button>
          )}
          <button
            className="btn"
            disabled={!ids.length}
            aria-expanded={reportOpen}
            onClick={() => {
              if (!reportOpen && !directory) setSelected(ids);
              setReportOpen(!reportOpen);
            }}
          >
            <Download size={15} aria-hidden="true" />
            {T("导出 Excel", "Export Excel")}
          </button>
        </div>
      </div>
      {reportOpen && (
        <fieldset className="ledger-export">
          <legend>
            {T("选择要导出的销售", "Select salespeople to export")}
          </legend>
          <button
            type="button"
            className="btn"
            onClick={() =>
              setSelected(exportIds.length === ids.length ? [] : ids)
            }
          >
            {exportIds.length === ids.length
              ? T("清除选择", "Clear selection")
              : T("全选", "Select all")}
          </button>
          <span aria-live="polite">
            {T("已选", "Selected")} {exportIds.length} / {ids.length}
          </span>
          {ids.map((id) => (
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
              {personNames.get(id) || id}{" "}
            </label>
          ))}
          {exportIds.length > 0 && (
            <a
              className="btn"
              href={
                "/api/v1/sales-report.xlsx?sales=" +
                encodeURIComponent(exportIds.join(","))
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

      {directory ? (
        <PeopleLedger people={people} onSelect={openPerson} />
      ) : (
        <>
          {!!person?.totals.length && (
            <div className="comm-personal-totals">
              {person.totals.map((g) => (
                <PersonAmounts key={g.currency} group={g} personal />
              ))}
            </div>
          )}
          {currentRows.length > 0 && (
            <div className="comm-orders-header">
              <div
                className="comm-tabs"
                role="group"
                aria-label={T("提成视图", "Commission view")}
              >
                {(["orders", "payments"] as const).map((key) => (
                  <button
                    key={key}
                    aria-pressed={view === key}
                    onClick={() => {
                      setView(key);
                      setPage(0);
                      setExpanded(null);
                    }}
                  >
                    {key === "orders"
                      ? T("订单明细", "Orders")
                      : T("发放记录", "Payout history")}
                  </button>
                ))}
              </div>
              {
                <input
                  type="search"
                  value={search}
                  aria-label={T("查找客户或单据", "Find customer or document")}
                  placeholder={T(
                    "查找客户、PI、PO、发票号",
                    "Find customer, PI, PO or invoice",
                  )}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(0);
                    setExpanded(null);
                  }}
                />
              }
            </div>
          )}
          {search && (
            <p className="comm-search-count" role="status">
              {count}{" "}
              {view === "orders"
                ? T("笔订单", "orders")
                : T("笔发放", "payments")}
            </p>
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

          {!count && (
            <p className="trade-empty">
              {view === "payments"
                ? T("当前范围内没有发放记录。", "No payouts in this selection.")
                : search
                  ? T("没有匹配的订单。", "No matching orders.")
                  : T(
                      "暂无销售订单，暂无可发提成。",
                      "No sales orders or payable commission yet.",
                    )}
            </p>
          )}
          {view === "payments" && count > 0 && (
            <div className="payout-history">
              {payouts
                .slice(index * 25, (index + 1) * 25)
                .map(({ row, payment }) => (
                  <article key={payment.id}>
                    <div>
                      <strong>{customer(row)}</strong>
                      <small>{row.pi || row.id}</small>
                    </div>
                    <div>
                      {payment.date}
                      <small>{payment.reference}</small>
                    </div>
                    <strong>
                      {row.currency} {money(payment.amount)}
                    </strong>
                  </article>
                ))}
            </div>
          )}
          {view === "orders" && count > 0 && (
            <div className="commission-ledger">
              <div className="commission-columns" aria-hidden="true">
                {[
                  T("客户 / 订单", "Customer / order"),
                  T("订单金额", "Order total"),
                  T("订单提成", "Commission"),
                  T("发放情况", "Payout"),
                  T("操作", "Action"),
                ].map((h) => (
                  <strong key={h}>{h}</strong>
                ))}
              </div>
              {filtered.slice(index * 25, (index + 1) * 25).map((r) => {
                const order = data.orders?.find((o) => o.id === r.id);
                const items = (r.items || []) as Entry[];
                const first = items[0];
                const firstName =
                  first &&
                  (T(
                    first.name || first.sku,
                    first.en || first.name || first.sku,
                  ) ||
                    first.product);
                const cancelled = r.status === "cancelled";
                return (
                  <article className="commission-record" key={r.id}>
                    <div className="commission-line">
                      <div className="comm-order-identity">
                        <strong>{customer(r)}</strong>
                        {order ? (
                          <button
                            className="ledger-link"
                            onClick={() => openOrder({ ...order, id: r.id })}
                          >
                            {r.pi || r.id}
                            <ArrowUpRight size={13} aria-hidden="true" />
                          </button>
                        ) : (
                          <span>{r.pi || r.id}</span>
                        )}
                        {first && (
                          <small>
                            {firstName} × {first.qty}
                            {items.length > 1 &&
                              " · " + items.length + " " + T("项商品", "items")}
                          </small>
                        )}
                      </div>
                      <div>
                        <span className="comm-mobile-key">
                          {T("订单金额", "Order total")}
                        </span>
                        <b>
                          {r.currency} {money(r.orderTotal)}
                        </b>
                        <small>
                          {cancelled
                            ? T(
                                "已取消 · 不计销售额",
                                "Cancelled · excluded from sales",
                              )
                            : T("核实回款", "Verified receipts") +
                              " " +
                              money(r.collected)}
                        </small>
                      </div>
                      <div>
                        <span className="comm-mobile-key">
                          {T("订单提成", "Commission")}
                        </span>
                        <b>
                          {cancelled
                            ? "—"
                            : r.category
                              ? money(r.due)
                              : T("待分类", "Awaiting rate")}
                        </b>
                        {r.category && (
                          <small>
                            {r.category === "custom"
                              ? T("定制", "Custom")
                              : T("普通", "Standard")}{" "}
                            · {r.rate}%
                          </small>
                        )}
                      </div>
                      <div>
                        <span className="comm-mobile-key">
                          {T("发放情况", "Payout")}
                        </span>
                        <span>
                          {T("已发", "Paid")} {money(r.paid)}
                        </span>
                        {r.overpaid > 0 ? (
                          <small className="ledger-warning">
                            {T("待核对", "Excess")} {money(r.overpaid)}
                          </small>
                        ) : (
                          r.category && (
                            <small>
                              {T("可发", "Payable")} {money(r.payable)}
                            </small>
                          )
                        )}
                      </div>
                      <button
                        className="btn"
                        aria-expanded={expanded === r.id}
                        onClick={() =>
                          setExpanded(expanded === r.id ? null : r.id)
                        }
                      >
                        {expanded === r.id
                          ? T("收起", "Close")
                          : T("提成详情", "Commission details")}
                      </button>
                    </div>
                    {expanded === r.id && (
                      <div className="commission-detail">
                        <dl className="comm-order-facts">
                          {[
                            [
                              T("订单日期", "Order date"),
                              r.orderDate
                                ? new Date(r.orderDate).toLocaleDateString(
                                    "en-CA",
                                    { timeZone: "Asia/Shanghai" },
                                  )
                                : "",
                            ],
                            ["PO", r.po],
                            [T("发票", "Invoice"), r.invoice],
                            [
                              T("已释放", "Released"),
                              r.currency + " " + money(r.earned),
                            ],
                          ].map(([label, value]) => (
                            <div key={label}>
                              <dt>{label}</dt>
                              <dd>{value || "—"}</dd>
                            </div>
                          ))}
                        </dl>
                        {items.length > 0 && (
                          <ul className="comm-items">
                            {items.map((item, i) => (
                              <li key={i}>
                                <span>
                                  {T(
                                    item.name || item.sku,
                                    item.en || item.name || item.sku,
                                  ) || item.product}
                                  {(item.spec || item.specEn) &&
                                    " · " +
                                      T(
                                        item.spec || item.specEn,
                                        item.specEn || item.spec,
                                      )}
                                </span>
                                <span>
                                  {item.qty} {item.unit} × {r.currency}{" "}
                                  {money(item.price)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                        {r.payouts.map((p: Entry) => (
                          <p key={p.id}>
                            {p.date} · {p.reference} · {r.currency}{" "}
                            {money(p.amount)}
                          </p>
                        ))}
                        {finance && !cancelled && !r.category && (
                          <TradeForm
                            title={T("确定订单提成", "Set order commission")}
                            submit={T(
                              "确认并锁定费率",
                              "Confirm and lock rate",
                            )}
                            preview={(v) => {
                              if (!v.category) return null;
                              const amounts = classification(r, v.category);
                              return (
                                <div
                                  className="trade-preview"
                                  aria-live="polite"
                                >
                                  <dl className="trade-decision">
                                    <div className="trade-decision-primary">
                                      <dt>{T("锁定费率", "Rate to lock")}</dt>
                                      <dd>{amounts.rate}%</dd>
                                    </div>
                                    <div>
                                      <dt>
                                        {T("当前可发", "Currently payable")}
                                      </dt>
                                      <dd>
                                        {r.currency}{" "}
                                        {amounts.payable.toFixed(2)}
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
                            save={(v) =>
                              run("commission-pay", { ...v, id: r.id })
                            }
                          />
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}
