import { DownloadOutlined, ReloadOutlined } from "@ant-design/icons";
import { history, useAccess } from "@umijs/max";
import { Button, DatePicker, Empty, Pagination, Select, Space } from "antd";
import dayjs from "dayjs";
import { useState } from "react";
import Daily, { Check, labels } from "./Daily";
import "./operations.less";
import { money, today, useFinance } from "./shared";
const kinds = {
  income: "收入",
  refund: "退款",
  staff: "服务者支出",
  other: "其他支出",
};
const metrics = {
  opening: "期初余款",
  ...kinds,
  net: "净流入",
  closing: "期末余款",
};
type Summary = Record<keyof typeof metrics, number>;
export type Report = {
  checks: Check[];
  initial: number;
  today: string;
  week: string;
  periods: Summary[];
  month: string;
  report: Summary;
  entries: {
    day: string;
    kind: keyof typeof kinds;
    label: string;
    refCode: string;
    sqb: boolean;
    channel: string;
    cents: number;
  }[];
};
const keys = Object.keys(metrics) as (keyof Summary)[];
function categories(d: Report) {
  const totals = new Map<string, number>();
  for (const e of d.entries)
    if (e.kind === "other")
      totals.set(e.label, (totals.get(e.label) || 0) + e.cents);
  return Array.from(totals).sort((a, b) => b[1] - a[1]);
}
function download(d: Report) {
  const lines = [
    ["月份", ...Object.values(metrics)],
    [d.month, ...keys.map((k) => (d.report[k] / 100).toFixed(2))],
    [],
    ["日期", "类型", "分类", "流水号", "收支金额（元）"],
    ...d.entries.map((e) => [
      e.day,
      kinds[e.kind],
      e.label,
      e.refCode,
      ((e.cents * (e.kind === "income" ? 1 : -1)) / 100).toFixed(2),
    ]),
    [],
    ["其他支出分类", "金额（元）"],
    ...categories(d).map(([label, cents]) => [label, (cents / 100).toFixed(2)]),
    [],
    [
      "收钱吧日期",
      "状态",
      "系统收款",
      "账单收款",
      "系统退款",
      "账单退款",
      "净差额",
      "备注",
    ],
    ...d.checks.map((c) => [
      c.day,
      labels[c.status],
      ...[
        c.expected.gross,
        c.gross,
        c.expected.refund,
        c.refund,
        c.difference,
      ].map((v) => (v === null ? "" : (v / 100).toFixed(2))),
      c.note,
    ]),
  ];
  const csv = lines
    .map((line, i) =>
      line
        .map((v, j) => {
          const value =
            i > 3 &&
            (j === 0 || j === 2 || j === 3 || j === 7) &&
            /^\s*[=+@-]/.test(v)
              ? "'" + v
              : v;
          return '"' + value.replace(/"/g, '""') + '"';
        })
        .join(",")
    )
    .join("\r\n");
  const url = URL.createObjectURL(
    new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" })
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = d.month + "项目资金月报.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export default function Operations() {
  const access = useAccess(),
    [month, setMonth] = useState(today().slice(0, 7)),
    [filter, setFilter] = useState(""),
    [page, setPage] = useState(1);
  const {
    data: d,
    refresh,
    placeholder,
  } = useFinance<Report>("operations", { month });
  const rows = d?.entries.filter((e) => !filter || filter === e.kind) || [];
  const report = d?.report;
  return (
    <main className="funds">
      <header>
        <div>
          <h1>运营看板</h1>北京时间 · {d?.today || today()} · 单位为元
        </div>
        <Space wrap>
          <Button icon={<ReloadOutlined />} onClick={refresh}>
            刷新
          </Button>
          <Button
            disabled={!d}
            onClick={() =>
              document
                .getElementById("daily-sqb")
                ?.scrollIntoView({ behavior: "smooth" })
            }
          >
            收钱吧对账
          </Button>
          {access.canViewExpenses && (
            <Button
              type="primary"
              onClick={() => history.push("/finance/expenses")}
            >
              支出记账
            </Button>
          )}
        </Space>
      </header>
      {!d || !report ? (
        placeholder
      ) : (
        <>
          <section className="balance">
            <div>
              项目余款<strong>¥ {money(d.periods[0].closing)}</strong>
            </div>
            <div>
              建账余额 ¥ {money(d.initial)}，自系统首笔记录起累计。
              <br />
              储值消费不重复计入，服务者支出按钱包实际出款统计。
            </div>
          </section>
          <div className="periods">
            {d.periods.map((s, i) => (
              <section key={i}>
                <header>
                  <h2>{["今日", "本周", "本月"][i]}</h2>
                  {[d.today, d.week + " 起", d.today.slice(0, 7)][i]}
                </header>
                {keys.slice(1, -1).map((k) => (
                  <div className={"pair " + k} key={k}>
                    <span>{metrics[k]}</span>
                    <b>{money(s[k])}</b>
                  </div>
                ))}
              </section>
            ))}
          </div>
          <section>
            <header>
              <h2>资金月报</h2>
              <Space wrap>
                <DatePicker
                  picker="month"
                  allowClear={false}
                  inputReadOnly
                  value={dayjs(month + "-01")}
                  disabledDate={(v) =>
                    v.format("YYYY-MM") > today().slice(0, 7)
                  }
                  onChange={(v) => {
                    if (v) {
                      setMonth(v.format("YYYY-MM"));
                      setPage(1);
                      setFilter("");
                    }
                  }}
                />
                <Button icon={<DownloadOutlined />} onClick={() => download(d)}>
                  导出月报
                </Button>
              </Space>
            </header>
            <div className="summary">
              {keys.map((k) => (
                <div key={k}>
                  {metrics[k]}
                  <b>{money(report[k])}</b>
                </div>
              ))}
            </div>
            <Daily report={d} refresh={refresh} />
            {report.other > 0 && (
              <div className="expense-mix">
                <h3>其他支出分布</h3>
                {categories(d).map(([label, cents]) => (
                  <div key={label}>
                    <span>{label}</span>
                    <progress
                      max={report.other}
                      value={cents}
                      aria-label={label}
                    />
                    <b>{money(cents)}</b>
                  </div>
                ))}
              </div>
            )}
            <header>
              <h3>收支流水 · {rows.length} 笔</h3>
              <Select
                aria-label="流水类型"
                style={{ width: 140 }}
                value={filter}
                onChange={(v) => {
                  setFilter(v);
                  setPage(1);
                }}
                options={Object.entries({ "": "全部类型", ...kinds }).map(
                  ([value, label]) => ({ value, label })
                )}
              />
            </header>
            {!rows.length && <Empty description="所选范围内暂无流水" />}
            {rows.slice((page - 1) * 15, page * 15).map((e, i) => (
              <div className="flow" key={i}>
                <span>{e.day}</span>
                <span>{kinds[e.kind]}</span>
                <div>
                  <b>{e.label}</b>
                  <small>{e.refCode}</small>
                </div>
                <b className={e.kind === "income" ? "income" : "out"}>
                  {e.kind === "income" ? "+" : "−"}
                  {money(e.cents)}
                </b>
              </div>
            ))}
            <Pagination
              hideOnSinglePage
              current={page}
              pageSize={15}
              showSizeChanger={false}
              total={rows.length}
              onChange={setPage}
            />
          </section>
          <p>
            收入含订单现金收款、会员充值与线下费用外部实收。退款含订单及充值现金退款。其他支出按付款日计入，历史未录入费用需补录。余款为系统账面累计净额。
          </p>
        </>
      )}
    </main>
  );
}
