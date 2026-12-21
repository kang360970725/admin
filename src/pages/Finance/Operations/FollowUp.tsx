import { financePost } from "@/services/api";
import {
  Alert,
  Button,
  DatePicker,
  Drawer,
  Input,
  Pagination,
  Popconfirm,
  Select,
  Space,
  Tag,
  message,
} from "antd";
import dayjs from "dayjs";
import { useEffect, useState } from "react";
import CustomerBalance from "./CustomerBalance";
import { Difference } from "./Difference";
import DuplicateVoid from "./DuplicateVoid";
import { RefundInfo } from "./RefundInfo";
import { money, today, useFinance } from "./shared";
import type { Row } from "./Statement";

type Step = {
  version: number;
  action: string;
  note: string;
  operatorId: number;
  createdAt: string;
  paidDay?: string;
  reference?: string;
};
type Item = {
  links?: { caseId: string; basis: string }[];
  cardId?: string;
  peerId?: string;
  caseId: string;
  day: string;
  row: Row;
  steps: Step[];
  warning?: string;
  closed?: boolean;
  stale?: boolean;
  evidence?: Row["bill"];
};
const amount = (r: Row) =>
  (r.bill?.cents || 0) -
  (r.receipt?.cents || 0) -
  (r.refundEffect || 0) -
  (r.bill ? 1 : -1) * (r.poolUsed || 0);
const latest = (i: Item) => i.steps[i.steps.length - 1];
const state = (i: Item) =>
  i.closed
    ? "已处理"
    : i.stale
    ? "记录变化"
    : i.evidence
    ? "待确认"
    : latest(i)?.action === "reported"
    ? "待复核"
    : i.steps.length
    ? "跟进中"
    : "待核查";
const reason = (r: Row) =>
  r.poolStale
    ? "资金池核销需复核"
    : r.poolUsed
    ? "部分核销，余款待查"
    : r.refundTrace?.block
    ? "退款需复核"
    : r.refundEffect
    ? "退款后余款待分配"
    : r.status === "ambiguous"
    ? "多笔同额争用"
    : r.status === "amount"
    ? "同流水号金额不符"
    : r.status === "changed"
    ? "原核查记录有差异"
    : r.status === "candidate"
    ? "存在关联候选"
    : r.receipt
    ? r.receipt.cents > 0
      ? "系统已收，未找到流水"
      : "系统退款待核实"
    : r.bill?.cents && r.bill.cents < 0
    ? "账单退款待核实"
    : "流水未关联订单";
const unclaimed = (i: Item) =>
  !i.closed &&
  !i.stale &&
  !i.row.decision &&
  !i.row.refundTrace &&
  !i.row.receipt &&
  (i.row.bill?.cents || 0) > 0;
