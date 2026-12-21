import { Alert } from "antd";
export type Notice = {
  level: "stop" | "review" | "info" | "candidate";
  message: string;
};
type WithNotices = {
  notices?: Notice[];
  warnings?: string[];
  stale?: boolean;
  trace?: { block?: string };
  status?: string;
};
function entries(item: WithNotices): Notice[] {
  if (item.notices) return item.notices;
  // Older servers only return flat warnings. Never hide an unrecognised message.
  return (item.warnings || []).map((message) => ({
    message,
    level: /^(另有同额可用流水|同额候选 )/.test(message)
      ? "candidate"
      : message.startsWith("已有配对 ")
      ? "info"
      : "review",
  }));
}
export function priority(f: WithNotices) {
  const list = entries(f);
  if (f.stale || f.trace?.block || list.some((n) => n.level === "stop"))
    return 2;
  if (f.status === "ambiguous" || list.some((n) => n.level === "review"))
    return 1;
  return 0;
}
export function PoolNotices({
  item,
  compact = false,
}: {
  item: WithNotices;
  compact?: boolean;
}) {
  const list = entries(item);
  const hints = list.filter((n) => n.level === "candidate");
  return (
    <>
      {list
        .filter(
          (n) =>
            n.level !== "candidate" &&
            (!compact ||
              (!n.message.startsWith("已有配对 ") &&
                n.message !== item.trace?.block))
        )
        .map((n) =>
          n.level === "info" ? (
            <small key={n.message}>{n.message}</small>
          ) : (
            <Alert
              key={n.message}
              type={n.level === "stop" ? "error" : "warning"}
              showIcon
              message={
                (n.level === "stop" ? "暂停分配 · " : "需复核 · ") + n.message
              }
            />
          )
        )}
      {!!hints.length && (
        <details className="pool-hints">
          <summary>查看同额候选</summary>
          {hints.map((n) => (
            <small key={n.message}>{n.message}</small>
          ))}
        </details>
      )}
    </>
  );
}
