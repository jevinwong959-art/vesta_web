import { useId, useState, type ReactNode } from "react";
import {
  Activity,
  Archive,
  ClipboardList,
  Database,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { Translate } from "./trade-language";
import { displayTime } from "./clock";
import "./account-settings.css";

const tabs = [
  { id: "members", zh: "成员管理", en: "Members", icon: Users },
  { id: "roles", zh: "角色说明", en: "Roles", icon: ShieldCheck },
  { id: "system", zh: "系统状态", en: "System", icon: Activity },
] as const;

type SettingsRow = {
  id: string;
  at?: string;
  error?: string;
  issues?: { id: string; reason: string }[];
};

function RoleGuide({ t }: { t: Translate }) {
  const roles = [
    [
      t("管理", "Owner"),
      t("所有业务", "All business records"),
      t(
        "查看成本、管理账号与汇率，处理风险审批、核实及冲正回款。",
        "Review costs, manage accounts and rates, approve risks, and verify or reverse receipts.",
      ),
      t("不能审批本人提交的申请。", "Cannot approve a request they submitted."),
    ],
    [
      t("经理", "Manager"),
      t("本团队", "Own team"),
      t(
        "跟进团队客户、审批报价，安排生产、发货与签收。",
        "Manage team accounts, approve quotations, and coordinate production, shipping and delivery.",
      ),
      t(
        "仅限本团队客户及关联业务；无成本查看和回款核实权限。",
        "Access is limited to the team’s customers and related records. Costs and receipt verification are restricted.",
      ),
    ],
    [
      t("销售", "Sales"),
      t("本人客户", "Assigned customers"),
      t(
        "维护客户，跟进询价、报价、订单并登记回款线索。",
        "Manage assigned customers, inquiries, quotations and orders, and record payment leads.",
      ),
      t(
        "无审批、回款核实和库存扣减权限。",
        "Cannot approve requests, verify receipts or deduct stock.",
      ),
    ],
    [
      t("客户", "Customer"),
      t("所属公司", "Own company"),
      t(
        "发起询价、确认报价，查阅本公司的订单和合同。",
        "Submit inquiries, confirm quotations, and view company orders and contracts.",
      ),
      t(
        "仅限所属公司；无内部备注和成本查看权限。",
        "Access is limited to their own company. Internal notes and costs are restricted.",
      ),
    ],
  ];
  return (
    <section className="access-reference">
      <h2>{t("角色与数据范围", "Roles and data access")}</h2>
      <div className="access-role-head" aria-hidden="true">
        <span>{t("角色 / 范围", "Role / scope")}</span>
        <span>{t("主要职责", "Responsibilities")}</span>
        <span>{t("权限边界", "Restrictions")}</span>
      </div>
      {roles.map(([role, scope, duties, limits]) => (
        <article className="access-role-row" key={role}>
          <header>
            <h3>{role}</h3>
            <small>{scope}</small>
          </header>
          <p>
            <b>{t("主要职责", "Responsibilities")}</b>
            {duties}
          </p>
          <p>
            <b>{t("权限边界", "Restrictions")}</b>
            {limits}
          </p>
        </article>
      ))}
    </section>
  );
}

function SystemOverview({
  settings,
  connected,
  en,
  t,
}: {
  settings: SettingsRow[];
  connected: boolean;
  en: boolean;
  t: Translate;
}) {
  const backup = settings.find((row) => row.id === "backup-status");
  const issues =
    settings.find((row) => row.id === "migration-review")?.issues || [];
  return (
    <section className="access-reference access-system">
      <h2>{t("运行与维护", "System health")}</h2>
      <dl>
        <div>
          <dt>
            <Database aria-hidden="true" />
            {t("数据库连接", "Database connection")}
          </dt>
          <dd>
            <span
              className={
                "access-connection " + (connected ? "connected" : "unavailable")
              }
            >
              {connected
                ? t("已连接", "Connected")
                : t("连接失败", "Unavailable")}
            </span>
          </dd>
        </div>
        <div>
          <dt>
            <Archive aria-hidden="true" />
            {t("最近备份", "Latest backup")}
          </dt>
          <dd>
            {backup?.error ||
              (backup?.at ? (
                <time dateTime={backup.at}>{displayTime(backup.at, en)}</time>
              ) : (
                t("尚无备份记录", "No backup recorded")
              ))}
          </dd>
        </div>
        <div>
          <dt>
            <ClipboardList aria-hidden="true" />
            {t("迁移待核对", "Migration review")}
          </dt>
          <dd>
            {issues.length ? (
              <ul>
                {issues.map((issue, index) => (
                  <li key={index}>
                    <strong>{issue.id}</strong> {issue.reason}
                  </li>
                ))}
              </ul>
            ) : (
              t("没有待核对的单据", "No records awaiting review")
            )}
          </dd>
        </div>
      </dl>
    </section>
  );
}

export function AccountSettings({
  owner,
  connected,
  en,
  settings,
  t,
  children,
}: {
  owner: boolean;
  connected: boolean;
  en: boolean;
  settings: SettingsRow[];
  t: Translate;
  children: ReactNode;
}) {
  const [active, setActive] = useState<(typeof tabs)[number]["id"]>("members");
  const id = useId();
  if (!owner) return <RoleGuide t={t} />;
  return (
    <div className="accounts-workspace">
      <div
        className="access-sections"
        role="tablist"
        aria-label={t("账号设置", "Account settings")}
      >
        {tabs.map(({ id: section, zh, en, icon: Icon }, index) => (
          <button
            key={section}
            type="button"
            role="tab"
            id={id + section}
            aria-controls={id + section + "-panel"}
            aria-selected={active === section}
            tabIndex={active === section ? 0 : -1}
            onClick={() => setActive(section)}
            onKeyDown={(event) => {
              const next = {
                ArrowRight: (index + 1) % tabs.length,
                ArrowLeft: (index + tabs.length - 1) % tabs.length,
                Home: 0,
                End: tabs.length - 1,
              }[event.key];
              if (next === undefined) return;
              event.preventDefault();
              document.getElementById(id + tabs[next].id)?.focus();
              setActive(tabs[next].id);
            }}
          >
            <Icon size={16} aria-hidden="true" />
            {t(zh, en)}
          </button>
        ))}
      </div>
      {tabs.map(({ id: section }) => (
        <div
          key={section}
          role="tabpanel"
          tabIndex={0}
          id={id + section + "-panel"}
          aria-labelledby={id + section}
          hidden={active !== section}
        >
          {section === "members" ? (
            children
          ) : section === "roles" ? (
            <RoleGuide t={t} />
          ) : (
            <SystemOverview
              settings={settings}
              connected={connected}
              en={en}
              t={t}
            />
          )}
        </div>
      ))}
    </div>
  );
}
