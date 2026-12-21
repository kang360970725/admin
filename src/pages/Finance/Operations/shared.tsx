import { financePost } from "@/services/api";
import { Alert, Button, Skeleton } from "antd";
import { useEffect, useState } from "react";
export const today = () =>
  new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
export const money = (n: number) =>
  (n / 100).toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
export function useFinance<T>(
  path:
    | "operations"
    | "expenses/list"
    | "stored-value/list"
    | "sqb/list"
    | "sqb/pool"
    | "sqb/backlog"
    | "sqb/duplicate-options"
    | "sqb/balance-options"
    | "sqb/analysis",
  params: object
) {
  const [version, setVersion] = useState(0),
    [data, setData] = useState<T>(),
    [error, setError] = useState(false);
  const key = JSON.stringify(params);
  const refresh = () => setVersion((v) => v + 1);
  useEffect(() => {
    setData(undefined);
  }, [path, key]);
  useEffect(() => {
    let active = true;
    setError(false);

    financePost<T>(path, JSON.parse(key))
      .then((result) => {
        if (active) setData(result);
      })
      .catch(() => {
        if (active) {
          setData(undefined);
          setError(true);
        }
      });
    return () => {
      active = false;
    };
  }, [path, key, version]);
  return {
    data,
    refresh,
    placeholder: error ? (
      <Alert
        type="error"
        message="加载失败，请检查网络和访问权限"
        action={<Button onClick={refresh}>重试</Button>}
      />
    ) : (
      <Skeleton active />
    ),
  };
}
