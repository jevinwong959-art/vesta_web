import { useTradeLanguage, errorText, type TradeError } from "./trade-language";
import React, { useState } from "react";
import {
  calculateQuoteLine,
  quoteDefaults,
  convertedLinePrice,
  pricedQuotationTotal,
  quotedUnitsPerCarton,
} from "../server/container-pricing";
export type Entry = Record<string, any>;
export type Execute = (action: string, values: any) => Promise<any>;
export type Field = {
  key: string;
  label: string;
  value?: string | number;
  choices?: [string, string][];
  type?: string;
  optional?: boolean;
  hint?: (values: Entry) => React.ReactNode;
};
export function TradeForm({
  title,
  fields,
  save,
  submit,
  children,
  preview,
  onEdit,
  canSave,
  validate,
}: {
  title: string;
  fields: Field[];
  save: (v: Entry) => Promise<any>;
  submit?: string;
  children?: React.ReactNode;
  preview?: (v: Entry) => React.ReactNode;
  onEdit?: (form: HTMLFormElement, name: string) => void;
  canSave?: (values: Entry) => boolean;
  validate?: (values: Entry) => TradeError | null;
}) {
  const T = useTradeLanguage();
  const [current, setCurrent] = useState<Entry | null>(null);
  const [busy, setBusy] = useState(false),
    [submittedError, setError] = useState<TradeError | null>(null),
    [done, setDone] = useState(false);
  const feedbackId = React.useId();
  const error =
    submittedError ?? (!done && current && validate ? validate(current) : null);
  const fieldError = fields.some((f) => f.key === error?.field);
  const feedback = error && (
    <span role="alert" id={feedbackId}>
      {errorText(error, T)}
    </span>
  );
  const formRef = React.useRef<HTMLFormElement>(null);
  React.useLayoutEffect(() => {
    if (preview && formRef.current)
      setCurrent(Object.fromEntries(new FormData(formRef.current)));
  }, [fields.length]);
  React.useLayoutEffect(() => {
    if (submittedError?.field) {
      const field = formRef.current?.elements.namedItem(submittedError.field);
      if (field instanceof HTMLElement) field.focus();
    }
  }, [submittedError]);
  return (
    <form
      ref={formRef}
      className="trade-form"
      onChange={(e) => {
        setDone(false);
        setError(null);
        if (
          e.target instanceof HTMLInputElement ||
          e.target instanceof HTMLSelectElement
        )
          onEdit?.(e.currentTarget, e.target.name);
        if (preview)
          setCurrent(Object.fromEntries(new FormData(e.currentTarget)));
      }}
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const values = Object.fromEntries(new FormData(e.currentTarget));
        const issue = validate?.(values);
        if (issue) {
          setError(issue);
          return;
        }
        if (canSave && !canSave(values)) return;
        setError(null);
        setDone(false);
        setBusy(true);
        try {
          await save(values);
          setDone(true);
        } catch (err) {
          setError(err as TradeError);
        } finally {
          setBusy(false);
        }
      }}
    >
      <h3>{title}</h3>
      <div className="trade-fields">
        {fields.map((f) => (
          <div className="trade-field" key={f.key}>
            <label>
              {f.label}
              {f.choices ? (
                <select
                  required={!f.optional}
                  name={f.key}
                  aria-invalid={error?.field === f.key || undefined}
                  aria-describedby={
                    error?.field === f.key ? feedbackId : undefined
                  }
                  defaultValue={f.value ?? ""}
                >
                  <option value="">{T("请选择", "Select an option")}</option>
                  {f.choices.map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  name={f.key}
                  aria-invalid={error?.field === f.key || undefined}
                  aria-describedby={
                    error?.field === f.key
                      ? feedbackId
                      : f.hint
                        ? feedbackId + f.key
                        : undefined
                  }
                  type={f.type || "text"}
                  step={f.type === "number" ? "any" : undefined}
                  defaultValue={f.value ?? ""}
                  required={!f.optional}
                />
              )}
            </label>
            {f.hint && (
              <span className="trade-balance-hint" id={feedbackId + f.key}>
                {current && f.hint(current)}
              </span>
            )}
            {error?.field === f.key && feedback}
          </div>
        ))}
      </div>
      {children}
      {preview && current && preview(current)}
      <div className="trade-form-actions">
        <button
          className="btn primary"
          disabled={busy || (!!canSave && (!current || !canSave(current)))}
        >
          {busy ? T("正在保存…", "Saving…") : (submit ?? T("保存", "Save"))}
        </button>
        {!fieldError && feedback}
        {done && <span role="status">{T("已完成", "Saved")}</span>}
      </div>
    </form>
  );
}
export function Pricing({ quotes, run }: { quotes: Entry[]; run: Execute }) {
  const T = useTradeLanguage();
  const [key, setKey] = useState("");
  const entries = quotes.flatMap((q) =>
    q.items.map((i: Entry) => ({ q, i, key: q.id + "/" + i.product })),
  );
  const entry = entries.find((e) => e.key === key);
  const labels: Record<string, string> = {
    capacity: T("柜容 m³", "Container capacity (m³)"),
    port: T("港杂费 USD／柜", "Port charges (USD/container)"),
    consolidation: T("集货费 USD／柜", "Consolidation (USD/container)"),
    freight: T("海运费 USD／柜", "Ocean freight (USD/container)"),
    dutyBasis: T("应税比例 %", "Dutiable share (%)"),
    dutyRate: T("关税率 %", "Duty rate (%)"),
    profitPerContainer: T("目标利润 USD／柜", "Target profit (USD/container)"),
    length: T("箱长 cm", "Carton length (cm)"),
    width: T("箱宽 cm", "Carton width (cm)"),
    height: T("箱高 cm", "Carton height (cm)"),
    packing: T("每箱件数", "Units per carton"),
    quantity: T("箱数", "Cartons"),
    supplierPrice: T("采购价／箱", "Purchase price per carton"),
    exchange: T("采购换算 CNY／USD", "Purchase rate (CNY/USD)"),
    tax: T("含税率 %", "Included tax (%)"),
    profit: T("单箱利润覆盖 USD", "Profit override (USD/carton)"),
    margin: T("目标毛利率 %", "Target gross margin (%)"),
    usdRate: T("报价换算 CNY／USD", "Quotation rate (CNY/USD)"),
  };
  const defaults = quoteDefaults;
  const settingsKeys = Object.keys(defaults);
  const saved = entry?.q.containerPricing?.[entry.i.product];
  function estimate(v: Entry) {
    if (!entry) return null;
    const units = quotedUnitsPerCarton(entry.i.unit, Number(v.packing));
    if (!(units > 0 && Number(v.quantity) * units === entry.i.qty)) return null;
    const rate = entry.q.currency === "USD" ? 1 : Number(v.usdRate);
    if (!Number.isFinite(rate) || rate <= 0) return null;
    const price = calculateQuoteLine(
      {
        ...v,
        product: entry.i.name,
        dutyRate: v.lineDuty,
        consolidation: v.lineConsolidation,
      } as any,
      Object.fromEntries(settingsKeys.map((k) => [k, v[k]])) as any,
      v.margin,
    );
    if (!price) return null;
    const converted = convertedLinePrice(
      price.customerUnit,
      rate,
      units,
      entry.i.qty,
    );
    if (converted.unitPrice > 1e8) return null;
    const items = entry.q.items.map((i: Entry) => ({
      price: i.product === entry.i.product ? converted.unitPrice : i.price,
      qty: i.qty,
    }));
    const quoteTotal = pricedQuotationTotal(
      items,
      entry.q.freight || 0,
      entry.q.fees || 0,
      entry.q.discount || 0,
    );
    return quoteTotal > 0 && quoteTotal <= 1e10
      ? { price, ...converted }
      : null;
  }
  return (
    <details className="card trade-panel">
      <summary>
        {T("整柜核价与内部 Excel", "Container pricing and internal workbook")}
      </summary>
      <label>
        {T("报价与商品", "Quotation and product")}{" "}
        <select value={key} onChange={(e) => setKey(e.target.value)}>
          <option value="">
            {T("请选择报价行", "Select a quotation line")}
          </option>
          {entries.map((e) => (
            <option key={e.key} value={e.key}>
              {e.q.id} · {e.i.name} · {e.i.qty}
              {e.i.unit}
            </option>
          ))}
        </select>
      </label>
      {entry && (
        <>
          {saved && (
            <p>
              {T("理论装柜 ", "Estimated capacity ")}
              {saved.price.cartons.toFixed(2)}
              {T(" 箱 ·", " cartons ·")} {saved.price.cbm.toFixed(3)}
              {T(" m³ · 落地成本 USD", " m³ · Landed cost USD")}{" "}
              {saved.price.landed.toFixed(2)}
              {T(
                "／箱 · 客户箱价 USD",
                "/carton · Customer price per carton USD",
              )}{" "}
              {saved.price.customerUnit} ·{" "}
              <a
                href={
                  "/api/v1/quotes/" + key.split("/")[0] + "/pricing/workbook"
                }
              >
                {T(
                  "下载内部核价 Excel ",
                  "Download internal pricing workbook ",
                )}
              </a>
            </p>
          )}
          {entry.q.status === "draft" && (
            <TradeForm
              key={key}
              title={T("整柜试算", "Container pricing estimate")}
              submit={T("采用本行价格", "Apply price to this line")}
              onEdit={(form, name) => {
                if (name !== "packing") return;
                const packing = form.elements.namedItem(
                  "packing",
                ) as HTMLInputElement;
                const quantity = form.elements.namedItem(
                  "quantity",
                ) as HTMLInputElement;
                const units = quotedUnitsPerCarton(
                  entry.i.unit,
                  Number(packing.value),
                );
                quantity.value =
                  Number.isInteger(units) &&
                  units > 0 &&
                  entry.i.qty % units === 0
                    ? String(entry.i.qty / units)
                    : "";
              }}
              canSave={(v) => !!estimate(v)}
              preview={(v) => {
                const units = quotedUnitsPerCarton(
                  entry.i.unit,
                  Number(v.packing),
                );
                const match =
                  units > 0 && Number(v.quantity) * units === entry.i.qty;
                const result = estimate(v);
                return (
                  <div className="trade-preview" aria-live="polite">
                    {result && (
                      <table
                        className="quote-comparison"
                        aria-label={T("报价变更", "Quote comparison")}
                      >
                        <thead>
                          <tr>
                            <th scope="col">{entry.q.currency}</th>
                            <th scope="col">{T("当前", "Current")}</th>
                            <th scope="col">{T("采用后", "After applying")}</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <th scope="row">
                              {T("报价单价", "Unit price")} / {entry.i.unit}
                            </th>
                            <td>{Number(entry.i.price).toFixed(2)}</td>
                            <td>{result.unitPrice.toFixed(2)}</td>
                          </tr>
                          <tr>
                            <th scope="row">{T("报价行总额", "Line total")}</th>
                            <td>{(entry.i.price * entry.i.qty).toFixed(2)}</td>
                            <td>
                              <strong>{result.lineTotal.toFixed(2)}</strong>
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    )}
                    <p>
                      {T("报价数量", "Quoted quantity")} {entry.i.qty}{" "}
                      {entry.i.unit} · {T("箱数", "Cartons")}{" "}
                      {v.quantity || "—"} × {units || "—"} {entry.i.unit}
                      {!match &&
                        T(
                          "。请调整箱数或每箱件数，使合计等于报价数量。",
                          " · Adjust cartons or packing to match the quoted quantity.",
                        )}
                    </p>
                    {match && !result && (
                      <p>
                        {T(
                          "请核对箱规、采购价、费用及适用汇率，确保报价总额有效。",
                          "Check dimensions, purchase price, charges and exchange rates for a valid quote total.",
                        )}
                      </p>
                    )}
                    {result && (
                      <p>
                        {T("理论装柜 ", "Estimated capacity ")}
                        {result.price.cartons.toFixed(2)}
                        {T(" 箱 ·", " cartons ·")} {result.price.cbm.toFixed(3)}
                        {T(
                          " m³ · 每箱成本 USD",
                          " m³ · Cost per carton USD",
                        )}{" "}
                        {result.price.landed.toFixed(2)}
                        {T(
                          " · 客户箱价 USD",
                          " · Customer price per carton USD",
                        )}{" "}
                        {result.price.customerUnit}
                        {T(" · 箱价合计 USD ", " · Carton subtotal USD ")}
                        {result.price.customerTotal}
                      </p>
                    )}
                  </div>
                );
              }}
              fields={[
                ...Object.entries({
                  ...defaults,
                  length: "",
                  width: "",
                  height: "",
                  packing: 1,
                  quantity: entry.i.qty,
                  supplierPrice: "",
                  exchange: entry.q.fx?.rate ?? "",
                  tax: 0,
                  profit: "",
                  margin: "",
                  ...(entry.q.currency === "CNY" ? { usdRate: "" } : {}),
                }).map(([k, v]) => ({
                  key: k,
                  label: labels[k],
                  value:
                    (settingsKeys.includes(k)
                      ? saved?.settings[k]
                      : k === "margin" || k === "usdRate"
                        ? saved?.[k]
                        : saved?.line[k]) ?? v,
                  type: "number",
                  optional: ["exchange", "profit", "margin"].includes(k),
                })),
                {
                  key: "currency",
                  label: T("采购币种", "Purchase currency"),
                  value: saved?.line.currency || "USD",
                  choices: [
                    ["USD", "USD"],
                    ["CNY", "CNY"],
                  ],
                },
                {
                  key: "lineDuty",
                  label: T("单行关税率覆盖 %", "Line duty override (%)"),
                  type: "number",
                  optional: true,
                  value: saved?.line.dutyRate,
                },
                {
                  key: "lineConsolidation",
                  label: T(
                    "单箱集货费覆盖 USD",
                    "Consolidation override (USD/carton)",
                  ),
                  type: "number",
                  optional: true,
                  value: saved?.line.consolidation,
                },
              ]}
              save={(v) =>
                run("container-apply", {
                  id: entry.q.id,
                  product: entry.i.product,
                  expected: {
                    price: entry.i.price,
                    qty: entry.i.qty,
                    unit: entry.i.unit,
                    currency: entry.q.currency,
                  },
                  margin: v.margin,
                  usdRate: Number(v.usdRate),
                  settings: Object.fromEntries(
                    settingsKeys.map((k) => [k, v[k]]),
                  ),
                  line: {
                    ...v,
                    product: "",
                    code: "",
                    specs: "",
                    dutyRate: v.lineDuty,
                    consolidation: v.lineConsolidation,
                  },
                })
              }
            />
          )}
        </>
      )}
    </details>
  );
}
export function Identifiers({
  orders,
  run,
}: {
  orders: Entry[];
  run: Execute;
}) {
  const T = useTradeLanguage();
  const [id, setId] = useState("");
  const o = orders.find((o) => o.id === id);
  return (
    <details className="card trade-panel">
      <summary>
        {T("PI、客户 PO 与发票号", "PI, customer PO and invoice numbers")}
      </summary>
      <select
        aria-label={T("订单", "Order")}
        value={id}
        onChange={(e) => setId(e.target.value)}
      >
        <option value="">{T("选择订单", "Select an order")}</option>
        {orders.map((o) => (
          <option key={o.id}>{o.id}</option>
        ))}
      </select>
      {o && (
        <TradeForm
          key={id}
          title={
            o.piNumber || T("保存时生成 PI", "PI will be generated on save")
          }
          fields={[
            {
              key: "poNumber",
              label: T("客户 PO", "Customer PO"),
              value: o.poNumber,
              optional: true,
            },
            {
              key: "invoiceNumber",
              label: T("发票号", "Invoice number"),
              value: o.invoiceNumber,
              optional: true,
            },
          ]}
          save={(v) => run("order-identifiers", { ...v, id })}
        />
      )}
    </details>
  );
}
