import { financePost } from "@/services/api";
import { useAccess } from "@umijs/max";
import {
  Alert,
  Button,
  Checkbox,
  DatePicker,
  Drawer,
  Empty,
  Input,
  Popconfirm,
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
  canRefund: boolean;
  groups: {
    token: string;
    orders: Item[];
    risk: number;
    serviceRisk: number;
  }[];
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
function DuplicateRefund({
  day,
  active,
  group,
  busy,
  working,
  done,
}: {
  day: string;
  active: Item;
  group: Report["groups"][number];
  busy: boolean;
  working: (v: boolean) => void;
  done: () => void;
}) {
  const [reason, write] = useState(""),
    [keepId, select] = useState<number>(),
    [checked, check] = useState(false);
  const usable = (r: Item) =>
    r.state === "储值消费" &&
    !r.issues.length &&
    !r.credit &&
    !r.refunds &&
    r.net > 0 &&
    r.service >= 0;
  const others = group.orders
    .slice(group.orders.findIndex((r) => r.id === active.id) + 1)
    .filter(usable);
  const keep = others.find((o) => o.id === keepId);
  if (
    !usable(active) ||
    active.seconds == null ||
    active.seconds < 0 ||
    active.seconds > 60 ||
    !others.length
  )
    return <p>仅支持退回前面的短单，请核实要保留的后续订单和扣款凭证。</p>;
  const ready = !!keep && checked && !!reason.trim() && !busy;
  const refund = async () => {
    if (!ready) return;
    working(true);
    try {
      await financePost("stored-value/refund", {
        day,
        id: active.id,
        keepId,
        token: group.token,
        note: reason.trim(),
        confirmed: true,
      });
      message.success("已退回原会员余额，相关收益已冲正");
    } catch (e: any) {
      message.error(
        e?.response?.data?.message ||
          e?.data?.message ||
          "请刷新核实退款结果，勿重复操作"
      );
    } finally {
      working(false);
      done();
    }
  };
  return (
    <Space
      direction="vertical"
      size={12}
      style={{ width: "100%", marginTop: 16, overflowWrap: "anywhere" }}
    >
      <h3>核实重复后退单</h3>
      <Alert
        type="warning"
        showIcon
        message={"退回 " + active.serial + " · ¥" + money(active.net)}
        description={
          "退回原会员余额，冲减本单服务者净收益 ¥" +
          money(active.service) +
          "，同步撤销相关分佣。每次仅退这一单。"
        }
      />
      <Select
        style={{ width: "100%" }}
        disabled={busy}
        aria-label="保留订单"
        value={keepId}
        placeholder="选择保留的实际服务订单"
        onChange={(v) => {
          select(v);
          check(false);
        }}
        options={others.map((o) => ({
          value: o.id,
          label: o.serial + " · " + duration(o),
        }))}
      />
      <Input.TextArea
        disabled={busy}
        value={reason}
        placeholder="填写重复派单原因和核查凭证，将写入订单和钱包"
        maxLength={80}
        rows={3}
        onChange={(e) => {
          write(e.target.value);
          check(false);
        }}
      />
      <Checkbox
        checked={checked}
        disabled={!keep || !reason.trim() || busy}
        onChange={(e) => check(e.target.checked)}
      >
        已核实两笔实际扣款和服务记录，确认所退订单未提供独立服务
      </Checkbox>
      <Popconfirm
        disabled={!ready}
        title={"确认退回 ¥" + money(active.net) + "？"}
        description={
          <div style={{ maxWidth: 240, overflowWrap: "anywhere" }}>
            退 {active.serial}
            <br />
            保留 {keep?.serial}
            <br />
            本次将实际变更会员及收益钱包。
          </div>
        }
        onConfirm={refund}
        okText="确认退单"
        cancelText="取消"
        okButtonProps={{ danger: true }}
      >
        <Button block danger disabled={!ready} loading={busy}>
          退单并冲正收益
        </Button>
      </Popconfirm>
    </Space>
  );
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
  const group = data.groups.find((g) => g.orders.some((o) => o.id === id));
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
        width="min(100vw, 480px)"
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
            {data.canRefund && group && (
              <DuplicateRefund
                key={active.id + group.token}
                {...{ day, active, group, busy, working }}
                done={() => {
                  open(undefined);
                  refresh();
                }}
              />
            )}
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
