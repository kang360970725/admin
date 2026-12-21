import { financePost } from "@/services/api";
import { useAccess } from "@umijs/max";
import {
  Alert,
  Button,
  DatePicker,
  Drawer,
  Empty,
  Input,
  Select,
  Space,
  Tag,
  message,
} from "antd";
import dayjs from "dayjs";
import { useState } from "react";
import "./audit.less";
import { OrderLink } from "./Checklist";
import "./operations.less";
import { money, today, useFinance } from "./shared";

type Item = {
  id: number;
  serial: string;
  project?: string;
  staff?: string;
  opened: string;
  assigned: string;
  seconds: number | null;
  rounds: number;
  captured?: string;
  reserved: number;
  released: number;
  pending: number;
  expected: number;
  paid: number;
  refunds: number;
  debit: number;
  credit: number;
  service: number;
  net: number;
  gap: number;
  issues: string[];
  state: string;
  entries: { id: number; time: string; cents: number }[];
};
type Report = {
  day: string;
  items: Item[];
  groups: { orders: Item[]; risk: number; serviceRisk: number }[];
  notes: {
    id: number;
    userId: number;
    targetId: number;
    remark: string;
    createdAt: string;
  }[];
};
function duration(x: Item) {
  return x.seconds == null || x.seconds < 0
    ? "时长待核"
    : (x.rounds > 1 ? "首轮 " : "") +
        (x.seconds >= 60 ? Math.floor(x.seconds / 60) + " 分 " : "") +
        (x.seconds % 60) +
        " 秒";
}
function Ledger({ day }: { day: string }) {
  const { canViewOrderDetail: canOpen, canManageExpenses: manage } =
    useAccess();
  const { data, placeholder, refresh } = useFinance<Report>(
    "stored-value/list",
    { day }
  );
  const [filter, choose] = useState("全部"),
    [q, search] = useState(""),
    [id, open] = useState<number>(),
    [note, write] = useState(""),
    [busy, working] = useState(false);
  if (!data) return <section>{placeholder}</section>;
  const active = data.items.find((r) => r.id === id);
  const sum = (f: (r: Item) => number) =>
    money(data.items.reduce((n, r) => n + f(r), 0));
  const duplicate = (x: Item) =>
    data.groups.some((g) => g.orders.some((o) => o.id === x.id));
  const alert = (x: Item) => duplicate(x) || !!x.issues.length;
  const list = data.items
    .filter(
      (x) =>
        (filter === "全部" ||
          (filter === "需核查" && alert(x)) ||
          (filter === "已跟进" &&
            data.notes.some((n) => n.targetId === x.id))) &&
        [x.staff, x.serial, x.project]
          .join(" ")
          .toLowerCase()
          .includes(q.trim().toLowerCase())
    )
    .sort((a, b) => Number(alert(b)) - Number(alert(a)));
  const show = (x: Item) => {
    write("");
    open(x.id);
  };
  const save = async () => {
    if (!active || busy || !note.trim()) return;
    working(true);
    try {
      await financePost("stored-value/follow", {
        id: active.id,
        day,
        note: note.trim(),
      });
      message.success("已记录核查依据，资金未调整");
      write("");
      refresh();
    } catch {
      message.error("记录失败，请刷新核对权限与订单状态");
    } finally {
      working(false);
    }
  };
  return (
    <>
      <section>
        <div className="audit-grid">
          <span>
            会员钱包实扣<b>¥{sum((r) => r.debit)}</b>
          </span>
          <span>
            退回会员余额<b>¥{sum((r) => r.credit)}</b>
          </span>
          <span>
            钱包净扣款<b>¥{sum((r) => r.net)}</b>
          </span>
          <span>
            订单与钱包不符<b>{data.items.filter((x) => x.gap).length} 笔</b>
          </span>
        </div>
        <small>
          按开单日统计这批订单截至当前的扣退。预占未扣款和充值不计入消费。服务者收益独立展示。
        </small>
      </section>
      {data.groups.map((g) => (
        <section key={g.orders[0].id}>
          <h2>
            <Tag color="volcano">优先核查</Tag>疑似重复派单 · {g.orders.length}{" "}
            张
          </h2>
          <p>
            同一会员、项目、服务团队及净扣金额，10 分钟内连续派单，前单接单后 60
            秒内结束。请核实是否补录历史服务，勿直接退款。
          </p>
          <div className="audit-next">
            若前面的短单均重复，可能多扣 <b>¥{money(g.risk)}</b>
            ，涉及服务者净收益 <b>¥{money(g.serviceRisk)}</b>。
          </div>
          {g.orders.map((x) => (
            <div key={x.id} className="audit-row">
              <div>
                <OrderLink {...x} canOpen={canOpen} />　{x.project}
                <small>
                  {x.assigned.slice(5)} 派单 · 接单后 {duration(x)} · 净扣 ¥
                  {money(x.net)} · 服务者 ¥{money(x.service)}
                </small>
              </div>
              {x.opened.startsWith(day) ? (
                <Button onClick={() => show(x)}>核查</Button>
              ) : (
                <a href={"?day=" + x.opened.slice(0, 10)}>查看当日</a>
              )}
            </div>
          ))}
        </section>
      ))}
      <section>
        <header>
          <h3>储值订单 · {data.items.length} 笔</h3>
          <Select
            aria-label="储值筛选"
            value={filter}
            onChange={choose}
            options={["全部", "需核查", "已跟进"].map((value) => ({
              value,
              label: value,
            }))}
          />
          <Input.Search
            placeholder="订单号、客服、商品"
            allowClear
            value={q}
            onChange={(e) => search(e.target.value)}
          />
        </header>
        {!list.length && (
          <Empty
            description={
              data.items.length ? "没有符合条件的订单" : "当日无储值消费订单"
            }
            image={Empty.PRESENTED_IMAGE_SIMPLE}
          />
        )}
        {list.map((x) => (
          <div key={x.id} className="audit-row">
            <div>
              <OrderLink {...x} canOpen={canOpen} />　{x.project}　{x.staff}
              <small>
                {x.opened.slice(11)} · {x.state} · 订单应扣 ¥{money(x.expected)}{" "}
                · 实扣 ¥{money(x.debit)} · 退回 ¥{money(x.credit)}
              </small>
              {duplicate(x) && <Tag color="volcano">疑似重复</Tag>}
              {x.issues.map((s) => (
                <Tag key={s} color="orange" style={{ whiteSpace: "normal" }}>
                  {s}
                </Tag>
              ))}
              {data.notes.some((n) => n.targetId === x.id) && (
                <Tag color="blue">已跟进</Tag>
              )}
            </div>
            <Button onClick={() => show(x)}>
              {alert(x) ? "核查" : "明细"}
            </Button>
          </div>
        ))}
      </section>
      <Drawer
        width={480}
        title="储值扣退核查"
        open={!!active}
        onClose={() => !busy && open(undefined)}
      >
        {active && (
          <div className="audit-sheet">
            <h3>
              <OrderLink {...active} canOpen={canOpen} />　{active.project}
            </h3>
            <p>
              {active.staff} · {active.state} · 开单 {active.opened}
              {active.captured && <small>扣款记录时间 {active.captured}</small>}
            </p>
            {duplicate(active) && (
              <Alert
                showIcon
                type="warning"
                message="疑似重复派单，请核实服务记录和扣款凭证"
              />
            )}
            {active.issues.map((s) => (
              <p key={s}>{s}</p>
            ))}
            <p>
              预占 ¥{money(active.reserved)}　已释放 ¥{money(active.released)}
              　待补 ¥{money(active.pending)}
            </p>
            <p>
              成功支付 ¥{money(active.paid)}　订单实扣 ¥{money(active.expected)}
              　订单已退 ¥{money(active.refunds)}
            </p>
            <h3>会员钱包净扣 ¥{money(active.net)}</h3>
            <small>
              钱包净扣减订单应净扣，差额 ¥{money(active.gap)}
              。正数表示钱包多扣。
            </small>
            {active.entries.map((e) => (
              <div key={e.id} className="audit-row">
                <span>
                  流水 #{e.id}
                  <small>{e.time}</small>
                </span>
                <b>
                  {e.cents > 0 ? "退回" : "扣款"} ¥{money(Math.abs(e.cents))}
                </b>
              </div>
            ))}
            {!active.entries.length && <p>未找到会员钱包扣退流水</p>}
            <p>服务者净收益 ¥{money(active.service)} · 已排除冲正流水</p>
            <h3>跟进记录</h3>
            {data.notes
              .filter((n) => n.targetId === id)
              .map((n) => (
                <p key={n.id}>
                  <small>
                    {dayjs(n.createdAt).format("YYYY-MM-DD HH:mm")} · 操作人 #
                    {n.userId}
                  </small>
                  {n.remark}
                </p>
              ))}
            {!data.notes.some((n) => n.targetId === id) && <p>暂无跟进记录</p>}
            {manage && (
              <Space direction="vertical" style={{ width: "100%" }}>
                <Input.TextArea
                  rows={3}
                  maxLength={200}
                  placeholder="填写服务凭证、扣款依据或核查进展"
                  value={note}
                  onChange={(e) => write(e.target.value)}
                />
                <Button
                  type="primary"
                  disabled={!note.trim()}
                  loading={busy}
                  onClick={save}
                >
                  仅保存跟进记录
                </Button>
              </Space>
            )}
          </div>
        )}
      </Drawer>
    </>
  );
}
export default function StoredValue() {
  const [day, pick] = useState(() => {
    const d = new URLSearchParams(location.search).get("day");
    return d &&
      /^\d{4}-\d{2}-\d{2}$/.test(d) &&
      dayjs(d).format("YYYY-MM-DD") === d &&
      d <= today()
      ? d
      : dayjs(today()).subtract(1, "day").format("YYYY-MM-DD");
  });
  return (
    <main className="funds audit-sheet">
      <header>
        <div>
          <h1>储值余额对账</h1>会员消费与钱包扣退独立核对　
          <a href={"/finance/sqb?day=" + day}>收钱吧对账 ↗</a>
        </div>
        <DatePicker
          aria-label="开单日"
          allowClear={false}
          inputReadOnly
          value={dayjs(day)}
          disabledDate={(d) => d.format("YYYY-MM-DD") > today()}
          onChange={(d) => d && pick(d.format("YYYY-MM-DD"))}
        />
      </header>
      <Ledger key={day} day={day} />
    </main>
  );
}
