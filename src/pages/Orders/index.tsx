import ComplaintEntry from './components/ComplaintEntry';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {useModel, useNavigate} from '@umijs/max';
import {Button, Card, Drawer, Checkbox, Col, Collapse, DatePicker, Form, Input, InputNumber, List, message, Modal, Pagination, Row, Select, Space, Tag, Tooltip, Typography} from 'antd';
import {
    createOrder,
    createShouqianbaPaymentRequest,
    deleteOrder,
    getGameProjectOptions,
    getOrderSourceOptions,
    getOrders,
    markOrderPaid,
    postFinanceReconciliation,
    updateOrder,
} from '@/services/api';
import OrderUpsertModal from './components/OrderForm';
import { AdminTable as ProTable } from '@/components/AdminTable';
import { PageContainer, type ActionType } from '@ant-design/pro-components';
import dayjs from 'dayjs';
import { useIsMobile } from '@/utils/useIsMobile';
import { maskPhone } from '@/utils/privacy';
import { maskedCustomerGameId } from '@/utils/orderCustomerPrivacy';

/**
 * ✅ 订单状态字典（前端兜底）
 * - 新增：COMPLETED_PENDING_CONFIRM（已结单待确认）
 * - 其余保持原样，不动你的历史状态（最小改动）
 */
const statusText: Record<string, { text: string; color?: string }> = {
    DRAFT: {text: '订单草稿', color: 'default'},
    WAIT_PAYMENT: {text: '待在线支付', color: 'processing'},
    WAIT_ASSIGN: {text: '待派单', color: 'default'},
    WAIT_ACCEPT: {text: '待接单', color: 'orange'},
    ACCEPTED: {text: '已接单', color: 'blue'},
    ARCHIVED: {text: '已存单', color: 'purple'},

    // ✅ 方案 C：结单两段式
    COMPLETED_PENDING_CONFIRM: {text: '已结单待确认', color: 'gold'},
    COMPLETED: {text: '已结单', color: 'green'},

    WAIT_REVIEW: {text: '待评价', color: 'gold'},
    REVIEWED: {text: '已评价', color: 'cyan'},
    WAIT_AFTERSALE: {text: '待售后', color: 'volcano'},
    AFTERSALE_DONE: {text: '已售后', color: 'magenta'},
    REFUNDED: {text: '已退款', color: 'red'},
};

const tournamentStatusText: Record<string, { text: string; color?: string }> = {
    PENDING_PAYMENT: {text: '赛事待付款', color: 'default'},
    UNBOOKED: {text: '赛事待预约', color: 'gold'},
    BOOKED: {text: '赛事已预约', color: 'blue'},
    QUEUED: {text: '赛事候赛中', color: 'cyan'},
    ON_STAGE: {text: '赛事进行中', color: 'processing'},
    SCORING: {text: '赛事成绩统计中', color: 'purple'},
    FINISHED: {text: '赛事已完赛待结算', color: 'green'},
    ABSENT: {text: '赛事缺席', color: 'volcano'},
    VOID: {text: '赛事资格已释放', color: 'default'},
};

const { Text } = Typography;

const paymentChannelText: Record<string, string> = {
    BALANCE: '会员储值',
    MANUAL: '人工线下收款',
    MANUAL_SHOUQIANBA: '线下收款',
    MANUAL_CONFIRMED: '人工确认收款',
    SHOUQIANBA_WAP: '收钱吧在线收款',
    MINIAPP_WECHAT: '小程序微信支付',
    WECHAT: '微信支付',
    TUTU_PLATFORM: '突突平台',
    THIRD_PARTY_CHANNEL: '第三方渠道',
};

const paymentChannelValueEnum = Object.fromEntries(
    Object.entries(paymentChannelText).map(([value, text]) => [value, { text }]),
);

