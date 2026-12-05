import { useState } from "react";
import { displayTime } from "./clock";
import { Dialog, KV } from "./parity";
import { productUnit } from "./pricing";
import { EmptyState, RecordsTable } from "./records-table";

type Row = { id: string; [key: string]: any };
type View = "stock" | "adjustments" | "ledger";
type Props = {
  initialView?: View;
  products: Row[];
  visible: Row[];
  adjustments: Row[];
  ledger: Row[];
  role: string;
  en: boolean;
  busy: boolean;
  onProduct: (product: Row) => void;
  onRequest: (payload: object) => Promise<unknown>;
  onApprove: (id: string) => void;
  onClear: () => void;
  filtered: boolean;
};

function AdjustmentForm({
  product,
  en,
  onRequest,
  onClose,
}: {
  product: Row;
  en: boolean;
  onRequest: Props["onRequest"];
  onClose: () => void;
}) {
  const t = (zh: string, english: string) => (en ? english : zh);
  const [direction, setDirection] = useState("add");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [key] = useState(() => crypto.randomUUID());
  const unit = productUnit(product, en);
  const qty = Number(quantity) * (direction === "add" ? 1 : -1);
  const valid =
    Number.isInteger(qty) && Math.abs(qty) >= 1 && Math.abs(qty) <= 1_000_000;
  const projected = product.stock + qty;
  const belowReserved = valid && projected < product.reserved;
  return (
    <Dialog
      title={t("库存调整申请", "Stock adjustment request")}
      wide={false}
      onClose={() => {
        if (!busy) onClose();
      }}
      closeDisabled={busy}
      footer={
        <button
          form="stock-adjustment"
          className="btn primary"
          disabled={busy || belowReserved}
        >
          {t("提交调整申请", "Submit adjustment request")}
        </button>
      }
    >
      <KV
        items={[
          [
            t("商品", "Product"),
            en ? product.en || product.name : product.name,
          ],
          ["SKU", product.sku],
          [t("当前实物库存", "Current on hand"), product.stock + " " + unit],
          [t("已预留", "Reserved"), product.reserved + " " + unit],
        ]}
      />
      <form
        id="stock-adjustment"
        className="form-grid"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!valid || belowReserved || busy) return;
          setBusy(true);
          setError("");
          try {
            await onRequest({
              product: product.id,
              qty,
              reason: reason.trim(),
              key,
            });
            onClose();
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          {t("调整方向", "Direction")}
          <select
            value={direction}
            onChange={(e) => setDirection(e.target.value)}
          >
            <option value="add">{t("增加", "Increase")}</option>
            <option value="remove">{t("减少", "Decrease")}</option>
          </select>
        </label>
        <label>
          {t("调整数量", "Quantity")} ({unit})
          <input
            type="number"
            min="1"
            max="1000000"
            step="1"
            required
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
          />
        </label>
        <label className="full">
          {t("调整依据", "Reason")}
          <textarea
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <div className="notice-box full" role="status">
          {t("预计调整后库存", "Projected on hand")}{" "}
          <strong>{valid ? projected + " " + unit : "—"}</strong>
          <small className="sub">
            {belowReserved
              ? t(
                  "预计库存低于已预留数量，请核对调整数量。",
                  "Projected stock is below the reserved quantity. Check the quantity.",
                )
              : t(
                  "审批通过后更新实物库存。",
                  "On-hand stock changes after approval.",
                )}
          </small>
        </div>
        {error && (
          <p className="full" role="alert">
            {error}
          </p>
        )}
      </form>
    </Dialog>
  );
}

