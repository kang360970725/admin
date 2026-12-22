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
import DailyTotals, { dailyTotals, type DailyCheck } from "./DailyTotals";
import { Difference, PreviousUnpaid, type Previous } from "./Difference";
import FollowUp from "./FollowUp";
import MonthPreview from "./MonthPreview";
import HourlyAudit from "./HourlyAudit";
import MergePayment, { canMerge } from "./MergePayment";
import "./operations.less";
import Pool, { type Summary } from "./Pool";
import { RefundInfo, type RefundTrace } from "./RefundInfo";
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
  orderStatus?: string;
  refundStatus?: string;
  channelLabel?: string;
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
  refundTrace?: RefundTrace;
  refundEffect?: number;
  poolUsed?: number;
  poolStale?: boolean;
  balance?: {
    claim?: string;
    gameId: string;
    cents: number;
    serials: string[];
    memberCode?: string;
    rechargeNo?: string;
  };
  mergeLocked?: boolean;
  groupId?: string;
  groupKind?: string;
  duplicateAdjustment?: number;
  exchangeAdjustment?: number;
  exchangeSerial?: string;
  exchangeLink?: {
    originalDay: string;
    originalReference: string;
    newDay: string;
    newSerial: string;
    extraReference?: string;
  };
  exchangeStale?: boolean;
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
  check?: DailyCheck;
  syncSource?: { automatic: boolean; at: string };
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
  syncBlocked?: boolean;
  syncBlockedReason?: string;
  syncHint?: string;
  syncAttempt?: { day: string; at: string; message: string };
  dailyCatchupDays?: number;
  syncSchedule?: { from: string | null; times: string[] };
  pool?: Summary;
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
  BALANCE_NOTE: "客服余额留存",
  OTHER_INCOME: "其他收入",
};
const kindName = (r?: Order) => (r ? kinds[r.kind || ""] || "系统收款" : "");
const orderText = (r?: Order) =>
  r ? [kindName(r), r.channelLabel, r.serial].filter(Boolean).join(" · ") : "—";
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
const remaining = (r: Row) =>
  (r.bill?.cents || 0) -
  (r.receipt?.cents || 0) -
  (r.refundEffect || 0) -
  (r.bill ? 1 : -1) * (r.poolUsed || 0);
