import { financePost } from "@/services/api";
import { PlusOutlined } from "@ant-design/icons";
import { history, useAccess } from "@umijs/max";
import {
  Button,
  DatePicker,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Pagination,
  Segmented,
  Select,
  Space,
  message,
} from "antd";
import dayjs from "dayjs";
import { useState } from "react";
import "./operations.less";
import { money, today, useFinance } from "./shared";
type Row = {
  id: number;
  paidOn: string;
  category: string;
  purpose: string;
  payee: string;
  amount: string;
  paymentRef: string;
  reason: string;
  voucher: string;
};
const categories = [
  "办公采购",
  "场地租金",
  "水电网络",
  "市场推广",
  "交通差旅",
  "设备维护",
  "人员费用",
  "税费",
  "其他",
].map((value) => ({ value, label: value }));
const required = [{ required: true, message: "请填写此项" }];
export default function Expenses() {
  const access = useAccess();
  const [month, setMonth] = useState(today().slice(0, 7)),
    [category, setCategory] = useState<string>(),
    [q, setQ] = useState(""),
    [search, setSearch] = useState(""),
    [page, setPage] = useState(1),
    [voided, setVoided] = useState(false);
  const [task, setTask] = useState<{ key: string; row?: Row }>(),
    [busy, setBusy] = useState(false);
  const { data, refresh, placeholder } = useFinance<{
    rows: Row[];
    sum: string;
    total: number;
  }>("expenses/list", { month, category, q, page, voided });
  async function submit(v: any) {
    if (!task || busy) return;
    setBusy(true);
    try {
      if (task.row)
        await financePost("expenses/void", {
          id: task.row.id,
          reason: v.reason,
        });
      else {
        const paidOn = v.paidOn.format("YYYY-MM-DD");
        await financePost("expenses/create", {
          ...v,
          paidOn,
          requestKey: task.key,
        });
        setMonth(paidOn.slice(0, 7));
        setCategory(undefined);
        setQ("");
        setSearch("");
        setVoided(false);
      }
      message.success(task.row ? "已作废，月报已重新计算" : "支出已入账");
      setTask(undefined);
      setPage(1);
      refresh();
    } catch (e: any) {
      message.error(
        e?.response?.data?.message || e?.data?.message || "保存失败，请刷新核对"
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="funds">
      <header>
        <div>
          <h1>支出记账</h1>按实际付款日入账 · 钱包出款已自动统计，无需重复登记
        </div>
        <Space wrap>
          {access.canViewFinanceDashboard && (
            <Button onClick={() => history.push("/finance/operations")}>
              运营看板
            </Button>
          )}
          {access.canManageExpenses && (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() =>
                setTask({
                  key: Date.now() + "-" + Math.random().toString(36).slice(2),
                })
              }
            >
              记一笔
            </Button>
          )}
        </Space>
      </header>
      <section>
        <Space wrap>
          <DatePicker
            picker="month"
            inputReadOnly
            allowClear={false}
            disabledDate={(v) => v.format("YYYY-MM") > today().slice(0, 7)}
            value={dayjs(month + "-01")}
            onChange={(v) => {
              if (v) setMonth(v.format("YYYY-MM"));
              setPage(1);
            }}
          />
          <Select
            allowClear
            placeholder="全部分类"
            style={{ width: 132 }}
            options={categories}
            value={category}
            onChange={(v) => {
              setCategory(v);
              setPage(1);
            }}
          />
          <Input.Search
            placeholder="用途、收款方或流水号"
            allowClear
            maxLength={100}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onSearch={(v) => {
              setQ(v.trim());
              setPage(1);
            }}
          />
          <Segmented
            options={["已入账", "已作废"]}
            value={voided ? "已作废" : "已入账"}
            onChange={(v) => {
              setVoided(v === "已作废");
              setPage(1);
            }}
          />
        </Space>
        {!data ? (
          placeholder
        ) : (
          <>
            <header style={{ marginTop: 20 }}>
              <h2>
                {voided ? "作废金额" : "支出合计"} ¥{" "}
                {money(Math.round(Number(data.sum) * 100))}
              </h2>
              共 {data.total} 笔
            </header>
            {!data.rows.length && <Empty description="当前筛选下暂无支出" />}
            {data.rows.map((r) => (
              <article key={r.id}>
                <header>
                  <b>
                    {r.paidOn}　{r.category}
                  </b>
                  <h2>¥ {money(Math.round(Number(r.amount) * 100))}</h2>
                </header>
                <h3>{r.purpose}</h3>
                <header>
                  <span>
                    {[r.payee, "ZC-" + r.id, r.paymentRef, r.voucher]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  {!voided && access.canManageExpenses && (
                    <Button
                      type="link"
                      danger
                      onClick={() => setTask({ key: String(r.id), row: r })}
                    >
                      作废
                    </Button>
                  )}
                </header>
                {voided && <div>作废原因　{r.reason}</div>}
              </article>
            ))}
            <Pagination
              current={page}
              total={data.total}
              pageSize={20}
              hideOnSinglePage
              showSizeChanger={false}
              onChange={setPage}
            />
          </>
        )}
      </section>
      <Modal
        open={!!task}
        destroyOnClose
        title={task?.row ? "作废支出" : "记一笔支出"}
        maskClosable={false}
        onCancel={() => {
          if (!busy) setTask(undefined);
        }}
        okButtonProps={{
          form: "book",
          htmlType: "submit",
          danger: !!task?.row,
        }}
        okText={task?.row ? "确认作废" : "保存入账"}
        cancelText="取消"
        confirmLoading={busy}
      >
        {task && (
          <Form
            key={task.key}
            layout="vertical"
            id="book"
            onFinish={submit}
            initialValues={{ paidOn: dayjs(today()) }}
          >
            {task.row ? (
              <>
                <p>
                  {task.row.paidOn} · {task.row.purpose} · ¥{task.row.amount}
                  。作废后保留记录，并从支出中扣除。
                </p>
                <Form.Item name="reason" label="作废原因" rules={required}>
                  <Input maxLength={200} />
                </Form.Item>
              </>
            ) : (
              <>
                <Form.Item
                  name="amount"
                  label="支出金额（元）"
                  rules={required}
                >
                  <InputNumber
                    autoFocus
                    inputMode="decimal"
                    min={0.01}
                    max={9999999999.99}
                    precision={2}
                    style={{ width: "100%" }}
                  />
                </Form.Item>
                <Form.Item name="category" label="分类" rules={required}>
                  <Select options={categories} />
                </Form.Item>
                <Form.Item name="purpose" label="用途" rules={required}>
                  <Input maxLength={300} placeholder="例如，12 月办公室电费" />
                </Form.Item>
                <Form.Item name="paidOn" label="付款日期" rules={required}>
                  <DatePicker
                    inputReadOnly
                    disabledDate={(v) => v.format("YYYY-MM-DD") > today()}
                  />
                </Form.Item>
                <Form.Item name="payee" label="收款方（选填）">
                  <Input maxLength={80} />
                </Form.Item>
                <Form.Item
                  name="paymentRef"
                  label="付款流水号（选填，可防重复）"
                >
                  <Input maxLength={100} />
                </Form.Item>
              </>
            )}
          </Form>
        )}
      </Modal>
    </main>
  );
}
