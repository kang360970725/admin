import { financePost } from "@/services/api";
import {
  Alert,
  Button,
  Checkbox,
  DatePicker,
  Drawer,
  Empty,
  Input,
  InputNumber,
  Modal,
  Select,
  Tabs,
  message,
} from "antd";
import dayjs from "dayjs";
import { useState } from "react";
import { Difference } from "./Difference";
import GroupPreview from "./GroupPreview";
import { PoolNotices, priority, type Notice } from "./PoolNotices";
import { RefundInfo, type RefundTrace } from "./RefundInfo";
import "./pool.less";
import { money, today, useFinance } from "./shared";

export type Summary = {
  refundEffect?: number;
  refunds?: RefundTrace[];
  refundWarnings?: number;
  breakdown: { label: string; count: number; cents: number }[];
  raw: number;
  remaining: number;
  more: number;
  less: number;
  allocated: number;
  trial: number;
  trialCount: number;
  contested: number;
  contestedCount: number;
  poolEffect: number;
  inherited: number;
  stale: number;
  clear: boolean;
};
type Item = {
  id: string;
  serial: string;
  time: string;
  staff: string;
  orderId: number;
  remaining: number;
  due: number;
  kind: string;
  trial: boolean;
  suggested?: string;
};
type Source = {
  trace?: RefundTrace;
  net?: number;
  warnings?: string[];
  notices?: Notice[];
  lineKey: string;
  ref: string;
  face: number;
  remaining: number;
  time: string;
  used: number;
  status: string;
  paired?: string;
  blocked?: boolean;
  stale?: boolean;
  sourceId?: number;
  serial?: string;
  mode?: string;
  eligible?: string[];
};
type Event = {
  groupId?: string;
  groupTotal?: number;
  groupSize?: number;
  stale: boolean;
  id: string;
  sourceId?: number;
  sourceSerial?: string;
  day: string;
  sourceDay: string;
  orderId: number;
  serial: string;
  ref: string;
  basis: string;
  cents: number;
  at: string;
  note: string;
  operator: number;
  voided?: { at: string; operator: number; note: string };
};
export type Book = {
  day: string;
  sourceDay: string;
  items: Item[];
  groupItems?: Item[];
  funds: Source[];
  originals: Source[];
  history: Event[];
  summary: Summary;
};
type Preview = {
  warnings?: string[];
  notices?: Notice[];
  before: number;
  after: number;
  sourceBefore: number;
  sourceAfter: number;
  token: string;
  cents: number;
  serial: string;
  basis: string;
  targetLeft: number;
  sourceLeft: number;
};
type Props = {
  seed?: import("./GroupPreview").SplitSeed;
  historyQuery?: string;
  day: string;
  manage: boolean;
  canOpen: boolean;
  refresh: () => void;
};
const price = (n: number) => "¥" + money(n);
const error = (e: any) =>
  message.error(
    e?.response?.data?.message ||
      e?.data?.message ||
      "未能确认结果，请刷新核销记录后重试"
  );
