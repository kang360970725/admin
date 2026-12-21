import { financePost } from "@/services/api";
import {
  Alert,
  Button,
  Checkbox,
  Empty,
  Input,
  InputNumber,
  message,
  Select,
} from "antd";
import { useEffect, useRef, useState } from "react";
import { Difference } from "./Difference";
import type { Book } from "./Pool";
import { PoolNotices, type Notice } from "./PoolNotices";
import { RefundInfo } from "./RefundInfo";
import { money } from "./shared";

type Part = { source?: string; receiptId?: string; cents?: number };
type Result = {
  token?: string;
  verifyOwner?: boolean;
  requiresNoPayout?: boolean;
  before: number;
  after: number;
  sourceBefore: number;
  sourceAfter: number;
  total: number;
  items: {
    receiptId: string;
    serial: string;
    remaining: number;
    used: number;
  }[];
  funds: { ref: string; remaining: number; used: number }[];
  warnings: string[];
  notices?: Notice[];
};
const price = (n: number) => "¥" + money(n);
export type SplitSeed = {
  targets?: {
    receiptId: string;
    serial: string;
    kind: string;
    time: string;
    cents: number;
  }[];
  day: string;
  serial: string;
  time: string;
  receiptId: string;
  cents: number;
  flows: { lineKey: string; cents: number; time: string; ref: string }[];
};
// Require the entire suggestion to remain available. Never substitute a
// similar amount, another order or a related historical transaction.
export function hydrate(data: Book, s: SplitSeed): Part[] | undefined {
  if (s.targets) {
    const flow = s.flows[0];
    const fund = data.funds.find((f) => f.lineKey === flow?.lineKey);
    if (
      data.day !== s.day ||
      data.sourceDay !== s.day ||
      s.flows.length !== 1 ||
      s.targets.length < 2 ||
      new Set(s.targets.map((t) => t.receiptId)).size !== s.targets.length ||
      !fund ||
      fund.used ||
      fund.blocked ||
      fund.stale ||
      fund.paired ||
      fund.trace?.block ||
      fund.time !== flow.time ||
      fund.ref !== flow.ref ||
      fund.remaining !== flow.cents ||
      flow.cents !== s.cents ||
      s.targets.reduce((n, t) => n + t.cents, 0) !== s.cents
    )
      return;
    const targets = [...data.items, ...(data.groupItems || [])];
    if (
      !s.targets.every((t) =>
        targets.some(
          (x) =>
            x.id === t.receiptId &&
            !x.trial &&
            x.due === t.cents &&
            x.remaining === t.cents &&
            x.time === t.time &&
            x.kind === t.kind &&
            x.serial === t.serial
        )
      )
    )
      return;
    return s.targets.map((t) => ({
      receiptId: t.receiptId,
      source: flow.lineKey + "/0",
      cents: t.cents,
    }));
  }
  if (
    data.day !== s.day ||
    data.sourceDay !== s.day ||
    s.flows.length < 2 ||
    s.flows.length > 3 ||
    new Set(s.flows.map((f) => f.lineKey)).size !== s.flows.length
  )
    return;
  const t = data.items.find((i) => i.id === s.receiptId);
  if (
    !t ||
    t.trial ||
    t.serial !== s.serial ||
    t.time !== s.time ||
    t.remaining !== s.cents ||
    t.due !== s.cents
  )
    return;
  if (s.flows.reduce((sum, f) => sum + f.cents, 0) !== t.remaining) return;
  for (const part of s.flows) {
    const f = data.funds.find((x) => x.lineKey === part.lineKey);
    if (
      !f ||
      f.used ||
      f.stale ||
      f.blocked ||
      f.trace?.block ||
      f.paired ||
      f.ref !== part.ref ||
      f.time !== part.time ||
      f.remaining !== part.cents ||
      part.cents <= 0
    )
      return;
  }
  return s.flows.map((f) => ({
    source: f.lineKey + "/0",
    receiptId: t.id,
    cents: f.cents,
  }));
}
export default function GroupPreview({
  data,
  seed,
  manage,
  writing,
  onPosted,
}: {
  writing: (v: boolean) => void;
  onPosted: () => void;
  manage: boolean;
  data: Book;
  seed?: SplitSeed;
}) {
  const [initial] = useState(() => seed && hydrate(data, seed));
  const [parts, set] = useState<Part[]>(initial || [{}, {}]);
  const [original, keep] = useState(!!initial);
  const started = useRef(false);

  const [result, show] = useState<Result>();
  const [note, write] = useState("");
  const [verified, check] = useState(false),
    [owner, verify] = useState(false),
    [noPayout, retain] = useState(false);
  const reset = () => {
    write("");
    check(false);
    verify(false);
    retain(false);
  };
  const [error, fail] = useState("");
  const [busy, lock] = useState(false);
  const sources = [...data.funds, ...data.originals]
    .filter((f) => !f.blocked && f.remaining > 0)
    .map((f) => ({ ...f, key: f.lineKey + "/" + (f.sourceId || 0) }))
    .sort(
      (a, b) =>
        Number(!!b.trace) - Number(!!a.trace) ||
        Number(!!a.paired) - Number(!!b.paired)
    );
  const source = (p: Part) => sources.find((f) => f.key === p.source);
  const targets = (p: Part) =>
    [...data.items, ...(data.groupItems || [])].filter(
      (t) => !source(p)?.eligible || source(p)?.eligible?.includes(t.id)
    );
  const available = (p: Part, i: number) => {
    const f = source(p),
      t = targets(p).find((v) => v.id === p.receiptId);
    const others = parts.filter((_, j) => i !== j);
    const cash =
      (f?.remaining || 0) -
      others.reduce(
        (n, o) => n + (source(o)?.lineKey === f?.lineKey ? o.cents || 0 : 0),
        0
      );
    const due =
      (t?.remaining || 0) -
      others.reduce(
        (n, o) => n + (o.receiptId === t?.id ? o.cents || 0 : 0),
        0
      );
    return {
      f,
      t,
      cash,
      due,
      limit: Math.min(cash, due),
      repeated: others.some(
        (o) => source(o)?.lineKey === f?.lineKey && o.receiptId === t?.id
      ),
    };
  };
  function change(v: Part[]) {
    reset();
    keep(false);
    set(v);
    show(undefined);
    fail("");
  }
  function patch(i: number, v: Part) {
    const p = { ...parts[i], ...v };
    if (!targets(p).some((o) => o.id === p.receiptId)) p.receiptId = undefined;
    if (!("cents" in v))
      p.cents = Math.max(0, available(p, i).limit) || undefined;
    change(parts.map((o, j) => (j === i ? p : o)));
  }
  const valid = parts.every((p, i) => {
    const { f, t, limit, repeated } = available(p, i);
    return f && t && !repeated && !!p.cents && p.cents > 0 && p.cents <= limit;
  });
  async function preview() {
    if (!valid || busy) return;
    reset();
    lock(true);
    fail("");
    show(undefined);
    try {
      show(
        await financePost<Result>("sqb/pool-group-preview", {
          day: data.day,
          sourceDay: data.sourceDay,
          parts: parts.map((p) => ({
            lineKey: source(p)!.lineKey,
            sourceId: source(p)!.sourceId,
            receiptId: p.receiptId,
            cents: p.cents,
          })),
        })
      );
    } catch (e: any) {
      fail(
        e?.response?.data?.message ||
          e?.data?.message ||
          "组合试算失败，请核对可用余额和订单状态。"
      );
    } finally {
      lock(false);
    }
  }
  const canPost =
    manage &&
    valid &&
    !!result?.token &&
    verified &&
    !!note.trim() &&
    (!result.verifyOwner || owner) &&
    (!result.requiresNoPayout || noPayout);
  async function submit() {
    if (!canPost || busy || !result) return;
    lock(true);
    writing(true);
    try {
      const posted = await financePost<{ success: boolean }>(
        "sqb/pool-group-confirm",
        {
          day: data.day,
          sourceDay: data.sourceDay,
          parts: parts.map((p) => ({
            lineKey: source(p)!.lineKey,
            sourceId: source(p)!.sourceId,
            receiptId: p.receiptId,
            cents: p.cents,
          })),
          token: result.token,
          references: result.funds.map((f) => f.ref),
          confirmed: verified,
          verifiedPayer: owner,
          noPayout,
          note: note.trim(),
        }
      );
      if (!posted?.success) throw new Error();
      message.success("整组已核销，可在核销记录查看");
      onPosted();
    } catch (e: any) {
      reset();
      show(undefined);
      fail(
        e?.response?.data?.message ||
          e?.data?.message ||
          "请刷新核销记录确认是否已入账，再重新试算。"
      );
    } finally {
      writing(false);
      lock(false);
    }
  }
  useEffect(() => {
    if (initial && valid && !started.current) {
      started.current = true;
      void preview();
    }
  }, [initial, valid]);
  if (seed && !initial)
    return (
      <Alert
        type="warning"
        message={
          seed.targets
            ? "合付方案已变化，未带入试算"
            : "分笔方案已变化，未带入试算"
        }
        description="请关闭资金池，重新核对当天账单。流水或订单可能已被分配、退款或进入补收流程。"
      />
    );
  if (!sources.length || (!data.items.length && !data.groupItems?.length))
    return <Empty description="当前日期没有可组合的净收款或目标订单" />;
  const outcome = (
    <>
      {error && <Alert type="error" message={error} />}
      {result && (
        <>
          <PoolNotices item={result} />

          <Alert
            type="info"
            message={"试算合计 " + price(result.total) + " · 未核销"}
            description={
              <>
                {result.items.map((t) => (
                  <div key={t.receiptId}>
                    {t.serial} 分配 {price(t.used)}，还差 {price(t.remaining)}
                  </div>
                ))}
                {result.funds.map((f) => (
                  <div key={f.ref}>
                    流水尾号 {f.ref.slice(-6)} 使用 {price(f.used)}，剩{" "}
                    {price(f.remaining)}
                  </div>
                ))}
                <div>
                  目标日待查 <Difference value={result.before} /> →{" "}
                  <Difference value={result.after} />
                </div>
                {data.day !== data.sourceDay && (
                  <div>
                    收款日待查 <Difference value={result.sourceBefore} /> →{" "}
                    <Difference value={result.sourceAfter} />
                  </div>
                )}
                {manage
                  ? result.token
                    ? "金额已配齐，请核实每一笔凭证后再确认。"
                    : "当前仅供试算。整组核销需用完所选流水并核清各笔收款。"
                  : "当前仅可试算，需由有核销权限的人员核实凭证后处理。"}
              </>
            }
          />
        </>
      )}
    </>
  );
  return (
    <div className="pool-plan pool-multi">
      {original && seed && (
        <div className="pool-seed">
          <strong>{seed.serial} · 付款人待核实</strong>
          <div>
            {(seed.targets || seed.flows)
              .map((f) => price(f.cents))
              .join(" + ")}{" "}
            = {price(seed.cents)}
          </div>
          <small>
            {busy
              ? "正在核对最新可用金额…"
              : "请核实付款人和两侧凭证，试算不占用资金。"}
          </small>
        </div>
      )}
      {original && outcome}
      {!original && (
        <small>
          每行选择一笔流水和一条收款记录。试算不占用资金，全部配齐后才可人工核销。
        </small>
      )}
      {parts.map((p, i) => {
        const { f, t, cash, due, limit, repeated } = available(p, i);
        return (
          <article key={i}>
            <div className="pool-line">
              <strong>分配 {i + 1}</strong>
              {parts.length > 2 && (
                <Button
                  type="link"
                  disabled={busy}
                  onClick={() => change(parts.filter((_, j) => j !== i))}
                >
                  移除
                </Button>
              )}
            </div>
            <Select
              showSearch
              optionFilterProp="label"
              aria-label={"收款 " + (i + 1)}
              placeholder="搜原金额、可用金额、流水号或存单"
              value={p.source}
              disabled={busy}
              onChange={(source) => patch(i, { source })}
              options={sources.map((s) => ({
                value: s.key,
                label: [
                  price(s.remaining),
                  s.mode || s.time.slice(11),
                  s.trace ? "原收 " + price(s.face) : "",
                  s.serial,
                  s.ref,
                  s.paired ? "已配 " + s.paired : "",
                ].join(" "),
              }))}
            />
            {f?.trace && <RefundInfo trace={f.trace} />}
            {f && !result && <PoolNotices item={f} />}
            <Select
              showSearch
              optionFilterProp="label"
              aria-label={"订单 " + (i + 1)}
              placeholder="搜订单号、待核销金额或经手人"
              value={p.receiptId}
              disabled={busy}
              onChange={(receiptId) => patch(i, { receiptId })}
              options={targets(p).map((o) => ({
                value: o.id,
                label: [
                  o.serial,
                  o.kind === "RECHARGE"
                    ? "充值"
                    : o.kind === "SUPPLEMENT"
                    ? "补收"
                    : "首款",
                  o.time.slice(11),
                  price(o.remaining),
                  o.staff,
                  o.trial ? "已有试配" : "",
                ].join(" "),
              }))}
            />
            {f && t && (
              <>
                <small>
                  扣除其他行后，收款可用 {price(cash)} · 订单待核销 {price(due)}
                </small>
                <InputNumber
                  aria-label={"分配金额 " + (i + 1)}
                  placeholder="分配金额（元）"
                  min={0}
                  precision={2}
                  disabled={busy}
                  value={p.cents == null ? null : p.cents / 100}
                  onChange={(v) =>
                    patch(i, {
                      cents: v == null ? undefined : Math.round(v * 100),
                    })
                  }
                />
                {repeated ? (
                  <Alert type="warning" message="同一收款与订单请合为一行" />
                ) : (
                  (!limit || limit < 0 || (p.cents || 0) > limit) && (
                    <Alert
                      type="warning"
                      message="累计分配超出可用金额，请调整各行金额"
                    />
                  )
                )}
              </>
            )}
          </article>
        );
      })}
      <div className="pool-line">
        <Button
          disabled={busy || parts.length >= 30}
          onClick={() => change([...parts, {}])}
        >
          再加一行
        </Button>
        <Button
          type="primary"
          loading={busy}
          disabled={!valid}
          onClick={preview}
        >
          {original && result ? "重新试算" : "只读组合试算"}
        </Button>
      </div>
      {!original && outcome}
      {result?.token && manage && (
        <section className="pool-authorize">
          <strong>核实后整组核销 · {price(result.total)}</strong>
          <small>
            仅登记对账关系，不会发起收款、充值、退款或改动订单。整组同时生效，撤销也按整组处理。
          </small>
          {result.funds.map((f) => (
            <div key={f.ref}>
              流水 {f.ref} · {price(f.used)}
            </div>
          ))}
          <Input.TextArea
            aria-label="整组核销依据"
            placeholder="填写凭证来源、付款人和每笔款项用途"
            maxLength={120}
            value={note}
            disabled={busy}
            onChange={(e) => write(e.target.value)}
          />
          {result.verifyOwner && (
            <Checkbox
              disabled={busy}
              checked={owner}
              onChange={(e) => verify(e.target.checked)}
            >
              已逐笔核实付款人及订单或充值会员的归属，代付已有凭证
            </Checkbox>
          )}
          {result.requiresNoPayout && (
            <Checkbox
              disabled={busy}
              checked={noPayout}
              onChange={(e) => retain(e.target.checked)}
            >
              已核实原款未退给客户，可用于本组抵用
            </Checkbox>
          )}
          <Checkbox
            disabled={busy}
            checked={verified}
            onChange={(e) => check(e.target.checked)}
          >
            已核实完整流水号、退款净额及全部收款凭证
          </Checkbox>
          <Button type="primary" disabled={!canPost || busy} onClick={submit}>
            确认整组核销 {price(result.total)}
          </Button>
        </section>
      )}
    </div>
  );
}
