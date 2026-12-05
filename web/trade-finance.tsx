import React from "react";
import type { Entry, Execute } from "./trade-forms";
import { useTradeLanguage } from "./trade-language";

export { Attachment } from "./trade-attachment";
export const currencies: [string, string][] = [
  ["CNY", "CNY"],
  ["USD", "USD"],
];
export const options = (
  rows: Entry[],
  field: string = "name",
): [string, string][] =>
  rows.map((r) => [r.id, r[field] ? r[field] + " · " + r.id : r.id]);

const FreightLedger = React.lazy(() => import("./freight-ledger"));
const SupplierLedger = React.lazy(() => import("./supplier-ledger"));

type FinanceProps = {
  data: Record<string, Entry[]>;
  run: Execute;
  user: Entry;
  target: { kind: string; id: string } | null;
  ocean: boolean;
};
export function Finance({ ocean, ...props }: FinanceProps) {
  const T = useTradeLanguage();
  return (
    <React.Suspense
      fallback={
        <p role="status">
          {ocean
            ? T("正在读取海运台账…", "Loading freight ledger…")
            : T("正在读取供应商台账…", "Loading supplier ledger…")}
        </p>
      }
    >
      {ocean ? <FreightLedger {...props} /> : <SupplierLedger {...props} />}
    </React.Suspense>
  );
}
