import { Button, Empty, Input, Select, Tag } from "antd";
import { useState } from "react";
import "./audit.less";
import { Difference } from "./Difference";
import type { SplitSeed } from "./GroupPreview";
import { money } from "./shared";
import type { Row } from "./Statement";

export type Task = {
  split?: SplitSeed;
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
type Group = "gap" | "check" | "risk" | "ok";
const label: Record<Group, string> = {
  gap: "影响差额",
  check: "金额吻合",
  risk: "另需复核",
  ok: "暂无异常",
};
function taskTitle(t: Task, rows: Row[]) {
  if (t.title !== "差额待核") return t.title;
  const r = rows.find((r) =>
    t.cases.some((c) => c.key === (r.receipt?.id || r.bill?.key))
  );
  if (r?.poolStale || r?.exchangeStale) return "原核验已变化";
  if (r?.refundTrace?.block) return "退款归属待确认";
  if (r?.poolUsed) return "部分核销后还有余款";
  if (r?.status === "amount") return "同一流水号，金额不同";
  switch (r?.receipt?.kind) {
    case "SUPPLEMENT":
      return "补收缺少对应流水";
    case "RECHARGE":
      return "充值缺少对应流水";
    case "REFUND":
      return "系统退款待核实";
  }
  return r?.bill && r.bill.cents < 0 ? "退款未关联原款" : t.title;
}
function lifecycleRisk(r: Row) {
  return (
    r.status === "offset" &&
    (!!r.receipt?.refundStatus ||
      ["CANCELLED", "ARCHIVED", "REFUNDED"].includes(
        r.receipt?.orderStatus || ""
      ))
  );
}
export function sortRecords(rows: Row[], tasks: Task[], riskIds: Set<string>) {
  const known = new Set(tasks.flatMap((t) => t.cases.map((c) => c.key)));
  const risk: Row[] = [],
    ok: Row[] = [];
  for (const r of rows) {
    if (known.has(r.receipt?.id || "") || known.has(r.bill?.key || ""))
      continue;
    if (
      r.status === "ambiguous" ||
      lifecycleRisk(r) ||
      r.poolStale ||
      r.exchangeStale ||
      r.refundTrace?.block ||
      (r.mergeLocked && r.status !== "recovered") ||
      riskIds.has(r.receipt?.id || "") ||
      r.status === "changed" ||
      r.status === "amount" ||
      r.status === "candidate"
    )
      risk.push(r);
    else if (
      ["offset", "matched", "reviewed", "recovered", "grouped"].includes(
        r.status
      )
    )
      ok.push(r);
    else risk.push(r);
  }
  return { risk, ok };
}
function status(r: Row) {
  if (r.poolStale || r.exchangeStale) return "核验已失效";
  if (r.refundTrace?.block) return "退款有冲突";
  if (r.mergeLocked && r.status !== "recovered") return "涉及补收";
  if (r.status === "ambiguous") return "同额争用";
  if (lifecycleRisk(r)) return "退单或存单待查";
  if (r.status === "offset") return "时间试配";
  if (r.status === "matched") return "流水号一致";
  if (r.groupKind === "refund") return "退款已关联";
  if (r.groupKind === "pool") return "已核销";
  if (r.status === "recovered") return "补收已核实";
  if (r.status === "reviewed" || r.status === "grouped") return "已核验";
  return "待核实";
}
export default function Checklist({
  tasks,
  canOpen,
  manage,
  follow,
  inspect,
  show,
  rows,
  riskIds,
  openPool,
  day,
  remaining,
}: {
  tasks: Task[];
  canOpen: boolean;
  manage: boolean;
  follow: (key: string) => void;
  inspect: (day: string, query: string) => void;
  show: (id: string) => void;
  rows: Row[];
  riskIds: Set<string>;
  openPool: (s: SplitSeed) => void;
  day: string;
  remaining: number;
}) {
  const urgent = (t: Task) => Number(t.cases.some((c) => riskIds.has(c.key)));
  const gaps = tasks
    .filter((t) => t.difference !== 0)
    .sort(
      (a, b) =>
        urgent(b) - urgent(a) ||
        a.priority - b.priority ||
        Math.abs(b.difference) - Math.abs(a.difference)
    );
  const exact = tasks
    .filter((t) => !t.difference)
    .sort(
      (a, b) =>
        Number(!!b.split?.targets) - Number(!!a.split?.targets) ||
        Number(!!b.split) - Number(!!a.split)
    );
  const { risk, ok } = sortRecords(rows, tasks, riskIds);
  const [q, search] = useState(""),
    [filter, choose] = useState("全部"),
    [group, setGroup] = useState<Group>(
      gaps.length ? "gap" : exact.length ? "check" : risk.length ? "risk" : "ok"
    );
  const counts = {
    gap: gaps.length,
    check: exact.length,
    risk: risk.length,
    ok: ok.length,
  };
  const has = (values: unknown[]) =>
    values.join(" ").toLowerCase().includes(q.trim().toLowerCase());
  const taskList = group === "gap" || group === "check";
  const visible = (group === "gap" ? gaps : exact).filter(
    (t) =>
      (filter === "全部" ||
        (filter === "优先核查" && t.priority === 0) ||
        (filter === "收款待认领" && t.title === filter) ||
        (filter === "跟进中" && t.cases.some((c) => c.latest))) &&
      has([
        taskTitle(t, rows),
        ...t.orders.flatMap((o) => [
          o.staff,
          o.serial,
          o.project,
          money(o.cents),
        ]),
        ...t.flows.flatMap((f) => [f.ref, money(f.cents)]),
        ...t.cases.map((c) => c.latest?.note),
      ])
  );
  const records = (group === "risk" ? risk : ok).filter((r) =>
    has([
      r.receipt?.staff,
      r.receipt?.serial,
      ...(r.bill?.refs || []),
      money(r.receipt?.cents ?? r.bill?.cents ?? 0),
      status(r),
    ])
  );
  const positive = gaps.reduce((n, t) => n + Math.max(0, t.difference), 0);
  const negative = gaps.reduce((n, t) => n + Math.min(0, t.difference), 0);
  const lead = gaps[0];
  const suggested = exact.flatMap((t) => (t.split ? [t.split] : []));
  const bundles = suggested.filter((s) => s.targets);
  const mergedAmount = bundles.reduce((sum, s) => sum + s.cents, 0);
  const trials = ok.filter((r) => r.status === "offset").length;
  const select = (g: Group) => {
    setGroup(g);
    choose("全部");
    search("");
  };
  return (
    <div className="audit-sheet">
      <div className="audit-sections" role="group" aria-label="按核查状态查看">
        {(["gap", "check", "risk", "ok"] as Group[]).map((g) => (
          <button
            key={g}
            className={"audit-" + g}
            aria-pressed={g === group}
            onClick={() => select(g)}
          >
            <span>{label[g]}</span>
            <b>
              {counts[g]}
              <small>{g === "gap" || g === "check" ? "组" : "笔"}</small>
            </b>
          </button>
        ))}
      </div>
      {group === "gap" && lead && (
        <small>
          优先核查这 {gaps.length}{" "}
          组。未确认的等额组合另列，不能作为已收款凭证。
        </small>
      )}
      {group === "gap" && lead && (
        <div className="audit-guide">
          {positive + negative === remaining ? (
            <div>
              按当前线索分组，
              {positive > 0 && (
                <>
                  多出 <Difference value={positive} />
                </>
              )}
              {!!positive && !!negative && "，"}
              {negative < 0 && (
                <>
                  缺少 <Difference value={negative} />
                </>
              )}
              。
            </div>
          ) : (
            <div>日差与清单不一致，请重新核对后再处理。</div>
          )}
          <div>
            <b>建议先查</b>　{taskTitle(lead, rows)} ·{" "}
            {lead.orders.find((o) => o.role === "本组")?.serial ||
              "流水尾号 " + lead.flows[0]?.ref.slice(-6)}{" "}
            <Difference value={lead.difference} />
          </div>
        </div>
      )}
      {(group === "gap" || group === "check") && bundles.length > 0 && (
        <div className="audit-shortcut">
          <div>
            <b>
              可能合付 · {bundles.length} 组，共 ¥{money(mergedAmount)}
            </b>
            <small>
              已单列到「金额吻合」，逐组核实前仍在待办，不改变日差。
            </small>
          </div>
          {group === "gap" && (
            <Button onClick={() => select("check")}>逐组核查</Button>
          )}
        </div>
      )}
      {group === "gap" && suggested.length === 1 && !bundles.length && (
        <div className="audit-shortcut">
          <div>
            <b>疑似分笔付款</b>　{suggested[0].serial}
            <small>
              {suggested[0].flows.map((f) => "¥" + money(f.cents)).join(" + ")}{" "}
              = ¥{money(suggested[0].cents)} · 待核实
            </small>
          </div>
          <Button onClick={() => openPool(suggested[0])}>带入组合试算</Button>
        </div>
      )}
      {group === "gap" && suggested.length > 1 && !bundles.length && (
        <Button type="link" onClick={() => select("check")}>
          查看 {suggested.length} 组分笔试算方案
        </Button>
      )}
      {group === "check" && (
        <small>
          可能是分笔、合并或延迟付款。金额吻合，付款人和用途仍需人工确认。
        </small>
      )}
      {group === "risk" && (
        <small>
          这些记录存在争用、关联疑点或原核验变化。请核对原始凭证，不重复计算差额。
        </small>
      )}
      {group === "ok" && (
        <small>
          其中 {trials}{" "}
          笔按金额和时间试配，仍未人工核销。展开明细可核对对应流水。
        </small>
      )}
      <header>
        <h3>
          {label[group]} ·{" "}
          {taskList ? visible.length + " 组" : records.length + " 笔"}
        </h3>
        {taskList && (
          <Select
            aria-label="核查清单筛选"
            value={filter}
            onChange={choose}
            options={(group === "gap"
              ? ["全部", "优先核查", "收款待认领", "跟进中"]
              : ["全部", "跟进中"]
            ).map((value) => ({ value, label: value }))}
          />
        )}
        <Input.Search
          aria-label="搜索核查清单"
          placeholder="搜本栏订单号、客服或流水号"
          allowClear
          value={q}
          onChange={(e) => search(e.target.value)}
        />
      </header>
      {!(taskList ? visible : records).length && (
        <Empty
          description="本栏没有符合条件的记录"
          image={Empty.PRESENTED_IMAGE_SIMPLE}
        />
      )}
      {!taskList &&
        records.map((r) => {
          const t = r.receipt,
            b = r.bill;
          const related = riskIds.has(t?.id || "");
          const ref = t?.serial || b?.refs[0] || "";
          return (
            <div
              key={(t?.id || "") + ":" + (b?.key || r.decision?.id || "")}
              className="audit-record"
            >
              <div>
                <Tag
                  color={
                    group === "risk"
                      ? "orange"
                      : r.status === "offset"
                      ? "default"
                      : "green"
                  }
                >
                  {related ? "涉及其他核查项" : status(r)}
                </Tag>
                {t ? (
                  <OrderLink
                    serial={t.serial}
                    id={t.orderId}
                    canOpen={canOpen}
                  />
                ) : (
                  <>流水尾号 {ref.slice(-6)}</>
                )}
                <small>
                  {t?.staff} {t?.time.slice(11)}{" "}
                  {b &&
                    " · 收钱吧 " +
                      b.time.slice(11) +
                      " · 尾号 " +
                      b.refs[0].slice(-6)}
                  {r.basis &&
                    " · 与" +
                      (r.basis === "dispatch" ? "派单" : "记收款") +
                      "相差 " +
                      Math.abs(r.delay || 0) +
                      " 秒"}
                </small>
              </div>
              <b>¥{money(t?.cents ?? b?.cents ?? 0)}</b>
              <Button size="small" onClick={() => inspect(day, ref)}>
                定位明细
              </Button>
            </div>
          );
        })}
      {taskList &&
        visible.map((t) => (
          <details key={t.cases[0].caseId} className="audit-item">
            <summary>
              <div>
                {t.priority === 0 && <Tag color="volcano">优先</Tag>}
                <b>{taskTitle(t, rows)}</b>{" "}
                {t.cases.some((c) => c.latest) && (
                  <Tag color="blue">已跟进</Tag>
                )}
                <small>
                  {t.split?.targets
                    ? t.split.serial +
                      " · 流水尾号 " +
                      t.split.flows[0].ref.slice(-6)
                    : t.orders
                        .filter((o) => o.role === "本组")
                        .map((o) => o.staff + " · " + o.serial)
                        .join("　") ||
                      t.flows[0]?.time +
                        " · 尾号 " +
                        t.flows[0]?.ref?.slice(-6)}
                </small>
                {t.split && (
                  <small>
                    {(t.split.targets || t.split.flows)
                      .map((f) => "¥" + money(f.cents))
                      .join(" + ")}{" "}
                    = ¥{money(t.split.cents)}
                  </small>
                )}
              </div>
              {t.split ? (
                <Button
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    openPool(t.split!);
                  }}
                >
                  带入组合试算
                </Button>
              ) : (
                <b>
                  {t.difference ? (
                    <Difference value={t.difference} />
                  ) : (
                    "待确认"
                  )}
                </b>
              )}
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
