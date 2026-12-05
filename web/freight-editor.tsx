import React, { useId, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import { errorText, useTradeLanguage, type TradeError } from "./trade-language";
import type { Entry, Execute } from "./trade-forms";

export const chargeKeys = ["freight", "duty", "inspection", "port"] as const;
export function FreightEditor({
  record,
  staff,
  run,
  close,
  saved,
}: {
  record?: Entry;
  staff: Entry[];
  run: Execute;
  close: () => void;
  saved: () => void;
}) {
  const T = useTradeLanguage(),
    formId = useId(),
    formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<Entry>(() => ({
    ...record,
    currency: record?.currency || "USD",
    handler: record?.handler ?? (staff.length === 1 ? staff[0].id : ""),
    ...Object.fromEntries(
      chargeKeys.map((k) => [k, record?.charges?.[k] ?? ""]),
    ),
  }));
  const [busy, setBusy] = useState(false),
    [error, setError] = useState<TradeError | null>(null);
  const oldTotal = Boolean(record && !record.charges);
  const itemized = chargeKeys.some(
    (k) => values[k] !== "" && values[k] != null,
  );
  const total = itemized
    ? chargeKeys.reduce(
        (n, k) => n + Math.round(Number(values[k] || 0) * 100),
        0,
      ) / 100
    : Number(values.amount || 0);
  const set = (key: string, value: string) => {
    setValues((old) => ({ ...old, [key]: value }));
    setError(null);
  };
  const input = (
    key: string,
    label: string,
    type = "text",
    required = false,
    placeholder?: string,
  ) => (
    <label key={key}>
      <span>{label}</span>
      <input
        type={type}
        name={key}
        required={required}
        placeholder={placeholder}
        value={values[key] ?? ""}
        min={
          type === "number"
            ? 0
            : key === "eta"
              ? values.etd || undefined
              : undefined
        }
        step={type === "number" ? "0.01" : undefined}
        onChange={(e) => set(key, e.target.value)}
        aria-invalid={error?.field === key || undefined}
      />
    </label>
  );
  const title = record
    ? T("编辑海运记录", "Edit ocean freight")
    : T("新增海运记录", "Record ocean freight");
  return (
    <div className="modal-backdrop freight-overlay">
      <section
        className="modal wide freight-editor"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header className="modal-head">
          <h2>{title}</h2>
          <button
            className="icon-btn"
            aria-label={T("关闭", "Close")}
            disabled={busy}
            onClick={close}
          >
            <X size={18} />
          </button>
        </header>
        <div className="modal-body">
          <form
            id={formId}
            ref={formRef}
            className="freight-fields"
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy) return;
              if (total <= 0) {
                setError(
                  Object.assign(
                    Error(
                      T(
                        "费用合计必须大于零。",
                        "Total charges must be greater than zero.",
                      ),
                    ),
                    { field: oldTotal && !itemized ? "amount" : "freight" },
                  ),
                );
                formRef.current
                  ?.querySelector<HTMLInputElement>(
                    'input[name="' +
                      (oldTotal && !itemized ? "amount" : "freight") +
                      '"]',
                  )
                  ?.focus();
                return;
              }
              setBusy(true);
              setError(null);
              try {
                await run("freight-save", {
                  ...Object.fromEntries(
                    [
                      "forwarder",
                      "workNo",
                      "carrier",
                      "blNo",
                      "origin",
                      "destination",
                      "etd",
                      "eta",
                      "container",
                      "containerNumber",
                      "invoice",
                      "notes",
                      "handler",
                      "currency",
                    ].map((k) => [k, values[k] || ""]),
                  ),
                  id: record?.id,
                  ...(itemized
                    ? {
                        charges: Object.fromEntries(
                          chargeKeys.map((k) => [k, Number(values[k] || 0)]),
                        ),
                      }
                    : { amount: total }),
                });
                saved();
              } catch (e) {
                const err = e as TradeError;
                setError(err);
                const el = formRef.current?.elements.namedItem(err.field || "");
                if (el instanceof HTMLElement) el.focus();
              } finally {
                setBusy(false);
              }
            }}
          >
            {input(
              "forwarder",
              T("货代公司", "Freight forwarder"),
              "text",
              true,
            )}
            <label>
              <span>{T("负责销售人员", "Person responsible")}</span>
              <select
                required
                name="handler"
                value={values.handler}
                onChange={(e) => set("handler", e.target.value)}
              >
                <option value="">{T("选择负责人", "Select assignee")}</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name || s.id}
                  </option>
                ))}
              </select>
            </label>
            {input("workNo", T("工作号", "Job number"), "text", true)}
            {input("carrier", T("船公司", "Shipping line"))}
            {input("blNo", T("提单号", "Bill of lading"))}
            {input("origin", T("起运港", "Origin port"))}
            {input("destination", T("目的地", "Destination"))}
            {input("etd", T("开航日期", "Departure date"), "date", true)}
            {input("eta", T("到港日期", "Arrival date"), "date", true)}
            {input("container", T("箱型 / 箱数", "Container type / count"))}
            {input(
              "containerNumber",
              T("箱号", "Container numbers"),
              "text",
              false,
              T("多个箱号以逗号分隔", "Separate multiple numbers with commas"),
            )}
            <label>
              <span>{T("币种", "Currency")}</span>
              <select
                name="currency"
                required
                value={values.currency}
                onChange={(e) => set("currency", e.target.value)}
              >
                <option>USD</option>
                <option>CNY</option>
              </select>
            </label>
            {input("freight", T("运费", "Freight"), "number")}
            {input("duty", T("关税", "Duty"), "number")}
            {input("inspection", T("查验费", "Inspection"), "number")}
            {input("port", T("港前费用", "Pre-port charges"), "number")}
            {oldTotal &&
              !itemized &&
              input(
                "amount",
                T("历史费用总额", "Historical unitemized amount"),
                "number",
                true,
              )}
            {input("invoice", T("货代发票号", "Forwarder invoice"))}
            <label>
              <span>{T("备注", "Notes")}</span>
              <textarea
                name="notes"
                maxLength={1000}
                value={values.notes || ""}
                onChange={(e) => set("notes", e.target.value)}
              />
            </label>
            <p className="freight-total">
              {T("费用合计", "Total charges")}{" "}
              <strong>
                {values.currency} {total.toFixed(2)}
              </strong>
            </p>
            {error && (
              <p role="alert" className="freight-error">
                {errorText(error, T)}
              </p>
            )}
          </form>
        </div>
        <footer className="modal-actions">
          <button className="ledger-secondary" disabled={busy} onClick={close}>
            {T("取消", "Cancel")}
          </button>
          <button className="ledger-primary" form={formId} disabled={busy}>
            <Check size={16} />
            {busy
              ? T("正在保存…", "Saving…")
              : T("保存海运记录", "Save freight record")}
          </button>
        </footer>
      </section>
    </div>
  );
}
