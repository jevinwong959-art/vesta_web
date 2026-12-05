import React from "react";
import {
  Banknote,
  CheckCheck,
  Clock3,
  FileCheck2,
  Plus,
  ReceiptText,
  Search,
  Wallet,
} from "lucide-react";
import { duePayment } from "./parity";
import { RecordsTable, EmptyState } from "./records-table";
import { LedgerAmounts, LedgerPanel, LedgerSummary } from "./settlement-ledger";
import "./receipt-ledger.css";

type Row = { id: string; [key: string]: any };
type Tab = "ledger" | "receivables";
export type ReceiptAction = "verify" | "allocate" | "unallocate" | "reverse";
export type ReceiptView = {
  tab: Tab;
  currency: string;
  ledger: { query: string; status: string };
  receivables: { query: string; status: string };
};

function allocatedCents(receipt: Row): number {
  return (receipt.allocations || []).reduce(
    (sum: number, allocation: { amount: number }) =>
      sum + Math.round(Number(allocation.amount) * 100),
    0,
  );
}

const cents = (amount: number) => Math.round(amount * 100);
const outstanding = (order: Row) => cents(order.total) - cents(order.paid || 0);

function metricAmounts(
  records: Row[],
  currencies: string[],
  getCents: (record: Row) => number,
) {
  const totals = new Map(currencies.map((currency) => [currency, 0]));
  for (const record of records)
    totals.set(
      record.currency,
      (totals.get(record.currency) || 0) + getCents(record),
    );
  return (
    <LedgerAmounts
      amounts={Array.from(totals, ([currency, amount]) => ({
        currency,
        amount: amount / 100,
      }))}
    />
  );
}

