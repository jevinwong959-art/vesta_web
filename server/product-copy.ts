/** Split provenance embedded by the VESTA-570 catalogue importer on read.
 * Existing snapshots stay stored verbatim. Staff can save the separated fields.
 */
export function productCopy<T extends Record<string, any>>(product: T) {
  const zh = String(product.spec || "");
  const en = String(product.specEn || "");
  const zhSource = zh.match(/原售价\s*USD[\s\S]*$/i)?.[0];
  const enSource = en.match(/Source price USD[\s\S]*$/i)?.[0];
  if (!zhSource && !enSource) return product;
  return {
    ...product,
    spec: zhSource ? zh.slice(0, zh.indexOf(zhSource)).trim() : zh,
    specEn: enSource ? en.slice(0, en.indexOf(enSource)).trim() : en,
    internalNotes: [product.internalNotes, zhSource, enSource]
      .filter(Boolean)
      .join("\n"),
    termsConfirmed:
      product.termsConfirmed ??
      !(/演示默认值/.test(zh) || /demo defaults/i.test(en)),
  };
}
