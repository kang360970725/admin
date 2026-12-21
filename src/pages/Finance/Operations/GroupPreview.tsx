import { financePost } from "@/services/api";
import { Alert, Button, Empty, InputNumber, Select } from "antd";
import { useState } from "react";
import { Difference } from "./Difference";
import type { Book } from "./Pool";
import { RefundInfo } from "./RefundInfo";
import { money } from "./shared";

type Part = { source?: string; receiptId?: string; cents?: number };
type Result = {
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
};
const price = (n: number) => "¥" + money(n);
export default function GroupPreview({ data }: { data: Book }) {
  const [parts, set] = useState<Part[]>([{}, {}]);
  const [result, show] = useState<Result>();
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
    data.items.filter(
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
  if (!sources.length || !data.items.length)
    return <Empty description="当前日期没有可组合的净收款或目标订单" />;
  return (
    <div className="pool-plan pool-multi">
      <small>
        每行选择一笔收款和一个订单。可分笔付款、合并付款或抵用原单。本次只试算，不占用资金。
      </small>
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
            {f?.warnings?.map((w) => (
              <small key={w}>{w}</small>
            ))}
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
                  o.kind === "SUPPLEMENT" ? "补收" : "首款",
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
          只读组合试算
        </Button>
      </div>
      {error && <Alert type="error" message={error} />}
      {result && (
        <>
          {result.warnings.map((w) => (
            <Alert key={w} type="warning" message={w} />
          ))}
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
                核实付款人和原始凭证后，请回到对应流水逐笔核销。
              </>
            }
          />
        </>
      )}
    </div>
  );
}
