import BillingReview from './BillingReview';
import React, { useMemo, useRef, useState } from 'react';
import { Alert, Button, Card, Col, DatePicker, Descriptions, Form, Input, InputNumber, List, Table, message, Modal, Popconfirm, Row, Segmented, Select, Space, Statistic, Tabs, Tag } from 'antd';
import type { ActionType, ProColumns } from '@ant-design/pro-components';
import { AdminTable as ProTable } from '@/components/AdminTable';
import dayjs from 'dayjs';
import {
  confirmEquipmentRentalBillPaidExternal,
  createEquipmentRentalContract,
  EquipmentRentalBill,
  EquipmentRentalContract,
  generateEquipmentRentalBills,
  getPlayerOptions,
  listEquipmentRentalBills,
  listEquipmentRentalContracts,
  payEquipmentRentalBill,
  refundEquipmentRentalBill,
  updateEquipmentRentalContract,
  waiveEquipmentRentalBill,
} from '@/services/api';
import { maskPhone } from '@/utils/privacy';

const currentShanghaiMonth = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit' }).format(new Date());
const latestGeneratableMonth = () => {
  const today = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  return dayjs(today).add(7, 'day').startOf('month').subtract(1, 'month').format('YYYY-MM');
};
const billingDate = (value?: string) => value?.slice(0, 10) || '-';
const money = (v: any) => Number(v ?? 0).toFixed(2);
const monthValue = (value: any) => (dayjs.isDayjs(value) ? value.format('YYYY-MM') : String(value || ''));
const dateValue = (value: any) => (dayjs.isDayjs(value) ? value.format('YYYY-MM-DD') : String(value || ''));

const isVoided = (bill: EquipmentRentalBill) =>
  !bill.walletTxId && Number(bill.amount) === 0 && /^已作废[：:]/.test(bill.remark || '');

const billStatus = (bill: EquipmentRentalBill) => {
  if (isVoided(bill)) return '已作废';
  if (bill.status === 'WAIVED') return '已减免';
  if (bill.status === 'PENDING') return '待确认';
  if (bill.walletTxId) return '已扣费';
  return Number(bill.amount) === 0 ? '零金额结清' : '已缴费';
};

function reviewContractPeriods(contract: EquipmentRentalContract, bills: EquipmentRentalBill[]) {
  const end = contract.endDate?.slice(0, 10)
    || (contract.endMonth ? dayjs(contract.endMonth + '-01').endOf('month').format('YYYY-MM-DD') : undefined);
  const cutoffUnknown = contract.status === 'INACTIVE' && !end;
  const lastClosedDay = dayjs(currentShanghaiMonth() + '-01').subtract(1, 'day').format('YYYY-MM-DD');
  const reviewEnd = end && end < lastClosedDay ? end : lastClosedDay;
  let cursor = contract.startDate?.slice(0, 10) || contract.startMonth + '-01';
  const gaps: string[] = [];
  const issues = new Map<number, string[]>();
  const activeBills = bills.filter((bill) => !isVoided(bill) && bill.periodStart && bill.periodEnd);
  activeBills.forEach((bill, index) => {
    const from = billingDate(bill.periodStart);
    const to = billingDate(bill.periodEnd);
    const flags = [];
    if (end && to > end) flags.push('超截止日');
    const overlaps = activeBills.filter((other, otherIndex) => otherIndex !== index
      && billingDate(other.periodStart) <= to && billingDate(other.periodEnd) >= from);
    if (overlaps.length) flags.push(`与 ${overlaps.map((other) => '#' + other.id).join('、')} 重叠`);
    if (flags.length) issues.set(bill.id, flags);
    if (from > cursor && cursor <= reviewEnd) {
      gaps.push(`${cursor} ~ ${from > reviewEnd ? reviewEnd : dayjs(from).subtract(1, 'day').format('YYYY-MM-DD')}`);
    }
    const next = dayjs(to).add(1, 'day').format('YYYY-MM-DD');
    if (next > cursor) cursor = next;
  });
  if (cursor <= reviewEnd) gaps.push(`${cursor} ~ ${reviewEnd}`);
  return { end, cutoffUnknown, gaps: cutoffUnknown ? [] : gaps, issues };
}

type BillRow = EquipmentRentalBill & { children?: EquipmentRentalBill[] };

