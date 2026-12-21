import { Button, Empty, Input, Select, Tag } from "antd";
import { useState } from "react";
import "./audit.less";
import { Difference } from "./Difference";
import { money } from "./shared";

export type Task = {
  title: string;
  priority: number;
  difference: number;
  reason: string[];
  next: string;
  cardId?: string;
  orders: {
    id?: number;
    serial: string;
    project?: string;
    staff: string;
    time: string;
    channel: string;
    cents: number;
    role: string;
  }[];
  flows: { time: string; ref: string; cents: number; role: string }[];
  events: { time: string; label: string }[];
  cases: {
    key: string;
    label: string;
    caseId: string;
    latest?: { action: string; operatorId: number; note: string };
  }[];
};
export function OrderLink({
  id,
  serial,
  canOpen,
}: {
  id?: number;
  serial: string;
  canOpen: boolean;
}) {
  return canOpen && id ? (
    <a href={"/orders/" + id} target="_blank" rel="noopener noreferrer">
      {serial} ↗
    </a>
  ) : (
    <span>{serial}</span>
  );
}
export default function Checklist({
  tasks,
  canOpen,
  manage,
  follow,
  inspect,
  show,
}: {
  tasks: Task[];
  canOpen: boolean;
  manage: boolean;
  follow: (key: string) => void;
  inspect: (day: string, query: string) => void;
  show: (id: string) => void;
}) {
  const [q, search] = useState(""),
    [filter, choose] = useState("全部");
  const visible = tasks.filter(
    (t) =>
      (filter === "全部" ||
        (filter === "优先核查" && t.priority === 0) ||
        (filter === "收款待认领" && t.title === filter) ||
        (filter === "跟进中" && t.cases.some((c) => c.latest)) ||
        (filter === "金额吻合" && !t.difference)) &&
      [
        t.title,
        ...t.orders.flatMap((o) => [
          o.staff,
          o.serial,
          o.project,
          money(o.cents),
        ]),
        ...t.flows.flatMap((f) => [f.ref, money(f.cents)]),
        ...t.cases.map((c) => c.latest?.note),
      ]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase())
  );
  const gaps = tasks.filter((t) => t.difference !== 0);
  return (
    <div className="audit-sheet">
      <header>
        <h3>客服核查清单 · {tasks.length} 组</h3>
        <Select
          aria-label="核查清单筛选"
          value={filter}
          onChange={choose}
          options={["全部", "优先核查", "收款待认领", "跟进中", "金额吻合"].map(
            (value) => ({ value, label: value })
          )}
        />
        <Input.Search
          aria-label="搜索核查清单"
          placeholder="客服、订单号或流水号"
          allowClear
          value={q}
          onChange={(e) => search(e.target.value)}
        />
      </header>
      {gaps.length > 0 && (
        <div className="audit-math">
          <b>差额试算</b>
          {gaps.map((t) => (
            <Difference key={t.cases[0].caseId} value={t.difference} />
          ))}
          <b>
            合计{" "}
            <Difference value={gaps.reduce((n, t) => n + t.difference, 0)} />
          </b>
        </div>
      )}
      <small>
        每笔差额只计一次。展开查看匹配依据，关联记录不计入本组。待核实的推断不会自动抵消。
      </small>
      {!visible.length && (
        <Empty
          description="没有符合筛选条件的核查项"
          image={Empty.PRESENTED_IMAGE_SIMPLE}
        />
      )}
      {visible.map((t) => (
        <details key={t.cases[0].caseId} className="audit-item">
          <summary>
            <div>
              <Tag color={t.priority === 0 ? "volcano" : "default"}>
                {t.priority === 0 ? "优先" : "核实"}
              </Tag>
              <b>{t.title}</b>{" "}
              {t.cases.some((c) => c.latest) && <Tag color="blue">已跟进</Tag>}
              <small>
                {t.orders
                  .filter((o) => o.role === "本组")
                  .map((o) => o.staff + " · " + o.serial)
                  .join("　") ||
                  t.flows[0]?.time + " · 尾号 " + t.flows[0]?.ref?.slice(-6)}
              </small>
            </div>
            <b>
              {t.difference ? <Difference value={t.difference} /> : "金额吻合"}
            </b>
          </summary>
          <div className="audit-content">
            <div className="audit-next">
              <b>下一步</b>　{t.next}
            </div>
            <h3>匹配依据</h3>
            <ul>
              {t.reason.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
            {!!t.orders.length && <h3>订单与收款记录</h3>}
            {t.orders.map((o, i) => (
              <div className="audit-row" key={i}>
                <div>
                  <OrderLink {...o} canOpen={canOpen} />　{o.project}
                  <small>
                    {o.role} · {o.channel} · {o.staff} · {o.time.slice(5)}
                  </small>
                </div>
                <b>¥{money(o.cents)}</b>
              </div>
            ))}
            {t.flows.map((f, i) => (
              <div className="audit-row" key={i}>
                <div>
                  <button
                    className="audit-link"
                    onClick={() => inspect(f.time.slice(0, 10), f.ref)}
                  >
                    {f.ref} ↗
                  </button>
                  <small>
                    收钱吧 · {f.role} · {f.time.slice(5)}
                  </small>
                </div>
                <b>¥{money(f.cents)}</b>
              </div>
            ))}
            <h3>资金与派单时间线</h3>
            {t.events.map((e, i) => (
              <div key={i} className="audit-event">
                <time>{e.time.slice(5)}</time>
                <span>{e.label}</span>
              </div>
            ))}
            <div className="audit-tools">
              {t.cardId && (
                <Button onClick={() => show(t.cardId!)}>查看匹配方案</Button>
              )}
              {t.cases.map((c) => (
                <div key={c.key}>
                  {c.latest && (
                    <small>
                      #{c.latest.operatorId} · {c.latest.note}
                    </small>
                  )}
                  <Button onClick={() => follow(c.key)}>
                    {manage ? "跟进" : "查看跟进"} · {c.label}
                  </Button>
                </div>
              ))}
            </div>
          </div>
        </details>
      ))}
    </div>
  );
}
