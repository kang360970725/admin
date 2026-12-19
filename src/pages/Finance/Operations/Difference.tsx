import { money } from "./shared";
export const signed = (n: number) =>
  (n < 0 ? "-" : n > 0 ? "+" : "") + "¥" + money(Math.abs(n));
export function Difference({ value }: { value: number | null }) {
  return (
    <span
      style={{
        fontVariantNumeric: "tabular-nums",
        color:
          value == null || !value
            ? "var(--bc-text)"
            : value < 0
            ? "#dc394b"
            : "#108654",
      }}
    >
      {value == null ? "—" : signed(value)}
    </span>
  );
}
export type Previous = {
  day: string;
  orders: {
    orderId: number;
    serial: string;
    staff: string;
    time: string;
    cents: number;
    netMatch: boolean;
    hitCount: number;
    hits: { time: string; ref: string; cents: number }[];
  }[];
};
export function PreviousUnpaid({
  previous,
  canOpen,
}: {
  previous?: Previous;
  canOpen: boolean;
}) {
  if (!previous) return null;
  return (
    <section className="sqb-prior">
      <h2>回查前一日待收款　{previous.day}</h2>
      <p>
        {previous.orders.length
          ? "前一日开单、目前仍待收款的订单。按同额线索优先排列，需凭证确认，不自动冲账。"
          : "前一日未找到仍待收款的普通订单。请继续核查合付、补收或其他收款来源。"}
      </p>
      {previous.orders.map((o) => (
        <div className="prior-row" key={o.orderId}>
          <div>
            {canOpen ? (
              <a
                href={"/orders/" + o.orderId}
                target="_blank"
                rel="noopener noreferrer"
              >
                {o.serial} ↗
              </a>
            ) : (
              o.serial
            )}
            <small>
              {o.time}　{o.staff}
            </small>
          </div>
          <b>待收 ¥{money(o.cents)}</b>
          <div>
            {o.netMatch && <b>与当日净差同额　</b>}
            {o.hitCount ? (
              <>
                与 {o.hitCount} 笔正差同额
                {o.hits.map((h) => (
                  <small key={h.ref + h.time}>
                    {h.time.slice(11)}　{h.ref}　流水 ¥{money(h.cents)}
                  </small>
                ))}
              </>
            ) : (
              !o.netMatch && "未找到同额线索"
            )}
          </div>
        </div>
      ))}
    </section>
  );
}
