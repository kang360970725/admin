import { financePost } from "@/services/api";
import { SearchOutlined } from "@ant-design/icons";
import {
  Alert,
  Button,
  Checkbox,
  Empty,
  Input,
  Modal,
  Select,
  Tag,
  message,
} from "antd";
import { useRef, useState } from "react";
import Checklist, { type Task } from "./Checklist";
import { Difference } from "./Difference";
import type { SplitSeed } from "./GroupPreview";
import { DailyPool } from "./Pool";
import type { Row } from "./Statement";
import "./analysis.less";
import { money, useFinance } from "./shared";

const names = {
  exchange: "换单抵用",
  delayed: "同额，时间有出入",
  combine: "同客户合付",
  overpay: "疑似多付",
  different: "跨客户或身份待核",
  split: "分笔付款",
  short: "疑似部分收款",
  duplicate: "重复收款预警",
  later: "跨日补款",
  unpaired: "待查归属",
  contested: "同额待核",
};
type Order = {
  channelLabel?: string;
  id: string;
  orderId?: number;
  serial: string;
  staff: string;
  time: string;
  cents: number;
  project?: string;
  opened?: string;
  assigned?: string;
  kind: string;
};
type Flow = { key: string; refs: string[]; time: string; cents: number };
type Card = {
  split?: SplitSeed;
  id: string;
  kind: keyof typeof names;
  orders: Order[];
  bills: Flow[];
  related: Order[];
  relatedBills: Flow[];
  difference: number;
  reason: string;
  next: string;
  confirmable: boolean;
  conflict: boolean;
  exchange?: {
    refund: Order;
    state: "SUCCESS" | "MANUAL_REQUIRED";
    included: boolean;
    priorRefundDay?: string;
    historyDay?: string;
    missingStatement?: boolean;
    block?: string;
    evidence: string;
    original?: Order;
    payment?: Flow;
  };
};
type Result = {
  checklist?: Task[];
  day: string;
  difference: number;
  negative: number;
  positive: number;
  cards: Card[];
  plan: string[];
};
export type DailyCheck = {
  status: "balanced" | "pending" | "difference" | "incomplete";
  systemGross: number;
  systemRefund: number;
  grossGap: number;
  refundGap: number;
  netGap: number;
};
type Props = {
  check?: DailyCheck;
  day: string;
  manage: boolean;
  cash: number;
  system: number;
  explained: number;
  pool?: import("./Pool").Summary;
  openPool: (seed?: SplitSeed) => void;
  rows: Row[];
  duplicateAdjustment: number;
  exchangeAdjustment: number;
  canOpen: boolean;
  refresh: () => void;
  importHistory: (day: string, serial: string) => void;
  inspect: (day: string, query: string) => void;
  follow: (key: string, cardId?: string, peerId?: string) => void;
  merge: () => void;
};
const sum = (arr: { cents: number }[]) => arr.reduce((n, x) => n + x.cents, 0);
const filters = ["全部", "换单抵用", "重点排查", "疑似匹配", "同额待核"];
const category = (c: Card) =>
  c.kind === "exchange"
    ? names.exchange
    : c.kind === "contested"
    ? "同额待核"
    : c.kind === "duplicate" || c.difference !== 0
    ? "重点排查"
    : "疑似匹配";
const refundLabel = (x: NonNullable<Card["exchange"]>) =>
  x.state === "SUCCESS" ? "系统显示退款成功" : "退款待人工处理";
const exchangeFirst = (a: Card, b: Card) =>
  Number(b.kind === "exchange") - Number(a.kind === "exchange");
