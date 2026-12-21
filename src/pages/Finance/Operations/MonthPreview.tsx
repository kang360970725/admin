import { financePost } from "@/services/api";
import { Alert, Button, DatePicker, Drawer, Space, Tag } from "antd";
import dayjs from "dayjs";
import { useRef, useState } from "react";
import { OrderLink } from "./Checklist";
import { Difference } from "./Difference";
import "./month.less";
import { money, today } from "./shared";

type Item = { time: string; cents: number; role: string };
type Day = {
  day: string;
  net: number | null;
  system: number;
  gross: number;
  refund: number;
  difference: number | null;
  source: "missing" | "preview" | "saved";
  count: number;
  systemCount: number;
  tasks: {
    title: string;
    reason: string[];
    next: string;
    difference: number;
    orders: (Item & {
      serial: string;
      id?: number;
      staff: string;
      project?: string;
      channel: string;
    })[];
    flows: (Item & { ref: string })[];
  }[];
  pairs: {
    serial: string;
    id?: number;
    time: string;
    at: string;
    ref: string;
    cents: number;
    billCents: number;
    status: string;
    basis: string;
  }[];
};
type Report = {
  month: string;
  mode: "preview";
  covered: number;
  short: number;
  extra: number;
  net: number;
  system: number;
  days: Day[];
  fetched: number;
};
function DayDetails({ d, canOpen }: { d: Day; canOpen: boolean }) {
  const gaps = d.tasks.filter((t) => t.difference !== 0);
  const same = d.tasks.filter((t) => !t.difference);
  const list = (tasks: Day["tasks"]) =>
    tasks.map((t, i) => (
      <article key={i}>
        <header>
          <strong>{t.title}</strong>
          <b>
            <Difference value={t.difference} />
          </b>
        </header>
        {t.orders.map((o, n) => (
          <div key={n}>
            <span>
              {o.role} ·{" "}
              <OrderLink id={o.id} serial={o.serial} canOpen={canOpen} /> ·{" "}
              {o.channel}{" "}
              {o.project} {o.staff} · {o.time.slice(5)}
            </span>
            <b>¥{money(o.cents)}</b>
          </div>
        ))}
        {t.flows.map((f, n) => (
          <div key={n}>
            <span>
              {f.role} · 收钱吧 {f.ref} · {f.time.slice(5)}
            </span>
            <b>¥{money(f.cents)}</b>
          </div>
        ))}
        {t.reason.map((s, n) => (
          <p key={n}>{s}</p>
        ))}
        <strong>{t.next}</strong>
      </article>
    ));
  return (
    <section key={d.day} className="month-drill">
      <header>
        <strong>{d.day} · 原始差额</strong>
        <b>
          <Difference value={d.difference} />
        </b>
      </header>
      {d.net === null ? (
        <p>没有有效收钱吧明细。请查门店营业记录和原始账单，暂不计入汇总。</p>
      ) : (
        <>
          <p>
            收钱吧 {d.count} 笔，收 ¥{money(d.gross)}，退 ¥{money(d.refund)}
            ，净收 ¥{money(d.net)}。系统 {d.systemCount} 笔，净收 ¥
            {money(d.system)}。
          </p>
          {gaps.length > 0 ? (
            <>
              <h4>影响差额 · {gaps.length} 组</h4>
              {list(gaps)}
            </>
          ) : (
            <p>当天净额一致，仍需核实疑似组合与同额试配。</p>
          )}
          {same.length > 0 && (
            <details>
              <summary>金额吻合待核实 · {same.length} 组</summary>
              {list(same)}
            </details>
          )}
          {!!d.pairs.length && (
            <details>
              <summary>逐笔对应 · {d.pairs.length} 组（含试配）</summary>
              {d.pairs.map((p, i) => (
                <article key={i}>
                  <header>
                    <OrderLink
                      id={p.id}
                      serial={p.serial}
                      canOpen={canOpen}
                    />
                    <strong>
                      {p.status === "amount"
                        ? "金额不符"
                        : p.status === "ambiguous"
                        ? "同额多候选"
                        : p.basis === "dispatch"
                        ? "按派单时间试配"
                        : p.basis === "payment"
                        ? "按收款时间试配"
                        : "流水号一致"}
                    </strong>
                  </header>
                  <div>
                    <span>系统 {p.time.slice(11)}</span>
                    <b>¥{money(p.cents)}</b>
                  </div>
                  <div>
                    <span>
                      收钱吧 {p.ref} · {p.at.slice(11)}
                    </span>
                    <b>¥{money(p.billCents)}</b>
                  </div>
                </article>
              ))}
            </details>
          )}
        </>
      )}
    </section>
  );
}

