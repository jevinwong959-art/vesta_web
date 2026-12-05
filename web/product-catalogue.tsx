import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, Package } from "lucide-react";
import { EmptyState } from "./records-table";
import { fmt as money } from "./workspace";
import { ModalAccess } from "./modal-access";
import { Dialog, KV } from "./parity";
import { PricingNote, productPrice, productUnit } from "./pricing";
import "./product-catalogue.css";
type Row = { id: string; [key: string]: any };

export function StaffCatalogue({
  en,
  read,
  close,
}: {
  en: boolean;
  read: () => Promise<Row[]>;
  close: () => void;
}) {
  const [currency, setCurrency] = useState("CNY");
  const [products, setProducts] = useState<Row[]>();
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [selected, setSelected] = useState("");
  const getProducts = useRef(read);
  getProducts.current = read;
  const heading = useRef<HTMLElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  useEffect(() => {
    let active = true;
    setError("");
    getProducts
      .current()
      .then((rows) => {
        if (active) setProducts(rows);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [reload]);
  const detail = products?.find((p) => p.id === selected);
  const back = (
    <button className="btn compact catalogue-back" onClick={close}>
      <ArrowLeft size={15} aria-hidden="true" />
      {en ? "Back to workspace" : "返回工作台"}
    </button>
  );
  return (
    <div className="workspace portal-layout staff-catalogue">
      <ModalAccess />
      <main>
        <section
          className="content"
          tabIndex={-1}
          ref={heading}
          aria-label={en ? "Products" : "产品目录"}
        >
          {products ? (
            <ProductCatalogue
              currency={currency}
              setCurrency={setCurrency}
              products={products}
              en={en}
              onDetails={(p) => setSelected(p.id)}
              cataloguePhoto
              back={back}
            />
          ) : (
            <>
              <div className="catalog-heading">
                <h1>{en ? "Products" : "产品目录"}</h1>
                {back}
              </div>
              {error ? (
                <div role="alert">
                  <p>{error}</p>
                  <button
                    className="btn"
                    onClick={() => setReload((n) => n + 1)}
                  >
                    {en ? "Retry" : "重试"}
                  </button>
                </div>
              ) : (
                <p role="status">
                  {en ? "Loading products…" : "正在加载商品…"}
                </p>
              )}
            </>
          )}
          {detail && (
            <Dialog
              title={
                (en ? "Product details" : "产品资料") +
                " · " +
                (en ? detail.en || detail.name : detail.name)
              }
              onClose={() => setSelected("")}
            >
              <ProductInfo
                product={detail}
                en={en}
                currency={currency}
                cataloguePhoto
              />
            </Dialog>
          )}
        </section>
      </main>
    </div>
  );
}
const productKinds: Record<string, string> = {
  "VT-TM500": "cup",
  "VT-BP156": "bag",
  "VT-NB-A5": "book",
  "VT-UM03": "umbrella",
  "VT-CB12": "tote",
  "VT-GBOX": "box",
};
const categoryNames: Record<string, string> = {
  杯具: "Drinkware",
  PET沙拉碗: "PET salad bowls",
  PET杯: "PET cups",
  PET盖: "PET lids",
  日用礼品: "Everyday gifts",
  商务出行: "Travel",
  办公文具: "Office",
  包装配套: "Packaging",
};
export const categoryLabel = (category: string, en: boolean) =>
  en ? categoryNames[category] || category : category;
export function productImage(p: Row, cataloguePhoto = false) {
  return p.photo
    ? (cataloguePhoto ? "/api/v1/portal-catalogue/" : "/api/v1/products/") +
        encodeURIComponent(p.id) +
        "/photo?v=" +
        encodeURIComponent(p.photo)
    : p.kind || productKinds[p.sku]
      ? "/products/" + (p.kind || productKinds[p.sku]) + ".svg"
      : undefined;
}

function ProductPhoto({
  product,
  en,
  cataloguePhoto,
  detail = false,
}: {
  product: Row;
  en: boolean;
  cataloguePhoto: boolean;
  detail?: boolean;
}) {
  const src = productImage(product, cataloguePhoto);
  const [failed, setFailed] = useState<string>();
  if (!src || failed === src) {
    return (
      <div
        className={"no-product-photo" + (detail ? " detail-product-art" : "")}
      >
        <Package size={28} strokeWidth={1.25} aria-hidden="true" />
        <small>{en ? "No product photo" : "暂无商品图"}</small>
      </div>
    );
  }
  return (
    <img
      className={detail ? "detail-product-art" : undefined}
      src={src}
      alt={
        (en ? product.en || product.name : product.name) +
        (product.photo ? "" : en ? " illustration" : " 示意图")
      }
      onError={() => setFailed(src)}
    />
  );
}

export function ProductInfo({
  product,
  en,
  showCost = false,
  currency = "CNY",
  cataloguePhoto = false,
}: {
  product: Row;
  en: boolean;
  showCost?: boolean;
  currency?: string;
  cataloguePhoto?: boolean;
}) {
  const T = (zh: string, english: string) => (en ? english : zh);
  return (
    <>
      <PricingNote product={product} en={en} currency={currency} />
      <ProductPhoto
        product={product}
        en={en}
        cataloguePhoto={cataloguePhoto}
        detail
      />
      <KV
        items={[
          ["SKU", product.sku],
          [
            T("规格", "Specifications"),
            en ? product.specEn || product.spec : product.spec,
          ],
          [T("计价单位", "Pricing unit"), productUnit(product, en)],
          [
            T("起订量", "MOQ"),
            product.moq
              ? `${product.moq} ${productUnit(product, en)}`
              : T("询价确认", "On request"),
          ],
          [
            currency,
            productPrice(product, currency) === null
              ? T("暂无美元参考价", "USD price unavailable")
              : money(productPrice(product, currency)!, currency),
          ],
          [
            T("可用库存", "Available"),
            String(product.stock - product.reserved),
          ],
          [
            T("交期（天）", "Lead days"),
            product.lead ?? T("询价确认", "On request"),
          ],
          ...(showCost
            ? [
                [
                  "成本 CNY",
                  product.cost == null
                    ? T("待核价", "Not set")
                    : money(product.cost),
                ] as [string, React.ReactNode],
              ]
            : []),
        ]}
      />
    </>
  );
}
export function ProductCatalogue({
  products,
  en,
  onDetails,
  currency,
  setCurrency,
  onAdd,
  busy,
  onContact,
  back,
  cataloguePhoto = false,
}: {
  products: Row[];
  en: boolean;
  onDetails: (product: Row) => void;
  currency: string;
  setCurrency: (currency: string) => void;
  onAdd?: (product: Row) => void;
  busy?: boolean;
  onContact?: () => void;
  back?: React.ReactNode;
  cataloguePhoto?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const visible = products.filter(
    (p) =>
      (statusFilter === "all" || p.category === statusFilter) &&
      JSON.stringify(p).toLowerCase().includes(query.trim().toLowerCase()),
  );
  const T = (zh: string, english: string) => (en ? english : zh);
  return (
    <>
      {" "}
      <div className="catalog-heading" id="product-selection" tabIndex={-1}>
        <div>
          <h1>{T("产品目录", "Products")}</h1>
          <p className="muted">
            {T(
              "参考价格 · 最终以发布给您的报价为准",
              "Reference prices · See your published quotation for final pricing",
            )}
          </p>
        </div>
        <input
          aria-label={T("搜索产品", "Search products")}
          placeholder={T("搜索产品、型号…", "Search products or SKU…")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <label className="catalog-currency">
          {T("目录参考币种", "Catalogue currency")}
          <select
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
          >
            <option>CNY</option>
            <option>USD</option>
          </select>
        </label>
        {back}
      </div>
      <div className="filter-chips">
        {["all", ...new Set(products.map((p) => p.category))].map((c) => (
          <button
            key={c}
            className={statusFilter === c ? "active" : ""}
            aria-pressed={statusFilter === c}
            onClick={() => setStatusFilter(c)}
          >
            {c === "all"
              ? T("全部产品", "All products")
              : (en && products.find((p) => p.category === c)?.categoryEn) ||
                categoryLabel(c, en)}
          </button>
        ))}
      </div>
      <div className="product-grid">
        {!visible.length && (
          <EmptyState
            filtered={Boolean(query || statusFilter !== "all")}
            title={
              query || statusFilter !== "all"
                ? T("没有匹配的产品", "No matching products")
                : T("暂无可选产品", "No products available")
            }
            description={
              query || statusFilter !== "all"
                ? T(
                    "试试其他关键词，或清除筛选查看全部产品。",
                    "Try another search or clear filters to see all products.",
                  )
                : onContact
                  ? T(
                      "可在公司资料查看专属联系人，确认产品供应情况。",
                      "Find your contact in Company profile to ask about product availability.",
                    )
                  : undefined
            }
            action={
              query || statusFilter !== "all"
                ? {
                    label: T("清除筛选", "Clear filters"),
                    onClick: () => {
                      setQuery("");
                      setStatusFilter("all");
                    },
                  }
                : onContact && {
                    label: T("联系资料", "Contact details"),
                    onClick: onContact,
                  }
            }
          />
        )}
        {visible.map((p, i) => (
          <article className="product-card" key={p.id}>
            <div className={"product-art art-" + (i % 6)}>
              <ProductPhoto
                product={p}
                en={en}
                cataloguePhoto={cataloguePhoto}
              />
              <span>{p.sku}</span>
            </div>
            <div className="product-info">
              <small>
                {(en && p.categoryEn) || categoryLabel(p.category, en)}
              </small>
              <h2>{en ? p.en : p.name}</h2>
              {(!en || p.specEn) && <p>{en ? p.specEn : p.spec || p.en}</p>}
              <div className="product-meta">
                <span>
                  {T("起订量", "MOQ")}{" "}
                  <strong>
                    {p.moq
                      ? `${p.moq} ${productUnit(p, en)}`
                      : T("询价确认", "On request")}
                  </strong>
                </span>
                <span>
                  {T("交期", "Lead time")}{" "}
                  <strong>
                    {p.lead
                      ? `${p.lead}${T(" 天", " days")}`
                      : T("询价确认", "On request")}
                  </strong>
                </span>
              </div>
              <div className="product-price">
                {productPrice(p, currency) === null
                  ? T("暂无美元参考价", "USD price unavailable")
                  : money(productPrice(p, currency)!, currency)}{" "}
                <small>/ {productUnit(p, en)}</small>
              </div>
              <div className="card-actions">
                <button className="btn" onClick={() => onDetails(p)}>
                  {T("产品资料", "Details")}
                </button>
                {onAdd && (
                  <button
                    className="btn primary"
                    disabled={busy}
                    onClick={() => onAdd(p)}
                  >
                    {T("加入需求清单", "Add to basket")}
                  </button>
                )}
              </div>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