function groupBillsByProvider(bills: EquipmentRentalBill[]): BillRow[] {
  const groups = new Map<number, EquipmentRentalBill[]>();
  for (const bill of bills) {
    const group = groups.get(bill.userId);
    if (group) group.push(bill);
    else groups.set(bill.userId, [bill]);
  }
  return Array.from(groups.values(), (children) => ({
    ...children[0],
    id: -children[0].userId,
    amount: children.reduce((total, bill) => total + Number(bill.amount), 0),
    remainingAmount: children.reduce((total, bill) => total + Number(bill.remainingAmount), 0),
    children,
  }));
}

const EquipmentRentalFeesPage: React.FC = () => {
  const contractActionRef = useRef<ActionType>();
  const billActionRef = useRef<ActionType>();
  const [contractOpen, setContractOpen] = useState(false);
  const [editingContract, setEditingContract] = useState<EquipmentRentalContract | null>(null);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [externalPaidOpen, setExternalPaidOpen] = useState(false);
  const [externalPaidBill, setExternalPaidBill] = useState<EquipmentRentalBill | null>(null);
  const [refundOpen, setRefundOpen] = useState(false);
  const [refundBill, setRefundBill] = useState<EquipmentRentalBill | null>(null);
  const [reconciliations, setReconciliations] = useState<any[]>([]);
  const [reconciliationOpen, setReconciliationOpen] = useState(false);
  const [logBill, setLogBill] = useState<EquipmentRentalBill | null>(null);
  const [contractHistory, setContractHistory] = useState<EquipmentRentalContract | null>(null);
  const historyRequest = useRef(0);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyBills, setHistoryBills] = useState<EquipmentRentalBill[]>([]);
  const [historyError, setHistoryError] = useState(false);
  const [exceptionsOnly, setExceptionsOnly] = useState(false);

  const openContractHistory = async (contract: EquipmentRentalContract) => {
    const requestId = ++historyRequest.current;
    setContractHistory(contract);
    setHistoryBills([]);
    setHistoryError(false);
    setExceptionsOnly(false);
    setHistoryLoading(true);
    try {
      const first = await listEquipmentRentalBills({ contractId: contract.id, page: 1, limit: 100 });
      const pages = [first];
      for (let page = 2; page <= Math.ceil(first.total / 100); page += 1) {
        pages.push(await listEquipmentRentalBills({ contractId: contract.id, page, limit: 100 }));
      }
      if (requestId !== historyRequest.current) return;
      setHistoryBills(pages.flatMap((result) => result.list).sort((a, b) =>
        (a.periodStart || '').localeCompare(b.periodStart || '') || a.id - b.id));
    } catch {
      if (requestId === historyRequest.current) setHistoryError(true);
    } finally {
      if (requestId === historyRequest.current) setHistoryLoading(false);
    }
  };

  const [submitting, setSubmitting] = useState(false);
  const [staffLoading, setStaffLoading] = useState(false);
  const [staffOptions, setStaffOptions] = useState<Array<{ label: string; value: number }>>([]);
  const [reviewRevision, setReviewRevision] = useState(0);
  const [billView, setBillView] = useState<'grouped' | 'flat'>('grouped');
  const [billStats, setBillStats] = useState({
    billAmount: 0,
    chargedAmount: 0,
    externalPaidAmount: 0,
    waivedAmount: 0,
    remainingAmount: 0,
  });
  const [contractForm] = Form.useForm();
  const [generateForm] = Form.useForm();
  const [externalPaidForm] = Form.useForm();
  const [refundForm] = Form.useForm();

  const openRefund = (row: EquipmentRentalBill, presetAmount?: number, presetRemark?: string) => {
    setRefundBill(row);
    refundForm.resetFields();
    refundForm.setFieldsValue({
      amount: Number(presetAmount ?? row.refundableAmount ?? row.paidAmount ?? 0),
      remark: presetRemark || '',
    });
    setRefundOpen(true);
  };

  const fetchStaffOptions = async (keyword?: string) => {
    try {
      setStaffLoading(true);
      const res: any = await getPlayerOptions({
        keyword: String(keyword || '').trim() || undefined,
        onlyIdle: false,
        includeFrozen: true,
        limit: 100,
      });
      const rows = Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : [];
      setStaffOptions(rows.map((item: any) => ({
        label: `${item.name || item.realName || maskPhone(item.phone) || `#${item.id}`} (${maskPhone(item.phone)})`,
        value: Number(item.id),
      })));
    } catch (e: any) {
      message.error(e?.data?.message || e?.message || '获取员工失败');
    } finally {
      setStaffLoading(false);
    }
  };

  const openCreateContract = async () => {
    setEditingContract(null);
    contractForm.resetFields();
    contractForm.setFieldsValue({
      monthlyAmount: 0,
      startDate: dayjs(),
      status: 'ACTIVE',
    });
    setContractOpen(true);
    await fetchStaffOptions();
  };

  const openEditContract = (row: EquipmentRentalContract) => {
    setEditingContract(row);
    contractForm.setFieldsValue({
      userId: Number(row.userId),
      monthlyAmount: Number(row.monthlyAmount || 0),
      startDate: row.startDate ? dayjs(row.startDate) : row.startMonth ? dayjs(`${row.startMonth}-01`) : undefined,
      endDate: row.endDate ? dayjs(row.endDate) : row.endMonth ? dayjs(`${row.endMonth}-01`).endOf('month') : undefined,
      status: row.status,
      remark: row.remark || '',
    });
    setContractOpen(true);
    void fetchStaffOptions(row.user?.phone || row.user?.name || '');
  };

  const contractColumns = useMemo<ProColumns<EquipmentRentalContract>[]>(() => [
    { title: '合同 ID', dataIndex: 'id', width: 95, search: false },
    {
      title: '员工',
      dataIndex: 'userId',
      width: 160,
      search: false,
      render: (_, row) => row.user?.name || maskPhone(row.user?.phone) || `#${row.userId}`,
    },
    { title: '手机号', dataIndex: ['user', 'phone'], width: 130, search: false, render: (v) => maskPhone(v as any) },
    { title: '月租', dataIndex: 'monthlyAmount', width: 100, search: false, render: (_, row) => `¥${money(row.monthlyAmount)}` },
    { title: '起租日', dataIndex: 'startDate', width: 120, search: false, render: (_, row) => row.startDate ? dayjs(row.startDate).format('YYYY-MM-DD') : row.startMonth || '-' },
    { title: '结束日', dataIndex: 'endDate', width: 120, search: false, render: (_, row) => row.endDate ? dayjs(row.endDate).format('YYYY-MM-DD') : row.endMonth || '-' },
    {
      title: '状态',
      dataIndex: 'status',
      valueType: 'select',
      width: 100,
      valueEnum: { ACTIVE: { text: '启用' }, INACTIVE: { text: '停用' } },
      render: (_, row) => <Tag color={row.status === 'ACTIVE' ? 'success' : 'default'}>{row.status === 'ACTIVE' ? '启用' : '停用'}</Tag>,
    },
    {
      title: '操作',
      valueType: 'option',
      width: 260,
      render: (_, row) => [
        <a key="history" onClick={() => void openContractHistory(row)}>账期核对</a>,
        <a key="edit" onClick={() => openEditContract(row)}>编辑</a>,
      ],
    },
  ], []);

  const billColumns = useMemo<ProColumns<EquipmentRentalBill>[]>(() => [
    { title: '计费区间', dataIndex: 'periodStart', width: 220, search: false, render: (_, row) => `${billingDate(row.periodStart)} ~ ${billingDate(row.periodEnd)}` },
    { title: '合同 ID', dataIndex: 'contractId', width: 95, valueType: 'digit' },
    {
      title: '归档月份',
      hideInTable: true,
      dataIndex: 'billMonth',
      width: 120,
      valueType: 'dateMonth',
      transform: (value: any) => ({ billMonth: value ? monthValue(value) : undefined }),
    },
    {
      title: '员工',
      dataIndex: 'userId',
      valueType: 'select',
      width: 160,
      fieldProps: {
        showSearch: true,
        filterOption: false,
        loading: staffLoading,
        options: staffOptions,
        placeholder: '搜索员工',
        onSearch: fetchStaffOptions,
        onDropdownVisibleChange: (open: boolean) => {
          if (open && !staffOptions.length) void fetchStaffOptions();
        },
      },
      render: (_, row) => row.user?.name || maskPhone(row.user?.phone) || `#${row.userId}`,
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 110,
      valueType: 'select',
      valueEnum: { PENDING: { text: '待确认' }, PAID: { text: '已缴费' }, WAIVED: { text: '已减免' } },
      render: (_, row) => {
        const color = row.status === 'PAID' ? 'success' : row.status === 'WAIVED' ? 'default' : 'warning';
        const label = billStatus(row);
        return <Tag color={isVoided(row) ? 'default' : color}>{label}</Tag>;
      },
    },
    { title: '应缴', dataIndex: 'amount', width: 100, search: false, render: (_, row) => `¥${money(row.amount)}` },
    { title: '待缴', dataIndex: 'remainingAmount', width: 100, search: false, render: (_, row) => `¥${money(row.remainingAmount)}` },
    {
      title: '缴费日',
      dataIndex: 'dueAt',
      width: 120,
      search: false,
      render: (_, row) => row.dueAt ? dayjs(row.dueAt).format('YYYY-MM-DD') : '-',
    },
    {
      title: '风险',
      dataIndex: 'onlyRisk',
      valueType: 'select',
      width: 120,
      valueEnum: { true: { text: '仅余额不足' } },
      render: (_, row) => row.insufficient ? <Tag color="red">余额不足</Tag> : <Tag>正常</Tag>,
    },
    {
      title: '操作',
      valueType: 'option',
      width: 260,
      render: (_, row) => {
        const actions: React.ReactNode[] = row.status === 'PENDING' ? [
        <Popconfirm
          key="pay"
          title="确认手动缴纳该设备租赁费？"
          description="确认后会直接从陪玩可用余额扣除，允许可用余额为负，但总资产不能小于 0。"
          onConfirm={async () => {
            try {
              await payEquipmentRentalBill({ billId: row.id });
              message.success('已手动缴费');
              billActionRef.current?.reload();
            setReviewRevision((value) => value + 1);
            } catch (e: any) {
              message.error(e?.data?.message || e?.message || '操作失败');
            }
          }}
        >
          <a>手动缴费</a>
        </Popconfirm>,
        <a
          key="externalPaid"
          onClick={() => {
            setExternalPaidBill(row);
            externalPaidForm.resetFields();
            externalPaidForm.setFieldsValue({
              amount: Number(row.remainingAmount || row.amount || 0),
              remark: '',
            });
            setExternalPaidOpen(true);
          }}
        >
          其他渠道已缴
        </a>,
        <Popconfirm
          key="waive"
          title="确认减免该设备租赁费？"
          onConfirm={async () => {
            try {
              await waiveEquipmentRentalBill({ billId: row.id });
              message.success('已减免');
              billActionRef.current?.reload();
            setReviewRevision((value) => value + 1);
            } catch (e: any) {
              message.error(e?.data?.message || e?.message || '操作失败');
            }
          }}
        >
          <a>减免</a>
        </Popconfirm>,
        ] : [];
        if (row.canRefund && Number(row.refundableAmount || 0) > 0) {
          actions.push(<a key="refund" onClick={() => openRefund(row)}>退费</a>);
        }
        actions.unshift(<a key="details" onClick={() => setLogBill(row)}>账单明细</a>);
        return actions;
      },
    },
  ], [staffLoading, staffOptions]);

  const groupedBillColumns: ProColumns<BillRow>[] = billColumns.map((column) => ({
    ...column,
    render: (value, row, index, action, schema) => {
      if (!row.children) return column.render ? column.render(value, row, index, action, schema) : value;
      switch (column.dataIndex) {
        case 'periodStart':
          return <strong>{row.user?.name || maskPhone(row.user?.phone) || `服务者 #${row.userId}`}</strong>;
        case 'userId':
          return `${row.children.length} 张账单`;
        case 'amount':
          return `¥${money(row.amount)}`;
        case 'remainingAmount':
          return `¥${money(row.remainingAmount)}`;
        default:
          return '—';
      }
    },
  }));

  const historyReview = contractHistory && !historyLoading && !historyError
    ? reviewContractPeriods(contractHistory, historyBills) : null;

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Alert
        type="warning"
        showIcon
        message="设备租赁费需陪玩主动确认后扣款"
        description="系统每月生成上月账单。进入缴费日前 1 天后才会在提现时预留应缴费用。"
      />



      <Tabs
        defaultActiveKey="review"
        items={[
          { key: 'review', label: '账单核对', children: <BillingReview onBill={setLogBill} revision={reviewRevision} /> },
          {
            key: 'contracts',
            label: '租赁配置',
            children: (
              <ProTable<EquipmentRentalContract>
                rowKey="id"
                actionRef={contractActionRef}
                columns={contractColumns}
                search={false}
                pagination={{ pageSize: 10 }}
                toolBarRender={() => [
                  <Button key="create" type="primary" onClick={openCreateContract}>新增租赁配置</Button>,
                ]}
                request={async (params) => {
                  const res = await listEquipmentRentalContracts({ page: params.current, limit: params.pageSize });
                  return { data: res?.list || [], total: Number(res?.total || 0), success: true };
                }}
              />
            ),
          },
          {
            key: 'bills',
            label: '账单明细',
            children: (
              <Space direction="vertical" size="middle" style={{ display: 'flex' }}>
                <Row gutter={[12, 12]}>
                  <Col xs={12} md={4}><Card size="small"><Statistic title="账单金额" value={billStats.billAmount} precision={2} prefix="¥" /></Card></Col>
                  <Col xs={12} md={5}><Card size="small"><Statistic title="钱包结算金额" value={billStats.chargedAmount} precision={2} prefix="¥" /></Card></Col>
                  <Col xs={12} md={5}><Card size="small"><Statistic title="其他渠道结算" value={billStats.externalPaidAmount} precision={2} prefix="¥" /></Card></Col>
                  <Col xs={12} md={5}><Card size="small"><Statistic title="减免" value={billStats.waivedAmount} precision={2} prefix="¥" /></Card></Col>
                  <Col xs={12} md={5}><Card size="small"><Statistic title="未结清" value={billStats.remainingAmount} precision={2} prefix="¥" /></Card></Col>
                </Row>
              <ProTable<BillRow>
                rowKey="id"
                actionRef={billActionRef}
                columns={billView === 'grouped' ? groupedBillColumns : billColumns}
                params={{ billView }}
                scroll={{ x: 1250 }}
                search={{ labelWidth: 86 }}
                pagination={billView === 'grouped' ? false : { pageSize: 20 }}
                toolBarRender={() => [
                  <Segmented
                    key="view"
                    value={billView}
                    options={[{ label: '按服务者', value: 'grouped' }, { label: '逐张账单', value: 'flat' }]}
                    onChange={(value) => setBillView(value as 'grouped' | 'flat')}
                  />,
                  <Button
                    key="generate"
                    onClick={() => {
                      generateForm.setFieldsValue({ month: dayjs(currentShanghaiMonth() + '-01').subtract(1, 'month') });
                      setGenerateOpen(true);
                    }}
                  >
                    生成月账单
                  </Button>,
                ]}
                request={async (params: any) => {
                  const grouped = params.billView === 'grouped';
                  const query = {
                    billMonth: params.billMonth ? monthValue(params.billMonth) : undefined,
                    status: params.status,
                    contractId: params.contractId ? Number(params.contractId) : undefined,
                    userId: params.userId ? Number(params.userId) : undefined,
                    onlyRisk: params.onlyRisk === true || params.onlyRisk === 'true',
                  };
                  const res = await listEquipmentRentalBills({
                    ...query,
                    page: grouped ? 1 : params.current,
                    limit: grouped ? 100 : params.pageSize,
                  });
                  const bills = res?.list || [];
                  if (grouped) {
                    for (let page = 2; page <= Math.ceil(Number(res?.total || 0) / 100); page += 1) {
                      const next = await listEquipmentRentalBills({ ...query, page, limit: 100 });
                      bills.push(...next.list);
                    }
                  }
                  setBillStats({
                    billAmount: Number(res?.stats?.billAmount || 0),
                    chargedAmount: Number(res?.stats?.chargedAmount || 0),
                    externalPaidAmount: Number(res?.stats?.externalPaidAmount || 0),
                    waivedAmount: Number(res?.stats?.waivedAmount || 0),
                    remainingAmount: Number(res?.stats?.remainingAmount || 0),
                  });
                  const data = grouped ? groupBillsByProvider(bills) : bills;
                  return { data, total: grouped ? data.length : Number(res?.total || 0), success: true };
                }}
              />
              </Space>
            ),
          },
      ]}
      />

      <Modal
        title="确认其他渠道已缴费"
        open={externalPaidOpen}
        confirmLoading={submitting}
        onCancel={() => {
          setExternalPaidOpen(false);
          setExternalPaidBill(null);
        }}
        onOk={async () => {
          try {
            const values = await externalPaidForm.validateFields();
            if (!externalPaidBill?.id) return;
            setSubmitting(true);
            await confirmEquipmentRentalBillPaidExternal({
              billId: externalPaidBill.id,
              amount: Number(values.amount),
              remark: String(values.remark || '').trim(),
            });
            message.success('已确认其他渠道缴费');
            setExternalPaidOpen(false);
            setExternalPaidBill(null);
            billActionRef.current?.reload();
            setReviewRevision((value) => value + 1);
          } catch (e: any) {
            if (!e?.errorFields) message.error(e?.data?.message || e?.message || '确认失败');
          } finally {
            setSubmitting(false);
          }
        }}
      >
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          <Alert
            type="info"
            showIcon
            message="该操作不会扣除员工钱包余额"
            description="可按实际情况修改本次确认金额；确认后账单金额同步为该金额。请填写真实收款渠道、凭证或调整原因。"
          />
          <Form form={externalPaidForm} layout="vertical">
            <Form.Item
              label="实际缴费金额"
              name="amount"
              rules={[{ required: true, message: '请输入实际缴费金额' }]}
            >
              <InputNumber min={0.01} precision={2} addonBefore="¥" style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item
              label="调整原因 / 缴费说明"
              name="remark"
              rules={[{ required: true, message: '请填写其他渠道缴费说明' }]}
            >
              <Input.TextArea rows={3} placeholder="例如：微信收款码已收 / 现金已收 / 银行转账流水号..." />
            </Form.Item>
          </Form>
        </Space>
      </Modal>

      <Modal
        title="确认设备费退费"
        open={refundOpen}
        confirmLoading={submitting}
        okText="确认退费"
        okButtonProps={{ danger: true }}
        onCancel={() => {
          setRefundOpen(false);
          setRefundBill(null);
        }}
        onOk={async () => {
          try {
            const values = await refundForm.validateFields();
            if (!refundBill?.id) return;
            setSubmitting(true);
            await refundEquipmentRentalBill({
              billId: refundBill.id,
              amount: Number(values.amount),
              remark: String(values.remark || '').trim(),
            });
            message.success('退费成功，款项已退回服务者可用余额');
            setRefundOpen(false);
            setRefundBill(null);
            billActionRef.current?.reload();
            setReviewRevision((value) => value + 1);
          } catch (e: any) {
            if (!e?.errorFields) message.error(e?.data?.message || e?.message || '退费失败');
          } finally {
            setSubmitting(false);
          }
        }}
      >
        <Alert
          type="warning"
          showIcon
          message={`本单最多可退 ¥${money(refundBill?.refundableAmount || 0)}`}
          description="只有服务者自行确认扣缴且存在钱包流水的设备费才允许退费；支持部分退费，退款将原路回到服务者可用余额并生成关联流水。"
          style={{ marginBottom: 16 }}
        />
        <Form form={refundForm} layout="vertical">
          <Form.Item label="退费金额" name="amount" rules={[{ required: true, message: '请输入退费金额' }]}>
            <InputNumber min={0.01} max={Number(refundBill?.refundableAmount || 0)} precision={2} addonBefore="¥" style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item label="退费原因" name="remark" rules={[{ required: true, whitespace: true, message: '退费原因必填' }]}>
            <Input.TextArea rows={3} placeholder="请填写重算差异、配置调整或其他退费原因" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="重算结果"
        open={reconciliationOpen}
        footer={<Button type="primary" onClick={() => setReconciliationOpen(false)}>完成</Button>}
        onCancel={() => setReconciliationOpen(false)}
        width={760}
      >
        <List
          dataSource={reconciliations}
          locale={{ emptyText: '已缴费账单金额均正确，无需调整' }}
          renderItem={(item: any) => (
            <List.Item
              actions={item.canRefund ? [
                <Button
                  key="refund"
                  type="primary"
                  danger
                  size="small"
                  onClick={() => {
                    setReconciliationOpen(false);
                    openRefund({
                      id: item.billId,
                      userId: item.userId,
                      billMonth: item.billMonth,
                      refundableAmount: item.refundableAmount,
                      paidAmount: item.refundableAmount,
                    } as EquipmentRentalBill, Math.min(Number(item.difference), Number(item.refundableAmount)), `重算后正确金额为 ¥${money(item.correctAmount)}，退还多收差额`);
                  }}
                >
                  确认退差额 ¥{money(Math.min(Number(item.difference), Number(item.refundableAmount)))}
                </Button>,
              ] : undefined}
            >
              <List.Item.Meta
                title={`${item.user?.name || maskPhone(item.user?.phone) || `#${item.userId}`} · ${item.billMonth}`}
                description={`当前账单 ¥${money(item.currentAmount)}，重算正确金额 ¥${money(item.correctAmount)}。${item.reason}`}
              />
            </List.Item>
          )}
        />
      </Modal>

      <Modal
        title={`合同 #${contractHistory?.id ?? ''} 账期核对`}
        open={Boolean(contractHistory)}
        onCancel={() => setContractHistory(null)}
        footer={null}
        width={880}
      >
        {historyError && <Alert type="error" showIcon message="账期读取失败，请关闭后重新打开。" />}
        {historyReview && (
          <Space direction="vertical" style={{ display: 'flex', marginBottom: 12 }}>
            <span>合同截止日：{historyReview.end || (historyReview.cutoffUnknown ? '待确认' : '未设置')}</span>
            {historyReview.cutoffUnknown && <Alert type="warning" showIcon message="合同已停用，缺少实际截止日，无法确认漏计区间。" />}
            {historyReview.gaps.length > 0 && <Alert type="warning" showIcon message="已结束月份有未覆盖日期" description={historyReview.gaps.join('、')} />}
            <Button type={exceptionsOnly ? 'primary' : 'default'} onClick={() => setExceptionsOnly(!exceptionsOnly)}>
              {exceptionsOnly ? '查看全部账单' : '仅看异常账单'}
            </Button>
          </Space>
        )}
        <Table<EquipmentRentalBill>
          size="small"
          rowKey="id"
          loading={historyLoading}
          dataSource={exceptionsOnly ? historyBills.filter((bill) => historyReview?.issues.has(bill.id)) : historyBills}
          columns={[
            { title: '账单', render: (_, bill) => <a onClick={() => { setContractHistory(null); setLogBill(bill); }}>#{bill.id}</a> },
            { title: '计费区间', render: (_, bill) => `${billingDate(bill.periodStart)} ~ ${billingDate(bill.periodEnd)}` },
            { title: '状态', render: (_, bill) => billStatus(bill) },
            { title: '应收', render: (_, bill) => `¥${money(bill.amount)}` },
            { title: '异常', render: (_, bill) => historyReview?.issues.get(bill.id)?.join('、') || '-' },
          ]}
        />
      </Modal>

      <Modal title={`账单 #${logBill?.id || '-'} 明细`} open={Boolean(logBill)} footer={null} onCancel={() => setLogBill(null)} width={720}>
        {logBill && <Descriptions size="small" column={2} bordered style={{ marginBottom: 16 }}>
          <Descriptions.Item label="合同 ID">{logBill.contractId}</Descriptions.Item>
          <Descriptions.Item label="状态">{billStatus(logBill)}</Descriptions.Item>
          <Descriptions.Item label="归档月份">{logBill.billMonth}</Descriptions.Item>
          <Descriptions.Item label="缴费日">{billingDate(logBill.dueAt || undefined)}</Descriptions.Item>
          <Descriptions.Item label="计费区间" span={2}>{billingDate(logBill.periodStart)} ~ {billingDate(logBill.periodEnd)}</Descriptions.Item>
          <Descriptions.Item label="应收">¥{money(logBill.amount)}</Descriptions.Item>
          <Descriptions.Item label="待缴">¥{money(logBill.remainingAmount)}</Descriptions.Item>
          <Descriptions.Item label="账单已结算">¥{money(logBill.paidAmount)}</Descriptions.Item>
          <Descriptions.Item label="减免金额">¥{money(logBill.status === 'WAIVED' ? logBill.amount : 0)}</Descriptions.Item>
          <Descriptions.Item label="原钱包扣款">{logBill.walletTx ? `¥${money(logBill.walletTx.amount)}` : '-'}</Descriptions.Item>
          <Descriptions.Item label="钱包已退">¥{money(logBill.refundedAmount)}</Descriptions.Item>
          <Descriptions.Item label="账单备注" span={2}>{logBill.remark || '-'}</Descriptions.Item>
        </Descriptions>}
        <List
          header="操作记录"
          dataSource={logBill?.adjustmentLogs || []}
          locale={{ emptyText: '暂无操作记录' }}
          renderItem={(item: any) => (
            <List.Item>
              <Descriptions size="small" column={1} style={{ width: '100%' }}>
                <Descriptions.Item label="操作">{item.action}</Descriptions.Item>
                <Descriptions.Item label="操作人">{item.user?.name || maskPhone(item.user?.phone) || `#${item.userId}`}</Descriptions.Item>
                <Descriptions.Item label="时间">{dayjs(item.createdAt).format('YYYY-MM-DD HH:mm:ss')}</Descriptions.Item>
                <Descriptions.Item label="原因">{item.remark || '-'}</Descriptions.Item>
              </Descriptions>
            </List.Item>
          )}
        />
      </Modal>

      <Modal
        title={editingContract ? '编辑租赁配置' : '新增租赁配置'}
        open={contractOpen}
        confirmLoading={submitting}
        onCancel={() => setContractOpen(false)}
        onOk={async () => {
          try {
            const values = await contractForm.validateFields();
            setSubmitting(true);
            const payload = {
              userId: Number(values.userId),
              monthlyAmount: Number(values.monthlyAmount || 0),
              startDate: dateValue(values.startDate),
              endDate: values.endDate ? dateValue(values.endDate) : undefined,
              status: values.status,
              remark: values.remark,
            };
            if (editingContract) {
              const result = await updateEquipmentRentalContract({ id: editingContract.id, ...payload });
              billActionRef.current?.reload();
              setReviewRevision((value) => value + 1);
              if (result.reconciliations?.length) {
                setReconciliations(result.reconciliations);
                setReconciliationOpen(true);
              }
              message.success('配置已更新，账单已按截止日核对');
            } else {
              await createEquipmentRentalContract(payload);
              message.success('配置已创建');
            }
            setContractOpen(false);
            contractActionRef.current?.reload();
          } catch (e: any) {
            if (!e?.errorFields) message.error(e?.data?.message || e?.message || '保存失败');
          } finally {
            setSubmitting(false);
          }
        }}
      >
        <Form form={contractForm} layout="vertical">
          <Form.Item label="陪玩" name="userId" rules={[{ required: true, message: '请选择陪玩' }]}>
            <Select
              showSearch
              filterOption={false}
              loading={staffLoading}
              options={staffOptions}
              disabled={Boolean(editingContract)}
              onSearch={fetchStaffOptions}
              placeholder="搜索陪玩"
            />
          </Form.Item>
          <Form.Item label="月租金额" name="monthlyAmount" rules={[{ required: true, message: '请输入月租金额' }]}>
            <InputNumber min={0.01} precision={2} style={{ width: '100%' }} addonBefore="¥" />
          </Form.Item>
          <Form.Item label="起租日" name="startDate" rules={[{ required: true, message: '请选择起租日' }]}>
            <DatePicker format="YYYY-MM-DD" style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item label="结束日" name="endDate">
            <DatePicker format="YYYY-MM-DD" style={{ width: '100%' }} allowClear />
          </Form.Item>
          <Form.Item label="状态" name="status" rules={[{ required: true, message: '请选择状态' }]}>
            <Select options={[{ label: '启用', value: 'ACTIVE' }, { label: '停用', value: 'INACTIVE' }]} />
          </Form.Item>
          <Form.Item label="备注" name="remark">
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="生成设备租赁月账单"
        open={generateOpen}
        confirmLoading={submitting}
        onCancel={() => setGenerateOpen(false)}
        onOk={async () => {
          try {
            const values = await generateForm.validateFields();
            setSubmitting(true);
            const res = await generateEquipmentRentalBills({ month: monthValue(values.month) });
            const differences = Array.isArray(res?.reconciliations) ? res.reconciliations : [];
            setReconciliations(differences);
            setReconciliationOpen(differences.length > 0);
            message.success(`已生成/更新 ${res?.affected ?? 0} 条，${res?.correct ?? 0} 条已缴账单金额正确，${differences.length} 条存在差异`);
            setGenerateOpen(false);
            billActionRef.current?.reload();
            setReviewRevision((value) => value + 1);
          } catch (e: any) {
            if (!e?.errorFields) message.error(e?.data?.message || e?.message || '生成失败');
          } finally {
            setSubmitting(false);
          }
        }}
      >
        <Form form={generateForm} layout="vertical">
          <Form.Item label="账单月份" name="month" rules={[{ required: true, message: '请选择月份' }]}>
            <DatePicker picker="month" format="YYYY-MM" disabledDate={(date) => monthValue(date) > latestGeneratableMonth()} style={{ width: '100%' }} />
          </Form.Item>
        </Form>
      </Modal>
    </Space>
  );
};

export default EquipmentRentalFeesPage;