export default function ReceiptLedger({
  orders,
  receipts,
  customers,
  en,
  view,
  setView,
  busy,
  canVerify,
  onCreate,
  onDetails,
  onOrder,
  onAction,
}: {
  orders: Row[];
  receipts: Row[];
  customers: Row[];
  en: boolean;
  view: ReceiptView;
  setView: React.Dispatch<React.SetStateAction<ReceiptView>>;
  busy: boolean;
  canVerify: boolean;
  onCreate: (order?: Row) => void;
  onDetails: (receipt: Row) => void;
  onOrder: (order: Row, scope: Row[]) => void;
  onAction: (action: ReceiptAction, receipt: Row) => void;
}) {
  const T = (zh: string, english: string) => (en ? english : zh);
  const number = new Intl.NumberFormat(en ? "en-US" : "zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const isLedger = view.tab === "ledger";
  const filters = view[view.tab];
  const setFilters = (patch: Partial<typeof filters>) =>
    setView((current) => ({
      ...current,
      [current.tab]: { ...current[current.tab], ...patch },
    }));
  const accounts = new Map(customers.map((c) => [c.id, c]));
  const orderIndex = new Map(orders.map((o) => [o.id, o]));
  const name = (record: Row) => {
    const c = accounts.get(record.customer) || record.customerSnapshot;
    return (en ? c?.en || c?.name : c?.name) || record.customer || "—";
  };
  const activeOrders = orders.filter((o) => o.status !== "cancelled");
  const inCurrency = (r: Row) =>
    view.currency === "all" || r.currency === view.currency;
  const scoped = (isLedger ? receipts : activeOrders).filter(inCurrency);
  const currencies =
    view.currency === "all"
      ? Array.from(new Set(scoped.map((r) => String(r.currency)))).sort()
      : [view.currency];
  const amounts = (get: (r: Row) => number) =>
    metricAmounts(scoped, currencies, get);
  const metrics = isLedger
    ? [
        {
          label: T("待核实线索", "Pending verification"),
          value: amounts((r) => (r.status === "pending" ? cents(r.amount) : 0)),
          hint: T(
            "已提交、尚待核实的金额",
            "Submitted leads awaiting verification",
          ),
          icon: Clock3,
        },
        {
          label: T("已核实到账", "Verified receipts"),
          value: amounts((r) =>
            r.status === "verified" ? cents(r.amount) : 0,
          ),
          hint: T(
            "已扣除整笔冲正的回款",
            "Verified cash after receipt reversals",
          ),
          icon: Banknote,
        },
        {
          label: T("有效核销", "Effective allocations"),
          value: amounts((r) =>
            r.status === "verified" ? allocatedCents(r) : 0,
          ),
          hint: T(
            "已核实回款中已抵扣订单的金额",
            "Verified cash currently applied to orders",
          ),
          icon: CheckCheck,
        },
        {
          label: T("待分配余额", "Available to allocate"),
          value: amounts((r) =>
            r.status === "verified" ? cents(r.amount) - allocatedCents(r) : 0,
          ),
          hint: T(
            "已核实到账减去有效核销",
            "Verified cash less effective allocations",
          ),
          icon: Wallet,
        },
      ]
    : [
        {
          label: T("订单应收总额", "Order receivables"),
          value: amounts((o) => cents(o.total)),
          hint: T(
            "当前范围内的未取消订单",
            "All non-cancelled orders in your scope",
          ),
          icon: ReceiptText,
        },
        {
          label: T("订单已收", "Paid against orders"),
          value: amounts((o) => cents(o.paid || 0)),
          hint: T(
            "已入账期初及有效核销",
            "Opening balances and effective allocations",
          ),
          icon: FileCheck2,
        },
        {
          label: T("未结余额", "Outstanding balance"),
          value: amounts(outstanding),
          hint: T("订单金额减去订单已收", "Order totals less amounts paid"),
          icon: Wallet,
        },
        {
          label: T("逾期未结金额", "Overdue balance"),
          value: amounts((o) => (duePayment(o) ? outstanding(o) : 0)),
          hint: T(
            "超过尾款到期日的未结余额",
            "Outstanding after the balance due date",
          ),
          icon: Clock3,
        },
      ];
  const query = filters.query.trim().toLocaleLowerCase();
  const matches = (record: Row) => {
    if (!query) return true;
    const c = accounts.get(record.customer);
    const common = [
      record.id,
      c?.name,
      c?.en,
      record.customer,
      record.currency,
    ];
    const identities = (o: Row | undefined) =>
      o ? [o.id, o.piNumber, o.poNumber, o.invoiceNumber] : [];
    const fields = isLedger
      ? [
          record.transaction,
          record.receivedAt,
          ...(record.allocations || []).flatMap((a: { order: string }) => [
            a.order,
            ...identities(orderIndex.get(a.order)),
          ]),
        ]
      : [
          ...identities(record),
          record.balanceDue,
          record.customerSnapshot?.name,
          record.customerSnapshot?.en,
        ];
    return [...common, ...fields].join(" ").toLocaleLowerCase().includes(query);
  };
  const visible = scoped.filter((r) => {
    if (!matches(r)) return false;
    if (filters.status === "all") return true;
    if (isLedger)
      return filters.status === "unallocated"
        ? r.status === "verified" && cents(r.amount) > allocatedCents(r)
        : r.status === filters.status;
    return filters.status === "overdue"
      ? duePayment(r)
      : filters.status === "settled"
        ? outstanding(r) === 0
        : outstanding(r) > 0;
  });
  if (isLedger) {
    const date = (r: Row) => String(r.receivedAt || r.createdAt || r.at || "");
    visible.sort((a, b) => date(b).localeCompare(date(a)));
  }
  const eligibleAccounts = new Map<string, Set<string>>();
  for (const o of activeOrders) {
    if (o.status !== "confirmed" || outstanding(o) <= 0) continue;
    const existing = eligibleAccounts.get(o.customer) || new Set<string>();
    existing.add(o.currency);
    eligibleAccounts.set(o.customer, existing);
  }
  const status = (r: Row) =>
    r.status === "verified"
      ? T("已核实", "Verified")
      : r.status === "reversed"
        ? T("已冲正", "Reversed")
        : T("待核实", "Pending verification");
  const action = (r: Row, type: ReceiptAction, label: string) => (
    <button
      type="button"
      className="btn compact"
      disabled={busy}
      onClick={() => onAction(type, r)}
    >
      {label}
    </button>
  );
  const rows = isLedger
    ? visible.map((r) => [
        <>
          <button type="button" className="link" onClick={() => onDetails(r)}>
            {r.transaction || r.id}
          </button>
          <small className="sub">
            {name(r)}
            {r.transaction && " · " + r.id}
          </small>
        </>,
        r.receivedAt || "—",
        r.currency,
        number.format(r.amount),
        r.status === "reversed" ? (
          "—"
        ) : (
          <>
            {number.format(allocatedCents(r) / 100)}
            <small className="sub">
              {r.status === "verified"
                ? T("有效核销", "Effective")
                : T("拟分配", "Proposed")}
            </small>
          </>
        ),
        r.status === "verified"
          ? number.format((cents(r.amount) - allocatedCents(r)) / 100)
          : "—",
        <span className={"badge " + r.status}>{status(r)}</span>,
        ...(canVerify
          ? [
              <div className="actions receipt-row-actions">
                {r.status === "pending" &&
                  action(r, "verify", T("核实到账", "Verify receipt"))}
                {r.status === "verified" && (
                  <>
                    {cents(r.amount) > allocatedCents(r) &&
                      eligibleAccounts.get(r.customer)?.has(r.currency) &&
                      action(r, "allocate", T("补分配", "Allocate"))}
                    {allocatedCents(r) > 0 &&
                      action(
                        r,
                        "unallocate",
                        T("部分冲销", "Release allocation"),
                      )}
                    {action(r, "reverse", T("冲正", "Reverse"))}
                  </>
                )}
              </div>,
            ]
          : []),
      ])
    : visible.map((o) => [
        <>
          <button
            type="button"
            className="link"
            onClick={() => onOrder(o, visible)}
          >
            {o.id}
          </button>
          <small className="sub">{name(o)}</small>
        </>,
        <span className={duePayment(o) ? "overdue" : ""}>
          {o.balanceDue || "—"}
        </span>,
        o.currency,
        number.format(o.total),
        number.format(o.paid || 0),
        number.format(outstanding(o) / 100),
        <span
          className={
            "badge " +
            (outstanding(o) === 0
              ? "approved"
              : duePayment(o)
                ? "rejected"
                : "pending")
          }
        >
          {outstanding(o) === 0
            ? T("已结清", "Settled")
            : duePayment(o)
              ? T("已逾期", "Overdue")
              : T("未结清", "Outstanding")}
        </span>,
        o.status === "confirmed" && outstanding(o) > 0 && (
          <button
            type="button"
            className="btn compact"
            disabled={busy}
            onClick={() => onCreate(o)}
          >
            {T("提交回款线索", "Submit payment lead")}
          </button>
        ),
      ]);
  const heads = isLedger
    ? [
        T("交易号 / 客户", "Transaction / Customer"),
        T("收款日期", "Received on"),
        T("币种", "Currency"),
        T("回款金额", "Receipt amount"),
        T("分配金额", "Allocation"),
        T("待分配余额", "Available"),
        T("状态", "Status"),
        ...(canVerify ? [T("操作", "Actions")] : []),
      ]
    : [
        T("订单 / 客户", "Order / Customer"),
        T("尾款到期", "Balance due date"),
        T("币种", "Currency"),
        T("订单金额", "Order total"),
        T("订单已收", "Paid"),
        T("未结余额", "Balance"),
        T("状态", "Status"),
        T("操作", "Actions"),
      ];
  const searchLabel = isLedger
    ? T("搜索回款流水", "Search receipts")
    : T("搜索订单应收", "Search receivables");
  const filtered = Boolean(
    query || filters.status !== "all" || view.currency !== "all",
  );
  return (
    <section className="ledger-page receipt-ledger">
      <div
        className="tabs"
        role="group"
        aria-label={T("客户回款视图", "Payment views")}
      >
        {(["ledger", "receivables"] as const).map((tab) => (
          <button
            type="button"
            key={tab}
            className={view.tab === tab ? "active" : ""}
            aria-pressed={view.tab === tab}
            onClick={() => setView((current) => ({ ...current, tab }))}
          >
            {tab === "ledger"
              ? T("回款流水", "Payment ledger")
              : T("订单应收", "Order receivables")}
          </button>
        ))}
      </div>
      <LedgerSummary
        label={
          isLedger
            ? T("回款汇总", "Payment summary")
            : T("应收汇总", "Receivables summary")
        }
        items={metrics}
      />
      <LedgerPanel
        title={
          isLedger
            ? T("客户回款台账", "Customer payment ledger")
            : T("订单应收台账", "Order receivables ledger")
        }
        description={
          isLedger
            ? T(
                "按银行交易号核对到账、订单分配与冲正记录。",
                "Track each bank transaction from verification through allocation or reversal.",
              )
            : T(
                "按订单原币核对已收、未结余额与尾款到期日。",
                "Review amounts paid, outstanding balances and due dates in each order’s currency.",
              )
        }
        actions={
          <button
            type="button"
            className="ledger-primary"
            disabled={busy}
            onClick={() => onCreate()}
          >
            <Plus size={16} />
            {T("提交回款线索", "Submit payment lead")}
          </button>
        }
        filters={
          <>
            <label className="ledger-search">
              <Search size={16} />
              <input
                type="search"
                aria-label={searchLabel}
                value={filters.query}
                onChange={(e) => setFilters({ query: e.target.value })}
                placeholder={
                  isLedger
                    ? T(
                        "搜索客户、交易号、订单或收款日期",
                        "Search customer, transaction, order or date",
                      )
                    : T(
                        "搜索客户、订单、PI、PO 或发票号",
                        "Search customer, order, PI, PO or invoice",
                      )
                }
              />
            </label>
            <select
              aria-label={T("回款币种", "Payment currency")}
              value={view.currency}
              onChange={(e) => setView({ ...view, currency: e.target.value })}
            >
              <option value="all">{T("全部币种", "All currencies")}</option>
              <option value="CNY">CNY</option>
              <option value="USD">USD</option>
            </select>
            <select
              aria-label={T("回款视图", "Payment filter")}
              value={filters.status}
              onChange={(e) => setFilters({ status: e.target.value })}
            >
              <option value="all">{T("全部状态", "All statuses")}</option>
              {isLedger ? (
                <>
                  <option value="pending">
                    {T("待核实", "Pending verification")}
                  </option>
                  <option value="verified">{T("已核实", "Verified")}</option>
                  <option value="unallocated">
                    {T("已核实待分配", "Verified, still to allocate")}
                  </option>
                  <option value="reversed">{T("已冲正", "Reversed")}</option>
                </>
              ) : (
                <>
                  <option value="open">{T("未结清", "Outstanding")}</option>
                  <option value="overdue">{T("已逾期", "Overdue")}</option>
                  <option value="settled">{T("已结清", "Settled")}</option>
                </>
              )}
            </select>
            <span className="ledger-count" role="status">
              {visible.length} {T("条记录", "records")}
            </span>
          </>
        }
      >
        <RecordsTable
          key={JSON.stringify([view.tab, view.currency, filters])}
          paginate
          className="ledger-scroll"
          heads={heads}
          rows={rows}
          empty={
            <EmptyState
              filtered={filtered}
              title={
                filtered
                  ? T("没有符合条件的记录", "No matching records")
                  : isLedger
                    ? T("暂无回款流水", "No payment records yet")
                    : T("暂无应收订单", "No receivable orders yet")
              }
              action={
                filtered
                  ? {
                      label: T("清除筛选", "Clear filters"),
                      onClick: () =>
                        setView({
                          ...view,
                          currency: "all",
                          [view.tab]: { query: "", status: "all" },
                        }),
                    }
                  : undefined
              }
            />
          }
        />
      </LedgerPanel>
    </section>
  );
}
