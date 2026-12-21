import React from 'react';
import { useAccess, useModel } from 'umi';
import { useIsMobile } from '@/utils/useIsMobile';
import {
    Drawer,
    Tabs,
    Row,
    Col,
    Statistic,
    Tag,
    message,
    Button,
    Modal,
    InputNumber,
    Input,
    Select,
} from 'antd';
import { AdminTable as ProTable } from '@/components/AdminTable';
import dayjs from 'dayjs';
import {
    getEnumDicts,
    getWalletTransactions,
    getWalletDepositTransactions,
    manualDeposit,
    manualDepositRefund,
} from '@/services/api';
import { maskPhone } from '@/utils/privacy';

export default function UserWalletDrawer(props: any) {
    const { visible, user, onClose, onChanged } = props;
    const mobile = useIsMobile();
    const access = useAccess();
    const { initialState } = useModel('@@initialState');
    const canRead = access.canReadUserTransactions || (user?.id != null && Number(user.id) === Number(initialState?.currentUser?.id));

    const wallet = user?.wallet || {};

    const available = Number(wallet?.availableBalance ?? 0);
    const frozen = Number(wallet?.frozenBalance ?? 0);
    const deposit = Number(wallet?.depositBalance ?? 0);
    const total = Number(wallet?.totalBalance ?? 0);

    const [depositModal, setDepositModal] = React.useState(false);
    const [depositAmount, setDepositAmount] = React.useState<number>(0);
    const [depositRemark, setDepositRemark] = React.useState('');
    const [depositManualSource, setDepositManualSource] = React.useState<string>();
    const [refundModal, setRefundModal] = React.useState(false);
    const [refundAmount, setRefundAmount] = React.useState<number>(0);
    const [refundRemark, setRefundRemark] = React.useState('');

    const [enums, setEnums] = React.useState<any>({});

    React.useEffect(() => {
        (async () => {
            try {
                const dicts = await getEnumDicts();
                setEnums(dicts || {});
            } catch (e: any) {
                message.warning(e?.message || '加载字典失败');
            }
        })();
    }, []);

    const getEnumText = (groupKey: string, code?: string) => {
        if (!code) return '--';
        const dict = enums?.[groupKey] || {};
        return dict?.[code] || code;
    };

    const resolveBizTypeLabel = (row: any) => {
        // 罚单扣款当前复用 DEPOSIT_DEDUCT 枚举，但展示应以业务来源优先
        if (String(row?.sourceType || '') === 'PENALTY_TICKET') {
            return '罚单扣款';
        }
        return getEnumText('WalletBizType', row?.bizType);
    };

    const isReversedSourceTx = (row: any) =>
        String(row?.status || '') === 'REVERSED' &&
        [
            'SETTLEMENT_EARNING',
            'SETTLEMENT_EARNING_BASE',
            'SETTLEMENT_EARNING_CARRY',
            'SETTLEMENT_EARNING_CS',
            'SETTLEMENT_BOMB_LOSS',
            'ORDER_RENEWAL_BONUS',
        ].includes(String(row?.bizType || ''));

    const getAmountSign = (row: any) => {
        if (isReversedSourceTx(row)) return '-';
        return row?.direction === 'IN' ? '+' : '-';
    };

    const directionMetaMap: Record<string, { color: string; icon: React.ReactNode }> = {
        IN: { color: 'green', icon: <span style={{ fontWeight: 700 }}>↑</span> },
        OUT: { color: 'red', icon: <span style={{ fontWeight: 700 }}>↓</span> },
    };

    const bizTypeColorMap: Record<string, string> = {
        SETTLEMENT_EARNING: 'green',
        SETTLEMENT_EARNING_BASE: 'green',
        SETTLEMENT_EARNING_CARRY: 'geekblue',
        SETTLEMENT_REVERSAL: 'red',
        SETTLEMENT_RECALC: 'green',
        SETTLEMENT_BOMB_LOSS: 'red',
        SETTLEMENT_EARNING_CS: 'orange',
        ORDER_RENEWAL_BONUS: 'gold',
        ORDER_RENEWAL_BONUS_REVERSAL: 'volcano',
        RELEASE_FROZEN: 'blue',
        REFUND_REVERSAL: 'volcano',
        WITHDRAW_RESERVE: 'purple',
        WITHDRAW_RELEASE: 'cyan',
        WITHDRAW_PAYOUT: 'magenta',
        DEPOSIT_REFUND: 'blue',
        DEPOSIT_ADD: 'green',
        DEPOSIT_DEDUCT: 'red',
        OFFLINE_FEE_PAYMENT: 'red',
        EQUIPMENT_RENTAL_FEE: 'red',
        MEMBER_RECHARGE: 'green',
        MEMBER_RECHARGE_BONUS: 'cyan',
        MEMBER_ORDER_CONSUME: 'red',
        MEMBER_RECHARGE_REFUND: 'volcano',
        STAFF_EXIT_RELEASE: 'blue',
        STAFF_EXIT_CLEAR: 'red',
    };

    const walletColumns: any = [
        {
            title: '流向',
            dataIndex: 'direction',
            width: 90,
            render: (_: any, r: any) => {
                const meta = directionMetaMap[r.direction];
                const label = getEnumText('WalletDirection', r.direction);
                if (!meta) return label;

                return (
                    <Tag color={meta.color}>
                        {meta.icon} {label}
                    </Tag>
                );
            },
        },

        {
            title: '类型',
            dataIndex: 'bizType',
            width: 160,
            render: (_: any, r: any) => {
                const label = resolveBizTypeLabel(r);
                const color = bizTypeColorMap[r.bizType] ?? 'default';
                if (isReversedSourceTx(r)) {
                    return <Tag color="default">{label}（已冲正）</Tag>;
                }
                return <Tag color={color}>{label}</Tag>;
            },
        },

        {
            title: '金额',
            dataIndex: 'amount',
            width: 140,
            align: 'right',
            search: false,
            render: (v: any, r: any) => {
                const n = Number(v ?? 0);
                const sign = getAmountSign(r);
                const color = sign === '+' ? '#52c41a' : '#ff4d4f';

                return (
                    <span style={{ color, fontWeight: 500 }}>
            {sign}
                        {Number.isFinite(n) ? n.toFixed(1) : '0.0'}
          </span>
                );
            },
        },

        {
            title: '状态',
            dataIndex: 'status',
            width: 120,
            render: (_: any, r: any) => {
                const label = getEnumText('WalletTxStatus', r.status);
                return <Tag>{label}</Tag>;
            },
        },

        {
            title: '钱包余额',
            width: 140,
            align: 'right',
            search: false,
            render: (_: any, row: any) => {
                if (String(row.status || '') === 'REVERSED') return <span style={{ color: '#999' }}>已冲正</span>;
                const a = row.availableAfter;
                const f = row.frozenAfter;
                if (a === null || a === undefined || f === null || f === undefined) return '-';
                return <span>{(Number(a) + Number(f)).toFixed(2)}</span>;
            },
        },

        {
            title: '订单编号',
            dataIndex: 'orderAutoSerial',
            width: 160,
            render: (_: any, r: any) => r.orderAutoSerial || '--',
        },

        {
            title: '时间',
            dataIndex: 'createdAt',
            width: 200,
            search: false,
            render: (_: any, r: any) =>
                r.createdAt ? dayjs(r.createdAt).format('YYYY-MM-DD HH:mm:ss') : '--',
        },
    ];

    const depositColumns: any = [
        {
            title: '类型',
            dataIndex: 'bizType',
            width: 160,
            render: (_: any, r: any) => (
                <Tag color="blue">{getEnumText('DepositBizType', r.bizType)}</Tag>
            ),
        },

        {
            title: '金额',
            dataIndex: 'amount',
            width: 140,
            align: 'right',
            render: (v: any) => (
                <span style={{ color: '#1677ff', fontWeight: 500 }}>
          {Number(v ?? 0) > 0 ? '+' : ''}{Number(v ?? 0).toFixed(1)}
        </span>
            ),
        },

        {
            title: '备注',
            dataIndex: 'remark',
            ellipsis: true,
        },

        {
            title: '操作人',
            dataIndex: 'operatorId',
            width: 160,
            render: (_: any, record: any) => {
                if (record.operatorName || record.operatorPhone) {
                    return (
                        <div>
                            <div>{record.operatorName || record.operatorPhone}</div>
                            <div style={{ color: '#999', fontSize: 12 }}>ID: {record.operatorId || '-'}</div>
                        </div>
                    );
                }
                return record.operatorId ? `ID: ${record.operatorId}` : '-';
            },
        },

        {
            title: '时间',
            dataIndex: 'createdAt',
            width: 200,
            render: (_: any, r: any) =>
                r.createdAt ? dayjs(r.createdAt).format('YYYY-MM-DD HH:mm:ss') : '--',
        },
    ];

    return (
        <Drawer
            title={`${user?.name || "用户"}的钱包 · ${maskPhone(user?.phone)}`}
            width={mobile ? '100%' : 950}
            rootClassName={mobile ? 'staff-wallet-drawer' : undefined}
            styles={mobile ? { body: { padding: '8px 14px' } } : undefined}
            open={visible}
            onClose={onClose}
            destroyOnClose
        >
            <Tabs
                key={user?.id}
                tabBarGutter={mobile ? 8 : 32}
                items={[
                    {
                        key: 'overview',
                        label: '钱包概览',
                        children: (
                            <>
                                <Row gutter={[12, 16]} style={{ marginTop: 10 }}>
                                    <Col xs={12} md={6}>
                                        <Statistic title="可用余额" value={available} precision={2} prefix="¥" />
                                    </Col>

                                    <Col xs={12} md={6}>
                                        <Statistic title="冻结余额" value={frozen} precision={2} prefix="¥" />
                                    </Col>

                                    <Col xs={12} md={6}>
                                        <Statistic title="保证金账户" value={deposit} precision={2} prefix="¥" />
                                    </Col>

                                    <Col xs={12} md={6}>
                                        <Statistic title="总余额" value={total} precision={2} prefix="¥" />
                                    </Col>
                                </Row>

                                {access.canManageUserDeposit && <Row style={{ marginTop: 24, gap: 12 }}>
                                    <Button
                                        type="primary"
                                        onClick={() => {
                                            setDepositAmount(0);
                                            setDepositRemark('');
                                            setDepositModal(true);
                                        }}
                                    >
                                        手动缴纳押金
                                    </Button>
                                    <Button
                                        danger
                                        disabled={deposit <= 0}
                                        onClick={() => {
                                            setRefundAmount(0);
                                            setRefundRemark('');
                                            setRefundModal(true);
                                        }}
                                    >
                                        手动退还保证金
                                    </Button>
                                </Row>}
                            </>
                        ),
                    },

                    ...(canRead ? [{
                        key: 'transactions',
                        label: '钱包流水',
                        children: (
                            <ProTable
                                rowKey="id"
                                columns={walletColumns}
                                search={{ labelWidth: 'auto' }}
                                pagination={{ pageSize: 20, simple: mobile }}
                                scroll={{ x: 'max-content' }}
                                request={async (params) => {
                                    const { current, pageSize, ...rest } = params;

                                    const res = await getWalletTransactions({
                                        userId: user?.id,
                                        page: current ?? 1,
                                        limit: pageSize ?? 20,
                                        ...(rest || {}),
                                    });

                                    return {
                                        data: res?.data ?? [],
                                        total: res?.total ?? 0,
                                        success: true,
                                    };
                                }}
                            />
                        ),
                    }] : []),

                    ...(access.canManageUserDeposit ? [{
                        key: 'deposit',
                        label: '保证金流水',
                        children: (
                            <ProTable
                                rowKey="id"
                                columns={depositColumns}
                                search={false}
                                pagination={{ pageSize: 20, simple: mobile }}
                                scroll={{ x: 'max-content' }}
                                request={async (params) => {
                                    const { current, pageSize } = params;

                                    const res = await getWalletDepositTransactions({
                                        userId: user?.id,
                                        page: current ?? 1,
                                        limit: pageSize ?? 20,
                                    });

                                    return {
                                        data: res?.data ?? [],
                                        total: res?.total ?? 0,
                                        success: true,
                                    };
                                }}
                            />
                        ),
                    }] : []),
                ]}
            />

            <Modal
                title="手动缴纳保证金"
                open={depositModal}
                onCancel={() => {
                    setDepositModal(false);
                    setDepositManualSource(undefined);
                    setDepositRemark('');
                }}
                onOk={async () => {
                    try {
                        if (!depositAmount || depositAmount <= 0) {
                            message.error('请输入正确金额');
                            return;
                        }
                        if (!depositManualSource) {
                            message.error('请选择保证金录入来源');
                            return;
                        }
                        if (!depositRemark.trim()) {
                            message.error('请填写保证金录入原因');
                            return;
                        }

                        await manualDeposit({
                            userId: user?.id,
                            amount: depositAmount,
                            remark: depositRemark,
                            manualSource: depositManualSource,
                        });

                        message.success('保证金缴纳成功');
                        onChanged?.();
                        onClose();

                        setDepositModal(false);
                        setDepositManualSource(undefined);
                        setDepositRemark('');
                    } catch (e: any) {
                        message.error(e?.message || '操作失败');
                    }
                }}
            >
                <div style={{ marginBottom: 16 }}>
                    <div style={{ marginBottom: 6 }}>保证金账户</div>
                    <InputNumber
                        style={{ width: '100%' }}
                        min={1}
                        value={depositAmount}
                        onChange={(v) => setDepositAmount(Number(v || 0))}
                    />
                </div>

                <div>
                    <div style={{ marginBottom: 6 }}>录入来源</div>
                    <Select
                        style={{ width: '100%', marginBottom: 16 }}
                        value={depositManualSource}
                        onChange={setDepositManualSource}
                        placeholder="请选择保证金的实际来源"
                        options={[
                            { label: '真实线下缴纳', value: 'OFFLINE_PAYMENT' },
                            { label: '余额调整', value: 'BALANCE_ADJUSTMENT' },
                            { label: '历史数据修正', value: 'HISTORICAL_CORRECTION' },
                            { label: '其他', value: 'OTHER' },
                        ]}
                    />
                    <div style={{ marginBottom: 6 }}>备注</div>
                    <Input
                        value={depositRemark}
                        onChange={(e) => setDepositRemark(e.target.value)}
                        placeholder="必填：填写收款方式、流水号或调整原因"
                    />
                </div>
            </Modal>

            <Modal
                title="手动退还保证金"
                open={refundModal}
                okButtonProps={{ danger: true }}
                okText="确认退还至可用余额"
                onCancel={() => { setRefundModal(false); setRefundAmount(0); setRefundRemark(''); }}
                onOk={async () => {
                    try {
                        if (!(refundAmount > 0)) return void message.error('请输入正确的退还金额');
                        if (refundAmount > deposit) return void message.error('退还金额不能超过当前保证金余额');
                        if (!refundRemark.trim()) return void message.error('请填写保证金退还原因');
                        await manualDepositRefund({ userId: user?.id, amount: refundAmount, remark: refundRemark });
                        message.success('保证金已退还至服务者可用余额');
                        onChanged?.();
                        setRefundModal(false);
                        setRefundAmount(0);
                        setRefundRemark('');
                        onClose?.();
                    } catch (e: any) {
                        message.error(e?.response?.data?.message || e?.message || '退还失败');
                    }
                }}
            >
                <div style={{ marginBottom: 12, color: '#666' }}>当前保证金：¥{deposit.toFixed(2)}。退还后金额进入服务者可用余额，并生成保证金及钱包流水。</div>
                <div style={{ marginBottom: 6 }}>退还金额</div>
                <InputNumber style={{ width: '100%', marginBottom: 16 }} min={0.01} max={deposit} precision={2} value={refundAmount} onChange={(v) => setRefundAmount(Number(v || 0))} />
                <div style={{ marginBottom: 6 }}>退还原因</div>
                <Input.TextArea value={refundRemark} onChange={(e) => setRefundRemark(e.target.value)} maxLength={255} showCount rows={3} placeholder="必填：填写线下退款、录入纠错或其他退押原因" />
            </Modal>
        </Drawer>
    );
}
