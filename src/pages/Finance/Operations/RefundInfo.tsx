import { Alert } from "antd";
import { money } from "./shared";

type Leg = {
  day: string;
  time: string;
  ref: string;
  key: string;
  cents: number;
};
export type RefundTrace = {
  payment: Leg;
  refunds: Leg[];
  returned: number;
  net: number;
  evidence: string;
  block?: string;
};
export function RefundInfo({ trace: t }: { trace: RefundTrace }) {
  const cross = t.refunds.some((r) => r.day !== t.payment.day);
  return (
    <div className="pool-refund">
      <strong>
        {cross ? "跨日" : "同日"} · 原收 ¥{money(t.payment.cents)}　
        {t.block ? "疑似退款" : "已退"} ¥{money(t.returned)}
        {!t.block && <>　净收 ¥{money(t.net)}</>}
      </strong>
      <div>
        {t.payment.time} 收款 · {t.payment.ref}
      </div>
      {t.refunds.map((f) => (
        <div key={f.key}>
          {f.time} 退 ¥{money(-f.cents)} · {f.ref}
        </div>
      ))}
      {t.block ? (
        <Alert type="warning" message={t.block} />
      ) : (
        <small>
          {t.evidence}。
          {t.net
            ? "仅净收可参与核销，仍需核实订单归属。"
            : "原款已退清，无可用余额。"}
        </small>
      )}
    </div>
  );
}
