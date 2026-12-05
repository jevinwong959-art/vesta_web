import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  ChevronDown,
  Download,
  FileText,
  Plus,
  Search,
  Wallet,
} from "lucide-react";
import { LedgerAmounts, LedgerPanel, LedgerSummary } from "./settlement-ledger";
import { TradeForm, type Entry, type Execute } from "./trade-forms";
import { Attachment } from "./trade-attachment";
import { errorText, useTradeLanguage, type TradeError } from "./trade-language";
import { FreightEditor, chargeKeys } from "./freight-editor";
import "./freight-ledger.css";

type Props = {
  data: Record<string, Entry[]>;
  user: Entry;
  run: Execute;
  target: { kind: string; id: string } | null;
};
const cents = (value: number) => Math.round(Number(value || 0) * 100);
const money = (currency: string, amount: number) =>
  currency +
  " " +
  Number(amount).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const balance = (record: Entry) =>
  (cents(record.amount) - cents(record.paid)) / 100;
const paidStatus = (r: Entry) =>
  balance(r) <= 0 ? "已付" : cents(r.paid) > 0 ? "部分付款" : "未付";

function FreightDetails({
  record: r,
  payments,
  canApprove,
  canPay,
  run,
  edit,
}: {
  record: Entry;
  payments: Entry[];
  canApprove: boolean;
  canPay: boolean;
  run: Execute;
  edit: () => void;
}) {
  const T = useTradeLanguage();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState<TradeError | null>(null);
  const charges = {
    freight: T("运费", "Freight"),
    duty: T("关税", "Duty"),
    inspection: T("查验费", "Inspection"),
    port: T("港前费用", "Pre-port charges"),
  };
  return (
    <div className="freight-detail-body">
      <section>
        <h3>{T("运输资料", "Voyage details")}</h3>
        <dl className="freight-detail-list">
          {[
            [T("提单号", "Bill of lading"), r.blNo],
            [T("箱号", "Container numbers"), r.containerNumber],
            [T("货代发票号", "Forwarder invoice"), r.invoice],
            [T("备注", "Notes"), r.notes],
          ].map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value || "—"}</dd>
            </div>
          ))}
        </dl>
        {!r.approvedBy && (
          <button className="ledger-secondary" onClick={edit}>
            {T("编辑海运记录", "Edit ocean freight")}
          </button>
        )}
      </section>
      <section>
        <h3>{T("费用明细", "Charge breakdown")}</h3>
        <dl className="freight-detail-list">
          {r.charges ? (
            chargeKeys.map((k) => (
              <div key={k}>
                <dt>{charges[k]}</dt>
                <dd>{money(r.currency, r.charges[k] || 0)}</dd>
              </div>
            ))
          ) : (
            <div>
              <dt>{T("历史费用总额", "Historical unitemized total")}</dt>
              <dd>{money(r.currency, r.amount)}</dd>
            </div>
          )}
        </dl>
        {!r.approvedBy && canApprove && (
          <div className="freight-approval">
            <p>
              {T(
                "确认后锁定本票运输资料和费用。",
                "Approval locks the voyage details and charges.",
              )}
            </p>
            <button
              className="ledger-secondary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError(null);
                try {
                  await run("freight-approve", { id: r.id, expected: r });
                } catch (e) {
                  setError(e as TradeError);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {T("确认并锁定海运费", "Approve and lock freight charge")}
            </button>
            {error && <p role="alert">{errorText(error, T)}</p>}
          </div>
        )}
      </section>
      <section>
        <h3>{T("付款记录", "Payments")}</h3>
        <strong>
          {T("待付 ", "Outstanding ") + money(r.currency, balance(r))}
        </strong>
        {payments.length ? (
          <ul>
            {payments.map((p) => (
              <li key={p.id}>
                {p.date} · {p.reference} · {money(p.currency, p.amount)}
              </li>
            ))}
          </ul>
        ) : (
          <p>{T("暂无付款记录", "No payments recorded")}</p>
        )}
        {canPay && r.approvedBy && balance(r) > 0 && (
          <details>
            <summary>{T("登记付款", "Record payment")}</summary>
            <TradeForm
              title={T("海运付款", "Freight payment")}
              fields={[
                {
                  key: "reference",
                  label: T("付款参考号", "Payment reference"),
                },
                {
                  key: "date",
                  label: T("付款日期", "Payment date"),
                  type: "date",
                },
                { key: "amount", label: T("金额", "Amount"), type: "number" },
              ]}
              save={(v) =>
                run("freight-pay", { ...v, id: r.id, currency: r.currency })
              }
            />
          </details>
        )}
      </section>
      <section>
        <h3>{T("附件", "Attachments")}</h3>
        <Attachment kind="freights" row={r} run={run} />
      </section>
    </div>
  );
}

