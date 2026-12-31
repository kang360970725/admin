import React, { useState } from 'react';
import { Alert, Button, Form, Input, Modal, Space, Typography, message } from 'antd';
import { useAccess, useNavigate } from '@umijs/max';
import { submitOrderComplaint } from '@/services/api';
import { maskPhone } from '@/utils/privacy';

type Order = {
  id: number;
  autoSerial?: string;
  status: string;
  customerUserId?: number | null;
  customerUser?: {id: number; name?: string; phone?: string; memberProfile?: {memberCode?: string}};
  complaint?: {status: string; ticketNo: string};
};

export const memberLabel = (order: Order) => {
  const user = order?.customerUser;
  if (!user && !order?.customerUserId) return '未关联会员';
  const code = user?.memberProfile?.memberCode;
  return [user?.name || '未命名会员', code ? `会员号 ${code}` : `用户 #${user?.id || order.customerUserId}`,
    user?.phone && maskPhone(user.phone)].filter(Boolean).join(' · ');
};

export default function ComplaintEntry({ order, onSubmitted }: { order: Order; onSubmitted: () => void }) {
  const access = useAccess();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!order?.id || !access.canViewOrderComplaints) return null;
  const ticket = order.complaint;
  const canOpen = access.canSubmitComplaint && !['DRAFT', 'CANCELLED'].includes(order.status) &&
    (!ticket || ticket.status === 'REJECTED');
  const view = () => navigate(`/orders/complaints?orderId=${order.id}`);
  const submit = async (values: {reason: string; description?: string}) => {
    setBusy(true);
    setError('');
    try {
      const result = await submitOrderComplaint(order.id, values);
      message.success(`客诉已提交 · ${result.ticketNo}`);
      setOpen(false);
      onSubmitted();
    } catch (e: any) {
      setError(e?.response?.data?.message || e?.data?.message || e.message || '提交失败，请重试');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Space size={4} wrap>
      {ticket && <Button size="small" onClick={view}>
        {ticket.status === 'PENDING_REVIEW' ? '客诉待处理' : ticket.status === 'REJECTED' ? '已驳回' : '查看客诉'}
      </Button>}
      {canOpen && <Button size="small" onClick={() => { setError(''); setOpen(true); }}>
        {ticket ? '重新发起' : '发起客诉'}
      </Button>}
      {open && <Modal open title="发起订单客诉" footer={null} onCancel={() => !busy && setOpen(false)}>
        <Form layout="vertical" onFinish={submit}>
          <Typography.Paragraph strong>{order.autoSerial || `订单 #${order.id}`}</Typography.Paragraph>
          {order.customerUser?.id || order.customerUserId ? <Typography.Paragraph>{memberLabel(order)}</Typography.Paragraph>
            : <Alert type="warning" showIcon message="订单未关联会员，可先登记客诉。返现前需关联会员。" style={{marginBottom: 16}} />}
          <Form.Item name="reason" label="客诉原因" rules={[{required: true, whitespace: true, message: '请填写客诉原因'}]}>
            <Input maxLength={120} placeholder="例如，服务中途离线" />
          </Form.Item>
          <Form.Item name="description" label="问题描述">
            <Input.TextArea rows={4} showCount maxLength={2000} placeholder="记录发生时间、涉及的打手和客户诉求" />
          </Form.Item>
          {error && <Alert showIcon type="error" message={error} />}
          <Space style={{display: 'flex', justifyContent: 'flex-end', marginTop: 16}}>
            <Button disabled={busy} onClick={() => setOpen(false)}>取消</Button>
            <Button htmlType="submit" type="primary" loading={busy}>提交客诉</Button>
          </Space>
        </Form>
      </Modal>}
    </Space>
  );
}
