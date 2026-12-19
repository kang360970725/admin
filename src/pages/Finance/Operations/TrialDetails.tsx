import { Button, Empty, Input, Popconfirm, Space, Tag } from "antd";
import { useState } from "react";
import { Difference, PreviousUnpaid, type Previous } from "./Difference";
import { money } from "./shared";
import "./trial.less";

type Bill = {
  time: string;
  refs: string[];
  cents: number;
  adjacent?: {
    serial: string;
    time: string;
    cents: number;
    orderId?: number;
  }[];
};
type Entry = {
  orderId?: number;
  serial: string;
  staff: string;
  time: string;
  cents: number;
  kind?: string;
  orderStatus?: string;
  assignedAt?: string;
  status?: string;
  channelLabel?: string;
  refundStatus?: string;
  installments?: { count: number; total: number };
  refs?: string[];
};
type Group = {
  cents: number;
  difference: number;
  bills: Bill[];
  receipts: (Entry & {
    nearest: number;
    reason: string;
    count: number;
    delay: number | null;
  })[];
  context: Entry[];
};
type Pair = {
  bill: Bill;
  receipt: Entry;
  difference: number;
  basis?: "dispatch" | "payment";
  at?: string;
  delay?: number;
  ambiguous?: boolean;
};
export type TrialResult = {
  confirmation?: string;
  previous?: Previous;
  day: string;
  count: number;
  net: number;
  trial: {
    systemNet: number;
    systemCount: number;
    difference: number;
    matched: number;
    candidates: number;
  };
  details: {
    amounts: Group[];
    confirmed: Pair[];
    offsets?: Pair[];
  };
};
const kinds: Record<string, string> = {
  INITIAL: "已收首款",
  SUPPLEMENT: "已收补款",
  RECHARGE: "会员充值",
  REFUND: "已退款",
};
const stages: Record<string, string> = {
  WAIT_PAYMENT: "待支付",
  WAIT_ASSIGN: "待派单",
  WAIT_ACCEPT: "待接单",
  ACCEPTED: "已接单",
  ARCHIVED: "已存单",
  CANCELLED: "已取消",
  COMPLETED_PENDING_CONFIRM: "待确认结单",
  COMPLETED: "已结单",
  WAIT_REVIEW: "待审核",
  REVIEWED: "已审核",
  WAIT_AFTERSALE: "待售后",
  AFTERSALE_DONE: "售后完成",
  REFUNDED: "已退款",
};
const plain = (n: number) => (n / 100).toFixed(2);
export default function TrialDetails({
  result,
  canOpen,
  exit,
  save,
  busy,
}: {
  save: () => Promise<void>;
  busy: boolean;
  result: TrialResult;
  canOpen: boolean;
  exit: () => void;
}) {
  const {
    details: { amounts, confirmed, offsets = [] },
    trial,
  } = result;
  const [q, setQ] = useState("");
  const [tab, setTab] = useState(
    amounts.some((g) => g.receipts.length || g.bills.length) ||
      confirmed.some((p) => p.difference)
      ? "gap"
      : offsets.length
      ? "offset"
      : "all"
  );
  const key = q.trim().toLowerCase().replace(/[,，]/g, "");
  const includes = (values: unknown[]) =>
    values.join(" ").toLowerCase().includes(key);
  const findEntry = (r: Entry) => [
    r.serial,
    r.staff,
    r.kind,
    r.channelLabel,
    r.installments && plain(r.installments.total),
    plain(r.cents),
    ...(r.refs || []),
  ];
  const groups = amounts.filter((g) =>
    includes([
      plain(g.cents),
      plain(g.difference),
      ...g.bills.flatMap((b) => [
        ...b.refs,
        ...(b.adjacent || []).map((a) => a.serial),
      ]),
      ...g.receipts.flatMap(findEntry),
      ...g.context.flatMap(findEntry),
    ])
  );
  const provisional = offsets.filter((p) =>
    includes([...p.bill.refs, ...findEntry(p.receipt), plain(p.bill.cents)])
  );
  const pairs = confirmed.filter((p) =>
    includes([...p.bill.refs, ...findEntry(p.receipt), plain(p.bill.cents)])
  );
  const gap = groups.filter((g) => g.bills.length || g.receipts.length);
  const mismatches = pairs.filter((p) => p.difference !== 0);
  const options = [
    ["gap", "未抵消组", gap.length + mismatches.length],
    ["offset", "时间试配", provisional.length],
    ["paid", "已收待核", groups.reduce((n, g) => n + g.receipts.length, 0)],
    ["context", "待收与免单", groups.reduce((n, g) => n + g.context.length, 0)],
    [
      "all",
      "全部流水",
      groups.reduce((n, g) => n + g.bills.length, 0) +
        pairs.length +
        provisional.length,
    ],
  ] as const;
  const shown =
    tab === "offset"
      ? []
      : tab === "gap"
      ? gap
      : groups.filter((g) =>
          tab === "paid"
            ? g.receipts.length
            : tab === "context"
            ? g.context.length
            : g.bills.length
        );
  const linked =
    tab === "gap"
      ? mismatches
      : tab === "all"
      ? [...pairs, ...provisional]
      : tab === "offset"
      ? provisional
      : [];
  const link = (r: { orderId?: number; serial: string }) =>
    canOpen && r.orderId ? (
      <a
        href={"/orders/" + r.orderId}
        target="_blank"
        rel="noopener noreferrer"
      >
        {r.serial} ↗
      </a>
    ) : (
      <b>{r.serial}</b>
    );
  const entry = (r: Entry) => (
    <>
      <div>
        {link(r)} · {kinds[r.kind || ""] || r.kind} · ¥{money(r.cents)}
      </div>
      {r.installments && (
        <div>
          同单当日收款 {r.installments.count} 笔，共 ¥
          {money(r.installments.total)}（未扣退款）
        </div>
      )}
      <div className="trial-note">
        {[
          r.time.slice(11),
          r.assignedAt && "派单 " + r.assignedAt,
          r.staff,
          r.channelLabel,
          stages[r.orderStatus || r.status || ""],
          r.refundStatus === "MANUAL_REQUIRED"
            ? "待人工退款"
            : r.refundStatus === "SUCCESS" && r.kind !== "REFUND"
            ? "订单有退款"
            : "",
        ]
          .filter(Boolean)
          .join(" · ")}
      </div>
    </>
  );
  const bill = (b: Bill) => (
    <div className="trial-line">
      {b.time.slice(11)} · ¥{money(b.cents)}
      <div className="trial-note">{b.refs.join(" / ")}</div>
      {b.adjacent?.map((a, i) => (
        <div key={i}>
          跨日线索 {link(a)} · {a.time} · ¥{money(a.cents)}
        </div>
      ))}
    </div>
  );
  return (
    <div className="sqb-trial">
      <section>
        <header>
          <h2>
            {result.day}　收钱吧试算 <Tag color="purple">未入账</Tag>
          </h2>
          <Space wrap>
            <Button disabled={busy} onClick={exit}>
              退出试算
            </Button>
            {result.confirmation && (
              <Popconfirm
                title={
                  "保存 " +
                  result.day +
                  " 的 " +
                  result.count +
                  " 笔收钱吧流水？"
                }
                description="重新核验后保存流水和日账，保留差额供人工核查。不会修改订单、钱包和结算。"
                okText="确认保存"
                cancelText="取消"
                onConfirm={save}
              >
                <Button loading={busy} type="primary">
                  保存账单并核对
                </Button>
              </Popconfirm>
            )}
          </Space>
        </header>
        <div className="trial-totals">
          <div>
            账单减系统
            <b>
              <Difference value={trial.difference} />
            </b>
          </div>
          <div>
            收钱吧 · {result.count} 笔<b>¥{money(result.net)}</b>
          </div>
          <div>
            系统 · {trial.systemCount} 笔<b>¥{money(trial.systemNet)}</b>
          </div>
        </div>
        流水号匹配 {trial.matched} 笔 · 派单试配{" "}
        {offsets.filter((p) => p.basis === "dispatch").length} 笔 · 交易时间试配{" "}
        {offsets.filter((p) => p.basis === "payment").length} 笔
        <div>
          剩余系统 {amounts.reduce((n, g) => n + g.receipts.length, 0)} 笔 ·
          剩余流水 {amounts.reduce((n, g) => n + g.bills.length, 0)} 笔 ·
          流水号相同但金额不符 {confirmed.filter((p) => p.difference).length} 笔
        </div>
      </section>
      <PreviousUnpaid previous={result.previous} canOpen={canOpen} />
      <section>
        <header>
          <h2>差额追查</h2>
          <Input.Search
            allowClear
            placeholder="金额、订单号、流水号或客服"
            aria-label="搜索试算明细"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </header>
        <div className="trial-tabs">
          {options.map(([id, name, count]) => (
            <Button
              key={id}
              type={tab === id ? "primary" : "default"}
              aria-pressed={tab === id}
              onClick={() => setTab(id)}
            >
              {name} {count}
            </Button>
          ))}
        </div>
        <p>
          {tab === "context"
            ? "按当天开单时间列出，显示当前状态。免单显示赠送价值，待收显示应付金额，均不计入实收。"
            : "先核流水号，再按同日同额、前后 30 分钟一对一试配。首款优先看首次派单，再看交易时间。试配不等于已核实，保存后可按日期继续核查。"}
        </p>
        {!shown.length && !linked.length && (
          <Empty
            description={
              key
                ? "没有符合条件的分组"
                : tab === "gap"
                ? "没有未抵消记录，可复核时间试配"
                : "没有相关记录"
            }
          />
        )}
        {linked.map(
          (
            { bill: b, receipt: r, difference: d, basis, at, delay, ambiguous },
            i
          ) => (
            <article key={i}>
              <header>
                <b>
                  {basis
                    ? (basis === "dispatch" ? "首次派单" : "交易时间") +
                      "试配 · " +
                      at?.slice(11)
                    : d
                    ? "流水号一致 · 金额不符"
                    : "流水号及金额一致"}
                </b>
                {delay != null ? (
                  <span>
                    {ambiguous && <Tag color="orange">多笔候选</Tag>}相差{" "}
                    {Math.floor(Math.abs(delay) / 60)} 分 {Math.abs(delay) % 60}{" "}
                    秒
                  </span>
                ) : (
                  <b>
                    <Difference value={d} />
                  </b>
                )}
              </header>
              <div className="trial-columns">
                <div>系统{entry(r)}</div>
                <div>收钱吧{bill(b)}</div>
              </div>
            </article>
          )
        )}
        {shown.map((g) => {
          const extra = g.receipts.length - g.bills.length;
          return (
            <article key={g.cents}>
              <header>
                <h3>
                  {g.cents < 0 ? "退款" : "收款"} ¥{money(Math.abs(g.cents))}
                  　系统 {g.receipts.length} 笔 / 流水 {g.bills.length} 笔
                </h3>
                <b>
                  {extra
                    ? (extra > 0 ? "系统多 " : "流水多 ") +
                      Math.abs(extra) +
                      " 笔　"
                    : "无分组净差"}
                  {!!extra && <Difference value={g.difference} />}
                </b>
              </header>
              {(g.receipts.length > 0 || g.bills.length > 0) && (
                <div className="trial-columns">
                  <div>
                    <h3>系统记录</h3>
                    {!g.receipts.length && "没有未配对的同额记录"}
                    {g.receipts.map((r, i) => (
                      <div className="trial-line" key={i}>
                        {entry(r)}
                        <Tag color={r.count === 0 ? "red" : "orange"}>
                          {r.reason}
                        </Tag>
                        {r.delay !== null && (
                          <span>
                            最近流水 {g.bills[r.nearest].time.slice(11)} ·{" "}
                            {r.delay === 0
                              ? "同时"
                              : (r.delay > 0 ? "系统晚" : "系统早") +
                                Math.floor(Math.abs(r.delay) / 60) +
                                "分" +
                                (Math.abs(r.delay) % 60) +
                                "秒"}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                  <div>
                    <h3>收钱吧流水</h3>
                    {!g.bills.length && "没有未配对的同额流水"}
                    {g.bills.map((b, i) => (
                      <div key={i}>{bill(b)}</div>
                    ))}
                  </div>
                </div>
              )}
              {!!g.context.length && (
                <aside>
                  <h3>同额开单参考 · 不计入系统净收</h3>
                  {g.context.map((r) => (
                    <div key={r.orderId} className="trial-line">
                      {entry(r)}
                    </div>
                  ))}
                </aside>
              )}
            </article>
          );
        })}
      </section>
    </div>
  );
}
