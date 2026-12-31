import React, { useRef, useState } from 'react';
import { AdminTable as ProTable } from '@/components/AdminTable';
import { PageContainer, type ActionType } from '@ant-design/pro-components';
import { Button, Form, Input, InputNumber, message, Modal, Space, Tag, Typography } from 'antd';
import dayjs from 'dayjs';
import ComplaintReview, { ComplaintResult, complaintMember, money } from './components/ComplaintReview';
import { useAccess, useNavigate, useLocation } from '@umijs/max';
import { ComplaintWorkOrder, getComplaintWorkOrders, refundComplaintWorkOrder } from '@/services/api';

const statusMap: Record<string, { text: string; color: string }> = {
  RESOLVED: { text: '已定责', color: 'green' },
  PENDING_REVIEW: { text: '待处理', color: 'gold' },
  APPROVED: { text: '待退款', color: 'blue' },
  REJECTED: { text: '已驳回', color: 'default' },
  REFUNDED: { text: '已退款', color: 'green' },
};

const ComplaintOrdersPage: React.FC = () => {
  const actionRef = useRef<ActionType>();
  const navigate = useNavigate();
  const access = useAccess();
  const location = useLocation();
  const orderId = Number(new URLSearchParams(location.search).get('orderId')) || undefined;
  const [reviewOpen, setReviewOpen] = useState(false);
  const [refundOpen, setRefundOpen] = useState(false);
  const [refundLoading, setRefundLoading] = useState(false);
  const [current, setCurrent] = useState<ComplaintWorkOrder | null>(null);
  const [refundForm] = Form.useForm();

  const openReview = (record: ComplaintWorkOrder) => {
    setCurrent(record);
    setReviewOpen(true);
  };

  const openRefund = (record: ComplaintWorkOrder) => {
    setCurrent(record);
    refundForm.setFieldsValue({
      refundAmount: record.approvedRefundAmount ?? record.suggestedRefundAmount ?? record.order?.amount ?? 0,
      refundRemark: record.refundRemark || record.reviewRemark || '',
    });
    setRefundOpen(true);
  };

  const submitRefund = async () => {
    if (!current) return;
    try {
      const values = await refundForm.validateFields();
      setRefundLoading(true);
      await refundComplaintWorkOrder(current.id, {
        refundAmount: Number(values.refundAmount || 0),
        refundRemark: values.refundRemark,
      });
      message.success('退款成功');
      setRefundOpen(false);
      actionRef.current?.reload();
    } catch (error: any) {
      if (error?.errorFields) return;
      message.error(error?.message || '退款失败');
    } finally {
      setRefundLoading(false);
    }
  };

  return (
    <PageContainer>
      <ProTable<ComplaintWorkOrder>
        key={orderId || 'all'}
        headerTitle={orderId ? <Button onClick={() => navigate('/orders/complaints')}>查看全部客诉</Button> : '客诉工单'}
        scroll={{x: 1920}}
        actionRef={actionRef}
        rowKey="id"
        search={{ labelWidth: 'auto' }}
        pagination={{ pageSize: 20 }}
        request={async (params) => {
          const res: any = await getComplaintWorkOrders({
            orderId,
            page: params.current,
            limit: params.pageSize,
            status: params.status as string,
            keyword: params.keyword as string,
          });
          return {
            data: res?.data || [],
            total: res?.total || 0,
            success: true,
          };
        }}
        columns={[
          { title: '关键词', dataIndex: 'keyword', hideInTable: true, fieldProps: { placeholder: '订单号、工单号、原因或描述' } },
          { title: '工单号', dataIndex: 'ticketNo', search: false, width: 180 },
          {
            title: '订单号',
            dataIndex: ['order', 'orderNo'], search: false,
            width: 180,
            render: (_, record) => !access.canViewOrderDetail ? record.order?.orderNo : (
              <Typography.Link onClick={() => navigate(`/orders/${record.orderId}`)}>
                {record.order?.orderNo || `#${record.orderId}`}
              </Typography.Link>
            ),
          },
          { title: '商品', dataIndex: ['order', 'serviceName'], search: false, ellipsis: true, width: 180 },
          { title: '会员', dataIndex: ['order', 'customerName'], search: false, width: 180, render: (_, row) => complaintMember(row) },
          { title: '原因', dataIndex: 'reason', search: false, ellipsis: true, width: 180 },
          {
            title: '状态',
            dataIndex: 'status',
            initialValue: new URLSearchParams(window.location.search).get('queue') === 'PENDING_REVIEW' ? 'PENDING_REVIEW' : undefined,
            valueEnum: Object.fromEntries(Object.entries(statusMap).map(([k, v]) => [k, { text: v.text }])),
            render: (_, record) => <Tag color={statusMap[String(record.status || '')]?.color || 'default'}>{statusMap[String(record.status || '')]?.text || record.status}</Tag>,
            width: 120,
          },
          { title: '定责与返现', search: false, key: 'result', width: 290, render: (_, row) =>
            row.decisions?.length || row.reviewRemark ? <ComplaintResult row={row} /> : '—' },
          { title: '原路退款', dataIndex: 'refundSupported', search: false, width: 115,
            render: (_, row) => row.refundSupported ? row.order?.paymentChannel || row.paymentChannel || '支持' : '不支持' },
          {
            title: '建议退款',
            dataIndex: 'suggestedRefundAmount',
            search: false,
            width: 120,
            render: (_, row) => money(row.suggestedRefundAmount),
          },
          {
            title: '审核退款',
            dataIndex: 'approvedRefundAmount',
            search: false,
            width: 120,
            render: (_, row) => money(row.approvedRefundAmount),
          },
          {
            title: '提交时间',
            dataIndex: 'createdAt',
            search: false,
            width: 170,
            render: (_, row) => row.createdAt ? dayjs(row.createdAt).format('YYYY-MM-DD HH:mm') : '—',
          },
          {
            title: '操作',
            key: 'option',
            valueType: 'option',
            width: 165,
            fixed: 'right',
            render: (_, record) => (
              <Space size={4} wrap>
                <Button type="link" size="small" onClick={() => openReview(record)}>
                  {record.status === 'PENDING_REVIEW' && access.canResolveComplaint ? '处理客诉' : '详情'}
                </Button>
                {record.status === 'APPROVED' && record.refundSupported && access.canRefundComplaint && (
                  <Button type="link" size="small" onClick={() => openRefund(record)}>执行退款</Button>
                )}
              </Space>
            ),
          },
        ]}
      />

      {reviewOpen && current && <ComplaintReview row={current}
        readOnly={current.status !== 'PENDING_REVIEW' || !access.canResolveComplaint}
        onClose={() => setReviewOpen(false)}
        onDone={() => { setReviewOpen(false); actionRef.current?.reload(); }} />}

      <Modal
        title="执行原路退款"
        open={refundOpen}
        onCancel={() => setRefundOpen(false)}
        onOk={submitRefund}
        confirmLoading={refundLoading}
        okText="确认退款"
      >
        <Form form={refundForm} layout="vertical">
          <Form.Item label="退款限制说明">
            <div>
              <div>退款仅支持原路退回。</div>
              <div style={{ color: '#999' }}>代付下单等渠道不支持售后退款。</div>
            </div>
          </Form.Item>
          <Form.Item name="refundAmount" label="退款金额" rules={[{ required: true, message: '请输入退款金额' }]}>
            <InputNumber max={current?.approvedRefundAmount ?? undefined} min={0.01} precision={2} style={{ width: '100%' }} addonBefore="¥" />
          </Form.Item>
          <Form.Item name="refundRemark" label="退款说明">
            <Input.TextArea rows={4} placeholder="填写退款说明" />
          </Form.Item>
        </Form>
      </Modal>
    </PageContainer>
  );
};

export default ComplaintOrdersPage;