function historyAction(
  x: Card["exchange"],
  {
    manage,
    importHistory,
    inspect,
  }: Pick<Props, "manage" | "importHistory" | "inspect">
) {
  if (!x?.historyDay || !x.block) return null;
  const date = x.historyDay;
  const serial = x.refund.serial;
  if (x.missingStatement) {
    return manage ? (
      <Button
        size="small"
        type="primary"
        onClick={() => importHistory(date, serial)}
      >
        补录 {date} 账单
      </Button>
    ) : (
      <small>请财务补录 {date} 账单</small>
    );
  }
  return (
    <Button size="small" onClick={() => inspect(date, serial)}>
      查看 {date} 明细
    </Button>
  );
}
function Content({
  day,
  manage,
  canOpen,
  refresh,
  inspect,
  importHistory,
  follow,
  data,
  focus,
  openPool,
  reload,
}: Props & { data: Result; focus: string; reload: () => void }) {
  const [filter, setFilter] = useState(
      filters.includes(focus) ? focus : "全部"
    ),
    [selected, locate] = useState(filters.includes(focus) ? "" : focus),
    [query, search] = useState(""),
    [active, select] = useState<Card>(),
    [note, write] = useState(""),
    [refs, enter] = useState<string[]>([]),
    [serial, setSerial] = useState(""),
    [originalRef, setOriginalRef] = useState(""),
    [transferred, setTransferred] = useState(false),
    [busy, working] = useState(false);
  const submitting = useRef(false);
  const exchange = active?.exchange;
  const wrongSerial =
    !!serial.trim() && serial.trim() !== exchange?.refund.serial;
  const wrongOriginal =
    !!originalRef.trim() && originalRef.trim() !== exchange?.payment?.refs[0];
  const wrongTopup =
    !!refs[0]?.trim() && refs[0].trim() !== active?.bills[0]?.refs[0];
  const proofMismatch = wrongSerial || wrongOriginal || wrongTopup;
  const ready =
    manage &&
    active?.confirmable &&
    !!note.trim() &&
    refs.length === active.bills.length &&
    refs.every((r) => !!r.trim()) &&
    (active.kind !== "exchange" ||
      (exchange &&
        !exchange.block &&
        transferred &&
        !!serial.trim() &&
        !!originalRef.trim() &&
        refs.length <= 1 &&
        !proofMismatch));

  const cards = [...data.cards].sort(
    (a, b) =>
      exchangeFirst(a, b) ||
      Number(!data.plan.includes(a.id)) - Number(!data.plan.includes(b.id)) ||
      Number(!a.difference) - Number(!b.difference) ||
      Math.abs(b.difference) - Math.abs(a.difference)
  );
  const exchanges = cards.filter((c) => c.exchange);
  const openCheck = (c: Card) => {
    enter(c.bills.map((b) => (c.exchange ? b.refs[0] || "" : "")));
    setSerial(c.exchange?.refund.serial || "");
    setOriginalRef(c.exchange?.payment?.refs[0] || "");
    setTransferred(false);
    write("");
    select(c);
  };
  const shown = cards.filter(
    (c) =>
      (!selected || selected === c.id) &&
      (filter === "全部" || category(c) === filter) &&
      [
        names[c.kind],
        c.reason,
        ...(c.exchange
          ? [
              c.exchange.refund.serial,
              c.exchange.refund.staff,
              refundLabel(c.exchange),
              money(-c.exchange.refund.cents),
              c.exchange.evidence,
              ...(c.exchange.payment?.refs || []),
            ]
          : []),
        ...[...c.orders, ...c.related].flatMap((o) => [
          o.serial,
          o.staff,
          o.project,
          money(o.cents),
        ]),
        ...[...c.bills, ...c.relatedBills].flatMap((b) => [
          ...b.refs,
          money(b.cents),
        ]),
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase())
  );
  const order = (o: Order) => (
    <div className="sqba-entry" key={o.id}>
      <div>
        {canOpen && o.orderId ? (
          <a
            href={"/orders/" + o.orderId}
            target="_blank"
            rel="noopener noreferrer"
          >
            {o.serial} ↗
          </a>
        ) : (
          o.serial
        )}
        <small>
          {o.kind === "SUPPLEMENT" ? "补款 · " : ""}
          {o.channelLabel}　{o.project}　{o.staff} · 系统记录 {o.time.slice(5)}
          {o.assigned && " · 派单 " + o.assigned.slice(11)}
        </small>
        {o.opened && o.opened < o.time.slice(0, 10) && (
          <small>原单开立于 {o.opened}</small>
        )}
      </div>
      <b>¥{money(o.cents)}</b>
    </div>
  );
  const bill = (b: Flow) => (
    <div className="sqba-entry" key={b.key}>
      <div>
        {b.time.slice(5)}
        <small>{b.refs[0]}</small>
      </div>
      <b>¥{money(b.cents)}</b>
    </div>
  );
  const exchangeDetails = (c: Card) => {
    const x = c.exchange;
    if (!x) return null;
    const credit = -x.refund.cents;
    return (
      <div className="sqba-exchange">
        <div className="sqba-exchange-source">
          <div>
            <b>原订单　</b>
            {canOpen && x.refund.orderId ? (
              <a
                href={"/orders/" + x.refund.orderId}
                target="_blank"
                rel="noopener noreferrer"
              >
                {x.refund.serial} ↗
              </a>
            ) : (
              x.refund.serial
            )}
          </div>
          <Tag color="orange">{refundLabel(x)}</Tag>
        </div>
        <p>
          退款记录 ¥{money(credit)} · {x.refund.time} ·{" "}
          {x.priorRefundDay
            ? "已在 " + x.priorRefundDay + " 扣除，核验后两日分别标注转出和抵用"
            : x.included
            ? "已从系统净收中扣除，核验后不再重复调整"
            : "尚未从系统净收中扣除"}
        </p>
        {x.original && (
          <small>
            原单收款 ¥{money(x.original.cents)} · {x.original.time} ·{" "}
            {x.original.staff}
          </small>
        )}
        {x.payment && (
          <>
            <small>原付款流水 · 请核对同额付款是否属于原单</small>
            {bill(x.payment)}
          </>
        )}
        <div className="sqba-pair">
          <div>
            <small>新订单</small>
            {c.orders.map(order)}
          </div>
          <div>
            <small>
              {c.bills.length ? "收钱吧补差流水" : "等额换单，无需补差"}
            </small>
            {c.bills.map(bill)}
          </div>
        </div>
        <div className="sqba-related">
          <b>
            疑似原款抵用 ¥{money(credit)}
            {c.bills.length ? " ＋ 补差 ¥" + money(sum(c.bills)) : ""} ＝ 新单 ¥
            {money(sum(c.orders))}
          </b>
          <p>{x.evidence}</p>
          <span>
            {x.block ||
              "请核实原款是否实际退回。客户若已收到退款，不能抵用。系统不会自动抵消。"}
          </span>
        </div>
      </div>
    );
  };
  async function confirm() {
    if (!active || !ready || submitting.current) return;
    submitting.current = true;
    working(true);
    try {
      await financePost("sqb/confirm-group", {
        day,
        id: active.id,
        note: note.trim(),
        references: refs.map((r) => r.trim()),
        ...(exchange
          ? {
              originalSerial: serial.trim(),
              originalReference: originalRef.trim(),
              transferConfirmed: transferred,
            }
          : {}),
      });
      message.success(
        exchange
          ? "已核实换单抵用，原订单退款状态保持不变"
          : "已核验整组，原始收支保持不变"
      );
      select(undefined);
      refresh();
    } catch (e: any) {
      message.error(
        e?.response?.data?.message ||
          e?.data?.message ||
          "核验未完成，请刷新后重查"
      );
      if (e?.response?.status === 409) {
        select(undefined);
        reload();
      }
    } finally {
      submitting.current = false;
      working(false);
    }
  }
  return (
    <div className="sqb-analysis">
      <p>
        系统记录时间可能是客服确认时间。先看订单和到账金额，再核对客户付款凭证。这里只展示推测，不会自动抵消。
      </p>
      {selected && <Button onClick={() => locate("")}>返回全部线索</Button>}
      {!selected && (
        <>
          {" "}
          <div className="sqba-controls">
            <div>
              {filters
                .filter(
                  (f) => f !== names.exchange || cards.some((c) => c.exchange)
                )
                .map((f) => (
                  <Button
                    key={f}
                    type={filter === f ? "primary" : "text"}
                    onClick={() => setFilter(f)}
                  >
                    {f}{" "}
                    {
                      cards.filter((c) => f === "全部" || category(c) === f)
                        .length
                    }
                  </Button>
                ))}
            </div>
            <Input
              allowClear
              prefix={<SearchOutlined />}
              placeholder="订单号、流水号、经手人或金额"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </div>
        </>
      )}
      {!!exchanges.length && manage && (
        <div className="sqba-pick">
          <b>跨日换单</b>
          <Select
            aria-label="选择存单和新订单"
            classNames={{ popup: { root: "sqba-pick-menu" } }}
            placeholder="搜索原单号、新单号、日期或流水号"
            showSearch
            value={undefined}
            optionFilterProp="label"
            options={exchanges.map((c) => ({
              value: c.id,
              label: [
                c.exchange!.refund.serial,
                "→",
                c.orders[0]?.serial,
                c.exchange!.historyDay ||
                  c.exchange!.payment?.time.slice(0, 10) ||
                  c.exchange!.refund.time.slice(0, 10),
                "¥" + money(-c.exchange!.refund.cents),
                c.exchange!.payment?.refs[0],
                c.bills[0]?.refs[0],
                c.confirmable ? "" : "（待核实）",
              ]
                .filter(Boolean)
                .join(" · "),
            }))}
            onChange={(id) => {
              const c = exchanges.find((x) => x.id === id);
              if (!c) return;
              if (c.confirmable && !c.exchange?.block) openCheck(c);
              else {
                locate(c.id);
                setFilter("全部");
                search("");
              }
            }}
          />
          <small>
            回查前 90
            天的退单。选定后带出已保存的原付款和补差流水，请对照付款凭证确认。
          </small>
        </div>
      )}
      {!shown.length && <Empty description="暂无符合条件的线索" />}
      {shown.map((c) => (
        <article key={c.id}>
          <header>
            <div>
              <strong>{c.difference ? lead(c) : names[c.kind]}</strong>{" "}
              {c.conflict && <Tag color="orange">多组共用记录</Tag>}
            </div>
            <b>
              {c.difference !== 0 ? (
                <>
                  可能相差 <Difference value={c.difference} />
                </>
              ) : c.exchange ? (
                "已计入退款，仍需核实"
              ) : c.kind === "contested" ? (
                "同额待核"
              ) : (
                "金额相同，待核实"
              )}
            </b>
          </header>
          {c.reason !== c.exchange?.evidence && <p>{c.reason}</p>}
          {c.exchange ? (
            exchangeDetails(c)
          ) : (
            <div className="sqba-pair">
              <div>
                <small>系统收款 · ¥{money(sum(c.orders))}</small>
                {c.orders.map(order)}
                {!c.orders.length && "无对应收款"}
              </div>
              <div>
                <small>收钱吧 · ¥{money(sum(c.bills))}</small>
                {c.bills.map(bill)}
                {!c.bills.length && "未找到独立流水"}
              </div>
            </div>
          )}
          {!c.exchange && !!(c.related.length + c.relatedBills.length) && (
            <div className="sqba-related">
              <small>关联线索 · 不计入本组金额</small>
              {c.related.map(order)}
              {c.relatedBills.map(bill)}
            </div>
          )}
          <footer>
            {c.next !== c.exchange?.block && <span>{c.next}</span>}
            <div>
              <Button
                size="small"
                onClick={() =>
                  inspect(
                    c.kind === "later" && c.related.length
                      ? c.related[0].time.slice(0, 10)
                      : day,
                    c.kind === "later" && c.related.length
                      ? c.related[0].serial
                      : c.orders[0]?.serial || c.bills[0]?.refs[0] || ""
                  )
                }
              >
                定位明细
              </Button>
              {historyAction(c.exchange, { manage, importHistory, inspect })}
              {manage && c.difference !== 0 && (
                <Button
                  size="small"
                  type={c.exchange ? "default" : "primary"}
                  onClick={() =>
                    c.difference > 0 &&
                    ["combine", "overpay"].includes(c.kind) &&
                    c.bills[0]
                      ? follow(c.bills[0].key, c.id)
                      : follow(
                          c.orders[0]?.id || c.bills[0]?.key,
                          undefined,
                          c.kind === "duplicate" ? c.related[0]?.id : undefined
                        )
                  }
                >
                  {c.kind === "duplicate" ? "跟进核查 · 合并退单" : "跟进核查"}
                </Button>
              )}
              {c.split && (
                <Button size="small" onClick={() => openPool(c.split)}>
                  带入组合试算
                </Button>
              )}
              {manage && c.confirmable && !c.exchange?.block && (
                <Button
                  type="primary"
                  size="small"
                  onClick={() => openCheck(c)}
                >
                  {c.exchange
                    ? "核实换单"
                    : c.orders.length > 1 && c.bills.length === 1
                    ? "确认合并"
                    : "核验组合"}
                </Button>
              )}
            </div>
          </footer>
        </article>
      ))}
      <small>
        从未匹配的订单和流水中查找两至三笔组合。跨日补收线索取前后七天已保存的账单，换单回查前
        90 天退单，已登记的历史待办不受此范围限制。
      </small>
      <Modal
        title={
          exchange
            ? "核实换单抵用"
            : active && active.orders.length > 1
            ? "核实合并付款"
            : "人工核验组合"
        }
        open={!!active}
        onCancel={() => !busy && select(undefined)}
        okText={exchange ? "确认换单抵用" : "确认核实并抵消"}
        closable={!busy}
        cancelButtonProps={{ disabled: busy }}
        cancelText="返回"
        confirmLoading={busy}
        okButtonProps={{
          disabled: !ready,
        }}
        onOk={confirm}
        maskClosable={false}
      >
        {active && (
          <div className="sqb-analysis">
            {exchange ? (
              <>
                <Alert
                  type="warning"
                  showIcon
                  message="只登记对账结果，不改变订单退款状态。后续退款状态变化需重新核查。"
                  description="请核实原付款与退款去向，有补差时还需核对补差凭证。确认后不能单笔撤销。"
                />
                {exchangeDetails(active)}
                <div className="sqba-exchange-form">
                  <small>已带入原单号和已保存的流水号，请核实后再确认。</small>
                  <label>
                    原订单号
                    <Input
                      maxLength={128}
                      disabled={busy}
                      value={serial}
                      status={wrongSerial ? "error" : undefined}
                      placeholder="填写原订单号"
                      onChange={(e) => setSerial(e.target.value)}
                    />
                  </label>
                  <label>
                    原付款凭证
                    <Input
                      maxLength={128}
                      disabled={busy}
                      value={originalRef}
                      status={wrongOriginal ? "error" : undefined}
                      placeholder="填写原付款凭证上的完整主流水号"
                      onChange={(e) => setOriginalRef(e.target.value)}
                    />
                  </label>
                </div>
              </>
            ) : (
              <>
                <Alert
                  showIcon
                  type="warning"
                  message="请核对原始付款凭证。确认后整组退出待核查，不能单笔撤销。"
                  description={active.reason}
                />
                <p>
                  系统 {active.orders.length} 笔合计 ¥
                  {money(sum(active.orders))} · 收钱吧 {active.bills.length}{" "}
                  笔合计 ¥{money(sum(active.bills))}
                </p>
                {active.orders.map(order)}
              </>
            )}
            {active.bills.map((b, i) => (
              <div key={b.key}>
                <p>
                  {exchange && "补差凭证 · "}
                  {b.time} · ¥{money(b.cents)}
                </p>
                <Input
                  maxLength={128}
                  disabled={busy}
                  status={exchange && wrongTopup ? "error" : undefined}
                  placeholder={
                    exchange
                      ? "填写补差凭证上的完整主流水号"
                      : "请填写凭证上的完整收钱吧主流水号"
                  }
                  value={refs[i]}
                  onChange={(e) =>
                    enter(refs.map((r, k) => (k === i ? e.target.value : r)))
                  }
                />
              </div>
            ))}
            <Input.TextArea
              style={{ marginTop: 14 }}
              maxLength={160}
              rows={3}
              disabled={busy}
              placeholder="填写凭证来源和核实依据"
              value={note}
              onChange={(e) => write(e.target.value)}
            />
            {exchange && (
              <div className="sqba-exchange-form">
                {proofMismatch && (
                  <span role="alert">
                    请核对标红的订单号或流水号，确保与凭证一致。
                  </span>
                )}
                <Checkbox
                  disabled={busy}
                  checked={transferred}
                  onChange={(e) => setTransferred(e.target.checked)}
                >
                  我已核对凭证，原款 ¥{money(-exchange.refund.cents)}{" "}
                  未退回客户，已转用于这笔新订单。
                </Checkbox>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
function lead(c: Card) {
  const cash = (n: number) => "¥" + money(n);
  const paid = sum(c.bills),
    expected = sum(c.orders);
  switch (c.kind) {
    case "exchange":
      return (
        "疑似换单，原款 " +
        cash(-(c.exchange?.refund.cents || 0)) +
        (paid ? " 加补差 " + cash(paid) : "") +
        " 可付新单 " +
        cash(expected)
      );
    case "duplicate":
      return "两条 " + cash(expected) + " 的收款记录，是否收了两次？";
    case "short":
      return "系统记了 " + cash(expected) + "，相近时间只收到 " + cash(paid);
    case "overpay":
      return "订单 " + cash(expected) + "，可能对应 " + cash(paid);
    case "combine":
      return (
        "同一客户的 " +
        c.orders.length +
        " 条记录共 " +
        cash(expected) +
        "，可能对应 " +
        cash(paid)
      );
    case "later":
      return "这笔款可能在另一天到账";
    case "unpaired":
      return c.bills.length && c.orders.length
        ? "同一流水号的金额不一致"
        : c.orders.length
        ? "系统有记录，未找到对应流水"
        : "收钱吧有流水，未找到对应订单";
    default:
      return names[c.kind];
  }
}
export default function Analysis(props: Props) {
  const {
    data,
    placeholder,
    refresh: reload,
  } = useFinance<Result>("sqb/analysis", { day: props.day });
  const [focus, show] = useState<string>();
  const adjusted = !!(
    props.pool?.refundEffect ||
    props.pool?.poolEffect ||
    props.pool?.inherited ||
    props.explained ||
    props.exchangeAdjustment ||
    props.duplicateAdjustment
  );
  const raw = props.cash - props.system;
  if (!data)
    return (
      <section className="sqba-lead">
        <h2>
          {adjusted ? "剩余差额" : "当日差额"}　
          <Difference
            value={
              raw -
              (props.pool?.poolEffect || 0) -
              (props.pool?.refundEffect || 0) -
              props.explained +
              (props.exchangeAdjustment || 0) +
              (props.duplicateAdjustment || 0)
            }
          />
        </h2>
        <p>
          收钱吧净收 ¥{money(props.cash)}　系统净收 ¥{money(props.system)}
        </p>
        {placeholder}
      </section>
    );
  const plan = data.cards.filter((c) => data.plan.includes(c.id));
  const exchanges = data.cards
    .filter(
      (c): c is Card & { exchange: NonNullable<Card["exchange"]> } =>
        !!c.exchange
    )
    .sort(
      (a, b) =>
        Number(!data.plan.includes(a.id)) - Number(!data.plan.includes(b.id)) ||
        Math.abs(b.difference) - Math.abs(a.difference)
    );
  const possible = plan
    .filter((c) => !c.exchange && c.difference)
    .sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference));
  const exact = plan.filter((c) => !c.exchange && !c.difference);
  const remaining = data.negative + data.positive;
  const complete = possible.reduce((a, c) => a + c.difference, 0) === remaining;
  const disputed = data.cards.filter((c) => c.kind === "contested").length;
  const check = props.check;
  const sentence =
    check?.status === "incomplete"
      ? "账单完整性待确认"
      : check?.status === "difference" && !remaining
      ? "收款或退款有差额，待核实"
      : remaining < 0
      ? adjusted
        ? "收钱吧少于系统记录"
        : "收钱吧到账少于系统记录"
      : remaining > 0
      ? adjusted
        ? "收钱吧多于系统记录"
        : "收钱吧到账多于系统记录"
      : check?.status === "pending" ||
        data.cards.length ||
        (props.pool && !props.pool.clear)
      ? "净差为零，仍有记录待核实"
      : check?.status === "balanced"
      ? "收款与退款已平账"
      : "当日金额一致";
  return (
    <>
      <section className="sqba-lead">
        <header>
          <div>
            <small>
              {props.day} · {adjusted ? "归因后待查差额" : "当日核对结果"}
            </small>
            <h2>
              {remaining ? (
                <>
                  <Difference value={remaining} />{" "}
                  <span style={{ fontSize: 16 }}>{sentence}</span>
                </>
              ) : (
                sentence
              )}
            </h2>
          </div>
          <div className="sqba-actions">
            {props.manage && <Button onClick={props.merge}>合并付款</Button>}
            <Button
              type="primary"
              icon={<SearchOutlined />}
              onClick={() => show("")}
            >
              排查分析
            </Button>
          </div>
        </header>
        {check && (
          <table className="sqba-daily" aria-label="当日收款与退款核对">
            <thead>
              <tr>
                <th scope="col">当日</th>
                <th scope="col">收钱吧</th>
                <th scope="col">系统</th>
                <th scope="col">差额</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">收款</th>
                <td>¥{money(check.systemGross + check.grossGap)}</td>
                <td>¥{money(check.systemGross)}</td>
                <td>
                  <Difference value={check.grossGap} />
                </td>
              </tr>
              <tr>
                <th scope="row">退款</th>
                <td>¥{money(check.systemRefund + check.refundGap)}</td>
                <td>¥{money(check.systemRefund)}</td>
                <td>
                  <Difference value={check.refundGap} />
                </td>
              </tr>
              <tr>
                <th scope="row">净收</th>
                <td>¥{money(props.cash)}</td>
                <td>¥{money(props.system)}</td>
                <td>
                  <Difference value={check.netGap} />
                </td>
              </tr>
            </tbody>
          </table>
        )}
        <div className="sqba-equation">
          {!check && (
            <>
              <span>
                收钱吧实际净收 <b>¥{money(props.cash)}</b>
              </span>
              <span>
                系统记录净收 <b>¥{money(props.system)}</b>
              </span>
            </>
          )}
          {check && (
            <small>
              差额按收钱吧减系统计算。退款为正差表示实际多退，净收为扣除手续费前的金额。
            </small>
          )}
          {adjusted && (
            <>
              {!check && (
                <span>
                  原始差额 <Difference value={raw} />
                </span>
              )}
              {!!props.explained && (
                <span>
                  跨日核验调整 <Difference value={-props.explained} />
                </span>
              )}
              {!!props.pool?.refundEffect && (
                <span>
                  跨日退款归因 <Difference value={-props.pool.refundEffect} />
                </span>
              )}
              {!!props.pool?.inherited && (
                <span>
                  存单 / 换单抵用 <Difference value={props.pool.inherited} />
                </span>
              )}
              {!!props.pool &&
                !!(props.pool.poolEffect + props.pool.inherited) && (
                  <span>
                    跨日资金分配{" "}
                    <Difference
                      value={-props.pool.poolEffect - props.pool.inherited}
                    />
                  </span>
                )}
              {!!props.duplicateAdjustment && (
                <span>
                  重复派单已冲减{" "}
                  <Difference value={props.duplicateAdjustment} />
                </span>
              )}
              {!!props.exchangeAdjustment && (
                <span>
                  {props.exchangeAdjustment < 0
                    ? "已核实原款转出"
                    : "已核实换单抵用"}{" "}
                  <Difference value={props.exchangeAdjustment} />
                </span>
              )}
            </>
          )}
        </div>
        {props.pool && (
          <DailyPool
            summary={props.pool}
            manage={props.manage}
            show={() => props.openPool()}
          />
        )}
        {data.checklist && (!!data.checklist.length || !!props.rows.length) && (
          <Checklist
            tasks={data.checklist}
            day={props.day}
            remaining={remaining}
            rows={props.rows}
            openPool={props.openPool}
            riskIds={
              new Set(
                data.cards.flatMap((c) =>
                  c.kind === "duplicate"
                    ? [...c.orders, ...c.related].map((o) => o.id)
                    : c.exchange?.original
                    ? [c.exchange.original.id]
                    : []
                )
              )
            }
            canOpen={props.canOpen}
            manage={props.manage}
            inspect={props.inspect}
            follow={props.follow}
            show={show}
          />
        )}
        {!!exchanges.length && (
          <div className="sqba-exchange-lead">
            <h3>优先核实换单 · {exchanges.length} 条线索</h3>
            <p>
              请确认原款是否退回客户。换单线索可能与其他候选重叠，不会自动抵消。
            </p>
            {exchanges.slice(0, 3).map((c, i) => (
              <div key={c.id} className="sqba-line">
                <em>{i + 1}</em>
                <div>
                  <b>{lead(c)}</b>
                  <small>
                    原单 {c.exchange.refund.serial} · 新单 {c.orders[0]?.serial}
                  </small>
                  <div>
                    {refundLabel(c.exchange)} ·{" "}
                    {c.exchange.priorRefundDay
                      ? "已在 " + c.exchange.priorRefundDay + " 扣减"
                      : c.exchange.included
                      ? "系统净收已扣减"
                      : "系统净收未扣减"}
                  </div>
                  {historyAction(c.exchange, props)}
                </div>
                <b>
                  {c.difference ? (
                    <Difference value={c.difference} />
                  ) : (
                    "金额相符"
                  )}
                </b>
                <Button onClick={() => show(c.id)}>查换单</Button>
              </div>
            ))}
            {exchanges.length > 3 && (
              <Button type="link" onClick={() => show(names.exchange)}>
                查看全部换单线索
              </Button>
            )}
          </div>
        )}
        {!data.checklist?.length && !!possible.length && (
          <>
            <h3>
              {exchanges.length ? "其他需排查的" : "先查这"} {possible.length}{" "}
              处
            </h3>
            <p>
              {exact.length
                ? "假如 " + exact.length + " 组金额吻合的记录确实对应，"
                : ""}
              {complete && !exchanges.length
                ? "下面几笔可以解释当前差额。"
                : "这些是需要优先核实的线索。"}
              请核对付款凭证，暂不能认定漏收。
            </p>
            {possible.slice(0, 5).map((c, i) => (
              <div key={c.id} className="sqba-line">
                <em>{i + 1}</em>
                <div>
                  <b>{lead(c)}</b>
                  <small>
                    {c.orders
                      .map((o) => o.staff + " · " + o.serial)
                      .join("　") || c.bills[0]?.refs[0]}
                  </small>
                  <div>{c.next}</div>
                </div>
                <b>
                  <Difference value={c.difference} />
                </b>
                <Button onClick={() => show(c.id)}>查这笔</Button>
              </div>
            ))}
            {possible.length > 5 && (
              <Button type="link" onClick={() => show("重点排查")}>
                查看全部 {possible.length} 处
              </Button>
            )}
          </>
        )}
        {!data.checklist && (
          <div className="sqba-queue">
            {!!exact.length && (
              <Button type="link" onClick={() => show("疑似匹配")}>
                核对 {exact.length} 组可能对应的收款
              </Button>
            )}
            {!!disputed && (
              <Button type="link" onClick={() => show("同额待核")}>
                检查 {disputed} 组同额订单
              </Button>
            )}
          </div>
        )}
        {!data.checklist && (
          <details>
            <summary>为什么两边还有很多未配对的金额？</summary>
            系统有 ¥{money(Math.abs(data.negative))}{" "}
            暂时找不到对应收款，收钱吧有 ¥{money(data.positive)}{" "}
            暂时找不到对应的系统记录。这两边可能包含同一笔钱，只看两者相减的差额。客服确认时间可能比付款晚几小时，建议按收钱吧流水号核实。
          </details>
        )}
      </section>
      <Modal
        width={940}
        title={"排查分析　" + props.day}
        open={focus !== undefined}
        footer={null}
        onCancel={() => show(undefined)}
        destroyOnHidden
        centered
      >
        {focus !== undefined && (
          <Content
            {...props}
            data={data}
            focus={focus}
            reload={reload}
            openPool={(seed) => {
              show(undefined);
              props.openPool(seed);
            }}
            follow={(key, cardId, peerId) => {
              show(undefined);
              props.follow(key, cardId, peerId);
            }}
            importHistory={(day, serial) => {
              show(undefined);
              props.importHistory(day, serial);
            }}
            inspect={(day, q) => {
              show(undefined);
              props.inspect(day, q);
            }}
          />
        )}
      </Modal>
    </>
  );
}
