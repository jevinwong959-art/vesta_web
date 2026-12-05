import React, { useEffect, useId, useRef, useState } from "react";
import {
  Banknote,
  Check,
  ChevronDown,
  Download,
  FileText,
  Plus,
  Search,
  Wallet,
} from "lucide-react";
import { LedgerAmounts, LedgerPanel, LedgerSummary } from "./settlement-ledger";
import { useTradeLanguage } from "./trade-language";
import type { Entry, Execute } from "./trade-forms";
import {
  SupplierRows,
  cents,
  money,
  paymentState,
  stateLabels,
  unpaid,
  type SupplierTab,
} from "./supplier-rows";
import "./supplier-ledger.css";

const SupplierEditor = React.lazy(() => import("./supplier-editor"));
const tabs: SupplierTab[] = ["bills", "remittances"];
type Scope = { company: string; currency: string };
type Editor = {
  kind: "bill" | "remittance" | "allocate";
  initial: Entry[];
  transfer?: Entry;
};
type Props = {
  data: Record<string, Entry[]>;
  run: Execute;
  target: { kind: string; id: string } | null;
};
type Account = Scope & {
  bill: number;
  paid: number;
  sent: number;
  left: number;
};
const all: Scope = { company: "", currency: "" };
const blank = { q: "", status: "" };

