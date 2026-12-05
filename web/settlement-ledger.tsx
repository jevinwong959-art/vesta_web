import React, { type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import "./settlement-ledger.css";

const amountFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function LedgerAmounts({
  amounts,
}: {
  amounts: { currency: string; amount: number }[];
}) {
  if (!amounts.length) return <>0.00</>;
  return (
    <span
      className="ledger-amounts"
      data-multiple={amounts.length > 1 || undefined}
    >
      {amounts.map(({ currency, amount }) => (
        <span key={currency} className="ledger-amount">
          <span className="ledger-iso">{currency}</span>{" "}
          <span>{amountFormat.format(amount)}</span>
        </span>
      ))}
    </span>
  );
}

export function LedgerSummary({
  label,
  items,
}: {
  label: string;
  items: { label: string; value: ReactNode; hint: string; icon: LucideIcon }[];
}) {
  return (
    <dl className="ledger-summary" aria-label={label}>
      {items.map(({ label, value, hint, icon: Icon }) => (
        <div className="ledger-metric" key={label}>
          <dt>
            {label}
            <Icon size={18} strokeWidth={1.7} aria-hidden="true" />
          </dt>
          <dd className="ledger-value">{value}</dd>
          <dd className="ledger-caption">{hint}</dd>
        </div>
      ))}
    </dl>
  );
}

export function LedgerPanel({
  title,
  description,
  actions,
  filters,
  children,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  filters?: ReactNode;
  children: ReactNode;
}) {
  const heading = React.useId();
  return (
    <section className="ledger-panel" aria-labelledby={heading}>
      <header className="settlement-heading">
        <div>
          <h2 id={heading}>{title}</h2>
          {description && <p>{description}</p>}
        </div>
        {actions && <div className="settlement-actions">{actions}</div>}
      </header>
      {filters && <div className="ledger-filters">{filters}</div>}
      {children}
    </section>
  );
}
