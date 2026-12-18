import type { ClubPeriod, ClubReport } from "@/services/api";
import { getClubReport } from "@/services/api";
import { InfoCircleOutlined, ReloadOutlined } from "@ant-design/icons";
import { Link, useAccess } from "@umijs/max";
import { Alert, Button, Modal, Segmented, Skeleton } from "antd";
import { useEffect, useState } from "react";
import { fmt, Mix, Products, Ranking, ratio, Trend } from "./Charts";
import "./club.less";
const periods = { day: "今日", week: "本周", month: "本月" };
const time = (s: string) =>
  new Date(Date.parse(s) + 28800000)
    .toISOString()
    .slice(0, 16)
    .replace("T", " ");
function Row({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="cl-row">
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}
function Live({ d }: { d: ClubReport }) {
  const a = useAccess(),
    l = d.live,
    n = l.idle + l.working;
  const task = (name: string, count: number, path?: string) => {
    const content = (
      <>
        <b>{count}</b>
        {name}
        <span>{path ? "↗" : ""}</span>
      </>
    );
    return path ? <Link to={path}>{content}</Link> : <div>{content}</div>;
  };
  return (
    <div className="cl-pair">
      <section className="cl-live">
        <div className="cl-head">
          <h3>服务者状态</h3>
          <span>● 当前快照</span>
        </div>
        <div className="cl-load">
          <div>
            {[
              ["非休息", n],
              ["空闲", l.idle],
              ["服务中", l.working],
            ].map(([name, val]) => (
              <div key={name}>
                {name}
                <strong>{val}</strong>
              </div>
            ))}
          </div>
          <div className="cl-matrix" aria-hidden>
            {Array.from({ length: 48 }, (_, i) => (
              <i
                key={i}
                className={n && i < Math.round((l.idle / n) * 48) ? "free" : ""}
              />
            ))}
          </div>
        </div>
        <footer>
          休息 {l.resting} 人　·　服务中占比 {ratio(l.working, n)}
          　·　按工作状态统计
        </footer>
      </section>
      <section className="cl-tasks">
        <h3>现在需要处理</h3>
        {task(
          "等待派单",
          l.waiting,
          a.canViewOrdersList ? "/orders?queue=WAIT_ASSIGN" : undefined
        )}
        {task(
          "等待接单",
          l.accepting,
          a.canViewOrdersList ? "/orders?queue=WAIT_ACCEPT" : undefined
        )}
        {task(
          "待确认结单",
          l.pending,
          a.canViewOrdersList
            ? "/orders?queue=COMPLETED_PENDING_CONFIRM"
            : undefined
        )}
        {d.complaints &&
          task(
            "客诉待审核",
            d.complaints.pending,
            a.canViewOrderComplaints
              ? "/orders/complaints?queue=PENDING_REVIEW"
              : undefined
          )}
      </section>
    </div>
  );
}
function Funds({ f }: { f: ClubReport["funds"] }) {
  const { canReconcileSqb } = useAccess();
  const [mask, set] = useState(
    () => sessionStorage.getItem("club:masked") === "yes"
  );
  if (f === undefined) return null;
  if (!f)
    return (
      <section>
        <h3>资金简报</h3>
        <p>资金暂时无法汇总，请稍后刷新。</p>
      </section>
    );
  const money = (n: number | null) =>
    n === null
      ? "—"
      : mask
      ? "••••••"
      : "¥ " +
        (n / 100).toLocaleString("zh-CN", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        });
  return (
    <section className="cl-funds">
      <div className="cl-head">
        <h3>资金简报</h3>
        <button
          onClick={() => {
            sessionStorage.setItem("club:masked", mask ? "no" : "yes");
            set(!mask);
          }}
        >
          {mask ? "显示金额" : "隐藏金额"}
        </button>
      </div>
      <small>账面余款</small>
      <strong>{money(f.closing)}</strong>
      <Row label="收入" value={money(f.income)} />
      <Row label="钱包出款" value={money(f.staff)} />
      <Row label="其他支出" value={money(f.other)} />
      <Row label="退款" value={money(f.refund)} />
      <Row label="净流入" value={money(f.net)} />
      {f.other === null ? (
        <p>其他支出尚未接入，净流入及余款暂不可算。</p>
      ) : (
        !f.configured && <p>未配置建账余额，按零起算。</p>
      )}
      <small>
        {f.check
          ? "本月对账 · " +
            f.check.missing +
            " 天未录入，" +
            f.check.different +
            " 天有差异"
          : "本月日对账尚未接入"}
        {canReconcileSqb && <Link to="/finance/sqb">　逐笔对账 →</Link>}
      </small>
    </section>
  );
}
const metrics = {
  orders: "新增订单",
  paid: "已付订单",
  completed: "已完成",
  refunded: "已退款",
};
function Detail({ d }: { d: ClubReport }) {
  const c = d.current,
    t = d.team;
  return (
    <>
      <section className="cl-kpis">
        {(Object.keys(metrics) as (keyof typeof metrics)[]).map((k) => {
          const old = d.previous[k],
            change = c[k] - old;
          return (
            <div key={k}>
              {metrics[k]}
              <strong>
                {fmt(c[k])}
                <small> 单</small>
              </strong>
              <small>
                较上期同期　
                <b
                  className={
                    change === 0
                      ? ""
                      : change > 0 !== (k === "refunded")
                      ? "up"
                      : "down"
                  }
                >
                  {old
                    ? (change > 0 ? "+" : "") + ratio(change, old)
                    : "上期 0 单"}
                </b>
              </small>
            </div>
          );
        })}
      </section>
      <div className="cl-pair">
        <Trend d={d} />
        <Mix d={d} />
      </div>
      <Products d={d} />
      <div className="cl-cards">
        <section>
          <h3>经营健康度</h3>
          <small>本期新增订单完成率</small>
          <strong>{ratio(c.completed, c.orders)}</strong>
          <Row label="退款订单占比" value={ratio(c.refunded, c.orders)} />
          <Row label="已付订单占比" value={ratio(c.paid, c.orders)} />
          <Row
            label="尚未完成或退款"
            value={fmt(c.orders - c.completed - c.refunded) + " 单"}
          />
        </section>
        <section>
          <h3>人效分析</h3>
          <small>人均接单轮次</small>
          <strong>{t.people ? (t.rounds / t.people).toFixed(1) : "—"}</strong>
          <Row label="接单服务者" value={fmt(t.people) + " 人"} />
          <Row label="接单总人次" value={fmt(t.rounds)} />
          <Row
            label="派单至全员接单均时"
            value={t.minutes === null ? "—" : t.minutes.toFixed(1) + " 分钟"}
          />
        </section>
        <section>
          <h3>客户与回访</h3>
          <small>本期订单回访覆盖率</small>
          <strong>{ratio(c.revisited, c.orders)}</strong>
          <Row label="已回访订单" value={fmt(c.revisited) + " 单"} />
          {d.members !== undefined && (
            <Row label="新增注册用户" value={fmt(d.members) + " 人"} />
          )}
          <p>企微绑定接入后再统计付费人数、续单与复购。</p>
        </section>
        {(d.reviews || d.complaints) && (
          <section>
            <h3>服务口碑</h3>
            {d.reviews && (
              <>
                <small>商品平均评分</small>
                <strong>{d.reviews.average?.toFixed(2) ?? "—"} / 5</strong>
                <Row label="评价总数" value={d.reviews.count} />
                <Row
                  label="好评率（≥ 4 分）"
                  value={ratio(d.reviews.good, d.reviews.count)}
                />
              </>
            )}
            {d.complaints && (
              <Row label="本期新增客诉" value={d.complaints.created} />
            )}
          </section>
        )}
        <Funds f={d.funds} />
      </div>
      <div className="cl-team">
        <section>
          <h3>服务者接单 · 前五名</h3>
          <Ranking rows={t.staff} unit="轮" />
        </section>
        <section>
          <h3>客服派单 · 前五名</h3>
          <Ranking rows={t.dispatch} unit="次" />
        </section>
      </div>
    </>
  );
}
export default function Club() {
  const [period, choose] = useState<ClubPeriod>("day"),
    [d, show] = useState<ClubReport>(),
    [error, fail] = useState(false),
    [loading, busy] = useState(true),
    [refresh, reload] = useState(0),
    [open, info] = useState(false);
  useEffect(() => {
    let active = true;
    fail(false);
    busy(true);
    getClubReport(period)
      .then((r) => {
        if (active) {
          if (r?.period !== period) throw Error();
          show(r);
          busy(false);
        }
      })
      .catch(() => {
        if (active) {
          show(undefined);
          fail(true);
          busy(false);
        }
      });
    return () => {
      active = false;
    };
  }, [period, refresh]);
  const retry = () => reload((v) => v + 1);
  return (
    <main className="club-board">
      <div className="cl-head cl-title">
        <div>
          <h2>俱乐部经营总览</h2>
          <small>
            {d ? "截至 " + time(d.now) + " · 北京时间" : "北京时间"}
          </small>
        </div>
        <div>
          <Button
            type="text"
            onClick={() => info(true)}
            icon={<InfoCircleOutlined />}
          >
            指标说明
          </Button>
          <Button
            aria-label="刷新"
            loading={loading}
            icon={<ReloadOutlined />}
            onClick={retry}
          />
        </div>
      </div>
      {d && <Live d={d} />}
      <div className="cl-head cl-period">
        <h3>经营表现</h3>
        <Segmented
          value={period}
          options={Object.entries(periods).map(([value, label]) => ({
            value,
            label,
          }))}
          onChange={(v) => choose(v as ClubPeriod)}
        />
      </div>
      {error ? (
        <Alert
          type="error"
          message="总览加载失败，请检查网络和权限"
          action={<Button onClick={retry}>重试</Button>}
        />
      ) : d && d.period === period ? (
        <>
          <small>
            {d.start} 至当前　对比 {d.previousStart} 至 {time(d.previousEnd)}
          </small>
          <Detail key={d.period} d={d} />
        </>
      ) : (
        <Skeleton active />
      )}
      <Modal
        title="经营指标说明"
        open={open}
        footer={null}
        onCancel={() => info(false)}
      >
        <p>
          按北京时间从今日、周一或每月 1
          日零点统计，与上期相同进度对比。上月天数不足时截至上月末。刷新可获取最新状态。
        </p>
        <p>
          订单按创建时间归属，每单只算一次，排除草稿、待支付、取消、测试支付和本地赛事演示。已完成、已退款和回访按这些订单的当前状态计数，历史同期也使用当前状态。
        </p>
        <p>
          已付排除赠送及已退款订单。商品按项目编号区分，使用当前名称和分类。订单总数含赠送和退款，已付与已完成可重叠。
        </p>
        <p>
          空闲和服务中取启用且在职账号的工作状态，不能代表实际出勤。人均轮次按已接单且未拒单的人次除以接单人数。客服派单含改派操作。
        </p>
        <p>
          注册、评价和客诉按各自创建时间统计。收支按资金实际发生日统计，钱包出款为提现出款，账面余款含建账余额。
        </p>
      </Modal>
    </main>
  );
}
