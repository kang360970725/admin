import React, { useEffect, useState } from 'react';
import { Alert, Button, Form, Input, InputNumber, Modal, Radio, Select, Space, Typography, message } from 'antd';
import {
  type ComplaintWorkOrder, resolveOrderComplaint, reviewComplaintWorkOrder, searchComplaintMembers,
} from '@/services/api';
import { maskPhone } from '@/utils/privacy';

export const money = (value: unknown) => value == null ? '—' : `¥${Number(value).toFixed(2)}`;

export function complaintMember(row: ComplaintWorkOrder) {
  const order = row.order;
  if (!order?.customerUserId) return '未关联会员';
  return [order.customerName, order.memberCode ? `会员号 ${order.memberCode}` : `用户 #${order.customerUserId}`,
    order.customerPhone && maskPhone(order.customerPhone)].filter(Boolean).join(' · ');
}

export function ComplaintResult({ row }: { row: ComplaintWorkOrder }) {
  const labels: Record<string, string> = {
    INVALID: '申诉通过，罚单失效', EFFECTIVE: '已扣款', APPEAL_PENDING: '申诉中', PENDING_CONFIRM: '待确认',
  };
  return <Space direction="vertical" size={3}>
    {row.decisions?.map(item => {
      const t = item.penaltyTicket;
      return <div key={item.staffId}>
        <strong>{item.staffName}</strong> · {t ? `${t.ticketNo} · 罚款 ${money(t.finalAmount)} · ${labels[t.status] || t.status}` : '已通知整改'}
        {row.cashbackPerTicket && <div>
          {item.walletTxId ? <Typography.Text type="success">已返现 {money(row.cashbackPerTicket)} · 流水 #{item.walletTxId}</Typography.Text>
            : t?.status === 'INVALID' ? '不返现' : `待返现 ${money(row.cashbackPerTicket)}`}
          {row.cashbackMode === 'PERCENT' ? `（${row.cashbackValue}%）` : '（固定金额）'}
        </div>}
      </div>;
    })}
    {row.reviewRemark && <Typography.Text style={{whiteSpace: 'pre-wrap'}}>{row.reviewRemark}</Typography.Text>}
  </Space>;
}

type Props = { row: ComplaintWorkOrder; onClose: () => void; onDone: () => void; readOnly: boolean };

