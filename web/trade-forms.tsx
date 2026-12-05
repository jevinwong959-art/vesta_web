import React, { useState } from "react";
import { calculateQuoteLine, quoteDefaults } from "../server/container-pricing";
export type Entry = Record<string, any>;
export type Execute = (action: string, values: any) => Promise<any>;
export type Field = {
  key: string;
  label: string;
  value?: string | number;
  choices?: [string, string][];
  type?: string;
  optional?: boolean;
};
export function TradeForm({
  title,
  fields,
  save,
  submit = "保存",
  children,
  preview,
}: {
  title: string;
  fields: Field[];
  save: (v: Entry) => Promise<any>;
  submit?: string;
  children?: React.ReactNode;
  preview?: (v: Entry) => React.ReactNode;
}) {
  const [current, setCurrent] = useState<Entry | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [done, setDone] = useState(false);
  return (
    <form
      className="trade-form"
      onChange={(e) => {
        setDone(false);
        if (preview)
          setCurrent(Object.fromEntries(new FormData(e.currentTarget)));
      }}
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const values = Object.fromEntries(new FormData(e.currentTarget));
        setError("");
        setDone(false);
        setBusy(true);
        try {
          await save(values);
          setDone(true);
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <h3>{title}</h3>
      <div className="trade-fields">
        {fields.map((f) => (
          <label key={f.key}>
            {f.label}
            {f.choices ? (
              <select
                required={!f.optional}
                name={f.key}
                defaultValue={f.value ?? ""}
              >
                <option value="">请选择</option>
                {f.choices.map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            ) : (
              <input
                name={f.key}
                type={f.type || "text"}
                step={f.type === "number" ? "any" : undefined}
                defaultValue={f.value ?? ""}
                required={!f.optional}
              />
            )}
          </label>
        ))}
      </div>
      {children}
      {preview && current && preview(current)}
      <button className="btn primary" disabled={busy}>
        {submit}
      </button>
      {error && <span role="alert">{error}</span>}
      {done && <span role="status">已完成</span>}
    </form>
  );
}
export function Pricing({ quotes, run }: { quotes: Entry[]; run: Execute }) {
  const [key, setKey] = useState("");
  const entries = quotes.flatMap((q) =>
    q.items.map((i: Entry) => ({ q, i, key: q.id + "/" + i.product })),
  );
  const entry = entries.find((e) => e.key === key);
  const labels: Record<string, string> = {
    capacity: "柜容 m³",
    port: "港杂费 USD／柜",
    consolidation: "集货费 USD／柜",
    freight: "海运费 USD／柜",
    dutyBasis: "应税比例 %",
    dutyRate: "关税率 %",
    profitPerContainer: "目标利润 USD／柜",
    length: "箱长 cm",
    width: "箱宽 cm",
    height: "箱高 cm",
    packing: "每箱件数",
    quantity: "箱数",
    supplierPrice: "采购价／箱",
    exchange: "采购换算 CNY／USD",
    tax: "含税率 %",
    profit: "单箱利润覆盖 USD",
    margin: "目标毛利率 %",
    usdRate: "报价换算 CNY／USD",
  };
  const defaults = quoteDefaults;
  const settingsKeys = Object.keys(defaults);
  const saved = entry?.q.containerPricing?.[entry.i.product];
  return (
    <details className="card trade-panel">
      <summary>整柜核价与内部 Excel</summary>
      <label>
        报价与商品{" "}
        <select value={key} onChange={(e) => setKey(e.target.value)}>
          <option value="">请选择报价行</option>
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
              理论装柜 {saved.price.cartons.toFixed(2)} 箱 ·{" "}
              {saved.price.cbm.toFixed(3)} m³ · 落地成本 USD{" "}
              {saved.price.landed.toFixed(2)}／箱 · 客户箱价 USD{" "}
              {saved.price.customerUnit} ·{" "}
              <a
                href={
                  "/api/v1/quotes/" + key.split("/")[0] + "/pricing/workbook"
                }
              >
                下载内部核价 Excel
              </a>
            </p>
          )}
          {entry.q.status === "draft" && (
            <TradeForm
              key={key}
              title="整柜试算"
              submit="采用本行价格"
              preview={(v) => {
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
                return price ? (
                  <p aria-live="polite">
                    理论装柜 {price.cartons.toFixed(2)} 箱 ·{" "}
                    {price.cbm.toFixed(3)} m³ · 每箱成本 USD{" "}
                    {price.landed.toFixed(2)} · 客户箱价 USD{" "}
                    {price.customerUnit} · 箱价合计 USD {price.customerTotal}
                  </p>
                ) : null;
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
                  label: "采购币种",
                  value: saved?.line.currency || "USD",
                  choices: [
                    ["USD", "USD"],
                    ["CNY", "CNY"],
                  ],
                },
                {
                  key: "lineDuty",
                  label: "单行关税率覆盖 %",
                  type: "number",
                  optional: true,
                  value: saved?.line.dutyRate,
                },
                {
                  key: "lineConsolidation",
                  label: "单箱集货费覆盖 USD",
                  type: "number",
                  optional: true,
                  value: saved?.line.consolidation,
                },
              ]}
              save={(v) =>
                run("container-apply", {
                  id: entry.q.id,
                  product: entry.i.product,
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
  const [id, setId] = useState("");
  const o = orders.find((o) => o.id === id);
  return (
    <details className="card trade-panel">
      <summary>PI、客户 PO 与发票号</summary>
      <select
        aria-label="订单"
        value={id}
        onChange={(e) => setId(e.target.value)}
      >
        <option value="">选择订单</option>
        {orders.map((o) => (
          <option key={o.id}>{o.id}</option>
        ))}
      </select>
      {o && (
        <TradeForm
          key={id}
          title={o.piNumber || "保存时生成 PI"}
          fields={[
            {
              key: "poNumber",
              label: "客户 PO",
              value: o.poNumber,
              optional: true,
            },
            {
              key: "invoiceNumber",
              label: "发票号",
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
