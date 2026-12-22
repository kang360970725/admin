import { Difference } from "./Difference";
import { money } from "./shared";
import type { Row } from "./Statement";

export type DailyCheck = {
  status: "balanced" | "pending" | "difference" | "incomplete";
  systemGross: number;
  systemRefund: number;
  grossGap: number;
  refundGap: number;
  netGap: number;
  partialTrial?: {
    systemGross: number;
    systemNet: number;
    grossGap: number;
    netGap: number;
    partials: {
      orderId: number;
      serial: string;
      original: number;
      pending: number;
      remaining: number;
      ref?: string;
      seconds: number;
    }[];
  };
};

// Older list responses contain the complete signed ledger but no integrity
// result. They can show the amounts, never certify a balanced day.
export function dailyTotals(data: {
  gross: number;
  refund: number;
  rows: Row[];
}): DailyCheck {
  let systemGross = 0,
    systemRefund = 0;
  for (const row of data.rows) {
    const amount = row.receipt?.cents ?? 0;
    if (amount > 0) systemGross += amount;
    else systemRefund -= amount;
  }
  const grossGap = data.gross - systemGross,
    refundGap = data.refund - systemRefund;
  return {
    status: "incomplete",
    systemGross,
    systemRefund,
    grossGap,
    refundGap,
    netGap: grossGap - refundGap,
  };
}

export default function DailyTotals({
  check,
  source,
  fallback,
  canOpen,
}: {
  check: DailyCheck;
  source?: { automatic: boolean; at: string };
  fallback: boolean;
  canOpen: boolean;
}) {
  const trial = check.partialTrial;
  const net = check.systemGross - check.systemRefund;
  return (
    <section className="sqba-totals">
      <header>
        <strong>每日收退明细</strong>
        {source && (
          <span>
            {source.automatic ? "自动同步" : "手动同步"} ·{" "}
            {new Date(Date.parse(source.at) + 28800000)
              .toISOString()
              .slice(5, 16)
              .replace("T", " ")}{" "}
            已保存
          </span>
        )}
      </header>
      {fallback ? (
        <p>按已加载的明细汇总，服务端未返回日结校验结果。</p>
      ) : (
        check.status === "incomplete" && (
          <p>账单完整性待确认，以下金额仅供核查。</p>
        )
      )}
      <table className="sqba-daily" aria-label="当日收款与退款核对">
        <thead>
          <tr>
            <th scope="col">当日</th>
            <th scope="col">收钱吧</th>
            <th scope="col">系统</th>
            <th scope="col">差额</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">收款</th>
            <td>¥{money(check.systemGross + check.grossGap)}</td>
            <td>¥{money(check.systemGross)}</td>
            <td>
              <Difference value={check.grossGap} />
            </td>
          </tr>
          <tr>
            <th scope="row">退款</th>
            <td>¥{money(check.systemRefund + check.refundGap)}</td>
            <td>¥{money(check.systemRefund)}</td>
            <td>
              <Difference value={check.refundGap} />
            </td>
          </tr>
          <tr>
            <th scope="row">净收</th>
            <td>¥{money(net + check.netGap)}</td>
            <td>¥{money(net)}</td>
            <td>
              <Difference value={check.netGap} />
            </td>
          </tr>
        </tbody>
      </table>

      <small>差额按收钱吧减系统计算。退款差额为正表示收钱吧退得更多。</small>
      {trial && (
        <div className="sqba-trial">
          <strong>部分退款待核实 · 若只收了剩余金额</strong>
          {trial.partials.map((x) => (
            <p key={x.orderId}>
              {canOpen ? (
                <a
                  href={"/orders/" + x.orderId}
                  target="_blank"
                  rel="noreferrer"
                >
                  {x.serial} ↗
                </a>
              ) : (
                x.serial
              )}{" "}
              原记 ¥{money(x.original)}，待确认退款 ¥{money(x.pending)}。收钱吧
              {x.ref ? "尾号 " + x.ref.slice(-6) : ""} 收款 ¥
              {money(x.remaining)}，相差 {x.seconds} 秒。
            </p>
          ))}
          <div>
            试算系统收款 ¥{money(trial.systemGross)}，净收 ¥
            {money(trial.systemNet)}，净差 <Difference value={trial.netGap} />
          </div>
          <small>
            请核对付款和退款凭证。试算不改变账目，若只收了剩余金额，请勿重复退钱。
          </small>
        </div>
      )}
    </section>
  );
}