function Order({
  canOpen,
  id,
  serial,
}: {
  canOpen: boolean;
  id?: number;
  serial?: string;
}) {
  return canOpen && id ? (
    <a href={"/orders/" + id} target="_blank" rel="noopener noreferrer">
      {serial} ↗
    </a>
  ) : (
    <>{serial}</>
  );
}
function Allocation({
  day,
  sourceDay,
  f,
  items,
  manage,
  canOpen,
  refresh,
  lock,
}: {
  f: Source;
  sourceDay: string;
  items: Item[];
  lock: (v: boolean) => void;
} & Props) {
  const eligible = items
    .filter((i) => !f.eligible || f.eligible.includes(i.id))
    .sort(
      (a, b) =>
        Number(b.suggested === f.lineKey) - Number(a.suggested === f.lineKey) ||
        Number(b.remaining === f.remaining) -
          Number(a.remaining === f.remaining)
    );
  const [id, select] = useState<string>(),
    [value, setValue] = useState<number | null>(null),
    [reference, setRef] = useState(""),
    [note, setNote] = useState(""),
    [checked, check] = useState(false),
    [busy, setBusy] = useState(false),
    [preview, setPreview] = useState<Preview>();
  const t = eligible.find((i) => i.id === id);
  const limit = Math.min(f.remaining, t?.remaining || 0);
  const cents = Math.round((value || 0) * 100);
  const input = {
    day,
    sourceDay,
    lineKey: f.lineKey,
    receiptId: id,
    sourceId: f.sourceId,
    cents,
  };
  const reset = () => {
    setPreview(undefined);
    setRef("");
    check(false);
    setNote("");
  };
  async function go(confirm: boolean) {
    if (busy || !t || !cents || cents > limit) return;
    setBusy(true);
    lock(true);
    try {
      if (confirm && preview && manage) {
        await financePost("sqb/pool-confirm", {
          ...input,
          reference: reference.trim(),
          note: note.trim(),
          token: preview.token,
          confirmed: checked,
          noPayout: !!f.sourceId && checked,
        });
        message.success("核销已记录");
        refresh();
      } else setPreview(await financePost<Preview>("sqb/pool-preview", input));
    } catch (e) {
      reset();
      error(e);
    } finally {
      setBusy(false);
      lock(false);
    }
  }
  return (
    <div className="pool-plan">
      <strong>
        {f.mode ? f.mode + "抵用" : "分配收款"} · 可用 {price(f.remaining)}
      </strong>
      <div>
        {f.time}　{f.ref}{" "}
        {f.sourceId && (
          <Order canOpen={canOpen} id={f.sourceId} serial={f.serial} />
        )}
      </div>
      {f.trace && <RefundInfo trace={f.trace} />}
      <PoolNotices item={preview || f} />
      {(f.status === "ambiguous" || f.status === "offset") && (
        <Alert
          type="warning"
          showIcon
          message={
            f.sourceId
              ? "原单流水仅按时间试配，请先核对原付款凭证"
              : "这笔流水已有时间试配，改配后原候选将重新参与核查"
          }
        />
      )}
      {!eligible.length ? (
        <Alert
          type="info"
          message={
            f.sourceId
              ? "目标日没有同一客户可抵用的收款记录"
              : "目标日没有可分配的外部订单收款"
          }
        />
      ) : (
        <>
          <label>目标订单 · {day}</label>
          <Select
            showSearch
            optionFilterProp="label"
            placeholder="输入订单号、金额或经手人"
            value={id}
            disabled={busy}
            onChange={(v) => {
              select(v);
              reset();
              setValue(
                Math.min(
                  f.remaining,
                  eligible.find((i) => i.id === v)!.remaining
                ) / 100
              );
            }}
            options={eligible.map((i) => ({
              value: i.id,
              label: [
                i.serial,
                i.kind === "SUPPLEMENT" ? "补收" : "首款",
                price(i.remaining),
                i.time.slice(11),
                i.staff,
                i.suggested === f.lineKey
                  ? "当前试配"
                  : i.trial
                  ? "已有试配"
                  : "",
              ].join(" "),
            }))}
          />
          {t && (
            <>
              <div>
                <Order canOpen={canOpen} id={t.orderId} serial={t.serial} />
                　系统记录 {price(t.due)} · 待核销 {price(t.remaining)}
                {t.trial && " · 已有时间试配，请核实原始凭证"}
              </div>
              <label>本次核销金额（元）</label>
              <InputNumber
                aria-label="本次核销金额"
                precision={2}
                min={0.01}
                max={limit / 100}
                disabled={busy}
                value={value}
                onChange={(v) => {
                  setValue(v);
                  reset();
                }}
              />
              {!preview ? (
                <Button
                  type="primary"
                  disabled={cents <= 0 || cents > limit}
                  loading={busy}
                  onClick={() => go(false)}
                >
                  只读试算
                </Button>
              ) : (
                <>
                  <Alert
                    type="info"
                    message={preview.basis + " · " + price(preview.cents)}
                    description={
                      <>
                        <div>
                          目标日剩余差额 <Difference value={preview.before} /> →{" "}
                          <Difference value={preview.after} />
                        </div>
                        {sourceDay !== day && (
                          <div>
                            原收款日剩余差额{" "}
                            <Difference value={preview.sourceBefore} /> →{" "}
                            <Difference value={preview.sourceAfter} />
                          </div>
                        )}
                        核销后原款剩 {price(preview.sourceLeft)}，订单待核销{" "}
                        {price(preview.targetLeft)}。
                        {f.sourceId
                          ? "沿用原收款，不新增收入。"
                          : sourceDay !== day
                          ? "两天分别记录归属，原始日账保持不变。"
                          : "同日核销不改变净差额。"}
                      </>
                    }
                  />
                  {manage && (
                    <>
                      <Input
                        placeholder="核对凭证后填写完整流水号"
                        value={reference}
                        disabled={busy}
                        onChange={(e) => setRef(e.target.value)}
                      />
                      <Input.TextArea
                        placeholder="核销依据，如凭证来源及合付、补差原因"
                        maxLength={120}
                        value={note}
                        disabled={busy}
                        onChange={(e) => setNote(e.target.value)}
                      />
                      <Checkbox
                        checked={checked}
                        disabled={busy}
                        onChange={(e) => check(e.target.checked)}
                      >
                        {f.sourceId
                          ? "已核实同一客户、原款未实际退回且同意抵用。抵用期间原单不能再派单或退款。"
                          : "已核实收款凭证和订单归属，确认分配此金额"}
                      </Checkbox>
                      <Button
                        type="primary"
                        loading={busy}
                        disabled={
                          !note.trim() || !checked || reference.trim() !== f.ref
                        }
                        onClick={() => go(true)}
                      >
                        确认核销 {price(cents)}
                      </Button>
                    </>
                  )}
                </>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
function PoolBook(
  props: Props & {
    sourceDay: string;
    lock: (v: boolean) => void;
    busy: boolean;
  }
) {
  const { day, sourceDay, manage, canOpen, lock, busy } = props;
  const { data, placeholder, refresh } = useFinance<Book>("sqb/pool", {
    day,
    sourceDay,
  });
  const [tab, setTab] = useState(
      props.seed ? "group" : props.historyQuery ? "history" : "funds"
    ),
    [query, setQuery] = useState(props.historyQuery || ""),
    [level, choose] = useState(0),
    [selected, pick] = useState<Source>(),
    [undo, revoke] = useState<Event>(),
    [note, setNote] = useState("");
  if (!data || data.day !== day || data.sourceDay !== sourceDay)
    return (
      <>
        {placeholder}
        <p>请确认原收款日已有账单明细。</p>
      </>
    );
  const search = (...values: unknown[]) =>
    values.join(" ").toLowerCase().includes(query.trim().toLowerCase());
  const sources = tab === "originals" ? data.originals : data.funds;
  const stopped = sources.filter((f) => priority(f) === 2).length;
  const review = sources.filter((f) => priority(f) === 1).length;
  const list = sources
    .filter((f) => !level || priority(f) === level)
    .filter((f) =>
      search(
        f.ref,
        f.serial,
        f.paired,
        f.time,
        price(f.face),
        f.face / 100,
        f.remaining / 100,
        f.trace?.refunds.map((v) => v.ref),
        f.warnings
      )
    )
    .sort(
      (a, b) =>
        priority(b) - priority(a) ||
        Number(!!a.blocked) - Number(!!b.blocked) ||
        Number(!!a.paired) - Number(!!b.paired)
    );
  const history = data.history.filter((e) =>
    search(
      e.ref,
      e.serial,
      e.sourceSerial,
      e.day,
      e.sourceDay,
      e.note,
      e.cents / 100
    )
  );
  function reload() {
    pick(undefined);
    revoke(undefined);
    setNote("");
    refresh();
    props.refresh();
  }
  async function cancel() {
    if (!undo || busy || !manage || !note.trim()) return;
    lock(true);
    try {
      await financePost("sqb/pool-undo", {
        day: undo.day,
        id: undo.id,
        groupId: undo.groupId,
        note,
        confirmed: true,
      });
      message.success("已撤销，原核销记录保留");
      reload();
    } catch (e) {
      error(e);
    } finally {
      lock(false);
    }
  }
  if (selected)
    return (
      <>
        <Button disabled={busy} onClick={() => pick(undefined)}>
          返回资金列表
        </Button>
        <Allocation
          {...props}
          items={data.items}
          f={selected}
          refresh={reload}
        />
      </>
    );
  return (
    <>
      <Tabs
        activeKey={tab}
        onChange={(v) => {
          if (busy) return;
          setTab(v);
          choose(0);
          setQuery("");
        }}
        items={[
          { key: "funds", label: "收款流水" },
          { key: "group", label: "组合试算" },
          { key: "originals", label: "存单 / 换单" },
          { key: "history", label: "核销记录" },
        ]}
      />
      {tab === "group" ? (
        <GroupPreview
          data={data}
          manage={manage}
          seed={props.seed}
          writing={lock}
          onPosted={() => {
            setTab("history");
            setQuery("");
            reload();
          }}
        />
      ) : (
        <>
          {tab !== "history" && (
            <div className="pool-levels">
              {["全部", "需复核", "暂停分配"].map((name, i) => (
                <button
                  key={name}
                  aria-pressed={level === i}
                  onClick={() => choose(i)}
                >
                  {name} <b>{[sources.length, review, stopped][i]}</b>
                </button>
              ))}
            </div>
          )}
          <Input.Search
            allowClear
            placeholder="搜流水号、订单号或金额"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {tab === "history" ? (
            <>
              <p>显示与目标日或原收款日有关的核销及撤销记录。</p>
              {!history.length && <Empty description="暂无核销记录" />}
              {history.map((e) => (
                <article key={e.id}>
                  <div className="pool-line">
                    <strong>
                      {e.stale && "需复核 · "}
                      {e.groupId && "整组 " + e.groupId.slice(0, 8) + " · "}
                      {e.basis}　{price(e.cents)}
                    </strong>
                    {e.voided ? (
                      "已撤销"
                    ) : manage ? (
                      <Button type="link" onClick={() => revoke(e)}>
                        {e.groupId ? "整组撤销" : "撤销"}
                      </Button>
                    ) : (
                      "已核销"
                    )}
                  </div>
                  <div>
                    {e.sourceDay}　{e.ref}{" "}
                    <Order
                      canOpen={canOpen}
                      id={e.sourceId}
                      serial={e.sourceSerial}
                    />
                  </div>
                  <div>
                    → {e.day}　
                    <Order canOpen={canOpen} id={e.orderId} serial={e.serial} />
                  </div>
                  <small>
                    #{e.operator} · {dayjs(e.at).format("YYYY-MM-DD HH:mm")}　
                    {e.note}
                  </small>
                  {e.voided && (
                    <small>
                      撤销人 #{e.voided.operator} ·{" "}
                      {dayjs(e.voided.at).format("YYYY-MM-DD HH:mm")}　
                      {e.voided.note}
                    </small>
                  )}
                </article>
              ))}
              <Modal
                title={undo?.groupId ? "撤销整组核销？" : "撤销这次核销？"}
                open={!!undo}
                okText="确认撤销"
                confirmLoading={busy}
                okButtonProps={{ danger: true, disabled: !note.trim() }}
                onOk={cancel}
                onCancel={() => {
                  if (!busy) {
                    revoke(undefined);
                    setNote("");
                  }
                }}
              >
                {undo && (
                  <p>
                    {undo.groupId ? (
                      <>
                        {undo.groupSize} 条分配 · 共 {price(undo.groupTotal!)}
                        ，全部恢复为待核查。
                        {data.history
                          .filter((e) => e.groupId === undo.groupId)
                          .map((e) => (
                            <span key={e.id} style={{ display: "block" }}>
                              尾号 {e.ref.slice(-6)} → {e.serial}{" "}
                              {price(e.cents)}
                            </span>
                          ))}
                      </>
                    ) : (
                      <>
                        {undo.serial} · {price(undo.cents)}
                      </>
                    )}
                    　撤销后重新核对，不触发实际退款。
                  </p>
                )}
                <Input.TextArea
                  value={note}
                  placeholder="填写撤销原因"
                  maxLength={120}
                  onChange={(e) => setNote(e.target.value)}
                />
              </Modal>
            </>
          ) : (
            <>
              <p>
                {tab === "originals"
                  ? "仅展示能追溯等额原流水的存单和待人工全额退款单。已退款、退款登记不完整或存在冲突的原单需要另行核查。"
                  : "按原收款日查看。试配仅提供线索，同一流水可分次核销给同一客户。储值消费不参与。"}
              </p>
              {!list.length && (
                <Empty
                  description={
                    tab === "originals"
                      ? "未找到可继承的原款，请核实原收款日和流水"
                      : "未找到收款流水"
                  }
                />
              )}
              {list.map((f) => (
                <article key={f.lineKey}>
                  <div className="pool-line">
                    <strong>
                      {price(f.face)}　{f.mode || f.time.slice(11)}
                    </strong>
                    <span>
                      {f.stale
                        ? "记录变化，需复核"
                        : f.remaining
                        ? "可用 " + price(f.remaining)
                        : f.trace && !f.trace.block && !f.trace.net
                        ? "已退清"
                        : f.used === (f.net ?? f.face)
                        ? "已分配"
                        : priority(f) === 2
                        ? "暂停分配"
                        : "暂不可用"}
                    </span>
                  </div>
                  <div>{f.ref}</div>
                  {f.trace && <RefundInfo trace={f.trace} />}
                  <PoolNotices item={f} compact />
                  <div className="pool-line">
                    <small>
                      {f.sourceId ? (
                        <Order
                          canOpen={canOpen}
                          id={f.sourceId}
                          serial={f.serial}
                        />
                      ) : f.paired ? (
                        (f.status === "ambiguous"
                          ? "同额待核 "
                          : f.status === "offset"
                          ? "时间试配 "
                          : "关联 ") + f.paired
                      ) : (
                        ""
                      )}
                      　已用 {price(f.used)}
                    </small>
                    {!!f.remaining && (
                      <Button onClick={() => pick(f)}>
                        {!manage
                          ? "试算"
                          : f.sourceId
                          ? "选择新单"
                          : "选择订单"}
                      </Button>
                    )}
                  </div>
                </article>
              ))}
            </>
          )}
        </>
      )}
    </>
  );
}
export function DailyPool({
  summary: s,
  manage,
  show,
}: {
  summary: Summary;
  manage: boolean;
  show: () => void;
}) {
  return (
    <div className="pool-overview">
      <div className="pool-line">
        <strong>收款资金池 · 已核验流水 {price(s.allocated)}</strong>
        <Button onClick={show}>查看资金{manage ? "与核销" : "去向"}</Button>
      </div>
      <details>
        <summary>查看未配对金额和分类</summary>
        <small>
          流水待认领 <Difference value={s.more} />
          　系统待核实 <Difference value={-s.less} />
          。其中可能有同一笔钱，仍需核实。
        </small>
        {!!s.breakdown.length && (
          <div className="pool-buckets">
            {s.breakdown.map((b) => (
              <span key={b.label + Math.sign(b.cents)}>
                {b.label} · {b.count} 笔 <Difference value={b.cents} />
              </span>
            ))}
          </div>
        )}
      </details>
      {!!s.refundWarnings && (
        <Alert
          type="warning"
          message={s.refundWarnings + " 组退款需复核，相关原款暂停分配"}
        />
      )}
      {!!s.refunds?.length && (
        <details>
          <summary>
            退款去向 · {s.refunds.length} 组　当日差额调整{" "}
            <Difference value={-(s.refundEffect || 0)} />
          </summary>
          <small>退款归回原收款日。同日退款不改变日差，原始账单保留。</small>
          {s.refunds.map((t) => (
            <RefundInfo key={t.payment.key} trace={t} />
          ))}
        </details>
      )}
      {!!s.stale && (
        <Alert
          type="warning"
          message="原记录或退款有变化，请复核相关核验依据"
        />
      )}
    </div>
  );
}
export default function Pool({
  open,
  close,
  ...props
}: Props & { open: boolean; close: () => void }) {
  const [day, setDay] = useState(props.day),
    [busy, lock] = useState(false);
  return (
    <>
      <Drawer
        open={open}
        width="min(100vw, 570px)"
        title={"收款资金池 · 目标日 " + props.day}
        onClose={() => !busy && close()}
        closable={!busy}
      >
        {open && (
          <div className="pool-book">
            <div className="pool-line">
              原收款日
              <DatePicker
                value={dayjs(day)}
                disabled={busy}
                inputReadOnly
                allowClear={false}
                disabledDate={(v) => v.format("YYYY-MM-DD") > today()}
                onChange={(v) => v && setDay(v.format("YYYY-MM-DD"))}
              />
            </div>
            <PoolBook
              key={day}
              {...props}
              seed={day === props.day ? props.seed : undefined}
              sourceDay={day}
              busy={busy}
              lock={lock}
            />
          </div>
        )}
      </Drawer>
    </>
  );
}
