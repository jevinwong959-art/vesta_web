import Decimal from "decimal.js";
import React, { useEffect, useRef, useState } from "react";
import { X, Plus } from "lucide-react";
import { fmt as money } from "./workspace";
import { PasswordInput } from "./password-input";
import { errorText, type TradeError } from "./trade-language";
import type { Form } from "./form-types";
type Row = { id: string; [key: string]: any };

export default function FormModal({
  en,
  form,
  products,
  orders,
  onClose,
  onError,
  onSuccess,
}: {
  en: boolean;
  form: Form;
  products: Row[];
  orders: {
    value: string;
    label: string;
    customer: string;
    currency: string;
    collectible: boolean;
  }[];
  onClose: () => void;
  onError: (v: string) => void;
  onSuccess: () => void;
}) {
  const [values, setValues] = useState<any>(() =>
      Object.fromEntries(
        form.fields.map((f) => [f.key, f.value ?? f.options?.[0]?.value ?? ""]),
      ),
    ),
    [items, setItems] = useState<any[]>(form.items || []),
    [allocations, setAllocations] = useState(form.allocations || []),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [fieldError, setFieldError] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const [photo, setPhoto] = useState("");
  const [photoReading, setPhotoReading] = useState(false);
  const photoReader = useRef<FileReader | null>(null);
  const editorHeading = useRef<HTMLHeadingElement>(null);
  const initial = useRef({ values, items });
  useEffect(() => {
    if (form.quote) editorHeading.current?.focus();
  }, [form]);
  useEffect(() => () => photoReader.current?.abort(), []);
  const [quoteFx, setQuoteFx] = useState(form.savedFx || form.referenceFx);
  const canConvert =
    quoteFx &&
    !quoteFx.invalid &&
    Number.isFinite(Number(quoteFx.rate)) &&
    Number(quoteFx.rate) > 0;
  const referenceUnit = (p: Row) =>
    values.currency === "USD"
      ? canConvert
        ? new Decimal(p.price).div(quoteFx.rate).toDecimalPlaces(2).toNumber()
        : null
      : p.price;
  const applicableOrders = orders.filter(
    (o) =>
      o.customer === values.customer &&
      o.currency === values.currency &&
      o.collectible,
  );
  const subtotal = items.reduce(
    (sum, item) => sum.plus(new Decimal(item.price || 0).times(item.qty || 0)),
    new Decimal(0),
  );
  const total = subtotal
    .plus(values.freight || 0)
    .plus(values.fees || 0)
    .minus(values.discount || 0);
  const renderFields = (fields: Form["fields"]) => (
    <div className="form-grid">
      {fields.map((f) => (
        <React.Fragment key={f.key}>
          {f.section && (
            <h3 className="full form-section-heading">{f.section}</h3>
          )}
          {f.type === "password" ? (
            <div className="password-field">
              <label htmlFor={"form-" + f.key}>
                {f.label}
                {f.required !== false ? " *" : ""}
              </label>
              <PasswordInput
                en={en}
                id={"form-" + f.key}
                autoComplete="new-password"
                value={values[f.key]}
                onChange={(e) =>
                  setValues({ ...values, [f.key]: e.target.value })
                }
                required={f.required !== false}
                disabled={busy}
              />
            </div>
          ) : (
            <label className={f.type === "textarea" ? "full" : ""}>
              {f.label}
              {f.required !== false ? " *" : ""}
              {f.options ? (
                <select
                  value={values[f.key]}
                  onChange={(e) => {
                    if (
                      form.quote &&
                      f.key === "currency" &&
                      values.currency !== e.target.value
                    ) {
                      const fx = quoteFx;
                      if (!fx || !canConvert) {
                        const hasAmounts = [
                          ...items.map((i) => i.price),
                          values.freight,
                          values.fees,
                          values.discount,
                        ].some((v) => Number(v || 0) !== 0);
                        if (!hasAmounts && e.target.value === "CNY") {
                          setValues({ ...values, currency: "CNY" });
                          setError("");
                          return;
                        }
                        setError(
                          en
                            ? "An exchange rate is required to switch currencies."
                            : "没有有效汇率，无法切换报价币种",
                        );
                        return;
                      }
                      const convert = (n: any) =>
                        (e.target.value === "USD"
                          ? new Decimal(n || 0).div(fx.rate)
                          : new Decimal(n || 0).times(fx.rate)
                        )
                          .toDecimalPlaces(2)
                          .toNumber();
                      setItems(
                        items.map((i) => ({
                          ...i,
                          price: convert(i.price),
                        })),
                      );
                      setValues({
                        ...values,
                        currency: e.target.value,
                        freight: convert(values.freight),
                        fees: convert(values.fees),
                        discount: convert(values.discount),
                      });
                      setError("");
                    } else {
                      if (
                        form.allocations &&
                        ["customer", "currency"].includes(f.key)
                      )
                        setAllocations([]);
                      setValues({ ...values, [f.key]: e.target.value });
                    }
                  }}
                  required={f.required !== false}
                >
                  {f.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : f.type === "textarea" ? (
                <textarea
                  value={values[f.key]}
                  onChange={(e) =>
                    setValues({ ...values, [f.key]: e.target.value })
                  }
                  required={f.required !== false}
                />
              ) : (
                <input
                  name={f.key}
                  type={f.type || "text"}
                  step={f.type === "number" ? "any" : undefined}
                  value={values[f.key]}
                  aria-invalid={fieldError?.key === f.key || undefined}
                  aria-describedby={
                    fieldError?.key === f.key ? "form-field-error" : undefined
                  }
                  onChange={(e) => {
                    if (fieldError?.key === f.key) setFieldError(null);
                    setValues({ ...values, [f.key]: e.target.value });
                  }}
                  required={f.required !== false}
                />
              )}
              {fieldError?.key === f.key && (
                <small
                  role="alert"
                  id="form-field-error"
                  className="field-error"
                >
                  {fieldError.message}
                </small>
              )}
            </label>
          )}
        </React.Fragment>
      ))}
    </div>
  );
  return (
    <div className={form.quote ? "quote-editor-page" : "modal-backdrop"}>
      <section className={form.quote ? "card quote-editor" : "modal wide"}>
        <div className="modal-head">
          <h2 ref={editorHeading} tabIndex={form.quote ? -1 : undefined}>
            {form.title}
          </h2>
          <button
            className="icon-btn"
            disabled={busy}
            aria-label={en ? "Close" : "关闭"}
            onClick={onClose}
          >
            <X />
          </button>
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const fields = e.currentTarget.elements;
            setBusy(true);
            setError("");
            setFieldError(null);
            try {
              if (form.quote && values.currency === "USD" && !canConvert)
                throw Error(
                  en
                    ? "No reference rate is available for a USD quotation."
                    : "暂无有效参考汇率，无法保存美元报价。",
                );
              await form.submit({
                ...values,
                ...(photo ? { photoContent: photo.split(",")[1] } : {}),
                ...(form.quote
                  ? {
                      items,
                      fxId: values.currency === "USD" ? quoteFx?.id : undefined,
                    }
                  : {}),
                ...(form.allocations ? { allocations } : {}),
              });
              onSuccess();
            } catch (e) {
              const problem = e as TradeError;
              const control = problem.field && fields.namedItem(problem.field);
              if (control instanceof HTMLInputElement && problem.field) {
                setFieldError({
                  key: problem.field,
                  message: errorText(problem, (zh, english) =>
                    en ? english : zh,
                  ),
                });
                control.focus();
              } else {
                setError(problem.message);
                onError(problem.message);
              }
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="modal-body">
            {form.productPhoto && (
              <div className="product-photo-editor">
                {photo || form.productPhoto.src ? (
                  <img
                    src={photo || form.productPhoto.src}
                    alt={en ? "Product preview" : "商品图片预览"}
                  />
                ) : (
                  <span className="product-photo-empty">
                    {en ? "No image" : "暂无图片"}
                  </span>
                )}
                <div>
                  <label>
                    {en ? "Product photo" : "商品照片"}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={busy}
                      onChange={(event) => {
                        const input = event.currentTarget;
                        const file = input.files?.[0];
                        photoReader.current?.abort();
                        setPhotoReading(false);
                        setPhoto("");
                        setError("");
                        input.setCustomValidity("");
                        if (!file) return;
                        const fail = (message: string) => {
                          input.setCustomValidity(message);
                          setError(message);
                          setPhotoReading(false);
                        };
                        if (file.size > 5 * 1024 * 1024) {
                          fail(
                            en
                              ? "Choose an image up to 5 MB."
                              : "请选择不超过 5 MB 的图片。",
                          );
                          return;
                        }
                        const reader = new FileReader();
                        photoReader.current = reader;
                        reader.onload = () => {
                          if (photoReader.current !== reader) return;
                          setPhoto(String(reader.result));
                          setPhotoReading(false);
                        };
                        reader.onerror = () =>
                          fail(
                            en
                              ? "Could not read the image."
                              : "无法读取所选图片。",
                          );
                        setPhotoReading(true);
                        reader.readAsDataURL(file);
                      }}
                    />
                  </label>
                  <small>
                    {photo
                      ? en
                        ? "New photo · pending save"
                        : "新图片 · 待保存"
                      : "JPEG / PNG / WebP · 5 MB"}
                  </small>
                </div>
              </div>
            )}
            {form.quote && (
              <>
                <nav
                  className="quote-sections"
                  aria-label={en ? "Editor sections" : "报价编辑分区"}
                >
                  {[
                    ["quote-account", en ? "Customer" : "客户与币种"],
                    ["quote-items", en ? "Items" : "商品明细"],
                    ["quote-terms", en ? "Terms" : "交易条款"],
                  ].map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className="link"
                      onClick={() =>
                        document
                          .getElementById(id)
                          ?.scrollIntoView({ block: "start" })
                      }
                    >
                      {label}
                    </button>
                  ))}
                </nav>
                <h3 id="quote-account">
                  {en ? "Customer & currency" : "客户与币种"}
                </h3>
                {form.sourceLabel && (
                  <p>
                    {en ? "Source request" : "来源需求"} · {form.sourceLabel}
                  </p>
                )}
              </>
            )}
            {renderFields(
              form.quote
                ? form.fields.filter((f) =>
                    ["customer", "currency"].includes(f.key),
                  )
                : form.fields,
            )}
            {form.allocations && (
              <div className="quote-lines">
                <h3>{en ? "Proposed allocations" : "拟分配至订单"}</h3>
                <p className="muted">
                  {en
                    ? "Select outstanding orders for this customer and currency. Allocations count as paid once the receipt is verified."
                    : "仅显示该客户同币种的未结订单。管理员核实到账后，分配金额才计入订单已收。"}
                </p>
                {allocations.map((a, i) => (
                  <div className="quote-line" key={i}>
                    <select
                      aria-label={en ? "Order to allocate" : "核销订单"}
                      value={a.order}
                      onChange={(e) =>
                        setAllocations(
                          allocations.map((x, j) =>
                            j === i ? { ...x, order: e.target.value } : x,
                          ),
                        )
                      }
                    >
                      {applicableOrders
                        .filter(
                          (o) =>
                            o.value === a.order ||
                            !allocations.some(
                              (other) => other.order === o.value,
                            ),
                        )
                        .map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                    </select>
                    <label>
                      {en ? "Allocation amount" : "分配金额"}
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={a.amount}
                        onChange={(e) =>
                          setAllocations(
                            allocations.map((x, j) =>
                              j === i
                                ? { ...x, amount: Number(e.target.value) }
                                : x,
                            ),
                          )
                        }
                      />
                    </label>
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={busy}
                      aria-label={
                        en
                          ? `Remove allocation ${i + 1}`
                          : `移除第${i + 1}项核销`
                      }
                      onClick={() =>
                        setAllocations(allocations.filter((_, j) => i !== j))
                      }
                    >
                      <X size={16} />
                    </button>
                  </div>
                ))}
                <button
                  className="btn"
                  type="button"
                  onClick={() => {
                    const o = applicableOrders.find(
                      (o) => !allocations.some((a) => a.order === o.value),
                    );
                    if (o)
                      setAllocations([
                        ...allocations,
                        { order: o.value, amount: 0 },
                      ]);
                  }}
                >
                  {en ? "Add allocation" : "增加订单分配"}
                </button>
                <p className="section-gap muted">
                  {en ? "Proposed" : "拟分配"} {values.currency}{" "}
                  {allocations.reduce((sum, a) => sum + a.amount, 0).toFixed(2)}
                  {en ? ", remaining " : "，剩余 "}
                  {money(
                    Number(values.amount || 0) -
                      allocations.reduce((sum, a) => sum + a.amount, 0),
                    values.currency,
                  )}
                </p>
              </div>
            )}
            {form.quote && (
              <div className="quote-lines">
                <h3 id="quote-items">{en ? "Quotation items" : "商品明细"}</h3>
                <p className="muted">
                  {canConvert
                    ? "1 USD = " +
                      quoteFx.rate +
                      " CNY · " +
                      quoteFx.date +
                      " · " +
                      quoteFx.source +
                      (quoteFx.simulated
                        ? en
                          ? " · Simulated"
                          : " · 模拟汇率"
                        : "") +
                      (quoteFx.stale
                        ? en
                          ? " · Older than 7 days"
                          : " · 数据已超过7天"
                        : "") +
                      (quoteFx.updateFailed
                        ? en
                          ? " · Update failed"
                          : " · 最近查询失败"
                        : "")
                    : en
                      ? "No valid exchange rate"
                      : "无可用汇率"}
                </p>
                {form.referenceFx?.id &&
                  quoteFx?.id !== form.referenceFx.id && (
                    <button
                      className="btn"
                      type="button"
                      onClick={() => setQuoteFx(form.referenceFx)}
                    >
                      {en
                        ? "Use current reference rate and keep unit prices"
                        : "采用最近参考汇率并保留单价"}
                    </button>
                  )}
                <button
                  type="button"
                  className="btn"
                  disabled={values.currency === "USD" && !canConvert}
                  onClick={() =>
                    setItems(
                      items.map((i) => {
                        const p = products.find((p) => p.id === i.product);
                        return p ? { ...i, price: referenceUnit(p) } : i;
                      }),
                    )
                  }
                >
                  {en
                    ? "Apply current reference prices"
                    : "按本单汇率采用产品参考价"}
                </button>
                <p className="muted">
                  {en
                    ? "Applying reference prices replaces the draft unit prices. FX updates alone do not change them."
                    : "已录入单价不会因后台汇率更新自动变化；采用参考价会替换本草稿商品单价。"}
                </p>
                {items.map((i, index) => (
                  <div className="quote-line" key={index}>
                    <select
                      aria-label={en ? "Product" : "商品"}
                      required
                      value={i.product}
                      onChange={(e) => {
                        const p = products.find(
                          (p) => p.id === e.target.value,
                        )!;
                        setItems(
                          items.map((x, n) =>
                            n === index
                              ? {
                                  product: p.id,
                                  qty: p.moq,
                                  price: referenceUnit(p),
                                }
                              : x,
                          ),
                        );
                      }}
                    >
                      <option value="" disabled>
                        {en ? "Choose a product" : "选择商品"}
                      </option>
                      {products
                        .filter(
                          (p) =>
                            p.id === i.product ||
                            !items.some((other) => other.product === p.id),
                        )
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.sku} · {en ? p.en || p.name : p.name}
                          </option>
                        ))}
                    </select>
                    <label>
                      {en ? "Quantity" : "数量"}
                      <input
                        aria-label={en ? "Quantity" : "数量"}
                        required
                        type="number"
                        min="1"
                        step="1"
                        value={i.qty}
                        onChange={(e) =>
                          setItems(
                            items.map((x, n) =>
                              n === index
                                ? { ...x, qty: Number(e.target.value) }
                                : x,
                            ),
                          )
                        }
                      />
                    </label>
                    <label>
                      {en ? "Unit price" : "单价"}
                      <input
                        aria-label={en ? "Unit price" : "单价"}
                        required
                        type="number"
                        min="0"
                        step="0.01"
                        value={i.price ?? ""}
                        onChange={(e) =>
                          setItems(
                            items.map((x, n) =>
                              n === index
                                ? { ...x, price: Number(e.target.value) }
                                : x,
                            ),
                          )
                        }
                      />
                    </label>
                    <small>
                      {products.find((p) => p.id === i.product)?.unit || ""} ·{" "}
                      {money(
                        Number(i.qty || 0) * Number(i.price || 0),
                        values.currency,
                      )}
                    </small>
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={items.length === 1}
                      aria-label={
                        en
                          ? `Remove product ${index + 1}`
                          : `移除第${index + 1}项商品`
                      }
                      onClick={() =>
                        setItems(items.filter((_, n) => n !== index))
                      }
                    >
                      <X size={16} />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setItems([...items, { product: "", qty: "", price: "" }]);
                  }}
                >
                  <Plus size={15} />
                  {en ? "Add product" : "增加商品"}
                </button>
              </div>
            )}
            {form.quote && (
              <section id="quote-terms">
                <h3>{en ? "Trade terms" : "交易条款"}</h3>
                {renderFields(
                  form.fields.filter(
                    (f) =>
                      !["customer", "currency", "taxNotes", "note"].includes(
                        f.key,
                      ),
                  ),
                )}
                <details>
                  <summary>
                    {en ? "Taxes and customer notes" : "税费与对客说明"}
                  </summary>
                  {renderFields(
                    form.fields.filter((f) =>
                      ["taxNotes", "note"].includes(f.key),
                    ),
                  )}
                </details>
              </section>
            )}
            {error && (
              <div role="alert" className="alert error section-gap">
                {error}
              </div>
            )}
          </div>
          <div className="modal-actions">
            {form.quote && (
              <div className="quote-live-total" aria-live="polite">
                <small>
                  {en ? "Subtotal" : "小计"}{" "}
                  {money(subtotal.toNumber(), values.currency)} ·{" "}
                  {en ? "Fees" : "费用"}{" "}
                  {money(
                    Number(values.freight || 0) + Number(values.fees || 0),
                    values.currency,
                  )}{" "}
                  · {en ? "Discount" : "折扣"}{" "}
                  {money(values.discount, values.currency)}
                </small>
                <strong>
                  {en ? "Total" : "合计"} {values.currency}{" "}
                  {money(total.toNumber(), values.currency)} ·{" "}
                  {en ? "Deposit" : "预付款"}{" "}
                  {money(
                    total
                      .times(values.depositPct || 0)
                      .div(100)
                      .toNumber(),
                    values.currency,
                  )}
                </strong>
                <small>
                  {form.savedDraft &&
                  values === initial.current.values &&
                  items === initial.current.items &&
                  quoteFx?.id === (form.savedFx || form.referenceFx)?.id
                    ? (en ? "Saved draft" : "已保存草稿") +
                      " · " +
                      form.savedDraft
                    : en
                      ? "Draft edits pending save"
                      : "待保存草稿"}
                </small>
              </div>
            )}
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={onClose}
            >
              {form.quote || form.allocations
                ? en
                  ? "Cancel"
                  : "取消"
                : "取消 / Cancel"}
            </button>
            <button className="btn primary" disabled={busy || photoReading}>
              {busy
                ? en
                  ? "Saving…"
                  : "保存中…"
                : form.quote
                  ? en
                    ? "Save draft"
                    : "保存草稿"
                  : form.allocations
                    ? en
                      ? "Submit payment lead"
                      : "提交回款线索"
                    : "确认保存 / Save"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

export type FormModalProps = Parameters<typeof FormModal>[0];
