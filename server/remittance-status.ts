/** Allocation state of a positive bank transfer, measured in its own currency. */
export function remittanceStatus(amount: number, unallocated: number) {
  const remainder = Math.round(unallocated * 100);
  if (remainder === 0) return "allocated";
  if (remainder === Math.round(amount * 100)) return "unallocated";
  return "partial";
}