const claims = [
  "会员充值",
  "预存款",
  "历史欠款",
  "订单收款",
  "其他收入",
  "疑似误付",
];
const actionNames: Record<string, string> = {
  investigate: "跟进核查",
  reported: "登记补收",
  verified: "确认抵消",
  balance_note: "客服余额备注",
  balance_credit: "已转入会员余额",
  other_income: "已核实其他收入",
  duplicate_void: "重复派单已冲减",
};
export default function FollowUp({
  day,
  manage,
  canOpen,
  refresh,
  inspect,
  request,
  consumed,
}: {
  request?: { key: string; cardId?: string; peerId?: string };
  consumed: () => void;
  day: string;
  manage: boolean;
  canOpen: boolean;
  refresh: () => void;
  inspect: (i: Item) => void;
}) {
  const {
    data,
    placeholder,
    refresh: reload,
  } = useFinance<{
    statementDays?: string[];
    items: Item[];
    archive: Item[];
    canCorrect?: boolean;
  }>("sqb/backlog", { day });
  const [q, search] = useState(""),
    [filter, choose] = useState("全部"),
    [focusDay, selectDay] = useState(""),
    [page, paginate] = useState(1),
    [active, open] = useState<Item>(),
    [claim, setClaim] = useState<string>(),
    [note, write] = useState(""),
    [paidDay, date] = useState(today()),
    [reference, ref] = useState(""),
    [editing, edit] = useState(false),
    [busy, working] = useState(false),
    [action, change] = useState("investigate");
  const show = (i: Item) => {
    edit(false);
    setClaim(undefined);
    open(i);
    write("");
    date(latest(i)?.paidDay || today());
    ref(latest(i)?.paidDay ? latest(i)?.reference || "" : "");
    change(
      i.evidence
        ? "verified"
        : latest(i)?.action === "reported"
        ? "reported"
        : "investigate"
    );
  };
  useEffect(() => {
    if (!data || !request) return;
    const item = data.items.find(
      (i) =>
        i.row.receipt?.id === request.key || i.row.bill?.key === request.key
    );
    if (item) show({ ...item, cardId: request.cardId, peerId: request.peerId });
    else message.info("待办已变化，请刷新后重查");
    consumed();
  }, [request, data]);
  if (!data)
    return (
      <section>
        <h2>跨日待核查</h2>
        {placeholder}
      </section>
    );
  const items = data.items;
  const unknown = items.filter(unclaimed);
  const held = data.archive.filter((i) => latest(i)?.action === "balance_note");
  const dates = new Map<
    string,
    { count: number; net: number; changed: number; fresh: number }
  >();
  for (const item of items) {
    const summary = dates.get(item.day) || {
      count: 0,
      net: 0,
      changed: 0,
      fresh: 0,
    };
    summary.count++;
    if (item.stale) summary.changed++;
    else summary.net += amount(item.row);
    if (!item.steps.length) summary.fresh++;
    dates.set(item.day, summary);
  }
  const days = [...dates.entries()].sort(
    (a, b) =>
      Math.abs(b[1].net) - Math.abs(a[1].net) || a[0].localeCompare(b[0])
  );
  const selectHistory = (d: string) => {
    selectDay(d);
    choose("全部");
    search("");
    paginate(1);
  };
  const previous = dayjs(focusDay || day)
    .subtract(1, "day")
    .format("YYYY-MM-DD");
  const list = (
    filter === "客服余额备注"
      ? held
      : filter === "已处理"
      ? data.archive
      : items
  ).filter((i) => {
    const r = i.row;
    if (focusDay && i.day !== focusDay) return false;
    return (
      (filter === "全部" ||
        filter === "客服余额备注" ||
        (filter === "未跟进" && !i.steps.length) ||
        filter === state(i) ||
        (filter === "收款待认领" && unclaimed(i)) ||
        (filter === "系统金额较高" && amount(r) < 0) ||
        (filter === "流水多出" && amount(r) > 0)) &&
      [
        i.day,
        r.balance?.gameId,
        r.balance?.memberCode,
        r.balance?.rechargeNo,
        ...(r.balance?.serials || []),
        r.receipt?.serial,
        r.receipt?.staff,
        ...(r.bill?.refs || []),
        ...(r.receipt?.refs || []),
        ...i.steps.flatMap((s) => [s.note, s.reference, s.operatorId]),
        ...(r.candidates || []).map((c) => c.serial),
      ]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase())
    );
  });
  const order = (r: Row["receipt"]) =>
    r?.orderId && canOpen ? (
      <a
        href={"/orders/" + r.orderId}
        target="_blank"
        rel="noopener noreferrer"
      >
        {r.serial || r.orderId} ↗
      </a>
    ) : (
      r?.serial
    );
  async function save() {
    if (!active || busy) return;
    working(true);
    try {
      await financePost("sqb/follow", {
        day: active.day,
        caseId: active.caseId,
        version: latest(active)?.version || 0,
        action,
        claim: action === "investigate" ? claim : undefined,
        paidDay,
        reference: reference.trim(),
        note: note.trim(),
        key: active.evidence?.key,
      });
      message.success(
        action === "verified" ? "已核验，原始差额保留" : "已登记，差额仍保留"
      );
      open(undefined);
      paginate(1);
      refresh();
    } catch (e: any) {
      message.error(
        e?.response?.data?.message ||
          e?.data?.message ||
          "处理失败，请刷新后重试"
      );
      reload();
    } finally {
      working(false);
    }
  }
  const r = active?.row;
  const canReport =
    r?.receipt &&
    r.receipt.cents > 0 &&
    !r.decision &&
    amount(r) < 0 &&
    ["systemOnly", "amount"].includes(r.status);
  // Search the full unresolved history, including payments outside the analysis window.
  const rank = (a: Item, b: Item) => {
    const [payment, order] = a.row.bill && !a.row.receipt ? [a, b] : [b, a];
    const refs = payment.row.bill?.refs || [];
    const report = latest(order);
    const serial = order.row.receipt?.serial;
    const notes = payment.steps.map((s) => s.note).join(" ");
    const mentions = (i: Item) =>
      i.steps.some((s) =>
        refs.some((ref) => ref.length >= 8 && s.note.includes(ref))
      );
    if (order.evidence?.key && order.evidence.key === payment.row.bill?.key)
      return [0, "云端已匹配登记凭证，仍需人工确认"] as const;
    if (
      report?.action === "reported" &&
      report.paidDay === payment.day &&
      refs.includes(report.reference || "")
    )
      return [1, "登记的补收日期和流水号相同"] as const;
    if (
      (serial && serial.length >= 6 && notes.includes(serial)) ||
      mentions(order)
    )
      return [2, "跟进记录提到对应单号或流水号"] as const;
    const peer = order.links?.find((l) => {
      const related = items.find((i) => i.caseId === l.caseId);
      return (
        related &&
        (mentions(related) ||
          (related.row.receipt?.serial &&
            notes.includes(related.row.receipt.serial)))
      );
    });
    if (peer) return [3, peer.basis + "，关联订单有凭证线索"] as const;
    if (report?.action === "reported" && report.paidDay === payment.day)
      return [4, "补收日期相同，需检查流水号"] as const;
    return [
      5,
      payment.day > order.day ? "仅同额 · 可能后补" : "仅同额 · 可能预付",
    ] as const;
  };
  const sameAmount =
    active && !active.closed && !active.stale
      ? items
          .filter(
            (i) =>
              i.day !== active.day &&
              !i.stale &&
              ((canReport &&
                unclaimed(i) &&
                amount(i.row) === -amount(active.row)) ||
                (unclaimed(active) &&
                  i.row.receipt &&
                  amount(i.row) === -amount(active.row)))
          )
          .sort(
            (a, b) =>
              rank(active, a)[0] - rank(active, b)[0] ||
              Math.abs(dayjs(a.day).diff(dayjs(active.day))) -
                Math.abs(dayjs(b.day).diff(dayjs(active.day)))
          )
      : [];
  const disabled =
    busy ||
    !note.trim() ||
    (action === "reported" &&
      (!reference.trim() || paidDay <= (active?.day || "")));
  return (
    <details className="sqb-follow sqba-fold">
      <summary>
        历史和当天待办 · {items.length} 条未核实　
        {items.filter((i) => latest(i)?.action === "reported").length}{" "}
        笔补收待复核
        {!!unknown.length && (
          <>
            　收款待认领 {unknown.length} 笔 · ¥
            {money(unknown.reduce((s, i) => s + amount(i.row), 0))}
          </>
        )}
        {!!held.length && (
          <>
            　客服留存 {held.length} 笔 · ¥
            {money(held.reduce((n, i) => n + (i.row.balance?.cents || 0), 0))}
          </>
        )}
      </summary>
      <section>
        {days.length > 0 && (
          <div className="audit-history">
            <div className="pool-line">
              <strong>按日排查 · {days.length} 天有未核实记录</strong>
              <Select
                aria-label="按交易日筛选待办"
                showSearch
                optionFilterProp="label"
                value={focusDay}
                onChange={selectHistory}
                options={[
                  { value: "", label: "所有日期" },
                  ...days.map(([value, d]) => ({
                    value,
                    label:
                      value +
                      " · " +
                      d.count +
                      " 条 · " +
                      (d.net > 0 ? "+" : d.net < 0 ? "−" : "") +
                      "¥" +
                      money(Math.abs(d.net)),
                  })),
                ]}
              />
            </div>
            {!focusDay && (
              <div className="audit-days">
                {days.slice(0, 3).map(([d, v]) => (
                  <button key={d} onClick={() => selectHistory(d)}>
                    <span>{d}</span>
                    <Difference value={v.net} />
                    <small>
                      {v.count} 条待核 · {v.fresh} 条未跟进
                    </small>
                  </button>
                ))}
              </div>
            )}
            {focusDay && (
              <div className="pool-line">
                <span>
                  待办净额 <Difference value={dates.get(focusDay)?.net || 0} />{" "}
                  · {dates.get(focusDay)?.changed || 0} 条记录变化
                </span>
                <a href={"/finance/sqb?day=" + focusDay}>打开当日核查清单 ↗</a>
                <Button size="small" onClick={() => selectHistory("")}>
                  所有日期
                </Button>
              </div>
            )}
            <small>
              按待办净额绝对值排序，已变化的旧记录不计入金额。日差请以当日清单为准，金额为零也要逐笔核实。
            </small>
            {data.statementDays && !data.statementDays.includes(previous) && (
              <small>
                前一日 {previous} 缺少收钱吧明细。
                <a href={"/finance/sqb?day=" + previous}>查看缺账日期 ↗</a>
              </small>
            )}
          </div>
        )}
        <header>
          <h2>{focusDay || "所有日期"}的待办</h2>
          {!!unknown.length && (
            <Button
              size="small"
              onClick={() => {
                selectDay("");
                choose("收款待认领");
                search("");
                paginate(1);
              }}
            >
              查看待认领款
            </Button>
          )}
          {!!held.length && (
            <Button
              size="small"
              onClick={() => {
                selectDay("");
                choose("客服余额备注");
                search("");
                paginate(1);
              }}
            >
              查看留存款
            </Button>
          )}
          <Button size="small" onClick={reload}>
            刷新待办
          </Button>
        </header>
        <small>
          每笔订单和流水分别列出。补收后在这里登记，核验到账后才会抵消。
        </small>
        <div className="sqb-tools">
          <Select
            aria-label="跟进状态"
            value={filter}
            options={[
              "全部",
              "未跟进",
              "系统金额较高",
              "流水多出",
              "收款待认领",
              "待核查",
              "跟进中",
              "待复核",
              "待确认",
              "记录变化",
              "客服余额备注",
              "已处理",
            ].map((value) => ({ value, label: value }))}
            onChange={(v) => {
              choose(v);
              paginate(1);
            }}
          />
          <Input.Search
            allowClear
            placeholder="订单号、游戏 ID、流水号或备注"
            value={q}
            onChange={(e) => {
              search(e.target.value);
              paginate(1);
            }}
          />
        </div>
        {!list.length && (
          <p>{items.length ? "当前筛选没有结果" : "暂无待核查记录"}</p>
        )}
        {list.slice((page - 1) * 6, page * 6).map((i) => (
          <div className="follow-row" key={i.caseId}>
            <div>
              <Tag color={i.evidence ? "blue" : "orange"}>
                {latest(i)?.action === "balance_note"
                  ? "已留存，未充值"
                  : state(i)}
              </Tag>
              <a href={"/finance/sqb?day=" + i.day}>{i.day} ↗</a>
              <small>
                {i.row.balance
                  ? actionNames[latest(i)?.action || ""]
                  : reason(i.row)}
              </small>
            </div>
            <div>
              <b>
                {i.row.balance
                  ? i.row.balance.claim || "游戏 ID " + i.row.balance.gameId
                  : order(i.row.receipt) ||
                    i.row.bill?.refs[0] ||
                    "原记录已变化"}
              </b>
              <small>
                {(i.row.receipt || i.row.bill)?.time.slice(11)}　
                {i.row.receipt?.staff}
                {latest(i)?.reference?.startsWith("认领待核") &&
                  latest(i)?.reference}
              </small>
              {i.row.candidates?.slice(0, 3).map((c) => (
                <small key={c.id}>
                  候选 {order(c)} · {c.staff}
                </small>
              ))}
            </div>
            <div>
              {i.row.balance ? (
                <b>¥{money(i.row.balance.cents)}</b>
              ) : (
                <Difference value={amount(i.row)} />
              )}
              <small>
                {i.warning ||
                  (i.evidence ? "已找到唯一同额流水" : latest(i)?.note)}
              </small>
            </div>
            <Button onClick={() => show(i)}>
              {manage ? "跟进核查" : "查看详情"}
            </Button>
          </div>
        ))}
        <Pagination
          size="small"
          current={page}
          pageSize={6}
          total={list.length}
          hideOnSinglePage
          showSizeChanger={false}
          onChange={paginate}
        />
        <Drawer
          open={!!active}
          width={480}
          title="差额跟进"
          onClose={() => !busy && open(undefined)}
        >
          {active && r && (
            <div className="sqb-detail">
              {r.refundTrace && (
                <>
                  <RefundInfo trace={r.refundTrace} />
                  <p>请在收款资金池按净额核实，勿重复认领原款。</p>
                </>
              )}
              {manage &&
                !r.refundTrace &&
                !active.stale &&
                r.bill &&
                r.bill.cents > 0 &&
                ((!active.closed && r.status === "billOnly") ||
                  latest(active)?.action === "balance_note") && (
                  <CustomerBalance
                    key={active.caseId}
                    item={{
                      day: active.day,
                      caseId: active.caseId,
                      version: latest(active)?.version || 0,
                      cardId: active.cardId,
                    }}
                    busy={busy}
                    working={working}
                    canOpen={canOpen}
                    editing={editing}
                    edit={edit}
                    done={() => {
                      open(undefined);
                      paginate(1);
                      refresh();
                    }}
                  />
                )}
              {r.balance ? (
                <p>
                  {active.day} ·{" "}
                  {r.balance.claim || "游戏 ID " + r.balance.gameId} ·{" "}
                  {actionNames[latest(active)?.action || ""]} ¥
                  {money(r.balance.cents)}
                  <br />
                  {r.balance.serials.join("、")}
                  {r.balance.memberCode && (
                    <>
                      <br />
                      会员 {r.balance.memberCode} · {r.balance.rechargeNo}
                    </>
                  )}
                </p>
              ) : (
                !active.cardId &&
                !editing && (
                  <>
                    <h3>
                      {active.day}　
                      {r.status === "billOnly" && r.bill && r.bill.cents > 0 ? (
                        " · 流水 ¥" + money(r.bill.cents)
                      ) : (
                        <Difference value={amount(r)} />
                      )}
                    </h3>
                    <p>
                      {reason(r)}　{order(r.receipt)}　{r.receipt?.staff}
                    </p>
                    <p>
                      系统{" "}
                      {r.receipt
                        ? "¥" + money(r.receipt.cents) + " · " + r.receipt.time
                        : "—"}
                      <br />
                      收钱吧{" "}
                      {r.bill
                        ? "¥" + money(r.bill.cents) + " · " + r.bill.time
                        : "—"}
                      <br />
                      {r.bill?.refs.join(" / ")}
                    </p>
                  </>
                )
              )}
              {!active.closed && !editing && (
                <Button
                  disabled={busy}
                  onClick={() => {
                    open(undefined);
                    inspect(active);
                  }}
                >
                  查看当日明细与匹配候选
                </Button>
              )}
              {!!active.links?.length && !editing && (
                <details open>
                  <summary>同客户跨日待办 · {active.links.length} 条</summary>
                  <small>
                    请查存单、续单或换单记录，不能仅凭客户一致抵消。
                  </small>
                  {active.links.map((link) => {
                    const i = items.find((x) => x.caseId === link.caseId);
                    return i ? (
                      <p key={link.caseId}>
                        {i.day} · {link.basis}　{order(i.row.receipt)}　
                        <Difference value={amount(i.row)} />　
                        <Button
                          size="small"
                          disabled={busy}
                          onClick={() => show(i)}
                        >
                          查看待办
                        </Button>
                      </p>
                    ) : null;
                  })}
                </details>
              )}
              {!!sameAmount.length && !editing && (
                <details>
                  <summary>跨日同额线索 · {sameAmount.length} 条</summary>
                  <p>
                    包括提前付款和后续补款，仅凭金额不能认定归属。请核实付款人和凭证。
                  </p>
                  {sameAmount.map((i) => (
                    <div key={i.caseId} className="audit-next">
                      <p>
                        {i.day} · {order(i.row.receipt) || i.row.bill?.refs[0]}
                        　{reason(i.row)}
                        <br />
                        <small>{rank(active, i)[1]}</small>
                      </p>
                      <Space wrap>
                        <Button
                          size="small"
                          disabled={busy}
                          onClick={() => show(i)}
                        >
                          查看该待办
                        </Button>
                        {manage &&
                          canReport &&
                          i.day > active.day &&
                          i.row.status === "billOnly" &&
                          !i.row.candidates?.length &&
                          i.row.bill?.refs[0] &&
                          !items.some(
                            (other) =>
                              latest(other)?.paidDay === i.day &&
                              latest(other)?.reference === i.row.bill?.refs[0]
                          ) && (
                            <Button
                              size="small"
                              disabled={busy}
                              onClick={() => {
                                date(i.day);
                                ref(i.row.bill!.refs[0]);
                                change("reported");
                              }}
                            >
                              填入补收凭证
                            </Button>
                          )}
                      </Space>
                    </div>
                  ))}
                </details>
              )}
              <h3>跟进记录</h3>
              {!active.steps.length && <p>尚未跟进</p>}
              {active.steps.map((s) => (
                <p key={s.version}>
                  {dayjs(s.createdAt).format("YYYY-MM-DD HH:mm")} · 操作人 #
                  {s.operatorId} · {actionNames[s.action]}
                  <br />
                  {s.paidDay} {s.reference} {s.note}
                </p>
              ))}
              {active.warning && (
                <Alert showIcon type="warning" message={active.warning} />
              )}
              {active.evidence && (
                <Alert
                  type="info"
                  showIcon
                  message="已找到未占用的云端流水，请复核付款凭证"
                  description={
                    <>
                      {active.evidence.time}　¥{money(active.evidence.cents)}
                      <br />
                      {active.evidence.refs.join(" / ")}
                    </>
                  }
                />
              )}
              {active.peerId &&
                (!data.canCorrect ||
                  !manage ||
                  !canReport ||
                  active.stale ||
                  latest(active)?.action === "reported") && (
                  <Alert
                    type="warning"
                    showIcon
                    message="暂不能合并退单"
                    description={
                      !manage || !data.canCorrect
                        ? "需要财务记账和订单退款权限。"
                        : "差额已变化或进入补收流程，请先核实当前跟进状态。"
                    }
                  />
                )}
              {manage &&
                data.canCorrect &&
                !active.closed &&
                !active.stale &&
                canReport &&
                r.status === "systemOnly" &&
                latest(active)?.action !== "reported" && (
                  <DuplicateVoid
                    key={active.caseId + (active.peerId || "")}
                    item={{
                      caseId: active.caseId,
                      ...(active.peerId ? { peerId: active.peerId } : {}),
                      day: active.day,
                      version: latest(active)?.version || 0,
                    }}
                    busy={busy}
                    working={working}
                    canOpen={canOpen}
                    editing={editing}
                    edit={edit}
                    done={() => {
                      open(undefined);
                      paginate(1);
                      refresh();
                    }}
                  />
                )}
              {r.poolUsed || r.poolStale ? (
                <p>该笔由收款资金池管理，请在资金池查看或撤销核销。</p>
              ) : null}
              {manage &&
                !r.poolUsed &&
                !r.poolStale &&
                !editing &&
                !active.closed &&
                !active.stale && (
                  <>
                    <h3>本次处理</h3>
                    <Space direction="vertical" style={{ width: "100%" }}>
                      <Select
                        aria-label="处理方式"
                        style={{ width: "100%" }}
                        value={action}
                        onChange={change}
                        options={Object.entries(actionNames)
                          .filter(
                            ([a]) =>
                              (a === "investigate" &&
                                latest(active)?.action !== "reported") ||
                              (!r.refundTrace &&
                                a === "reported" &&
                                canReport) ||
                              (!r.refundTrace &&
                                a === "verified" &&
                                active.evidence)
                          )
                          .map(([value, label]) => ({ value, label }))}
                      />
                      {action === "investigate" && unclaimed(active) && (
                        <>
                          <Select
                            aria-label="认领用途"
                            allowClear
                            placeholder="认领用途（可选）"
                            value={claim}
                            onChange={setClaim}
                            style={{ width: "100%" }}
                            options={claims.map((value) => ({
                              value,
                              label: value,
                            }))}
                          />
                          <small>
                            记录付款方、关联订单号或充值凭证。仅登记用途不会抵消。登记会员充值、预存款或其他收入后，重新打开待办核实入账。
                          </small>
                        </>
                      )}
                      {action === "reported" && (
                        <>
                          <DatePicker
                            aria-label="补收日期"
                            allowClear={false}
                            value={dayjs(paidDay)}
                            disabledDate={(d) =>
                              d.format("YYYY-MM-DD") <= active.day ||
                              d.format("YYYY-MM-DD") > today()
                            }
                            onChange={(d) => d && date(d.format("YYYY-MM-DD"))}
                          />
                          <Input
                            value={reference}
                            maxLength={128}
                            onChange={(e) => ref(e.target.value)}
                            placeholder="收钱吧完整流水号"
                          />
                          <small>
                            应补 ¥{money(-amount(r))}
                            。登记不会抵消，待补收日流水同步后复核。
                          </small>
                        </>
                      )}
                      <Input.TextArea
                        rows={3}
                        maxLength={200}
                        value={note}
                        onChange={(e) => write(e.target.value)}
                        placeholder="填写核查依据、收款凭证或跟进情况"
                      />
                      {action === "verified" ? (
                        <Popconfirm
                          title="确认凭证与此订单一致并抵消？"
                          description="同时核销两日对应差额，保留原始账单和核查记录。"
                          onConfirm={save}
                          disabled={disabled}
                        >
                          <Button
                            type="primary"
                            disabled={disabled}
                            loading={busy}
                          >
                            核验并抵消
                          </Button>
                        </Popconfirm>
                      ) : (
                        <Button
                          type="primary"
                          disabled={disabled}
                          loading={busy}
                          onClick={save}
                        >
                          {action === "reported"
                            ? "登记补收，等待复核"
                            : "保存跟进记录"}
                        </Button>
                      )}
                    </Space>
                  </>
                )}
            </div>
          )}
        </Drawer>
      </section>
    </details>
  );
}
