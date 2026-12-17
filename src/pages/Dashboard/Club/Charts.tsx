import type { ClubRank, ClubReport } from "@/services/api";
import { Input, Pagination, Segmented } from "antd";
import { useState } from "react";

export const ratio = (n: number, total: number) =>
  total ? ((100 * n) / total).toFixed(1) + "%" : "—";
export const fmt = (n: number) => n.toLocaleString("zh-CN");
const colors = [
  "var(--bc-accent)",
  "#ad91de",
  "#65afa6",
  "#edaa7c",
  "#c9bce0",
  "#8e92bd",
];
export function Trend({ d }: { d: ClubReport }) {
  const a = d.current.trend,
    b = d.previous.trend;
  const [hover, set] = useState<number>();
  const slot = hover ?? a.length - 1;
  const max = Math.max(...a, ...b, 4),
    top = Math.ceil(max / 4) * 4;
  const x = (i: number) =>
      a.length === 1 ? 240 : 10 + (460 * i) / (a.length - 1),
    y = (n: number) => 144 - (132 * n) / top;
  const line = (list: number[]) =>
    list.map((n, i) => x(i) + "," + y(n)).join(" ");
  const label = (i: number) =>
    d.period === "day"
      ? String(i).padStart(2, "0") + ":00"
      : d.period === "week"
      ? "周" + "一二三四五六日"[i]
      : i + 1 + "日";
  return (
    <section>
      <div className="cl-head">
        <h3>下单趋势</h3>
        <small>单位 · 单</small>
      </div>
      <div className="cl-key">
        <b>{label(slot)}</b>
        <span>本期 {a[slot]}</span>
        <span>上期 {b[slot] ?? "—"}</span>
      </div>
      <div className="cl-plot">
        <div>
          {[4, 3, 2, 1, 0].map((i) => (
            <small key={i}>{(top * i) / 4}</small>
          ))}
        </div>
        <svg
          viewBox="0 0 480 154"
          preserveAspectRatio="none"
          aria-label="本期及上期下单趋势"
        >
          <defs>
            <linearGradient id="clubFill" x2="0" y2="1">
              <stop stopColor="var(--bc-accent)" stopOpacity=".25" />
              <stop offset="1" stopColor="var(--bc-accent)" stopOpacity=".02" />
            </linearGradient>
          </defs>
          {[0, 1, 2, 3, 4].map((i) => (
            <line
              key={i}
              x1="0"
              x2="480"
              y1={y((i * top) / 4)}
              y2={y((i * top) / 4)}
              stroke="var(--bc-line)"
            />
          ))}
          <polygon
            points={x(0) + ",144 " + line(a) + " " + x(a.length - 1) + ",144"}
            fill="url(#clubFill)"
          />
          <polyline
            points={line(b)}
            stroke="#bc93ce"
            strokeDasharray="5 4"
            strokeWidth="2"
            fill="none"
          />
          <polyline
            points={line(a)}
            stroke="var(--bc-accent)"
            strokeWidth="2.5"
            fill="none"
          />
          <line
            x1={x(slot)}
            x2={x(slot)}
            y1={10}
            y2={144}
            stroke="#ab95cc"
            strokeDasharray="3 3"
          />
          {b[slot] != null && (
            <circle cx={x(slot)} cy={y(b[slot])} r={3} fill="#bc93ce" />
          )}
          <circle
            cx={x(slot)}
            cy={y(a[slot])}
            r={5}
            stroke="white"
            strokeWidth={2}
            fill="var(--bc-accent)"
          />
        </svg>
        <div className="cl-hit">
          {a.map((n, i) => (
            <button
              key={i}
              aria-label={
                label(i) + " 本期" + n + "单 上期" + (b[i] ?? "无数据")
              }
              onFocus={() => set(i)}
              onPointerEnter={() => set(i)}
              onClick={() => set(i)}
              style={{
                flex:
                  a.length > 1 && (i === 0 || i === a.length - 1) ? 0.55 : 1,
              }}
            />
          ))}
        </div>
      </div>
      <div className="cl-axis">
        {a.map((_, i) =>
          i === a.length - 1 ||
          (i % Math.ceil(a.length / 5) === 0 &&
            a.length - 1 - i >= Math.ceil(a.length / 8)) ? (
            <small key={i} style={{ left: x(i) / 4.8 + "%" }}>
              {label(i)}
            </small>
          ) : null
        )}
      </div>
    </section>
  );
}
export function Mix({ d }: { d: ClubReport }) {
  const [dim, set] = useState<"types" | "games" | "sources">("types");
  const rows = d[dim],
    total = d.current.orders;
  const list =
    rows.length > 6
      ? [
          ...rows.slice(0, 5),
          {
            name: "其余",
            count: rows.slice(5).reduce((n, r) => n + r.count, 0),
          },
        ]
      : rows;
  let end = 0;
  const fill = list
    .map((r, i) => {
      const start = end;
      end += (100 * r.count) / total;
      return colors[i] + " " + start + "% " + end + "%";
    })
    .join(",");
  return (
    <section>
      <h3>订单构成</h3>
      <Segmented
        size="small"
        value={dim}
        options={[
          { value: "types", label: "类型" },
          { value: "games", label: "游戏" },
          { value: "sources", label: "来源" },
        ]}
        onChange={(v) => set(v as typeof dim)}
      />
      <div className="cl-mix">
        <div
          className="cl-ring"
          style={{
            background: fill ? "conic-gradient(" + fill + ")" : "#eeeaf5",
          }}
        >
          <div>
            <strong>{fmt(total)}</strong>订单总数
          </div>
        </div>
        <div>
          {list.length
            ? list.map((r, i) => (
                <div className="cl-mixrow" key={i}>
                  <i style={{ background: colors[i] }} />
                  {r.name}
                  <b>{r.count}</b>
                  <small>{ratio(r.count, total)}</small>
                </div>
              ))
            : "暂无订单"}
        </div>
      </div>
    </section>
  );
}
export function Products({ d }: { d: ClubReport }) {
  const [q, query] = useState(""),
    [page, go] = useState(1);
  const list = d.products.filter((p) =>
    (p.name + " " + p.category + " #" + p.id)
      .toLowerCase()
      .includes(q.trim().toLowerCase())
  );
  const size = 6;
  return (
    <section className="cl-products" id="club-products">
      <div className="cl-head">
        <div>
          <h3>热销商品</h3>
          <small>{d.products.length} 款商品 · 按已付订单数排名</small>
        </div>
        <Input
          allowClear
          placeholder="搜索商品、分类或编号"
          aria-label="搜索商品"
          value={q}
          onChange={(e) => {
            query(e.target.value);
            go(1);
          }}
        />
      </div>
      <div className="cl-item cl-caption">
        <span>单品 / 分类</span>
        <span>订单总数</span>
        <span>已付</span>
        <span>已完成</span>
        <span>订单占比</span>
      </div>
      {list.slice((page - 1) * size, page * size).map((p) => (
        <div className="cl-item" key={p.id}>
          <div>
            <b>{p.name}</b>
            <small>
              {p.category} · #{p.id}
            </small>
          </div>
          <b>{fmt(p.count)}</b>
          <b className="cl-purple">{fmt(p.paid)}</b>
          <span>{fmt(p.completed)}</span>
          <span>{ratio(p.count, d.current.orders)}</span>
        </div>
      ))}
      {!list.length && <p>{q ? "没有匹配的商品" : "本期暂无商品订单"}</p>}
      <Pagination
        size="small"
        current={page}
        total={list.length}
        pageSize={size}
        onChange={go}
        showSizeChanger={false}
        hideOnSinglePage
      />
    </section>
  );
}
export function Ranking({ rows, unit }: { rows: ClubRank[]; unit: string }) {
  return rows.length ? (
    <>
      {rows.map((r, i) => (
        <div className="cl-rank" key={i}>
          <span>{i + 1}</span>
          {r.name}
          <div>
            <i style={{ width: ratio(r.count, rows[0].count) }} />
          </div>
          <b>
            {fmt(r.count)} {unit}
          </b>
        </div>
      ))}
    </>
  ) : (
    <p>本期暂无记录</p>
  );
}
