import Decimal from "decimal.js";
import { Store } from "./db";
import { referenceRate } from "./fx";

// The catalogue has one base price. Legacy stored USD values are not prices
// derived from today's rate and must not be presented as such.
export async function cataloguePricing(db: Store, products: any[]) {
  const reference = await referenceRate(db);
  const fx = reference.id ? reference : null;
  return products.map((p) => ({
    ...p,
    usd: fx
      ? new Decimal(p.price).div(fx.rate).toDecimalPlaces(2).toNumber()
      : null,
    pricingFx: fx || null,
  }));
}
