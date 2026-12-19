import { financePost } from "@/services/api";
import { SearchOutlined } from "@ant-design/icons";
import { Alert, Button, Empty, Input, Modal, Tag, message } from "antd";
import { useState } from "react";
import { Difference } from "./Difference";
import "./analysis.less";
import { money, useFinance } from "./shared";

const names = {
  delayed: "同额，时间有出入",
  combine: "同客户合付",
  different: "跨客户或身份待核",
  split: "分笔付款",
  short: "疑似部分收款",
  duplicate: "重复收款预警",
  later: "跨日补款",
  unpaired: "待查归属",
  contested: "同额待核",
};
type Order = {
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
};
type Result = {
  day: string;
  difference: number;
  negative: number;
  positive: number;
  cards: Card[];
  plan: string[];
};
type Props = {
  day: string;
  manage: boolean;
  cash: number;
  system: number;
  explained: number;
  canOpen: boolean;
  refresh: () => void;
  inspect: (day: string, query: string) => void;
  follow: (key: string) => void;
};
const sum = (arr: { cents: number }[]) => arr.reduce((n, x) => n + x.cents, 0);
const category = (c: Card) =>
  c.kind === "contested"
    ? "同额待核"
    : c.kind === "duplicate" || c.difference !== 0
    ? "重点排查"
    : "疑似匹配";
