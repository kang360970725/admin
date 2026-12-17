import {
  confirmEquipmentRentalBillPaidExternal,
  confirmOfflineFeeBillPaidExternal,
  listEquipmentRentalBills,
  listOfflineFeeBills,
  payEquipmentRentalBill,
  payOfflineFeeBill,
  type EquipmentRentalBill,
  type OfflineFeeBill,
} from "@/services/api";
import { maskPhone } from "@/utils/privacy";
import { useAccess } from "@umijs/max";
import {
  Alert,
  Button,
  Card,
  DatePicker,
  Empty,
  Form,
  Input,
  InputNumber,
  List,
  Modal,
  Space,
  Tabs,
  Tag,
  message,
} from "antd";
import { useEffect, useRef, useState } from "react";
type Bill = OfflineFeeBill | EquipmentRentalBill;
const money = (v: number) => "¥" + Number(v).toFixed(2);
function Outstanding({ equipment }: { equipment: boolean }) {
  const [page, setPage] = useState(1),
    [month, setMonth] = useState<string>(),
    [userId, setUserId] = useState<number>();
  const [result, setResult] = useState<{
    list: Bill[];
    total: number;
    stats?: { remainingAmount: number };
  }>();
  const [version, reload] = useState(0),
    [error, setError] = useState(false),
    [busy, setBusy] = useState(false);
  const [choice, setChoice] = useState<{ bill: Bill; external: boolean }>();
  const lock = useRef(false);
  const label = equipment ? "设备租赁费" : "线下费用";
  useEffect(() => {
    let current = true;
    setResult(undefined);
    setError(false);
    const query = { page, limit: 15, billMonth: month, userId };
    const request = equipment
      ? listEquipmentRentalBills({ ...query, status: "PENDING" })
      : listOfflineFeeBills({ ...query, onlyOutstanding: true });
    request
      .then((data) => {
        if (!current) return;
        if (!data.list.length && page > 1) {
          setPage(1);
          return;
        }
        setResult(data);
      })
      .catch(() => {
        if (current) setError(true);
      });
    return () => {
      current = false;
    };
  }, [page, month, userId, equipment, version]);
  async function settle(v: { amount: number; remark: string }) {
    if (!choice || lock.current) return;
    lock.current = true;
    setBusy(true);
    const { bill, external } = choice;
    try {
      const args = {
        billId: bill.id,
        amount: equipment ? Number(bill.remainingAmount) : v.amount,
        remark: v.remark.trim(),
      };
      if (external) {
        if (equipment) await confirmEquipmentRentalBillPaidExternal(args);
        else await confirmOfflineFeeBillPaidExternal(args);
      } else if (equipment)
        await payEquipmentRentalBill({ billId: bill.id, remark: args.remark });
      else await payOfflineFeeBill(args);
      message.success(external ? "已登记外部收款" : "已完成钱包扣款");
    } catch (e: any) {
      message.error(
        e?.response?.data?.message ||
          e?.data?.message ||
          "请刷新核对账单状态再操作"
      );
    } finally {
      setBusy(false);
      lock.current = false;
      setChoice(undefined);
      reload((v) => v + 1);
    }
  }
  return (
    <>
      <Space wrap style={{ marginBottom: 18 }}>
        <DatePicker
          picker="month"
          placeholder="全部账期"
          inputReadOnly
          onChange={(v) => {
            setMonth(v?.format("YYYY-MM"));
            setPage(1);
          }}
        />
        <Input.Search
          allowClear
          placeholder="输入服务者 ID"
          inputMode="numeric"
          onSearch={(v) => {
            if (v && !/^[1-9]\d{0,8}$/.test(v))
              return message.warning("请填写有效服务者 ID");
            setUserId(v ? Number(v) : undefined);
            setPage(1);
          }}
        />
        <Button onClick={() => reload((v) => v + 1)}>刷新</Button>
      </Space>
      {error ? (
        <Alert type="error" message="账单加载失败，请刷新重试" />
      ) : (
        <List
          loading={!result}
          dataSource={result?.list || []}
          header={
            result && (
              <b>
                共 {result.total} 笔　未结清{" "}
                {money(result.stats?.remainingAmount || 0)}
              </b>
            )
          }
          locale={{ emptyText: <Empty description="当前条件下没有待结账单" /> }}
          pagination={{
            current: page,
            pageSize: 15,
            total: result?.total || 0,
            onChange: setPage,
            hideOnSinglePage: true,
            showSizeChanger: false,
            simple: true,
          }}
          renderItem={(bill) => (
            <List.Item style={{ flexWrap: "wrap", gap: 14 }}>
              <div>
                <b>
                  {bill.user?.name || maskPhone(bill.user?.phone) || "服务者"} ·
                  #{bill.userId}
                </b>
                　<Tag>{bill.billMonth}</Tag>
                <div>
                  账单 #{bill.id}　已缴 {money(bill.paidAmount)}　待结{" "}
                  <b>{money(bill.remainingAmount)}</b>
                </div>
              </div>
              <Space wrap>
                <Button onClick={() => setChoice({ bill, external: true })}>
                  登记外部收款
                </Button>
                <Button
                  type="primary"
                  onClick={() => setChoice({ bill, external: false })}
                >
                  钱包扣款
                </Button>
              </Space>
            </List.Item>
          )}
        />
      )}
      <Modal
        title={choice?.external ? "登记已收到的款项" : "确认扣减服务者钱包余额"}
        open={!!choice}
        destroyOnClose
        onCancel={() => {
          if (!busy) setChoice(undefined);
        }}
        maskClosable={false}
        confirmLoading={busy}
        okButtonProps={{
          form: "settle-" + label,
          htmlType: "submit",
          danger: !choice?.external,
        }}
        okText={choice?.external ? "确认收款" : "确认扣款"}
        cancelText="取消"
      >
        {choice && (
          <Form
            layout="vertical"
            id={"settle-" + label}
            onFinish={settle}
            initialValues={{ amount: Number(choice.bill.remainingAmount) }}
          >
            <p>
              {choice.bill.user?.name} #{choice.bill.userId} ·{" "}
              {choice.bill.billMonth} {label} · 账单 #{choice.bill.id}
            </p>
            <p>
              {choice.external
                ? "仅登记已到账款项，不会扣减钱包。"
                : "确认后会实际扣减服务者可用余额。"}
              {equipment ? "设备费按剩余金额整笔结清。" : ""}
            </p>
            <Form.Item
              label="结算金额（元）"
              name="amount"
              rules={[{ required: true }]}
            >
              <InputNumber
                min={0.01}
                max={Number(choice.bill.remainingAmount)}
                disabled={
                  equipment ||
                  ("enforceFullPayment" in choice.bill &&
                    choice.bill.enforceFullPayment)
                }
                precision={2}
              />
            </Form.Item>
            <Form.Item
              label={choice.external ? "渠道与收款凭证" : "扣款说明"}
              name="remark"
              rules={[
                { required: true, whitespace: true, message: "请填写核对依据" },
              ]}
            >
              <Input.TextArea maxLength={120} />
            </Form.Item>
          </Form>
        )}
      </Modal>
    </>
  );
}
export default function PendingBills() {
  const access = useAccess();
  return (
    <Card title="待结账单">
      <div>显示历史及后续未结清账单。缴清后自动移出列表。</div>
      <Tabs
        items={[
          ...(access.canViewFinanceOfflineFees
            ? [
                {
                  key: "offline",
                  label: "线下费用",
                  children: <Outstanding equipment={false} />,
                },
              ]
            : []),
          ...(access.canViewFinanceEquipmentRentalFees
            ? [
                {
                  key: "equipment",
                  label: "设备租赁费",
                  children: <Outstanding equipment />,
                },
              ]
            : []),
        ]}
      />
    </Card>
  );
}
