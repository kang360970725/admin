import { financePost } from "@/services/api";
import { Alert, Button } from "antd";
import { useState } from "react";
import { OrderLink } from "./Checklist";
import { money } from "./shared";

type Result = {
  before?: number;
  checked: number;
  items: {
    day: string;
    serial: string;
    id: number;
    paid: number;
    confirmed: number;
    pending: number;
    gap: number;
    full: boolean;
    conflict: boolean;
    refunds: { day: string; full: boolean; pending: boolean; cents: number }[];
  }[];
};
export default function HourlyAudit({ canOpen }: { canOpen: boolean }) {
  const [result, set] = useState<Result>();
  const [busy, loading] = useState(false);
  const [error, fail] = useState(false);
  async function scan() {
    if (busy) return;
    loading(true);
    fail(false);
    set(undefined);
    try {
      let total: Result = { checked: 0, items: [] };
      do {
        const page = await financePost<Result>("sqb/hourly-audit", {
          before: total.before,
        });
        if (
          !Array.isArray(page?.items) ||
          (page.before && page.before >= (total.before || Infinity))
        )
          throw Error();
        total = {
          before: page.before,
          checked: total.checked + page.checked,
          items: total.items.concat(page.items),
        };
        set(total);
      } while (total.before);
    } catch {
      fail(true);
    } finally {
      loading(false);
    }
  }
  return (
    <details className="sqba-fold">
      <summary>
        历史小时单退款检查
        {result &&
          " · 已检查 " +
            result.checked +
            " 单，待核实 " +
            result.items.length +
            " 单"}
      </summary>
      <section className="audit-sheet">
        <p>
          检查所有日期人工收款小时单的已退单和退款记录。按含补收实付核算，部分退款保留应剩金额。只查记录，不发起退款。
        </p>
        <Button loading={busy} onClick={scan}>
          {result ? "重新检查" : "开始检查"}
        </Button>
        {error && <Alert type="warning" message="检查未完成，请重新检查。" />}
        {result && !busy && !error && !result.items.length && (
          <p>未发现登记金额异常。</p>
        )}
        {result?.items.map((r) => (
          <div key={r.id} className="audit-next">
            <OrderLink {...r} canOpen={canOpen} />　{r.day} ·{" "}
            {r.full ? "全退" : "部分退"}
            <p>
              <b>
                {r.gap
                  ? (r.gap > 0 ? "登记少了" : "登记多了") +
                    " ¥" +
                    money(Math.abs(r.gap))
                  : "退单状态或收款快照异常"}
              </b>
            </p>
            实付 ¥{money(r.paid)} · 已确认退 ¥{money(r.confirmed)} · 待确认退 ¥
            {money(r.pending)}
            {r.refunds.map((f, i) => (
              <small key={i}>
                {f.day} · {f.full ? "全退" : "部分退"} ¥{money(f.cents)} ·{" "}
                {f.pending ? "待线下确认" : "已登记成功"}
              </small>
            ))}
            <p>
              {r.conflict && "首款和补收与实付不符。"}
              请查原付款、换单及实际退款凭证，勿按差值直接补退。
            </p>
          </div>
        ))}
      </section>
    </details>
  );
}
