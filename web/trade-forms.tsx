import { useTradeLanguage, errorText, type TradeError } from "./trade-language";
import React, { useState } from "react";
import {
  blankQuoteLine,
  pricingBasis,
  type QuoteLine,
  type QuoteSettings,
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
  suggestions?: string[];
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
  externalFormId,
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
  externalFormId?: string;
}) {
  const T = useTradeLanguage();
  const [current, setCurrent] = useState<Entry | null>(null);
  const [busy, setBusy] = useState(false),
    [submittedError, setError] = useState<TradeError | null>(null),
    [done, setDone] = useState(false);
  const feedbackId = React.useId();
  const feedbackRef = React.useRef<HTMLSpanElement>(null);
  const error =
    submittedError ?? (!done && current && validate ? validate(current) : null);
  const fieldError = fields.some((f) => f.key === error?.field);
  const feedback = error && (
    <span
      role="alert"
      id={feedbackId}
      ref={feedbackRef}
      tabIndex={externalFormId ? -1 : undefined}
    >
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
    } else if (externalFormId && submittedError) {
      feedbackRef.current?.focus();
    }
  }, [externalFormId, submittedError]);
  return (
    <form
      id={externalFormId}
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
      {!externalFormId && <h3>{title}</h3>}
      <div className="trade-fields">
        {fields.map((f) => (
          <div className="trade-field" key={f.key}>
            <label>
              {f.label}
              {f.choices ? (
                <select
                  aria-label={f.label}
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
                  list={
                    f.suggestions?.length
                      ? feedbackId + "-options-" + f.key
                      : undefined
                  }
                  step={f.type === "number" ? "any" : undefined}
                  defaultValue={f.value ?? ""}
                  required={!f.optional}
                />
              )}
            </label>
            {!!f.suggestions?.length && (
              <datalist id={feedbackId + "-options-" + f.key}>
                {f.suggestions.map((value) => (
                  <option value={value} key={value} />
                ))}
              </datalist>
            )}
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
      {externalFormId ? (
        !fieldError && feedback
      ) : (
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
      )}
    </form>
  );
}
const headerKeys = Object.keys(quoteDefaults) as (keyof QuoteSettings)[];
type HeaderInputs = {
  settings: QuoteSettings;
  margin: string;
  usdRate: string;
};
function initialHeader(
  q: Entry,
  snapshot?: Entry,
  referenceRate?: string,
): HeaderInputs {
  return {
    settings: Object.fromEntries(
      headerKeys.map((k) => [
        k,
        String(snapshot?.settings?.[k] ?? quoteDefaults[k]),
      ]),
    ) as QuoteSettings,
    margin: String(snapshot?.margin ?? ""),
    usdRate:
      q.currency === "USD"
        ? "1"
        : String(snapshot?.usdRate ?? referenceRate ?? ""),
  };
}
type DraftProps = {
  quote: Entry;
  referenceRate?: string;
  run: Execute;
  onDirty: (changed: boolean) => void;
};
export function Pricing({ quote, run, onDirty, referenceRate }: DraftProps) {
  const T = useTradeLanguage();
  const editable = quote.status === "draft";
  return (
    <details className="trade-panel quote-costing" open={editable}>
      <summary>
        {T("整柜核价与内部 Excel", "Container pricing and internal workbook")}
      </summary>
      {editable ? (
        <PricingDraft
          key={pricingBasis(quote)}
          quote={quote}
          referenceRate={referenceRate}
          run={run}
          onDirty={onDirty}
        />
      ) : (
        <div>
          <p>{T("此版本已冻结。", "This version is frozen.")}</p>
          {quote.items.map((i: Entry) => (
            <div key={i.product}>
              <strong>
                {i.sku} · {i.name}
              </strong>{" "}
              · {quote.currency} {Number(i.price).toFixed(2)} / {i.unit}
              <SavedPricing snapshot={quote.containerPricing?.[i.product]} />
            </div>
          ))}
        </div>
      )}
      {!!Object.keys(quote.containerPricing || {}).length && (
        <a href={"/api/v1/quotes/" + quote.id + "/pricing/workbook"}>
          {T(
            "下载本版本内部核价 Excel",
            "Download this version’s internal workbook",
          )}
        </a>
      )}
    </details>
  );
}
function SavedPricing({ snapshot }: { snapshot?: Entry }) {
  const T = useTradeLanguage();
  if (!snapshot)
    return (
      <p>
        {T(
          "该商品没有整柜核价记录。",
          "No container pricing recorded for this product.",
        )}
      </p>
    );
  const { settings, price, line } = snapshot;
  return (
    <details>
      <summary>
        {T("查看已采用的核价依据", "View applied pricing basis")}
      </summary>
      <p>
        {line.length} × {line.width} × {line.height} cm · {line.quantity}{" "}
        {T("箱", "cartons")} · {line.currency} {line.supplierPrice} /{" "}
        {T("箱", "carton")}
      </p>
      <p>
        {T("柜容", "Capacity")} {settings.capacity} m³ ·{" "}
        {T("整柜海运费", "Container freight")} USD {settings.freight} ·{" "}
        {T("港杂费 / 集货费", "Port / consolidation")} USD {settings.port} /{" "}
        {settings.consolidation}
      </p>
      <p>
        {T("计税比例 / 关税率", "Dutiable share / duty")} {settings.dutyBasis}%
        / {settings.dutyRate}% · {T("整柜利润目标", "Target container profit")}{" "}
        USD {settings.profitPerContainer} · {T("目标毛利率", "Margin target")}{" "}
        {snapshot.margin === "" ? "—" : snapshot.margin + "%"}
      </p>
      <p>
        {T("落地成本 / 客户箱价", "Landed cost / customer price per carton")}{" "}
        USD {Number(price.landed).toFixed(4)} /{" "}
        {Number(price.customerUnit).toFixed(2)}
      </p>
    </details>
  );
}
function PricingDraft({ quote: q, run, onDirty, referenceRate }: DraftProps) {
  const T = useTradeLanguage();
  const snapshots = q.containerPricing || {};
  const savedRows = q.items
    .map((i: Entry) => snapshots[i.product])
    .filter(Boolean);
  const [head, setHead] = useState(() =>
    initialHeader(q, q.containerPricingHead || savedRows[0], referenceRate),
  );
  const [lines, setLines] = useState<Record<string, QuoteLine>>(() =>
    Object.fromEntries(
      q.items.map((i: Entry, index: number) => [
        i.product,
        {
          ...blankQuoteLine,
          packing: "1",
          quantity: String(i.qty),
          exchange: String(q.fx?.rate ?? referenceRate ?? ""),
          ...snapshots[i.product]?.line,
          product: i.name,
          code: i.sku,
          specs: i.spec || "",
          id: index,
        },
      ]),
    ),
  );
  const [selected, setSelected] = useState<string[]>(() =>
    savedRows.length
      ? q.items
          .filter((i: Entry) => snapshots[i.product])
          .map((i: Entry) => i.product)
      : [q.items[0].product],
  );
  const original = React.useRef({ head, lines, selected });
  const dirty =
    JSON.stringify([head, lines, [...selected].sort()]) !==
    JSON.stringify([
      original.current.head,
      original.current.lines,
      [...original.current.selected].sort(),
    ]);
  React.useLayoutEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);
  const [acceptedLegacy, setAcceptedLegacy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const mixedLegacy =
    !q.containerPricingHead &&
    savedRows.some(
      (s: Entry) =>
        JSON.stringify(initialHeader(q, s)) !==
        JSON.stringify(initialHeader(q, savedRows[0])),
    );
  const labels: Record<string, string> = {
    capacity: T("柜容 m³", "Container capacity (m³)"),
    port: T("港杂费 USD／柜", "Port charges (USD/container)"),
    consolidation: T("集货费 USD／柜", "Consolidation (USD/container)"),
    freight: T("海运费 USD／柜", "Ocean freight (USD/container)"),
    dutyBasis: T("应税比例 %", "Dutiable share (%)"),
    dutyRate: T("关税率 %", "Duty rate (%)"),
    profitPerContainer: T("目标利润 USD／柜", "Target profit (USD/container)"),
    margin: T("目标毛利率 %", "Target gross margin (%)"),
    usdRate: T("报价换算 CNY／USD", "Quotation rate (CNY/USD)"),
    length: T("箱长 cm", "Carton length (cm)"),
    width: T("箱宽 cm", "Carton width (cm)"),
    height: T("箱高 cm", "Carton height (cm)"),
    packing: T("每箱件数", "Units per carton"),
    quantity: T("箱数", "Cartons"),
    supplierPrice: T("采购价／箱", "Purchase price per carton"),
    exchange: T("采购换算 CNY／USD", "Purchase rate (CNY/USD)"),
    tax: T("含税率 %", "Included tax (%)"),
    lineDuty: T("单行关税率覆盖 %", "Duty override (%)"),
    lineConsolidation: T(
      "单箱集货费覆盖 USD",
      "Consolidation override (USD/carton)",
    ),
    profit: T("单箱利润覆盖 USD", "Profit override (USD/carton)"),
  };
  const numberField = (
    name: string,
    value: string,
    change: (v: string) => void,
    label = name,
  ) => (
    <label className="trade-field" key={name}>
      {labels[label]}
      <input
        name={name}
        type="number"
        min="0"
        step="any"
        value={value}
        onChange={(e) => {
          setError("");
          change(e.target.value);
        }}
      />
    </label>
  );
  function changeLine(i: Entry, k: keyof typeof blankQuoteLine, v: string) {
    setLines((prev) => {
      const line = { ...prev[i.product], [k]: v };
      if (k === "packing") {
        const n = quotedUnitsPerCarton(i.unit, Number(v));
        line.quantity =
          Number.isInteger(n) && n > 0 && i.qty % n === 0
            ? String(i.qty / n)
            : "";
      }
      return { ...prev, [i.product]: line };
    });
  }
  const rows = q.items.map((i: Entry) => {
    const line = lines[i.product],
      active = selected.includes(i.product);
    const units = quotedUnitsPerCarton(i.unit, Number(line.packing));
    const match = units > 0 && Number(line.quantity) * units === i.qty;
    const price =
      active && match
        ? calculateQuoteLine(line, head.settings, head.margin)
        : null;
    const converted =
      price && Number.isFinite(+head.usdRate) && +head.usdRate > 0
        ? convertedLinePrice(price.customerUnit, +head.usdRate, units, i.qty)
        : null;
    return { i, line, active, match, price, converted };
  }) as {
    i: Entry;
    line: QuoteLine;
    active: boolean;
    match: boolean;
    price: ReturnType<typeof calculateQuoteLine>;
    converted: ReturnType<typeof convertedLinePrice> | null;
  }[];
  const complete =
    selected.length > 0 &&
    rows.every(
      (r) => !r.active || (r.converted && r.converted.unitPrice <= 1e8),
    );
  const total = complete
    ? pricedQuotationTotal(
        rows.map((r) => ({
          qty: r.i.qty,
          price: r.converted?.unitPrice ?? r.i.price,
        })),
        q.freight || 0,
        q.fees || 0,
        q.discount || 0,
      )
    : null;
  const canSave =
    total !== null &&
    total > 0 &&
    total <= 1e10 &&
    (!mixedLegacy || acceptedLegacy);
  async function apply() {
    if (!canSave || busy) return;
    setBusy(true);
    setError("");
    try {
      await run("container-apply", {
        id: q.id,
        basis: pricingBasis(q),
        ...head,
        usdRate: Number(head.usdRate),
        lines: rows
          .filter((r) => r.active)
          .map((r) => ({ product: r.i.product, line: r.line })),
      });
    } catch (e) {
      setError(errorText(e as TradeError, T));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="trade-form">
      <h3>{T("整单核价参数", "Quotation-wide assumptions")}</h3>
      <div className="trade-fields">
        {headerKeys.map((k) =>
          numberField(k, head.settings[k], (v) =>
            setHead((h) => ({ ...h, settings: { ...h.settings, [k]: v } })),
          ),
        )}
        {numberField("margin", head.margin, (v) =>
          setHead((h) => ({ ...h, margin: v })),
        )}
        {q.currency === "CNY" &&
          numberField("usdRate", head.usdRate, (v) =>
            setHead((h) => ({ ...h, usdRate: v })),
          )}
      </div>
      {mixedLegacy && (
        <label className="quote-include">
          <input
            type="checkbox"
            checked={acceptedLegacy}
            onChange={(e) => setAcceptedLegacy(e.target.checked)}
          />
          {T(
            "旧版商品使用不同核价参数。已核对各行原依据，确认统一采用以上参数。",
            "Legacy lines use different assumptions. I reviewed their saved basis and confirm using these shared values.",
          )}
        </label>
      )}
      {rows.map(({ i, line, active, match, converted, price }) => {
        const field = (key: keyof typeof blankQuoteLine, label?: string) =>
          numberField(key, line[key], (v) => changeLine(i, key, v), label);
        return (
          <section className="quote-cost-line" key={i.product}>
            <h4>
              {i.sku} · {i.name}
            </h4>
            <p>
              {T("报价数量", "Quoted quantity")} {i.qty} {i.unit} ·{" "}
              {T("当前单价", "Current unit price")} {q.currency}{" "}
              {Number(i.price).toFixed(2)}
            </p>
            {!snapshots[i.product] && (
              <label className="quote-include">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) =>
                    setSelected((ids) =>
                      e.target.checked
                        ? [...ids, i.product]
                        : ids.filter((id) => id !== i.product),
                    )
                  }
                />
                {T("参与本次整柜核价", "Include in container pricing")}
              </label>
            )}
            {snapshots[i.product] && (
              <SavedPricing snapshot={snapshots[i.product]} />
            )}
            {active && (
              <>
                <div className="trade-fields">
                  {(
                    [
                      "length",
                      "width",
                      "height",
                      "packing",
                      "quantity",
                      "supplierPrice",
                    ] as const
                  ).map((k) => field(k))}
                  <label className="trade-field">
                    {T("采购币种", "Purchase currency")}
                    <select
                      value={line.currency}
                      onChange={(e) =>
                        changeLine(i, "currency", e.target.value)
                      }
                    >
                      <option>USD</option>
                      <option>CNY</option>
                    </select>
                  </label>
                  {line.currency === "CNY" && (
                    <>
                      {field("exchange")}
                      {field("tax")}
                    </>
                  )}
                </div>
                <details>
                  <summary>
                    {T(
                      "本行特殊费用与利润",
                      "Line-specific charges and profit",
                    )}
                  </summary>
                  <div className="trade-fields">
                    {field("dutyRate", "lineDuty")}
                    {field("consolidation", "lineConsolidation")}
                    {field("profit")}
                  </div>
                </details>
                {!match && (
                  <p>
                    {T(
                      "请调整箱数或每箱件数，使合计等于报价数量。",
                      "Adjust cartons or packing to match the quoted quantity.",
                    )}
                  </p>
                )}
                {match && !converted && (
                  <p>
                    {T(
                      "请补全箱规、采购价及适用汇率。",
                      "Complete dimensions, purchase price and applicable exchange rates.",
                    )}
                  </p>
                )}
                {price && (
                  <p>
                    {T(
                      "落地成本 / 利润 / 客户箱价",
                      "Landed cost / profit / customer carton price",
                    )}{" "}
                    · USD {price.landed.toFixed(4)} / {price.profit.toFixed(4)}{" "}
                    / {price.customerUnit.toFixed(2)}
                  </p>
                )}
              </>
            )}
          </section>
        );
      })}
      <h3 id="quote-review-totals" tabIndex={-1}>
        {T("报价金额核对", "Review quotation amounts")} · {q.currency}
      </h3>
      <div className="table-scroll">
        <table className="quote-comparison">
          <thead>
            <tr>
              {[
                T("商品", "Product"),
                T("当前单价", "Current price"),
                T("拟用单价", "Proposed price"),
                T("当前小计", "Current subtotal"),
                T("拟用小计", "Proposed subtotal"),
              ].map((x) => (
                <th key={x}>{x}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ i, active, converted }) => (
              <tr key={i.product}>
                <th scope="row">
                  {i.name}
                  {!active && (
                    <small className="sub">
                      {T("沿用原价", "Keep existing price")}
                    </small>
                  )}
                </th>
                <td data-label={T("当前单价", "Current price")}>
                  {Number(i.price).toFixed(2)}
                </td>
                <td data-label={T("拟用单价", "Proposed price")}>
                  {active
                    ? (converted?.unitPrice.toFixed(2) ?? "—")
                    : Number(i.price).toFixed(2)}
                </td>
                <td data-label={T("当前小计", "Current subtotal")}>
                  {(i.price * i.qty).toFixed(2)}
                </td>
                <td data-label={T("拟用小计", "Proposed subtotal")}>
                  {active
                    ? (converted?.lineTotal.toFixed(2) ?? "—")
                    : (i.price * i.qty).toFixed(2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="trade-preview">
        {T("原报价总额", "Current quotation")} {q.currency}{" "}
        {Number(q.total).toFixed(2)} ·{" "}
        <strong>
          {T("采用后总额", "Proposed total")} {q.currency}{" "}
          {total === null ? "—" : total.toFixed(2)}
        </strong>
      </p>
      <button
        type="button"
        className="btn primary"
        onClick={apply}
        disabled={!canSave || busy}
      >
        {busy
          ? T("正在保存…", "Saving…")
          : T("采用本次核价", "Apply quotation pricing")}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
export function Identifiers({ order, run }: { order: Entry; run: Execute }) {
  const T = useTradeLanguage();
  return (
    <section className="trade-panel">
      <h3>{T("订单编号", "Order references")}</h3>
      <dl className="detail-grid">
        {[
          [T("PI 编号", "PI number"), order.piNumber],
          [T("客户 PO", "Customer PO"), order.poNumber],
          [T("发票号", "Invoice number"), order.invoiceNumber],
        ].map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v || "—"}</dd>
          </div>
        ))}
      </dl>
      <details>
        <summary>{T("维护本单编号", "Edit this order’s references")}</summary>
        <TradeForm
          title={
            order.piNumber
              ? T("客户与开票编号", "Purchase and invoice references")
              : T("保存时生成 PI", "PI generated on save")
          }
          fields={[
            {
              key: "poNumber",
              label: T("客户 PO", "Customer PO"),
              value: order.poNumber,
              optional: true,
            },
            {
              key: "invoiceNumber",
              label: T("发票号", "Invoice number"),
              value: order.invoiceNumber,
              optional: true,
            },
          ]}
          save={(v) =>
            run("order-identifiers", {
              ...v,
              id: order.id,
              expected: {
                poNumber: order.poNumber || "",
                invoiceNumber: order.invoiceNumber || "",
              },
            })
          }
        />
      </details>
    </section>
  );
}
