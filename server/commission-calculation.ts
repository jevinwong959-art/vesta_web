import Decimal from "decimal.js";

// Release basis is the verified deposit before settlement, then the full order.
export function commissionAmounts(
  orderTotal: number,
  rate: number,
  releaseBasisCents: number,
  paidCents: number,
) {
  const due = new Decimal(orderTotal).times(rate).round().toNumber();
  const orderCents = Math.round(orderTotal * 100);
  const earned = orderCents
    ? Math.min(due, Math.round((due * releaseBasisCents) / orderCents))
    : 0;
  return {
    due: due / 100,
    earned: earned / 100,
    payable: Math.max(0, earned - paidCents) / 100,
    overpaid: Math.max(0, paidCents - earned) / 100,
  };
}