const statusText = (r: Row) =>
  r.poolStale
    ? "核销待复核"
    : r.poolUsed
    ? r.status === "grouped"
      ? "资金池已核销"
      : "部分核销"
    : r.refundTrace?.block
    ? "退款需复核"
    : r.refundEffect
    ? r.refundEffect < 0
      ? "已关联原款"
      : r.refundTrace?.net
      ? "部分退款待分配"
      : "全额退款"
    : labels[r.status];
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
      "资金池已核销",
      "退款归因调整",
      "原收款流水",
      "关联退款流水",
      "归因后差额",
      "候选记录",
      "收款渠道",
    ],
    ...rows.map((r) => [
      statusText(r),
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
      ((r.poolUsed || 0) / 100).toFixed(2),
      (-(r.refundEffect || 0) / 100).toFixed(2),
      r.refundTrace?.payment.ref,
      r.refundTrace?.refunds.map((f) => f.ref).join(" / "),
      (remaining(r) / 100).toFixed(2),
      r.candidates
        ?.map(
          (c) => orderText(c) + " " + c.time + " ¥" + (c.cents / 100).toFixed(2)
        )
        .join(" / "),
      r.receipt?.channelLabel,
    ]),
  ];
  const text = lines
    .map((l) =>
      l
        .map(
          (v = "", i) =>
            '"' +
            ((i < 6 || i === 9 || i >= 12) && /^\s*[=+@-]/.test(v) ? "'" : "") +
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
  const {
    canManageExpenses: manage,
    canViewOrderDetail,
    canReconcileStored,
  } = useAccess();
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
  // Keep unsaved trials in this page only. Never persist customer data in browser storage.
  const trials = useRef(new Map<string, TrialResult>());
  const [merge, setMerge] = useState<{ day: string; seed?: Row }>();
  const [savingDay, setSavingDay] = useState<string>();
  const syncing = useRef(false);
  const file = useRef<File>();
  const [historyTarget, setHistoryTarget] = useState<{
    day: string;
    serial: string;
  }>();
  const closeImport = () => {
    setPreview(undefined);
    setHistoryTarget(undefined);
    file.current = undefined;
  };
  const {
    data: response,
    refresh: refreshDay,
    placeholder,
  } = useFinance<Totals & { rows: Row[] }>("sqb/list", { day });
  const data = response?.day === day ? response : undefined;
  useEffect(() => {
    if (response?.day && response.count) {
      trials.current.delete(response.day);
      setSavingDay((d) => (d === response.day ? undefined : d));
    }
  }, [response]);
  const [request, follow] = useState<{
    key: string;
    cardId?: string;
    peerId?: string;
  }>();
  const [jump, setJump] = useState(false);
  useEffect(() => {
    if (!jump || data?.day !== day) return;
    const heading = document.getElementById("sqb-transactions");
    const panel = heading?.closest("details");
    if (panel) panel.open = true;
    heading?.scrollIntoView({ behavior: "smooth" });
    setJump(false);
  }, [data, day, jump]);
  const [poolQuery, setPoolQuery] = useState("");
  const [seed, setSeed] = useState<import("./GroupPreview").SplitSeed>();
  const [poolDay, openPool] = useState<string>();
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
          r.exchangeSerial,
          r.exchangeLink?.newSerial,
          r.exchangeLink?.originalReference,
          r.exchangeLink?.extraReference,
          r.receipt?.serial,
          r.receipt?.staff,
          ...(r.receipt?.refs || []),
          ...(r.bill?.refs || []),
          r.refundTrace?.payment.ref,
          ...(r.refundTrace?.refunds || []).map((f) => f.ref),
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
  const credits = all.filter(
    (row) =>
      row.groupKind === "customerBalance" &&
      row.receipt?.id.startsWith("CREDIT:")
  );
  const system = all.reduce((a, r) => a + (r.receipt?.cents || 0), 0);

  const check = data?.count && day >= "2026-12-20"
    ? data.check ?? dailyTotals(data)
    : undefined;

  const exchangeAdjustment = all.reduce(
    (sum, r) => sum + (r.exchangeAdjustment || 0),
    0
  );
  const explained = all.reduce(
    (s, r) =>
      r.status === "recovered"
        ? s + (r.bill?.cents || 0) - (r.receipt?.cents || 0)
        : s,
    0
  );

  const breakdown = Object.entries(kinds)
    .filter(
      ([kind]) =>
        !["BALANCE_NOTE", "OTHER_INCOME"].includes(kind) ||
        all.some((r) => r.receipt?.kind === kind)
    )
    .map(([kind, label]) => {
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
    if (!manage || !file.current || busy) return;
    const body = new FormData();
    body.append("file", file.current);
    if (historyTarget) body.append("historyDay", historyTarget.day);
    if (confirm) body.append("confirm", confirm);
    setBusy(true);
    try {
      const res = await financePost<Preview>("sqb/import", body);
      if (!res?.days?.length || !res.token) throw new Error("账单预览不可用");
      if (
        historyTarget &&
        (!res.verified ||
          res.duplicates ||
          res.days.length !== 1 ||
          res.days[0] !== historyTarget.day)
      ) {
        message.error("请重新选择 " + historyTarget.day + " 的完整原始账单");
        return;
      }
      if (!confirm) {
        setPreview(res);
        return;
      }
      closeImport();
      if (historyTarget) {
        trials.current.delete(historyTarget.day);
        message.success(
          "已补录 " +
            historyTarget.day +
            " 的 " +
            res.count +
            " 笔流水，请重新核实换单"
        );
      } else {
        setDay(res.days[res.days.length - 1]);
        setQ("");
        pick("issues");
        message.success("新增 " + res.count + " 笔，已同步每日账单");
      }
      refresh();
    } catch (e) {
      message.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const yesterday = dayjs(today()).subtract(1, "day").format("YYYY-MM-DD");
  const mode = data?.syncMode;
  const saved = !!data?.count || savingDay === day;
  const blocked = saved || data?.syncBlocked || day >= today();
  const pending =
    mode === "preview" && !blocked ? trials.current.get(day) : undefined;
  const schedule = data?.syncSchedule;
  const group =
    active?.groupId && active.status === "grouped"
      ? all.filter((r) => r.groupId === active.groupId)
      : [];
  const exchangeTotal = group.reduce(
    (sum, r) => sum + (r.exchangeAdjustment || 0),
    0
  );
  async function sync(confirmation?: string) {
    if (
      !manage ||
      !mode ||
      mode === "off" ||
      busy ||
      syncing.current ||
      blocked
    )
      return;
    if (pending && !confirmation) {
      setTrialResult(pending);
      return;
    }
    syncing.current = true;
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
        trials.current.delete(day);
        setSavingDay(day);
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
        const result = {
          day: r.day,
          count: r.count,
          net: r.net,
          trial: r.trial,
          confirmation: r.confirmation,
          previous: r.previous,
          details: r.details,
        };
        trials.current.set(day, result);
        setTrialResult(result);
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
      if (confirmation) {
        trials.current.delete(day);
        setTrialResult(undefined);
      }
      message.error(errorText(e));
      refresh();
    } finally {
      syncing.current = false;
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
          <h1>收钱吧逐笔对账</h1>
          按北京时间核对外部收款及充值，储值消费单独核算。
          {canReconcileStored && (
            <a href={"/finance/stored-value?day=" + day}>查看储值余额对账 ↗</a>
          )}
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
          {day !== yesterday && (
            <Button
              type="link"
              disabled={busy}
              onClick={() => {
                setDay(yesterday);
                pick("issues");
                setQ("");
              }}
            >
              查看昨日
            </Button>
          )}
          <Button
            aria-label="重新核对"
            title="用已保存的账单重新核对，不抓取流水"
            disabled={busy}
            icon={<ReloadOutlined />}
            onClick={refresh}
          />
          {manage && <MonthPreview day={day} busy={busy} canOpen={canViewOrderDetail} />}
          {saved && <Tag color="success">已保存账单</Tag>}
          {manage && pending && (
            <Button disabled={busy} onClick={() => setTrialResult(pending)}>
              查看试算
            </Button>
          )}
          {manage && !blocked && !pending && mode && mode !== "off" && (
            <Popconfirm
              key={day}
              disabled={busy}
              title={
                mode === "preview"
                  ? "从收钱吧抓取并试算？"
                  : "抓取并导入 " + day + " 的完整流水？"
              }
              description="交易日次日北京时间 15 点后可抓取。历史月度试算始终只读。"
              onConfirm={() => sync()}
              okText="继续"
              cancelText="取消"
            >
              <Button disabled={busy} loading={syncing.current}>
                {mode === "preview" ? "抓取试算" : "同步收钱吧"}
              </Button>
            </Popconfirm>
          )}
          {manage && (
            <Button
              disabled={busy}
              type={data?.count ? "default" : "primary"}
              icon={<UploadOutlined />}
              loading={busy && !active && !syncing.current}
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
              if (!e.target.files?.[0] || busy) return;
              setPreview(undefined);
              file.current = e.target.files[0];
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
      {manage && schedule && (
        <details className="sqb-schedule">
          <summary>
            采集状态 ·{" "}
            <strong>
              {mode === "import" && schedule.from
                ? "自动入账已开启"
                : "自动入账未开启"}
            </strong>
          </summary>
          {data?.syncHint && <div>{data.syncHint}</div>}
          <div>
            {schedule.from && schedule.times.length
              ? `北京时间每天 ${schedule.times.join("、")} ${
                  mode === "import" ? "自动入账" : "自动试算（不保存）"
                }，定时检查近 ${data?.dailyCatchupDays || 7} 个已结束交易日，自 ${
                  schedule.from
                } 起，已有日账或流水会跳过。`
              : mode === "off"
              ? "云端采集未启用"
              : "仅手动采集，未启用定时任务"}
          </div>
          {schedule.from && mode === "import" && (
            <div>
              昨日账单 {yesterday} ·{" "}
              {schedule.from > yesterday
                ? "早于配置的起始日"
                : day === yesterday && saved
                ? "已保存"
                : "次日 15:15 起巡检，服务恢复后补查"}
            </div>
          )}
          {data?.syncAttempt && (
            <div>
              当前实例最近巡检 ·{" "}
              {new Date(Date.parse(data.syncAttempt.at) + 28800000)
                .toISOString()
                .slice(5, 16)
                .replace("T", " ")}{" "}
              · 交易日 {data.syncAttempt.day} · {data.syncAttempt.message}
              {data.syncAttempt.day === day && data.syncSource && (
                <div>
                  当日账单已由{data.syncSource.automatic ? "自动任务" : "人工操作"}保存并通过完整性校验，无需重复采集。
                </div>
              )}
            </div>
          )}
        </details>
      )}
      {data && check && (
        <DailyTotals
          check={check}
          source={data.syncSource}
          fallback={!data.check}
          canOpen={canViewOrderDetail}
        />
      )}
      {manage && !!data?.count && (
        <MergePayment
          day={day}
          rows={all}
          open={merge?.day === day}
          seed={merge?.seed}
          canOpen={canViewOrderDetail}
          close={() => setMerge(undefined)}
          refresh={refresh}
        />
      )}
      {!!data?.count && data.day === day && (
        <Analysis
          key={`analysis:${day}:${revision}`}
          merge={() => setMerge({ day })}
          importHistory={(date, serial) => {
            if (!manage || busy || date >= day) return;
            closeImport();
            setHistoryTarget({ day: date, serial });
          }}
          follow={(key, cardId, peerId) => follow({ key, cardId, peerId })}
          check={check}
          cash={data.gross - data.refund}
          system={system}
          duplicateAdjustment={all.reduce(
            (n, r) => n + (r.duplicateAdjustment || 0),
            0
          )}
          exchangeAdjustment={exchangeAdjustment}
          rows={all}
          openPool={(hint) => {
            setPoolQuery("");
            setSeed(hint);
            openPool(day);
          }}
          pool={data.pool}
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
      {!!data?.count && data.pool && (
        <Pool
          key={day + ":" + (poolDay === day)}
          day={day}
          seed={seed?.day === day ? seed : undefined}
          open={poolDay === day}
          historyQuery={poolQuery}
          close={() => {
            openPool(undefined);
            setSeed(undefined);
            setPoolQuery("");
          }}
          manage={manage}
          canOpen={canViewOrderDetail}
          refresh={refresh}
        />
      )}
      {!!credits.length && (
        <div className="sqb-credit-summary">
          <strong>
            当天已核实多付及认领 ¥
            {money(credits.reduce((n, r) => n + (r.receipt?.cents || 0), 0))}
          </strong>
          {credits.some((r) => r.receipt?.kind === "RECHARGE") && (
            <span>
              已充值 ¥
              {money(
                credits.reduce(
                  (n, r) =>
                    n + (r.receipt?.kind === "RECHARGE" ? r.receipt.cents : 0),
                  0
                )
              )}
            </span>
          )}
          {credits.some((r) => r.receipt?.kind === "OTHER_INCOME") && (
            <span>
              其他收入 ¥
              {money(
                credits.reduce(
                  (s, r) =>
                    s +
                    (r.receipt?.kind === "OTHER_INCOME" ? r.receipt.cents : 0),
                  0
                )
              )}
            </span>
          )}
          {credits.some((r) => r.receipt?.kind === "BALANCE_NOTE") && (
            <span>
              客服留存，未充值 ¥
              {money(
                credits.reduce(
                  (n, r) =>
                    n +
                    (r.receipt?.kind === "BALANCE_NOTE" ? r.receipt.cents : 0),
                  0
                )
              )}
            </span>
          )}
        </div>
      )}
      <HourlyAudit canOpen={canViewOrderDetail} />
      {data && (
        <FollowUp
          request={request}
          consumed={() => follow(undefined)}
          key={`follow:${day}:${revision}`}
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
          {!saved && (
            <Alert
              style={{ marginBottom: 16 }}
              type="info"
              showIcon
              message={
                pending ? "当天已试算，尚未保存" : "当天尚未导入收钱吧明细"
              }
              description={
                pending
                  ? "点击「查看试算」继续核对，确认后保存账单。离开本页后试算结果不保留。"
                  : manage && data.syncBlockedReason
                  ? data.syncBlockedReason
                  : manage && mode === "preview" && !blocked
                  ? "点击抓取试算，核对后选择保存账单并核对。"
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
              {filtered.slice((page - 1) * 15, page * 15).map((r) => (
                <div
                  className="sqb-item"
                  key={
                    r.decision
                      ? "decision:" + r.decision.id
                      : r.bill
                      ? "bill:" + r.bill.key
                      : "order:" + r.receipt?.id
                  }
                >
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
                      {statusText(r)}
                    </Tag>
                    {(r.bill || r.receipt)?.time.slice(11)}
                    <small>{ref(r)}</small>
                    {!!r.refundEffect && r.refundEffect > 0 && (
                      <small>
                        已退 ¥{money(r.refundEffect)} · 净收 ¥
                        {money(r.refundTrace!.net)}
                      </small>
                    )}
                    {!!r.poolUsed && <small>已核销 ¥{money(r.poolUsed)}</small>}
                    {r.exchangeSerial && (
                      <small>
                        {r.exchangeStale ? "换单已变化，请复核" : "已核验换单"}{" "}
                        · 原单 {r.exchangeSerial}
                      </small>
                    )}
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
                    {kindName(r.receipt) || "系统订单"}{" "}
                    {r.receipt?.channelLabel}
                    <b>{r.receipt?.serial || "—"}</b>
                    {r.status !== "grouped" &&
                      !!data.count &&
                      (r.bill?.cents || 0) !== (r.receipt?.cents || 0) && (
                        <small>
                          差额 <Difference value={remaining(r)} />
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
                    {data.count &&
                    r.status !== "matched" &&
                    r.status !== "grouped" &&
                    manage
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
        title={historyTarget ? "补录历史账单" : "确认导入账单"}
        open={!!preview || !!historyTarget}
        onCancel={() => {
          if (!busy) closeImport();
        }}
        okText={historyTarget ? "确认补录" : "确认导入"}
        okButtonProps={{ disabled: !manage || !preview?.count }}
        confirmLoading={busy}
        onOk={() => importFile(preview?.token)}
        cancelText="取消"
      >
        {historyTarget && (
          <Space direction="vertical" size={12} style={{ width: "100%" }}>
            <Alert
              type="info"
              showIcon
              message={historyTarget.day + " · 原单 " + historyTarget.serial}
              description={
                "请从收钱吧按交易日导出本门店当天全部流水，保留表头和汇总，不筛选客户或金额。补录后继续核查 " +
                day +
                " 的换单，需人工确认才能抵用。"
              }
            />
            <Button
              block
              loading={busy && !preview}
              disabled={busy || !manage}
              icon={<UploadOutlined />}
              onClick={() => input.current?.click()}
            >
              {preview ? "重新选择账单" : "选择账单并预览"}
            </Button>
          </Space>
        )}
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
              message={
                historyTarget
                  ? "请核对日期、笔数和金额，确认后将新增这一天的整份账单。"
                  : "请核对样例和金额。导入后按当日全部已导入明细更新日账单，原手填版本留存。请确保覆盖完整营业日。"
              }
            />
          </>
        )}
      </Modal>
      <Drawer
        title={active && statusText(active)}
        width={480}
        open={!!active}
        onClose={() => {
          if (!busy) setActive(undefined);
        }}
      >
        {active && (
          <div className="sqb-detail">
            {active.status === "grouped" && !!group.length && (
              <section>
                <h3>
                  {active.groupKind === "duplicateVoid"
                    ? "重复派单已冲减 · 未向客户退款"
                    : active.groupKind === "customerBalance"
                    ? group.some((r) => r.receipt?.orderId)
                      ? "客户多付款已核实"
                      : "收款认领已核实"
                    : active.exchangeSerial
                    ? "已核验换单抵用"
                    : "已核验的整组收款"}
                </h3>
                {active.exchangeSerial && (
                  <div style={{ overflowWrap: "anywhere" }}>
                    <p>
                      原单 {active.exchangeSerial} ·{" "}
                      {exchangeTotal < 0
                        ? "原款转出"
                        : exchangeTotal > 0
                        ? "原款抵用"
                        : "退款已计入系统净收"}
                      {exchangeTotal !== 0 &&
                        " ¥" + money(Math.abs(exchangeTotal))}
                    </p>
                    {active.exchangeLink && (
                      <>
                        <p>
                          {active.exchangeLink.originalDay} · 原付款流水
                          <br />
                          {active.exchangeLink.originalReference}
                        </p>
                        <p>
                          {active.exchangeLink.newDay} · 新单{" "}
                          {active.exchangeLink.newSerial}
                          <br />
                          {active.exchangeLink.extraReference
                            ? "补差流水 " + active.exchangeLink.extraReference
                            : "等额换单，无补差流水"}
                        </p>
                      </>
                    )}
                    <small>原始收支及退款状态保持不变。</small>
                  </div>
                )}
                {group.map((r) => (
                  <p key={r.decision?.id}>
                    {r.groupKind === "customerBalance" &&
                      r.receipt?.id.startsWith("CREDIT:") &&
                      (r.receipt.kind === "RECHARGE"
                        ? "已充入会员余额 · "
                        : r.receipt.kind === "OTHER_INCOME"
                        ? "其他收入 · "
                        : "余额留存，未充值 · ")}
                    {r.groupKind === "duplicateVoid" &&
                      (r.duplicateAdjustment
                        ? r.receipt?.kind === "SUPPLEMENT"
                          ? "已撤补款 "
                          : "已退整单 "
                        : "保留收款 ")}
                    {r.receipt ? orderLink(r.receipt) : r.bill?.refs[0]}{" "}
                    {r.receipt && r.bill && " · " + r.bill.refs[0]} · ¥
                    {amount(r.receipt?.cents ?? r.bill?.cents)}
                  </p>
                ))}
                <b>
                  整组差额{" "}
                  <Difference
                    value={group.reduce(
                      (n, r) =>
                        n +
                        (r.bill?.cents || 0) -
                        (r.receipt?.cents || 0) +
                        (r.exchangeAdjustment || 0) +
                        (r.duplicateAdjustment || 0),
                      0
                    )}
                  />
                </b>
              </section>
            )}
            {active.exchangeStale && (
              <Alert
                showIcon
                type="warning"
                message={"原单 " + active.exchangeSerial + " 的换单核验已失效"}
                description="原单、退款或收款凭证有变化。已停止抵用，请重新核查款项去向。"
              />
            )}
            {active.status !== "grouped" && !!data?.count && (
              <h3>
                {active.refundEffect || active.poolUsed
                  ? "归因后待查差额"
                  : "账单减系统"}
                　
                <Difference value={remaining(active)} />
              </h3>
            )}
            {active.status !== "grouped" || !group.length ? (
              <>
                <h3>收钱吧　{amount(active.bill?.cents)}</h3>
                {active.refundTrace && (
                  <RefundInfo trace={active.refundTrace} />
                )}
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
              </>
            ) : null}
            {manage && !!data?.count && canMerge(active) && (
              <Button
                type="primary"
                style={{ marginRight: 8 }}
                onClick={() => {
                  setMerge({ day, seed: active });
                  setActive(undefined);
                }}
              >
                合并付款
              </Button>
            )}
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
                    <p key={o.kind + ":" + o.orderId + ":" + o.time}>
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
            {!!active.refundEffect &&
              active.refundEffect > 0 &&
              remaining(active) > 0 &&
              !active.poolStale && (
                <Button
                  onClick={() => {
                    setPoolQuery("");
                    openPool(day);
                    setActive(undefined);
                  }}
                >
                  查看可用净收款
                </Button>
              )}
            {(active.poolStale || !!active.poolUsed) && (
              <Button
                onClick={() => {
                  setPoolQuery(
                    active.bill?.refs[0] || active.receipt?.serial || ""
                  );
                  openPool(day);
                  setActive(undefined);
                }}
              >
                查看资金池核销记录
              </Button>
            )}
            {active.decision ? (
              <>
                <p>
                  处理人 #{active.decision.operatorId}　{active.decision.reason}
                </p>
                {manage &&
                  !active.decision.reason.startsWith("资金池") &&
                  active.status !== "recovered" &&
                  active.status !== "grouped" &&
                  !active.exchangeStale && (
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
              !active.refundTrace &&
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
