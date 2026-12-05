import React from "react";

export const productUnit = (p: any, en = false): string => {
  const unit = p?.unit || "件";
  if (["箱", "box", "Box"].includes(unit)) return en ? "box" : "箱";
  if (["件", "pcs", "Pieces"].includes(unit)) return en ? "pcs" : "件";
  return unit;
};

export function quantitySummary(items: any[], en = false): string {
  const totals = new Map<string, number>();
  for (const item of items) {
    const unit = productUnit(item, en);
    totals.set(unit, (totals.get(unit) || 0) + Number(item.qty || 0));
  }
  return [...totals].map(([unit, qty]) => `${qty} ${unit}`).join(" / ");
}

export const productPrice = (p: any, currency: string): number | null =>
  currency === "USD" ? (p?.usd ?? null) : (p?.price ?? null);

type ReferenceRate = {
  id?: string | null;
  rate?: string | number | null;
  date?: string | null;
  source?: string | null;
  simulated?: boolean;
  stale?: boolean;
  updateFailed?: boolean;
};

export function TodayRate({ rate, en }: { rate?: ReferenceRate; en: boolean }) {
  const T = (zh: string, english: string) => (en ? english : zh);
  const hasValue =
    !!rate?.date && Number.isFinite(Number(rate.rate)) && Number(rate.rate) > 0;
  const status = [
    rate?.simulated && T("模拟", "Simulated"),
    rate?.stale && T("历史参考", "Older rate"),
    rate?.updateFailed && T("更新失败", "Update failed"),
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="today-rate" title={rate?.source || undefined}>
      <span className="rate-caption">
        {T("今日汇率", "Today's FX")}
        {hasValue && (
          <>
            {" "}
            · {T("数据日期", "Rate date")}{" "}
            <time dateTime={rate?.date ?? undefined}>{rate?.date}</time>
          </>
        )}
      </span>
      <span className="rate-value">
        <strong>
          {hasValue
            ? `1 USD = ${rate?.rate} CNY`
            : T("暂无汇率数据", "Rate unavailable")}
        </strong>
        {status && <small>{status}</small>}
      </span>
    </div>
  );
}

export function PricingNote({
  product,
  en,
  currency = "CNY",
}: {
  product: any;
  en: boolean;
  currency?: string;
}) {
  return (
    <p className="reference-price-caption">
      {en ? "Reference prices" : "参考价格"} · {currency}
      {currency === "USD" && !product?.pricingFx && (
        <> · {en ? "USD price unavailable" : "暂无美元参考价"}</>
      )}
    </p>
  );
}
