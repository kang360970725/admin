import React, { useEffect, useMemo, useState } from 'react';
import { useModel, useNavigate } from '@umijs/max';
import { AdminTable as ProTable } from '@/components/AdminTable';
import { PageContainer, type ProColumns } from '@ant-design/pro-components';
import { Alert, Button, Space, Tag } from 'antd';
import { getEnumDicts, getMyDispatches } from '@/services/api';
import { pickStatusColor, pickStatusText, DISPATCH_STATUS_META } from '@/constants/status';

type DictMap = Record<string, Record<string, string>>;

const statusColor = (v?: string) => {
    const s = String(v || '');
    if (s.includes('WAIT')) return 'orange';
    if (s.includes('ACCEPT')) return 'blue';
    if (s.includes('ARCH')) return 'gold';
    if (s.includes('COMP')) return 'green';
    if (s.includes('CANCEL') || s.includes('REFUND')) return 'red';
    return 'default';
};

const MyOrdersPage: React.FC = () => {
    const { initialState } = useModel('@@initialState');
    const navigate = useNavigate();
    const staffEmploymentStatus = String((initialState as any)?.currentUser?.staffEmploymentStatus || 'ACTIVE').toUpperCase();
    const canViewDispatchOrders = staffEmploymentStatus !== 'EXITED' && staffEmploymentStatus !== 'BLACKLISTED';

    const [dicts, setDicts] = useState<DictMap>({});

    const t = (group: keyof DictMap, key: any, fallback?: string) => {
        const k = String(key ?? '');
        return dicts?.[group]?.[k] || fallback || k || '-';
    };

    useEffect(() => {
        (async () => {
            try {
                const res = await getEnumDicts();
                setDicts(res || {});
            } catch (e) {
                // 不阻塞页面
                console.error(e);
            }
        })();
    }, []);

    if (!canViewDispatchOrders) {
        return (
            <PageContainer>
                <Alert
                    type="info"
                    showIcon
                    message="当前账号已退店，接单记录入口已关闭。"
                />
            </PageContainer>
        );
    }

    const columns = useMemo<any>(() => {
        return [
            {
                title: '订单号',
                dataIndex: ['order', 'autoSerial'],
                ellipsis: true,
            },
            {
                title: '项目',
                dataIndex: ['order', 'project', 'name'],
                ellipsis: true,
                render: (_: any, row: any) =>
                    row?.order?.project?.name || row?.order?.projectSnapshot?.name || '-',
            },
            {
                title: '订单类型',
                dataIndex: ['order', 'projectSnapshot', 'billingMode'],
                render: (_: any, row: any) => {
                    const billingMode =
                        row?.order?.projectSnapshot?.billingMode || row?.order?.project?.billingMode;
                    return <Tag>{t('BillingMode', billingMode, billingMode)}</Tag>;
                },
            },
            {
                title: '订单最新状态',
                dataIndex: ['order', 'status'],
                width: 120,
                valueType: 'select',
                render: (_: any, row: any) => {
                    const v = row?.order?.status;
                    return <Space size={4} wrap>
                        <Tag color={pickStatusColor({ group: 'OrderStatus', key: v })}>
                            {pickStatusText({ dicts, group: 'OrderStatus', key: v, fallback: String(v ?? '-') })}
                        </Tag>
                        {row?.order?.isGifted ? <Tag>赠送</Tag> : row?.order?.isPaid === false ? <Tag color="red">未收款</Tag> : <Tag color="green">已收款</Tag>}
                    </Space>;
                },
            },
            {
                title: '参与轮状态',
                dataIndex: 'status',
                width: 140,
                valueType: 'select',
                render: (_: any, row: any) => {
                    const v = row?.status;
                    return (
                        <Tag color={pickStatusColor({ group: 'DispatchStatus', key: v })}>
                            {pickStatusText({ dicts, group: 'DispatchStatus', key: v, fallback: String(v ?? '-') })}
                        </Tag>
                    );
                },
            },
            // {
            //     title: '本轮参与者',
            //     dataIndex: 'participants',
            //     render: (_, row) => {
            //         const ps = Array.isArray(row?.participants) ? row.participants : [];
            //         const actives = ps.filter((p: any) => p?.isActive !== false);
            //         if (actives.length <= 0) return '-';
            //         return (
            //             <Space wrap size={[6, 6]}>
            //                 {actives.map((p: any) => {
            //                     const u = p?.user;
            //                     const name = u?.name || '未命名';
            //                     const phone = u?.phone || '-';
            //                     return <Tag key={p?.id}>{`${name}（${phone}）`}</Tag>;
            //                 })}
            //             </Space>
            //         );
            //     },
            // },
            {
                title: '接单时间',
                dataIndex: 'updatedAt',
                render: (_: any, row: any) => {
                    // participant.acceptedAt 如果你想更精准可改成“当前用户的 acceptedAt”
                    const ps = Array.isArray(row?.participants) ? row.participants : [];
                    const me = ps.find((p: any) => p?.acceptedAt);
                    const v = me?.acceptedAt || row?.updatedAt;
                    return v ? new Date(v).toLocaleString() : '-';
                },
            },
            // {
            //     title: '实付金额',
            //     dataIndex: ['order', 'paidAmount'],
            //     width: 110,
            //     render: (_, row) => {
            //         const v = row?.order?.paidAmount;
            //         return v == null ? '-' : `¥${v}`;
            //     },
            // },
            // {
            //     title: '操作',
            //     valueType: 'option',
            //     width: 140,
            //     render: (_, row) => {
            //         return [
            //             <Button
            //                 key="detail"
            //                 type="link"
            //                 onClick={() => navigate(`/orders/${row?.orderId || row?.order?.id}`)}
            //             >
            //                 查看订单
            //             </Button>,
            //         ];
            //     },
            // },
        ];
    }, [dicts, navigate]);

    return (
        <PageContainer>
            <ProTable
                rowKey="id"
                columns={columns}
                search={{
                    labelWidth: 90,
                    defaultCollapsed: false,
                }}
                request={async (params) => {
                    const page = Number(params.current || 1);
                    const limit = Number(params.pageSize || 20);

                    // 这里先只做一个派单状态筛选；后面工作台会做更细的分组
                    const status = params.status ? String(params.status) : undefined;

                    const res: any = await getMyDispatches({ page, limit, status });
                    return {
                        data: res?.data || [],
                        success: true,
                        total: res?.total || 0,
                    };
                }}
                pagination={{ pageSize: 20 }}
                toolBarRender={false}
            />
        </PageContainer>
    );
};

export default MyOrdersPage;
