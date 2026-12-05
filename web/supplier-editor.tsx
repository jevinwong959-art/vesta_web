import React, { useId, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Plus, X } from "lucide-react";
import { TradeForm, type Entry, type Execute, type Field } from "./trade-forms";
import { useTradeLanguage, type TradeError } from "./trade-language";
import { currencies } from "./trade-finance";
import "./supplier-editor.css";

type EditorProps = {
  kind: "bill" | "remittance" | "allocate";
  bills: Entry[];
  suppliers: string[];
  initial: Entry[];
  transfer?: Entry;
  account?: { company: string; currency: string } | null;
  run: Execute;
  saved: () => void;
  close: () => void;
};

function issue(field: string, zh: string, en: string): TradeError {
  return Object.assign(new Error(zh), { field, english: en });
}

function amountIssue(raw: string, field: string): TradeError | null {
  if (!raw) return null;
  const amount = Number(raw);
  return amount > 0 && amount <= 1e8 && Number(amount.toFixed(2)) === amount
    ? null
    : issue(
        field,
        "请输入大于 0 且不超过 100,000,000 的金额，最多两位小数。",
        "Enter an amount above zero and no greater than 100,000,000 with up to two decimal places.",
      );
}

const balance = (bill: Entry) =>
  (Math.round(bill.amount * 100) - Math.round(bill.paid * 100)) / 100;

