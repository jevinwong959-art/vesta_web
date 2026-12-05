import React, { useEffect, useRef, useState } from "react";
import { TradeForm, type Field, type Entry, type Execute } from "./trade-forms";
import { Attachment, options, currencies } from "./trade-finance";
import { businessDay as today } from "./clock";
type Props = { user: Entry; data: Record<string, Entry[]>; run: Execute };
const statuses: [string, string][] = [
  ["open", "待办"],
  ["in_progress", "进行中"],
  ["waiting", "等待"],
  ["completed", "完成"],
];
function taskFields(data: Props["data"], user: Entry, t: Entry): Field[] {
  return [
    { key: "title", label: "任务标题", value: t.title },
    {
      key: "assignee",
      label: "负责人",
      choices: options(data.tradeStaff || []),
      value: t.assignee || user.id,
    },
    { key: "due", label: "截止日期", type: "date", value: t.due || today() },
    {
      key: "customer",
      label: "关联客户",
      choices: options(data.customers || []),
      optional: true,
      value: t.customer,
    },
    {
      key: "visibility",
      label: "可见范围",
      value: t.visibility || "private",
      choices: [
        ["private", "创建人与负责人"],
        ["team", "团队"],
      ],
    },
    { key: "notes", label: "备注", value: t.notes, optional: true },
  ];
}
export function TaskPanel({ data, user, run }: Props) {
  const [filter, setFilter] = useState("all");
  const rows = (data.tasks || []).filter(
    (t) =>
      filter === "all" ||
      (filter === "mine"
        ? t.assignee === user.id
        : filter === "overdue"
          ? t.overdue
          : t.status === filter),
  );
  return (
    <section className="card trade-panel">
      <details>
        <summary>跟进任务 · {(data.tasks || []).length}</summary>
        <details>
          <summary>新建任务</summary>
          <TradeForm
            title="任务内容"
            fields={taskFields(data, user, {})}
            save={(v) => run("task-save", v)}
          />
        </details>
        <label>
          任务筛选{" "}
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            {[
              ["all", "全部"],
              ["mine", "分派给我"],
              ["overdue", "逾期"],
              ...statuses,
            ].map(([v, l]) => (
              <option value={v} key={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        {rows.map((t) => (
          <details key={t.id}>
            <summary>
              {t.title} ·{" "}
              {data.tradeStaff?.find((s) => s.id === t.assignee)?.name ||
                t.assignee}{" "}
              · {t.due} · {statuses.find(([s]) => s === t.status)?.[1]}{" "}
              {t.overdue && "逾期"}
            </summary>
            <p>{t.notes}</p>
            {[t.creator, t.assignee].includes(user.id) ||
            user.role !== "sales" ? (
              <>
                <TradeForm
                  title="任务状态"
                  fields={[
                    {
                      key: "status",
                      label: "状态",
                      choices: statuses,
                      value: t.status,
                    },
                  ]}
                  save={(v) => run("task-status", { ...v, id: t.id })}
                />
                <details>
                  <summary>编辑与改派</summary>
                  <TradeForm
                    title="编辑任务"
                    fields={taskFields(data, user, t)}
                    save={(v) => run("task-save", { ...v, id: t.id })}
                  />
                </details>
                <Attachment kind="tasks" row={t} run={run} />
              </>
            ) : (
              t.attachment && (
                <a href={"/api/v1/trade/tasks/" + t.id + "/file"}>
                  {t.attachment.name}
                </a>
              )
            )}
          </details>
        ))}
      </details>
      <QuickEntry user={user} data={data} run={run} />
    </section>
  );
}
function QuickEntry({ data, user, run }: Props) {
  const [raw, setRaw] = useState(""),
    [kind, setKind] = useState("task"),
    [draft, setDraft] = useState<Entry | null>(null),
    [message, setMessage] = useState(""),
    [listening, setListening] = useState(false);
  const recognizer = useRef<any>(null);
  useEffect(
    () => () => {
      if (recognizer.current) {
        recognizer.current.onresult = null;
        recognizer.current.onend = null;
        recognizer.current.onerror = null;
        recognizer.current.abort();
      }
    },
    [],
  );
  const stop = () => recognizer.current?.stop();
  const dictate = () => {
    const Speech =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition;
    if (!Speech) {
      setMessage("浏览器未提供语音识别，可继续输入文字。");
      return;
    }
    try {
      const mic = new Speech();
      recognizer.current = mic;
      mic.lang = document.documentElement.lang || "zh-CN";
      mic.onresult = (e: any) =>
        setRaw((old) => (old + " " + e.results[0][0].transcript).trim());
      mic.onend = () => setListening(false);
      mic.onerror = () => {
        setListening(false);
        setMessage("未取得语音，可继续输入文字。");
      };
      setMessage("");
      setListening(true);
      mic.start();
    } catch {
      setListening(false);
      setMessage("无法启动麦克风，可继续输入文字。");
    }
  };
  const prepare = () => {
    stop();
    const date = raw.match(/\d{4}-\d{2}-\d{2}/)?.[0] || today();
    const o = data.orders?.find((o) =>
      [o.id, o.piNumber, o.poNumber, o.invoiceNumber].some(
        (k) => k && raw.includes(k),
      ),
    );
    const customer = data.customers?.find((c) =>
      [c.id, c.name, c.en].some((k) => k && raw.includes(k)),
    );
    const company =
      raw
        .match(/(?:客户|公司|customer|company)[：:\s]+([^，,。;\n]+)/i)?.[1]
        ?.trim() || "";
    setDraft({
      title: raw.slice(0, 200),
      notes: raw,
      due: date,
      customer: customer?.id || "",
      name: company,
      en: company,
      email: raw.match(/[\w.+-]+@[\w.-]+\.[a-z]+/i)?.[0],
      amount: raw.match(
        /(?:USD|CNY|金额|收款|定金|尾款|[$¥￥])\s*[:：]?\s*(\d+(?:\.\d{1,2})?)/i,
      )?.[1],
      order: o?.id,
      transaction: raw.match(
        /(?:流水号|交易号|reference)[:：\s]+([\w-]+)/i,
      )?.[1],
      key: crypto.randomUUID(),
    });
    setMessage("");
  };
  const openOrders = (data.orders || []).filter(
    (o) => o.status === "confirmed",
  );
  const releasable = openOrders.filter(
    (o) => !o.released && o.paid >= Math.round(o.total * o.depositPct) / 100,
  );
  const lineOptions = (action: string): [string, string][] =>
    openOrders
      .filter((o) => o.released)
      .flatMap((o) =>
        o.items
          .filter((i: Entry) =>
            action === "produce"
              ? i.qty > (i.produced || 0) + (i.reservedStock || 0)
              : (i.produced || 0) + (i.reservedStock || 0) > (i.shipped || 0),
          )
          .map((i: Entry) => [o.id + "/" + i.product, o.id + " · " + i.name]),
      );
  const fields = (): Field[] => {
    if (!draft) return [];
    if (kind === "task") return taskFields(data, user, draft);
    if (kind === "customer")
      return [
        { key: "name", label: "公司名称", value: draft.name },
        { key: "en", label: "英文名称", value: draft.en },
        { key: "country", label: "国家／地区" },
        { key: "contact", label: "联系人" },
        { key: "email", label: "邮箱", type: "email", value: draft.email },
        { key: "address", label: "地址" },
        { key: "currency", label: "币种", choices: currencies },
      ];
    if (kind === "receipt")
      return [
        {
          key: "order",
          label: "订单",
          choices: options(
            openOrders.filter((o) => o.paid < o.total),
            "piNumber",
          ),
          value: draft.order,
        },
        {
          key: "amount",
          label: "收款金额",
          value: draft.amount,
          type: "number",
        },
        {
          key: "collectionKind",
          label: "款项性质",
          choices: [
            ["deposit", "定金"],
            ["balance", "尾款"],
          ],
          value: /尾款|balance/i.test(raw) ? "balance" : "deposit",
        },
        { key: "transaction", label: "银行交易号", value: draft.transaction },
        {
          key: "receivedAt",
          label: "收款日期",
          type: "date",
          value: draft.due,
        },
        { key: "note", label: "说明", value: draft.notes },
      ];
    if (kind === "produce" || kind === "ship")
      return [
        { key: "line", label: "订单／商品", choices: lineOptions(kind) },
        { key: "qty", label: "本批数量", type: "number" },
        ...(kind === "ship"
          ? [
              {
                key: "mode",
                label: "运输方式",
                choices: [
                  ["express", "快递"],
                  ["sea", "海运"],
                  ["pickup", "自提"],
                ] as [string, string][],
              },
              { key: "carrier", label: "承运商" },
              { key: "tracking", label: "运单号" },
              { key: "container", label: "海运柜号", optional: true },
            ]
          : []),
      ];
    if (kind === "deliver")
      return [
        {
          key: "id",
          label: "待签收批次",
          choices: options(
            (data.shipments || []).filter((s) => !s.delivered),
            "tracking",
          ),
        },
        {
          key: "deliveredAt",
          label: "签收日期",
          type: "date",
          value: draft.due,
        },
        { key: "note", label: "签收说明", value: draft.notes },
      ];
    return [
      {
        key: "id",
        label: "可释放生产的订单",
        choices: options(releasable, "piNumber"),
        value: draft.order,
      },
    ];
  };
  async function confirm(v: Entry) {
    if (!draft) return;
    if (kind === "receipt") {
      const o = openOrders.find((r) => r.id === v.order);
      if (!o) throw Error("请选择订单");
      await run("receipt-create", {
        ...v,
        key: draft.key,
        currency: o.currency,
        customer: o.customer,
        allocations: [{ order: o.id, amount: v.amount }],
      });
    } else if (kind === "produce" || kind === "ship") {
      const [id, product] = v.line.split("/");
      await run(kind === "ship" ? "order-ship" : "order-produce", {
        ...v,
        id,
        product,
        key: draft.key,
      });
    } else
      await run(
        (
          {
            deliver: "shipment-deliver",
            task: "task-save",
            customer: "customer-save",
            release: "order-release",
          } as Record<string, string>
        )[kind],
        v,
      );
    setDraft(null);
    setRaw("");
    setMessage("已保存");
  }
  return (
    <details>
      <summary>文字／语音快速录入</summary>
      <label>
        记录类型{" "}
        <select
          disabled={!!draft}
          value={kind}
          onChange={(e) => setKind(e.target.value)}
        >
          {[
            ["task", "跟进任务"],
            ["customer", "新客户"],
            ["receipt", "回款线索"],
            ...(user.role === "manager"
              ? [
                  ["release", "订单释放生产"],
                  ["produce", "订单生产入库"],
                  ["ship", "订单发运"],
                  ["deliver", "批次签收"],
                ]
              : []),
          ].map(([k, v]) => (
            <option value={k} key={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      {!draft ? (
        <div>
          <label>
            录入内容{" "}
            <textarea value={raw} onChange={(e) => setRaw(e.target.value)} />
          </label>
          <button className="btn" onClick={listening ? stop : dictate}>
            {listening ? "结束录音" : "语音输入"}
          </button>
          <button
            className="btn"
            disabled={!raw.trim() || listening}
            onClick={prepare}
          >
            生成草稿
          </button>
        </div>
      ) : (
        <>
          <TradeForm
            title="核对草稿"
            fields={fields()}
            save={confirm}
            submit="确认提交"
          />
          <button className="btn" onClick={() => setDraft(null)}>
            取消草稿
          </button>
        </>
      )}
      <span role="status">{message}</span>
    </details>
  );
}
