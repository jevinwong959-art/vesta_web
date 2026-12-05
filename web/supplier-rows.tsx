import React from "react";
import { ChevronDown } from "lucide-react";
import { remittanceStatus } from "../server/remittance-status";
import { Attachment } from "./trade-attachment";
import { useTradeLanguage, type Translate } from "./trade-language";
import type { Entry, Execute } from "./trade-forms";

export type SupplierTab = "bills" | "remittances";
export const cents = (value: number) => Math.round(Number(value || 0) * 100);
const formatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
});
export const money = (currency: string, value: number) =>
  currency + " " + formatter.format(value / 100);
export const unpaid = (bill: Entry) => cents(bill.amount) - cents(bill.paid);
export const paymentState = (tab: SupplierTab, row: Entry) =>
  tab === "remittances"
    ? remittanceStatus(row.amount, row.unallocated)
    : unpaid(row) <= 0
      ? "已付"
      : cents(row.paid) > 0
        ? "部分付款"
        : "未付";
export function stateLabels(T: Translate): Record<string, string> {
  return {
    未付: T("未付", "Unpaid"),
    部分付款: T("部分付款", "Partially paid"),
    已付: T("已付", "Paid"),
    unallocated: T("未分配", "Unallocated"),
    partial: T("部分分配", "Partially allocated"),
    allocated: T("已分配", "Allocated"),
  };
}