export default function SupplierSettlementEditor({
  kind,
  initial,
  suppliers,
  bills,
  transfer,
  account,
  run,
  close,
  saved,
}: EditorProps) {
  const T = useTradeLanguage();
  const formId = useId();
  const [busy, setBusy] = useState(false);
  const source = transfer ?? initial[0] ?? account;
  const title =
    kind === "bill"
      ? T("新增供应商账单", "Add supplier bill")
      : kind === "allocate"
        ? T("分摊剩余汇款", "Allocate remaining transfer")
        : T("登记汇款", "Record remittance");
  const currency: Field = {
    key: "currency",
    label: T("币种", "Currency"),
    value: source?.currency,
    choices: currencies,
  };
  const amount: Field = {
    key: "amount",
    label: T("金额", "Amount"),
    type: "number",
  };
  const company: Field = {
    key: "company",
    label: T("收款公司", "Payee company"),
    value: source?.company,
    suggestions: suppliers,
  };
  const save: Execute = async (action, values) => {
    setBusy(true);
    try {
      await run(action, values);
    } finally {
      setBusy(false);
    }
    saved();
  };
  return createPortal(
    <div className="modal-backdrop supplier-editor-overlay">
      <section
        className="modal wide supplier-editor"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header className="modal-head">
          <h2>{title}</h2>
          <button
            type="button"
            className="icon-btn"
            aria-label={T("关闭", "Close")}
            disabled={busy}
            onClick={close}
          >
            <X size={18} />
          </button>
        </header>
        <div className="modal-body" aria-busy={busy} inert={busy}>
          {kind === "allocate" && transfer && (
            <div className="supplier-editor-context">
              <div>
                <strong>{transfer.company}</strong>
                <span>
                  {T("付款参考号", "Payment reference")} · {transfer.reference}
                </span>
              </div>
              <div>
                <span>{T("可分摊余额", "Available to allocate")}</span>
                <strong>
                  {transfer.currency} {Number(transfer.unallocated).toFixed(2)}
                </strong>
              </div>
            </div>
          )}
          {kind === "bill" ? (
            <TradeForm
              title={title}
              externalFormId={formId}
              fields={[
                company,
                { key: "invoice", label: T("发票号", "Invoice number") },
                {
                  key: "issued",
                  label: T("开票日期", "Invoice date"),
                  type: "date",
                },
                { key: "due", label: T("到期日", "Due date"), type: "date" },
                currency,
                amount,
              ]}
              validate={(v) =>
                v.due && v.issued && v.due < v.issued
                  ? issue(
                      "due",
                      "到期日不能早于开票日期。",
                      "The due date must be on or after the invoice date.",
                    )
                  : amountIssue(v.amount, "amount")
              }
              save={(v) => save("bill-create", v)}
            />
          ) : (
            <Remittance
              formId={formId}
              title={title}
              initial={initial}
              transfer={transfer}
              bills={bills}
              company={company}
              currency={currency}
              amount={amount}
              run={save}
            />
          )}
        </div>
        <footer className="modal-actions">
          <button
            type="button"
            className="ledger-secondary"
            disabled={busy}
            onClick={close}
          >
            {T("取消", "Cancel")}
          </button>
          <button
            type="submit"
            className="ledger-primary"
            form={formId}
            disabled={busy}
          >
            <Check size={16} />
            {busy ? T("正在保存…", "Saving…") : T("保存", "Save")}
          </button>
        </footer>
      </section>
    </div>,
    document.body,
  );
}
function Remittance({
  formId,
  title,
  company,
  currency,
  amount,
  initial,
  transfer,
  bills,
  run,
}: {
  bills: Entry[];
  initial: Entry[];
  transfer?: Entry;
  formId: string;
  title: string;
  company: Field;
  currency: Field;
  amount: Field;
  run: Execute;
}) {
  const T = useTradeLanguage();
  const [rowCount, setRowCount] = useState(
    initial.length || (transfer ? 1 : 0),
  );
  const [operationKey] = useState(() => crypto.randomUUID());
  const [scope, setScope] = useState({
    company: String(transfer?.company ?? company.value ?? ""),
    currency: String(transfer?.currency ?? currency.value ?? ""),
  });
  const unpaid = bills.filter((b) => b.paid < b.amount);
  const eligible = unpaid.filter(
    (b) => b.company === scope.company && b.currency === scope.currency,
  );
  const rows = Array.from({ length: rowCount }, (_, i) => i);

  return (
    <TradeForm
      title={title}
      externalFormId={formId}
      validate={(v) => {
        const invalidAmount = !transfer && amountIssue(v.amount, "amount");
        if (invalidAmount) return invalidAmount;
        const seen = new Set<string>();
        let allocated = 0;
        for (const i of rows) {
          const id = v["bill" + i],
            raw = v["part" + i];
          if (id && seen.has(id))
            return issue(
              "bill" + i,
              "此账单已在另一行分摊。",
              "This bill is already allocated on another row.",
            );
          if (id) seen.add(id);
          const bill = eligible.find((b) => b.id === id);
          if (id && !bill)
            return issue(
              "bill" + i,
              "请重新选择当前收款方和币种的待付账单。",
              "Select an outstanding bill for the current payee and currency.",
            );
          if (!raw) continue;
          const amount = Number(raw);
          if (!(amount > 0) || Number(amount.toFixed(2)) !== amount)
            return issue(
              "part" + i,
              "请输入正数，最多两位小数。",
              "Enter a positive amount with up to two decimal places.",
            );
          if (bill && amount > balance(bill))
            return issue(
              "part" + i,
              "分摊金额超过此账单的待付余额。",
              "The allocation exceeds this bill’s outstanding balance.",
            );
          allocated += Math.round(amount * 100);
          const limit = transfer?.unallocated ?? v.amount;
          if (
            limit !== undefined &&
            limit !== "" &&
            allocated > Math.round(Number(limit) * 100)
          )
            return issue(
              "part" + i,
              "此行使分摊合计超过汇款金额。",
              "This allocation takes the total over the remittance amount.",
            );
        }
        return null;
      }}
      onEdit={(form, name) => {
        if (name !== "company" && name !== "currency") return;
        const values = new FormData(form);
        setScope({
          company: String(values.get("company") || "").trim(),
          currency: String(values.get("currency") || ""),
        });
        for (const i of rows) {
          (form.elements.namedItem("bill" + i) as HTMLSelectElement).value = "";
          (form.elements.namedItem("part" + i) as HTMLInputElement).value = "";
        }
      }}
      fields={[
        ...(transfer
          ? []
          : [
              company,
              { key: "reference", label: T("付款参考号", "Payment reference") },
              {
                key: "date",
                label: T("付款日期", "Payment date"),
                type: "date",
              },
              currency,
              {
                ...amount,
                value: initial.length
                  ? (
                      initial.reduce(
                        (sum, b) => sum + Math.round(balance(b) * 100),
                        0,
                      ) / 100
                    ).toFixed(2)
                  : undefined,
              },
            ]),
        ...rows.flatMap((i): Field[] => [
          {
            key: "bill" + i,
            value: initial[i]?.id,
            label: T("分摊账单 ", "Bill to allocate ") + (i + 1),
            choices: eligible.map((b) => [
              b.id,
              b.invoice +
                " · " +
                b.company +
                " · " +
                T("待付 ", "Outstanding ") +
                b.currency +
                " " +
                balance(b).toFixed(2),
            ]),
          },
          {
            key: "part" + i,
            value: initial[i] ? balance(initial[i]).toFixed(2) : undefined,
            label: T("分摊金额 ", "Allocation amount ") + (i + 1),
            type: "number",
            hint: (values) => {
              const bill = eligible.find((b) => b.id === values["bill" + i]);
              return (
                bill && (
                  <>
                    {T("账单待付", "Bill outstanding")}{" "}
                    <strong>
                      {bill.currency} {balance(bill).toFixed(2)}
                    </strong>
                  </>
                )
              );
            },
          },
        ]),
      ]}
      preview={(v) => {
        const allocated = rows.reduce(
          (n, i) => n + Math.round(Number(v["part" + i] || 0) * 100),
          0,
        );
        const available = transfer?.unallocated ?? v.amount;
        const remaining = Math.round(Number(available) * 100) - allocated;
        return (
          <div className="trade-preview" aria-live="polite">
            {!unpaid.length ? (
              <p>
                {transfer
                  ? T(
                      "当前没有可分摊的待付账单。",
                      "There are no outstanding bills to allocate.",
                    )
                  : T(
                      "当前没有待付账单。汇款可先登记为未分配款。",
                      "No outstanding bills. You can record a transfer before its invoice arrives.",
                    )}
              </p>
            ) : !scope.company || !scope.currency ? (
              <p>
                {T(
                  "先选择收款公司和汇款币种，再分摊账单。",
                  "Select the payee and currency to find outstanding bills.",
                )}
              </p>
            ) : (
              !eligible.length && (
                <p>
                  {T(
                    "该收款方没有此币种的待付账单。",
                    "This payee has no outstanding bills in this currency.",
                  )}
                </p>
              )
            )}
            {scope.currency && Number(available) > 0 && (
              <dl className="trade-decision">
                <div className="trade-decision-primary">
                  <dt>{T("未分配", "Unallocated")}</dt>
                  <dd className={remaining < 0 ? "trade-negative" : undefined}>
                    {scope.currency} {(remaining / 100).toFixed(2)}
                  </dd>
                </div>
                <div>
                  <dt>{T("已分摊", "Allocated")}</dt>
                  <dd>
                    {scope.currency} {(allocated / 100).toFixed(2)}
                  </dd>
                </div>
              </dl>
            )}
          </div>
        );
      }}
      save={(v) => {
        return run(transfer ? "remittance-allocate" : "remittance-create", {
          ...v,
          ...(transfer ? { id: transfer.id, key: operationKey } : {}),
          allocations: rows.map((i) => ({
            id: v["bill" + i],
            amount: v["part" + i],
          })),
        });
      }}
    >
      <div className="supplier-allocation-actions">
        <button
          type="button"
          className="btn"
          disabled={rowCount >= 100}
          onClick={() => setRowCount((n) => n + 1)}
        >
          <Plus size={15} />
          {T("添加分摊行", "Add allocation")}
        </button>
        {rowCount > (transfer ? 1 : 0) && (
          <button
            type="button"
            className="btn"
            onClick={() => setRowCount((n) => n - 1)}
          >
            {T("移除末行", "Remove last allocation")}
          </button>
        )}
      </div>
    </TradeForm>
  );
}