function Content({
  day,
  manage,
  canOpen,
  refresh,
  inspect,
  follow,
  data,
  focus,
  reload,
}: Props & { data: Result; focus: string; reload: () => void }) {
  const [filter, setFilter] = useState(
      focus && focus.length < 20 ? focus : "全部"
    ),
    [selected, locate] = useState(focus.length > 20 ? focus : ""),
    [query, search] = useState(""),
    [active, select] = useState<Card>(),
    [note, write] = useState(""),
    [refs, enter] = useState<string[]>([]),
    [busy, working] = useState(false);

  const cards = [...data.cards].sort(
    (a, b) =>
      Number(!data.plan.includes(a.id)) - Number(!data.plan.includes(b.id)) ||
      Number(!a.difference) - Number(!b.difference) ||
      Math.abs(b.difference) - Math.abs(a.difference)
  );
  const shown = cards.filter(
    (c) =>
      (!selected || selected === c.id) &&
      (filter === "全部" || category(c) === filter) &&
      [
        names[c.kind],
        c.reason,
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
          {o.project}　{o.staff} · 系统记录 {o.time.slice(5)}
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
  async function confirm() {
    if (!active || busy) return;
    working(true);
    try {
      await financePost("sqb/confirm-group", {
        day,
        id: active.id,
        note: note.trim(),
        references: refs,
      });
      message.success("已核验整组，原始收支保持不变");
      select(undefined);
      reload();
      refresh();
    } catch (e: any) {
      message.error(
        e?.response?.data?.message ||
          e?.data?.message ||
          "核验未完成，请刷新后重查"
      );
      select(undefined);
      reload();
    } finally {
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
              {["全部", "重点排查", "疑似匹配", "同额待核"].map((f) => (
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
              ) : c.kind === "contested" ? (
                "同额待核"
              ) : (
                "金额相同，待核实"
              )}
            </b>
          </header>
          <p>{c.reason}</p>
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
          {!!(c.related.length + c.relatedBills.length) && (
            <div className="sqba-related">
              <small>关联线索 · 不计入本组金额</small>
              {c.related.map(order)}
              {c.relatedBills.map(bill)}
            </div>
          )}
          <footer>
            <span>{c.next}</span>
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
              {manage && c.difference !== 0 && (
                <Button
                  size="small"
                  type="primary"
                  onClick={() => follow(c.orders[0]?.id || c.bills[0]?.key)}
                >
                  跟进核查
                </Button>
              )}
              {manage && c.confirmable && (
                <Button
                  type="primary"
                  size="small"
                  onClick={() => {
                    enter(c.bills.map(() => ""));
                    write("");
                    select(c);
                  }}
                >
                  核验组合
                </Button>
              )}
            </div>
          </footer>
        </article>
      ))}
      <small>
        从未匹配的订单和流水中查找两至三笔组合。跨日线索取前后七天已保存的账单，已登记的历史待办不受此范围限制。
      </small>
      <Modal
        title="人工核验组合"
        open={!!active}
        onCancel={() => !busy && select(undefined)}
        okText="确认核实并抵消"
        cancelText="返回"
        confirmLoading={busy}
        okButtonProps={{
          disabled: !note.trim() || refs.some((r) => !r.trim()),
        }}
        onOk={confirm}
        maskClosable={false}
      >
        {active && (
          <div className="sqb-analysis">
            <Alert
              showIcon
              type="warning"
              message="请核对原始付款凭证。确认后整组退出待核查，不能单笔撤销。"
              description={active.reason}
            />
            {active.orders.map(order)}
            {active.bills.map((b, i) => (
              <div key={b.key}>
                <p>
                  {b.time} · ¥{money(b.cents)}
                </p>
                <Input
                  maxLength={128}
                  placeholder="请填写凭证上的完整收钱吧主流水号"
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
              placeholder="填写凭证来源和核实依据"
              value={note}
              onChange={(e) => write(e.target.value)}
            />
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
    case "duplicate":
      return "两条 " + cash(expected) + " 的收款记录，是否收了两次？";
    case "short":
      return "系统记了 " + cash(expected) + "，相近时间只收到 " + cash(paid);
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
  if (!data)
    return (
      <section className="sqba-lead">
        <h2>
          当日差额　
          <Difference value={props.cash - props.system} />
        </h2>
        <p>
          收钱吧净收 ¥{money(props.cash)}　系统净收 ¥{money(props.system)}
        </p>
        {placeholder}
      </section>
    );
  const plan = data.cards.filter((c) => data.plan.includes(c.id));
  const possible = plan
    .filter((c) => c.difference)
    .sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference));
  const exact = plan.filter((c) => !c.difference);
  const remaining = data.negative + data.positive;
  const complete = possible.reduce((a, c) => a + c.difference, 0) === remaining;
  const disputed = data.cards.filter((c) => c.kind === "contested").length;
  const sentence =
    remaining < 0
      ? "收钱吧到账少于系统记录"
      : remaining > 0
      ? "收钱吧到账多于系统记录"
      : data.cards.length
      ? "金额已对上，还有记录要核实"
      : "当日金额一致";
  return (
    <>
      <section className="sqba-lead">
        <header>
          <div>
            <small>
              {props.day} · {props.explained ? "跨日抵消后" : "当日核对结果"}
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
          <Button
            type="primary"
            icon={<SearchOutlined />}
            onClick={() => show("")}
          >
            排查分析
          </Button>
        </header>
        <div className="sqba-equation">
          <span>
            收钱吧实际净收 <b>¥{money(props.cash)}</b>
          </span>
          <span>
            系统记录净收 <b>¥{money(props.system)}</b>
          </span>
          {!!props.explained && (
            <span>
              原始差额 <Difference value={data.difference} />
              　已核验 <Difference value={props.explained} />
            </span>
          )}
        </div>
        {!!possible.length && (
          <>
            <h3>先查这 {possible.length} 处</h3>
            <p>
              {exact.length
                ? "假如 " + exact.length + " 组金额吻合的记录确实对应，"
                : ""}
              {complete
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
        <details>
          <summary>为什么两边还有很多未配对的金额？</summary>
          系统有 ¥{money(Math.abs(data.negative))} 暂时找不到对应收款，收钱吧有
          ¥{money(data.positive)}{" "}
          暂时找不到对应的系统记录。这两边可能包含同一笔钱，只看两者相减的差额。客服确认时间可能比付款晚几小时，建议按收钱吧流水号核实。
        </details>
      </section>
      <Modal
        width={940}
        title={"排查分析　" + props.day}
        open={focus !== undefined}
        footer={null}
        onCancel={() => show(undefined)}
        destroyOnClose
        centered
      >
        {focus !== undefined && (
          <Content
            {...props}
            data={data}
            focus={focus}
            reload={reload}
            follow={(key) => {
              show(undefined);
              props.follow(key);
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
