import { financePost } from "@/services/api";
import { Alert, Button, Checkbox, Input, Radio, Space, message } from "antd";

import { useState } from "react";
import { money, useFinance } from "./shared";
import type { Row } from "./Statement";

type Choice = NonNullable<Row["receipt"]> & {
  project?: string;
  memberLinked?: boolean;
  remaining: number;
  createdAt: string;
};
type Pair = {
  warning?: string;
  block?: string;
  token: string;
  options: Choice[];
  bill: NonNullable<Row["bill"]>;
};
const label = (r: Choice) =>
  r.kind === "SUPPLEMENT" ? "仅撤销补款" : "退整单";

export default function DuplicateVoid({
  item,
  busy,
  working,
  done,
  canOpen,
  editing,
  edit,
}: {
  item: { day: string; caseId: string; version: number; peerId?: string };
  busy: boolean;
  working: (v: boolean) => void;
  done: () => void;
  canOpen: boolean;
  editing: boolean;
  edit: (v: boolean) => void;
}) {
  const { data, placeholder, refresh } = useFinance<Pair>(
    "sqb/duplicate-options",
    item
  );
  const [selected, choose] = useState("");
  const [reason, write] = useState("");
  const [checking, review] = useState(false);
  const [evidence, acknowledge] = useState(false);
  if (!data) return placeholder;
  if (data.block)
    return (
      <Alert
        type="warning"
        showIcon
        message="暂不能合并退单"
        description={data.block}
      />
    );
  if (!data.token || data.options?.length !== 2) return null;
  const { bill, options, token } = data;
  const target = options.find((r) => r.id === selected);
  const keep = options.find((r) => r.id !== selected)!;
  const price = "¥" + money(bill.cents);
  const note = reason.trim();
  const close = () => {
    review(false);
    acknowledge(false);
    choose("");
    write("");
    edit(false);
  };
  const submit = async () => {
    if (!checking || !target || !note || busy || (data.warning && !evidence))
      return;
    working(true);
    try {
      await financePost("sqb/void-duplicate", {
        ...item,
        token,
        receiptId: target.id,
        note,
        confirmed: true,
        ...(data.warning ? { evidenceConfirmed: evidence } : {}),
      });
      message.success("重复记录已冲减，真实流水已关联至 " + keep.serial);
      done();
    } catch (e: any) {
      message.error(
        e?.response?.data?.message ||
          e?.data?.message ||
          "无法确认处理结果，请刷新待办后核实"
      );
      close();
      refresh();
    } finally {
      working(false);
    }
  };
  return (
    <section className="sqb-void">
      <h3>合并重复派单 · 两笔 {price} 对应一笔收款</h3>
      <p>
        收钱吧 {bill.time} · {price}
        <br />
        {bill.refs[0]}
      </p>
      {!editing ? (
        <Button danger block disabled={busy} onClick={() => edit(true)}>
          合并核查并选择退单
        </Button>
      ) : (
        <Space direction="vertical" size={12} style={{ width: "100%" }}>
          <Alert
            type="warning"
            showIcon
            message="仅冲减系统重复记录，不向客户退款"
            description="若原小时单已补收，另派的超时单属于重复派单，请选超时单「退整单」。确认后才会合并核验并调整钱包。"
          />
          {data.warning && (
            <>
              <Alert type="warning" message={data.warning} />
              <Checkbox
                disabled={checking || busy}
                checked={evidence}
                onChange={(e) => acknowledge(e.target.checked)}
              >
                已核实两单是同一次服务，且只有上方这一笔真实付款
              </Checkbox>
            </>
          )}
          <Radio.Group
            aria-label="选择要退的记录"
            disabled={checking || busy}
            value={selected}
            onChange={(e) => choose(e.target.value)}
          >
            {options.map((r, i) => (
              <div
                className="sqb-void-choice"
                data-selected={selected === r.id}
                key={r.id}
              >
                <Radio value={r.id}>
                  <b>
                    {label(r)} {price}
                  </b>
                </Radio>
                {r.memberLinked && (
                  <div>关联会员 · 人工收款，不变更储值余额</div>
                )}
                <div>
                  {i ? "后开单" : "先开单"} ·{" "}
                  {canOpen ? (
                    <a
                      href={"/orders/" + r.orderId}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {r.serial} ↗
                    </a>
                  ) : (
                    r.serial
                  )}
                </div>
                <small>
                  {r.project && r.project + " · "}开单{" "}
                  {new Date(Date.parse(r.createdAt) + 28800000)
                    .toISOString()
                    .slice(5, 19)
                    .replace("T", " ")}
                  　{r.staff}
                </small>
                <small>
                  {r.kind === "SUPPLEMENT" ? "补收" : "收款"} {r.time.slice(5)}
                </small>
                <div>
                  {r.remaining
                    ? "保留原单，按 ¥" + money(r.remaining) + " 重算收益"
                    : "整单标记已退款，冲回该单结算收益"}
                </div>
              </div>
            ))}
          </Radio.Group>
          {target && (
            <Alert
              type={checking ? "error" : "info"}
              message={label(target) + " · " + target.serial + " · " + price}
              description={
                <>
                  流水保留给 {keep.serial} 的
                  {keep.kind === "SUPPLEMENT" ? "补款" : "首款"}。
                  {checking && "会同步调整服务者钱包，确认后无法在此撤销。"}
                </>
              }
            />
          )}
          <Input.TextArea
            aria-label="退单原因"
            placeholder="必填，说明核实依据和退单原因，将记入两张订单及相关钱包流水"
            value={reason}
            rows={3}
            maxLength={60}
            showCount
            disabled={checking || busy}
            onChange={(e) => write(e.target.value)}
          />
          <Space wrap>
            <Button
              disabled={busy}
              onClick={() => (checking ? review(false) : close())}
            >
              {checking ? "返回修改" : "取消退单"}
            </Button>
            {checking ? (
              <Button
                key="confirm"
                danger
                type="primary"
                loading={busy}
                onClick={submit}
              >
                确认{target && label(target)} {price}
              </Button>
            ) : (
              <Button
                key="review"
                danger
                type="primary"
                disabled={
                  busy || !note || !target || (!!data.warning && !evidence)
                }
                onClick={() => review(true)}
              >
                核对退单信息
              </Button>
            )}
          </Space>
        </Space>
      )}
    </section>
  );
}
