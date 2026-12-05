import { useEffect, useState } from "react";
import type { RequestDraft } from "./parity";

type BasketItem = { product: string; qty: number };
type DraftData = { items: BasketItem[]; draft: RequestDraft | null };
const empty = (): DraftData => ({ items: [], draft: null });

function readDraft(key: string): DraftData {
  const raw = localStorage.getItem(key);
  if (!raw) return empty();
  const { items, draft } = JSON.parse(raw);
  if (
    !Array.isArray(items) ||
    !items.every(
      (item) =>
        item &&
        typeof item.product === "string" &&
        Number.isSafeInteger(item.qty) &&
        item.qty >= 0,
    )
  )
    return empty();
  const validDraft =
    draft &&
    ["CNY", "USD"].includes(draft.currency) &&
    ["inquiry", "order_request"].includes(draft.type) &&
    ["customer", "eta", "address", "note"].every(
      (field) => typeof draft[field] === "string",
    );
  return { items, draft: validDraft ? draft : null };
}

export function useRequestDraft(account?: {
  id: string;
  customer?: string;
  role: string;
}) {
  const key =
    account?.role === "customer"
      ? "vesta-request-v1/" +
        encodeURIComponent(account.id) +
        "/" +
        encodeURIComponent(account.customer || "")
      : "";
  const [loadedKey, setLoadedKey] = useState<string>();
  const [items, setItems] = useState<BasketItem[]>([]);
  const [draft, setDraft] = useState<RequestDraft | null>(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    let value = empty();
    try {
      if (key) value = readDraft(key);
    } catch {
      /* A damaged draft can be replaced. */
    }
    setItems(value.items);
    setDraft(value.draft);
    setLoadedKey(key);
  }, [key]);
  useEffect(() => {
    if (!key || loadedKey !== key) return;
    try {
      if (items.length || draft)
        localStorage.setItem(key, JSON.stringify({ items, draft }));
      else localStorage.removeItem(key);
      setSaved(true);
    } catch {
      setSaved(false);
    }
  }, [key, loadedKey, items, draft]);
  return { items, setItems, draft, setDraft, saved };
}