export default function MonthPreview({
  day,
  busy,
  canOpen,
}: {
  day: string;
  busy: boolean;
  canOpen: boolean;
}) {
  const [open, show] = useState(false);
  const [month, setMonth] = useState(day.slice(0, 7));
  const [loading, load] = useState(false);
  const [error, fail] = useState("");
  const [result, set] = useState<Report>();
  const [selected, select] = useState("");
  const lock = useRef(false);
  const run = async () => {
    if (lock.current || busy) return;
    lock.current = true;
    load(true);
    fail("");
    set(undefined);
    select("");
    try {
      const r = await financePost<Report>("sqb/month-preview", { month });
      if (r.mode !== "preview" || r.month !== month || !r.days?.length)
        throw Error("没有收到该月试算结果，请检查服务版本");
      set(r);
    } catch (e: any) {
      fail(
        e?.response?.data?.message ||
          e?.data?.message ||
          e?.message ||
          "采集失败，请检查采集服务版本及运行日志。"
      );
    } finally {
      lock.current = false;
      load(false);
    }
  };
  const focus = result?.days.find((d) => d.day === selected);
  const last = dayjs(today()).subtract(
    new Date(Date.now() + 28800000).getUTCHours() < 15 ? 2 : 1,
    "day"
  );
  const ordered = result?.days
    .slice()
    .sort(
      (a, b) =>
        Math.abs(b.difference ?? 0) - Math.abs(a.difference ?? 0) ||
        a.day.localeCompare(b.day)
    );
  return (
    <>
      <Button
        disabled={busy}
        onClick={() => {
          if (!result && !loading) setMonth(day.slice(0, 7));
          show(true);
        }}
      >
        {loading ? "月度试算中" : "历史月度试算"}
      </Button>
      <Drawer
        title="历史月度试算"
        width="min(860px, 100vw)"
        open={open}
        onClose={() => show(false)}
      >
        <div className="sqb-month">
          {focus ? (
            <>
              <Button onClick={() => select("")}>返回逐日清单</Button>
              <DayDetails d={focus} canOpen={canOpen} />
            </>
          ) : (
            <>
              <Space wrap>
                <DatePicker
                  picker="month"
                  value={dayjs(month + "-01")}
                  inputReadOnly
                  allowClear={false}
                  disabled={loading}
                  disabledDate={(v) =>
                    v.format("YYYY-MM") > last.format("YYYY-MM")
                  }
                  onChange={(v) => {
                    if (v) {
                      setMonth(v.format("YYYY-MM"));
                      fail("");
                      set(undefined);
                    }
                  }}
                />
                <Button
                  type="primary"
                  disabled={busy || month > last.format("YYYY-MM")}
                  loading={loading}
                  onClick={run}
                >
                  {result ? "重新试算" : "按月抓取并试算"}
                </Button>
                <Tag color="purple">只读 · 不入账</Tag>
              </Space>
              <p>
                只查所选月，最晚至北京时间 {last.format("YYYY-MM-DD")}
                。已有明细直接复用，缺失日期自动采集。试算不保存、不核销。
              </p>
              {error && <Alert type="error" message={error} />}
              {loading && (
                <p role="status">
                  正在校验收钱吧流水并逐日核对订单，可先关闭面板。
                </p>
              )}
              {result && (
                <>
                  <div className="month-stats">
                    <div>
                      收钱吧净收<b>¥{money(result.net)}</b>
                    </div>
                    <div>
                      系统净收<b>¥{money(result.system)}</b>
                    </div>
                    <div>
                      少收日合计
                      <b>
                        <Difference value={result.short} />
                      </b>
                    </div>
                    <div>
                      多收日合计
                      <b>
                        <Difference value={result.extra} />
                      </b>
                    </div>
                  </div>
                  <p>
                    已核对 {result.covered} / {result.days.length} 天 · 新抓取{" "}
                    {result.fetched}{" "}
                    段。差额按收钱吧净收减系统净收计算，不含已做的人工核销与日结调整。跨日线索仅供核查。
                  </p>
                  {result.covered !== result.days.length && (
                    <Alert
                      type="warning"
                      message="缺明细的日期不计入两侧合计，请单独核实。"
                    />
                  )}
                  <h4>按差额从大到小查看</h4>
                  {ordered?.map((d) => (
                    <button
                      type="button"
                      className="month-day"
                      key={d.day}
                      onClick={() => select(d.day)}
                    >
                      <span>
                        <b>{d.day.slice(5)}</b>
                        <small>
                          {d.source === "missing"
                            ? "缺明细"
                            : d.source === "saved"
                            ? "已保存"
                            : "临时试算"}
                        </small>
                      </span>
                      <span>
                        <small>收钱吧</small>
                        {d.net === null ? "—" : "¥" + money(d.net)}
                      </span>
                      <span>
                        <small>系统</small>¥{money(d.system)}
                      </span>
                      <span>
                        <b>
                          <Difference value={d.difference} />
                        </b>
                        <small>
                          {d.net === null
                            ? "需核查"
                            : d.difference
                            ? "查差额"
                            : d.tasks.length ||
                              d.pairs.some((p) => p.status !== "matched")
                            ? "同额待核"
                            : "净额一致"}{" "}
                          ›
                        </small>
                      </span>
                    </button>
                  ))}
                </>
              )}
            </>
          )}
        </div>
      </Drawer>
    </>
  );
}