export default function FreightLedger({ data, user, run, target }: Props) {
  const T = useTradeLanguage(),
    records = data.freights || [],
    payments = data.freightPayments || [];
  const access = data.tradeAccess?.[0] || {},
    staff = data.tradeStaff || [];
  const [paymentView, setPaymentView] = useState(
    target?.kind === "freightPayments",
  );
  const [expanded, setExpanded] = useState(target?.id || ""),
    [query, setQuery] = useState(target?.id || "");
  const [status, setStatus] = useState(""),
    [forwarder, setForwarder] = useState(""),
    [editor, setEditor] = useState<Entry | null>(null);
  const [addingPayment, setAddingPayment] = useState(false);
  useEffect(() => {
    if (target) {
      setPaymentView(target.kind === "freightPayments");
      setQuery(target.id);
      setExpanded(target.id);
      setStatus("");
      setForwarder("");
    }
  }, [target]);
  const canPay = Boolean(access.finance),
    canEdit = Boolean(access.finance || access.freight);
  if (!canEdit) return null;
  const name = (id: string) => staff.find((s) => s.id === id)?.name || id;
  const paymentLabel = (value: string) =>
    ({
      未付: T("未付", "Unpaid"),
      部分付款: T("部分付款", "Partially paid"),
      已付: T("已付", "Paid"),
    })[value] || value;
  const totals = new Map<string, { total: number; paid: number }>();
  for (const r of records) {
    const sum = totals.get(r.currency) || { total: 0, paid: 0 };
    sum.total += cents(r.amount);
    sum.paid += cents(r.paid);
    totals.set(r.currency, sum);
  }
  const metric = (field: "total" | "paid" | "balance") => (
    <LedgerAmounts
      amounts={Array.from(totals, ([currency, s]) => ({
        currency,
        amount: (field === "balance" ? s.total - s.paid : s[field]) / 100,
      })).sort((a, b) => a.currency.localeCompare(b.currency))}
    />
  );
  const isApproval = ["approved", "pending"].includes(status);
  const match = (r: Entry) =>
    JSON.stringify(r).toLowerCase().includes(query.trim().toLowerCase());
  const visible = paymentView
    ? payments.filter(match)
    : records.filter(
        (r) =>
          match(r) &&
          (!forwarder || r.forwarder === forwarder) &&
          (!status ||
            (isApproval
              ? r.approvedBy
                ? "approved"
                : "pending"
              : paidStatus(r)) === status),
      );
  const exportParams = new URLSearchParams({ q: query.trim() });
  if (!paymentView && forwarder) exportParams.set("forwarder", forwarder);
  if (!paymentView && status)
    exportParams.set(isApproval ? "approval" : "status", status);
  const switchView = () => {
    setPaymentView(!paymentView);
    setQuery("");
    setStatus("");
    setForwarder("");
    setExpanded("");
    setAddingPayment(false);
  };
  const available = records.filter((r) => r.approvedBy && balance(r) > 0);
  const headers = paymentView
    ? [
        T("付款参考号", "Payment reference"),
        T("付款日期", "Payment date"),
        T("货代 / 工作号", "Forwarder / job"),
        T("金额", "Amount"),
      ]
    : [
        T("货代 / 工作号", "Forwarder / job"),
        T("船公司 / 提单号", "Carrier / B/L"),
        T("航线", "Route"),
        T("开航 / 到港", "Departure / arrival"),
        T("集装箱", "Container"),
        T("总额", "Total"),
        T("已付", "Paid"),
        T("未付款余额", "Outstanding"),
        T("状态", "Status"),
        T("负责销售 / 审核", "Assignee / approval"),
      ];
  return (
    <div className="ledger-page freight-ledger">
      <LedgerSummary
        label={T("海运费汇总", "Ocean freight summary")}
        items={[
          {
            label: T("海运记录", "Freight records"),
            value: records.length,
            hint: T("货运票数 / 工作号", "Shipments by job number"),
            icon: FileText,
          },
          {
            label: T("海运费用总额", "Total freight charges"),
            value: metric("total"),
            hint: T(
              "含运费、关税、查验费和港前费用",
              "Freight, duty, inspection and port charges",
            ),
            icon: Wallet,
          },
          {
            label: T("已付", "Paid"),
            value: metric("paid"),
            hint: T("已记录付款", "Recorded payments"),
            icon: Check,
          },
          {
            label: T("未付款余额", "Outstanding balance"),
            value: metric("balance"),
            hint: T("所有货代的未付款余额", "Outstanding across forwarders"),
            icon: Wallet,
          },
        ]}
      />
      <LedgerPanel
        title={
          paymentView
            ? T("海运付款记录", "Freight payments")
            : T("海运费台账", "Ocean freight ledger")
        }
        description={
          paymentView
            ? undefined
            : T(
                "按货代、船公司、提单和集装箱跟踪每票海运。付款逐笔登记，余额自动更新。",
                "Track shipments by forwarder, carrier, bill of lading and container. Recorded payments update the outstanding balance.",
              )
        }
        actions={
          <>
            <button className="ledger-secondary" onClick={switchView}>
              {paymentView
                ? T("返回海运台账", "Back to ledger")
                : T("付款记录", "Payments")}
            </button>
            <a
              className="ledger-secondary"
              href={
                "/api/v1/export/" +
                (paymentView ? "freightPayments" : "freights") +
                "?" +
                exportParams
              }
            >
              <Download size={15} />
              {T("导出 CSV", "Export CSV")}
            </a>
            {!paymentView && (
              <button className="ledger-primary" onClick={() => setEditor({})}>
                <Plus size={16} />
                {T("新增海运记录", "Add freight record")}
              </button>
            )}
            {paymentView && canPay && available.length > 0 && (
              <button
                className="ledger-primary"
                onClick={() => setAddingPayment(!addingPayment)}
              >
                {addingPayment
                  ? T("收起表单", "Close form")
                  : T("新增海运付款", "Record freight payment")}
              </button>
            )}
          </>
        }
        filters={
          <>
            <label className="ledger-search">
              <Search size={16} />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label={
                  paymentView
                    ? T("搜索付款记录", "Search payments")
                    : T("搜索海运记录", "Search freight records")
                }
                placeholder={
                  paymentView
                    ? T("搜索付款参考号", "Search payment reference")
                    : T(
                        "搜索货代、工作号、箱号、航线或日期",
                        "Search forwarder, job, container, route or date",
                      )
                }
              />
            </label>
            {!paymentView && (
              <>
                <select
                  aria-label={T("货代筛选", "Filter by forwarder")}
                  value={forwarder}
                  onChange={(e) => setForwarder(e.target.value)}
                >
                  <option value="">{T("所有货代", "All forwarders")}</option>
                  {Array.from(new Set<string>(records.map((r) => r.forwarder)))
                    .sort()
                    .map((f) => (
                      <option key={f}>{f}</option>
                    ))}
                </select>
                <select
                  aria-label={T("状态筛选", "Filter by status")}
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  <option value="">{T("所有状态", "All statuses")}</option>
                  {["未付", "部分付款", "已付"].map((v) => (
                    <option key={v} value={v}>
                      {paymentLabel(v)}
                    </option>
                  ))}
                  <option value="pending">
                    {T("待审核", "Pending approval")}
                  </option>
                  <option value="approved">{T("已审核", "Approved")}</option>
                </select>
              </>
            )}
            <span className="ledger-count">
              {visible.length} {T("条记录", "records")}
            </span>
          </>
        }
      >
        {addingPayment && paymentView && canPay && (
          <TradeForm
            title={T("新增海运付款", "Record freight payment")}
            fields={[
              {
                key: "id",
                label: T("海运记录", "Freight job"),
                choices: available.map((r) => [
                  r.id,
                  [r.forwarder, r.workNo, money(r.currency, balance(r))].join(
                    " · ",
                  ),
                ]),
              },
              { key: "reference", label: T("付款参考号", "Payment reference") },
              {
                key: "date",
                label: T("付款日期", "Payment date"),
                type: "date",
              },
              { key: "amount", label: T("金额", "Amount"), type: "number" },
            ]}
            save={async (v) => {
              await run("freight-pay", {
                ...v,
                currency: available.find((r) => r.id === v.id)?.currency,
              });
              setAddingPayment(false);
            }}
          />
        )}
        <div
          className="ledger-scroll"
          tabIndex={0}
          aria-label={T("海运台账明细", "Freight ledger details")}
        >
          <table
            className={
              "ledger-table " +
              (!paymentView ? "freight-table" : "freight-pay-table")
            }
          >
            <thead>
              <tr>
                {headers.map((h) => (
                  <th key={h} scope="col">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {!visible.length ? (
                <tr>
                  <td colSpan={headers.length} className="ledger-empty">
                    {query || status || forwarder
                      ? T("没有符合筛选条件的记录", "No matching records")
                      : paymentView
                        ? T("暂无付款记录", "No payments recorded")
                        : T("暂无海运记录", "No freight records yet")}
                  </td>
                </tr>
              ) : (
                visible.map((r) => {
                  const open = r.id === expanded,
                    toggle = () => setExpanded(open ? "" : r.id);
                  const linked = paymentView
                    ? records.find((f) =>
                        r.allocations?.some((a: Entry) => a.id === f.id),
                      )
                    : undefined;
                  return (
                    <React.Fragment key={r.id}>
                      {paymentView ? (
                        <tr>
                          <td>
                            <button
                              className="freight-record-link"
                              aria-expanded={open}
                              onClick={toggle}
                            >
                              {r.reference}
                            </button>
                          </td>
                          <td>{r.date}</td>
                          <td>
                            {[linked?.forwarder, linked?.workNo]
                              .filter(Boolean)
                              .join(" · ") || r.allocations?.[0]?.id}
                          </td>
                          <td>{money(r.currency, r.amount)}</td>
                        </tr>
                      ) : (
                        <tr className="freight-ledger-row">
                          <td data-label={headers[0]}>
                            <button
                              type="button"
                              className="freight-record-link"
                              aria-expanded={open}
                              aria-label={r.forwarder + " · " + r.workNo}
                              onClick={toggle}
                            >
                              {r.forwarder}
                              <ChevronDown size={13} />
                            </button>
                            <small>{r.workNo}</small>
                          </td>
                          <td data-label={headers[1]}>
                            {r.carrier || "—"}
                            <small>{r.blNo || "—"}</small>
                          </td>
                          <td data-label={headers[2]}>
                            {r.origin || "—"} → {r.destination || "—"}
                          </td>
                          <td data-label={headers[3]}>
                            {r.etd}
                            <small>{r.eta}</small>
                          </td>
                          <td data-label={headers[4]}>
                            {r.container || "—"}
                            <small>{r.containerNumber || "—"}</small>
                          </td>
                          <td data-label={headers[5]} className="freight-money">
                            {money(r.currency, r.amount)}
                          </td>
                          <td data-label={headers[6]} className="freight-money">
                            {money(r.currency, r.paid)}
                          </td>
                          <td data-label={headers[7]} className="freight-money">
                            {money(r.currency, balance(r))}
                          </td>
                          <td data-label={headers[8]}>
                            <span
                              className="freight-status"
                              data-state={paidStatus(r)}
                            >
                              {paymentLabel(paidStatus(r))}
                            </span>
                          </td>
                          <td data-label={headers[9]}>
                            <strong>{name(r.handler)}</strong>
                            {r.approvedBy ? (
                              <>
                                <small>
                                  {name(r.approvedBy)} ·{" "}
                                  {String(r.approvedAt || "").slice(0, 10)}
                                </small>
                                <span
                                  className="freight-status"
                                  data-state="已审核"
                                >
                                  {T("已审核", "Approved")}
                                </span>
                              </>
                            ) : (
                              <>
                                <small>{T("待审核", "Pending approval")}</small>
                                {user.role === "owner" && (
                                  <button
                                    type="button"
                                    className="freight-review"
                                    onClick={() => setExpanded(r.id)}
                                  >
                                    <Check size={12} />
                                    {T("审核", "Review")}
                                  </button>
                                )}
                              </>
                            )}
                          </td>
                        </tr>
                      )}
                      {open && (
                        <tr className="freight-ledger-detail">
                          <td colSpan={headers.length}>
                            {paymentView ? (
                              <>
                                <p>
                                  {r.date} · {r.reference} ·{" "}
                                  {money(r.currency, r.amount)}
                                </p>
                                <Attachment
                                  kind="freightPayments"
                                  row={r}
                                  run={run}
                                />
                              </>
                            ) : (
                              <FreightDetails
                                record={r}
                                payments={payments.filter((p) =>
                                  p.allocations?.some(
                                    (a: Entry) => a.id === r.id,
                                  ),
                                )}
                                canApprove={user.role === "owner"}
                                canPay={canPay}
                                run={run}
                                edit={() => setEditor(r)}
                              />
                            )}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </LedgerPanel>
      {editor &&
        createPortal(
          <FreightEditor
            record={editor.id ? editor : undefined}
            staff={staff.filter((s) => canPay || s.id === user.id)}
            run={run}
            close={() => setEditor(null)}
            saved={() => {
              setEditor(null);
              setQuery("");
              setForwarder("");
              setStatus("");
              setExpanded("");
            }}
          />,
          document.body,
        )}
    </div>
  );
}
