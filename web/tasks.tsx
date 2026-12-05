import { useTradeLanguage, type Translate } from "./trade-language";
import React, { useEffect, useRef, useState } from "react";
import { TradeForm, type Field, type Entry, type Execute } from "./trade-forms";
import { Attachment, options, currencies } from "./trade-finance";
import { businessDay as today } from "./clock";
type Props = { user: Entry; data: Record<string, Entry[]>; run: Execute };
const taskStatuses = (T: Translate): [string, string][] => [
  ["open", T("待办", "Open")],
  ["in_progress", T("进行中", "In progress")],
  ["waiting", T("等待", "Waiting")],
  ["completed", T("完成", "Completed")],
];
function taskFields(
  data: Props["data"],
  user: Entry,
  t: Entry,
  T: Translate,
): Field[] {
  return [
    { key: "title", label: T("任务标题", "Task title"), value: t.title },
    {
      key: "assignee",
      label: T("负责人", "Assignee"),
      choices: options(data.tradeStaff || []),
      value: t.assignee || user.id,
    },
    {
      key: "due",
      label: T("截止日期", "Due date"),
      type: "date",
      value: t.due || today(),
    },
    {
      key: "customer",
      label: T("关联客户", "Related customer"),
      choices: options(data.customers || []),
      optional: true,
      value: t.customer,
    },
    {
      key: "visibility",
      label: T("可见范围", "Visibility"),
      value: t.visibility || "private",
      choices: [
        ["private", T("创建人与负责人", "Creator and assignee")],
        ["team", T("团队", "Team")],
      ],
    },
    { key: "notes", label: T("备注", "Notes"), value: t.notes, optional: true },
  ];
}
export function TaskPanel({ data, user, run }: Props) {
  const T = useTradeLanguage();
  const statuses = taskStatuses(T);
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
        <summary>
          {T("跟进任务 · ", "Follow-up tasks · ")}
          {(data.tasks || []).length}
        </summary>
        <details>
          <summary>{T("新建任务", "New task")}</summary>
          <TradeForm
            title={T("任务内容", "Task details")}
            fields={taskFields(data, user, {}, T)}
            save={(v) => run("task-save", v)}
          />
        </details>
        <label>
          {T("任务筛选", "Filter tasks")}{" "}
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            {[
              ["all", T("全部", "All")],
              ["mine", T("分派给我", "Assigned to me")],
              ["overdue", T("逾期", "Overdue")],
              ...statuses,
            ].map(([v, l]) => (
              <option value={v} key={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        {rows.length === 0 && (
          <p className="trade-empty" role="status">
            {filter === "all"
              ? T("当前可见范围内没有任务。", "There are no tasks in your scope.")
              : T("没有符合筛选条件的任务。", "No tasks match this filter.")}
          </p>
        )}
        {rows.map((t) => (
          <details key={t.id}>
            <summary>
              {t.title} ·{" "}
              {data.tradeStaff?.find((s) => s.id === t.assignee)?.name ||
                t.assignee}{" "}
              · {t.due} · {statuses.find(([s]) => s === t.status)?.[1]}{" "}
              {t.overdue && T("逾期", "Overdue")}
            </summary>
            <p>{t.notes}</p>
            {[t.creator, t.assignee].includes(user.id) ||
            user.role !== "sales" ? (
              <>
                <TradeForm
                  title={T("任务状态", "Task status")}
                  fields={[
                    {
                      key: "status",
                      label: T("状态", "Status"),
                      choices: statuses,
                      value: t.status,
                    },
                  ]}
                  save={(v) => run("task-status", { ...v, id: t.id })}
                />
                <details>
                  <summary>{T("编辑与改派", "Edit or reassign")}</summary>
                  <TradeForm
                    title={T("编辑任务", "Edit task")}
                    fields={taskFields(data, user, t, T)}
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
  const T = useTradeLanguage();
  const [raw, setRaw] = useState(""),
    [kind, setKind] = useState("task"),
    [draft, setDraft] = useState<Entry | null>(null),
    [message, setMessage] = useState<[string, string] | null>(null),
    [listening, setListening] = useState(false);
  const editor = useRef<HTMLTextAreaElement>(null),
    draftRegion = useRef<HTMLDivElement>(null),
    returnFocus = useRef(false);
  React.useLayoutEffect(() => {
    if (draft) {
      returnFocus.current = true;
      draftRegion.current
        ?.querySelector<HTMLInputElement>("input, select")
        ?.focus();
    } else if (returnFocus.current) {
      editor.current?.focus();
      returnFocus.current = false;
    }
  }, [draft]);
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
      setMessage([
        "浏览器未提供语音识别，可继续输入文字。",
        "Speech recognition is unavailable. Continue by typing.",
      ]);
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
        setMessage([
          "未取得语音，可继续输入文字。",
          "No speech was captured. Continue by typing.",
        ]);
      };
      setMessage(null);
      setListening(true);
      mic.start();
    } catch {
      setListening(false);
      setMessage([
        "无法启动麦克风，可继续输入文字。",
        "The microphone could not start. Continue by typing.",
      ]);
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
    setMessage(null);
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
    if (kind === "task") return taskFields(data, user, draft, T);
    if (kind === "customer")
      return [
        {
          key: "name",
          label: T("公司名称", "Company name"),
          value: draft.name,
        },
        { key: "en", label: T("英文名称", "English name"), value: draft.en },
        { key: "country", label: T("国家／地区", "Country / region") },
        { key: "contact", label: T("联系人", "Contact") },
        {
          key: "email",
          label: T("邮箱", "Email"),
          type: "email",
          value: draft.email,
        },
        { key: "address", label: T("地址", "Address") },
        { key: "currency", label: T("币种", "Currency"), choices: currencies },
      ];
    if (kind === "receipt")
      return [
        {
          key: "order",
          label: T("订单", "Order"),
          choices: options(
            openOrders.filter((o) => o.paid < o.total),
            "piNumber",
          ),
          value: draft.order,
        },
        {
          key: "amount",
          label: T("收款金额", "Amount received"),
          value: draft.amount,
          type: "number",
        },
        {
          key: "collectionKind",
          label: T("款项性质", "Payment type"),
          choices: [
            ["deposit", T("定金", "Deposit")],
            ["balance", T("尾款", "Balance")],
          ],
          value: /尾款|balance/i.test(raw) ? "balance" : "deposit",
        },
        {
          key: "transaction",
          label: T("银行交易号", "Bank transaction reference"),
          value: draft.transaction,
        },
        {
          key: "receivedAt",
          label: T("收款日期", "Date received"),
          type: "date",
          value: draft.due,
        },
        { key: "note", label: T("说明", "Note"), value: draft.notes },
      ];
    if (kind === "produce" || kind === "ship")
      return [
        {
          key: "line",
          label: T("订单／商品", "Order / product"),
          choices: lineOptions(kind),
        },
        { key: "qty", label: T("本批数量", "Batch quantity"), type: "number" },
        ...(kind === "ship"
          ? [
              {
                key: "mode",
                label: T("运输方式", "Shipping mode"),
                choices: [
                  ["express", T("快递", "Express")],
                  ["sea", T("海运", "Sea")],
                  ["pickup", T("自提", "Pickup")],
                ] as [string, string][],
              },
              { key: "carrier", label: T("承运商", "Carrier") },
              { key: "tracking", label: T("运单号", "Tracking number") },
              {
                key: "container",
                label: T("海运柜号", "Container number"),
                optional: true,
              },
            ]
          : []),
      ];
    if (kind === "deliver")
      return [
        {
          key: "id",
          label: T("待签收批次", "Shipment awaiting delivery"),
          choices: options(
            (data.shipments || []).filter((s) => !s.delivered),
            "tracking",
          ),
        },
        {
          key: "deliveredAt",
          label: T("签收日期", "Delivery date"),
          type: "date",
          value: draft.due,
        },
        {
          key: "note",
          label: T("签收说明", "Delivery note"),
          value: draft.notes,
        },
      ];
    return [
      {
        key: "id",
        label: T("可释放生产的订单", "Order eligible for production"),
        choices: options(releasable, "piNumber"),
        value: draft.order,
      },
    ];
  };
  async function confirm(v: Entry) {
    if (!draft) return;
    if (kind === "receipt") {
      const o = openOrders.find((r) => r.id === v.order);
      if (!o)
        throw Object.assign(Error("请选择订单"), {
          english: "Select an order.",
          field: "order",
        });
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
    setMessage(["已保存", "Saved"]);
  }
  return (
    <details>
      <summary>
        {T("文字／语音快速录入", "Quick entry by text or voice")}
      </summary>
      <label>
        {T("记录类型", "Record type")}{" "}
        <select
          disabled={!!draft}
          value={kind}
          onChange={(e) => setKind(e.target.value)}
        >
          {[
            ["task", T("跟进任务", "Follow-up task")],
            ["customer", T("新客户", "New customer")],
            ["receipt", T("回款线索", "Receipt lead")],
            ...(user.role === "manager"
              ? [
                  [
                    "release",
                    T("订单释放生产", "Release order for production"),
                  ],
                  [
                    "produce",
                    T("订单生产入库", "Receive production into stock"),
                  ],
                  ["ship", T("订单发运", "Dispatch order")],
                  ["deliver", T("批次签收", "Confirm shipment delivery")],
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
            {T("录入内容", "Entry text")}{" "}
            <textarea
              ref={editor}
              value={raw}
              onChange={(e) => setRaw(e.target.value)}
            />
          </label>
          <button className="btn" onClick={listening ? stop : dictate}>
            {listening
              ? T("结束录音", "Stop recording")
              : T("语音输入", "Dictate")}
          </button>
          <button
            className="btn"
            disabled={!raw.trim() || listening}
            onClick={prepare}
          >
            {T("生成草稿 ", "Create draft ")}
          </button>
        </div>
      ) : (
        <div ref={draftRegion}>
          <TradeForm
            title={T("核对草稿", "Review draft")}
            fields={fields()}
            save={confirm}
            submit={T("确认提交", "Confirm and submit")}
          />
          <button className="btn" onClick={() => setDraft(null)}>
            {T("取消草稿 ", "Cancel draft ")}
          </button>
        </div>
      )}
      <span role="status">{message && T(...message)}</span>
    </details>
  );
}
