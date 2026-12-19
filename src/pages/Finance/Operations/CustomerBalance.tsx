import { financePost } from "@/services/api";
import { Alert, Button, Checkbox, Input, Radio, Space, message } from "antd";
import { useState } from "react";
import { money, useFinance } from "./shared";
import type { Row } from "./Statement";

type Options = {
  token?: string;
  orders: NonNullable<Row["receipt"]>[];
  bill: NonNullable<Row["bill"]>;
  cents: number;
  gameId: string;
  held: boolean;
  canCredit: boolean;
  warning?: string;
  member?: { memberCode: string; label: string; evidence: string };
};
type Props = {
  item: { day: string; caseId: string; version: number; cardId?: string };
  busy: boolean;
  working: (v: boolean) => void;
  done: () => void;
  editing: boolean;
  edit: (v: boolean) => void;
  canOpen: boolean;
};

export default function CustomerBalance({
  item,
  busy,
  working,
  done,
  editing,
  edit,
  canOpen,
}: Props) {
  const [code, enter] = useState(""),
    [queried, lookup] = useState(""),
    [mode, select] = useState(""),
    [reason, write] = useState(""),
    [confirmed, confirm] = useState(false);
  const { data, placeholder, refresh } = useFinance<Options>(
    "sqb/balance-options",
    { ...item, memberCode: queried }
  );
  const reset = () => {
    confirm(false);
    select("");
    edit(false);
    write("");
    enter("");
    lookup("");
  };
  if (!data)
    return (
      <>
        {placeholder}
        {editing && <Button onClick={reset}>返回跟进</Button>}
      </>
    );
  if (!data.token)
    return item.cardId || editing || data.warning ? (
      <Alert
        showIcon
        type="warning"
        message={data.warning || "该组合已变化或有其他核查记录，请重新排查。"}
        action={editing && <Button onClick={reset}>返回跟进</Button>}
      />
    ) : null;
  const { bill, orders, cents, gameId, member, held, canCredit } = data;
  const amount = "¥" + money(cents);
  const note = reason.trim();
  const credit = mode === "credit";
  const ready =
    !busy &&
    confirmed &&
    !!note &&
    (credit
      ? canCredit && member && code.trim() === queried
      : mode === "note" && !held);
  async function save() {
    if (!ready || !data?.token) return;
    working(true);
    try {
      await financePost("sqb/balance", {
        ...item,
        token: data.token,
        mode,
        note,
        memberCode: credit ? queried : "",
        confirmed: true,
        reference: bill.refs[0],
      });
      message.success(
        credit
          ? amount + " 已转入会员余额"
          : amount + " 已登记在客服余额备注，未充值"
      );
      done();
    } catch (e: any) {
      message.error(
        e?.response?.data?.message ||
          e?.data?.message ||
          "未能确认结果，请刷新后核实"
      );
      reset();
      refresh();
    } finally {
      working(false);
    }
  }
  return (
    <section className="sqb-balance">
      <div className="sqb-balance-total">
        <span>
          {held ? "客服留存 · 尚未充值" : "客户可能多付"}
          <strong>{amount}</strong>
        </span>
        收钱吧 ¥{money(bill.cents)} − 订单 ¥{money(bill.cents - cents)}
      </div>
      <p>
        游戏 ID {gameId}
        <br />
        流水 {bill.refs[0]} · {bill.time.slice(5)}
      </p>
      {orders.map((o) => (
        <div className="sqb-balance-order" key={o.id}>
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
          <b>¥{money(o.cents)}</b>
        </div>
      ))}
      {!editing ? (
        <>
          {(!held || canCredit) && (
            <Button
              block
              type="primary"
              disabled={busy}
              onClick={() => {
                edit(true);
                if (held) select("credit");
              }}
            >
              {held ? "将留存金额转入会员余额" : "核实多付款去向"}
            </Button>
          )}
          {!canCredit && <small>转入钱包需会员手动充值权限。</small>}
        </>
      ) : (
        <Space direction="vertical" size={12} style={{ width: "100%" }}>
          {!held && (
            <Radio.Group
              aria-label="多付金额去向"
              disabled={busy}
              value={mode}
              onChange={(e) => {
                select(e.target.value);
                confirm(false);
                enter("");
                lookup("");
              }}
            >
              <Radio value="credit" disabled={!canCredit}>
                充入会员余额
              </Radio>
              <Radio value="note">客服余额备注</Radio>
            </Radio.Group>
          )}
          {credit && (
            <>
              {!member || queried ? (
                <Input.Search
                  aria-label="会员编号"
                  placeholder="客户确认的完整会员编号"
                  enterButton="核对会员"
                  value={code}
                  maxLength={32}
                  disabled={busy}
                  onChange={(e) => {
                    enter(e.target.value);
                    confirm(false);
                  }}
                  onSearch={(v) => {
                    lookup(v.trim());
                    confirm(false);
                  }}
                />
              ) : null}
              {data.warning && <Alert type="warning" message={data.warning} />}
              {member && queried === code.trim() && (
                <Alert
                  showIcon
                  type="info"
                  message={"会员 " + member.memberCode + " · " + member.label}
                  description={
                    member.evidence +
                    "。到账后可使用，不重复计入收入。请与客户核对账户。"
                  }
                />
              )}
            </>
          )}
          {mode === "note" && (
            <Alert
              showIcon
              type="info"
              message="登记为客户留存款，暂不充入钱包"
              description="核实后计入原交易日，仍可在「客服余额备注」中查询并转入会员余额。"
            />
          )}
          {!!mode && (
            <>
              <Input.TextArea
                disabled={busy}
                rows={2}
                showCount
                maxLength={100}
                placeholder="填写客户确认方式、付款凭证或留存约定"
                value={reason}
                onChange={(e) => {
                  write(e.target.value);
                  confirm(false);
                }}
              />
              <Checkbox
                checked={confirmed}
                disabled={
                  busy || (credit && (!member || queried !== code.trim()))
                }
                onChange={(e) => confirm(e.target.checked)}
              >
                已核对付款凭证和客户归属，确认将 {amount}{" "}
                {credit
                  ? "充入会员 " + (member?.memberCode || "余额")
                  : "登记为客户留存款"}
                ，此前未处理过这笔钱
              </Checkbox>
            </>
          )}
          <Space wrap>
            <Button disabled={busy} onClick={reset}>
              取消
            </Button>
            {!!mode && (
              <Button
                type="primary"
                loading={busy}
                disabled={!ready}
                onClick={save}
              >
                {credit ? "确认充值 " : "确认留存 "}
                {amount}
              </Button>
            )}
          </Space>
        </Space>
      )}
    </section>
  );
}