export default function ComplaintReview({ row, onClose, onDone, readOnly }: Props) {
  const [form] = Form.useForm();
  const action = Form.useWatch('action', form);
  const staffIds = Form.useWatch('staffIds', form) || [];
  const penalty = Form.useWatch('penaltyAmount', form);
  const mode = Form.useWatch('cashbackMode', form);
  const value = Form.useWatch('cashbackValue', form);
  const memberId = Form.useWatch('memberId', form);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [tail, setTail] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [members, setMembers] = useState<Array<{value: number; label: string}>>([]);
  const [selected, setSelected] = useState('');
  const order = row.order;
  const staff = (order?.staff || []).map(s => ({value: s.id, label: `${s.name || '打手'} #${s.id}`}));
  const isPenalty = action === 'PENALTY';
  const cashback = isPenalty && ['PERCENT', 'FIXED'].includes(mode);
  const perTicket = !cashback ? 0 : mode === 'FIXED' ? Number(value || 0)
    : Math.round(Math.round((penalty || 0) * 100) * Math.round((value || 0) * 100) / 10000) / 100;
  const receiver = order?.customerUserId ? complaintMember(row) : selected;

  useEffect(() => {
    setMembers([]);
    setSearchError('');
    if (tail.length < 4) { setSearching(false); return; }
    setSearching(true);
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const list = await searchComplaintMembers(tail);
        if (!cancelled) setMembers(list.map(m => ({
          value: m.id,
          label: `${m.name || '未命名会员'} · ${m.memberCode ? '会员号 ' + m.memberCode : '用户 #' + m.id} · 手机尾号 ${m.phoneTail}`,
        })));
      } catch {
        if (!cancelled) setSearchError('查询失败，请重新输入尾号');
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 280);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [tail]);

  const submit = async () => {
    setError('');
    try {
      const v = await form.validateFields();
      const reviewRemark = v.reviewRemark.trim();
      const accountId = order?.customerUserId || memberId;
      const commit = async () => {
        setBusy(true);
        try {
          if (action === 'APPROVE' || action === 'REJECT') {
            await reviewComplaintWorkOrder(row.id, {action, reviewRemark, approvedRefundAmount: v.approvedRefundAmount});
          } else {
            await resolveOrderComplaint(row.id, {
              action, reviewRemark, staffIds,
              ...(isPenalty && {penaltyAmount: penalty, cashbackMode: mode || 'NONE'}),
              ...(cashback && {cashbackValue: value, memberId: accountId}),
            });
          }
          message.success(isPenalty ? '已下发罚单' : action === 'RECTIFY' ? '已下发整改通知' :
            action === 'REJECT' ? '已驳回客诉' : '审核通过，待执行退款');
          onDone();
        } catch (e: any) {
          setError(e?.response?.data?.message || e?.data?.message || e.message || '提交失败，请重试');
        } finally { setBusy(false); }
      };
      if (!isPenalty) return await commit();
      Modal.confirm({
        title: '确认下发处罚通知？',
        content: <Space direction="vertical">
          <span>{staff.filter(p => staffIds.includes(p.value)).map(p => p.label).join('、')}，每人罚款 {money(penalty)}</span>
          {cashback ? <>
            <strong>{order?.customerUserId ? '返现会员' : '将关联并返现给'} · {receiver}</strong>
            <span>每张罚单生效后返现 {money(perTicket)}，合计最多 {money(perTicket * staffIds.length)}。申诉通过的罚单不返现。</span>
          </> : '本次不返现'}
        </Space>,
        okText: '确认下发', cancelText: '返回核对', onOk: commit,
      });
    } catch (e: any) {
      if (!e?.errorFields) setError(e.message || '提交失败');
    }
  };

  return <Modal open title={readOnly ? '客诉详情' : '处理客诉'} width={620}
    onCancel={() => !busy && onClose()} onOk={submit} confirmLoading={busy}
    okText={action === 'RECTIFY' ? '下发整改通知' : isPenalty ? '核对并下发罚单' : action === 'REJECT' ? '驳回客诉' : '通过退款审核'}
    cancelText="取消" footer={readOnly ? <Button onClick={onClose}>关闭</Button> : undefined}>
    <Space direction="vertical" style={{width: '100%', marginBottom: 16, overflowWrap: 'anywhere'}}>
      <Typography.Text strong>{order?.orderNo} · {order?.serviceName} · 实付 {money(order?.amount)}</Typography.Text>
      <Typography.Text type="secondary">{complaintMember(row)} · {row.createdBy ? '客服登记' : '会员提交'}</Typography.Text>
      <Alert type="info" message={row.reason} description={row.description && <span style={{whiteSpace: 'pre-wrap'}}>{row.description}</span>} />
      {readOnly && <>
        <ComplaintResult row={row} />
        {row.reviewedBy && <Typography.Text type="secondary">处理人 #{row.reviewedBy} · {row.reviewedAt && new Date(row.reviewedAt).toLocaleString()}</Typography.Text>}
        {row.refundRemark && <span>退款说明 · {row.refundRemark}</span>}
      </>}
    </Space>
    {!readOnly && <Form form={form} layout="vertical" initialValues={{action: 'RECTIFY', cashbackMode: 'NONE'}}>
      <Form.Item label="处理方式" name="action">
        <Radio.Group optionType="button" buttonStyle="solid" options={[
          {value: 'RECTIFY', label: '整改'}, {value: 'PENALTY', label: '处罚'},
          ...(row.refundSupported ? [{value: 'APPROVE', label: '原路退款'}] : []),
          {value: 'REJECT', label: '驳回'},
        ]} />
      </Form.Item>
      {(action === 'RECTIFY' || isPenalty) && <Form.Item name="staffIds" label="责任打手"
        rules={[{required: true, message: '请选择本单责任打手'}]}
        extra={!staff.length && '本单暂无可选打手，请核对派单记录'}>
        <Select mode="multiple" options={staff} placeholder="从本单派单记录中选择，可多选" />
      </Form.Item>}
      {isPenalty && <>
        <Form.Item name="penaltyAmount" label="每人罚款" rules={[{required: true, message: '请输入罚款金额'}]}>
          <InputNumber style={{width: '100%'}} addonBefore="¥" min={0.1} max={99999999.9} precision={1} />
        </Form.Item>
        <Form.Item name="cashbackMode" label="返现至会员余额">
          <Radio.Group onChange={() => form.setFieldValue('cashbackValue', undefined)} options={[
            {value: 'NONE', label: '不返现'}, {value: 'PERCENT', label: '按比例'}, {value: 'FIXED', label: '固定金额'},
          ]} />
        </Form.Item>
        {cashback && <>
          <Form.Item name="cashbackValue" label={mode === 'FIXED' ? '每张罚单返现金额' : '每张罚单返现比例'}
            dependencies={['penaltyAmount']} rules={[{required: true, message: '请填写返现数值'},
              {validator: async (_, n) => {
                if (mode === 'FIXED' && n > penalty) throw Error('返现金额不能超过单笔罚款');
                if (n && penalty && perTicket < 0.01) throw Error('每笔返现至少为 0.01 元');
              }}]}>
            <InputNumber style={{width: '100%'}} min={0.01} precision={2} addonAfter={mode === 'PERCENT' ? '%' : '元'}
              max={mode === 'PERCENT' ? 100 : undefined} />
          </Form.Item>
          {!order?.customerUserId && <>
            <Alert type="warning" showIcon message="订单未关联会员，请核对客户身份。下发罚单时会同步关联所选会员。" />
            <Form.Item name="memberId" label="关联会员" rules={[{required: true, message: '请先选择会员'}]}>
              <Select showSearch allowClear filterOption={false} loading={searching} options={members}
                placeholder="输入至少 4 位手机号或会员号尾号" onSearch={v => setTail(v.replace(/\D/g, '').slice(-20))}
                onChange={id => setSelected(members.find(m => m.value === id)?.label || '')}
                notFoundContent={searchError || (tail.length < 4 ? '请输入至少 4 位数字' : searching ? '查询中…' : '未找到可用会员')} />
            </Form.Item>
          </>}
        </>}
        <Alert showIcon type="info" style={{marginBottom: 16}}
          message={`${staffIds.length} 人 · 罚款合计 ${money(staffIds.length * (penalty || 0))}${cashback ? ' · 预计返现 ' + money(perTicket * staffIds.length) : ''}`}
          description={cashback ? `${receiver || '待选择会员'} · 每笔扣款生效后返现 ${money(perTicket)}，申诉通过不返现。` : '打手确认或申诉驳回后扣款。'} />
      </>}
      {action === 'APPROVE' && <Form.Item name="approvedRefundAmount" label="审核退款金额"
        initialValue={row.suggestedRefundAmount ?? order?.amount} rules={[{required: true, message: '请输入退款金额'}]}>
        <InputNumber addonBefore="¥" min={0.01} max={order?.amount} precision={2} style={{width: '100%'}} />
      </Form.Item>}
      <Form.Item name="reviewRemark" label={isPenalty || action === 'RECTIFY' ? '定责说明与整改要求（将通知打手）' : '审核说明'}
        rules={[{required: true, whitespace: true, message: '请填写处理说明'}]}>
        <Input.TextArea rows={3} maxLength={255} showCount />
      </Form.Item>
      {error && <Alert type="error" showIcon message={error} />}
    </Form>}
  </Modal>;
}
