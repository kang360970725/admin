import { financePost } from "@/services/api";
import {
  ReloadOutlined,
  SwapOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import { useAccess } from "@umijs/max";
import {
  Alert,
  Button,
  DatePicker,
  Drawer,
  Empty,
  Input,
  Modal,
  Pagination,
  Popconfirm,
  Select,
  Space,
  Tag,
  message,
} from "antd";
import dayjs from "dayjs";
import { useEffect, useRef, useState } from "react";
import Analysis from "./Analysis";
import { Difference, PreviousUnpaid, type Previous } from "./Difference";
import FollowUp from "./FollowUp";
import "./operations.less";
import { money, today, useFinance } from "./shared";
import "./statement.less";
import TrialDetails, { type TrialResult } from "./TrialDetails";
type Line = {
  key: string;
  time: string;
  cents: number;
  refs: string[];
  fee: number | null;
};
type Order = {
  kind?: string;
  orderId?: number;
  id: string;
  serial: string;
  time: string;
  cents: number;
  staff: string;
  refs: string[];
};
export type Row = {
  basis?: "dispatch" | "payment";
  at?: string;
  delay?: number;
  bill?: Line;
  receipt?: Order;
  status: string;
  decision?: { reason: string; operatorId: number; id: number };
  candidates?: (Order & { delay?: number; shared?: boolean })[];
  candidateCount?: number;
  evidence?: "reference" | "amountTime";
};
type Totals = {
  day?: string;
  previous?: Previous;
  context?: {
    orderId: number;
    serial: string;
    kind: string;
    time: string;
    cents: number;
    staff: string;
  }[];
  syncMode?: "off" | "preview" | "import";
  count: number;
  gross: number;
  refund: number;
  fee: number;
  unknown: number;
};
type Preview = Totals & {
  token: string;
  trial?: {
    systemCount: number;
    systemNet: number;
    difference: number;
    matched: number;
    candidates: number;
    ambiguous: number;
    billOnly: number;
    systemOnly: number;
    amount: number;
  };
  verified?: boolean;
  settlement?: number | null;
  duplicates: number;
  skipped: number;
  days: string[];
  sample: Line[];
};
const kinds: Record<string, string> = {
  INITIAL: "订单首款",
  SUPPLEMENT: "小时单补收",
  REFUND: "订单退款",
  RECHARGE: "会员充值",
};
const kindName = (r?: Order) => (r ? kinds[r.kind || ""] || "系统收款" : "");
const orderText = (r?: Order) =>
  r ? [kindName(r), r.serial].join(" · ") : "—";
const labels: Record<string, string> = {
  grouped: "组合已核验",
  recovered: "补收已核验",
  offset: "时间试配",
  ambiguous: "多笔争用",
  amount: "金额不符",
  candidate: "待确认",
  billOnly: "仅账单有",
  systemOnly: "仅系统有",
  matched: "已匹配",
  reviewed: "人工处理",
  changed: "仍有差异",
};
const problem = (r: Row) =>
  !["matched", "reviewed", "offset", "recovered", "grouped"].includes(r.status);
const amount = (n?: number | null) => (n == null ? "—" : money(n));
const errorText = (e: any) =>
  e?.response?.data?.message ||
  e?.data?.message ||
  "操作失败，请检查文件和网络";
const ref = (r: Row) => r.bill?.refs[0] || r.receipt?.serial || "原记录已变更";
function download(rows: Row[], day: string) {
  const lines = [
    [
      "状态",
      "账单时间",
      "账单流水",
      "系统订单",
      "系统时间",
      "经手人",
      "账单金额",
      "系统金额",
      "手续费",
      "处理备注",
      "系统类型",
      "差额（账单减系统）",
      "候选记录",
    ],
    ...rows.map((r) => [
      labels[r.status],
      r.bill?.time,
      r.bill?.refs.join(" / "),
      r.receipt?.serial,
      r.receipt?.time,
      r.receipt?.staff,
      ...[r.bill?.cents, r.receipt?.cents, r.bill?.fee].map((v) =>
        v == null ? "" : (v / 100).toFixed(2)
      ),
      r.decision?.reason,
      kindName(r.receipt),
      (((r.bill?.cents || 0) - (r.receipt?.cents || 0)) / 100).toFixed(2),
      r.candidates
        ?.map(
          (c) => orderText(c) + " " + c.time + " ¥" + (c.cents / 100).toFixed(2)
        )
        .join(" / "),
    ]),
  ];
  const text = lines
    .map((l) =>
      l
        .map(
          (v = "", i) =>
            '"' +
            ((i < 6 || i === 9 || i === 12) && /^\s*[=+@-]/.test(v)
              ? "'"
              : "") +
            v.replace(/"/g, '""') +
            '"'
        )
        .join(",")
    )
    .join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(["\ufeff", text], { type: "text/csv;charset=utf-8" })
  );
  a.download = day + "逐笔对账.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export default function Statement() {
  const { canManageExpenses: manage, canViewOrderDetail } = useAccess();
  const orderLink = (r: Order) =>
    canViewOrderDetail && r.orderId ? (
      <a
        href={`/orders/${r.orderId}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        {orderText(r)} ↗
      </a>
    ) : (
      orderText(r)
    );
  const [day, setDay] = useState(() => {
      const param = new URLSearchParams(window.location.search).get("day");
      return param &&
        /^\d{4}-\d{2}-\d{2}$/.test(param) &&
        param <= today() &&
        dayjs(param).format("YYYY-MM-DD") === param
        ? param
        : dayjs(today()).subtract(1, "day").format("YYYY-MM-DD");
    }),
    [q, setQ] = useState(""),
    [status, setStatus] = useState("issues"),
    [page, setPage] = useState(1);
  const [preview, setPreview] = useState<Preview>(),
    [busy, setBusy] = useState(false),
    [active, setActive] = useState<Row>(),
    [order, setOrder] = useState<string>(),
    [voucher, setVoucher] = useState(""),
    [reason, setReason] = useState("");
  const [trialResult, setTrialResult] = useState<TrialResult>();
  const file = useRef<File>();
  const {
    data,
    refresh: refreshDay,
    placeholder,
  } = useFinance<Totals & { rows: Row[] }>("sqb/list", { day });
  const [request, follow] = useState<{ key: string }>();
  const [jump, setJump] = useState(false);
  useEffect(() => {
    if (!jump || data?.day !== day) return;
    const heading = document.getElementById("sqb-transactions");
    const panel = heading?.closest("details");
    if (panel) panel.open = true;
    heading?.scrollIntoView({ behavior: "smooth" });
    setJump(false);
  }, [data, day, jump]);
  const [revision, bump] = useState(0);
  const refresh = () => {
    refreshDay();
    bump((v) => v + 1);
  };
  const all = data?.rows || [],
    issues = all.filter(problem),
    filtered = all.filter(
      (r) =>
        (status === "all" ||
          (status === "issues" ? problem(r) : status === r.status)) &&
        [
          kindName(r.receipt),
          r.receipt?.serial,
          r.receipt?.staff,
          ...(r.receipt?.refs || []),
          ...(r.bill?.refs || []),
          ...(r.candidates || []).flatMap((c) => [
            kindName(c),
            c.serial,
            c.staff,
            ...c.refs,
          ]),
        ]
          .join(" ")
          .toLowerCase()
          .includes(q.trim().toLowerCase())
    );
  const system = all.reduce((a, r) => a + (r.receipt?.cents || 0), 0);

  const explained = all.reduce(
    (s, r) =>
      r.status === "recovered"
        ? s + (r.bill?.cents || 0) - (r.receipt?.cents || 0)
        : s,
    0
  );

  const breakdown = Object.entries(kinds).map(([kind, label]) => {
    const entries = all.filter((r) => r.receipt?.kind === kind);
    return {
      label,
      count: entries.length,
      cents: entries.reduce((sum, r) => sum + r.receipt!.cents, 0),
    };
  });
  const pick = (v: string) => {
    setStatus(v);
    setPage(1);
  };
  const importFile = async (confirm?: string) => {
    if (!file.current || busy) return;
    const body = new FormData();
    body.append("file", file.current);
    if (confirm) body.append("confirm", confirm);
    setBusy(true);
    try {
      const res = await financePost<Preview>("sqb/import", body);
      if (!res?.days?.length || !res.token) throw new Error("账单预览不可用");
      if (!confirm) {
        setPreview(res);
        return;
      }
      setDay(res.days[res.days.length - 1]);
      setQ("");
      pick("issues");
      setPreview(undefined);
      refresh();
      message.success("新增 " + res.count + " 笔，已同步每日账单");
    } catch (e) {
      message.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const mode = data?.syncMode;
  async function sync(confirmation?: string) {
    if (!mode || mode === "off" || busy) return;
    setBusy(true);
    try {
      const r = await financePost<{
        day: string;
        count: number;
        added: number;
        net: number | null;
        confirmation?: string;
        previous?: Previous;
        details?: TrialResult["details"];
        trial?: Preview["trial"];
      }>("sqb/sync", {
        day,
        mode: confirmation ? "confirmPreview" : mode,
        confirmation,
      });
      if (confirmation || mode === "import") {
        setTrialResult(undefined);
        pick("issues");
        setQ("");
        refresh();
        message.success(
          r.added
            ? "已保存 " + r.added + " 笔流水，正在核对"
            : "已有相同账单，已重新加载"
        );
        return;
      }
      if (
        mode === "preview" &&
        r.day === day &&
        r.added === 0 &&
        r.trial &&
        r.details &&
        r.net != null
      ) {
        setTrialResult({
          day: r.day,
          count: r.count,
          net: r.net,
          trial: r.trial,
          confirmation: r.confirmation,
          previous: r.previous,
          details: r.details,
        });
        return;
      }
      refresh();
      Modal.info({
        title: r.day + (r.added ? " 已同步" : " 核对结果"),
        content: (
          <>
            {r.count} 笔 ·{" "}
            {r.added
              ? "新增 " + r.added + " 笔"
              : r.net === null
              ? "已全部导入"
              : "仅试算，未入账"}
            {r.net !== null && <p>账单净收 ¥{money(r.net)}</p>}
            {r.trial && (
              <p>
                系统 {r.trial.systemCount} 笔 · 净差{" "}
                <Difference value={r.trial.difference} /> · 待确认{" "}
                {r.trial.candidates} 笔
              </p>
            )}
          </>
        ),
        okText: "知道了",
      });
    } catch (e) {
      message.error(errorText(e));
      refresh();
    } finally {
      setBusy(false);
    }
  }
  async function review(undo?: number) {
    if (!active || busy) return;
    setBusy(true);
    try {
      await financePost("sqb/review", {
        day,
        undo,
        lineKey: active.bill?.key,
        receiptId: active.basis ? order : active.receipt?.id || order,
        reason,
        reference: voucher.trim(),
      });
      setActive(undefined);
      setPage(1);
      refresh();
      message.success(undo ? "已撤销处理" : "已保存处理记录");
    } catch (e) {
      message.error(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const candidates = all
    .filter(
      (r) =>
        (r.status === "systemOnly" ||
          (r.basis && r.receipt?.cents === active?.bill?.cents)) &&
        r.receipt &&
        r.receipt.cents === active?.bill?.cents
    )
    .map((r) => r.receipt!);
  const linked =
    (active?.basis ? undefined : active?.receipt) ||
    candidates.find((r) => r.id === order);
  const input = useRef<HTMLInputElement>(null);
  if (manage && trialResult)
    return (
      <main className="funds sqb-book">
        <TrialDetails
          result={trialResult}
          busy={busy}
          save={() => sync(trialResult.confirmation)}
          canOpen={canViewOrderDetail}
          exit={() => {
            setTrialResult(undefined);
            refresh();
          }}
        />
      </main>
    );
  return (
    <main className="funds sqb-book">
      <header>
        <div>
          <h1>收钱吧逐笔对账</h1>按北京时间核对每日收款
        </div>
        <Space wrap>
          <DatePicker
            disabled={busy}
            value={dayjs(day)}
            allowClear={false}
            inputReadOnly
            disabledDate={(v) => v.format("YYYY-MM-DD") > today()}
            onChange={(v) => {
              if (v) setDay(v.format("YYYY-MM-DD"));
              pick("issues");
              setQ("");
            }}
          />
          <Button
            aria-label="重新核对"
            icon={<ReloadOutlined />}
            onClick={refresh}
          />
          {manage && mode && mode !== "off" && (
            <Popconfirm
              title={
                mode === "preview"
                  ? "从收钱吧抓取并试算？"
                  : "抓取并导入 " + day + " 的完整流水？"
              }
              description="仅支持近七个已结束交易日，昨日流水于北京时间 15 点后可用。"
              onConfirm={() => sync()}
              okText="继续"
              cancelText="取消"
            >
              <Button disabled={busy || day >= today()}>
                {mode === "preview" ? "抓取试算" : "同步收钱吧"}
              </Button>
            </Popconfirm>
          )}
          {manage && (
            <Button
              disabled={busy}
              type={data?.count ? "default" : "primary"}
              icon={<UploadOutlined />}
              loading={busy && !active}
              onClick={() => input.current?.click()}
            >
              导入账单
            </Button>
          )}
          <input
            type="file"
            ref={input}
            hidden
            accept=".csv,.xlsx"
            onChange={(e) => {
              file.current = e.target.files?.[0];
              e.target.value = "";
              if (file.current) {
                if (file.current.size > 5242880)
                  return message.error("文件不可超过 5 MB");
                void importFile();
              }
            }}
          />
        </Space>
      </header>
      {manage && !data?.count && mode && mode !== "off" && (
        <p>
          云端采集 ·{" "}
          {mode === "preview"
            ? "抓取仅试算，确认保存后可继续核对"
            : "导入模式，已有日账不会覆盖"}
          　
          <Button
            type="link"
            disabled={busy}
            onClick={() => {
              setDay(dayjs(today()).subtract(1, "day").format("YYYY-MM-DD"));
              pick("issues");
              setQ("");
            }}
          >
            查看昨日
          </Button>
        </p>
      )}
      {!!data?.count && data.day === day && (
        <Analysis
          key={day + revision}
          follow={(key) => follow({ key })}
          cash={data.gross - data.refund}
          system={system}
          explained={explained}
          day={day}
          manage={manage}
          canOpen={canViewOrderDetail}
          refresh={refresh}
          inspect={(d, q) => {
            setDay(d);
            pick("all");
            setQ(q);
            setJump(true);
          }}
        />
      )}
      {data && (
        <FollowUp
          request={request}
          consumed={() => follow(undefined)}
          key={day + revision}
          day={day}
          manage={manage}
          canOpen={canViewOrderDetail}
          refresh={refresh}
          inspect={(i) => {
            setDay(i.day);
            pick("all");
            setQ(i.row.receipt?.serial || i.row.bill?.refs[0] || "");
            setActive(i.row);
            setOrder(i.row.basis ? i.row.receipt?.id : undefined);
            setReason("");
            setVoucher("");
          }}
        />
      )}
      {!data ? (
        placeholder
      ) : (
        <>
          {!data.count && (
            <Alert
              style={{ marginBottom: 16 }}
              type="info"
              showIcon
              message="当天尚未导入收钱吧明细"
              description={
                manage && mode === "preview"
                  ? "点击抓取试算，核对后选择保存账单并核对。之前未保存的试算需要重新抓取。"
                  : "尚无可核对的流水，未导入前不会计算差额。"
              }
            />
          )}
          <details className="sqba-fold" open={!data.count}>
            <summary>
              查看当天全部记录 · 系统 {all.filter((r) => r.receipt).length}{" "}
              笔，收钱吧 {data.count} 笔
            </summary>
            <p>
              系统净收 ¥{money(system)}　
              {data.count > 0 && (
                <>
                  收钱吧收款 ¥{money(data.gross)}　退款 ¥{money(data.refund)}
                  　手续费{" "}
                  {data.unknown === data.count
                    ? "未提供"
                    : "¥" + money(data.fee)}
                </>
              )}
            </p>
            {breakdown.some((item) => item.count) && (
              <section className="sqb-kinds" aria-label="系统收支分类">
                {breakdown.map((item) => (
                  <div key={item.label}>
                    <small>
                      {item.label} · {item.count} 笔
                    </small>
                    <strong>{money(item.cents)}</strong>
                  </div>
                ))}
              </section>
            )}
            <PreviousUnpaid
              previous={data.previous}
              canOpen={canViewOrderDetail}
            />
            <section>
              <header>
                <h2 id="sqb-transactions">
                  {data.count ? "交易核查" : "系统收款记录（待同步）"}
                </h2>
                <Button
                  disabled={!data.count || !filtered.length}
                  onClick={() => download(filtered, day)}
                >
                  导出筛选结果
                </Button>
              </header>
              <div className="sqb-tools">
                <Select
                  aria-label="匹配状态"
                  value={status}
                  onChange={pick}
                  style={{ width: 158 }}
                  options={Object.entries({
                    issues: "待核查记录",
                    all: "全部记录",
                    ...labels,
                  }).map(([value, label]) => ({
                    value,
                    label:
                      label +
                      " · " +
                      (value === "all"
                        ? all.length
                        : value === "issues"
                        ? issues.length
                        : all.filter((r) => r.status === value).length),
                  }))}
                />
                <Input.Search
                  value={q}
                  allowClear
                  placeholder="搜索流水、订单号、类型或经手人"
                  onChange={(e) => {
                    setQ(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
              {!filtered.length && (
                <Empty
                  description={
                    q
                      ? "未找到相关流水"
                      : status === "issues" && data.count
                      ? "当天没有待核查记录"
                      : "暂无符合条件的记录"
                  }
                />
              )}
              {filtered.slice((page - 1) * 15, page * 15).map((r, i) => (
                <div className="sqb-item" key={i}>
                  <div>
                    <Tag
                      color={
                        problem(r)
                          ? r.status === "candidate"
                            ? "orange"
                            : "red"
                          : "green"
                      }
                    >
                      {labels[r.status]}
                    </Tag>
                    {(r.bill || r.receipt)?.time.slice(11)}
                    <small>{ref(r)}</small>
                    {r.basis && (
                      <small>
                        {r.basis === "dispatch" ? "首次派单" : "交易时间"}{" "}
                        {r.at?.slice(11)}　相差 {Math.abs(r.delay || 0)} 秒
                      </small>
                    )}
                    {r.status === "candidate" && (
                      <small>
                        {r.evidence === "reference" ? "流水号候选" : "同额候选"}{" "}
                        · {r.candidateCount ?? r.candidates?.length} 笔
                        {r.candidates?.some((c) => c.shared) && " · 多笔争用"}
                      </small>
                    )}
                  </div>
                  <div>
                    {kindName(r.receipt) || "系统订单"}
                    <b>{r.receipt?.serial || "—"}</b>
                    {!!data.count &&
                      (r.bill?.cents || 0) !== (r.receipt?.cents || 0) && (
                        <small>
                          差额{" "}
                          <Difference
                            value={
                              (r.bill?.cents || 0) - (r.receipt?.cents || 0)
                            }
                          />
                        </small>
                      )}
                    {r.candidates?.some((c) => !c.time.startsWith(day)) && (
                      <Tag color="orange">跨日线索</Tag>
                    )}
                    <small>{r.receipt?.staff || ""}</small>
                  </div>
                  <div>
                    账单金额<b>{amount(r.bill?.cents)}</b>
                  </div>
                  <div>
                    系统金额<b>{amount(r.receipt?.cents)}</b>
                  </div>
                  <Button
                    onClick={() => {
                      setActive(r);
                      setOrder(r.basis ? r.receipt?.id : undefined);
                      setReason("");
                      setVoucher("");
                    }}
                  >
                    {data.count && r.status !== "matched" && manage
                      ? "核查"
                      : "详情"}
                  </Button>
                </div>
              ))}
              <Pagination
                current={page}
                pageSize={15}
                total={filtered.length}
                hideOnSinglePage
                showSizeChanger={false}
                onChange={setPage}
              />
            </section>
          </details>
        </>
      )}
      <Modal
        title="确认导入账单"
        open={!!preview}
        onCancel={() => {
          if (!busy) setPreview(undefined);
        }}
        okText="确认导入"
        okButtonProps={{ disabled: !preview?.count }}
        confirmLoading={busy}
        onOk={() => importFile(preview?.token)}
        cancelText="取消"
      >
        {preview && (
          <>
            <h3>
              {preview.days[0]} 至 {preview.days[preview.days.length - 1]}
            </h3>
            <p>
              新增 {preview.count} 笔 · 重复 {preview.duplicates} 笔 ·
              排除非成功记录 {preview.skipped} 笔
            </p>
            <p>
              新增收款 ¥{money(preview.gross)}　退款 ¥{money(preview.refund)}
              　手续费 ¥{money(preview.fee)}
            </p>
            {preview.verified && (
              <p>原表汇总校验通过 · 全表结算 ¥{amount(preview.settlement)}</p>
            )}
            {preview.trial && (
              <Alert
                type={preview.trial.systemCount ? "info" : "warning"}
                showIcon
                message={
                  preview.trial.systemCount
                    ? "整份文件与当天系统流水试算（不含人工处理）"
                    : "当天系统没有可核对的流水，请检查日期与数据环境"
                }
                description={
                  preview.trial.systemCount ? (
                    <>
                      系统 {preview.trial.systemCount} 笔 · 净收 ¥
                      {money(preview.trial.systemNet)} · 净差{" "}
                      <Difference value={preview.trial.difference} />
                      <br />
                      匹配 {preview.trial.matched} · 待确认{" "}
                      {preview.trial.candidates}（其中多笔冲突{" "}
                      {preview.trial.ambiguous}）<br />
                      金额不符 {preview.trial.amount} · 仅账单{" "}
                      {preview.trial.billOnly} · 仅系统{" "}
                      {preview.trial.systemOnly}
                    </>
                  ) : (
                    "缺少系统流水时无法判断是否漏单。"
                  )
                }
              />
            )}
            {preview.sample.map((l) => (
              <p key={l.key} style={{ overflowWrap: "anywhere" }}>
                {l.time}　{money(l.cents)} 元<br />
                {l.refs.join(" / ")}
              </p>
            ))}
            <Alert
              type="warning"
              showIcon
              message="请核对样例和金额。导入后按当日全部已导入明细更新日账单，原手填版本留存。请确保覆盖完整营业日。"
            />
          </>
        )}
      </Modal>
      <Drawer
        title={active && labels[active.status]}
        width={480}
        open={!!active}
        onClose={() => {
          if (!busy) setActive(undefined);
        }}
      >
        {active && (
          <div className="sqb-detail">
            {!!data?.count && (
              <h3>
                账单减系统　
                <Difference
                  value={
                    (active.bill?.cents || 0) - (active.receipt?.cents || 0)
                  }
                />
              </h3>
            )}
            <h3>收钱吧　{amount(active.bill?.cents)}</h3>
            <p>
              {active.bill?.time || "无对应账单"}
              <br />
              {active.bill?.refs.join(" / ")}
            </p>
            <SwapOutlined />
            <h3>系统订单　{amount(linked?.cents)}</h3>
            {linked && orderLink(linked)}
            <p>
              {linked
                ? [linked.time, linked.staff, ...linked.refs].join(" · ")
                : "尚未关联"}
            </p>
            {data?.day === day && problem(active) && (
              <section>
                {[
                  ...(data.context || []),
                  ...(data.previous?.orders || []).map((o) => ({
                    ...o,
                    kind: "前日待收款",
                  })),
                ]
                  .filter(
                    (o) =>
                      o.orderId !== active.receipt?.orderId &&
                      o.cents > 0 &&
                      [
                        active.bill?.cents,
                        active.receipt?.cents,
                        Math.abs(
                          (active.bill?.cents || 0) -
                            (active.receipt?.cents || 0)
                        ),
                      ].includes(o.cents)
                  )
                  .map((o) => (
                    <p key={o.orderId}>
                      <Tag>同额线索 · {o.kind}</Tag>
                      {canViewOrderDetail ? (
                        <a
                          href={"/orders/" + o.orderId}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {o.serial} ↗
                        </a>
                      ) : (
                        o.serial
                      )}{" "}
                      · ¥{money(o.cents)}
                      <br />
                      {o.time} · {o.staff}
                    </p>
                  ))}
              </section>
            )}
            {!!active.candidates?.length && (
              <Alert
                type="info"
                message={
                  active.evidence === "reference"
                    ? "流水号跨日或有多个关联，请人工核实"
                    : "这里列出时间接近的同额记录。排查分析会继续查找当天其他时间的收款。"
                }
                description={
                  (active.candidateCount || 0) > 10
                    ? "仅显示最近 10 笔，可在下方搜索当天订单"
                    : undefined
                }
              />
            )}
            {active.candidates?.map((c) => (
              <p key={c.id}>
                {c.time.startsWith(day) ? "候选" : "跨日候选"} · {orderLink(c)}{" "}
                · {c.time} · ¥{money(c.cents)} · {c.staff || "经手人未知"}{" "}
                {c.delay != null && (
                  <Tag>
                    {c.delay === 0
                      ? "同时"
                      : "系统" +
                        (c.delay > 0 ? "晚" : "早") +
                        Math.floor(Math.abs(c.delay) / 60) +
                        "分" +
                        (Math.abs(c.delay) % 60) +
                        "秒"}
                  </Tag>
                )}
                {c.shared && <Tag color="orange">多笔争用</Tag>}
                {manage && candidates.some((x) => x.id === c.id) && (
                  <Button type="link" onClick={() => setOrder(c.id)}>
                    选用
                  </Button>
                )}
              </p>
            ))}
            {manage && !!data?.count && problem(active) && (
              <Button
                onClick={() => {
                  setActive(undefined);
                  follow({ key: active.receipt?.id || active.bill?.key || "" });
                }}
              >
                跟进核查
              </Button>
            )}
            {active.decision ? (
              <>
                <p>
                  处理人 #{active.decision.operatorId}　{active.decision.reason}
                </p>
                {manage &&
                  active.status !== "recovered" &&
                  active.status !== "grouped" && (
                    <Popconfirm
                      title="撤销并重新核对？"
                      onConfirm={() => review(active.decision!.id)}
                    >
                      <Button>撤销处理</Button>
                    </Popconfirm>
                  )}
              </>
            ) : (
              manage &&
              !!data?.count &&
              active.status !== "matched" &&
              active.status !== "amount" &&
              active.bill && (
                <>
                  {(!active.receipt || active.basis) && (
                    <Select
                      showSearch
                      optionFilterProp="label"
                      style={{ width: "100%" }}
                      allowClear
                      placeholder="选择当天同额系统订单"
                      value={order}
                      onChange={setOrder}
                      options={candidates.map((c) => ({
                        value: c.id,
                        label:
                          orderText(c) +
                          (all.some(
                            (row) => row.basis && row.receipt?.id === c.id
                          )
                            ? "（时间试配）"
                            : "") +
                          " · " +
                          c.time.slice(11) +
                          " · ¥" +
                          money(c.cents),
                      }))}
                    />
                  )}
                  <p>
                    仅可关联同额流水。漏收、跨日补收或金额不符请在跨日待核查中跟进。
                  </p>
                  <Input
                    placeholder="按付款凭证输入完整流水号"
                    maxLength={128}
                    value={voucher}
                    onChange={(e) => setVoucher(e.target.value)}
                  />
                  <Input.TextArea
                    rows={3}
                    maxLength={200}
                    placeholder="填写核查原因或处理结果"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                  <Button
                    type="primary"
                    style={{ marginTop: 16 }}
                    loading={busy}
                    disabled={
                      !reason.trim() ||
                      !voucher.trim() ||
                      !linked ||
                      active.bill.cents !== linked.cents
                    }
                    onClick={() => review()}
                  >
                    确认同额关联
                  </Button>
                </>
              )
            )}
          </div>
        )}
      </Drawer>
    </main>
  );
}