function SupplierDetail({
  row,
  tab,
  bills,
  transfers,
  run,
  allocate,
}: {
  row: Entry;
  tab: SupplierTab;
  bills: Entry[];
  transfers: Entry[];
  run: Execute;
  allocate: () => void;
}) {
  const T = useTradeLanguage();
  const isBill = tab === "bills";
  const allocations: { label: string; amount: number }[] = isBill
    ? transfers.flatMap((r) =>
        (r.allocations || [])
          .filter((a: Entry) => a.id === row.id)
          .map((a: Entry) => ({
            label: r.reference || r.id,
            amount: a.amount,
          })),
      )
    : (row.allocations || []).map((a: Entry) => ({
        label: bills.find((b) => b.id === a.id)?.invoice || a.id,
        amount: a.amount,
      }));
  const eligible = bills.some(
    (b) =>
      b.company === row.company && b.currency === row.currency && unpaid(b) > 0,
  );
  return (
    <div className="supplier-detail-body">
      <section className="finance-allocations">
        <h3>
          {isBill
            ? T("关联汇款", "Linked remittances")
            : T("发票分摊明细", "Invoice allocations")}
        </h3>
        {allocations.length ? (
          <dl>
            {allocations.map((a, i) => (
              <div key={a.label + "/" + i}>
                <dt>{a.label}</dt>
                <dd>{money(row.currency, cents(a.amount))}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p>
            {isBill
              ? T("暂无关联汇款。", "No linked remittances.")
              : T("暂无发票分摊。", "No invoice allocations.")}
          </p>
        )}
        {!isBill &&
          cents(row.unallocated) > 0 &&
          (eligible ? (
            <button className="ledger-secondary" onClick={allocate}>
              {T("分摊剩余汇款", "Allocate remaining transfer")}
            </button>
          ) : (
            <p>
              {T(
                "该供应商当前没有此币种的待付账单。新增账单后可继续分摊。",
                "This supplier has no outstanding bills in this currency. You can allocate the balance when an invoice arrives.",
              )}
            </p>
          ))}
      </section>
      <section>
        <h3>{T("凭证与附件", "Documents and attachments")}</h3>
        <p>
          {T("记录编号", "Record ID")} · {row.id}
        </p>
        <Attachment kind={tab} row={row} run={run} />
      </section>
    </div>
  );
}

type RowsProps = {
  tab: SupplierTab;
  rows: Entry[];
  bills: Entry[];
  transfers: Entry[];
  run: Execute;
  expanded: string;
  setExpanded: (id: string) => void;
  selected: Entry[];
  toggleBill: (b: Entry) => void;
  allocate: (r: Entry) => void;
  empty: string;
  clear?: () => void;
};
export function SupplierRows({
  tab,
  rows,
  bills,
  transfers,
  run,
  expanded,
  setExpanded,
  selected,
  toggleBill,
  allocate,
  empty,
  clear,
}: RowsProps) {
  const T = useTradeLanguage(),
    isBill = tab === "bills",
    labels = stateLabels(T);
  const heads = [
    isBill
      ? T("供应商 / 发票号", "Supplier / invoice")
      : T("收款方 / 付款参考号", "Payee / reference"),
    isBill ? T("开票 / 到期", "Issued / due") : T("付款日期", "Payment date"),
    isBill ? T("账单金额", "Bill amount") : T("汇款金额", "Transfer amount"),
    isBill ? T("已付", "Paid") : T("已分配", "Allocated"),
    isBill ? T("待付", "Outstanding") : T("未分配", "Unallocated"),
    T("状态", "Status"),
  ];
  return (
    <div className="ledger-scroll">
      <table
        className="ledger-table supplier-table"
        aria-label={
          isBill
            ? T("账单明细", "Bill details")
            : T("汇款明细", "Remittance details")
        }
      >
        <thead>
          <tr>
            {heads.map((h, i) => (
              <th
                key={h}
                scope="col"
                data-money={(i >= 2 && i <= 4) || undefined}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const open = r.id === expanded,
              state = paymentState(tab, r),
              total = cents(r.amount),
              remaining = isBill ? unpaid(r) : cents(r.unallocated),
              ref = isBill ? r.invoice : r.reference;
            const checked = selected.some((b) => b.id === r.id),
              incompatible =
                !!selected.length &&
                (selected[0].company !== r.company ||
                  selected[0].currency !== r.currency ||
                  (selected.length >= 100 && !checked));
            return (
              <React.Fragment key={r.id}>
                <tr className="supplier-record">
                  <td data-label={heads[0]}>
                    <div className="supplier-record-id">
                      {isBill && unpaid(r) > 0 && (
                        <input
                          type="checkbox"
                          aria-label={T("选择账单 ", "Select bill ") + ref}
                          checked={checked}
                          disabled={incompatible}
                          onChange={() => toggleBill(r)}
                        />
                      )}
                      <button
                        className="supplier-record-link"
                        aria-label={r.company + " · " + ref}
                        aria-expanded={open}
                        onClick={() => setExpanded(open ? "" : r.id)}
                      >
                        <span>
                          <strong>{r.company}</strong>
                          <small>{ref}</small>
                        </span>
                        <ChevronDown size={15} aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                  <td data-label={heads[1]}>
                    {isBill ? (
                      <>
                        {r.issued}
                        <small>
                          {T("到期", "Due")} {r.due}
                        </small>
                      </>
                    ) : (
                      r.date
                    )}
                  </td>
                  {[total, total - remaining, remaining].map((value, i) => (
                    <td key={i} data-label={heads[i + 2]} data-money>
                      {money(r.currency, value)}
                    </td>
                  ))}
                  <td data-label={heads[5]}>
                    <span className="supplier-badge" data-state={state}>
                      {labels[state]}
                    </span>
                  </td>
                </tr>
                {open && (
                  <tr className="supplier-record-detail">
                    <td colSpan={heads.length}>
                      <SupplierDetail
                        row={r}
                        tab={tab}
                        bills={bills}
                        transfers={transfers}
                        run={run}
                        allocate={() => allocate(r)}
                      />
                    </td>
                  </tr>
                )}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
      {!rows.length && (
        <div className="ledger-empty supplier-empty">
          <p role="status">{empty}</p>
          {clear && (
            <button className="ledger-secondary" onClick={clear}>
              {T("清除筛选", "Clear filters")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
