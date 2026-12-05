import React, { useState } from "react";
import { ChangePasswordDialog } from "./change-password";
import { TradeForm, type Entry, type Execute } from "./trade-forms";
import { useTradeLanguage } from "./trade-language";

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
  const members = (data.users || []).filter((member) => {
    const grant = grants.get(member.id);
    const finance = member.role === "owner" || !!grant?.finance;
    const match =
      !scopeFilter ||
      (member.active &&
        (scopeFilter === "finance" ? finance : !finance && !!grant?.freight));
    return (
      match &&
      [member.name, member.username, member.team].some((value) =>
        String(value || "")
          .toLocaleLowerCase()
          .includes(needle),
      )
    );
  });
  return (
    <section className="card member-access">
      <h2>{T("成员与业务权限", "Members and permissions")}</h2>
      <div className="commission-tools">
        <label>
          {T("查找成员", "Find member")}
          <input
            type="search"
            value={query}
            placeholder={T("姓名、登录账号或团队", "Name, username or team")}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <label>
          {T("筛选有效权限", "Filter effective access")}
          <select
            value={scopeFilter}
            onChange={(e) => setScopeFilter(e.target.value)}
          >
            <option value="">{T("全部成员", "All members")}</option>
            <option value="finance">
              {T("可以登记付款", "Can record payments")}
            </option>
            <option value="freight">
              {T("仅本人海运", "Own freight only")}
            </option>
          </select>
        </label>
        <span role="status">
          {members.length} {T("人", "members")}
        </span>
      </div>
      {members.length === 0 && (
        <p>{T("没有符合条件的成员。", "No matching members.")}</p>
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
            <div className="member-line">
              <div>
                <strong>{member.name}</strong>
                <small>
                  {member.username} · {roleNames[member.role]}
                </small>
              </div>
              <div>
                <small>{T("团队", "Team")}</small>
                {staff ? (
                  <button
                    className="ledger-link"
                    onClick={() => editTeam(member)}
                  >
                    {member.team}
                  </button>
                ) : (
                  "—"
                )}
              </div>
              <div className="member-scope">
                <small>{T("有效权限", "Effective access")}</small>
                {scope}
              </div>
              <div className="ledger-actions">
                {staff && member.active && (
                  <button
                    className="btn"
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
                  <>
                    <button
                      type="button"
                      className="btn"
                      aria-haspopup="dialog"
                      onClick={() => setResetTarget(member)}
                    >
                      {T("重置密码", "Reset password")}
                    </button>
                    <button
                      className="btn"
                      onClick={() => toggleActive(member)}
                    >
                      {member.active
                        ? T("停用并撤销登录", "Disable and revoke sessions")
                        : T("启用", "Enable")}
                    </button>
                  </>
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
    </section>
  );
}
