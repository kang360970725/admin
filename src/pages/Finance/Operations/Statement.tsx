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
import { useRef, useState } from "react";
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
type Row = {
  bill?: Line;
  receipt?: Order;
  status: string;
  decision?: { reason: string; operatorId: number; id: number };
  candidates?: (Order & { delay?: number; shared?: boolean })[];
  candidateCount?: number;
  evidence?: "reference" | "amountTime";
};
type Totals = {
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
  amount: "金额不符",
  candidate: "待确认",
  billOnly: "仅账单有",
  systemOnly: "仅系统有",
  matched: "已匹配",
  reviewed: "人工处理",
  changed: "仍有差异",
};
const problem = (r: Row) => !["matched", "reviewed"].includes(r.status);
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
      r.bill && r.receipt
        ? ((r.bill.cents - r.receipt.cents) / 100).toFixed(2)
        : "",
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
  const [day, setDay] = useState(today()),
    [q, setQ] = useState(""),
    [status, setStatus] = useState("issues"),
    [page, setPage] = useState(1);
  const [preview, setPreview] = useState<Preview>(),
    [busy, setBusy] = useState(false),
    [active, setActive] = useState<Row>(),
    [order, setOrder] = useState<string>(),
    [reason, setReason] = useState("");
  const [trialResult, setTrialResult] = useState<TrialResult>();
  const file = useRef<File>();
  const { data, refresh, placeholder } = useFinance<Totals & { rows: Row[] }>(
    "sqb/list",
    { day }
  );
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
  async function sync() {
    if (!mode || mode === "off" || busy) return;
    setBusy(true);
    try {
      const r = await financePost<{
        day: string;
        count: number;
        added: number;
        net: number | null;
        details?: TrialResult["details"];
        trial?: Preview["trial"];
      }>("sqb/sync", { day, mode });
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
                系统 {r.trial.systemCount} 笔 · 净差 ¥
                {money(r.trial.difference)} · 待确认 {r.trial.candidates} 笔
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
        receiptId: active.receipt?.id || order,
        reason,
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
        r.status === "systemOnly" &&
        r.receipt &&
        Math.sign(r.receipt.cents) === Math.sign(active?.bill?.cents || 0)
    )
    .map((r) => r.receipt!);
  const linked = active?.receipt || candidates.find((r) => r.id === order);
  const input = useRef<HTMLInputElement>(null);
  if (manage && trialResult)
    return (
      <main className="funds sqb-book">
        <TrialDetails
          result={trialResult}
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
          <h1>收钱吧逐笔对账</h1>北京时间 · 按交易日核对，导入不会重复记收入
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
              onConfirm={sync}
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
              type="primary"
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
      {manage && mode && mode !== "off" && (
        <p>
          云端采集 ·{" "}
          {mode === "preview"
            ? "仅试算，不写入账单"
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
              description="请从商户平台导出交易明细。支持 XLSX 首张表或 CSV，每次最多 5000 笔、5 MB。请保留交易时间、流水号、金额和交易类型，退款单独列行。"
            />
          )}
          <section className="sqb-stats">
            <div>
              账单净收 · {data.count} 笔
              <b>{data.count ? money(data.gross - data.refund) : "—"}</b>
              <small>
                收款 {money(data.gross)}　退款 {money(data.refund)}
              </small>
            </div>
            <div>
              系统净收<b>{money(system)}</b>
              <small>含人工收款与手工充值</small>
            </div>
            <div>
              净差额
              <b
                className={
                  data.count && data.gross - data.refund !== system ? "out" : ""
                }
              >
                {data.count ? money(data.gross - data.refund - system) : "—"}
              </b>
              <small>账单减系统</small>
            </div>
            <div>
              账单手续费
              <b>
                {data.count && data.unknown !== data.count
                  ? money(data.fee)
                  : "—"}
              </b>
              <small>
                {data.unknown ? data.unknown + " 笔未提供手续费" : "未计入支出"}
              </small>
            </div>
          </section>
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
          {data.count > 0 &&
            data.gross - data.refund === system &&
            issues.length > 0 && (
              <Alert
                showIcon
                type="warning"
                message={`净收一致，仍有 ${issues.length} 条记录待逐笔核查`}
              />
            )}
          <section>
            <header>
              <h2>交易核查</h2>
              <Button
                disabled={!filtered.length}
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
                  {r.status === "candidate" && (
                    <small>
                      {r.evidence === "reference" ? "流水号候选" : "同额候选"} ·{" "}
                      {r.candidateCount ?? r.candidates?.length} 笔
                      {r.candidates?.some((c) => c.shared) && " · 多笔争用"}
                    </small>
                  )}
                </div>
                <div>
                  {kindName(r.receipt) || "系统订单"}
                  <b>{r.receipt?.serial || "—"}</b>
                  {r.receipt && r.bill && r.receipt.cents !== r.bill.cents && (
                    <Tag color="red">
                      差额 {money(r.bill.cents - r.receipt.cents)}
                    </Tag>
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
                    setOrder(undefined);
                    setReason("");
                  }}
                >
                  {problem(r) && manage ? "核查" : "详情"}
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
                      {money(preview.trial.systemNet)} · 净差 ¥
                      {money(preview.trial.difference)}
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
            {!!active.candidates?.length && (
              <Alert
                type="info"
                message={
                  active.evidence === "reference"
                    ? "流水号跨日或有多个关联，请人工核实"
                    : "前后 30 分钟同额候选，按时间差排序。时间接近不能证明是同一笔。"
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
            {active.decision ? (
              <>
                <p>
                  处理人 #{active.decision.operatorId}　{active.decision.reason}
                </p>
                {manage && (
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
              problem(active) && (
                <>
                  {!active.receipt && (
                    <Select
                      showSearch
                      optionFilterProp="label"
                      style={{ width: "100%" }}
                      allowClear
                      placeholder="可选关联当天未匹配的系统订单"
                      value={order}
                      onChange={setOrder}
                      options={candidates.map((c) => ({
                        value: c.id,
                        label:
                          orderText(c) +
                          " · " +
                          c.time.slice(11) +
                          " · ¥" +
                          money(c.cents),
                      }))}
                    />
                  )}
                  <p>
                    处理仅记录核查结果，不会改动订单或收支。跨日候选请分别注明关联单号。
                  </p>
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
                    disabled={!reason.trim()}
                    onClick={() => review()}
                  >
                    {order ? "确认关联" : "记录处理结果"}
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