const OrdersPage: React.FC = () => {
    const actionRef = useRef<ActionType>();
    const navigate = useNavigate();
    const isMobile = useIsMobile(768);
    const [createOpen, setCreateOpen] = useState(false);
    const [createdPayment, setCreatedPayment] = useState<any>(null);
    const [todayOverview, setTodayOverview] = useState<any>(null);
    const [overviewLoading, setOverviewLoading] = useState(false);
    const [consumptionSummary, setConsumptionSummary] = useState<any>(null);

    // ✅ 当前用户（用于：敏感字段 customerGameId 在“已结单”状态下脱敏展示）
    const {initialState} = useModel('@@initialState');
    const currentUser: any = initialState?.currentUser;
    const hasOrderPermission = (key: string) => {
        const permissions = Array.isArray(currentUser?.permissions) ? currentUser.permissions : [];
        const userType = String(currentUser?.userType || '').trim().toUpperCase();
        const roleName = String(currentUser?.role?.name || currentUser?.Role?.name || currentUser?.roleName || '').trim().toUpperCase();
        const roleCode = String(currentUser?.role?.code || currentUser?.Role?.code || currentUser?.roleCode || currentUser?.roleKey || '').trim().toUpperCase();
        return userType === 'SUPER_ADMIN' || roleName === 'SUPER_ADMIN' || roleCode === 'SUPER_ADMIN' || permissions.includes(key);
    };
    const canViewOrderOverview = useMemo(() => {
        const permissions = Array.isArray(currentUser?.permissions) ? currentUser.permissions : [];
        const userType = String(currentUser?.userType || '').trim().toUpperCase();
        const roleName = String(currentUser?.role?.name || currentUser?.Role?.name || currentUser?.roleName || '').trim().toUpperCase();
        const roleCode = String(currentUser?.role?.code || currentUser?.Role?.code || currentUser?.roleCode || currentUser?.roleKey || '').trim().toUpperCase();
        return (
            permissions.includes('orders:detail:page') ||
            permissions.includes('finance:dashboard:view') ||
            userType === 'ADMIN' ||
            userType === 'SUPER_ADMIN' ||
            roleName === 'SUPER_ADMIN' ||
            roleCode === 'SUPER_ADMIN'
        );
    }, [currentUser]);
    /**
     * ✅ 是否允许查看“已结单后的 customerGameId”
     * 后端也会做强制脱敏/不返回，这里是前端兜底防漏。
     *
     * 你要求：仅【超级管理员、客服主管】可见。
     * - SUPER_ADMIN：通常是 userType
     * - 客服主管：你的项目里可能是 role.name / role.code / roleKey 等字段（这里做兼容判断）
     *
     * 若你后续告诉我“客服主管”的真实字段/枚举值，我会把这里进一步收敛到唯一判断。
     */

    /**
     * ✅ 已结单状态判定（用于：customerGameId 脱敏）
     * - 你要求：已结单状态不允许返回/展示 customerGameId
     * - 这里覆盖：COMPLETED_PENDING_CONFIRM + COMPLETED（以及稳妥起见包含 REFUNDED）
     */
    // ✅ 确认收款弹窗（列表页快捷操作）
    const [markPaidOpen, setMarkPaidOpen] = useState(false);
    const [markPaidSubmitting, setMarkPaidSubmitting] = useState(false);
    const [markPaidOrder, setMarkPaidOrder] = useState<any>(null);
    const [markPaidForm] = Form.useForm();
    const [orderSourceOptions, setOrderSourceOptions] = useState<Array<{ label: string; value: string }>>([]);
    const [projectOptions, setProjectOptions] = useState<Array<{ label: string; value: number }>>([]);
    const [mobileLoading, setMobileLoading] = useState(false);
    const [mobileOrders, setMobileOrders] = useState<any[]>([]);
    const [mobileTotal, setMobileTotal] = useState(0);
    const [mobilePage, setMobilePage] = useState(1);
    const queue = new URLSearchParams(window.location.search).get('queue') || '';
    const queueStatus = ['WAIT_ASSIGN', 'WAIT_ACCEPT', 'COMPLETED_PENDING_CONFIRM'].includes(queue) ? queue : undefined;
    const [mobileFilters, setMobileFilters] = useState<{
        keyword?: string;
        status?: string;
        isPaid?: boolean;
        paymentChannel?: string;
        projectId?: number;
        customerGameId?: string;
        orderMonth?: string;
        orderSource?: string;
    }>({ status: queueStatus });

    const [filterOpen, setFilterOpen] = useState(false);
    const [draft, setDraft] = useState(mobileFilters);
    const filterCount = Object.entries(mobileFilters).filter(([k, v]) => k !== 'keyword' && v !== undefined && v !== null && v !== '').length;
    const applyFilters = (next: typeof mobileFilters) => {
        setMobileFilters(next);
        setFilterOpen(false);
        void loadMobileOrders(1, next);
    };

    useEffect(() => {
        (async () => {
            try {
                const res: any = await getOrderSourceOptions();
                const list = Array.isArray(res) ? res : (res?.data ?? []);
                setOrderSourceOptions(
                    list
                        .map((item: any) => ({
                            value: String(item?.value || '').trim(),
                            label: String(item?.label || item?.value || '').trim(),
                        }))
                        .filter((item: any) => item.value && item.label),
                );
            } catch (e) {
                console.error(e);
                setOrderSourceOptions([]);
            }
        })();
    }, []);

    useEffect(() => {
        (async () => {
            try {
                const res: any = await getGameProjectOptions({});
                const list = Array.isArray(res) ? res : (res?.data ?? []);
                setProjectOptions(
                    list
                        .map((item: any) => ({ label: String(item?.name || '').trim(), value: Number(item?.id) }))
                        .filter((item: any) => item.label && item.value),
                );
            } catch (e) {
                console.error(e);
                setProjectOptions([]);
            }
        })();
    }, []);

    const orderSourceValueEnum = useMemo(
        () => Object.fromEntries(orderSourceOptions.map((item) => [item.value, { text: item.label }])),
        [orderSourceOptions],
    );

    const loadOverview = async () => {
        setOverviewLoading(true);
        try {
            if (!canViewOrderOverview) {
                setTodayOverview(null);
                return;
            }

            const date = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
            const [dailyRes] = await Promise.allSettled([
                postFinanceReconciliation({ startDate: date, endDate: date }),
            ]);

            setTodayOverview(dailyRes.status === 'fulfilled' ? dailyRes.value?.data?.summary || null : null);
        } finally {
            setOverviewLoading(false);
        }
    };

    useEffect(() => {
        void loadOverview();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentUser?.id, canViewOrderOverview]);

    const openMarkPaidModal = (row: any) => {
        setMarkPaidOrder(row);

        // 进入弹窗时：默认带出当前实付金额，方便一并修正“实收金额”
        markPaidForm.setFieldsValue({
            paidAmount: row?.paidAmount,
            remark: '',
            // 勾选含义：确认款项已经收进来了（列表页的“确认收款”按钮默认勾上）
            confirmPaid: true,
        });

        setMarkPaidOpen(true);
    };

    const confirmDeleteOrder = (row: any) => {
        Modal.confirm({
            title: '删除订单',
            content: '该订单已退款，删除后相关订单记录不可恢复，请确认是否继续。',
            okText: '确认删除',
            okButtonProps: { danger: true },
            cancelText: '取消',
            onOk: async () => {
                try {
                    await deleteOrder({ id: Number(row?.id), remark: '后台列表页手动删除订单' });
                    message.success('订单已删除');
                    if (isMobile) {
                        await loadMobileOrders(mobilePage, mobileFilters);
                    } else {
                        actionRef.current?.reload?.();
                    }
                } catch (e: any) {
                    message.error(e?.response?.data?.message || '删除订单失败');
                }
            },
        });
    };

    const renderCustomerGameId = (row: any) => {
        const raw = row?.customerGameId;
        return maskedCustomerGameId(row?.status, currentUser, raw);
    };

    const renderCustomerIdentifier = (row: any) => {
        const type = String(row?.customerIdentifierType || 'GAME_ID').toUpperCase();
        const original = String(row?.customerOriginalIdentifier || '').trim();
        if (type === 'ALIAS') {
            return (
                <div style={{ minWidth: 150, lineHeight: 1.5 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
                        <Tag color="gold" style={{ flexShrink: 0, marginInlineEnd: 0 }}>昵称/房间号</Tag>
                        <Tooltip title={original || undefined}>
                            <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {original || '-'}
                            </span>
                        </Tooltip>
                    </div>
                    <Tag
                        color={row?.customerGameId ? 'green' : 'warning'}
                        style={{ marginTop: 5, marginInlineEnd: 0 }}
                    >
                        {row?.customerGameId ? '已补ID' : '待补ID'}
                    </Tag>
                </div>
            );
        }
        return renderCustomerGameId(row);
    };

    const getCurrentPlayerNames = (row: any) => {
        const dispatchNames = row?.currentDispatch?.participants
            ?.map((p: any) => p?.user?.name || maskPhone(p?.user?.phone))
            ?.filter(Boolean) || [];
        if (dispatchNames.length) return dispatchNames;
        return row?.liveTournament?.providerName ? [row.liveTournament.providerName] : [];
    };

    const getDisplayStatus = (row: any) => {
        if (row?.liveTournament && String(row?.status) !== 'COMPLETED') {
            return tournamentStatusText[String(row.liveTournament.status)] || {text: '赛事门票', color: 'blue'};
        }
        return statusText[row?.status] || {text: row?.status || '-'};
    };

    const loadMobileOrders = async (page = mobilePage, filters = mobileFilters) => {
        setMobileLoading(true);
        try {
            const res: any = await getOrders({
                page,
                limit: 10,
                serial: undefined,
                status: filters.status,
                customerGameId: String(filters.customerGameId || '').trim(),
                orderMonth: filters.orderMonth,
                keyword: filters.keyword,
                isPaid: filters.isPaid,
                paymentChannel: filters.paymentChannel,
                projectId: filters.projectId,
                orderSource: filters.orderSource,
            });
            const customerGameId = String(filters.customerGameId || '').trim();
            if (customerGameId) {
                setConsumptionSummary({
                    customerGameId,
                    orderMonth: filters.orderMonth,
                    orderCount: Number(res.total || 0),
                    receivableAmount: Number(res?.summary?.receivableAmount || 0),
                    paidAmount: Number(res?.summary?.paidAmount || 0),
                });
            } else {
                setConsumptionSummary(null);
            }
            setMobileOrders(Array.isArray(res?.data) ? res.data : []);
            setMobileTotal(Number(res?.total || 0));
            setMobilePage(page);
        } catch (e: any) {
            message.error(e?.response?.data?.message || '获取订单列表失败');
        } finally {
            setMobileLoading(false);
        }
    };

    useEffect(() => {
        if (!isMobile) return;
        void loadMobileOrders(1, mobileFilters);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isMobile]);

    const renderMobileOrderCard = (row: any) => {
        const s = getDisplayStatus(row);
        const players = getCurrentPlayerNames(row);
        const canQuickMarkPaid = !row?.isGifted && row?.isPaid === false;
        return (
            <List.Item style={{ padding: 0, borderBlockEnd: 'none' }}>
                <Card
                    size="small"
                    hoverable
                    onClick={() => navigate(`/orders/${row.id}`)}
                    style={{
                        width: '100%',
                        borderRadius: 12,
                        borderColor: row?.isPaid === false && !row?.isGifted ? 'rgba(255,77,79,.35)' : 'var(--bc-line)',
                    }}
                    bodyStyle={{ padding: 12 }}
                >
                    <Space direction="vertical" size={8} style={{ width: '100%' }}>
                        <Space align="start" style={{ width: '100%', justifyContent: 'space-between' }}>
                            <div style={{ minWidth: 0 }}>
                                <div style={{ fontWeight: 700, fontSize: 15, lineHeight: 1.25, wordBreak: 'break-all' }}>
                                    {row?.autoSerial || `#${row?.id}`}
                                </div>
                                <Text type="secondary" style={{ fontSize: 12 }}>
                                    {row?.createdAt ? dayjs(row.createdAt).format('MM-DD HH:mm') : '-'}
                                </Text>
                            </div>
                            <Space size={4} wrap style={{ justifyContent: 'flex-end' }}>
                                <Tag color={s.color}>{s.text}</Tag>
                                {row?.isGifted ? <Tag>赠送</Tag> : row?.isPaid === false ? <Tag color={row?.orderSource === 'STORE_PENDING_SETTLEMENT' ? 'gold' : 'red'}>{row?.orderSource === 'STORE_PENDING_SETTLEMENT' ? '门店待结算·不催收' : '未收款·责任客服催收中'}</Tag> : <Tag color="green">已收款</Tag>}
                                {row?.unpaidAutoDeductedAt ? <Tag color="volcano">客服余额代扣</Tag> : null}
                            </Space>
                        </Space>

                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start' }}>
                            <div style={{ minWidth: 0, flex: 1 }}>
                                <Text type="secondary" style={{ fontSize: 12 }}>项目</Text>
                                <div style={{ fontWeight: 600, wordBreak: 'break-word' }}>{row?.project?.name || row?.projectSnapshot?.name || '-'}</div>
                            </div>
                            <div style={{ textAlign: 'right', flexShrink: 0 }}>
                                <Text type="secondary" style={{ fontSize: 12 }}>实付</Text>
                                <div style={{ fontWeight: 800, fontSize: 18 }}>¥{Number(row?.paidAmount || 0).toFixed(2)}</div>
                            </div>
                        </div>

                        <Space size={6} wrap>
                            <Tag>客户：{renderCustomerIdentifier(row)}</Tag>
                            {players.length ? players.map((name: string, idx: number) => <Tag key={`${name}-${idx}`}>{name}</Tag>)
                                : row?.liveTournament ? <Tag color="blue">服务者待转盘抽取</Tag> : <Tag>未派单</Tag>}
                        </Space>

                        <Space wrap style={{ width: '100%', justifyContent: 'flex-end' }} onClick={(e) => e.stopPropagation()}>
                            <ComplaintEntry order={row} onSubmitted={() => void loadMobileOrders(mobilePage, mobileFilters)} />
                            {canQuickMarkPaid ? (
                                <Button size="small" type="primary" onClick={() => openMarkPaidModal(row)}>
                                    确认收款
                                </Button>
                            ) : null}
                            {hasOrderPermission('orders:list:delete:button') && !row.complaint && String(row?.status).toUpperCase() === 'REFUNDED' ? (
                                <Button size="small" danger onClick={() => confirmDeleteOrder(row)}>
                                    删除
                                </Button>
                            ) : null}
                            <Button size="small" onClick={() => navigate(`/orders/${row.id}`)}>
                                详情
                            </Button>
                        </Space>
                    </Space>
                </Card>
            </List.Item>
        );
    };

    const submitMarkPaid = async () => {
        try {
            const v = await markPaidForm.validateFields();
            setMarkPaidSubmitting(true);

            // ✅ 后端新接口：确认收款（同时允许修正 paidAmount）
            await markOrderPaid({
                id: Number(markPaidOrder?.id),
                paidAmount: Number(v.paidAmount),
                remark: v.remark || undefined,
                confirmPaid: v.confirmPaid !== false,
            });

            message.success('已确认收款');
            setMarkPaidOpen(false);
            if (isMobile) {
                await loadMobileOrders(mobilePage, mobileFilters);
            } else {
                actionRef.current?.reload?.();
            }
        } catch (e: any) {
            if (e?.errorFields) return;
            message.error(e?.response?.data?.message || '确认收款失败');
        } finally {
            setMarkPaidSubmitting(false);
        }
    };

    const columns: any = [
        {
            title: '单号',
            dataIndex: 'autoSerial',
            width: 160,
            copyable: true,
            ellipsis: true,
            order: 90,
            fieldProps: {placeholder: '完整订单号（可查询90天前）'},
        },
        {
            title: '搜索',
            dataIndex: 'keyword',
            hideInTable: true, // ✅ 只出现在搜索区
            order: 80,
            renderFormItem: () => (
                <Input
                    allowClear
                    placeholder="综合搜索（已存单不限时间）"
                />
            ),
        },
        {
            title: '项目',
            dataIndex: 'projectId',
            ellipsis: true,
            order: 40,
            valueType: 'select',
            valueEnum: Object.fromEntries(projectOptions.map((item) => [item.value, { text: item.label }])),
            render: (_: any, row: any) => row?.project?.name || '-',
        },
        {
            title: '渠道来源',
            dataIndex: 'orderSource',
            width: 150,
            valueType: 'select',
            valueEnum: orderSourceValueEnum,
            hideInTable: true,
            order: 30,
            render: (_: any, row: any) => row?.orderSourceLabel ? <Tag>{row.orderSourceLabel}</Tag> : '-',
        },
        {
            title: '状态',
            dataIndex: 'status',
            initialValue: queueStatus,
            width: 130,
            hideInTable: false,
            order: 70,
            render: (_: any, row: any) => {
                const s = getDisplayStatus(row);
                return <Tag color={s?.color}>{s.text}</Tag>;
            },
            valueType: 'select',
            valueEnum: Object.fromEntries(Object.entries(statusText).map(([k, v]) => [k, {text: v.text}])),
        },

        // ✅ 收款状态筛选 + 未付款显示
        {
            title: '收款',
            dataIndex: 'isPaid',
            width: 110,
            hideInTable: false,
            order: 60,
            valueType: 'select',
            valueEnum: {
                true: {text: '已收款'},
                false: {text: '未收款'},
            },
            render: (_: any, row: any) => {
                // 赠送单：保持“赠送”展示
                if (row?.isGifted) return <Tag>赠送</Tag>;
                if (row?.isPaid === false) return <Tag color="red">未收款</Tag>;
                return <Tag color="green">已收款</Tag>;
            },
        },

        {
            title: '收款方式',
            dataIndex: 'paymentChannel',
            hideInTable: true,
            order: 50,
            valueType: 'select',
            valueEnum: paymentChannelValueEnum,
        },

        {
            title: '实付',
            dataIndex: 'paidAmount',
            width: 90,
            hideInTable: false,
            render: (_: any, row: any) => `¥${row.paidAmount}`,
            search: false,
        },

        /**
         * ✅ customerGameId 脱敏兜底（仅影响“已结单状态”）
         * - 后端会做强制脱敏/不返回，这里只是前端兜底，避免意外泄露
         * - 为了“最小改动”，仍保留该列、也保留 search 入参（你后端若禁止，会自然无结果）
         */
        {
            title: '客户标识',
            dataIndex: 'customerGameId',
            width: 210,
            hideInTable: isMobile,
            order: 20,
            render: (_: any, row: any) => {
                if (String(row?.customerIdentifierType || 'GAME_ID').toUpperCase() === 'ALIAS') {
                    return renderCustomerIdentifier(row);
                }
                const value = renderCustomerGameId(row);
                if (value !== '******') return value;
                return (
                    <Tooltip title="结单及之后：非授权管理人员不允许查看客户准确ID">
                        <span style={{letterSpacing: 2}}>******</span>
                    </Tooltip>
                );
            },

            // 搜索框是否显示：如果你希望“非允许角色”不能用 customerGameId 搜索，也可以关掉
            // 这里按“最小改动”默认保留搜索输入框：后端会自行校验/限制返回
        },

        {
            title: '查询月份',
            dataIndex: 'orderMonth',
            hideInTable: true,
            order: 10,
            renderFormItem: () => <DatePicker picker="month" allowClear style={{ width: '100%' }} />,
        },

        {
            title: '派单客服',
            dataIndex: ['dispatcher', 'name'],
            width: 110,
            hideInTable: isMobile,
            search: false,
        },
        {
            title: '当前陪玩',
            dataIndex: 'currentPlayers',
            search: false,
            hideInTable: isMobile,
            render: (_: any, row: any) => {
                const players = getCurrentPlayerNames(row);
                if (players.length === 0) return row?.liveTournament ? <Tag color="blue">待转盘抽取</Tag> : '-';
                return (
                    <Space wrap>
                        {players.map((n: string) => (
                            <Tag key={n}>{n}</Tag>
                        ))}
                    </Space>
                );
            },
        },
        {
            title: '创建时间',
            dataIndex: 'createdAt',
            valueType: 'dateTime',
            width: 170,
            hideInTable: isMobile,
            search: false,
        },
        {
            title: '操作',
            valueType: 'option',
            width: 212,
            fixed: 'right',
            align: 'center',
            render: (_: any, row: any) => {
                const canDelete = hasOrderPermission('orders:list:delete:button')
                    && !row.complaint && String(row?.status).toUpperCase() === 'REFUNDED';
                return (
                    <Space size={6} wrap={false}>
                    <Button
                        size="small"
                        href={`/orders/${row.id}`}
                        target="_blank"
                    >
                        详情
                    </Button>
                    <ComplaintEntry order={row} onSubmitted={() => actionRef.current?.reload()} />
                    {canDelete ? (
                        <Button
                            size="small"
                            danger
                            onClick={() => confirmDeleteOrder(row)}
                        >
                            删除
                        </Button>
                    ) : null}
                    </Space>
                );
            },
        },
    ];

    return (
        <PageContainer>
            {/* ✅ 未付款行高亮（最小侵入：只在本页加样式，不动全局） */}
            <style>
                {`
                .orders-row-unpaid td{
                    background: #fff2f0 !important;
                }
                .orders-row-unpaid:hover td{
                    background: #ffe7e5 !important;
                }
                .orders-row-unpaid .ant-table-cell-fix-right,
                .orders-row-unpaid .ant-table-cell-fix-right-first{
                    background: #fff2f0 !important;
                }
                .orders-row-unpaid:hover .ant-table-cell-fix-right,
                .orders-row-unpaid:hover .ant-table-cell-fix-right-first{
                    background: #ffe7e5 !important;
                }
                `}
            </style>

            <Card
                loading={overviewLoading}
                size="small"
                style={{marginBottom: 12, borderRadius: 12}}
                bodyStyle={{padding: isMobile ? '8px 10px' : '10px 12px'}}
            >
                <Space direction="vertical" size={isMobile ? 6 : 8} style={{width: '100%'}}>
                    <Row gutter={[8, 8]}>
                        <Col xs={12} sm={6}>
                            <div style={{padding: isMobile ? '4px 8px' : '6px 10px', borderRadius: 8, background: 'var(--bc-soft,#fafafa)', border: '1px solid var(--bc-line)'}}>
                                <div style={{fontSize: 11, color: 'var(--bc-muted)', lineHeight: 1.1}}>今日订单</div>
                                <div style={{fontSize: isMobile ? 16 : 18, fontWeight: 600, lineHeight: 1.15}}>
                                    {Number(todayOverview?.allOrderCount || 0)}
                                </div>
                            </div>
                        </Col>
                        <Col xs={12} sm={6}>
                            <div style={{padding: isMobile ? '4px 8px' : '6px 10px', borderRadius: 8, background: 'var(--bc-soft,#fafafa)', border: '1px solid var(--bc-line)'}}>
                                <div style={{fontSize: 11, color: 'var(--bc-muted)', lineHeight: 1.1}}>今日营收</div>
                                <div style={{fontSize: isMobile ? 16 : 18, fontWeight: 600, lineHeight: 1.15}}>
                                    ¥{Number(todayOverview?.allPaidAmountTotal || 0).toFixed(2)}
                                </div>
                            </div>
                        </Col>
                        <Col xs={12} sm={6}>
                            <div style={{padding: isMobile ? '4px 8px' : '6px 10px', borderRadius: 8, background: 'var(--bc-soft,#fafafa)', border: '1px solid var(--bc-line)'}}>
                                <div style={{fontSize: 11, color: 'var(--bc-muted)', lineHeight: 1.1}}>收钱吧</div>
                                <div style={{fontSize: isMobile ? 16 : 18, fontWeight: 600, lineHeight: 1.15}}>
                                    ¥{Number(todayOverview?.manualReceiptAmountTotal || 0).toFixed(2)}
                                </div>
                            </div>
                        </Col>
                        <Col xs={12} sm={6}>
                            <div style={{padding: isMobile ? '4px 8px' : '6px 10px', borderRadius: 8, background: 'var(--bc-soft,#fafafa)', border: '1px solid var(--bc-line)'}}>
                                <div style={{fontSize: 11, color: 'var(--bc-muted)', lineHeight: 1.1}}>会员充值实收</div>
                                <div style={{fontSize: isMobile ? 16 : 18, fontWeight: 600, lineHeight: 1.15}}>
                                    ¥{Number(todayOverview?.rechargeAmountTotal || 0).toFixed(2)}
                                </div>
                            </div>
                        </Col>
                    </Row>

                    <Collapse
                        ghost
                        size="small"
                        items={[
                            {
                                key: 'detail',
                                label: '查看统计说明',
                                children: (
                                    <Space direction="vertical" size={6} style={{width: '100%'}}>
                                        <div style={{fontSize: 12, color: 'var(--bc-muted)'}}>
                                            按北京时间收款当日统计，补收不回补原付款日。今日营收含会员充值实收，不含赠送余额，储值消费不重复计收入；金额为退款前收款。今日订单为当日有收款或储值消费的去重订单数。
                                        </div>
                                    </Space>
                                ),
                            },
                        ]}
                    />
                </Space>
            </Card>

            {consumptionSummary?.customerGameId ? (
                <Card
                    size="small"
                    style={{marginBottom: 12, borderRadius: 12}}
                    bodyStyle={{padding: isMobile ? '8px 10px' : '10px 12px'}}
                >
                    <Row gutter={[8, 8]}>
                        <Col xs={24} sm={8}>
                            <div style={{fontSize: 11, color: 'var(--bc-muted)', lineHeight: 1.1}}>客户游戏ID</div>
                            <div style={{fontSize: isMobile ? 15 : 16, fontWeight: 600, lineHeight: 1.3, wordBreak: 'break-all'}}>
                                {consumptionSummary.customerGameId}
                            </div>
                            <div style={{fontSize: 12, color: 'var(--bc-muted)', marginTop: 2}}>
                                {consumptionSummary.orderMonth ? `月份：${consumptionSummary.orderMonth}` : '月份：全部'}
                            </div>
                        </Col>
                        <Col xs={8} sm={4}>
                            <div style={{fontSize: 11, color: 'var(--bc-muted)', lineHeight: 1.1}}>订单数</div>
                            <div style={{fontSize: isMobile ? 16 : 18, fontWeight: 600, lineHeight: 1.15}}>
                                {Number(consumptionSummary.orderCount || 0)}
                            </div>
                        </Col>
                        <Col xs={8} sm={6}>
                            <div style={{fontSize: 11, color: 'var(--bc-muted)', lineHeight: 1.1}}>应付合计</div>
                            <div style={{fontSize: isMobile ? 16 : 18, fontWeight: 600, lineHeight: 1.15}}>
                                ¥{Number(consumptionSummary.receivableAmount || 0).toFixed(2)}
                            </div>
                        </Col>
                        <Col xs={8} sm={6}>
                            <div style={{fontSize: 11, color: 'var(--bc-muted)', lineHeight: 1.1}}>实付合计</div>
                            <div style={{fontSize: isMobile ? 16 : 18, fontWeight: 600, lineHeight: 1.15}}>
                                ¥{Number(consumptionSummary.paidAmount || 0).toFixed(2)}
                            </div>
                        </Col>
                    </Row>
                </Card>
            ) : null}

            {isMobile ? (
                <Space direction="vertical" size={10} style={{ width: '100%' }}>
                    <Card size="small" style={{ borderRadius: 12 }} bodyStyle={{ padding: 12 }}>
                        <Space direction="vertical" size={10} style={{ width: '100%' }}>
                            <Input.Search
                                allowClear
                                placeholder="综合搜索（已存单不限时间）"
                                enterButton="搜索"
                                value={mobileFilters.keyword}
                                onChange={(e) => setMobileFilters((prev) => ({ ...prev, keyword: e.target.value }))}
                                onSearch={(value) => {
                                    const next = { ...mobileFilters, keyword: value };
                                    setMobileFilters(next);
                                    void loadMobileOrders(1, next);
                                }}
                            />
                            <Space style={{ width: '100%', justifyContent: 'space-between' }}>
                                <Button onClick={() => { setDraft(mobileFilters); setFilterOpen(true); }}>
                                    筛选条件{filterCount ? ` · ${filterCount}` : ''}
                                </Button>
                                {hasOrderPermission('orders:list:create:button') && (
                                    <Button type="primary" onClick={() => { setCreatedPayment(null); setCreateOpen(true); }}>新建订单</Button>
                                )}
                            </Space>
                            <Drawer title="订单筛选" placement="bottom" height="min(82dvh, 680px)"
                                rootClassName="bc-filter-sheet" open={filterOpen} onClose={() => setFilterOpen(false)}
                                footer={<Space style={{width:'100%',justifyContent:'space-between'}}>
                                    <Button onClick={() => applyFilters({})}>重置全部</Button>
                                    <Button type="primary" onClick={() => applyFilters(draft)}>查看订单</Button>
                                </Space>}>
                            <Row gutter={[8, 14]}>
                                <Col span={24}>
                                    <div className="bc-filter-label">状态</div>
                                    <Select aria-label="状态"
                                        allowClear
                                        placeholder="状态"
                                        value={draft.status}
                                        options={Object.entries(statusText).map(([value, meta]) => ({ value, label: meta.text }))}
                                        onChange={(value) => setDraft((prev) => ({ ...prev, status: value }))}
                                        style={{ width: '100%' }}
                                    />
                                </Col>
                                <Col span={24}>
                                    <div className="bc-filter-label">收款</div>
                                    <Select aria-label="收款"
                                        allowClear
                                        placeholder="收款"
                                        value={draft.isPaid as any}
                                        options={[
                                            { value: true, label: '已收款' },
                                            { value: false, label: '未收款' },
                                        ]}
                                        onChange={(value) => setDraft((prev) => ({ ...prev, isPaid: value }))}
                                        style={{ width: '100%' }}
                                    />
                                </Col>
                                <Col span={24}>
                                    <div className="bc-filter-label">收款方式</div>
                                    <Select aria-label="收款方式"
                                        allowClear
                                        placeholder="收款方式"
                                        value={draft.paymentChannel}
                                        options={Object.entries(paymentChannelText).map(([value, label]) => ({ value, label }))}
                                        onChange={(value) => setDraft((prev) => ({ ...prev, paymentChannel: value }))}
                                        style={{ width: '100%' }}
                                    />
                                </Col>
                                <Col span={24}>
                                    <div className="bc-filter-label">项目</div>
                                    <Select aria-label="项目"
                                        allowClear
                                        placeholder="项目"
                                        value={draft.projectId}
                                        options={projectOptions}
                                        onChange={(value) => setDraft((prev) => ({ ...prev, projectId: value }))}
                                        style={{ width: '100%' }}
                                    />
                                </Col>
                                <Col span={24}>
                                    <div className="bc-filter-label">渠道</div>
                                    <Select aria-label="渠道"
                                        allowClear
                                        placeholder="渠道"
                                        value={draft.orderSource}
                                        options={orderSourceOptions}
                                        onChange={(value) => setDraft((prev) => ({ ...prev, orderSource: value }))}
                                        style={{ width: '100%' }}
                                    />
                                </Col>
                                <Col span={24}>
                                    <div className="bc-filter-label">客户标识</div>
                                    <Input aria-label="客户标识"
                                        allowClear
                                        placeholder="客户标识"
                                        value={draft.customerGameId}
                                        onChange={(e) => setDraft((prev) => ({ ...prev, customerGameId: e.target.value }))}
                                    />
                                </Col>
                                <Col span={24}>
                                    <div className="bc-filter-label">查询月份</div>
                                    <DatePicker aria-label="查询月份"
                                        picker="month"
                                        allowClear
                                        placeholder="查询月份"
                                        value={draft.orderMonth ? dayjs(draft.orderMonth, 'YYYY-MM') : undefined}
                                        style={{ width: '100%' }}
                                        onChange={(value) => setDraft((prev) => ({
                                            ...prev,
                                            orderMonth: value ? dayjs(value).format('YYYY-MM') : undefined,
                                        }))}
                                    />
                                </Col>
                            </Row>
                            </Drawer>
                        </Space>
                    </Card>

                    <List
                        loading={mobileLoading}
                        dataSource={mobileOrders}
                        rowKey={(row: any) => String(row.id)}
                        renderItem={renderMobileOrderCard}
                        locale={{ emptyText: '暂无订单' }}
                        split={false}
                        style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
                    />

                    <div style={{ display: 'flex', justifyContent: 'center', padding: '4px 0 12px' }}>
                        <Pagination
                            simple
                            current={mobilePage}
                            pageSize={10}
                            total={mobileTotal}
                            onChange={(page) => void loadMobileOrders(page, mobileFilters)}
                        />
                    </div>
                </Space>
            ) : (
                <ProTable<any>
                    rowKey="id"
                actionRef={actionRef}
                columns={columns}
                search={isMobile ? { labelWidth: 72, defaultCollapsed: true } : { labelWidth: 90 }}
                options={isMobile ? false : undefined}
                pagination={{
                    defaultPageSize: 20,
                    showSizeChanger: !isMobile,
                    pageSizeOptions: [10, 20, 50, 100],
                    simple: isMobile,
                }}
                scroll={{ x: 1600 }}
                toolbar={{
                    actions: [
                        hasOrderPermission('orders:list:create:button') ? (
                            <Button key="new" type="primary" onClick={() => { setCreatedPayment(null); setCreateOpen(true); }} style={isMobile ? {width: '100%'} : undefined}>
                                新建订单
                            </Button>
                        ) : null,
                    ],
                }}
                // ✅ 未付款高亮（排除赠送单）
                rowClassName={(row: any) => {
                    if (row?.isGifted) return '';
                    return row?.isPaid === false ? 'orders-row-unpaid' : '';
                }}
                request={async (params) => {
                    // ProTable select 可能传 string，这里做一次规范化
                    const isPaidParam =
                        params.isPaid === undefined
                            ? undefined
                            : params.isPaid === 'true'
                            ? true
                            : params.isPaid === 'false'
                                ? false
                                : Boolean(params.isPaid);

                    const customerGameId = String(params.customerGameId || '').trim();
                    const orderMonth = params.orderMonth ? dayjs(params.orderMonth as any).format('YYYY-MM') : undefined;
                    const res = await getOrders({
                        page: Number(params.current || 1),
                        limit: Number(params.pageSize || 20),
                        serial: params.autoSerial,
                        status: params.status,
                        customerGameId,
                        orderMonth,
                        // ✅ 新增：综合搜索
                        keyword: params.keyword,
                        // ✅ 收款筛选
                        isPaid: isPaidParam,
                        paymentChannel: params.paymentChannel,
                        projectId: params.projectId ? Number(params.projectId) : undefined,
                        orderSource: params.orderSource,
                    });
                    if (customerGameId) {
                        setConsumptionSummary({
                            customerGameId,
                            orderMonth,
                            orderCount: Number(res.total || 0),
                            receivableAmount: Number(res?.summary?.receivableAmount || 0),
                            paidAmount: Number(res?.summary?.paidAmount || 0),
                        });
                    } else {
                        setConsumptionSummary(null);
                    }

                    return {
                        data: res.data || [],
                        success: true,
                        total: res.total || 0,
                    };
                }}
                />
            )}

            <OrderUpsertModal
                open={createOpen}
                title="创建订单"
                showPlayers
                paymentResult={createdPayment}
                onViewCreatedOrder={(orderId) => {
                    setCreateOpen(false);
                    setCreatedPayment(null);
                    if (orderId) navigate(`/orders/${orderId}`);
                }}
                onCancel={() => {
                    setCreateOpen(false);
                    setCreatedPayment(null);
                }}
                onSubmit={async (payload) => {
                    const orderPayload = {
                        source: 'LIST',
                        projectId: payload?.projectId,
                        receivableAmount: payload?.receivableAmount,
                        paidAmount: payload?.paidAmount,
                        settlementAmount: payload?.settlementAmount,
                        orderQuantity: payload?.orderQuantity,
                        baseAmountWan: payload?.baseAmountWan ?? undefined,
                        customerIdentifierType: payload?.customerIdentifierType,
                        customerOriginalIdentifier: payload?.customerOriginalIdentifier,
                        customerGameId: payload?.customerGameId,
                        customerUserId: payload?.customerUserId != null ? Number(payload.customerUserId) : undefined,
                        orderSource: payload?.orderSource,
                        paymentChannel: payload?.paymentChannel,
                        orderTime: payload?.orderTime,
                        paymentTime: payload?.paymentTime,
                        csRate: payload?.csRate,
                        inviteRate: (payload?.isRenewal || payload?.isDesignated) ? 0 : payload?.inviteRate,
                        inviter: (payload?.isRenewal || payload?.isDesignated) ? undefined : payload?.inviter,
                        customClubRate: payload?.customClubRate,
                        remark: payload?.remark,
                        isGifted: Boolean(payload?.isGifted),
                        userCouponId: payload?.userCouponId != null ? Number(payload.userCouponId) : (createdPayment?.orderId ? null : undefined),
                        manualAdjustAmount: payload?.manualAdjustAmount != null ? Number(payload.manualAdjustAmount) : undefined,
                        playerIds: payload?.playerIds,
                        isRenewal: Boolean(payload?.isRenewal),
                        renewalPlayerIds: payload?.isRenewal ? payload?.renewalPlayerIds : undefined,
                        isDesignated: Boolean(payload?.isDesignated),
                        designatedPlayerIds: payload?.isDesignated ? payload?.designatedPlayerIds : undefined,

                        // ✅ 是否已收款（不再由 paymentTime 推断）
                        isPaid: Boolean(payload?.isPaid),
                    };
                    const existingOrderId = Number(createdPayment?.orderId || 0);
                    const created = existingOrderId
                        ? await updateOrder({ id: existingOrderId, ...orderPayload })
                        : await createOrder(orderPayload);

                    const orderId = existingOrderId || Number((created as any)?.id ?? (created as any)?.data?.id);
                    if (!orderId) throw new Error('创建订单失败：未返回订单ID');

                    if (String(payload?.paymentChannel || '').toUpperCase() === 'SHOUQIANBA') {
                        try {
                            const payment: any = await createShouqianbaPaymentRequest({
                                orderId,
                                amount: Number(
                                    existingOrderId
                                        ? ((created as any)?.finalPayableAmount ?? (created as any)?.paidAmount)
                                        : (payload?.paidAmount || payload?.receivableAmount || 0),
                                ),
                                purpose: 'ORDER',
                            });
                            setCreatedPayment({
                                ...payment,
                                orderId,
                                amount: Number(payment?.amount ?? payload?.paidAmount ?? payload?.receivableAmount ?? 0),
                                autoSerial: (created as any)?.autoSerial ?? (created as any)?.data?.autoSerial,
                                projectName: payload?.projectName,
                                customerIdentifier: payload?.customerOriginalIdentifier || payload?.customerGameId,
                            });
                            message.success(existingOrderId ? '订单信息及付款码已更新，旧码已失效' : '订单已创建，收款码已生成');
                        } catch (error: any) {
                            setCreatedPayment({
                                orderId,
                                amount: Number(payload?.paidAmount || payload?.receivableAmount || 0),
                                error: error?.response?.data?.message || error?.message || '收款码生成失败',
                            });
                            message.warning('订单已创建，但收款码生成失败，可进入订单详情重试');
                        }
                        actionRef.current?.reload?.();
                        if (isMobile) void loadMobileOrders(1, mobileFilters);
                        return;
                    }

                    message.success('创建成功');
                    setCreateOpen(false);
                    actionRef.current?.reload?.();
                    navigate(`/orders/${orderId}`);
                }}
            />

            {/* ✅ 列表页：确认收款弹窗（可修正实收金额） */}
            <Modal
                open={markPaidOpen}
                title={`确认收款：${markPaidOrder?.autoSerial || ''}`}
                onCancel={() => setMarkPaidOpen(false)}
                onOk={submitMarkPaid}
                confirmLoading={markPaidSubmitting}
                okText="确认"
            >
                <Form form={markPaidForm} layout="vertical">
                    <Form.Item
                        label="实收金额（实付）"
                        name="paidAmount"
                        rules={[{required: true, message: '请输入实收金额'}]}
                    >
                        <InputNumber style={{width: '100%'}} min={0} step={1}/>
                    </Form.Item>

                    <Form.Item label="备注" name="remark">
                        <Input.TextArea rows={3} placeholder="可填写收款备注（可不填）"/>
                    </Form.Item>

                    <Form.Item name="confirmPaid" valuePropName="checked" initialValue={true}>
                        <Checkbox>确认订单已经收款入账</Checkbox>
                    </Form.Item>
                </Form>
            </Modal>
        </PageContainer>
    );
};

export default OrdersPage;
