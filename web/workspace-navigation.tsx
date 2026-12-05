import React, { useEffect, useState } from "react";
import {
  Star,
  ChevronDown,
  LayoutDashboard,
  Users,
  Truck,
  Package,
  Wallet,
  Settings,
  type LucideIcon,
} from "lucide-react";

const groups = [
  {
    id: "work",
    zh: "工作台",
    en: "Workspace",
    icon: LayoutDashboard,
    pages: ["dashboard", "notifications"],
  },
  {
    id: "customers",
    zh: "客户管理",
    en: "Customers",
    icon: Users,
    pages: ["customers"],
  },
  {
    id: "sales",
    zh: "销售与订单",
    en: "Sales & orders",
    icon: Truck,
    pages: ["quotes", "orders", "contracts"],
  },
  {
    id: "products",
    zh: "产品与库存",
    en: "Products & inventory",
    icon: Package,
    pages: ["products", "inventory"],
  },
  {
    id: "funds",
    zh: "资金与结算",
    en: "Finance & settlement",
    icon: Wallet,
    pages: ["receipts", "finance", "freight", "commissions"],
  },
  {
    id: "system",
    zh: "系统设置",
    en: "System settings",
    icon: Settings,
    pages: ["settings", "rules", "data", "audits", "mails"],
  },
];

export function WorkspaceNavigation({
  page,
  en,
  links,
  onGo,
  userId,
}: {
  userId: string;
  page: string;
  en: boolean;
  links: { id: string; label: string; icon: LucideIcon }[];
  onGo: (id: string) => void;
}) {
  const activeGroup = groups.find((group) => group.pages.includes(page))?.id;
  const key = "vesta-navigation-" + userId;
  function read(key: string): string[] {
    try {
      const value: unknown = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(value)
        ? value.filter((v) => typeof v === "string")
        : [];
    } catch {
      return [];
    }
  }
  const [expanded, setExpanded] = useState<string[]>(() =>
    read(key + "-groups"),
  );
  const [favorites, setFavorites] = useState<string[]>(() => [
    ...new Set(
      read(key + "-favorites").map((id) =>
        id === "inquiries" ? "quotes" : id,
      ),
    ),
  ]);
  useEffect(() => {
    try {
      localStorage.setItem(key + "-groups", JSON.stringify(expanded));
      localStorage.setItem(key + "-favorites", JSON.stringify(favorites));
    } catch {
      /* Navigation also works without local storage. */
    }
  }, [key, expanded, favorites]);
  useEffect(() => {
    if (activeGroup)
      setExpanded((previous) =>
        previous.includes(activeGroup) ? previous : [...previous, activeGroup],
      );
  }, [page, activeGroup]);
  const link = (id: string) => {
    const item = links.find((option) => option.id === id);
    if (!item) return null;
    return (
      <button
        key={id}
        type="button"
        className={"nav-item" + (page === id ? " active" : "")}
        aria-current={page === id ? "page" : undefined}
        onClick={() => onGo(id)}
      >
        <item.icon size={17} />
        <span>{item.label}</span>
      </button>
    );
  };
  const visibleFavorites = favorites.filter((id) =>
    links.some((item) => item.id === id),
  );
  const current = links.find(
    (item) =>
      item.id === page && groups.some((group) => group.pages.includes(page)),
  );
  return (
    <>
      {current && (
        <button
          type="button"
          className="nav-favorite-toggle"
          aria-pressed={favorites.includes(page)}
          onClick={() =>
            setFavorites((old) =>
              old.includes(page)
                ? old.filter((id) => id !== page)
                : [...old, page],
            )
          }
        >
          <Star
            size={14}
            fill={favorites.includes(page) ? "currentColor" : "none"}
          />
          {favorites.includes(page)
            ? en
              ? "Remove from favorites"
              : "取消收藏本页"
            : en
              ? "Favorite this page"
              : "收藏本页"}
        </button>
      )}
      {!!visibleFavorites.length && (
        <div className="nav-favorites">
          <small>{en ? "Favorites" : "常用入口"}</small>
          {visibleFavorites.map((id) => (
            <button
              key={id}
              type="button"
              className="nav-item"
              onClick={() => onGo(id)}
            >
              <Star size={15} />
              {links.find((item) => item.id === id)?.label}
            </button>
          ))}
        </div>
      )}
      {groups.map((group) => {
        if (!group.pages.some((id) => links.some((item) => item.id === id)))
          return null;
        if (group.id === "customers") return link("customers");
        const open = expanded.includes(group.id);
        return (
          <div className="workspace-nav-group" key={group.id}>
            <button
              type="button"
              aria-expanded={open}
              aria-controls={"nav-" + group.id}
              className="nav-item group-toggle"
              onClick={() =>
                setExpanded((previous) =>
                  open
                    ? previous.filter((id) => id !== group.id)
                    : [...previous, group.id],
                )
              }
            >
              <group.icon size={17} />
              <span>{en ? group.en : group.zh}</span>
              <ChevronDown size={14} />
            </button>
            <div
              id={"nav-" + group.id}
              className="workspace-subnav"
              hidden={!open}
            >
              {group.pages.map(link)}
            </div>
          </div>
        );
      })}
    </>
  );
}
