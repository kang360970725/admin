import { financePost } from "@/services/api";
import { Alert, Button, Checkbox, Input, Modal, Radio, message } from "antd";
import { useRef, useState } from "react";
import { Difference } from "./Difference";
import { money } from "./shared";
import type { Row } from "./Statement";

export function canMerge(r: Row) {
  if (r.decision || r.mergeLocked) return false;
  if (r.status === "billOnly")
    return (
      !!r.bill && r.bill.cents > 0 && !r.candidates?.length && !!r.bill.refs[0]
    );
  return (
    r.status === "systemOnly" &&
    !!r.receipt?.orderId &&
    r.receipt.cents > 0 &&
    ["INITIAL", "SUPPLEMENT"].includes(r.receipt.kind || "")
  );
}

type Props = {
  day: string;
  rows: Row[];
  seed?: Row;
  open: boolean;
  canOpen: boolean;
  refresh: () => void;
  close: () => void;
};

export default function MergePayment(props: Props) {
  return props.open ? <PaymentForm {...props} /> : null;
}

function PaymentForm({ day, rows, seed, canOpen, refresh, close }: Props) {
  const [key, pick] = useState(seed?.bill?.key);
  const [ids, choose] = useState<string[]>(
    seed?.receipt ? [seed.receipt.id] : []
  );
  const [billSearch, searchBill] = useState("");
  const [orderSearch, searchOrder] = useState("");
  const [ref, setRef] = useState("");
  const [note, write] = useState("");
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const eligible = rows.filter(canMerge);
  const bills = eligible.flatMap((r) => (r.bill ? [r.bill] : []));
  const orders = eligible.flatMap((r) => (r.receipt ? [r.receipt] : []));
  const bill = bills.find((b) => b.key === key);
  const selected = orders.filter((o) => ids.includes(o.id));
  const orderCount = new Set(selected.map((o) => o.orderId)).size;
  const total = selected.reduce((sum, o) => sum + o.cents, 0);
  const delta = bill ? bill.cents - total : null;
  const possible =
    !!bills.length && new Set(orders.map((o) => o.orderId)).size >= 2;
  const ready =
    !!bill &&
    delta === 0 &&
    orderCount >= 2 &&
    selected.length === ids.length &&
    ids.length <= 50 &&
    ref.trim() === bill.refs[0] &&
    !!note.trim();
  const matches = (q: string, ...values: string[]) =>
    values
      .join(" ")
      .replace(/,/g, "")
      .toLowerCase()
      .includes(q.trim().replace(/,/g, "").toLowerCase());
  const flows = bills.filter((b) =>
    matches(billSearch, ...b.refs, b.time, money(b.cents))
  );
  const shown = orders.filter((o) =>
    matches(orderSearch, o.serial, o.staff, o.time, money(o.cents))
  );
  async function submit() {
    if (submitting.current || !ready || !bill) return;
    submitting.current = true;
    setBusy(true);
    try {
      await financePost("sqb/confirm-group", {
        day,
        lineKey: bill.key,
        receiptIds: ids,
        references: [ref.trim()],
        note: note.trim(),
      });
      message.success(
        "已核验 " + orderCount + " 个订单的合并付款，原始金额不变"
      );
      close();
      refresh();
    } catch (e: any) {
      message.error(
        e?.response?.data?.message || e?.data?.message || "核验失败，请重新核对"
      );
      if (e?.response?.status === 409) {
        close();
        refresh();
      }
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  return (
    <Modal
      title={"合并付款 · " + day}
      open
      width={820}
      onCancel={() => !busy && close()}
      maskClosable={false}
      closable={!busy}
      cancelText="取消"
      cancelButtonProps={{ disabled: busy }}
      okText="确认合并"
      okButtonProps={{ disabled: !ready }}
      onOk={submit}
      confirmLoading={busy}
      footer={possible ? undefined : <Button onClick={close}>关闭</Button>}
    >
      {!possible ? (
        <Alert
          showIcon
          type="info"
          message="暂无可合并的记录"
          description="需要同一天至少两个未匹配的订单和一笔独立的收钱吧流水。已匹配、有候选的流水、补收核验中的记录和退款不可选。"
        />
      ) : (
        <div className="sqb-merge">
          <div className="sqb-merge-total" aria-live="polite">
            <span>
              收钱吧 <b>{bill ? "¥" + money(bill.cents) : "待选择"}</b>
            </span>
            <span>
              {orderCount} 个订单 · {selected.length} 笔 <b>¥{money(total)}</b>
            </span>
            <span>
              差额{" "}
              <b>
                <Difference value={delta} />
              </b>
            </span>
          </div>
          <div className="sqb-merge-columns">
            <div>
              <strong>1. 选择一笔收钱吧流水</strong>
              <Input
                allowClear
                disabled={busy}
                placeholder="流水号、时间或金额"
                value={billSearch}
                onChange={(e) => searchBill(e.target.value)}
              />
              <div className="sqb-merge-options">
                {!flows.length && "没有符合条件的流水"}
                {flows.map((b) => (
                  <Radio
                    key={b.key}
                    name="sqb-flow"
                    checked={key === b.key}
                    disabled={busy}
                    onChange={() => {
                      pick(b.key);
                      setRef("");
                      write("");
                    }}
                  >
                    <b>
                      ¥{money(b.cents)}　{b.time.slice(11)}
                    </b>
                    <small>{b.refs[0]}</small>
                  </Radio>
                ))}
              </div>
            </div>
            <div>
              <strong>2. 勾选至少两个订单</strong>
              <Input
                allowClear
                disabled={busy}
                placeholder="订单号、经手人、时间或金额"
                value={orderSearch}
                onChange={(e) => searchOrder(e.target.value)}
              />
              <div className="sqb-merge-options">
                {!shown.length && "没有符合条件的订单"}
                {shown.map((o) => (
                  <Checkbox
                    key={o.id}
                    checked={ids.includes(o.id)}
                    disabled={busy || (ids.length >= 50 && !ids.includes(o.id))}
                    onChange={(e) => {
                      choose(
                        e.target.checked
                          ? [...ids, o.id]
                          : ids.filter((i) => i !== o.id)
                      );
                      write("");
                    }}
                  >
                    <b>
                      ¥{money(o.cents)}　{o.time.slice(11)} ·{" "}
                      {o.kind === "INITIAL" ? "首款" : "补款"}
                    </b>
                    <small>
                      {o.serial} · {o.staff}
                    </small>
                  </Checkbox>
                ))}
              </div>
            </div>
          </div>
          {bill && (
            <p>
              已选流水　{bill.refs[0]} · {bill.time.slice(11)}
            </p>
          )}
          {!!selected.length && (
            <div>
              已选订单
              {selected.map((o) => (
                <div className="sqb-merge-selected" key={o.id}>
                  <span>
                    {canOpen ? (
                      <a
                        target="_blank"
                        rel="noopener noreferrer"
                        href={"/orders/" + o.orderId}
                      >
                        {o.serial} ↗
                      </a>
                    ) : (
                      o.serial
                    )}
                    {" · "}
                    {o.kind === "INITIAL" ? "首款" : "补款"} ¥{money(o.cents)}
                  </span>
                  <Button
                    type="link"
                    size="small"
                    disabled={busy}
                    onClick={() => {
                      choose(ids.filter((i) => i !== o.id));
                      write("");
                    }}
                  >
                    移除
                  </Button>
                </div>
              ))}
            </div>
          )}
          <small>
            只列出当天未匹配、未进入补收核验的独立流水和订单。最多选 50
            笔收款。请核实付款凭证覆盖以上所有订单，合计一致才可确认，确认后不能单笔撤销。
          </small>
          <Input
            disabled={busy || !bill}
            maxLength={128}
            placeholder="填写付款凭证上的完整收钱吧主流水号"
            value={ref}
            onChange={(e) => setRef(e.target.value)}
          />
          {ref.trim() && bill && ref.trim() !== bill.refs[0] && (
            <span role="alert">主流水号与所选流水不一致</span>
          )}
          <Input.TextArea
            disabled={busy}
            rows={2}
            maxLength={160}
            showCount
            placeholder="填写核实依据，例如客户提供的付款凭证和对应订单"
            value={note}
            onChange={(e) => write(e.target.value)}
          />
        </div>
      )}
    </Modal>
  );
}