function SupplierStatement({
  bills,
  transfers,
  choose,
}: {
  bills: Entry[];
  transfers: Entry[];
  choose: (s: Scope) => void;
}) {
  const T = useTradeLanguage();
  const accounts = new Map<string, Account>();
  function account(r: Entry) {
    const key = JSON.stringify([r.company, r.currency]);
    let a = accounts.get(key);
    if (!a) {
      a = {
        company: r.company,
        currency: r.currency,
        bill: 0,
        paid: 0,
        sent: 0,
        left: 0,
      };
      accounts.set(key, a);
    }
    return a;
  }
  for (const r of bills) {
    const a = account(r);
    a.bill += cents(r.amount);
    a.paid += cents(r.paid);
  }
  for (const r of transfers) {
    const a = account(r);
    a.sent += cents(r.amount);
    a.left += cents(r.unallocated);
  }
  if (!accounts.size) return null;
  const heads = [
    T("供应商 / 币种", "Supplier / currency"),
    T("账单总额", "Billed"),
    T("已付", "Paid"),
    T("待付", "Outstanding"),
    T("已汇出", "Transferred"),
    T("未分配", "Unallocated"),
  ];
  return (
    <details className="supplier-statement">
      <summary>
        <span>{T("供应商往来余额", "Supplier balances")}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      <div className="ledger-scroll">
        <table className="ledger-table supplier-table">
          <thead>
            <tr>
              {heads.map((h, i) => (
                <th scope="col" key={h} data-money={i > 0 || undefined}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...accounts.values()]
              .sort(
                (a, b) =>
                  a.company.localeCompare(b.company) ||
                  a.currency.localeCompare(b.currency),
              )
              .map((a) => (
                <tr
                  className="supplier-statement-row"
                  key={JSON.stringify([a.company, a.currency])}
                >
                  <td data-label={heads[0]}>
                    <button
                      className="supplier-account-link"
                      onClick={() =>
                        choose({ company: a.company, currency: a.currency })
                      }
                    >
                      {a.company} · {a.currency}
                    </button>
                  </td>
                  {[a.bill, a.paid, a.bill - a.paid, a.sent, a.left].map(
                    (n, i) => (
                      <td key={i} data-money data-label={heads[i + 1]}>
                        {money(a.currency, n)}
                      </td>
                    ),
                  )}
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function SupplierSummary({
  rows,
  tab,
  scope,
}: {
  rows: Entry[];
  tab: SupplierTab;
  scope: Scope;
}) {
  const T = useTradeLanguage(),
    isBill = tab === "bills";
  const byCurrency = new Map<string, { total: number; left: number }>();
  if (scope.currency) byCurrency.set(scope.currency, { total: 0, left: 0 });
  for (const r of rows) {
    const a = byCurrency.get(r.currency) || { total: 0, left: 0 };
    a.total += cents(r.amount);
    a.left += isBill ? unpaid(r) : cents(r.unallocated);
    byCurrency.set(r.currency, a);
  }
  const amounts = (kind: "total" | "applied" | "left") => (
    <LedgerAmounts
      amounts={[...byCurrency]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([currency, a]) => ({
          currency,
          amount: (kind === "applied" ? a.total - a.left : a[kind]) / 100,
        }))}
    />
  );
  return (
    <LedgerSummary
      label={
        isBill
          ? T("账单汇总", "Bill summary")
          : T("汇款汇总", "Remittance summary")
      }
      items={[
        {
          label: isBill
            ? T("账单笔数", "Bill count")
            : T("汇款笔数", "Remittance count"),
          value: rows.length,
          icon: FileText,
          hint: [
            scope.company || T("所有供应商", "All suppliers"),
            scope.currency || T("所有币种", "All currencies"),
          ].join(" · "),
        },
        {
          label: isBill
            ? T("账单总额", "Total billed")
            : T("汇款总额", "Total remitted"),
          value: amounts("total"),
          icon: Banknote,
          hint: isBill
            ? T("已登记的供应商发票", "Recorded supplier invoices")
            : T("已登记的对外汇款", "Recorded outgoing transfers"),
        },
        {
          label: isBill
            ? T("已付金额", "Paid against bills")
            : T("已分配金额", "Allocated amount"),
          value: amounts("applied"),
          icon: Check,
          hint: isBill
            ? T("已分摊至账单的汇款", "Remittances applied to bills")
            : T("已关联供应商账单", "Applied to supplier bills"),
        },
        {
          label: isBill
            ? T("待付余额", "Outstanding balance")
            : T("未分配余额", "Unallocated balance"),
          value: amounts("left"),
          icon: Wallet,
          hint: isBill
            ? T("账单金额减去已付", "Billed amount less payments")
            : T("可继续分摊至账单", "Available to allocate to bills"),
        },
      ]}
    />
  );
}

export default function SupplierLedger({ data, run, target }: Props) {
  const T = useTradeLanguage(),
    uid = useId(),
    search = useRef<HTMLInputElement>(null);
  const bills = data.bills || [],
    transfers = data.remittances || [];
  const targetTab = target?.kind === "remittances" ? "remittances" : "bills";
  const [tab, setTab] = useState<SupplierTab>(targetTab);
  const [scope, setScope] = useState<Scope>(all);
  const [filters, setFilters] = useState({
    bills: { ...blank, q: targetTab === "bills" ? target?.id || "" : "" },
    remittances: {
      ...blank,
      q: targetTab === "remittances" ? target?.id || "" : "",
    },
  });
  const [selected, setSelected] = useState<string[]>([]),
    [expanded, setExpanded] = useState(target?.id || ""),
    [editor, setEditor] = useState<Editor | null>(null);
  useEffect(() => {
    if (!target?.id) return;
    setTab(targetTab);
    setScope(all);
    setFilters({
      bills: { ...blank, q: targetTab === "bills" ? target.id : "" },
      remittances: {
        ...blank,
        q: targetTab === "remittances" ? target.id : "",
      },
    });
    setSelected([]);
    setExpanded(target.id);
    setEditor(null);
  }, [target?.id, targetTab]);
  if (!data.tradeAccess?.[0]?.finance) return null;
  const isBill = tab === "bills",
    rows = isBill ? bills : transfers,
    filter = filters[tab];
  const scoped = rows.filter(
    (r) =>
      (!scope.company || scope.company === r.company) &&
      (!scope.currency || scope.currency === r.currency),
  );
  const needle = filter.q.trim().toLowerCase();
  const visible = scoped.filter(
    (r) =>
      (!filter.status || paymentState(tab, r) === filter.status) &&
      (!needle || JSON.stringify(r).toLowerCase().includes(needle)),
  );
  const suppliers = [
    ...new Set<string>([...bills, ...transfers].map((r) => r.company)),
  ].sort((a, b) => a.localeCompare(b));
  const selectedBills = bills.filter(
    (b) => selected.includes(b.id) && unpaid(b) > 0,
  );
  const filtered = Boolean(
    filter.q || filter.status || scope.company || scope.currency,
  );
  const labels = stateLabels(T);
  const names = {
    bills: T("供应商账单", "Supplier bills"),
    remittances: T("汇款记录", "Remittances"),
  };
  const changeTab = (next: SupplierTab) => {
    if (next !== tab) {
      setTab(next);
      setExpanded("");
      setSelected([]);
    }
  };
  const changeScope = (s: Scope) => {
    if (s.company === scope.company && s.currency === scope.currency) return;
    setScope(s);
    setSelected([]);
    setExpanded("");
  };
  const changeFilter = (fields: Partial<typeof blank>) => {
    setFilters((old) => ({ ...old, [tab]: { ...old[tab], ...fields } }));
    setExpanded("");
  };
  const clear = () => {
    changeScope(all);
    changeFilter(blank);
    search.current?.focus();
  };
  const searchLabel = isBill
    ? T("搜索供应商或发票号", "Search supplier or invoice")
    : T("搜索收款方或付款参考号", "Search payee or payment reference");
  return (
    <section className="ledger-page supplier-ledger">
      <div
        className="tabs"
        role="tablist"
        aria-label={T("财务视图", "Finance views")}
      >
        {tabs.map((key, i) => (
          <button
            key={key}
            type="button"
            id={uid + key}
            role="tab"
            className={tab === key ? "active" : ""}
            aria-selected={tab === key}
            aria-controls={uid + "panel"}
            tabIndex={tab === key ? 0 : -1}
            onKeyDown={(e) => {
              if (!["Home", "End", "ArrowLeft", "ArrowRight"].includes(e.key))
                return;
              e.preventDefault();
              const next =
                e.key === "Home"
                  ? tabs[0]
                  : e.key === "End"
                    ? tabs[1]
                    : tabs[1 - i];
              changeTab(next);
              document.getElementById(uid + next)?.focus();
            }}
            onClick={() => changeTab(key)}
          >
            {names[key]}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        aria-labelledby={uid + tab}
        id={uid + "panel"}
        className="supplier-tab-panel"
      >
        <SupplierSummary tab={tab} rows={scoped} scope={scope} />
        <LedgerPanel
          title={
            isBill
              ? T("供应商账单台账", "Supplier bill ledger")
              : T("供应商汇款台账", "Supplier remittance ledger")
          }
          description={
            isBill
              ? T(
                  "按发票核对到期日、已付金额和待付余额。",
                  "Review invoice due dates, payments and outstanding balances.",
                )
              : T(
                  "按付款参考号核对汇款、发票分摊与未分配余额。",
                  "Review each transfer, its invoice allocations and the amount still available.",
                )
          }
          actions={
            <>
              <a
                className="ledger-secondary"
                href={
                  "/api/v1/export/" +
                  tab +
                  "?" +
                  new URLSearchParams({
                    ...scope,
                    status: filter.status,
                    q: filter.q.trim(),
                  })
                }
              >
                <Download size={15} />
                {T("导出 CSV", "Export CSV")}
              </a>
              <button
                className="ledger-primary"
                onClick={() =>
                  setEditor({
                    kind: isBill ? "bill" : "remittance",
                    initial: [],
                  })
                }
              >
                <Plus size={16} />
                {isBill
                  ? T("新增供应商账单", "Add supplier bill")
                  : T("新增汇款分摊", "Record remittance")}
              </button>
            </>
          }
          filters={
            <>
              <label className="ledger-search">
                <Search size={16} />
                <input
                  ref={search}
                  type="search"
                  aria-label={searchLabel}
                  placeholder={searchLabel}
                  value={filter.q}
                  onChange={(e) => changeFilter({ q: e.target.value })}
                />
              </label>
              <select
                aria-label={T("供应商筛选", "Filter by supplier")}
                value={scope.company}
                onChange={(e) =>
                  changeScope({ ...scope, company: e.target.value })
                }
              >
                <option value="">{T("所有供应商", "All suppliers")}</option>
                {suppliers.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
              <select
                aria-label={T("币种筛选", "Filter by currency")}
                value={scope.currency}
                onChange={(e) =>
                  changeScope({ ...scope, currency: e.target.value })
                }
              >
                <option value="">{T("所有币种", "All currencies")}</option>
                <option>CNY</option>
                <option>USD</option>
              </select>
              <select
                aria-label={
                  isBill
                    ? T("付款状态", "Payment status")
                    : T("分配状态", "Allocation status")
                }
                value={filter.status}
                onChange={(e) => changeFilter({ status: e.target.value })}
              >
                <option value="">{T("全部状态", "All statuses")}</option>
                {(isBill
                  ? ["未付", "部分付款", "已付"]
                  : ["unallocated", "partial", "allocated"]
                ).map((k) => (
                  <option key={k} value={k}>
                    {labels[k]}
                  </option>
                ))}
              </select>
              {(scope.company || scope.currency) && (
                <button
                  className="supplier-clear-scope"
                  onClick={() => changeScope(all)}
                >
                  {T("查看全部供应商", "Show all suppliers")}
                </button>
              )}
              <span className="ledger-count">
                {visible.length} {T("条记录", "records")}
              </span>
            </>
          }
        >
          {isBill && selectedBills.length > 0 && (
            <div className="supplier-selection">
              <strong>
                {T("已选账单", "Selected bills")} {selectedBills.length} ·{" "}
                {selectedBills[0].company} ·{" "}
                {money(
                  selectedBills[0].currency,
                  selectedBills.reduce((n, b) => n + unpaid(b), 0),
                )}
              </strong>
              <button
                className="ledger-primary"
                onClick={() =>
                  setEditor({ kind: "remittance", initial: selectedBills })
                }
              >
                {T("登记汇款", "Record remittance")}
              </button>
              <button
                className="ledger-secondary"
                onClick={() => setSelected([])}
              >
                {T("清除选择", "Clear selection")}
              </button>
            </div>
          )}
          <SupplierRows
            tab={tab}
            rows={visible}
            bills={bills}
            transfers={transfers}
            run={run}
            selected={selectedBills}
            toggleBill={(b) =>
              setSelected((ids) =>
                ids.includes(b.id)
                  ? ids.filter((id) => id !== b.id)
                  : [...ids, b.id],
              )
            }
            expanded={expanded}
            setExpanded={setExpanded}
            allocate={(r) =>
              setEditor({ kind: "allocate", initial: [], transfer: r })
            }
            empty={
              filtered
                ? T(
                    "没有符合筛选条件的记录。",
                    "No records match these filters.",
                  )
                : isBill
                  ? T("还没有供应商账单。", "No supplier bills yet.")
                  : T("还没有汇款记录。", "No remittances yet.")
            }
            clear={filtered ? clear : undefined}
          />
        </LedgerPanel>
      </div>
      <SupplierStatement
        bills={bills}
        transfers={transfers}
        choose={(s) => {
          changeScope(s);
          changeFilter(blank);
          search.current?.focus();
        }}
      />
      {editor && (
        <React.Suspense
          fallback={<p role="status">{T("正在读取表单…", "Loading form…")}</p>}
        >
          <SupplierEditor
            {...editor}
            bills={bills}
            suppliers={suppliers}
            account={scope}
            run={run}
            close={() => setEditor(null)}
            saved={() => {
              if (editor.kind !== "allocate") {
                const next = editor.kind === "bill" ? "bills" : "remittances";
                setTab(next);
                setFilters((old) => ({ ...old, [next]: blank }));
                setScope(all);
                setExpanded("");
                setSelected([]);
              }
              setEditor(null);
            }}
          />
        </React.Suspense>
      )}
    </section>
  );
}
