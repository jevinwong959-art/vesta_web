import Decimal from "decimal.js";

export function quotedUnitsPerCarton(unit: string, packing: number) {
  return /^(箱|盒|box|cartons?|boxes|ctn)$/i.test(unit) ? 1 : packing;
}

export function convertedLinePrice(
  cartonUsd: number,
  rate: number,
  units: number,
  quantity: number,
) {
  const unitPrice = new Decimal(cartonUsd)
    .times(rate)
    .div(units)
    .toDecimalPlaces(2);
  return {
    unitPrice: unitPrice.toNumber(),
    lineTotal: unitPrice.times(quantity).toDecimalPlaces(2).toNumber(),
  };
}

export function pricedQuotationTotal(
  items: { price: number; qty: number }[],
  freight = 0,
  fees = 0,
  discount = 0,
) {
  const subtotal = items.reduce(
    (sum, item) => sum.plus(new Decimal(item.price).times(item.qty)),
    new Decimal(freight).plus(fees).minus(discount),
  );
  return subtotal.toDecimalPlaces(2).toNumber();
}

export const quoteDefaults = {
  capacity: 67,
  port: 800,
  consolidation: 800,
  freight: 10500,
  dutyBasis: 60,
  dutyRate: 16,
  profitPerContainer: 4000,
};

export const blankQuoteLine = {
  product: "",
  code: "",
  specs: "",
  length: "",
  width: "",
  height: "",
  packing: "",
  quantity: "",
  supplierPrice: "",
  currency: "USD",
  exchange: "6.6",
  tax: "0",
  dutyRate: "",
  consolidation: "",
  profit: "",
};

export type QuoteSettings = Record<keyof typeof quoteDefaults, string>;
export type QuoteLine = typeof blankQuoteLine & { id: number };

export function calculateQuoteLine(
  line: QuoteLine,
  settings: QuoteSettings,
  margin: string,
) {
  const required = [
    line.length,
    line.width,
    line.height,
    line.quantity,
    line.supplierPrice,
    ...Object.values(settings),
  ];
  if (
    required.some(
      (value) => value === "" || !Number.isFinite(+value) || +value < 0,
    )
  )
    return null;
  if (
    !line.product.trim() ||
    ![
      line.length,
      line.width,
      line.height,
      line.quantity,
      settings.capacity,
    ].every((value) => +value > 0)
  )
    return null;
  if (
    !Number.isInteger(+line.quantity) ||
    !Number.isInteger(+line.packing) ||
    +line.packing < 0
  )
    return null;
  if (
    line.currency === "CNY" &&
    ![line.exchange, line.tax].every((v) => Number.isFinite(+v))
  )
    return null;
  if (
    line.currency === "CNY" &&
    (!(+line.exchange > 0) || line.tax === "" || !(+line.tax >= 0))
  )
    return null;
  if (
    [line.dutyRate, line.consolidation, line.profit, margin].some(
      (value) => !Number.isFinite(+value) || +value < 0,
    )
  )
    return null;
  if (+margin >= 100 || +settings.dutyBasis > 100) return null;

  const cartons =
    (+settings.capacity * 1e6) / (+line.length * +line.width * +line.height);
  const fob =
    +line.supplierPrice /
    (line.currency === "CNY" ? +line.exchange * (1 + +line.tax / 100) : 1);
  const port = +settings.port / cartons;
  const consolidation =
    line.consolidation === ""
      ? +settings.consolidation / cartons
      : +line.consolidation;
  const freight = +settings.freight / cartons;
  const duty =
    fob *
    (+settings.dutyBasis / 100) *
    (+(line.dutyRate || settings.dutyRate) / 100);
  const landed = fob + port + consolidation + freight + duty;
  const profit =
    line.profit !== ""
      ? +line.profit
      : margin !== ""
        ? landed / (1 - +margin / 100) - landed
        : +settings.profitPerContainer / cartons;
  const unitPrice = landed + profit;
  const unitCents = Math.round((unitPrice + Number.EPSILON) * 100);
  const totalCents = unitCents * +line.quantity;
  if (
    !Number.isFinite(cartons) ||
    cartons <= 0 ||
    !Number.isSafeInteger(totalCents)
  )
    return null;
  return {
    cartons,
    cbm: (+settings.capacity / cartons) * +line.quantity,
    fob,
    port,
    consolidation,
    freight,
    duty,
    landed,
    profit,
    profitTotal: profit * +line.quantity,
    profitContainer: profit * cartons,
    unitPrice,
    rawTotal: unitPrice * +line.quantity,
    customerUnit: unitCents / 100,
    customerTotal: totalCents / 100,
    totalCents,
  };
}
