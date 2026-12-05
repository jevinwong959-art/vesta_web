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
      (value) => value.trim() === "" || !Number.isFinite(+value) || +value < 0,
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
    (!(+line.exchange > 0) || line.tax.trim() === "" || !(+line.tax >= 0))
  )
    return null;
  if (
    [line.dutyRate, line.consolidation, line.profit, margin].some(
      (value) =>
        value !== "" &&
        (value.trim() === "" || !Number.isFinite(+value) || +value < 0),
    )
  )
    return null;
  if (+margin >= 100 || +settings.dutyBasis > 100) return null;

  const boxCbm = new Decimal(line.length)
    .times(line.width)
    .times(line.height)
    .div(1e6);
  const cartons = new Decimal(settings.capacity).div(boxCbm);
  const perCarton = (value: string) =>
    new Decimal(value).times(boxCbm).div(settings.capacity);
  const fob =
    line.currency === "CNY"
      ? new Decimal(line.supplierPrice)
          .div(line.exchange)
          .div(new Decimal(line.tax).div(100).plus(1))
      : new Decimal(line.supplierPrice);
  const port = perCarton(settings.port);
  const consolidation =
    line.consolidation === ""
      ? perCarton(settings.consolidation)
      : new Decimal(line.consolidation);
  const freight = perCarton(settings.freight);
  const duty = fob
    .times(settings.dutyBasis)
    .times(line.dutyRate || settings.dutyRate)
    .div(10000);
  const landed = fob.plus(port).plus(consolidation).plus(freight).plus(duty);
  const profit =
    line.profit !== ""
      ? new Decimal(line.profit)
      : margin !== ""
        ? landed.times(margin).div(new Decimal(100).minus(margin))
        : perCarton(settings.profitPerContainer);
  const unitPrice = landed.plus(profit);
  const unitCents = unitPrice
    .times(100)
    .toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  const totalCents = unitCents.times(line.quantity).toNumber();
  if (!Number.isFinite(cartons.toNumber()) || !Number.isSafeInteger(totalCents))
    return null;
  return {
    cartons: cartons.toNumber(),
    cbm: boxCbm.times(line.quantity).toNumber(),
    fob: fob.toNumber(),
    port: port.toNumber(),
    consolidation: consolidation.toNumber(),
    freight: freight.toNumber(),
    duty: duty.toNumber(),
    landed: landed.toNumber(),
    profit: profit.toNumber(),
    profitTotal: profit.times(line.quantity).toNumber(),
    profitContainer: profit.times(cartons).toNumber(),
    unitPrice: unitPrice.toNumber(),
    rawTotal: unitPrice.times(line.quantity).toNumber(),
    customerUnit: unitCents.div(100).toNumber(),
    customerTotal: totalCents / 100,
    totalCents,
  };
}

export function pricingBasis(quote: Record<string, any>) {
  return JSON.stringify([
    quote.currency,
    quote.freight || 0,
    quote.fees || 0,
    quote.discount || 0,
    quote.containerPricingStamp || "",
    quote.items.map((i: Record<string, any>) => [
      i.product,
      i.qty,
      i.unit,
      i.price,
    ]),
  ]);
}