export function Inventory({
  initialView = "stock",
  products,
  visible,
  adjustments,
  ledger,
  role,
  en,
  busy,
  onProduct,
  onRequest,
  onApprove,
  onClear,
  filtered,
}: Props) {
  const t = (zh: string, english: string) => (en ? english : zh);
  const [view, setView] = useState<View>(initialView);
  const [editing, setEditing] = useState<string | null>(null);
  const selected = products.find((p) => p.id === editing);
  const byId = new Map(visible.map((p) => [p.id, p]));
  const productLink = (p: Row) => (
    <button type="button" className="link" onClick={() => onProduct(p)}>
      {p.sku}
      <small className="sub">{en ? p.en || p.name : p.name}</small>
    </button>
  );
  const labels: Record<View, string> = {
    stock: t("库存列表", "Stock levels"),
    adjustments: t("调整记录", "Adjustment requests"),
    ledger: t("库存流水", "Stock movements"),
  };
  const quantity = (n: number, p?: Row) =>
    String(n) + (p ? " " + productUnit(p, en) : "");
  const empty = (
    <EmptyState
      filtered={filtered}
      title={
        filtered
          ? t("没有匹配的记录", "No matching records")
          : t("暂无记录", "No records yet")
      }
      action={
        filtered
          ? { label: t("清除筛选", "Clear filters"), onClick: onClear }
          : undefined
      }
    />
  );
  return (
    <>
      <section className="card mobile-records">
        <div
          className="tabs"
          role="group"
          aria-label={t("库存视图", "Inventory views")}
        >
          {(Object.keys(labels) as View[]).map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={id === view}
              className={id === view ? "active" : ""}
              onClick={() => setView(id)}
            >
              {labels[id]}
            </button>
          ))}
        </div>
        {view === "stock" && (
          <RecordsTable
            paginate
            empty={empty}
            heads={[
              t("SKU / 商品", "SKU / Product"),
              t("可用库存", "Available"),
              t("实物库存", "On hand"),
              t("预留", "Reserved"),
              t("安全库存 / 仓位", "Safety stock / Location"),
              ...(role === "manager" ? [t("操作", "Actions")] : []),
            ]}
            rows={visible.map((p) => [
              productLink(p),
              <>
                {quantity(p.stock - p.reserved, p)}
                {p.stock - p.reserved < (p.safe || 0) && (
                  <small className="sub overdue">
                    {t("低库存", "Low stock")}
                  </small>
                )}
              </>,
              quantity(p.stock, p),
              quantity(p.reserved, p),
              <>
                {p.safe == null ? "—" : quantity(p.safe, p)}
                <small className="sub">{p.warehouse || "—"}</small>
              </>,
              ...(role === "manager"
                ? [
                    <button className="btn" onClick={() => setEditing(p.id)}>
                      {t("申请调整", "Request adjustment")}
                    </button>,
                  ]
                : []),
            ])}
          />
        )}
        {view === "adjustments" && (
          <RecordsTable
            paginate
            empty={empty}
            heads={[
              t("商品", "Product"),
              t("调整数量", "Change"),
              t("调整依据", "Reason"),
              t("状态", "Status"),
              ...(role === "owner" ? [t("操作", "Actions")] : []),
            ]}
            rows={adjustments
              .filter((r) => !filtered || byId.has(r.product))
              .map((r) => {
                const p = byId.get(r.product);
                return [
                  p ? productLink(p) : r.product,
                  quantity(r.qty, p),
                  r.reason,
                  r.status === "approved"
                    ? t("已批准", "Approved")
                    : t("待审批", "Pending approval"),
                  ...(role === "owner"
                    ? [
                        r.status === "pending" ? (
                          <button
                            disabled={busy}
                            className="btn"
                            onClick={() => onApprove(r.id)}
                          >
                            {t("批准调整", "Approve adjustment")}
                          </button>
                        ) : (
                          "—"
                        ),
                      ]
                    : []),
                ];
              })}
          />
        )}
        {view === "ledger" && (
          <RecordsTable
            paginate
            empty={empty}
            heads={[
              t("时间（北京时间）", "Time (Shanghai)"),
              t("商品", "Product"),
              t("变动数量", "Change"),
              t("依据", "Reference"),
            ]}
            rows={ledger
              .filter((r) => !filtered || byId.has(r.product))
              .sort((a, b) => String(b.at).localeCompare(String(a.at)))
              .map((r) => {
                const p = byId.get(r.product);
                const labels: Record<string, string> = {
                  adjustment: t("库存调整", "Stock adjustment"),
                  opening: t("期初库存", "Opening stock"),
                };
                return [
                  displayTime(r.at, en),
                  p ? productLink(p) : r.product,
                  quantity(r.qty, p),
                  r.order || labels[r.type] || r.type,
                ];
              })}
          />
        )}
      </section>
      {selected && (
        <AdjustmentForm
          key={selected.id}
          product={selected}
          en={en}
          onRequest={onRequest}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
