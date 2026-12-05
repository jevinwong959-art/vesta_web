import React, { useEffect, useId, useRef, useState } from "react";
import { ChangePasswordDialog } from "./change-password";
import { TradeForm, type Entry, type Execute } from "./trade-forms";
import { useTradeLanguage } from "./trade-language";

import {
  Ban,
  ChevronDown,
  Ellipsis,
  KeyRound,
  Pencil,
  Search,
  SlidersHorizontal,
  UserCheck,
  UsersRound,
} from "lucide-react";
import { Dialog } from "./parity";
import "./member-access.css";

function MemberActions({
  active,
  onReset,
  onToggle,
}: {
  active: boolean;
  onReset: () => void;
  onToggle: () => void;
}) {
  const T = useTradeLanguage();
  const id = useId();
  const group = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [above, setAbove] = useState(false);
  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (!group.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [open]);
  function choose(action: () => void) {
    trigger.current?.focus();
    setOpen(false);
    action();
  }
  return (
    <div
      className="directory-disclosure"
      ref={group}
      onKeyDown={(event) => {
        if (open && event.key === "Escape") {
          event.stopPropagation();
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <button
        type="button"
        ref={trigger}
        className="directory-more"
        aria-label={T("更多操作", "More actions")}
        title={T("更多操作", "More actions")}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={(event) => {
          setAbove(
            window.innerHeight -
              event.currentTarget.getBoundingClientRect().bottom <
              128,
          );
          setOpen(!open);
        }}
      >
        <Ellipsis size={18} aria-hidden="true" />
      </button>
      {open && (
        <div id={id} className={"directory-menu" + (above ? " opens-up" : "")}>
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => choose(onReset)}
          >
            <KeyRound size={15} aria-hidden="true" />
            {T("重置密码", "Reset password")}
          </button>
          <button
            type="button"
            className={active ? "is-destructive" : ""}
            aria-haspopup={active ? "dialog" : undefined}
            onClick={() => choose(onToggle)}
          >
            {active ? (
              <Ban size={15} aria-hidden="true" />
            ) : (
              <UserCheck size={15} aria-hidden="true" />
            )}
            {active
              ? T("停用并撤销登录", "Disable and revoke sessions")
              : T("启用", "Enable")}
          </button>
        </div>
      )}
    </div>
  );
}

function initials(name: string) {
  const words = name.trim().split(/\s+/);
  return (
    words.length > 1
      ? words[0][0] + words[words.length - 1][0]
      : Array.from(words[0])[0] || ""
  ).toLocaleUpperCase();
}

export function Grants({
  data,
  run,
  currentUser,
  en,
  editTeam,
  toggleActive,
  resetPassword,
}: {
  data: Record<string, Entry[]>;
  run: Execute;
  currentUser: string;
  en: boolean;
  editTeam: (member: Entry) => void;
  toggleActive: (member: Entry) => void;
  resetPassword: (
    member: Entry,
    values: { newPassword: string; confirmPassword: string },
  ) => Promise<void>;
}) {
  const T = useTradeLanguage();
  const [editing, setEditing] = useState("");
  const [resetTarget, setResetTarget] = useState<Entry | null>(null);
  const [disableTarget, setDisableTarget] = useState<Entry | null>(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [scopeFilter, setScopeFilter] = useState("");
  const [query, setQuery] = useState("");
  const grants = new Map((data.tradeGrants || []).map((g) => [g.id, g]));
  const roleNames: Record<string, string> = {
    owner: T("管理", "Owner"),
    manager: T("经理", "Manager"),
    sales: T("销售", "Sales"),
    customer: T("客户", "Customer"),
  };
  const needle = query.trim().toLocaleLowerCase();
  const all = data.users || [];
  const enabled = all.filter((member) => member.active).length;
  const statuses = [
    { key: "all", label: T("全部", "All"), count: all.length },
    { key: "active", label: T("已启用", "Active"), count: enabled },
    {
      key: "inactive",
      label: T("已停用", "Disabled"),
      count: all.length - enabled,
    },
  ];
  const members = all.filter((member) => {
    const grant = grants.get(member.id);
    const finance = member.role === "owner" || !!grant?.finance;
    const match =
      !scopeFilter ||
      (member.active &&
        (scopeFilter === "finance" ? finance : !finance && !!grant?.freight));
    return (
      match &&
      (statusFilter === "all" ||
        (statusFilter === "active") === !!member.active) &&
      [member.name, member.username, member.team].some((value) =>
        String(value || "")
          .toLocaleLowerCase()
          .includes(needle),
      )
    );
  });
  return (
    <>
      <section
        className="member-access directory"
        aria-label={T("成员目录", "Member directory")}
      >
        <header className="directory-head">
          <h2>{T("成员目录", "Member directory")}</h2>
          <div
            className="directory-status-filters"
            role="group"
            aria-label={T("账号状态", "Account status")}
          >
            {statuses.map(({ key, label, count }) => (
              <button
                type="button"
                key={key}
                aria-pressed={statusFilter === key}
                onClick={() => setStatusFilter(key)}
              >
                {label} <span>{count}</span>
              </button>
            ))}
          </div>
        </header>
        <div className="directory-tools">
          <label className="directory-search">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              value={query}
              aria-label={T("查找成员", "Find member")}
              placeholder={T(
                "搜索姓名、登录账号或团队",
                "Search name, username or team",
              )}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <label className="directory-scope-filter">
            <SlidersHorizontal size={15} aria-hidden="true" />
            <select
              aria-label={T("筛选有效权限", "Filter effective access")}
              value={scopeFilter}
              onChange={(event) => setScopeFilter(event.target.value)}
            >
              <option value="">{T("全部业务权限", "All permissions")}</option>
              <option value="finance">
                {T("可以登记付款", "Can record payments")}
              </option>
              <option value="freight">
                {T("仅本人海运", "Own freight only")}
              </option>
            </select>
            <ChevronDown size={13} aria-hidden="true" />
          </label>
          <span className="directory-result" role="status">
            {T(
              "共 " + members.length + " 名成员",
              members.length + (members.length === 1 ? " member" : " members"),
            )}
          </span>
        </div>
        <div className="directory-columns directory-grid" aria-hidden="true">
          <span>{T("成员 / 登录账号", "Member / username")}</span>
          <span>{T("角色 / 团队", "Role / team")}</span>
          <span>{T("有效权限", "Effective access")}</span>
          <span>{T("账号状态", "Status")}</span>
          <span>{T("操作", "Actions")}</span>
        </div>
        {members.length === 0 && (
          <div className="directory-empty">
            <UsersRound size={25} aria-hidden="true" />
            <strong>
              {all.length
                ? T("没有符合条件的成员。", "No matching members.")
                : T("暂无成员", "No members yet")}
            </strong>
            {!!all.length && (
              <button
                type="button"
                className="directory-link"
                onClick={() => {
                  setQuery("");
                  setStatusFilter("all");
                  setScopeFilter("");
                }}
              >
                {T("清除筛选", "Clear filters")}
              </button>
            )}
          </div>
        )}
        {members.map((member) => {
          const grant = grants.get(member.id);
          const staff = ["manager", "sales"].includes(member.role);
          const finance = member.role === "owner" || !!grant?.finance;
          const freight = !!grant?.freight;
          const scope = !member.active
            ? T("停用，无访问权限", "Disabled, no access")
            : finance
              ? T(
                  "供应商应付、全部海运及付款",
                  "Supplier payables, all freight and payments",
                )
              : freight
                ? T("仅本人经手的海运费", "Own freight records only")
                : T("无财务或货代授权", "No finance or freight access");
          return (
            <article className="access-member" key={member.id}>
              <div className="directory-grid directory-row">
                <div className="directory-identity">
                  <span
                    className={"directory-avatar avatar-" + member.role}
                    aria-hidden="true"
                  >
                    {initials(member.name || member.username)}
                  </span>
                  <div className="directory-names">
                    <strong>{member.name}</strong>
                    <span>
                      {member.username}
                      {member.id === currentUser && (
                        <small>{T("本人", "You")}</small>
                      )}
                    </span>
                  </div>
                </div>
                <div className="directory-role">
                  <span>{roleNames[member.role] || member.role}</span>
                  {staff && (
                    <button
                      type="button"
                      className="directory-link directory-team"
                      onClick={() => editTeam(member)}
                      title={T("调整员工团队", "Change staff team")}
                    >
                      {member.team || T("设置团队", "Set team")}{" "}
                      <Pencil size={11} aria-hidden="true" />
                    </button>
                  )}
                </div>
                <div className="directory-access">
                  <span className="directory-mobile-label">
                    {T("有效权限", "Effective access")}
                  </span>
                  <span>{scope}</span>
                </div>
                <div className="directory-state">
                  <span className={member.active ? "is-active" : ""}>
                    {member.active
                      ? T("已启用", "Active")
                      : T("已停用", "Disabled")}
                  </span>
                </div>
                <div className="directory-actions">
                  {staff && member.active && (
                    <button
                      type="button"
                      className="directory-link directory-edit"
                      aria-expanded={editing === member.id}
                      onClick={() =>
                        setEditing(editing === member.id ? "" : member.id)
                      }
                    >
                      {editing === member.id
                        ? T("收起", "Close")
                        : T("编辑授权", "Edit permissions")}
                    </button>
                  )}
                  {member.id !== currentUser && (
                    <MemberActions
                      active={member.active}
                      onReset={() => setResetTarget(member)}
                      onToggle={() => {
                        if (member.active) setDisableTarget(member);
                        else toggleActive(member);
                      }}
                    />
                  )}
                </div>
              </div>
              {staff && member.active && editing === member.id && (
                <TradeForm
                  key={member.id}
                  title={
                    T("业务授权", "Business permissions") +
                    " · " +
                    member.name +
                    " (" +
                    member.username +
                    ")"
                  }
                  fields={[
                    {
                      key: "finance",
                      label: T(
                        "财务 · 供应商应付、全部海运及付款",
                        "Finance · supplier payables, all freight and payments",
                      ),
                      value: grant?.finance ? "yes" : "no",
                      choices: [
                        ["yes", T("允许", "Allow")],
                        ["no", T("关闭", "Off")],
                      ],
                    },
                    {
                      key: "freight",
                      label: T(
                        "货代 · 本人经手海运，不含付款",
                        "Forwarder · own freight, no payments",
                      ),
                      value: grant?.freight ? "yes" : "no",
                      choices: [
                        ["yes", T("允许", "Allow")],
                        ["no", T("关闭", "Off")],
                      ],
                    },
                  ]}
                  save={async (values) => {
                    await run("trade-grant", {
                      id: member.id,
                      finance: values.finance === "yes",
                      freight: values.freight === "yes",
                    });
                    setEditing("");
                  }}
                />
              )}
            </article>
          );
        })}
      </section>
      {disableTarget && (
        <Dialog
          title={T("停用账号", "Disable account")}
          wide={false}
          onClose={() => setDisableTarget(null)}
          footer={
            <button
              type="button"
              className="btn directory-confirm"
              onClick={() => {
                toggleActive(disableTarget);
                setDisableTarget(null);
              }}
            >
              {T("确认停用", "Disable account")}
            </button>
          }
        >
          <p className="directory-confirm-copy">
            {T("停用 ", "Disable ")}
            <strong>
              {disableTarget.name} ({disableTarget.username})
            </strong>
            {T(
              " 后，该成员将立即退出所有设备，重新启用后才能登录。",
              "? This member will be signed out on all devices until the account is enabled again.",
            )}
          </p>
        </Dialog>
      )}
      {resetTarget && (
        <ChangePasswordDialog
          mode="admin"
          username={resetTarget.username}
          en={en}
          change={({ newPassword, confirmPassword }) =>
            resetPassword(resetTarget, { newPassword, confirmPassword })
          }
          onClose={() => setResetTarget(null)}
          onSuccess={() => setResetTarget(null)}
        />
      )}
    </>
  );
}
