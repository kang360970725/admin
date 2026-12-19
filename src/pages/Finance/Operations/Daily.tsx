import { financePost } from "@/services/api";
import { useAccess } from "@umijs/max";
import {
  Button,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Segmented,
  Tag,
  message,
} from "antd";
import { useState } from "react";
import { Difference } from "./Difference";
import type { Report } from "./index";
import { money } from "./shared";
export const labels = {
  missing: "未录入",
  different: "有差异",
  matched: "总额一致",
};
export type Check = {
  day: string;
  expected: { gross: number; refund: number; count: number };
  gross: number | null;
  refund: number | null;
  difference: number | null;
  status: keyof typeof labels;
  version: number;
  note: string;
};

export default function Daily({
  report,
  refresh,
}: {
  report: Report;
  refresh: () => void;
}) {
  const [filter, setFilter] = useState("全部"),
    [selected, setSelected] = useState<Check>(),
    [busy, setBusy] = useState(false),
    [all, setAll] = useState(false);
  const access = useAccess();
  const rows = report.checks.filter(
    (c) => filter === "全部" || labels[c.status] === filter
  );
  const details = report.entries.filter(
    (r) => r.sqb && r.day === selected?.day
  );
  const save = async (v: any) => {
    if (!selected || busy) return;
    setBusy(true);
    try {
      await financePost("operations/daily", {
        day: selected.day,
        version: selected.version,
        ...v,
      });
      const diff = Math.round(v.gross * 100) - selected.expected.gross,
        refund = Math.round(v.refund * 100) - selected.expected.refund;
      if (diff || refund)
        message.warning(
          <span>
            已保存，收款差额 <Difference value={diff} />
            ，退款差额 <Difference value={refund} />
          </span>
        );
      else message.success("已保存，收款和退款均核平");
      setSelected(undefined);
      refresh();
    } catch (e: any) {
      message.error(
        e?.response?.data?.message || e?.data?.message || "保存失败，请刷新核对"
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="sqb" id="daily-sqb" style={{ scrollMarginTop: 72 }}>
      <header>
        <h2>收钱吧每日对账 · {report.month}</h2>
        <Segmented
          value={filter}
          onChange={(v) => {
            setFilter(String(v));
            setAll(false);
          }}
          options={["全部", "有差异", "未录入", "总额一致"]}
        />
      </header>
      <p>
        {report.checks.filter((c) => c.status === "different").length} 天有差异
        · {report.checks.filter((c) => c.status === "missing").length}{" "}
        天未录入　净差额 = 账单净收 − 系统净收
      </p>
      {rows.length === 0 && <Empty description="没有符合条件的日期" />}
      {rows.slice(0, all ? 31 : 5).map((c) => (
        <div className="check" key={c.day}>
          <b>
            {c.day.slice(5)}　
            <Tag
              color={
                {
                  missing: "default",
                  matched: "green",
                  different: (c.difference || 0) > 0 ? "green" : "red",
                }[c.status]
              }
            >
              {labels[c.status]}
            </Tag>
          </b>
          <span>
            系统净收<b>{money(c.expected.gross - c.expected.refund)}</b>
          </span>
          <span>
            账单净收
            <b>{c.gross === null ? "—" : money(c.gross - (c.refund || 0))}</b>
          </span>
          <span>
            净差额
            <b>
              <Difference value={c.difference} />
            </b>
          </span>
          <Button
            type={
              c.status === "missing" && access.canManageExpenses
                ? "primary"
                : "default"
            }
            onClick={() => {
              if (
                access.canReconcileSqb &&
                c.note?.startsWith("收钱吧明细汇总")
              )
                window.location.assign("/finance/sqb?day=" + c.day);
              else setSelected(c);
            }}
          >
            {c.status === "missing" && access.canManageExpenses
              ? "录入"
              : "核对"}
          </Button>
        </div>
      ))}
      {rows.length > 5 && (
        <Button type="link" onClick={() => setAll(!all)}>
          {all ? "收起" : "查看全部 " + rows.length + " 天"}
        </Button>
      )}
      <Modal
        destroyOnClose
        open={!!selected}
        title={selected?.day + " 收钱吧对账"}
        onCancel={() => {
          if (!busy) setSelected(undefined);
        }}
        confirmLoading={busy}
        maskClosable={false}
        okText="保存并核对"
        cancelText="关闭"
        okButtonProps={{
          form: "sqb-form",
          htmlType: "submit",
          style: { display: access.canManageExpenses ? "" : "none" },
        }}
      >
        {selected && (
          <Form
            key={selected.day}
            id="sqb-form"
            layout="vertical"
            disabled={!access.canManageExpenses}
            initialValues={{
              gross: selected.gross === null ? undefined : selected.gross / 100,
              refund: (selected.refund || 0) / 100,
              note: selected.note,
            }}
            onFinish={save}
          >
            {access.canReconcileSqb && (
              <a href={"/finance/sqb?day=" + selected.day}>
                打开当日逐笔对账与前日回查
              </a>
            )}
            <p>按北京时间填写手续费扣除前的账单。只核对，不重复计入收入。</p>
            {(["gross", "refund"] as const).map((k) => (
              <Form.Item
                key={k}
                name={k}
                label={
                  (k === "gross" ? "收款总额（未扣退款）" : "退款总额") +
                  " · 系统 ¥" +
                  money(selected.expected[k])
                }
                rules={[{ required: true, message: "请填写金额" }]}
              >
                <InputNumber
                  inputMode="decimal"
                  min={0}
                  max={9999999999.99}
                  precision={2}
                  style={{ width: "100%" }}
                />
              </Form.Item>
            ))}
            <Form.Item noStyle shouldUpdate>
              {({ getFieldValue: get }) => (
                <p>
                  {(["gross", "refund"] as const).map((k) => (
                    <span key={k}>
                      {k === "gross" ? "收款" : "退款"}差额　
                      {get(k) == null ? (
                        "—"
                      ) : (
                        <Difference
                          value={
                            Math.round(get(k) * 100) - selected.expected[k]
                          }
                        />
                      )}
                      　
                    </span>
                  ))}
                </p>
              )}
            </Form.Item>
            <Form.Item name="note" label="核对备注">
              <Input maxLength={200} />
            </Form.Item>
            <b>系统明细 · {details.length} 笔</b>
            <p>
              含收钱吧在线支付、人工确认收款及手工充值。若有其他渠道代收，请核查原单。
            </p>
            {details.map((e, i) => (
              <p key={i} style={{ overflowWrap: "anywhere" }}>
                {e.channel === "SHOUQIANBA_WAP" ? "在线" : "人工"} · {e.label}　
                {e.kind === "refund" ? "−" : "+"}
                {money(e.cents)}　{e.refCode}
              </p>
            ))}
          </Form>
        )}
      </Modal>
    </div>
  );
}
