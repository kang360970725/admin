import ComplaintEntry, { memberLabel } from './components/ComplaintEntry';
// src/pages/Orders/Detail.tsx
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {PageContainer} from '@ant-design/pro-components';
import {
    Alert,
    Avatar,
    Button,
    Card,
    Checkbox,
    Col,
    Collapse,
    Descriptions,
    Divider,
    Drawer,
    FloatButton,
    Form,
    Input,
    InputNumber,
    List,
    message,
    Modal,
    Radio,
    QRCode,
    Rate,
    Row,
    Select,
    Space,
    Switch,
    Table,
    Tabs,
    Tag,
    Tooltip,
    Typography,
} from 'antd';
import { maskPhone } from '@/utils/privacy';
import { maskedCustomerGameId } from '@/utils/orderCustomerPrivacy';
import {
    AppstoreOutlined,
    CheckCircleOutlined,
    CopyOutlined,
    DollarOutlined,
    EditOutlined,
    FileImageOutlined,
    ProfileOutlined,
    ReloadOutlined,
    ThunderboltOutlined,
    WalletOutlined,
} from '@ant-design/icons';
import {history, useAccess, useModel, useParams} from '@umijs/max';
import OrderUpsertModal from './components/OrderForm';

import {
    adjustSettlementFinalEarnings,
    adminAcceptDispatch,
    assignDispatch,
    archiveDispatch,
    completeDispatch,
    confirmManualOrderRefund,
    confirmCompleteOrder,
    createShouqianbaPaymentRequest,
    getEnumDicts,
    getOrderDetail,
    getOrderClaimCode,
    getPlayerOptions,
    markOrderPaid,
    previewMemberBalanceHourlySettlement,
    recalculateOrderSettlements,
    refundOrder, rollbackWrongSettlementReversals,
    rollbackDispatchToAccepted,
    rollbackDispatchToArchived,
    updateArchivedProgressTotal,
    updateDispatchParticipants,
    updateOrder,
    updateOrderPaidAmount,
} from '@/services/api';
import dayjs from 'dayjs';
import html2canvas from 'html2canvas';
import {useIsMobile} from '@/utils/useIsMobile';
import {generateReceiptImage} from '@/utils/receiptImage';
import {useOrderReconcile} from "@/hooks/useOrderReconcile";
import {seedModePlayEqualByRound, validateModePlayAlloc} from "@/utils/format";

type DictMap = Record<string, Record<string, string>>;

const PAYMENT_CHANNEL_LABELS: Record<string, string> = {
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

const resolvePaymentChannelLabel = (channel: any, providedLabel?: any) => {
    const normalized = String(channel || '').trim().toUpperCase();
    return PAYMENT_CHANNEL_LABELS[normalized] || String(providedLabel || '').trim() || normalized || '未记录支付方式';
};

const readOnlyReviewScore = (value: any) => (
    <Space size={8}>
        <Rate disabled allowHalf value={Number(value || 0)} style={{fontSize: 15}} />
        <Typography.Text strong>{Number(value || 0).toFixed(1)}</Typography.Text>
    </Space>
);

const MAX_PLAYERS = 2;

const OrderDetailPage: React.FC = () => {
    const params = useParams<{ id: string }>();
    const orderId = Number(params.id);

    const isMobile = useIsMobile(768);
    const access = useAccess();

    const [loading, setLoading] = useState(false);
    const [order, setOrder] = useState<any>(null);

    // enum dicts
    const [dicts, setDicts] = useState<DictMap>({});

    // players for select
    const [playerLoading, setPlayerLoading] = useState(false);
    const [playerOptions, setPlayerOptions] = useState<{ label: string; value: number }[]>([]);
    const [staffProfiles, setStaffProfiles] = useState<Record<number, any>>({});

    // dispatch modal/drawer
    const [dispatchModalOpen, setDispatchModalOpen] = useState(false);
    const [dispatchSubmitting, setDispatchSubmitting] = useState(false);
    const [selectedPlayers, setSelectedPlayers] = useState<number[]>([]);
    const [dispatchRemark, setDispatchRemark] = useState<string>('');
    const [finishOpen, setFinishOpen] = useState(false);
    const [finishMode, setFinishMode] = useState<'ARCHIVE' | 'COMPLETE'>('ARCHIVE');
    const [finishSubmitting, setFinishSubmitting] = useState(false);
    const [guaranteedCompleteRemainingWan, setGuaranteedCompleteRemainingWan] = useState<number | null>(null);
    const [tick, setTick] = useState(Date.now());
    const [finishForm] = Form.useForm();
    const watchedTotalProgressWan = Form.useWatch('totalProgressWan', finishForm);
    const watchedDeductMinutesOption = Form.useWatch('deductMinutesOption', finishForm);
    const watchedDeductMinutesCustom = Form.useWatch('deductMinutesCustom', finishForm);
    const [forceActionOpen, setForceActionOpen] = useState(false);
    const [forceActionSubmitting, setForceActionSubmitting] = useState(false);
    const [forceActionMode, setForceActionMode] = useState<'ADMIN_ACCEPT' | 'ROLLBACK_ACCEPTED' | 'ROLLBACK_ARCHIVED'>('ADMIN_ACCEPT');
    const [forceActionRemark, setForceActionRemark] = useState('');

    // paidAmount modal (hourly only)
    const [paidModalOpen, setPaidModalOpen] = useState(false);
    const [paidSubmitting, setPaidSubmitting] = useState(false);
    const [paidForm] = Form.useForm();

    const [adjustOpen, setAdjustOpen] = useState(false);
    const [adjustSubmitting, setAdjustSubmitting] = useState(false);
    const [adjustForm] = Form.useForm();
    const [currentSettlement, setCurrentSettlement] = useState<any>(null);

    const [refundOpen, setRefundOpen] = useState(false);
    const [refundRemark, setRefundRemark] = useState('');
    const [refundLoading, setRefundLoading] = useState(false);
    const [refundStaffLiable, setRefundStaffLiable] = useState<boolean | null>(null);
    const [refundLiableUserIds, setRefundLiableUserIds] = useState<number[]>([]);
    const [refundAmount, setRefundAmount] = useState<number | null>(null);
    const [refundHasCompensation, setRefundHasCompensation] = useState(false);
    const [refundCompensationAmount, setRefundCompensationAmount] = useState<number | null>(null);
    const [manualOfflineRefundCompleted, setManualOfflineRefundCompleted] = useState(false);
    const [manualRefundConfirmOpen, setManualRefundConfirmOpen] = useState(false);
    const [manualRefundConfirmLoading, setManualRefundConfirmLoading] = useState(false);
    const [manualRefundConfirmRemark, setManualRefundConfirmRemark] = useState('');

    // ✅ 修复工具（重新结算 / 钱包对齐）
    const [toolsOpen, setToolsOpen] = useState(false);
    const [toolsLoading, setToolsLoading] = useState(false);
    const [toolsResult, setToolsResult] = useState<any>(null);
    const [toolsRemark, setToolsRemark] = useState<string>('');
    const [recalcBasis, setRecalcBasis] = useState<'SETTLEMENT_BASE_AMOUNT' | 'PAID_AMOUNT' | 'MANUAL'>('MANUAL');
    const [recalcSettlementBaseAmount, setRecalcSettlementBaseAmount] = useState<number | null>(null);

    // ✅ 工具流程：先重新结算（不动钱包）=> 再钱包对齐预览 => 再执行钱包对齐
    const [toolsStep, setToolsStep] = useState<'INIT' | 'RECALCED' | 'PREVIEWED' | 'APPLIED'>('INIT');
    const [recalcResult, setRecalcResult] = useState<any>(null);
    const [walletPreview, setWalletPreview] = useState<any>(null);
    const [walletApplyResult, setWalletApplyResult] = useState<any>(null);

    // ✅ 存单后修复（方案 B）：仅对 ARCHIVED 轮展示
    const [archFixOpen, setArchFixOpen] = useState(false);
    const [archFixSubmitting, setArchFixSubmitting] = useState(false);
    const [archFixDispatch, setArchFixDispatch] = useState<any>(null);

    // ✅ 客服确认结单（两段式结单第二步）
    const [confirmCompleteOpen, setConfirmCompleteOpen] = useState(false);
    const [confirmCompleteLoading, setConfirmCompleteLoading] = useState(false);
    const [confirmActualHours, setConfirmActualHours] = useState<number>(0.5);
    const [balancePricingPreview, setBalancePricingPreview] = useState<any>(null);
    const [balancePricingLoading, setBalancePricingLoading] = useState(false);
    const [confirmCompleteRemark, setConfirmCompleteRemark] = useState('');
    const [confirmCompleteSettlementBaseMode, setConfirmCompleteSettlementBaseMode] = useState<'PAID_AMOUNT' | 'SETTLEMENT_BASE_AMOUNT'>('SETTLEMENT_BASE_AMOUNT');
    const [confirmRenewalInvalid, setConfirmRenewalInvalid] = useState(false);
    const [confirmRenewalInvalidReason, setConfirmRenewalInvalidReason] = useState('');
    const [toolsInvalidateRenewal, setToolsInvalidateRenewal] = useState(false);
    const [toolsRenewalInvalidateReason, setToolsRenewalInvalidateReason] = useState('');
    const [toolsRenewalAction, setToolsRenewalAction] = useState<'KEEP' | 'ADJUST' | 'INVALIDATE'>('KEEP');
    const [toolsRenewalAttributionType, setToolsRenewalAttributionType] = useState<'RENEWAL' | 'DESIGNATED'>('RENEWAL');
    const [toolsRenewalUserIds, setToolsRenewalUserIds] = useState<number[]>([]);

    const renewalGroup = useMemo(() => {
        const groups = Array.isArray(order?.renewalGroups) ? order.renewalGroups : [];
        return groups[0] || null;
    }, [order]);
    const renewalGroupPending = String(renewalGroup?.status || '') === 'PENDING';
    const renewalAttributionType = String(renewalGroup?.attributionType || 'RENEWAL').toUpperCase();
    const renewalAttributionLabel = renewalAttributionType === 'DESIGNATED' ? '指定' : '续单';
    const renewalGroupMembers = useMemo(() => {
        const snapshot = Array.isArray(renewalGroup?.memberNamesSnapshot) ? renewalGroup.memberNamesSnapshot : [];
        if (snapshot.length) {
            return snapshot
                .map((member: any) => member?.name || maskPhone(member?.phone) || (member?.id ? `#${member.id}` : ''))
                .filter(Boolean);
        }
        const userIds = Array.isArray(renewalGroup?.memberUserIds) ? renewalGroup.memberUserIds : [];
        return userIds.map((id: any) => `#${id}`).filter(Boolean);
    }, [renewalGroup]);
    const renewalAttributionOptions = useMemo(() => {
        const map = new Map<number, string>();
        (Array.isArray(order?.dispatches) ? order.dispatches : []).forEach((dispatch: any) => {
            (Array.isArray(dispatch?.participants) ? dispatch.participants : []).forEach((participant: any) => {
                const id = Number(participant?.userId || participant?.user?.id || 0);
                if (!(id > 0) || participant?.rejectedAt) return;
                map.set(id, participant?.user?.name || participant?.name || `#${id}`);
            });
        });
        return Array.from(map.entries()).map(([value, label]) => ({value, label}));
    }, [order?.dispatches]);
    const RenewalInfo = (
        <Space size={[4, 4]} wrap>
            {renewalGroup ? (
                <>
                    <Tag color="green">是</Tag>
                    {renewalGroupMembers.length
                        ? renewalGroupMembers.map((name: string, idx: number) => (
                            <Tag key={`${name}-${idx}`}>{name}</Tag>
                        ))
                        : <Typography.Text type="secondary">未记录{renewalAttributionLabel}服务者</Typography.Text>}
                </>
            ) : (
                <Tag>否</Tag>
            )}
        </Space>
    );

    useEffect(() => {
        const previewBillingMode = order?.projectSnapshot?.billingMode || order?.project?.billingMode;
        if (!confirmCompleteOpen
            || order?.balanceSettlementMode !== 'RESERVE_CAPTURE'
            || previewBillingMode !== 'HOURLY') {
            setBalancePricingPreview(null);
            setBalancePricingLoading(false);
            return;
        }
        if (!(Number(confirmActualHours) >= 0.5)) {
            setBalancePricingPreview(null);
            return;
        }
        let cancelled = false;
        const timer = window.setTimeout(async () => {
            try {
                setBalancePricingLoading(true);
                const result = await previewMemberBalanceHourlySettlement({
                    id: Number(order.id),
                    actualHours: Number(confirmActualHours),
                });
                if (cancelled) return;
                setBalancePricingPreview(result);
                if (result?.pricingLocked && Number(result.actualHours) >= 0.5) {
                    setConfirmActualHours(Number(result.actualHours));
                }
            } catch (e: any) {
                if (!cancelled) {
                    setBalancePricingPreview(null);
                    message.error(e?.response?.data?.message || '结算金额计算失败');
                }
            } finally {
                if (!cancelled) setBalancePricingLoading(false);
            }
        }, 250);
        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, [confirmCompleteOpen, confirmActualHours, order?.id, order?.balanceSettlementMode, order?.projectSnapshot?.billingMode, order?.project?.billingMode]);

    // 重算工具 - 玩法单分轮输入
    const [recalcModePlayAlloc, setRecalcModePlayAlloc] = useState<any>(null);


    // ==========================
    // ✅ 玩法单（MODE_PLAY）多轮不同参与者：分轮收入输入（仅前端校验/UI）
    // ==========================
    type ModePlayRoundRow = {
        key: string;
        dispatchId: number;
        round: number;
        participantIds: number[];
        participantNames: string[]; // ✅ 新增：用于展示
        participantCount: number;
        income: number; // 本轮收入（客服填）
    };

    type ModePlayAllocState = {
        need: boolean;           // 是否需要分配（玩法单 + 多轮不同人）
        rows: ModePlayRoundRow[]; // 表格行
    };

    type PlayerEvalRow = {
        key: string;
        dispatchId: number;
        round: number;
        participantIds: number[];
        participantNames: string[];
        score: number;
        tipEnabled: boolean;
        tippedUserIds: number[];
    };

    type OrderAfterSaleState = {
        enabled: boolean;
        action?: string;
        responsibleUserIds: number[];
    };

    type OrderTipState = {
        enabled: boolean;
        tippedUserIds: number[];
    };

    const [modePlayAlloc, setModePlayAlloc] = useState<any>(null);
    const [playerEvalRows, setPlayerEvalRows] = useState<PlayerEvalRow[]>([]);
    const [orderAfterSale, setOrderAfterSale] = useState<OrderAfterSaleState>({
        enabled: false,
        action: undefined,
        responsibleUserIds: [],
    });
    const [orderTip, setOrderTip] = useState<OrderTipState>({
        enabled: false,
        tippedUserIds: [],
    });
    const hasBadRound = useMemo(() => playerEvalRows.some((row) => row.score <= 2), [playerEvalRows]);
    const playerEvalUserOptions = useMemo(
        () => {
            const badParticipantIds = new Set<number>();
            const map = new Map<number, string>();

            playerEvalRows
                .filter((row) => row.score <= 2)
                .forEach((row) => {
                    row.participantIds.forEach((pid) => {
                        if (Number.isFinite(pid) && pid > 0) badParticipantIds.add(Number(pid));
                    });
                });

            playerEvalRows
                .filter((row) => row.score >= 4)
                .forEach((row) => {
                    row.participantIds.forEach((pid, idx) => {
                        const pidNum = Number(pid);
                        if (!Number.isFinite(pidNum) || pidNum <= 0) return;
                        if (badParticipantIds.has(pidNum)) return;
                        const name = row.participantNames[idx] || `#${pidNum}`;
                        if (!map.has(pidNum)) map.set(pidNum, name);
                    });
                });

            return Array.from(map.entries()).map(([value, label]) => ({label, value}));
        },
        [playerEvalRows],
    );
    useEffect(() => {
        setOrderTip((prev) => ({
            ...prev,
            enabled: playerEvalUserOptions.length > 0 ? prev.enabled : false,
            tippedUserIds: prev.tippedUserIds.filter((id) => playerEvalUserOptions.some((opt) => Number(opt.value) === Number(id))),
        }));
    }, [playerEvalUserOptions]);
    const playerEvalFormValid = useMemo(() => {
        if (!playerEvalRows.length) return false;
        const baseOk = playerEvalRows.every((row) => {
            return true;
        });
        if (!baseOk) return false;
        if (orderTip.enabled && orderTip.tippedUserIds.length === 0) return false;
        if (!hasBadRound) return true;
        if (!orderAfterSale.enabled) return false;
        const action = String(orderAfterSale.action || '');
        if (!action) return false;
        if (action === 'NO_ACTION') return true;
        return orderAfterSale.responsibleUserIds.length > 0;
    }, [playerEvalRows, hasBadRound, orderAfterSale, orderTip]);


    const [editOpen, setEditOpen] = useState(false);
    const openEditModal = () => setEditOpen(true);
    const forbidEdit = ['COMPLETED', 'REFUNDED'].includes(order?.status);

    // ✅ confirm payment modal
    const [markPaidOpen, setMarkPaidOpen] = useState(false);
    const [markPaidSubmitting, setMarkPaidSubmitting] = useState(false);
    const [markPaidForm] = Form.useForm();

    const [debugJsonEnabled, setDebugJsonEnabled] = useState(false);

    const [repairPreview, setRepairPreview] = useState<any>(null);
    const [archFixValue, setArchFixValue] = useState<number>(0);


    const openMarkPaidModal = () => {
        if (!order) return;

        markPaidForm.setFieldsValue({
            paidAmount: order?.paidAmount,
            remark: '',
            confirmPaid: true,
        });

        setMarkPaidOpen(true);
    };

    const submitMarkPaid = async () => {
        try {
            const v = await markPaidForm.validateFields();
            setMarkPaidSubmitting(true);

            await markOrderPaid({
                id: Number(order?.id),
                paidAmount: Number(v.paidAmount),
                remark: v.remark || undefined,
                confirmPaid: v.confirmPaid !== false,
            });

            message.success('已确认收款');
            setMarkPaidOpen(false);
            await loadDetail();
        } catch (e: any) {
            if (e?.errorFields) return;
            message.error(e?.response?.data?.message || '确认收款失败');
        } finally {
            setMarkPaidSubmitting(false);
        }
    };

    const rollbackWrongSettlementReversalsFn = async () => {
        try {
            await rollbackWrongSettlementReversals({
                id: Number(order?.id)
            });

            message.success('已反修复冲正流水');
            setMarkPaidOpen(false);
            await loadDetail();
        } catch (e: any) {
            if (e?.errorFields) return;
            message.error(e?.response?.data?.message || '反修复冲正流水失败');
        } finally {
            setMarkPaidSubmitting(false);
        }
    };

    const openForceAction = (mode: 'ADMIN_ACCEPT' | 'ROLLBACK_ACCEPTED' | 'ROLLBACK_ARCHIVED') => {
        setForceActionMode(mode);
        setForceActionRemark('');
        setForceActionOpen(true);
    };

    const submitForceAction = async () => {
        if (!currentDispatch?.id) return;
        const remark = String(forceActionRemark || '').trim();
        if (!remark) {
            message.warning('请填写处理原因');
            return;
        }

        try {
            setForceActionSubmitting(true);
            if (forceActionMode === 'ADMIN_ACCEPT') {
                await adminAcceptDispatch(Number(currentDispatch.id), { remark });
                message.success('已代为接单');
            } else if (forceActionMode === 'ROLLBACK_ACCEPTED') {
                await rollbackDispatchToAccepted(Number(currentDispatch.id), { remark });
                message.success('已回退到接单中');
            } else {
                await rollbackDispatchToArchived(Number(currentDispatch.id), { remark });
                message.success('已回退到存单');
            }
            setForceActionOpen(false);
            await loadDetail();
        } catch (e: any) {
            message.error(
                e?.response?.data?.message
                || (forceActionMode === 'ADMIN_ACCEPT' ? '代接单失败' : '回退失败'),
            );
        } finally {
            setForceActionSubmitting(false);
        }
    };

    useEffect(() => {
        if (!finishOpen) return;
        const timer = window.setInterval(() => setTick(Date.now()), 30_000);
        return () => window.clearInterval(timer);
    }, [finishOpen]);

    const openFinish = async (row: any, mode: 'ARCHIVE' | 'COMPLETE') => {
        setFinishMode(mode);

        let ps = participantsActive(row);
        if (!ps || ps.length === 0) {
            try {
                const orderDetail = await getOrderDetail(Number(order?.id));
                const dispatches = Array.isArray(orderDetail?.dispatches) ? orderDetail.dispatches : [];
                const thisRound = dispatches.find((d: any) => Number(d?.id) === Number(row?.id));
                const parts = thisRound?.participants || [];
                ps = (Array.isArray(parts) ? parts : []).filter((p: any) => p?.isActive !== false && !p?.rejectedAt);
            } catch (e) {
                console.error(e);
            }
        }

        const safePs = Array.isArray(ps) ? ps : [];
        finishForm.setFieldsValue({
            remark: '',
            deductMinutesOption: undefined,
            deductMinutesCustom: undefined,
            totalProgressWan: 0,
            customerGameId: String(order?.customerGameId || '').trim() || undefined,
            progresses: safePs.map((p: any) => ({
                userId: Number(p.userId),
                progressBaseWan: 0,
            })),
        });

        if (isGuaranteed && mode === 'COMPLETE') {
            try {
                const detail = await getOrderDetail(Number(order?.id));
                const base = Number(detail?.baseAmountWan ?? 0);
                const dispatches = Array.isArray(detail?.dispatches) ? detail.dispatches : [];
                let archivedProgress = 0;
                for (const d of dispatches) {
                    if (String(d?.status) !== 'ARCHIVED') continue;
                    const parts = Array.isArray(d?.participants) ? d.participants : [];
                    for (const p of parts) archivedProgress += Number(p?.progressBaseWan ?? 0);
                }
                const remaining = Number.isFinite(base) ? Math.max(0, base - archivedProgress) : 0;
                setGuaranteedCompleteRemainingWan(remaining);
                finishForm.setFieldsValue({ totalProgressWan: remaining });
            } catch (e) {
                console.error(e);
                setGuaranteedCompleteRemainingWan(null);
            }
        } else {
            setGuaranteedCompleteRemainingWan(null);
        }

        setTick(Date.now());
        setFinishOpen(true);
    };

    const submitFinish = async () => {
        const runSubmit = async (modeToRun: 'ARCHIVE' | 'COMPLETE', values: any) => {
            if (!currentDispatch?.id) return;

            setFinishSubmitting(true);
            try {
                const ps = participantsActive(currentDispatch);
                const count = ps.length || 1;

                let progresses = finishForm.getFieldValue('progresses');
                if (!Array.isArray(progresses) || progresses.length === 0) {
                    progresses = ps.map((p: any) => ({ userId: Number(p.userId), progressBaseWan: 0 }));
                }

                if (isGuaranteed && modeToRun === 'ARCHIVE') {
                    const total = Number(values.totalProgressWan);
                    if (!Number.isFinite(total)) {
                        message.error('存单请填写保底进度');
                        return;
                    }
                    const each = total / count;
                    progresses = ps.map((p: any) => ({ userId: Number(p.userId), progressBaseWan: each }));
                }

                if (isGuaranteed && modeToRun === 'COMPLETE') {
                    progresses = undefined;
                }

                const payload: any = {
                    remark: values.remark || undefined,
                    customerGameId: String(values.customerGameId || '').trim() || undefined,
                    progresses: progresses || undefined,
                };

                if (isHourly) {
                    const opt = String(values.deductMinutesOption || '');
                    const startAt = getHourlyStartAt(currentDispatch);
                    const totalMinutes = Math.max(0, dayjs().diff(startAt, 'minute'));
                    let deductMinutesValue = 0;

                    if (/^M\d+$/.test(opt)) {
                        deductMinutesValue = Number(opt.slice(1)) || 0;
                    } else if (opt === 'CUSTOM') {
                        deductMinutesValue = Math.max(0, Math.floor(Number(values.deductMinutesCustom || 0)));
                    } else if (opt === 'ALL') {
                        deductMinutesValue = totalMinutes;
                    }

                    deductMinutesValue = Math.max(0, Math.min(totalMinutes, Math.floor(deductMinutesValue)));
                    const billableMinutes = Math.max(0, totalMinutes - deductMinutesValue);
                    const billableHours = billableMinutes > 0 ? calcHourlyChargeHours(billableMinutes).hours : 0;

                    let deductMinutesEnum: any = undefined;
                    if (/^M(10|20|30|40|50|60)$/.test(opt)) {
                        deductMinutesEnum = opt;
                    }

                    payload.deductMinutes = deductMinutesEnum;
                    payload.deductMinutesValue = deductMinutesValue;
                    payload.billableMinutes = billableMinutes;
                    payload.billableHours = billableHours;
                    payload.progresses = progresses;
                }

                if (modeToRun === 'ARCHIVE') {
                    await archiveDispatch(Number(currentDispatch.id), payload);
                    message.success('已存单');
                } else {
                    await completeDispatch(Number(currentDispatch.id), payload);
                    message.success('已结单');
                }

                setFinishOpen(false);
                await loadDetail();
            } finally {
                setFinishSubmitting(false);
            }
        };

        try {
            const values = await finishForm.validateFields();
            if (!currentDispatch?.id) return;

            if (isGuaranteed && finishMode === 'ARCHIVE') {
                const total = Number(values.totalProgressWan);
                if (!Number.isFinite(total)) {
                    message.error('存单请填写保底进度');
                    return;
                }

                let remaining = 0;
                try {
                    const detail = await getOrderDetail(Number(order?.id));
                    const base = Number(detail?.baseAmountWan ?? 0);
                    const dispatches = Array.isArray(detail?.dispatches) ? detail.dispatches : [];
                    let archivedProgress = 0;
                    for (const d of dispatches) {
                        if (String(d?.status) !== 'ARCHIVED') continue;
                        const parts = Array.isArray(d?.participants) ? d.participants : [];
                        for (const p of parts) archivedProgress += Number(p?.progressBaseWan ?? 0);
                    }
                    remaining = Number.isFinite(base) ? Math.max(0, base - archivedProgress) : 0;
                } catch (e) {
                    remaining = 0;
                }

                if (total >= remaining && remaining > 0) {
                    Modal.confirm({
                        title: '进度已达到/超出剩余保底',
                        content:
                            `你录入的进度为 ${total} 万，已 ≥ 当前剩余保底 ${remaining} 万。\n` +
                            `若继续，将直接结单并走结单逻辑。\n` +
                            `确认继续吗？`,
                        okText: '确认结单',
                        cancelText: '返回修改',
                        onOk: async () => {
                            await runSubmit('COMPLETE', values);
                        },
                    });
                    return;
                }
            }

            await runSubmit(finishMode, values);
        } catch (e: any) {
            if (e?.errorFields) return;
            message.error(e?.response?.data?.message || (finishMode === 'ARCHIVE' ? '存单失败' : '结单失败'));
            setFinishSubmitting(false);
        }
    };


    // ==========================
    // 修复工具：钱包对齐 / 重新结算
    // - 强引导：先“重新结算（不动钱包）”，再“钱包对齐预览”，最后“执行钱包对齐”
    // - 结果不再直接 dump JSON；尽可能用“普通客服能读懂”的方式呈现
    // ==========================
    const fmtMoney = (n: any) => {
        const x = Number(n);
        if (!Number.isFinite(x)) return '-';
        return `¥${x.toFixed(2)}`;
    };

    const fmtWan = (n: any) => {
        const x = Number(n);
        if (!Number.isFinite(x)) return '-';
        // 进度字段是“万”整数为主，这里保持原样展示（若你后端是 Decimal，也不影响）
        return String(x);
    };

    const openTools = () => {
        setToolsRemark('');
        setToolsResult(null);

        // ✅ 重置流程
        setToolsStep('INIT');
        setRecalcResult(null);
        setWalletPreview(null);
        setWalletApplyResult(null);
        setToolsRenewalAction('KEEP');
        setToolsInvalidateRenewal(false);
        setToolsRenewalInvalidateReason('');
        setToolsRenewalAttributionType(renewalAttributionType === 'DESIGNATED' ? 'DESIGNATED' : 'RENEWAL');
        setToolsRenewalUserIds(
            Array.isArray(renewalGroup?.memberUserIds)
                ? renewalGroup.memberUserIds.map((id: any) => Number(id)).filter((id: number) => id > 0)
                : [],
        );
        setPlayerEvalRows(buildConfirmPlayerEvalRowsFromOrder(order));
        const storedEvaluations = Array.isArray(order?.playerEvaluations) ? order.playerEvaluations : [];
        const firstBadEval = storedEvaluations.find((item: any) => Number(item?.score ?? 0) <= 2 && Boolean(item?.afterSaleHandled));
        const firstGoodEval = storedEvaluations.find((item: any) => Number(item?.score ?? 0) >= 4);
        setOrderAfterSale({
            enabled: Boolean(firstBadEval?.afterSaleHandled),
            action: firstBadEval?.afterSaleAction || undefined,
            responsibleUserIds: Array.isArray(firstBadEval?.responsibleUserIds)
                ? firstBadEval.responsibleUserIds.map((x: any) => Number(x)).filter((n: number) => Number.isFinite(n) && n > 0)
                : [],
        });
        setOrderTip({
            enabled: Array.isArray(firstGoodEval?.tippedUserIds) && firstGoodEval.tippedUserIds.length > 0,
            tippedUserIds: Array.isArray(firstGoodEval?.tippedUserIds)
                ? firstGoodEval.tippedUserIds.map((x: any) => Number(x)).filter((n: number) => Number.isFinite(n) && n > 0)
                : [],
        });
        initRecalcModePlayAlloc()
        setRecalcBasis(isHourly && !order?.customerUserId && !order?.isGifted ? 'SETTLEMENT_BASE_AMOUNT' : 'MANUAL');
        setRecalcSettlementBaseAmount(getOrderSettlementBasisAmount(order, 'SETTLEMENT_BASE_AMOUNT'));
        setToolsOpen(true);

    };

    const initRecalcModePlayAlloc = () => {
        if (!isModePlay) {
            setRecalcModePlayAlloc(null);
            return;
        }

        const alloc = buildModePlayAllocState(order); // 你之前用于确认结单的构建函数
        // ✅ 默认按轮均分（你已做过 seedModePlayEqualByRound）
        if (alloc.need) {
            alloc.rows = seedModePlayEqualByRound(alloc.rows, Number(order?.paidAmount ?? 0));
        }
        setRecalcModePlayAlloc(alloc);
    };


    const renderRecalcResult = (res: any) => {
        if (!res) return null;

        const vm = res?.plan && res?.plan?.rounds ? res.plan : res; // ✅ 如果 plan 里有 rounds，就用 plan
        const rounds = Array.isArray(vm?.rounds) ? vm.rounds : [];
        const columns = Array.isArray(vm?.columns) ? vm.columns : [];
        const summary = vm?.summary;

        // 兼容：如果还是旧结构，走你原来的逻辑（不删，兜底）
        if (!rounds.length || !columns.length) {
            return (
                <Card size="small" title="① 重新结算结果" style={{borderRadius: 14}}>
                    <Typography.Text type="secondary">
                        返回结构不是新视图模型（可开启调试模式查看原始数据）。
                    </Typography.Text>
                </Card>
            );
        }

        const orderIdText = res?.orderId ?? order?.id ?? '-';
        const income = summary?.income ?? res?.orderSummary?.paidAmount;
        const payout = summary?.payout ?? 0;
        const penaltyIncome = summary?.penaltyIncome ?? 0;
        const platformNet = summary?.platformNet ?? (
            Number.isFinite(Number(income)) ? (Number(income) - payout + penaltyIncome) : undefined
        );

        const deltaTag = (n: any) => {
            const v = Number(n);
            if (!Number.isFinite(v) || v === 0) return <Tag style={{borderRadius: 999}}>0</Tag>;
            return (
                <Tag color={v > 0 ? 'green' : 'red'} style={{borderRadius: 999}}>
                    {v > 0 ? '+' : ''}{fmtMoney(v)}
                </Tag>
            );
        };

        // ✅ 行内单元格：同一行展示多个 settlementType（缺失 => —）
        const renderCell = (cell: any) => {
            if (!cell) return <Typography.Text type="secondary">—</Typography.Text>;

            const p = cell.preview || {};
            return (
                <Space direction="vertical" size={2}>
                    <span>{fmtMoney(p.oldFinal)} → {fmtMoney(p.expectedFinal)}</span>
                    <span>{deltaTag(p.deltaFinal)}</span>
                    {cell.note ? (
                        <Typography.Text type="secondary" style={{fontSize: 12}}>
                            {cell.note}
                        </Typography.Text>
                    ) : null}
                </Space>
            );
        };

        // ✅ 动态列：全单统一 settlementType 列（A），每列一个 cell
        const tableColumns: any[] = [
            {
                title: '参与人',
                dataIndex: 'user',
                width: 110,
                fixed: isMobile ? undefined : 'left',
                render: (_: any, r: any) => r?.user?.name ?? `#${r?.userId}`,
            },
            ...columns.map((c: any) => {
                const t = String(c?.settlementType || '');
                return {
                    title: t,
                    dataIndex: ['cellsByType', t],
                    width: 220,
                    render: (cell: any) => renderCell(cell),
                };
            }),
            {
                title: '本行小计',
                width: 160,
                render: (_: any, r: any) => (
                    <Space direction="vertical" size={2}>
                        <span>支出：{fmtMoney(r?.rowSummary?.payout ?? 0)}</span>
                        <span>炸单贡献：{fmtMoney(r?.rowSummary?.penaltyIncome ?? 0)}</span>
                        <span>
            净额：{deltaTag(r?.rowSummary?.net ?? 0)}
          </span>
                    </Space>
                ),
            },
        ];

        return (
            <Space direction="vertical" size={10} style={{width: '100%'}}>
                {/* ✅ 图三：总览（融入同一视图顶部） */}
                <Card size="small" title="① 重新核算结果（预览）" style={{borderRadius: 14}}>
                    <Space direction="vertical" size={8} style={{width: '100%'}}>
                        <Descriptions bordered size="small" column={isMobile ? 1 : 4}>
                            <Descriptions.Item label="订单ID">{orderIdText}</Descriptions.Item>
                            <Descriptions.Item
                                label="订单收入">{income !== undefined ? fmtMoney(income) : '-'}</Descriptions.Item>
                            <Descriptions.Item label="订单成本(总支出)">{fmtMoney(payout)}</Descriptions.Item>
                            <Descriptions.Item label="炸单贡献收益">{fmtMoney(penaltyIncome)}</Descriptions.Item>
                        </Descriptions>

                        <div>
                            平台净额：
                            <Tag
                                color={
                                    platformNet === undefined ? 'default' : Number(platformNet) >= 0 ? 'green' : 'red'
                                }
                                style={{borderRadius: 999, marginLeft: 6}}
                            >
                                {platformNet === undefined ? '-' : fmtMoney(platformNet)}
                            </Tag>
                        </div>

                        <Typography.Text type="secondary" style={{fontSize: 12}}>
                            说明：负数收益统一视为“炸单贡献收益”（不再依赖 settlementType）。
                        </Typography.Text>
                    </Space>
                </Card>

                {/* ✅ 图二骨架：轮次分组，每轮一个表；单元格就是图一细节 */}
                <Collapse
                    defaultActiveKey={[]}
                    items={rounds.map((rd: any) => {
                        const title = `第${rd?.dispatchRound ?? '-'}轮（${String(rd?.dispatchStatus ?? '-')}，派单ID:${rd?.dispatchId ?? '-'}）`;
                        const rs = rd?.roundSummary || {};
                        return {
                            key: String(rd?.dispatchId ?? rd?.dispatchRound ?? Math.random()),
                            label: (
                                <Space wrap>
                                    <span>{title}</span>
                                    <Tag style={{borderRadius: 999}}>支出：{fmtMoney(rs.payout ?? 0)}</Tag>
                                    <Tag style={{borderRadius: 999}}>炸单贡献：{fmtMoney(rs.penaltyIncome ?? 0)}</Tag>
                                    <Tag style={{borderRadius: 999}}>净额：{fmtMoney(rs.net ?? 0)}</Tag>
                                </Space>
                            ),
                            children: (
                                <Table
                                    size="small"
                                    rowKey={(r: any) => String(r?.userId)}
                                    pagination={false}
                                    scroll={{x: true}}
                                    dataSource={Array.isArray(rd?.rows) ? rd.rows : []}
                                    columns={tableColumns}
                                />
                            ),
                        };
                    })}
                />
            </Space>
        );
    };

    const buildModePlayRoundRowsFromOrder = (order: any) => {
        const dispatches = Array.isArray(order?.dispatches) ? order.dispatches : [];
        // 只取参与结算/重算的轮次（你后端也是 COMPLETED+ARCHIVED）
        const inStatuses = ['COMPLETED', 'ARCHIVED'];
        const list = dispatches
            .filter((d: any) => inStatuses.includes(String(d?.status)))
            .sort((a: any, b: any) => (Number(a?.round ?? 0) - Number(b?.round ?? 0)));

        return list.map((d: any) => {
            const active = getSettlementParticipants(d);
            const names = active.map((p: any) => p?.user?.name).filter(Boolean);

            return {
                key: String(d.id),
                dispatchId: Number(d.id),
                round: Number(d.round ?? 0),
                participantCount: active.length,
                participantNames: names,
                income: 0, // 默认 0，need=false 时会被均分覆盖
            };
        }).filter((row: any) => row.participantCount > 0);
    };

    const buildConfirmPlayerEvalRowsFromOrder = (detail: any): PlayerEvalRow[] => {
        const dispatches = Array.isArray(detail?.dispatches) ? detail.dispatches : [];
        const storedEvaluations = Array.isArray(detail?.playerEvaluations) ? detail.playerEvaluations : [];
        const evalMap = new Map<string, any>();
        storedEvaluations.forEach((item: any) => {
            const key = `${Number(item?.dispatchId ?? 0)}_${Number(item?.playerUserId ?? 0)}`;
            evalMap.set(key, item);
        });
        const inStatuses = ['COMPLETED', 'ARCHIVED'];
        const list = dispatches
            .filter((d: any) => inStatuses.includes(String(d?.status)))
            .sort((a: any, b: any) => (Number(a?.round ?? 0) - Number(b?.round ?? 0)));

        return list.map((d: any) => {
            const active = getSettlementParticipants(d);
            const participantIds = active.map((p: any) => Number(p?.userId)).filter((n: number) => Number.isFinite(n) && n > 0);
            const participantNames = active.map((p: any) => p?.user?.name || `#${p?.userId ?? ''}`);
            const firstStored = participantIds
                .map((playerUserId: number) => evalMap.get(`${Number(d.id)}_${Number(playerUserId)}`))
                .find(Boolean);

            return {
                key: String(d.id),
                dispatchId: Number(d.id),
                round: Number(d?.round ?? 0),
                participantIds,
                participantNames,
                score: Number(firstStored?.score ?? 5),
                tipEnabled: Array.isArray(firstStored?.tippedUserIds) && firstStored.tippedUserIds.length > 0,
                tippedUserIds: Array.isArray(firstStored?.tippedUserIds)
                    ? firstStored.tippedUserIds.map((x: any) => Number(x)).filter((n: number) => Number.isFinite(n) && n > 0)
                    : [],
            };
        });
    };

    const getSettlementParticipants = (d: any) => {
        const parts = Array.isArray(d?.participants) ? d.participants : [];
        const finalized = ['COMPLETED', 'ARCHIVED'].includes(String(d?.status));
        return parts.filter((p: any) => {
            const userId = Number(p?.userId ?? 0);
            if (!Number.isFinite(userId) || userId <= 0) return false;
            if (p?.rejectedAt) return false;
            return finalized ? Boolean(p?.acceptedAt) : Boolean(p?.isActive);
        });
    };

    const patchPlayerEvalRow = (key: string, patch: Partial<PlayerEvalRow>) => {
        setPlayerEvalRows((prev) => prev.map((row) => (row.key === key ? {...row, ...patch} : row)));
    };

    const buildExpandedPlayerEvaluations = (rows: PlayerEvalRow[]) => {
        return rows.flatMap((row) => {
            const isBad = row.score <= 2;
            const isGood = row.score >= 4;
            return row.participantIds.map((playerUserId) => ({
                dispatchId: row.dispatchId,
                playerUserId,
                score: row.score,
                ratingLabel: isGood ? 'GOOD' : row.score === 3 ? 'MEDIUM' : 'BAD',
                afterSaleHandled: isBad ? Boolean(orderAfterSale.enabled) : false,
                afterSaleAction: isBad && orderAfterSale.enabled ? (orderAfterSale.action || undefined) : undefined,
                responsibleUserIds: isBad && orderAfterSale.enabled ? orderAfterSale.responsibleUserIds : [],
                tippedUserIds: orderTip.enabled ? orderTip.tippedUserIds : [],
            }));
        });
    };

    const runRecalcPreview = async () => {
        if (!order?.id) return;

        // ✅ 口径：可手动修改重算结算金额；不填则按订单当前结算金额/实付兜底
        const repairSettlementBaseAmount = toNum(
            recalcBasis === 'MANUAL' ? recalcSettlementBaseAmount ?? getOrderSettlementBasisAmount(order) : getOrderSettlementBasisAmount(order, recalcBasis),
        );

        // ✅ 玩法单：重算必须携带每轮金额（无论 need 与否）
        let modePlayAllocList: any[] | undefined = undefined;

        if (isModePlay) {
            // 兜底：必须有“轮次 rows”（因为后端按轮循环）
            const rows = (Array.isArray(recalcModePlayAlloc?.rows) && recalcModePlayAlloc.rows.length > 0)
                ? (recalcModePlayAlloc.rows as any[])
                : buildModePlayRoundRowsFromOrder(order);

            if (!Array.isArray(rows) || rows.length === 0) {
                message.warning('玩法单重算未找到可用的派单轮次（需要 COMPLETED/ARCHIVED 轮次）');
                return;
            }

            if (recalcModePlayAlloc?.need) {
                // ✅ need=true：必须人工输入并校验
                const v = validateModePlayAlloc(rows as any, repairSettlementBaseAmount);
                if (!v.ok) {
                    message.warning(v.err || '玩法单分轮收入校验未通过');
                    return;
                }
                modePlayAllocList = rows.map((r: any) => ({
                    dispatchId: Number(r.dispatchId),
                    income: toNum(r.income ?? 0),
                }));
            } else {
                // ✅ need=false：自动按轮次均分 paidBase（最后一轮吃尾差）
                const n = rows.length;
                const totalCents = Math.round(repairSettlementBaseAmount * 100);
                const base = Math.floor(totalCents / n);
                const remainder = totalCents - base * n;

                modePlayAllocList = rows.map((r: any, idx: number) => {
                    const cents = base + (idx === n - 1 ? remainder : 0);
                    return {
                        dispatchId: Number(r.dispatchId),
                        income: cents / 100,
                    };
                });

                // ✅ 把 UI 也同步成默认均分（避免预览结果和表格展示不一致）
                setRecalcModePlayAlloc((prev: any) => {
                    if (!prev) return prev;
                    return {
                        ...prev,
                        rows: (prev.rows || []).map((r: any, idx: number) => ({
                            ...r,
                            income: modePlayAllocList![idx]?.income ?? toNum(r.income ?? 0),
                        })),
                    };
                });
            }
        }

        try {
            setToolsLoading(true);

            // 清理旧结果，避免误读
            setRepairPreview(null);
            setRecalcResult(null);
            setToolsResult(null);

            const res = await recalculateOrderSettlements({
                id: Number(order.id),
                reason: toolsRemark || undefined,
                scope: 'COMPLETED_AND_ARCHIVED',
                dryRun: true,
                applyRepair: false,
                ...(recalcBasis === 'MANUAL'
                    ? { settlementBaseAmount: repairSettlementBaseAmount }
                    : { settlementBaseMode: recalcBasis }),

                ...(isModePlay ? { modePlayAllocList } : {}),
                renewalAttributionAction: toolsRenewalAction,
                renewalAttributionType: toolsRenewalAttributionType,
                renewalAttributionUserIds: toolsRenewalAction === 'ADJUST' ? toolsRenewalUserIds : [],
            } as any);

            setRepairPreview(res);
            setRecalcResult(res);
            setToolsResult(res);
            setToolsStep('PREVIEWED');

            message.success('已生成修复预览，请核对后再确认应用');
        } finally {
            setToolsLoading(false);
        }
    };



    const runRecalcApply = async () => {
        if (!order?.id) return;

        // ✅ 防呆：必须先预览（你当前是看 repairPreview）
        if (!repairPreview) {
            message.warning('请先执行“修复预览”，确认无误后再点击“确认应用”');
            return;
        }

        // ✅ 口径：可手动修改重算结算金额；不填则按订单当前结算金额/实付兜底
        const repairSettlementBaseAmount = toNum(
            recalcBasis === 'MANUAL' ? recalcSettlementBaseAmount ?? getOrderSettlementBasisAmount(order) : getOrderSettlementBasisAmount(order, recalcBasis),
        );

        // ✅ 玩法单：应用时也携带每轮金额（无论 need 与否）
        let modePlayAllocList: any[] | undefined = undefined;

        if (isModePlay) {
            const rows = (Array.isArray(recalcModePlayAlloc?.rows) && recalcModePlayAlloc.rows.length > 0)
                ? (recalcModePlayAlloc.rows as any[])
                : buildModePlayRoundRowsFromOrder(order);

            if (!Array.isArray(rows) || rows.length === 0) {
                message.warning('玩法单重算未找到可用的派单轮次（需要 COMPLETED/ARCHIVED 轮次）');
                return;
            }

            if (recalcModePlayAlloc?.need) {
                const v = validateModePlayAlloc(rows as any, repairSettlementBaseAmount);
                if (!v.ok) {
                    message.warning(v.err || '玩法单分轮收入校验未通过');
                    return;
                }
                modePlayAllocList = rows.map((r: any) => ({
                    dispatchId: Number(r.dispatchId),
                    income: toNum(r.income ?? 0),
                }));
            } else {
                // need=false：自动按轮次均分 paidBase（最后一轮吃尾差）
                const n = rows.length;
                const totalCents = Math.round(repairSettlementBaseAmount * 100);
                const base = Math.floor(totalCents / n);
                const remainder = totalCents - base * n;

                modePlayAllocList = rows.map((r: any, idx: number) => {
                    const cents = base + (idx === n - 1 ? remainder : 0);
                    return {
                        dispatchId: Number(r.dispatchId),
                        income: cents / 100,
                    };
                });
            }
        }

        try {
            setToolsLoading(true);
            setToolsResult(null);

            if (toolsRenewalAction === 'INVALIDATE' && !toolsRenewalInvalidateReason.trim()) {
                message.warning('请填写分红归因置无效原因');
                return;
            }
            if (toolsRenewalAction === 'ADJUST' && !toolsRenewalUserIds.length) {
                message.warning('请选择新的分红归因人员');
                return;
            }
            if (toolsRenewalAction === 'ADJUST' && !toolsRenewalInvalidateReason.trim()) {
                message.warning('请填写分红归因调整原因');
                return;
            }

            const res = await recalculateOrderSettlements({
                id: Number(order.id),
                reason: toolsRemark || undefined,
                applyRepair: true,
                dryRun: false,
                scope: 'COMPLETED_AND_ARCHIVED',
                ...(recalcBasis === 'MANUAL'
                    ? { settlementBaseAmount: repairSettlementBaseAmount }
                    : { settlementBaseMode: recalcBasis }),

                ...(isModePlay ? { modePlayAllocList } : {}),
                renewalAttributionAction: toolsRenewalAction,
                renewalAttributionType: toolsRenewalAttributionType,
                renewalAttributionUserIds: toolsRenewalAction === 'ADJUST' ? toolsRenewalUserIds : [],
                renewalAttributionReason: toolsRenewalAction === 'ADJUST' ? toolsRenewalInvalidateReason.trim() : undefined,
                invalidateRenewal: toolsRenewalAction === 'INVALIDATE',
                renewalInvalidateReason: toolsRenewalAction === 'INVALIDATE' ? toolsRenewalInvalidateReason.trim() : undefined,
            } as any);

            setToolsResult(res);
            setToolsStep('APPLIED');

            message.success('已确认应用：已重建结算&钱包流水');

            // ✅ 清空预览，避免重复点击误用旧预览
            setRepairPreview(null);

            // 可选：应用后刷新详情
            // await reloadOrderDetail();
        } finally {
            setToolsLoading(false);
        }
    };



    const toNum = (v: any) => {
        const n = Number(v);
        return Number.isFinite(n) ? n : 0;
    };

    const getOrderSettlementBasisAmount = (
        detail: any,
        mode: 'PAID_AMOUNT' | 'SETTLEMENT_BASE_AMOUNT' = 'SETTLEMENT_BASE_AMOUNT',
    ) => {
        const cashAmount = toNum(detail?.isGifted !== true ? detail?.paidAmount : detail?.receivableAmount);
        const settlementBaseAmount = (() => {
            const explicit = toNum(detail?.settlementBaseAmount);
            if (explicit > 0) return explicit;
            const paid = toNum(detail?.paidAmount);
            if (paid > 0) return paid;
            const receivable = toNum(detail?.receivableAmount);
            if (receivable > 0) return receivable;
            const original = toNum(detail?.originalAmount);
            if (original > 0) return original;
            return 0;
        })();
        return mode === 'PAID_AMOUNT' ? cashAmount : settlementBaseAmount;
    };

    const getRecalcReceivedAmount = () => {
        const refunded = (Array.isArray(order?.refunds) ? order.refunds : [])
            .filter((item: any) => ['SUCCESS', 'MANUAL_REQUIRED'].includes(item.status))
            .reduce((total: number, item: any) => total + toNum(item.amount), 0);
        return Math.max(0, getOrderSettlementBasisAmount(order, 'PAID_AMOUNT') - refunded);
    };

    const getDispatchParticipantIds = (d: any): number[] => {
        // 注意：ARCHIVED 轮参与者 isActive 可能 false，这里不要按 isActive 过滤
        const parts = Array.isArray(d?.participants) ? d.participants : [];
        const ids = parts
            .map((p: any) => Number(p?.userId))
            .filter((n: number) => Number.isFinite(n) && n > 0);
        return (Array.from(new Set<number>(ids)) as number[]).sort((a, b) => a - b);
    };

    const getParticipantDisplayName = (p: any): string => {
        return (
            p?.name ||
            p?.user?.name ||
            `UID:${p?.id ?? ''}`
        );
    };

    const buildModePlayAllocState = (detail: any): ModePlayAllocState => {
        const dispatches = Array.isArray(detail?.dispatches) ? detail.dispatches : [];
        // 只取“确实有参与者”的轮次（避免空轮影响判断）
        const used = dispatches
            .map((d: any, idx: number) => {
                const parts = getSettlementParticipants(d);

                const pids = parts
                    .map((p: any) => Number(p?.userId))
                    .filter((n: number) => Number.isFinite(n) && n > 0);

                const uniqueIds = (Array.from(new Set<number>(pids)) as number[]).sort((a, b) => a - b);

                const names = parts
                    .filter((p: any) => uniqueIds.includes(Number(p?.userId)))
                    .map(getParticipantDisplayName);

                return {
                    d,
                    idx,
                    pids: uniqueIds,
                    names,
                };
            })
            .filter((x: any) => x.pids.length > 0);


        if (used.length <= 1) {
            return {need: false, rows: []};
        }

        const sig0 = used[0].pids.join(',');
        const allSame = used.every((x: any) => x.pids.join(',') === sig0);

        if (allSame) {
            return {need: false, rows: []};
        }

        // need=true：按派单轮生成输入行
        let rows: ModePlayRoundRow[] = used.map((x: any, i: number) => ({
            key: String(x?.d?.id ?? i),
            dispatchId: Number(x?.d?.id),
            round: Number(x?.d?.round ?? (i + 1)),
            participantIds: x.pids,
            participantNames: x.names,
            participantCount: x.pids.length,
            income: 0,
        }));

        // ✅ 默认：按轮次均分结算基数
        rows = seedModePlayEqualByRound(rows, getOrderSettlementBasisAmount(detail, 'SETTLEMENT_BASE_AMOUNT'));

        return {need: true, rows};
    };


    // ==========================
    // 客服确认结单（两段式结单第二步）
    // ==========================
    const openConfirmComplete = () => {
        setConfirmCompleteRemark('');
        const reservedHourlyOrder = order?.balanceSettlementMode === 'RESERVE_CAPTURE' && isHourly;
        setConfirmCompleteSettlementBaseMode(reservedHourlyOrder || netHourly ? 'PAID_AMOUNT' : 'SETTLEMENT_BASE_AMOUNT');
        const dispatchHours = (Array.isArray(order?.dispatches) ? order.dispatches : [])
            .reduce((sum: number, item: any) => sum + Number(item?.billableHours || 0), 0);
        const storedFinalHours = Number(order?.orderQuantity || 0);
        setConfirmActualHours(
            order?.balanceReservationStatus !== 'HELD' && storedFinalHours > 0
                ? storedFinalHours
                : dispatchHours > 0
                    ? dispatchHours
                    : Math.max(0.5, storedFinalHours || 0.5),
        );
        setBalancePricingPreview(null);

        // ✅ 玩法单：在打开弹窗前一次性初始化分轮表格
        if (isModePlay) {
            const alloc = buildModePlayAllocState(order);
            setModePlayAlloc(alloc);
        } else {
            setModePlayAlloc(null);
        }

        setPlayerEvalRows(buildConfirmPlayerEvalRowsFromOrder(order));
        const storedEvaluations = Array.isArray(order?.playerEvaluations) ? order.playerEvaluations : [];
        const firstBadEval = storedEvaluations.find((item: any) => Number(item?.score ?? 0) <= 2 && Boolean(item?.afterSaleHandled));
        const firstGoodEval = storedEvaluations.find((item: any) => Number(item?.score ?? 0) >= 4);
        setOrderAfterSale({
            enabled: Boolean(firstBadEval?.afterSaleHandled),
            action: firstBadEval?.afterSaleAction || undefined,
            responsibleUserIds: Array.isArray(firstBadEval?.responsibleUserIds)
                ? firstBadEval.responsibleUserIds.map((x: any) => Number(x)).filter((n: number) => Number.isFinite(n) && n > 0)
                : [],
        });
        setOrderTip({
            enabled: Array.isArray(firstGoodEval?.tippedUserIds) && firstGoodEval.tippedUserIds.length > 0,
            tippedUserIds: Array.isArray(firstGoodEval?.tippedUserIds)
                ? firstGoodEval.tippedUserIds.map((x: any) => Number(x)).filter((n: number) => Number.isFinite(n) && n > 0)
                : [],
        });

        setConfirmCompleteOpen(true);
    };


    const buildModePlayAllocList = (params: {
        isModePlay: boolean;
        paidAmount: number;
        allocState: any; // modePlayAlloc 或 recalcModePlayAlloc
    }) => {
        const { isModePlay, paidAmount, allocState } = params;
        if (!isModePlay) return undefined;

        const rows = (allocState?.rows ?? []) as any[];
        if (!Array.isArray(rows) || rows.length === 0) {
            return null; // 用于上层提示阻断
        }

        // need=true：用表格输入
        if (allocState?.need) {
            return rows.map((r) => ({
                dispatchId: Number(r.dispatchId),
                income: Number(r.income ?? 0),
            }));
        }

        // need=false：按轮次均分 paidAmount（最后一轮吃尾差）
        const n = rows.length;
        const totalCents = Math.round(Number(paidAmount ?? 0) * 100);
        const base = Math.floor(totalCents / n);
        const remainder = totalCents - base * n;

        return rows.map((r, idx) => {
            const cents = base + (idx === n - 1 ? remainder : 0);
            return {
                dispatchId: Number(r.dispatchId),
                income: cents / 100,
            };
        });
    };

    const submitConfirmComplete = async () => {
        if (!order?.id) return;

        // ✅ 口径拆分：
        // - cashAmount：真实实收
        // - basisAmount：本单结算金额（可选按结算金额 / 实收金额）
        const reservedBalanceOrder = order?.balanceSettlementMode === 'RESERVE_CAPTURE';
        const reservedHourlyOrder = reservedBalanceOrder && isHourly;
        const cashAmount = reservedHourlyOrder
            ? Number(balancePricingPreview?.finalPayableAmount ?? order?.paidAmount ?? 0)
            : getOrderSettlementBasisAmount(order, 'PAID_AMOUNT');
        const basisAmount = reservedHourlyOrder
            ? cashAmount
            : getOrderSettlementBasisAmount(order, confirmCompleteSettlementBaseMode);

        try {
            setConfirmCompleteLoading(true);

            // ✅ 玩法单：无论 need 与否，都必须传 modePlayAllocList（按派单轮次）
            let modePlayAllocList: any[] | undefined = undefined;

            if (isModePlay) {
                // ✅ rows 兜底：优先用弹窗 state，没有就从 order.dispatches 现算
                const rows =
                    (Array.isArray(modePlayAlloc?.rows) && modePlayAlloc.rows.length > 0)
                        ? (modePlayAlloc.rows as any[])
                        : buildModePlayRoundRowsFromOrder(order);

                if (!Array.isArray(rows) || rows.length === 0) {
                    message.warning('玩法单结单未找到可用派单轮次（需要 COMPLETED/ARCHIVED 轮次）');
                    return;
                }

                if (modePlayAlloc?.need === true) {
                    // ✅ need=true：必须人工分配 + 校验
                    const v = validateModePlayAlloc(rows as any, basisAmount);
                    if (!v.ok) {
                        message.warning(v.err || '请先完成玩法单分配校验');
                        return;
                    }
                    modePlayAllocList = rows.map((r: any) => ({
                        dispatchId: Number(r.dispatchId),
                        income: toNum(r.income ?? 0),
                    }));
                } else {
                    // ✅ need=false 或 need 未初始化：默认按轮次均分收益基数（最后一轮吃尾差）
                    const n = rows.length;
                    const totalCents = Math.round(basisAmount * 100);
                    const base = Math.floor(totalCents / n);
                    const remainder = totalCents - base * n;

                    modePlayAllocList = rows.map((r: any, idx: number) => {
                        const cents = base + (idx === n - 1 ? remainder : 0);
                        return {
                            dispatchId: Number(r.dispatchId),
                            income: cents / 100,
                        };
                    });
                }
            }

            if (renewalGroupPending && confirmRenewalInvalid && !confirmRenewalInvalidReason.trim()) {
                message.warning('请填写分红归因置无效原因');
                return;
            }

            const payload: any = {
                id: Number(order.id),
                remark: confirmCompleteRemark || undefined,
                paidAmount: cashAmount,
                ...(reservedHourlyOrder ? {actualHours: confirmActualHours} : {}),
                confirmPaid: true,
            };

            if (renewalGroupPending) {
                payload.renewalAction = confirmRenewalInvalid ? 'INVALIDATE' : 'SETTLE';
                payload.invalidateRenewal = confirmRenewalInvalid;
                payload.renewalInvalidateReason = confirmRenewalInvalid ? confirmRenewalInvalidReason.trim() : undefined;
            }

            if (isModePlay) payload.modePlayAllocList = modePlayAllocList;
            payload.settlementBaseMode = confirmCompleteSettlementBaseMode;

            const confirmResult: any = await confirmCompleteOrder(payload);
            const settlementAmountChanged = reservedHourlyOrder && (
                Math.abs(Number(balancePricingPreview?.differenceAmount || 0)) >= 0.01
                || Boolean(confirmResult?.receiptRefreshRequired)
            );
            const supplementedAmount = Number(confirmResult?.memberBalanceSupplementAmount || 0);
            message.success(supplementedAmount > 0
                ? `已补收 ¥${supplementedAmount.toFixed(2)} 并确认结单`
                : settlementAmountChanged ? '已确认结单，结算金额已更新' : '已确认结单');
            setConfirmCompleteOpen(false);
            setConfirmRenewalInvalid(false);
            setConfirmRenewalInvalidReason('');
            const refreshedOrder = await loadDetail();
            if (settlementAmountChanged) {
                message.info(refreshedOrder?.customerUserId
                    ? '结算信息已变化，会员端电子小票已自动更新'
                    : '结算信息已变化，请将新小票同步给客户');
            }
            if (settlementAmountChanged && canUseReceipt && refreshedOrder && !refreshedOrder?.customerUserId) {
                await openReceipt('customer', refreshedOrder);
            }
        } catch (e: any) {
            message.error(e?.response?.data?.message || '确认结单失败');
        } finally {
            setConfirmCompleteLoading(false);
        }
    };




    const submitRefund = async () => {
        try {
            const amount = Number(refundAmount || 0);
            if (!(amount > 0) || amount > refundMaxAmount) {
                message.warning(`退款金额必须大于0且不超过 ¥${refundMaxAmount.toFixed(2)}`);
                return;
            }
            const isPartialRefund = amount < refundMaxAmount - 0.009;
            if (isPartialRefund && typeof refundStaffLiable !== 'boolean') {
                message.warning('部分退款必须明确选择打手有责或无责');
                return;
            }
            const liableUserIdsForSubmit = refundStaffLiable ? refundRequiredLiableUserIds : [];
            if (refundStaffLiable && liableUserIdsForSubmit.length === 0) {
                message.warning('请至少选择一名有责打手');
                return;
            }
            if (refundHasCompensation && !(Number(refundCompensationAmount || 0) > 0)) {
                message.warning('请输入大于 0 的赔付金额');
                return;
            }
            if (manualOfflineRefundCompleted && !refundRemark.trim()) {
                message.warning('已线下退款必须填写退款凭证或备注');
                return;
            }
            setRefundLoading(true);
            await refundOrder({
                id: Number(order?.id),
                remark: refundRemark || undefined,
                staffLiable: refundStaffLiable === null ? undefined : refundStaffLiable,
                liableUserIds: refundStaffLiable ? liableUserIdsForSubmit : undefined,
                hasCompensation: refundHasCompensation,
                compensationAmount: refundHasCompensation ? Number(refundCompensationAmount) : undefined,
                refundAmount: amount,
                manualOfflineRefundCompleted,
            });
            message.success(isPartialRefund ? '已登记部分退款，原单保留，按剩余实收结算' : '已登记全额退款');
            setRefundOpen(false);
            await loadDetail();
        } catch (e: any) {
            message.error(e?.response?.data?.message || '退款失败');
        } finally {
            setRefundLoading(false);
        }
    };

    const submitManualRefundConfirmation = async () => {
        if (!pendingManualRefund?.id) {
            message.warning('未找到待人工退款记录，请刷新后重试');
            return;
        }
        if (!manualRefundConfirmRemark.trim()) {
            message.warning('请填写退款凭证或确认备注');
            return;
        }
        try {
            setManualRefundConfirmLoading(true);
            await confirmManualOrderRefund(Number(pendingManualRefund.id), {
                remark: manualRefundConfirmRemark.trim(),
            });
            message.success('已确认线下退款完成，财务退款流水已入账');
            setManualRefundConfirmOpen(false);
            setManualRefundConfirmRemark('');
            await loadDetail();
        } catch (e: any) {
            message.error(e?.response?.data?.message || e?.data?.message || e?.message || '确认退款失败');
        } finally {
            setManualRefundConfirmLoading(false);
        }
    };

    // 创建订单后、复制相关功能模块
    const {initialState} = useModel('@@initialState');
    const currentUser = initialState?.currentUser;
    const displayCustomerGameId = (value = order?.customerGameId) =>
        maskedCustomerGameId(order?.status, currentUser, value);
    const displayCustomerProvidedIdentifier = () => {
        const identifierType = String(order?.customerIdentifierType || 'GAME_ID').toUpperCase();
        if (identifierType === 'ALIAS') {
            return order?.customerOriginalIdentifier || '-';
        }
        return displayCustomerGameId(order?.customerOriginalIdentifier || order?.customerGameId);
    };
    const hasOrderPermission = (key: string) => {
        const permissions = Array.isArray((currentUser as any)?.permissions) ? (currentUser as any).permissions : [];
        const userType = String((currentUser as any)?.userType || '').trim().toUpperCase();
        const roleName = String((currentUser as any)?.role?.name || (currentUser as any)?.Role?.name || (currentUser as any)?.roleName || '').trim().toUpperCase();
        const roleCode = String((currentUser as any)?.role?.code || (currentUser as any)?.Role?.code || (currentUser as any)?.roleCode || (currentUser as any)?.roleKey || '').trim().toUpperCase();
        return userType === 'SUPER_ADMIN' || roleName === 'SUPER_ADMIN' || roleCode === 'SUPER_ADMIN' || permissions.includes(key);
    };
    const canUseReceipt = hasOrderPermission('orders:detail:receipt:button');
    const canMarkPaid = hasOrderPermission('orders:detail:mark-paid:button');
    const canRefund = hasOrderPermission('orders:detail:refund:button');
    const canEditOrder = hasOrderPermission('orders:detail:edit:button');
    const canDispatchOrder = hasOrderPermission('orders:detail:dispatch:button');
    const canUpdatePaid = order?.status !== 'REFUNDED' && hasOrderPermission('orders:detail:update-paid:button');
    const canConfirmComplete = hasOrderPermission('orders:detail:confirm-complete:button');
    const canAdminAccept = hasOrderPermission('orders:detail:admin-accept:button');
    const canArchiveDispatch = hasOrderPermission('orders:detail:archive:button');
    const canCompleteDispatch = hasOrderPermission('orders:detail:complete:button');
    const canRollbackAccepted = hasOrderPermission('orders:detail:rollback-accepted:button');
    const canRollbackArchived = hasOrderPermission('orders:detail:rollback-archived:button');
    const canUpdateParticipants = hasOrderPermission('orders:detail:update-participants:button');
    const canAdjustSettlement = hasOrderPermission('orders:detail:settlement-adjust:button');
    const canFixArchivedProgress = hasOrderPermission('orders:detail:archived-progress-fix:button');
    const canRecalculateSettlements = hasOrderPermission('orders:detail:recalculate-settlements:button');
    const canUseDetailTools = canFixArchivedProgress || canAdjustSettlement || canRecalculateSettlements;
    const isShouqianbaOrder = String(order?.latestPayment?.channel || order?.paymentChannel || '')
        .trim().toUpperCase().startsWith('SHOUQIANBA');
    const canShowManualMarkPaid = canMarkPaid && !isShouqianbaOrder && !order?.isGifted && order?.isPaid === false;
    const canShowRefund = canRefund && order?.isPaid === true && order?.status !== 'REFUNDED';
    const showPaymentCodeInsteadOfReceipt = canUseReceipt && isShouqianbaOrder && order?.isPaid === false;

    const [receiptOpen, setReceiptOpen] = useState(false);
    const [receiptType, setReceiptType] = useState<'customer' | 'staff'>('customer');
    const [receiptTextCustomer, setReceiptTextCustomer] = useState('');
    const [receiptTextStaff, setReceiptTextStaff] = useState('');
    const [receiptImgCustomer, setReceiptImgCustomer] = useState<string | null>(null);
    const [paymentCodeOpen, setPaymentCodeOpen] = useState(false);
    const [paymentCodeLoading, setPaymentCodeLoading] = useState(false);
    const [paymentCode, setPaymentCode] = useState<any>(null);
    const paymentCodeTicketRef = useRef<HTMLDivElement | null>(null);
    const [paymentCodeImage, setPaymentCodeImage] = useState('');

    const openPaymentCode = async (forceRegenerate = false) => {
        const existingCode = order?.latestPayment?.qrCode || order?.latestPayment?.qrCodeContent;
        const existingNotExpired = !order?.latestPayment?.expiresAt || dayjs().isBefore(dayjs(order.latestPayment.expiresAt));
        if (!forceRegenerate && existingCode && existingNotExpired && ['PENDING', 'PROCESSING', 'UNKNOWN'].includes(String(order?.latestPayment?.status || ''))) {
            setPaymentCode({
                orderId: order?.id,
                autoSerial: order?.autoSerial,
                amount: Number(order?.latestPayment?.amount ?? order?.finalPayableAmount ?? order?.paidAmount ?? 0),
                paymentUrl: existingCode,
                qrCodeContent: existingCode,
                expiresAt: order?.latestPayment?.expiresAt,
            });
            setPaymentCodeOpen(true);
            return;
        }
        try {
            setPaymentCodeLoading(true);
            const result: any = await createShouqianbaPaymentRequest({
                orderId: Number(order?.id),
                amount: Number(order?.finalPayableAmount ?? order?.paidAmount ?? order?.receivableAmount ?? 0),
                purpose: 'ORDER',
            });
            setPaymentCode({ ...result, autoSerial: order?.autoSerial });
            setPaymentCodeOpen(true);
            await loadDetail();
        } catch (error: any) {
            message.error(error?.response?.data?.message || error?.message || '付款码生成失败');
        } finally {
            setPaymentCodeLoading(false);
        }
    };

    useEffect(() => {
        if (!paymentCodeOpen || !(paymentCode?.qrCodeContent || paymentCode?.paymentUrl)) {
            setPaymentCodeImage('');
            return;
        }
        let cancelled = false;
        const timer = window.setTimeout(async () => {
            if (!paymentCodeTicketRef.current) return;
            try {
                const canvas = await html2canvas(paymentCodeTicketRef.current, { backgroundColor: '#fff', scale: 2, useCORS: true });
                if (!cancelled) setPaymentCodeImage(canvas.toDataURL('image/png'));
            } catch {
                if (!cancelled) setPaymentCodeImage('');
            }
        }, 120);
        return () => { cancelled = true; window.clearTimeout(timer); };
    }, [paymentCodeOpen, paymentCode, order?.updatedAt]);

    useEffect(() => {
        if (!paymentCodeOpen || !paymentCode?.expiresAt) return undefined;
        setTick(Date.now());
        const timer = window.setInterval(() => setTick(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, [paymentCodeOpen, paymentCode?.expiresAt]);

    const paymentCodeExpiryLabel = paymentCode?.expiresAt
        ? dayjs(paymentCode.expiresAt).format('HH:mm')
        : '';
    const detailPaymentCodeExpired = Boolean(
        paymentCode?.expiresAt && dayjs(tick).isAfter(dayjs(paymentCode.expiresAt)),
    );

    const getParticipantRatingName = (player: any) => {
        const userId = Number(player?.userId ?? player?.user?.id);
        return String(
            player?.user?.staffRating?.name ||
            staffProfiles?.[userId]?.staffRating?.name ||
            '',
        ).trim();
    };

    const renderParticipantIdentity = (player: any) => {
        const u = player?.user || {};
        const name = u?.name || u?.nickname || '未命名';
        const phone = maskPhone(u?.phone);
        const ratingName = getParticipantRatingName(player);

        return (
            <Space size={8} wrap>
                <Typography.Text strong>{`${name}（${phone}）`}</Typography.Text>
                {ratingName ? <Tag color="gold" style={{borderRadius: 999}}>{ratingName}</Tag> : null}
            </Space>
        );
    };

    const copyText = async (text: string) => {
        try {
            await navigator?.clipboard?.writeText?.(text);
            message.success('复制成功');
        } catch (e) {
            console.error(e);
            message.error('复制失败，请检查权限');
        }
    };


    // 从详情数据生成两段文案
    const buildReceiptTextsFromDetail = (detailInput?: any) => {
        const o: any = detailInput || order || {};
        const projectName = o?.project?.name || o?.projectSnapshot?.name || '-';
        const billingModeLocal = String(o?.projectSnapshot?.billingMode ?? o?.project?.billingMode ?? '');
        const isHourlyLocal = billingModeLocal === 'HOURLY';

        const orderNo = String(o?.autoSerial ?? o?.id ?? '-');
        const customerId = maskedCustomerGameId(o?.status, currentUser, o?.customerGameId);
        const csName = o?.dispatcher?.name || maskPhone(o?.dispatcher?.phone) || '客服';

        const formatPlayerLine = (player: any) => {
            const name = player?.user?.name || player?.user?.nickname || maskPhone(player?.user?.phone) || player?.userId || '陪玩';
            const ratingName = getParticipantRatingName(player);
            return ratingName ? `${name}（${ratingName}）` : `${name}`;
        };

        const pickPlayersLines = (detail: any): string[] => {
            const cd = detail?.currentDispatch;
            const cdParts = Array.isArray(cd?.participants) ? cd.participants : [];
            const active = cdParts.filter((p: any) => p?.isActive !== false);

            const fallbackDispatches = Array.isArray(detail?.dispatches) ? detail.dispatches : [];
            const last = fallbackDispatches.length ? fallbackDispatches[fallbackDispatches.length - 1] : null;
            const lastParts = Array.isArray(last?.participants) ? last.participants : [];

            const parts = active.length ? active : lastParts;

            const names: string[] = parts
                .map((p: any) => formatPlayerLine(p))
                .filter((line: string) => Boolean(line));

            return names.length ? names : ['（待派单/待接单）'];
        };

        const playerLines: string[] = pickPlayersLines(o);

        const unitPrice = Number(o?.projectSnapshot?.price ?? o?.project?.price);
        const paid = Number(o?.originalAmount ?? o?.receivableAmount ?? o?.paidAmount);
        const estHours =
            isHourlyLocal && Number.isFinite(unitPrice) && unitPrice > 0 && Number.isFinite(paid) && paid >= 0
                ? paid / unitPrice
                : null;

        const orderTime = o?.orderTime ? dayjs(o.orderTime) : dayjs(o?.createdAt || new Date());
        const endTime = isHourlyLocal && estHours != null ? orderTime.add(estHours, 'hour').add(20, 'minute') : null;

        const originalAmount = Number(o?.originalAmount ?? o?.receivableAmount ?? o?.finalPayableAmount ?? o?.paidAmount ?? 0);
        const discountAmount = Number(o?.discountAmount ?? 0);
        const couponDiscountAmount = Number(o?.couponDiscountAmount ?? 0);
        const memberDiscountAmount = Number(o?.memberDiscountAmount ?? 0);
        const manualAdjustAmount = Number(o?.manualAdjustAmount ?? 0);
        const finalPayableAmount = Number(
            o?.finalPayableAmount ??
            o?.paidAmount ??
            Math.max(0, originalAmount - discountAmount),
        );
        const paidAmount = Number(o?.paidAmount ?? finalPayableAmount ?? 0);
        const orderSourceLabel = String(o?.orderSourceLabel || o?.orderSource || '-');
        const notifyRaw = (() => {
            const raw = o?.latestPayment?.notifyRaw;
            if (typeof raw === 'string') {
                try {
                    return JSON.parse(raw);
                } catch {
                    return {};
                }
            }
            return raw || {};
        })();
        const receiptMeta = (notifyRaw as any)?.receiptMeta || {};
        const isMemberBalancePayment =
            String(o?.paymentChannel || '').trim().toUpperCase() === 'BALANCE' ||
            String(o?.latestPayment?.channel || '').trim().toUpperCase() === 'BALANCE' ||
            receiptMeta?.memberBalanceReserved !== undefined ||
            receiptMeta?.memberBalanceDeducted !== undefined ||
            receiptMeta?.memberBalanceAfter !== undefined;
        const paymentChannelText = isMemberBalancePayment
            ? '会员储值'
            : resolvePaymentChannelLabel(o?.latestPayment?.channel || o?.paymentChannel, o?.paymentChannelLabel);
        const paymentIdentifierLines: string[] = [];
        const paymentNo = String(o?.latestPayment?.paymentNo || '').trim();
        const clientSn = String(o?.latestPayment?.clientSn || '').trim();
        const providerSn = String(o?.latestPayment?.providerSn || '').trim();
        const transactionId = String(o?.latestPayment?.transactionId || '').trim();
        if (paymentNo) paymentIdentifierLines.push(`商户支付单号：${paymentNo}`);
        if (clientSn && clientSn !== paymentNo) paymentIdentifierLines.push(`收钱吧请求号：${clientSn}`);
        if (providerSn) paymentIdentifierLines.push(`收钱吧流水号：${providerSn}`);
        if (transactionId) paymentIdentifierLines.push(`微信支付单号：${transactionId}`);
        const financeLines = [
            `商品小计：¥${Number.isFinite(originalAmount) ? originalAmount.toFixed(2) : '0.00'}`,
        ];
        if (Number.isFinite(manualAdjustAmount) && manualAdjustAmount !== 0) {
            financeLines.push(`人工优惠：${manualAdjustAmount > 0 ? '- ' : '+ '}¥${Math.abs(manualAdjustAmount).toFixed(2)}`);
        }
        if (Number.isFinite(memberDiscountAmount) && memberDiscountAmount > 0) {
            financeLines.push(`会员折扣：- ¥${memberDiscountAmount.toFixed(2)}`);
        }
        if (Number.isFinite(couponDiscountAmount) && couponDiscountAmount > 0) {
            financeLines.push(`优惠券抵扣：- ¥${couponDiscountAmount.toFixed(2)}`);
        }
        financeLines.push(`实付金额：¥${Number.isFinite(paidAmount) ? paidAmount.toFixed(2) : finalPayableAmount.toFixed(2)}`);
        financeLines.push(`支付方式：${paymentChannelText}`);
        financeLines.push(...paymentIdentifierLines);
        if (isMemberBalancePayment) {
            const reservationHeld =
                String(o?.balanceSettlementMode || '') === 'RESERVE_CAPTURE' &&
                String(o?.balanceReservationStatus || '') === 'HELD';
            const balanceAfter = Number(receiptMeta?.memberBalanceAfter);
            if (reservationHeld) {
                const reserved = Number(
                    o?.balanceReservedAmount ?? receiptMeta?.memberBalanceReserved ?? (notifyRaw as any)?.reservedAmount ?? paidAmount ?? 0,
                );
                financeLines.push(`储值预占：¥${Number.isFinite(reserved) ? reserved.toFixed(2) : '0.00'}`);
            } else {
                const deducted = Number(o?.balanceCapturedAmount ?? receiptMeta?.memberBalanceDeducted ?? paidAmount ?? 0);
                financeLines.push(`储值扣除：¥${Number.isFinite(deducted) ? deducted.toFixed(2) : '0.00'}`);
            }
            financeLines.push(`储值余额：${Number.isFinite(balanceAfter) ? `¥${balanceAfter.toFixed(2)}` : '待结算后确认'}`);
        }

        const customerText = [
            `订单编号：${orderNo}`,
            `商品名称：${projectName}`,
            `服务规格：${isHourlyLocal ? `${estHours != null ? estHours.toFixed(2) : '-'} 小时` : '按商品约定'}`,
            `接待人员：${csName}`,
            `服务人员：`,
            ...playerLines.map((line) => `  ${line}`),
            `订单来源：${orderSourceLabel}`,
            ...financeLines,
            isHourlyLocal ? `预计结单时间：${endTime ? endTime.format('YYYY-MM-DD HH:mm') : '-'}` : '',
            `下单时间：${orderTime.format('YYYY-MM-DD HH:mm')}`,
            `预计等待时间：${o?.estimatedWaitTimeText || '5-10分钟'}`,
            ``,
            `温馨提醒：`,
            `消费过程中如遇任何问题，请随时联系本单客服处理～`,
            `订单完结24小时内支持售后，客服为售后唯一渠道；`,
            `请勿相信其他任何人，谨防上当受骗。`,
        ]
            .filter(Boolean)
            .join('\n');

        const staffText = [
            `订单编号：${orderNo}`,
            `客户ID：${customerId}`,
            `服务人员：`,
            ...playerLines.map((line) => `  ${line}`),
            ...financeLines,
            `开单时间：${orderTime.format('YYYY-MM-DD HH:mm')}`,
            `接待人员：${csName}`,
            `实时单，请在 3 分钟内完成对接。`,
        ].join('\n');

        return {customerText, staffText};
    };

    const openReceipt = async (type: 'customer' | 'staff', detailInput?: any) => {
        const receiptOrder = detailInput || order;
        if (receiptOrder?.balanceReservationStatus === 'SUPPLEMENT_PENDING') {
            message.warning('该订单尚有储值补款未完成，暂不能生成最终结算小票');
            return;
        }
        const {customerText, staffText} = buildReceiptTextsFromDetail(receiptOrder);
        setReceiptTextCustomer(customerText);
        setReceiptTextStaff(staffText);
        const claimCode = await getOrderClaimCode(Number(receiptOrder?.id)).catch(() => null);
        const image = await generateReceiptImage('蓝猫爽打 · 萌爪订单', customerText, {
            width: 800,
            theme: {accent: '#f55f8b', accent2: '#5599df'},
            miniappCodeUrl: claimCode?.miniCodeDataUrl,
        });
        setReceiptImgCustomer(image);
        setReceiptType(type);
        setReceiptOpen(true);
    };

    const currentDispatch = order?.currentDispatch;
    const canManualDispatchBeforePaid = useMemo(() => {
        return String(order?.orderSource || '') === 'CUSTOMER_SERVICE_MANUAL' || Boolean(order?.isGifted);
    }, [order]);

    const dispatchDisabledReason = useMemo(() => {
        if (!order) return '订单数据加载中';
        if (forbidEdit) return '当前状态不允许编辑或派单';
        if (order?.status === 'COMPLETED' || order?.status === 'REFUNDED') return '当前订单状态不可派单';
        if (!canManualDispatchBeforePaid && order?.isPaid === false) {
            return '非后台客服或管理自主创建的订单，未收款前不可派单';
        }
        if (!currentDispatch?.id && order?.status !== 'WAIT_ASSIGN') return '当前订单状态不可派单';
        if (currentDispatch?.id) {
            const ds = String(currentDispatch.status);
            if (!['WAIT_ASSIGN', 'WAIT_ACCEPT', 'ARCHIVED'].includes(ds)) {
                return '当前派单状态不可继续派单';
            }
        }
        return '';
    }, [order, forbidEdit, canManualDispatchBeforePaid, currentDispatch]);

    const canDispatch = useMemo(() => {
        return canDispatchOrder && !dispatchDisabledReason;
    }, [canDispatchOrder, dispatchDisabledReason]);

    const canAdminAcceptCurrentDispatch = useMemo(() => {
        return canAdminAccept && String(currentDispatch?.status || '') === 'WAIT_ACCEPT' && Number(currentDispatch?.id || 0) > 0;
    }, [canAdminAccept, currentDispatch]);

    const canRollbackCurrentDispatchToAccepted = useMemo(() => {
        return canRollbackAccepted
            && String(currentDispatch?.status || '') === 'ARCHIVED'
            && String(order?.status || '') === 'ARCHIVED'
            && Number(currentDispatch?.id || 0) > 0;
    }, [canRollbackAccepted, currentDispatch, order]);

    const canRollbackCurrentDispatchToArchived = useMemo(() => {
        return canRollbackArchived
            && String(currentDispatch?.status || '') === 'COMPLETED'
            && String(order?.status || '') === 'COMPLETED_PENDING_CONFIRM'
            && Number(currentDispatch?.id || 0) > 0;
    }, [canRollbackArchived, currentDispatch, order]);

    const currentDispatchHasEffectiveParticipants = useMemo(() => {
        const participants = Array.isArray(currentDispatch?.participants) ? currentDispatch.participants : [];
        return participants.some((p: any) => {
            const userId = Number(p?.userId ?? 0);
            return Number.isFinite(userId) && userId > 0 && p?.isActive !== false && !p?.rejectedAt;
        });
    }, [currentDispatch]);

    const canCustomerServiceFinishStatus = useMemo(() => {
        const status = String(currentDispatch?.status || '');
        return Number(currentDispatch?.id || 0) > 0 && ['WAIT_ACCEPT', 'ACCEPTED'].includes(status);
    }, [currentDispatch]);

    const customerServiceFinishDisabledReason = useMemo(() => {
        if (!canCustomerServiceFinishStatus) return '';
        if (!currentDispatchHasEffectiveParticipants) return '当前派单没有有效打手，请先重新派单或调整打手';
        return '';
    }, [canCustomerServiceFinishStatus, currentDispatchHasEffectiveParticipants]);

    const canCustomerServiceFinishCurrentDispatch = useMemo(() => {
        return canCustomerServiceFinishStatus && currentDispatchHasEffectiveParticipants;
    }, [canCustomerServiceFinishStatus, currentDispatchHasEffectiveParticipants]);

    const openAdjust = (settlement: any) => {
        setCurrentSettlement(settlement);
        adjustForm.setFieldsValue({
            finalEarnings: settlement?.finalEarnings,
            remark: '',
        });
        setAdjustOpen(true);
    };

    const submitAdjust = async () => {
        try {
            const v = await adjustForm.validateFields();
            setAdjustSubmitting(true);
            await adjustSettlementFinalEarnings({
                settlementId: Number(currentSettlement.id),
                finalEarnings: Number(v.finalEarnings),
                remark: v.remark || undefined,
            });
            message.success('已调整实际收益');
            setAdjustOpen(false);
            await loadDetail();
        } catch (e: any) {
            if (e?.errorFields) return;
            message.error(e?.response?.data?.message || '调整失败');
        } finally {
            setAdjustSubmitting(false);
        }
    };

    const billingMode = useMemo(() => {
        const snap = order?.projectSnapshot || {};
        return snap.billingMode || order?.project?.billingMode;
    }, [order]);

    const isHourly = billingMode === 'HOURLY';
    const regularHourly = order?.manualHourlyPaidCents != null ||
        (isHourly && !order?.customerUserId && !order?.isGifted && order?.balanceSettlementMode !== 'RESERVE_CAPTURE');
    const netHourly = regularHourly && (order?.hourlyNetBasis || toNum(order?.paidAmount) > toNum(order?.settlementBaseAmount)
        || order?.refunds?.some((r: any) => ['SUCCESS', 'MANUAL_REQUIRED'].includes(r.status) && Number(r.amount) > 0));
    const isGuaranteed = billingMode === 'GUARANTEED'; //保底单
    const isModePlay = billingMode === 'MODE_PLAY';  //玩法单

    const participantsActive = (dispatchRow: any) => {
        const ps = dispatchRow?.participants || dispatchRow?.order?.currentDispatch?.participants || [];
        return (Array.isArray(ps) ? ps : []).filter((p: any) => p?.isActive !== false && !p?.rejectedAt);
    };

    const getHourlyStartAt = (dispatchRow: any) => {
        const d = dispatchRow || {};
        const orderRow = d?.order || {};
        const cd = orderRow?.currentDispatch || {};
        const acceptedAllAt = d?.acceptedAllAt || cd?.acceptedAllAt;
        if (acceptedAllAt) return dayjs(acceptedAllAt);
        if (d?.assignedAt) return dayjs(d.assignedAt);
        if (orderRow?.orderTime) return dayjs(orderRow.orderTime);
        if (orderRow?.createdAt) return dayjs(orderRow.createdAt);
        return dayjs();
    };

    const calcHourlyChargeHours = (diffMinutesRaw: number) => {
        const diffMinutes = Math.max(0, Math.floor(Number(diffMinutesRaw || 0)));
        const baseHours = Math.floor(diffMinutes / 60);
        const rem = diffMinutes % 60;
        let add = 0;
        if (rem >= 18 && rem <= 45) add = 0.5;
        else if (rem > 45) add = 1;
        let hours = baseHours + add;
        if (hours < 0.5) hours = 0.5;
        return { diffMinutes, hours };
    };

    const t = (group: keyof DictMap, key: any, fallback?: string) => {
        const k = String(key ?? '');
        return dicts?.[group]?.[k] || fallback || k || '-';
    };

    const loadDicts = async () => {
        try {
            const res = await getEnumDicts();
            setDicts(res || {});
        } catch (e) {
            console.error(e);
        }
    };

    const loadDetail = async () => {
        if (!orderId) return;
        setLoading(true);
        try {
            const res = await getOrderDetail(orderId);
            setOrder(res);
            await hydrateStaffProfiles(res);
            return res;
        } catch (e: any) {
            message.error(e?.response?.data?.message || '加载订单详情失败');
        } finally {
            setLoading(false);
        }
    };

    const hydrateStaffProfiles = async (detail: any) => {
        const dispatches = Array.isArray(detail?.dispatches) ? detail.dispatches : [];
        const current = detail?.currentDispatch ? [detail.currentDispatch] : [];
        const allDispatches = [...current, ...dispatches];
        const next: Record<number, any> = {};

        allDispatches.forEach((d: any) => {
            const parts = Array.isArray(d?.participants) ? d.participants : [];
            parts.forEach((p: any) => {
                const uid = Number(p?.userId ?? p?.user?.id);
                if (!Number.isFinite(uid) || uid <= 0) return;
                if (!next[uid]) {
                    next[uid] = p?.user || {};
                }
            });
        });
        if (Object.keys(next).length) {
            setStaffProfiles((prev) => ({...prev, ...next}));
        }
    };

    const fetchPlayers = async (keyword?: string) => {
        setPlayerLoading(true);
        try {
            const res = await getPlayerOptions({keyword: keyword || '', onlyIdle: true, onlyOnline: true});
            const list = Array.isArray(res) ? res : res?.data ?? [];
            setPlayerOptions(
                list.map((u: any) => ({
                    value: Number(u.id),
                    label: `${u?.name || '未命名'}-${u?.ratingName ?? '-'}-今日已接${u?.todayHandledCount ?? 0}`,
                })),
            );
        } catch (e) {
            console.error(e);
        } finally {
            setPlayerLoading(false);
        }
    };

    useEffect(() => {
        void loadDicts();
        void loadDetail();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [orderId]);

    // 打开派单/更新参与者（移动端用 Drawer）
    const openDispatchModal = async () => {
        if (!canDispatch) {
            message.warning(dispatchDisabledReason || '当前订单不可派单');
            return;
        }
        setDispatchRemark('');

        if (currentDispatch?.status === 'ARCHIVED') {
            setSelectedPlayers([]);
        } else {
            const actives = currentDispatch?.participants?.filter((p: any) => p.isActive !== false) || [];
            setSelectedPlayers(actives.map((p: any) => Number(p.userId)).filter((n: number) => !Number.isNaN(n)));
        }

        setDispatchModalOpen(true);
        await fetchPlayers('');
    };

    const submitDispatchOrUpdate = async () => {
        try {
            if (!order) return;
            if (!Array.isArray(selectedPlayers) || selectedPlayers.length < 1 || selectedPlayers.length > MAX_PLAYERS) {
                message.warning(`请选择 1~${MAX_PLAYERS} 名打手`);
                return;
            }

            setDispatchSubmitting(true);

            const canUpdateParticipants =
                currentDispatch?.id && (currentDispatch.status === 'WAIT_ASSIGN' || currentDispatch.status === 'WAIT_ACCEPT');

            if (canUpdateParticipants) {
                await updateDispatchParticipants({
                    dispatchId: Number(currentDispatch.id),
                    playerIds: selectedPlayers,
                    remark: dispatchRemark || undefined,
                });
            } else {
                await assignDispatch(Number(order?.id), {
                    playerIds: selectedPlayers,
                    remark: dispatchRemark || '详情页派单/重新派单',
                });
            }

            message.success('操作成功');
            setDispatchModalOpen(false);
            await loadDetail();
        } catch (e: any) {
            message.error(e?.response?.data?.message || '操作失败');
        } finally {
            setDispatchSubmitting(false);
        }
    };

    // ==========================
    // 存单后修复（方案 B）
    // - 仅对 ARCHIVED 轮展示入口
    // - 只改“本轮总保底进度（万）”，然后均分到本轮所有成员
    // - 最小改动：前端负责“均分 + 余数分配”，后端仍按既有 updateDispatchParticipantProgress 接口落库
    // ==========================
    const openArchFix = (dispatchRow: any) => {
        const d = dispatchRow;
        if (!d?.id) return;

        setArchFixDispatch(d);

        // 默认值：本轮当前 progress 合计（万）
        const parts = Array.isArray(d?.participants) ? d.participants : [];
        const total = parts.reduce((sum: number, p: any) => sum + Number(p?.progressBaseWan ?? 0), 0);
        if (isHourly) {
            setArchFixValue(Number(d?.billableHours ?? 0));
        } else if (isGuaranteed) {
            setArchFixValue(Number.isFinite(total) ? total : 0);
        }
        setArchFixOpen(true);
    };

    const splitEvenlyInt = (total: number, n: number) => {
        // 允许负数；按“整数均分 + 余数分配”保证总和一致
        if (!Number.isFinite(total) || !Number.isFinite(n) || n <= 0) return [];
        const base = total >= 0 ? Math.floor(total / n) : Math.ceil(total / n);
        const rem = total - base * n; // 可能为负
        const arr = new Array(n).fill(base);

        // rem > 0: 前 rem 个 +1；rem < 0: 前 |rem| 个 -1
        const step = rem >= 0 ? 1 : -1;
        for (let i = 0; i < Math.abs(rem); i++) arr[i] += step;

        return arr;
    };

    const submitArchFix = async () => {
        try {
            const d = archFixDispatch;
            if (!d?.id) return;

            const parts = Array.isArray(d?.participants) ? d.participants : [];

            // ✅ ARCHIVED 轮 participants 很可能 isActive 全 false，所以不要按 isActive 过滤
            // ✅ 必须拿到 OrderParticipant.id
            const fixParts = parts.filter((p: any) => Number(p?.id) > 0);

            if (!fixParts.length) {
                message.warning('该轮没有可修复的参与者（缺少 participant.id）');
                return;
            }

            const value = Number(archFixValue ?? 0);
            if (!Number.isFinite(value)) {
                message.warning(isHourly ? '请输入合法的小时数' : '请输入合法的整数进度（万）');
                return;
            }

            setArchFixSubmitting(true);

            // =========================
            // 保底单：仍然按「总进度均分」
            // =========================
            if (isGuaranteed) {
                const splits = splitEvenlyInt(Math.trunc(value), fixParts.length);

                const progresses = fixParts.map((p: any, idx: number) => ({
                    participantId: Number(p.id),
                    userId: Number(p?.userId),
                    progressBaseWan: splits[idx] ?? 0,
                }));

                await updateArchivedProgressTotal({
                    dispatchId: Number(d.id),
                    fixType: 'GUARANTEED',
                    totalProgressBaseWan: Math.trunc(value), // ✅ 允许负数
                    remark: `ARCHIVED_FIX_TOTAL_WAN=${Math.trunc(value)}（均分到本轮参与人，并重算该轮结算）`,
                });
            }

            // =========================
            // 小时单：修复 billableHours
            // =========================
            if (isHourly) {
                await updateArchivedProgressTotal({
                    dispatchId: Number(d.id),
                    fixType: 'HOURLY',
                    billableHours: value,
                    remark: `ARCHIVED_FIX_HOURS=${value}（小时单修复，重算该轮结算）`,
                });
            }

            message.success('已修复该轮存单数据');
            setArchFixOpen(false);
            await loadDetail();
        } catch (e: any) {
            message.error(e?.response?.data?.message || '修复失败');
        } finally {
            setArchFixSubmitting(false);
        }
    };


    const openPaidModal = () => {
        if (!order) return;
        paidForm.setFieldsValue({
            paidAmount: order?.paidAmount,
            remark: '',
            // ✅ 小时单补收：订单当前是未收款时，默认勾选“补收完成后一并确认收款”
            confirmPaid: !order?.isGifted && order?.isPaid === false,
        });
        setPaidModalOpen(true);
    };

    const submitPaidAmount = async () => {
        try {
            const values = await paidForm.validateFields();
            setPaidSubmitting(true);

            await updateOrderPaidAmount({
                id: Number(order?.id),
                paidAmount: Number(values.paidAmount),
                remark: values.remark || undefined,
                // ✅ 新增：补收后是否一并确认收款
                confirmPaid: values.confirmPaid !== false,
            });

            message.success('已更新实付金额');
            setPaidModalOpen(false);
            await loadDetail();
        } catch (e: any) {
            if (e?.errorFields) return;
            message.error(e?.response?.data?.message || '更新失败');
        } finally {
            setPaidSubmitting(false);
        }
    };

    // 当前参与者（仅展示 active）
    const participantRows = useMemo(() => {
        const list = currentDispatch?.participants || [];
        return list.filter((p: any) => p.isActive !== false);
    }, [currentDispatch]);

    const participantColumns = [
        {
            title: '打手',
            dataIndex: 'user',
            render: (_: any, row: any) => renderParticipantIdentity(row),
        },
        {title: '接单时间', dataIndex: 'acceptedAt', render: (v: any) => (v ? new Date(v).toLocaleString() : '-')},
        {title: '保底进度（万）', dataIndex: 'progressBaseWan', render: (v: any) => (v == null ? '-' : v)},
        {title: '贡献金额', dataIndex: 'contributionAmount', render: (v: any) => (v == null ? '-' : v)},
    ];

    const statusTag = (group: keyof DictMap, value: any) => {
        const text = t(group, value, String(value));
        const v = String(value);
        const color =
            v.includes('WAIT')
                ? 'orange'
                : v.includes('ACCEPT')
                ? 'blue'
                : v.includes('ARCH')
                    ? 'gold'
                    : v.includes('COMP')
                        ? 'green'
                        : v.includes('CANCEL') || v.includes('REFUND')
                            ? 'red'
                            : 'default';

        return <Tag color={color}>{text}</Tag>;
    };

    // ✅ 剩余保底计算
    const baseAmountWan = useMemo(() => {
        const v = order?.baseAmountWan;
        return v == null ? null : Number(v);
    }, [order]);

    const totalProgressWan = useMemo(() => {
        const dispatches = Array.isArray(order?.dispatches) ? order?.dispatches : [];
        let sum = 0;
        for (const d of dispatches) {
            const parts = Array.isArray(d?.participants) ? d.participants : [];
            for (const p of parts) sum += Number(p?.progressBaseWan ?? 0);
        }
        return sum;
    }, [order]);

    const remainingBaseWan = useMemo(() => {
        if (!isGuaranteed) return null;
        if (baseAmountWan == null || !Number.isFinite(baseAmountWan) || baseAmountWan <= 0) return null;
        return baseAmountWan - totalProgressWan;
    }, [isGuaranteed, baseAmountWan, totalProgressWan]);

    const remainingBaseColor = useMemo(() => {
        if (remainingBaseWan == null) return 'default';
        return remainingBaseWan >= 0 ? 'green' : 'red';
    }, [remainingBaseWan]);

    // ✅ settlement map
    const settlementMap = useMemo(() => {
        const map = new Map<string, any>();
        const list = Array.isArray(order?.settlements) ? order?.settlements : [];
        for (const s of list) map.set(`${s.dispatchId}_${s.userId}`, s);
        return map;
    }, [order]);

    // ==========================
    // 低权重：收益概览（仅展示，不参与任何业务写入）
    // - 订单收入：paidAmount（赠送单视为 0）
    // - 总支出：按 settlements.finalEarnings 汇总（只统计非 0 且为数字的值）
    // - 平台收益：收入 - 支出
    // ==========================
    const {earningsSummary, walletEarningsSummary, reconcileHint, reconcileHintByUser} = useOrderReconcile(order);


    const historyDispatches = useMemo(() => {
        const list = Array.isArray(order?.dispatches) ? order?.dispatches : [];
        return list;
    }, [order]);

    const refundStaffOptions = useMemo(() => {
        const dispatches = Array.isArray(order?.dispatches) ? order.dispatches : [];
        const map = new Map<number, { value: number; label: string }>();
        for (const d of dispatches) {
            const parts = Array.isArray(d?.participants) ? d.participants : [];
            for (const p of parts) {
                const userId = Number(p?.userId ?? p?.user?.id);
                if (!Number.isFinite(userId) || userId <= 0) continue;
                if (map.has(userId)) continue;
                const name = p?.user?.name || p?.user?.realName || `打手#${userId}`;
                const phone = p?.user?.phone ? `(${maskPhone(p.user.phone)})` : '';
                const ratingName = getParticipantRatingName(p);
                map.set(userId, {
                    value: userId,
                    label: `${name}${phone}${ratingName ? ` / ${ratingName}` : ''}`,
                });
            }
        }
        return Array.from(map.values());
    }, [order]);
    const refundRequiredLiableUserIds = useMemo(
        () => refundStaffOptions.map((x) => Number(x.value)).filter((n) => Number.isFinite(n) && n > 0),
        [refundStaffOptions],
    );
    const refundMaxAmount = useMemo(() => {
        const manual = ['MANUAL_CONFIRMED', 'MANUAL_SHOUQIANBA', 'MANUAL'].includes(order?.latestPayment?.channel);
        const paid = order?.manualHourlyPaidCents != null
            ? Number(order.manualHourlyPaidCents) / 100
            : regularHourly && manual && Number(order?.paidAmount) > 0
              ? Number(order.paidAmount)
              : toNum(order?.latestPayment?.amount ?? order?.paidAmount ?? order?.finalPayableAmount ?? 0);
        const refunded = (Array.isArray(order?.refunds) ? order.refunds : [])
            .filter((r: any) => ['SUCCESS', 'MANUAL_REQUIRED'].includes(r.status)).reduce(
            (sum: number, item: any) => sum + toNum(item?.amount),
            0,
        );
        return Math.max(0, Number((paid - refunded).toFixed(2)));
    }, [order, regularHourly]);
    const pendingManualRefund = useMemo(
        () => (Array.isArray(order?.refunds) ? order.refunds : []).find((item: any) => String(item?.status || '') === 'MANUAL_REQUIRED') || null,
        [order],
    );

    const openManualRefundConfirmation = () => {
        setManualRefundConfirmRemark('');
        setManualRefundConfirmOpen(true);
    };

    const openRefundModal = () => {
        setRefundRemark('');
        setRefundStaffLiable(null);
        setRefundLiableUserIds(refundRequiredLiableUserIds);
        setRefundAmount(regularHourly ? null : refundMaxAmount);
        setRefundHasCompensation(false);
        setRefundCompensationAmount(null);
        setManualOfflineRefundCompleted(false);
        setRefundOpen(true);
    };


    const historyColumns = [
        {title: '轮次', dataIndex: 'round', width: 80},
        {title: '派单状态', dataIndex: 'status', width: 120, render: (v: any) => statusTag('DispatchStatus', v)},
        {
            title: '派单时间',
            dataIndex: 'assignedAt',
            width: 180,
            render: (v: any) => (v ? new Date(v).toLocaleString() : '-')
        },
        {
            title: '全员接单',
            dataIndex: 'acceptedAllAt',
            width: 180,
            render: (v: any) => (v ? new Date(v).toLocaleString() : '-')
        },
        {
            title: '存单时间',
            dataIndex: 'archivedAt',
            width: 180,
            render: (v: any) => (v ? new Date(v).toLocaleString() : '-')
        },
        {
            title: '结单时间',
            dataIndex: 'completedAt',
            width: 180,
            render: (v: any) => (v ? new Date(v).toLocaleString() : '-')
        },
        {
            title: '本轮时长',
            dataIndex: 'billableHours',
            width: 120,
            render: (v: any) => (v ? v + '小时' : '-')
        },
        {title: '备注', dataIndex: 'remark', ellipsis: true, render: (v: any) => v || '-'},
    ];

    const historyParticipantColumns = [
        {
            title: '打手',
            dataIndex: 'user',
            render: (_: any, row: any) => renderParticipantIdentity(row),
        },
        {title: '接单时间', dataIndex: 'acceptedAt', render: (v: any) => (v ? new Date(v).toLocaleString() : '-')},
        {title: '保底进度（万）', dataIndex: 'progressBaseWan', render: (v: any) => (v == null ? '-' : v)},
        {
            title: '实际收益',
            dataIndex: 'finalEarnings',
            render: (_: any, row: any) => {
                const key = `${row.dispatchId}_${row.userId}`;
                const s = settlementMap.get(key);
                const v = s?.finalEarnings;
                return v == null ? '-' : `¥${v}`;
            },
        },
        // {
        //     title: '操作',
        //     width: 120,
        //     render: (_: any, row: any) => {
        //         const key = `${row.dispatchId}_${row.userId}`;
        //         const s = settlementMap.get(key);
        //         if (!s) return '-';
        //         return (
        //             <Button size="small" onClick={() => openAdjust(s)}>
        //                 调整收益
        //             </Button>
        //         );
        //     },
        // },
    ];

    const hideCurrentParticipants = order?.status === 'COMPLETED';

    const primaryActionText =
        currentDispatch?.id && ['WAIT_ASSIGN', 'WAIT_ACCEPT', 'WAIT_ACCEPT'].includes(currentDispatch.status)
            ? '更新参与者'
            : '派单';

    const openActionDispatch = () => {
        if (forbidEdit) return;
        openDispatchModal();
    };

    const openActionPaid = () => {
        if (!isHourly) return;
        openPaidModal();
    };

    // ===== App 化样式 helpers（移动端）=====
    const cardStyleMobile: React.CSSProperties = {
        borderRadius: 18,
        border: '1px solid rgba(0,0,0,0.06)',
        boxShadow: '0 8px 24px rgba(0,0,0,0.06)',
    };

    const cardBodyMobile: React.CSSProperties = {padding: 14};

    // ===== Mobile: 头部卡片（更 App 化）=====
    const MobileHeader = (
        <Card
            loading={loading}
            style={{
                ...cardStyleMobile,
                background: 'linear-gradient(135deg, rgba(22,119,255,0.10), rgba(16,185,129,0.06))',
            }}
            bodyStyle={cardBodyMobile}
        >
            <Space direction="vertical" size={12} style={{width: '100%'}}>
                <Space align="center" style={{justifyContent: 'space-between', width: '100%'}}>
                    <Space direction="vertical" size={2}>
                        <Typography.Text type="secondary" style={{fontSize: 12}}>
                            订单详情
                        </Typography.Text>
                        <Typography.Text strong style={{fontSize: 18, letterSpacing: 0.2}}>
                            {order?.autoSerial || '-'}
                        </Typography.Text>
                    </Space>

                    <Space size={6} wrap>
                        {statusTag('OrderStatus', order?.status)}
                        {currentDispatch?.status ? statusTag('DispatchStatus', currentDispatch.status) : <Tag>-</Tag>}
                    </Space>
                </Space>

                <Space size={8} wrap>
                    <Tag color="geekblue" style={{borderRadius: 999}}>
                        实付 ¥{order?.paidAmount ?? '-'}
                    </Tag>
                    <Tag style={{borderRadius: 999}}>应收 ¥{order?.receivableAmount ?? '-'}</Tag>
                    {isHourly ? <Tag color="blue" style={{borderRadius: 999}}>小时单</Tag> : null}
                    {isGuaranteed ? <Tag color="gold" style={{borderRadius: 999}}>保底单</Tag> : null}
                    {remainingBaseWan == null ? null : (
                        <Tag color={remainingBaseColor as any} style={{borderRadius: 999}}>
                            剩余保底 {remainingBaseWan}
                        </Tag>
                    )}
                    {order?.isGifted ? <Tag style={{borderRadius: 999}}>赠送</Tag> : order?.isPaid === false ? (
                        <Tag color="red" style={{borderRadius: 999}}>
                            未收款{order?.unpaidSince ? ' · 48小时责任倒计时中' : ''}
                        </Tag>
                    ) : (
                        <Tag color="green" style={{borderRadius: 999}}>已收款</Tag>
                    )}
                    {order?.unpaidAutoDeductedAt ? (
                        <Tag color="volcano" style={{borderRadius: 999}}>
                            已由派单客服余额承担 ¥{Number(order?.unpaidAutoDeductedAmount || 0).toFixed(2)}
                        </Tag>
                    ) : null}
                </Space>

                <Space direction="vertical" size={4} style={{width: '100%'}}>
                    <Typography.Text type="secondary" style={{fontSize: 13}}>
                        项目：{order?.project?.name || order?.projectSnapshot?.name || '-'}
                    </Typography.Text>
                    <Typography.Text type="secondary" style={{fontSize: 13}}>
                        客户游戏ID：{displayCustomerGameId()}
                    </Typography.Text>
                    <Typography.Text style={{fontSize: 13}}>关联会员：{memberLabel(order)}</Typography.Text>
                    <ComplaintEntry order={order} onSubmitted={() => void loadDetail()} />
                    {order?.isPaid === false && order?.unpaidResponsibleUserId ? (
                        <Typography.Text type="danger" style={{fontSize: 13}}>
                            未收款责任客服：{order?.dispatcher?.name || `#${order.unpaidResponsibleUserId}`}；首次未付款派单时间：
                            {order?.unpaidSince ? new Date(order.unpaidSince).toLocaleString() : '-'}
                        </Typography.Text>
                    ) : null}
                </Space>
            </Space>
        </Card>
    );

    // ===== Mobile: “第一屏快捷区” —— 小票放这里（你要的）=====
    const MobileQuickActions = (
        <Card style={cardStyleMobile} bodyStyle={cardBodyMobile}>
            <Space direction="vertical" size={12} style={{width: '100%'}}>
                <Space align="center" style={{justifyContent: 'space-between', width: '100%'}}>
                    <Typography.Text strong style={{fontSize: 15}}>
                        快捷操作
                    </Typography.Text>
                    <Button size="small" icon={<ReloadOutlined/>} onClick={() => loadDetail()}>
                        刷新
                    </Button>
                </Space>

                <Row gutter={[10, 10]}>
                    {canUseReceipt ? (
                    <Col span={12}>
                        <Button
                            type="primary"
                            icon={<FileImageOutlined/>}
                            block
                            style={{height: 44, borderRadius: 14}}
                            loading={paymentCodeLoading}
                            onClick={() => showPaymentCodeInsteadOfReceipt ? void openPaymentCode() : openReceipt('customer')}
                        >
                            {showPaymentCodeInsteadOfReceipt ? '生成付款码' : '订单小票'}
                        </Button>
                    </Col>
                    ) : null}
                    {canShowManualMarkPaid ? (
                        <Col span={12}>
                            <Button
                                type="primary"
                                block
                                style={{height: 44, borderRadius: 14}}
                                onClick={openMarkPaidModal}
                            >
                                确认收款
                            </Button>
                        </Col>
                    ) : null}
                    {canUseReceipt ? (
                    <Col span={12}>
                        <Button
                            icon={<CopyOutlined/>}
                            block
                            style={{height: 44, borderRadius: 14}}
                            onClick={async () => {
                                const {staffText} = buildReceiptTextsFromDetail();
                                await copyText(staffText);
                            }}
                        >
                            复制话术
                        </Button>
                    </Col>
                    ) : null}

                    {canDispatchOrder ? (
                    <Col span={12}>
                        <Button
                            icon={<ThunderboltOutlined/>}
                            block
                            disabled={!canDispatch || forbidEdit}
                            style={{height: 44, borderRadius: 14}}
                            onClick={openActionDispatch}
                        >
                            {primaryActionText}
                        </Button>
                    </Col>
                    ) : null}

                    {canUpdatePaid ? (
                    <Col span={12}>
                        <Button
                            icon={<DollarOutlined/>}
                            block
                            disabled={!isHourly || order?.balanceSettlementMode === 'RESERVE_CAPTURE'}
                            style={{height: 44, borderRadius: 14}}
                            onClick={openActionPaid}
                        >
                            小时单补收
                        </Button>
                    </Col>
                    ) : null}
                    {canUseDetailTools && String(order?.status) === 'COMPLETED' ? (
                        <Col span={12}>
                            <Button
                                icon={<ProfileOutlined/>}
                                block
                                style={{height: 44, borderRadius: 14}}
                                onClick={openTools}
                            >
                                工具
                            </Button>
                        </Col>
                    ) : null}

                    {canConfirmComplete && String(order?.status) === 'COMPLETED_PENDING_CONFIRM' ? (
                        <Col span={12}>
                            <Button
                                type="primary"
                                icon={<CheckCircleOutlined/>}
                                block
                                style={{height: 44, borderRadius: 14}}
                                onClick={openConfirmComplete}
                            >
                                确认结单
                            </Button>
                        </Col>
                    ) : null}
                    {canAdminAcceptCurrentDispatch ? (
                        <Col span={12}>
                            <Button
                                block
                                style={{height: 44, borderRadius: 14}}
                                onClick={() => openForceAction('ADMIN_ACCEPT')}
                            >
                                客服代接单
                            </Button>
                        </Col>
                    ) : null}
                    {canArchiveDispatch && canCustomerServiceFinishStatus ? (
                        <Col span={12}>
                            <Tooltip title={customerServiceFinishDisabledReason}>
                                <Button
                                    block
                                    disabled={!canCustomerServiceFinishCurrentDispatch}
                                    style={{height: 44, borderRadius: 14}}
                                    onClick={() => openFinish(currentDispatch, 'ARCHIVE')}
                                >
                                    客服存单
                                </Button>
                            </Tooltip>
                        </Col>
                    ) : null}
                    {canCompleteDispatch && canCustomerServiceFinishStatus ? (
                        <Col span={12}>
                            <Tooltip title={customerServiceFinishDisabledReason}>
                                <Button
                                    block
                                    disabled={!canCustomerServiceFinishCurrentDispatch}
                                    style={{height: 44, borderRadius: 14}}
                                    onClick={() => openFinish(currentDispatch, 'COMPLETE')}
                                >
                                    客服结单
                                </Button>
                            </Tooltip>
                        </Col>
                    ) : null}
                    {canRollbackCurrentDispatchToAccepted ? (
                        <Col span={12}>
                            <Button
                                block
                                danger
                                style={{height: 44, borderRadius: 14}}
                                onClick={() => openForceAction('ROLLBACK_ACCEPTED')}
                            >
                                回退到接单中
                            </Button>
                        </Col>
                    ) : null}
                    {canRollbackCurrentDispatchToArchived ? (
                        <Col span={12}>
                            <Button
                                block
                                danger
                                style={{height: 44, borderRadius: 14}}
                                onClick={() => openForceAction('ROLLBACK_ARCHIVED')}
                            >
                                回退到存单
                            </Button>
                        </Col>
                    ) : null}
                </Row>

                <Space size={8} wrap>
                    <Tag style={{borderRadius: 999}}>
                        派单客服：{order?.dispatcher ? `${order?.dispatcher.name || '-'}（${maskPhone(order?.dispatcher.phone)}）` : '-'}
                    </Tag>
                    <Tag
                        style={{borderRadius: 999}}>下单：{order?.orderTime ? new Date(order.orderTime).toLocaleString() : '-'}</Tag>
                </Space>
            </Space>
        </Card>
    );

    const MobileParticipantsBlock = (
        <Card title="当前参与者（本轮）" style={cardStyleMobile} bodyStyle={cardBodyMobile}>
            {participantRows?.length ? (
                <List
                    dataSource={participantRows}
                    renderItem={(p: any) => {
                        const u = p?.user || {};
                        return (
                            <List.Item style={{paddingLeft: 0, paddingRight: 0}}>
                                <Space direction="vertical" size={6} style={{width: '100%'}}>
                                    <Space style={{justifyContent: 'space-between', width: '100%'}}>
                                        <Typography.Text strong>
                                            {u?.name || '未命名'}（{maskPhone(u?.phone)}）
                                        </Typography.Text>
                                        <Tag style={{borderRadius: 999}}>{p?.acceptedAt ? '已接单' : '未接单'}</Tag>
                                    </Space>
                                    <Space size={8} wrap>
                                        <Tag style={{borderRadius: 999}}>保底进度：{p?.progressBaseWan ?? '-'}</Tag>
                                        {p?.contributionAmount != null ?
                                            <Tag style={{borderRadius: 999}}>贡献：{p?.contributionAmount}</Tag> : null}
                                    </Space>
                                    <Typography.Text type="secondary" style={{fontSize: 12}}>
                                        接单时间：{p?.acceptedAt ? new Date(p.acceptedAt).toLocaleString() : '-'}
                                    </Typography.Text>
                                </Space>
                        </List.Item>
                    );
                }}
                />
            ) : (
                <div>
                    <Tag color="orange" style={{borderRadius: 999}}>{currentDispatch?.id ? '暂无参与者' : '当前还未派单'}</Tag>
                </div>
                )}
        </Card>
    );

    // ===== Mobile: 历史派单卡片列表 =====
    const MobileHistory = (
        <Card title="历史派单（按轮次）" style={cardStyleMobile} bodyStyle={cardBodyMobile}>
            {historyDispatches?.length ? (
                <Collapse
                    accordion
                    items={historyDispatches.map((d: any) => {
                        const parts = Array.isArray(d?.participants) ? d.participants : [];
                        const data = parts.map((p: any) => ({...p, dispatchId: d.id, dispatchStatus: d.status}));
                        const canArchFix = canFixArchivedProgress && String(order?.status) === 'ARCHIVED' &&
                            isGuaranteed && String(d?.status) === 'ARCHIVED' &&
                            Array.isArray(d?.participants) &&
                            d.participants.length > 0;
                        return {
                            key: String(d?.id),
                            label: (
                                <Space size={8} wrap>
                                    <Tag style={{borderRadius: 999}}>第 {d?.round ?? '-'} 轮</Tag>
                                    {statusTag('DispatchStatus', d?.status)}
                                    <Typography.Text type="secondary" style={{fontSize: 12}}>
                                        派单：{d?.assignedAt ? new Date(d.assignedAt).toLocaleString() : '-'}
                                    </Typography.Text>
                                </Space>
                            ),
                            children: (
                                <Space direction="vertical" size={10} style={{width: '100%'}}>
                                    <Space direction="vertical" size={2} style={{width: '100%'}}>
                                        <Typography.Text type="secondary" style={{fontSize: 12}}>
                                            全员接单：{d?.acceptedAllAt ? new Date(d.acceptedAllAt).toLocaleString() : '-'}
                                        </Typography.Text>
                                        <Typography.Text type="secondary" style={{fontSize: 12}}>
                                            存单：{d?.archivedAt ? new Date(d.archivedAt).toLocaleString() : '-'}
                                        </Typography.Text>
                                        <Typography.Text type="secondary" style={{fontSize: 12}}>
                                            结单：{d?.completedAt ? new Date(d.completedAt).toLocaleString() : '-'}
                                        </Typography.Text>
                                        <Typography.Text type="secondary" style={{fontSize: 12}}>
                                            备注：{d?.remark || '-'}
                                        </Typography.Text>
                                    </Space>
                                    {
                                        canArchFix ? (
                                            <div style={{marginBottom: 10}}>
                                                <Button size="small" onClick={() => openArchFix(d)}
                                                        style={{borderRadius: 10}}>
                                                    修复本轮保底
                                                </Button>
                                            </div>) : null
                                    }

                                    <Space direction="vertical" size={10} style={{width: '100%'}}>
                                        {data.length ? (
                                            data.map((row: any) => {
                                                const key = `${row.dispatchId}_${row.userId}`;
                                                const s = settlementMap.get(key);
                                                const v = s?.finalEarnings;

                                                return (
                                                    <Card
                                                        key={row?.id}
                                                        size="small"
                                                        style={{
                                                            borderRadius: 14,
                                                            border: '1px solid rgba(0,0,0,0.06)',
                                                            boxShadow: '0 6px 18px rgba(0,0,0,0.04)'
                                                        }}
                                                        bodyStyle={{padding: 12}}
                                                    >
                                                        <Space direction="vertical" size={8} style={{width: '100%'}}>
                                                            <Space style={{
                                                                justifyContent: 'space-between',
                                                                width: '100%'
                                                            }}>
                                                                {renderParticipantIdentity(row)}
                                                                <Tag
                                                                    style={{borderRadius: 999}}>{row?.acceptedAt ? '已接' : '未接'}</Tag>
                                                            </Space>

                                                            <Space size={8} wrap>
                                                                <Tag
                                                                    style={{borderRadius: 999}}>保底进度：{row?.progressBaseWan ?? '-'}</Tag>
                                                                <Tag
                                                                    style={{borderRadius: 999}}>收益：{v == null ? '-' : `¥${v}`}</Tag>
                                                            </Space>

                                                            <Space style={{
                                                                justifyContent: 'space-between',
                                                                width: '100%'
                                                            }}>
                                                                <Typography.Text type="secondary"
                                                                                 style={{fontSize: 12}}>
                                                                    接单：{row?.acceptedAt ? new Date(row.acceptedAt).toLocaleString() : '-'}
                                                                </Typography.Text>
                                                                {canAdjustSettlement && s ? (
                                                                    <Button size="small" onClick={() => openAdjust(s)}
                                                                            style={{borderRadius: 10}}>
                                                                        调整收益
                                                                    </Button>
                                                                ) : (
                                                                    <span/>
                                                                )}
                                                            </Space>
                                                        </Space>
                                                    </Card>
                                                );
                                            })
                                        ) : (
                                            <Tag style={{borderRadius: 999}}>该轮无参与者</Tag>
                                        )}
                                    </Space>
                                </Space>
                            ),
                        };
                    })}
                />
            ) : (
                <Tag style={{borderRadius: 999}}>暂无历史派单</Tag>
            )}
        </Card>
    );

    // ===== Mobile: 基础信息（Descriptions 单列）=====
    const MobileInfo = (
        <Card style={cardStyleMobile} bodyStyle={cardBodyMobile}>
            <Descriptions column={1} bordered size="small">
                <Descriptions.Item label="计费类型">{t('BillingMode', billingMode, billingMode)}</Descriptions.Item>
                <Descriptions.Item label="分红归因">{RenewalInfo}</Descriptions.Item>
                <Descriptions.Item label="订单保底（万）">{baseAmountWan ?? '-'}</Descriptions.Item>
                <Descriptions.Item label="付款时间">
                    {order?.paymentTime ? new Date(order?.paymentTime).toLocaleString() : '-'}
                </Descriptions.Item>
            </Descriptions>
        </Card>
    );

    // ✅ 对账提示（以钱包流水为准）
    const ws = walletEarningsSummary as any;
    const registeredRefunds = (order?.refunds || []).filter((item: any) =>
        ['SUCCESS', 'MANUAL_REQUIRED'].includes(item.status) && item.channel !== 'SQB_DUPLICATE_VOID');
    const registeredCents = registeredRefunds.reduce((sum: number, item: any) =>
        sum + Math.round(toNum(item.amount) * 100), 0);
    const hourlyRefundGap = order?.manualHourlyPaidCents != null && order.status === 'REFUNDED' &&
        !order.refunds?.some((item: any) => item.channel === 'SQB_DUPLICATE_VOID')
        ? order.manualHourlyPaidCents - registeredCents : 0;
    const ReconcileHintBlock = (
        <Card size="small" style={{borderRadius: 14}}>
            <Space direction="vertical" size={10} style={{width: '100%'}}>
                {!!hourlyRefundGap && (
                    <Alert type="warning" showIcon
                        message={`全退登记${hourlyRefundGap > 0 ? '少' : '多'}了 ¥${(Math.abs(hourlyRefundGap) / 100).toFixed(2)}`}
                        description="请核对原收款、补收、换单和实际退款凭证，勿直接按差额补退。"/>
                )}
                {!!registeredRefunds.length && (
                    <details open={!!hourlyRefundGap} style={{overflowWrap: 'anywhere'}}>
                        <summary style={{cursor: 'pointer'}}>
                            退款登记 {registeredRefunds.length} 笔 · 合计 ¥{(registeredCents / 100).toFixed(2)}
                            {pendingManualRefund && ' · 含待确认金额'}
                        </summary>
                        {registeredRefunds.map((item: any) => (
                            <div key={item.id} style={{marginTop: 10}}>
                                <Tag color={item.status === 'MANUAL_REQUIRED' ? 'orange' : 'green'}>
                                    {item.status === 'MANUAL_REQUIRED' ? '待线下确认' : '已登记成功'}
                                </Tag>
                                {item.refundType === 'FULL' ? '全退' : '部分退'} ¥{toNum(item.amount).toFixed(2)}
                                <br/>{item.reason || '未填原因'}
                                <br/><Typography.Text type="secondary">
                                    {item.refundNo} · {dayjs(item.createdAt).format('YYYY-MM-DD HH:mm:ss')}
                                    {item.operatorId && ' · 操作人 #' + item.operatorId}
                                </Typography.Text>
                            </div>
                        ))}
                    </details>
                )}
                {(order?.reconciliationLogs || []).map((log: any) => (
                    <Alert key={log.id} showIcon type={log.action === 'SQB_DUPLICATE_VOID' ? 'warning' : 'info'}
                        message={log.action === 'STORED_DUPLICATE_REFUND' ? '储值重复派单已退单 · 会员余额已退回，相关收益已冲正'
                            : log.action === 'STORED_DUPLICATE_KEEP' ? '储值重复派单已核实 · 本单保留'
                            : log.action === 'SQB_BALANCE_CREDIT' ? '客户多付款已转入会员余额'
                            : log.action === 'SQB_BALANCE_NOTE' ? '客户多付款登记留存'
                            : log.action === 'SQB_DUPLICATE_VOID' ? '重复派单已冲减 · 未向客户退款' : '重复派单已核实 · 本单保留收款'}
                        description={<div style={{overflowWrap: 'anywhere'}}>
                            {log.remark}<br/>操作人 #{log.userId} · {dayjs(log.createdAt).format('YYYY-MM-DD HH:mm:ss')}
                        </div>}
                    />
                ))}
                {/* ===== 总体状态行 ===== */}
                <Space wrap>
                    <Tag
                        color={
                            reconcileHint?.status === 'MATCHED'
                                ? 'green'
                                : reconcileHint?.status === 'MISMATCHED'
                                ? 'red'
                                : 'default'
                        }
                        style={{borderRadius: 999, fontWeight: 600}}
                    >
                        对账：
                        {reconcileHint?.status === 'MATCHED'
                            ? '一致'
                            : reconcileHint?.status === 'MISMATCHED'
                                ? '不一致'
                                : '暂无'}
                    </Tag>

                    {/* ✅ 钱包净额（IN-OUT） */}
                    <Tag style={{borderRadius: 999, fontWeight: 600}}>
                        钱包净额：¥{ws ? Number(ws.netTotal ?? ws.total ?? 0).toFixed(2) : '-'}
                    </Tag>

                    {/* ✅ 钱包 IN / OUT */}
                    <Tag style={{borderRadius: 999}}>
                        钱包入账(IN)：¥{ws ? Number(ws.inTotal || 0).toFixed(2) : '-'}
                    </Tag>
                    <Tag style={{borderRadius: 999}}>
                        扣除(OUT)：¥{ws ? Number(ws.outTotal || 0).toFixed(2) : '-'}
                    </Tag>

                    {/* 可用/冻结（净额口径，避免误解） */}
                    <Tag style={{borderRadius: 999}}>
                        可用净额：¥{ws ? Number(ws.available || 0).toFixed(2) : '-'}
                    </Tag>
                    <Tag style={{borderRadius: 999}}>
                        冻结净额：¥{ws ? Number(ws.frozen || 0).toFixed(2) : '-'}
                    </Tag>

                    {/* 结算参考 */}
                    <Tag style={{borderRadius: 999}}>
                        结算参考：¥{reconcileHint ? Number(reconcileHint.settlementTotal || 0).toFixed(2) : '-'}
                    </Tag>

                    {/* 差额（钱包净额 - 结算参考） */}
                    <Tag
                        color={
                            reconcileHint
                                ? Number(reconcileHint.diff || 0) === 0
                                ? 'green'
                                : 'red'
                                : 'default'
                        }
                        style={{borderRadius: 999}}
                    >
                        差额：
                        {reconcileHint
                            ? `${Number(reconcileHint.diff || 0) > 0 ? '+' : ''}¥${Number(reconcileHint.diff || 0).toFixed(2)}`
                            : '-'}
                    </Tag>
                </Space>

                <Typography.Text type="secondary" style={{fontSize: 12}}>
                    说明：钱包流水按 <b>direction</b> 区分 IN / OUT；对账口径使用
                    <b>「钱包净额（IN-OUT）」</b> 对比 <b>「结算参考」</b>。
                </Typography.Text>

                <Collapse
                    defaultActiveKey={[]}
                    items={[
                        {
                            key: 'reconcileDetail',
                            label: '展开对账详情（按人）',
                            children: (
                                <Space direction="vertical" size={12} style={{width: '100%'}}>
                                    <Descriptions bordered size="small" column={isMobile ? 1 : 4}>
                                        <Descriptions.Item label="对账状态">
                                            {reconcileHint?.status ?? '-'}
                                        </Descriptions.Item>
                                        <Descriptions.Item label="钱包净额（IN-OUT）">
                                            ¥{ws ? Number(ws.netTotal ?? ws.total ?? 0).toFixed(2) : '-'}
                                        </Descriptions.Item>
                                        <Descriptions.Item label="结算参考（结算收益+续单分红）">
                                            ¥{reconcileHint ? Number(reconcileHint.settlementTotal || 0).toFixed(2) : '-'}
                                        </Descriptions.Item>
                                        <Descriptions.Item label="其中续单分红">
                                            ¥{reconcileHint ? Number((reconcileHint as any).renewalBonusTotal || earningsSummary.renewalBonus || 0).toFixed(2) : '-'}
                                        </Descriptions.Item>
                                        <Descriptions.Item label="差额（钱包净额-结算）">
                                            {reconcileHint
                                                ? `${Number(reconcileHint.diff || 0) > 0 ? '+' : ''}¥${Number(reconcileHint.diff || 0).toFixed(2)}`
                                                : '-'}
                                        </Descriptions.Item>
                                    </Descriptions>

                                    <Table
                                        size="small"
                                        rowKey="userId"
                                        pagination={false}
                                        dataSource={Array.isArray(reconcileHintByUser) ? reconcileHintByUser : []}
                                        locale={{emptyText: '暂无对账数据'}}
                                        columns={[
                                            {
                                                title: '参与者',
                                                dataIndex: 'userName',
                                                width: 120,
                                            },
                                            {
                                                title: '钱包 总收入',
                                                dataIndex: 'walletIn',
                                                align: 'right',
                                                render: (v) => (
                                                    <span style={{color: '#389e0d', fontWeight: 500}}>
                                                        +¥{Number(v).toFixed(2)}
                                                    </span>
                                                ),
                                            },
                                            {
                                                title: '钱包 总支出',
                                                dataIndex: 'walletOut',
                                                align: 'right',
                                                render: (v) => (
                                                    <span style={{color: '#cf1322', fontWeight: 500}}>
                                                        -¥{Number(v).toFixed(2)}
                                                    </span>
                                                ),
                                            },
                                            {
                                                title: '钱包净额',
                                                dataIndex: 'walletNet',
                                                align: 'right',
                                                render: (v) => {
                                                    const n = Number(v);
                                                    return (
                                                        <span
                                                            style={{
                                                                fontWeight: 600,
                                                                color: n >= 0 ? '#389e0d' : '#cf1322',
                                                            }}>
                                                            {n >= 0 ? '+' : '-'}¥{n.toFixed(2)}
                                                        </span>
                                                    );
                                                },
                                            },
                                            {
                                                title: '结算参考',
                                                dataIndex: 'settlementTotal',
                                                align: 'right',
                                                render: (v) => `¥${Number(v).toFixed(2)}`,
                                            },
                                            {
                                                title: '差额（净额-结算）',
                                                dataIndex: 'diff',
                                                align: 'right',
                                                render: (v) => {
                                                    const n = Number(v);
                                                    return (
                                                        <span style={{
                                                            fontWeight: 600,
                                                            color: n === 0 ? '#389e0d' : '#cf1322',
                                                        }}>
                                                            {n > 0 ? '+' : ''}¥{n.toFixed(2)}
                                                        </span>
                                                    );
                                                },
                                            },
                                            {
                                                title: '状态',
                                                dataIndex: 'status',
                                                width: 90,
                                                render: (s) => (
                                                    <Tag
                                                        color={s === 'MATCHED' ? 'green' : 'red'}
                                                        style={{borderRadius: 999}}
                                                    >
                                                        {s === 'MATCHED' ? '一致' : '不一致'}
                                                    </Tag>
                                                ),
                                            },
                                        ]}

                                    />
                                </Space>
                            ),
                        },
                    ]}
                />
            </Space>
        </Card>
    );


    // ===== PC：基本沿用你原来的（保持习惯）=====
    const DesktopView = (
        <Space direction="vertical" style={{width: '100%'}} size={16}>
            <Card
                title={`订单详情：${order?.autoSerial || '-'}`}
                loading={loading}
                extra={
                    <Space>
                        <Button icon={<ReloadOutlined/>} onClick={loadDetail}>
                            刷新
                        </Button>
                        {canUseDetailTools && String(order?.status) === 'COMPLETED' ? (
                            <Button icon={<ProfileOutlined/>} onClick={openTools}>
                                工具
                            </Button>
                        ) : null}

                        {/* ✅ 两段式结单：客服确认（低频入口，但要可用） */}
                        {canConfirmComplete && String(order?.status) === 'COMPLETED_PENDING_CONFIRM' ? (
                            <Button type="primary" icon={<CheckCircleOutlined/>} onClick={openConfirmComplete}>
                                确认结单
                            </Button>
                        ) : null}
                        {canAdminAcceptCurrentDispatch ? (
                            <Button onClick={() => openForceAction('ADMIN_ACCEPT')}>
                                客服代接单
                            </Button>
                        ) : null}
                        {canArchiveDispatch && canCustomerServiceFinishStatus ? (
                            <Tooltip title={customerServiceFinishDisabledReason}>
                                <Button
                                    disabled={!canCustomerServiceFinishCurrentDispatch}
                                    onClick={() => openFinish(currentDispatch, 'ARCHIVE')}
                                >
                                    客服存单
                                </Button>
                            </Tooltip>
                        ) : null}
                        {canCompleteDispatch && canCustomerServiceFinishStatus ? (
                            <Tooltip title={customerServiceFinishDisabledReason}>
                                <Button
                                    disabled={!canCustomerServiceFinishCurrentDispatch}
                                    onClick={() => openFinish(currentDispatch, 'COMPLETE')}
                                >
                                    客服结单
                                </Button>
                            </Tooltip>
                        ) : null}
                        {canRollbackCurrentDispatchToAccepted ? (
                            <Button danger onClick={() => openForceAction('ROLLBACK_ACCEPTED')}>
                                回退到接单中
                            </Button>
                        ) : null}
                        {canRollbackCurrentDispatchToArchived ? (
                            <Button danger onClick={() => openForceAction('ROLLBACK_ARCHIVED')}>
                                回退到存单
                            </Button>
                        ) : null}

                        {canUseReceipt ? <Button loading={paymentCodeLoading} onClick={() => showPaymentCodeInsteadOfReceipt ? void openPaymentCode() : openReceipt('staff')}>
                            {showPaymentCodeInsteadOfReceipt ? '生成付款码' : '订单小票'}
                        </Button> : null}
                        {canShowManualMarkPaid ? (
                            <Button
                                type="primary"
                                onClick={openMarkPaidModal}>
                                确认收款
                            </Button>
                        ) : null}
                        {canShowRefund && <Button danger onClick={openRefundModal}>{regularHourly ? '退款 / 退差额' : '退款'}</Button>}
                        {canRefund && pendingManualRefund ? (
                            <Button danger type="primary" onClick={openManualRefundConfirmation}>确认已线下退款</Button>
                        ) : null}
                        {canEditOrder ? <Button type="primary" disabled={forbidEdit} onClick={openEditModal}>编辑订单</Button> : null}

                        {canDispatchOrder ? <Tooltip title={!canDispatch ? dispatchDisabledReason : ''}>
                            <Button onClick={openDispatchModal} disabled={!canDispatch || forbidEdit}>
                                {primaryActionText}
                            </Button>
                        </Tooltip> : null}

                        {canUpdatePaid ? <Button
                            disabled={!isHourly || order?.balanceSettlementMode === 'RESERVE_CAPTURE'}
                            onClick={openPaidModal}
                        >
                            小时单补收修改实付
                        </Button> : null}
                    </Space>
                }
            >
                <Descriptions column={2} bordered size="small">
                    <Descriptions.Item label="订单状态">{statusTag('OrderStatus', order?.status)}</Descriptions.Item>
                    <Descriptions.Item label="当前派单状态">
                        {currentDispatch?.status ? statusTag('DispatchStatus', currentDispatch.status) : '-'}
                    </Descriptions.Item>

                    <Descriptions.Item
                        label="项目">{order?.project?.name || order?.projectSnapshot?.name || '-'}</Descriptions.Item>
                    <Descriptions.Item label="计费类型">{t('BillingMode', billingMode, billingMode)}</Descriptions.Item>
                    <Descriptions.Item label="分红归因">{RenewalInfo}</Descriptions.Item>

                    <Descriptions.Item label="应收金额">¥{order?.receivableAmount ?? '-'}</Descriptions.Item>
                    <Descriptions.Item label="实付金额">
                        ¥{order?.paidAmount ?? '-'}
                        {order?.balanceSettlementMode === 'RESERVE_CAPTURE' ? (
                            <Tag
                                color={Number(order?.balancePendingSupplementAmount || 0) > 0 ? 'error' : 'blue'}
                                style={{marginLeft: 8}}
                            >
                                {Number(order?.balancePendingSupplementAmount || 0) > 0
                                    ? `待补款 ¥${Number(order.balancePendingSupplementAmount).toFixed(2)}`
                                    : order?.balanceReservationStatus === 'HELD'
                                        ? `已预占 ¥${Number(order?.balanceReservedAmount || 0).toFixed(2)}`
                                        : '储值已结算'}
                            </Tag>
                        ) : isHourly && canUpdatePaid ? <Tag style={{marginLeft: 8}}>小时单可补收</Tag> : null}
                    </Descriptions.Item>
                    <Descriptions.Item label="结算金额">
                        ¥{(() => {
                            const explicit = toNum(order?.settlementBaseAmount);
                            if (explicit > 0) return explicit;
                            const paid = toNum(order?.paidAmount);
                            if (paid > 0) return paid;
                            const receivable = toNum(order?.receivableAmount);
                            if (receivable > 0) return receivable;
                            const original = toNum(order?.originalAmount);
                            if (original > 0) return original;
                            return '-';
                        })()}
                    </Descriptions.Item>

                    <Descriptions.Item label="订单保底（万）">
                        {baseAmountWan ?? '-'}
                        {isGuaranteed ? <Tag style={{marginLeft: 8}}>保底单</Tag> : null}
                    </Descriptions.Item>

                    <Descriptions.Item label="剩余保底（万）">
                        {remainingBaseWan == null ? '-' :
                            <Tag color={remainingBaseColor as any}>{remainingBaseWan}</Tag>}
                    </Descriptions.Item>

                    <Descriptions.Item label="渠道来源">
                        {order?.orderSourceLabel || order?.orderSource || '-'}
                    </Descriptions.Item>
                    <Descriptions.Item label="订单支付类型">
                        {resolvePaymentChannelLabel(order?.latestPayment?.channel || order?.paymentChannel, order?.paymentChannelLabel)}
                    </Descriptions.Item>
                    <Descriptions.Item label="客户提供内容">
                        <Space wrap>
                            <Tag color={String(order?.customerIdentifierType || 'GAME_ID').toUpperCase() === 'ALIAS' ? 'gold' : 'green'}>
                                {String(order?.customerIdentifierType || 'GAME_ID').toUpperCase() === 'ALIAS' ? '昵称/房间号' : '准确游戏ID'}
                            </Tag>
                            <span>{displayCustomerProvidedIdentifier()}</span>
                        </Space>
                    </Descriptions.Item>
                    <Descriptions.Item label="客户准确游戏ID">{displayCustomerGameId()}</Descriptions.Item>
                    <Descriptions.Item label="关联会员">{memberLabel(order)}</Descriptions.Item>
                    {access.canViewOrderComplaints && <Descriptions.Item label="订单客诉">
                        <ComplaintEntry order={order} onSubmitted={() => void loadDetail()} />
                    </Descriptions.Item>}
                    <Descriptions.Item label="派单客服">
                        {order?.orderSource === 'MINIAPP_SELF_SERVICE' &&
                        order?.status === 'WAIT_ASSIGN' &&
                        (!order?.dispatcher || order?.dispatcher?.userType === 'REGISTERED_USER')
                            ? '待分配'
                            : (order?.dispatcher ? `${order?.dispatcher.name || '-'}（${maskPhone(order?.dispatcher.phone)}）` : '-')}
                    </Descriptions.Item>

                    <Descriptions.Item
                        label="下单时间">{order?.orderTime ? new Date(order?.orderTime).toLocaleString() : '-'}</Descriptions.Item>
                    <Descriptions.Item
                        label="付款时间">{order?.paymentTime ? new Date(order?.paymentTime).toLocaleString() : '-'}</Descriptions.Item>
                    <Descriptions.Item label="收款状态">
                        {order?.isGifted ? <Tag>赠送</Tag> : order?.isPaid === false ? <Tag color="red">未收款</Tag> :
                            <Tag color="green">已收款</Tag>}
                    </Descriptions.Item>
                </Descriptions>
            </Card>

            {order?.review ? (
                <Card
                    title="客户评价"
                    loading={loading}
                    extra={<Space>
                        <Tag color={Number(order.review.score || 0) >= 4 ? 'green' : Number(order.review.score || 0) >= 3 ? 'gold' : 'red'}>
                            {Number(order.review.score || 0) >= 4 ? '好评' : Number(order.review.score || 0) >= 3 ? '中评' : '差评'}
                        </Tag>
                        {order.review.anonymous ? <Tag>匿名评价</Tag> : null}
                    </Space>}
                >
                    <Descriptions bordered size="small" column={isMobile ? 1 : 2}>
                        <Descriptions.Item label="综合评分">{readOnlyReviewScore(order.review.score)}</Descriptions.Item>
                        <Descriptions.Item label="提交时间">{order.review.createdAt ? dayjs(order.review.createdAt).format('YYYY-MM-DD HH:mm:ss') : '-'}</Descriptions.Item>
                        <Descriptions.Item label="体验标签" span={isMobile ? 1 : 2}>
                            <Space wrap>{(Array.isArray(order.review.tags) ? order.review.tags : []).map((tag: string) => <Tag color="blue" key={tag}>{tag}</Tag>)}{!Array.isArray(order.review.tags) || !order.review.tags.length ? '-' : null}</Space>
                        </Descriptions.Item>
                        <Descriptions.Item label="综合评价内容" span={isMobile ? 1 : 2}>
                            <Typography.Paragraph style={{margin: 0, whiteSpace: 'pre-wrap'}}>{order.review.content || '未填写'}</Typography.Paragraph>
                        </Descriptions.Item>
                    </Descriptions>

                    <Divider orientation="left">服务者评价</Divider>
                    {Array.isArray(order.playerEvaluations) && order.playerEvaluations.length ? (
                        <Row gutter={[12, 12]}>
                            {order.playerEvaluations.map((item: any) => <Col xs={24} lg={12} key={item.id}>
                                <Card size="small" type="inner" title={<Space>
                                    <Avatar size="small" src={item.player?.avatar}>{item.player?.name?.[0]}</Avatar>
                                    <span>{item.player?.name || `服务者 #${item.playerUserId}`}</span>
                                    <Tag color={Number(item.score || 0) >= 4 ? 'green' : Number(item.score || 0) >= 3 ? 'gold' : 'red'}>{item.ratingLabel || '-'}</Tag>
                                </Space>}>
                                    <Descriptions size="small" column={1}>
                                        <Descriptions.Item label="技术评价">{readOnlyReviewScore(item.technicalScore)}</Descriptions.Item>
                                        <Descriptions.Item label="服务评价">{readOnlyReviewScore(item.serviceScore)}</Descriptions.Item>
                                        <Descriptions.Item label="综合评价">{readOnlyReviewScore(item.comprehensiveScore)}</Descriptions.Item>
                                        <Descriptions.Item label="文字评价"><Typography.Paragraph style={{margin: 0, whiteSpace: 'pre-wrap'}}>{item.reviewRemark || '未填写'}</Typography.Paragraph></Descriptions.Item>
                                    </Descriptions>
                                </Card>
                            </Col>)}
                        </Row>
                    ) : <Typography.Text type="secondary">没有服务者评价</Typography.Text>}

                    <Divider orientation="left">客服评价</Divider>
                    {order.dispatcherReview ? (
                        <Descriptions bordered size="small" column={isMobile ? 1 : 2}>
                            <Descriptions.Item label="客服">{order.dispatcherReview.dispatcherUserName || `#${order.dispatcherReview.dispatcherUserId || '-'}`}</Descriptions.Item>
                            <Descriptions.Item label="综合评分">{readOnlyReviewScore(order.dispatcherReview.comprehensiveScore ?? order.dispatcherReview.score)}</Descriptions.Item>
                            <Descriptions.Item label="响应及时">{readOnlyReviewScore(order.dispatcherReview.responseScore)}</Descriptions.Item>
                            <Descriptions.Item label="服务评价">{readOnlyReviewScore(order.dispatcherReview.serviceScore)}</Descriptions.Item>
                            <Descriptions.Item label="文字评价" span={isMobile ? 1 : 2}><Typography.Paragraph style={{margin: 0, whiteSpace: 'pre-wrap'}}>{order.dispatcherReview.content || '未填写'}</Typography.Paragraph></Descriptions.Item>
                        </Descriptions>
                    ) : <Typography.Text type="secondary">没有客服评价</Typography.Text>}
                </Card>
            ) : null}

            {order?.status !== 'REFUNDED' && !hideCurrentParticipants ? (
                <Card title="当前参与者（本轮）" loading={loading}>
                    <Table rowKey="id" columns={participantColumns as any} dataSource={participantRows}
                           pagination={false}/>
                    {!currentDispatch?.id ? (
                        <div style={{marginTop: 12}}>
                            <Tag color="orange">当前还未派单</Tag>
                        </div>
                    ) : null}
                </Card>
            ) : null}

            <Card title="历史参与者（按轮次）" loading={loading}>
                <Table
                    rowKey="id"
                    columns={historyColumns as any}
                    dataSource={historyDispatches}
                    pagination={false}
                    scroll={{x: 1100}}
                    expandable={{
                        expandedRowRender: (dispatchRow: any) => {
                            const parts = Array.isArray(dispatchRow?.participants) ? dispatchRow.participants : [];
                            const data = parts.map((p: any) => ({
                                ...p,
                                dispatchId: dispatchRow.id,
                                dispatchStatus: dispatchRow.status,
                            }));
                            // ✅ 存单后修复入口（方案 B）：仅 ARCHIVED 轮可见（保底单）且需要订单也是存单状态
                            // const canArchFix = String(order?.status) === 'ARCHIVED' &&
                            //     isGuaranteed && String(dispatchRow?.status) === 'ARCHIVED' &&
                            //     Array.isArray(dispatchRow?.participants) &&
                            //     dispatchRow.participants.length > 0;
                            const canArchFix = canFixArchivedProgress && String(order?.status) === 'ARCHIVED' && (isGuaranteed || isHourly) &&
                                String(dispatchRow?.status) === 'ARCHIVED' &&
                                Array.isArray(dispatchRow?.participants) &&
                                dispatchRow.participants.length > 0;

                            const ArchFixBar = canArchFix ? (
                                <div style={{marginBottom: 10}}>
                                    <Tag color="gold" style={{borderRadius: 999, marginRight: 8}}>
                                        {isGuaranteed ? '存单修复：修改本轮总保底进度（万），系统将均分给本轮成员' : ''}
                                        {isHourly ? '存单修复：修改本轮总时长，系统将同步调整本轮参与成员时长' : ''}
                                    </Tag>
                                    <Button size="small" onClick={() => openArchFix(dispatchRow)}
                                            style={{borderRadius: 10}}>
                                        {`修复本轮${isGuaranteed ? '保底' : '时长'}`}
                                    </Button>
                                </div>
                            ) : null;


                            return (
                                <>
                                    {ArchFixBar}
                                    <Table
                                        rowKey="id"
                                        columns={historyParticipantColumns as any}
                                        dataSource={data}
                                        pagination={false}
                                        size="small"
                                    />
                                </>
                            );
                        },
                    }}
                />
            </Card>
            {ReconcileHintBlock}
            {/*
                低权重模块：本单收益概览（仅展示，方便随手查看）
                - 不参与业务决策；不影响任何表单/派单/结算
                - 默认折叠，避免占用主流程视觉空间
             */}
            <Collapse
                defaultActiveKey={[]}
                items={[
                    {
                        key: 'earningsSummary',
                        label: '收益概览（参考）',
                        children: (
                            <Space direction="vertical" size={12} style={{width: '100%'}}>
                                <Space size={8} wrap>
                                    <Tag style={{borderRadius: 999}}>订单收入：¥{earningsSummary.income}</Tag>

                                    <Tag color="green" style={{borderRadius: 999}}>
                                        订单成本(总支出)：¥{earningsSummary.payoutIncome}
                                    </Tag>

                                    <Tag color="gold" style={{borderRadius: 999}}>
                                        续单分红：¥{earningsSummary.renewalBonus}
                                    </Tag>

                                    <Tag color="red" style={{borderRadius: 999}}>
                                        打手炸单贡献收益：¥{earningsSummary.payoutExpenseAbs}
                                    </Tag>

                                    <Tag
                                        color={(earningsSummary.platformSuggested ?? earningsSummary.platform) >= 0 ? 'green' : 'red'}
                                        style={{borderRadius: 999}}
                                    >
                                        平台净额：¥{(earningsSummary.platformSuggested ?? earningsSummary.platform)}
                                    </Tag>
                                </Space>

                                <Table
                                    size="small"
                                    rowKey="userId"
                                    pagination={false}
                                    dataSource={earningsSummary.perUserList}
                                    columns={[
                                        {
                                            title: '参与者',
                                            dataIndex: 'name',
                                            render: (_: any, r: any) => `${r.name}（${maskPhone(r.phone)}）`,
                                        },
                                        {
                                            title: '收益',
                                            dataIndex: 'income',
                                            align: 'right',
                                            render: (v: any) => {
                                                const n = Number(v ?? 0);
                                                return (
                                                    <span style={{color: '#389e0d', fontWeight: 500}}>¥{n}</span>
                                                );
                                            },
                                        },
                                        {
                                            title: '支出',
                                            dataIndex: 'expense',
                                            align: 'right',
                                            render: (v: any) => {
                                                const n = Number(v ?? 0);
                                                return (
                                                    <span style={{color: '#cf1322', fontWeight: 500}}>-¥{n}</span>
                                                );
                                            },
                                        },
                                        {
                                            title: '净额',
                                            dataIndex: 'net',
                                            align: 'right',
                                            render: (v: any) => {
                                                const n = Number(v ?? 0);
                                                return (
                                                    <span
                                                        style={{
                                                            color: n >= 0 ? '#389e0d' : '#cf1322',
                                                            fontWeight: 600,
                                                        }}
                                                    >¥{n}</span>
                                                );
                                            },
                                        },
                                    ] as any}
                                />

                            </Space>
                        ),
                    },
                ]}
            />
        </Space>
    );
    // ===== Mobile：更 App 化布局 =====
    const MobileView = (
        <div style={{paddingBottom: 'calc(76px + env(safe-area-inset-bottom))', maxWidth: 680, margin: '0 auto', minHeight: '100dvh'}}>
            <Space direction="vertical" size={12} style={{width: '100%'}}>
                {MobileHeader}

                <Tabs
                    defaultActiveKey="overview"
                    items={[
                        {
                            key: 'overview',
                            label: '概览',
                            children: (
                                <Space direction="vertical" size={12} style={{width: '100%'}}>
                                    {/* ✅ 你要的：小票入口放第一页（概览） */}
                                    {MobileQuickActions}
                                    {MobileInfo}
                                    {ReconcileHintBlock}
                                    <Space direction="vertical" size={12} style={{width: '100%'}}>
                                        {order?.status !== 'REFUNDED' && !hideCurrentParticipants ? MobileParticipantsBlock : null}
                                    </Space>

                                    <Collapse
                                        defaultActiveKey={[]}
                                        items={[{
                                            key: 'earningsSummaryM',
                                            label: '收益概览（参考）',
                                            children: (
                                                <Space direction="vertical" size={10} style={{width: '100%'}}>
                                                    <Space size={8} wrap>
                                                        <Tag
                                                            style={{borderRadius: 999}}>收入：¥{earningsSummary.income}</Tag>
                                                        <Tag
                                                            style={{borderRadius: 999}}>支出：¥{earningsSummary.payout}</Tag>
                                                        <Tag color="gold" style={{borderRadius: 999}}>
                                                            续单：¥{earningsSummary.renewalBonus}
                                                        </Tag>
                                                        <Tag color={earningsSummary.platform >= 0 ? 'green' : 'red'}
                                                             style={{borderRadius: 999}}>
                                                            平台：¥{earningsSummary.platform}
                                                        </Tag>
                                                    </Space>
                                                </Space>
                                            ),
                                        }]}
                                    />
                                </Space>
                            ),
                        },
                        {
                            key: 'history',
                            label: '历史',
                            children: <Space direction="vertical" size={12}
                                             style={{width: '100%'}}>{MobileHistory}</Space>,
                        },
                        {
                            key: 'more',
                            label: '更多',
                            children: (
                                <Space direction="vertical" size={12} style={{width: '100%'}}>
                                    <Card style={cardStyleMobile} bodyStyle={cardBodyMobile}>
                                        <Space direction="vertical" size={10} style={{width: '100%'}}>
                                            {canUseReceipt ? <Button block icon={<FileImageOutlined/>}
                                                    loading={paymentCodeLoading}
                                                    onClick={() => showPaymentCodeInsteadOfReceipt ? void openPaymentCode() : openReceipt('customer')}
                                                    style={{borderRadius: 14, height: 44}}>
                                                {showPaymentCodeInsteadOfReceipt ? '生成付款码' : '订单小票'}
                                            </Button> : null}

                                            {canShowRefund ? (
                                                <>
                                                    <Button danger block onClick={openRefundModal}
                                                            style={{borderRadius: 14, height: 44}}>
                                                        {regularHourly ? '退款 / 退差额' : '退款'}
                                                    </Button>
                                                </>
                                            ) : null}
                                            {canRefund && pendingManualRefund ? (
                                                <Button danger type="primary" block onClick={openManualRefundConfirmation}
                                                        style={{borderRadius: 14, height: 44}}>
                                                    确认已线下退款
                                                </Button>
                                            ) : null}

                                            {canEditOrder ? <Button
                                                type="primary"
                                                block
                                                icon={<EditOutlined/>}
                                                disabled={forbidEdit}
                                                onClick={openEditModal}
                                                style={{borderRadius: 14, height: 44}}
                                            >
                                                编辑订单
                                            </Button> : null}
                                        </Space>
                                    </Card>
                                </Space>
                            ),
                        },
                    ]}
                />

                {/* 底部固定操作条：更像 App */}
                <div
                    style={{
                        position: 'fixed',
                        left: 0,
                        right: 0,
                        bottom: 0,
                        padding: '10px 12px calc(10px + env(safe-area-inset-bottom))',
                        background: 'var(--bc-surface)',
                        backdropFilter: 'blur(10px)',
                        borderTop: '1px solid rgba(0,0,0,0.06)',
                        zIndex: 99,
                    }}
                >
                    <Space style={{width: '100%', justifyContent: 'space-between'}}>
                        {canDispatchOrder ? <Tooltip title={!canDispatch ? dispatchDisabledReason : ''}>
                            <Button
                                type="primary"
                                icon={<ThunderboltOutlined/>}
                                disabled={!canDispatch || forbidEdit}
                                onClick={openDispatchModal}
                                style={{borderRadius: 14, flex: 1, height: 44}}
                            >
                                {primaryActionText}
                            </Button>
                        </Tooltip> : null}

                        {access.canViewOrdersList && <Button onClick={() => history.push('/orders')} icon={<ProfileOutlined/>}
                                style={{borderRadius: 14, height: 44}}>
                            订单
                        </Button>}

                        {access.canViewWalletOverview && <Button onClick={() => history.push('/wallet/overview')} icon={<WalletOutlined/>}
                                style={{borderRadius: 14, height: 44}}>
                            钱包
                        </Button>}
                    </Space>
                </div>
            </Space>
        </div>
    );

    return (
        <PageContainer
            title={isMobile ? false : undefined}
            style={isMobile ? {padding: 0, maxWidth: '100%'} : undefined}
        >
            {isMobile ? MobileView : DesktopView}

            {/* 派单 / 更新参与者：PC 用 Modal；Mobile 用 Drawer bottom sheet */}
            {isMobile ? (
                <Drawer
                    title={
                        currentDispatch?.id && (currentDispatch.status === 'WAIT_ASSIGN' || currentDispatch.status === 'WAIT_ACCEPT')
                            ? '更新参与者'
                            : '派单'
                    }
                    placement="bottom"
                    height="72vh"
                    open={dispatchModalOpen}
                    onClose={() => setDispatchModalOpen(false)}
                    destroyOnClose
                    extra={(canDispatchOrder || canUpdateParticipants) ? (
                        <Button type="primary" onClick={submitDispatchOrUpdate} loading={dispatchSubmitting}
                                style={{borderRadius: 12}}>
                            确认
                        </Button>
                    ) : null}
                >
                    <div style={{marginBottom: 12}}>
                        <div style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            marginBottom: 6
                        }}>
                            <span>选择打手（仅空闲可选，最多 2 人）</span>
                            <Button size="small" onClick={() => fetchPlayers('')} icon={<ReloadOutlined/>}>
                                刷新
                            </Button>
                        </div>
                        <Select
                            mode="multiple"
                            value={selectedPlayers}
                            onChange={(vals) => {
                                if (vals.length > MAX_PLAYERS) {
                                    message.warning(`最多选择 ${MAX_PLAYERS} 名打手`);
                                    setSelectedPlayers(vals.slice(0, MAX_PLAYERS));
                                    return;
                                }
                                setSelectedPlayers(vals as number[]);
                            }}
                            showSearch
                            filterOption={false}
                            onSearch={(v) => fetchPlayers(v)}
                            loading={playerLoading}
                            options={playerOptions}
                            placeholder="输入姓名/手机号筛选"
                            style={{width: '100%'}}
                        />
                    </div>

                    <div>
                        <div style={{marginBottom: 6}}>备注（可选）</div>
                        <Input
                            value={dispatchRemark}
                            onChange={(e) => setDispatchRemark(e.target.value)}
                            placeholder="例如：客户指定/换号/紧急"
                            allowClear
                        />
                    </div>

                    {currentDispatch?.id && (currentDispatch.status === 'WAIT_ASSIGN' || currentDispatch.status === 'WAIT_ACCEPT') ? (
                        <div style={{marginTop: 12}}>
                            <Tag color="gold" style={{borderRadius: 999}}>
                                提示：若已有打手接单，将禁止修改参与者（请存单后重新派单）。
                            </Tag>
                        </div>
                    ) : null}
                </Drawer>
            ) : (
                <Modal
                    title={
                        currentDispatch?.id && (currentDispatch.status === 'WAIT_ASSIGN' || currentDispatch.status === 'WAIT_ACCEPT')
                            ? '更新参与者'
                            : '派单'
                    }
                    open={dispatchModalOpen}
                    onCancel={() => setDispatchModalOpen(false)}
                    onOk={submitDispatchOrUpdate}
                    confirmLoading={dispatchSubmitting}
                    destroyOnClose
                >
                    <div style={{marginBottom: 12}}>
                        <div style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            marginBottom: 6
                        }}>
                            <span>选择打手（仅空闲可选，最多 2 人）</span>
                            <Button size="small" onClick={() => fetchPlayers('')} icon={<ReloadOutlined/>}>
                                刷新
                            </Button>
                        </div>
                        <Select
                            mode="multiple"
                            value={selectedPlayers}
                            onChange={(vals) => {
                                if (vals.length > MAX_PLAYERS) {
                                    message.warning(`最多选择 ${MAX_PLAYERS} 名打手`);
                                    setSelectedPlayers(vals.slice(0, MAX_PLAYERS));
                                    return;
                                }
                                setSelectedPlayers(vals as number[]);
                            }}
                            showSearch
                            filterOption={false}
                            onSearch={(v) => fetchPlayers(v)}
                            loading={playerLoading}
                            options={playerOptions}
                            placeholder="输入姓名/手机号筛选"
                            style={{width: '100%'}}
                        />
                    </div>

                    <div>
                        <div style={{marginBottom: 6}}>备注（可选）</div>
                        <Input
                            value={dispatchRemark}
                            onChange={(e) => setDispatchRemark(e.target.value)}
                            placeholder="例如：客户指定/换号/紧急"
                            allowClear
                        />
                    </div>

                    {currentDispatch?.id && (currentDispatch.status === 'WAIT_ASSIGN' || currentDispatch.status === 'WAIT_ACCEPT') ? (
                        <div style={{marginTop: 12}}>
                            <Tag color="gold" style={{borderRadius: 999}}>
                                提示：若已有打手接单，将禁止修改参与者（请存单后重新派单）。
                            </Tag>
                        </div>
                    ) : null}
                </Modal>
            )}

            {/* 小时单补收：修改实付金额 */}
            <Modal
                open={finishOpen}
                title={finishMode === 'ARCHIVE' ? '客服存单' : '客服结单'}
                onCancel={() => setFinishOpen(false)}
                onOk={submitFinish}
                confirmLoading={finishSubmitting}
                destroyOnClose
                width={isMobile ? '96vw' : 720}
            >
                <Form form={finishForm} layout="vertical">
                    {String(order?.customerIdentifierType || 'GAME_ID').toUpperCase() === 'ALIAS' && !/^\d+$/.test(String(order?.customerGameId || '').trim()) ? (
                        <>
                            <Alert
                                type="info"
                                showIcon
                                style={{ marginBottom: 12 }}
                                message="该订单暂未记录客户准确游戏ID"
                                description={`客户原始标识：${String(order?.customerOriginalIdentifier || '-').trim()}。客服可直接存单或结单；如已取得数字ID，可在下方补录。`}
                            />
                            <Form.Item
                                name="customerGameId"
                                label="客户准确游戏ID（选填）"
                                rules={[
                                    { pattern: /^\d+$/, message: '准确游戏ID只能填写纯数字，请勿填写昵称、房间号或其他符号' },
                                ]}
                            >
                                <Input inputMode="numeric" maxLength={64} placeholder="不知道可留空，不影响客服操作" allowClear />
                            </Form.Item>
                        </>
                    ) : null}

                    {currentDispatch && isHourly ? (
                        <>
                            <Divider style={{ marginTop: 0 }}>小时单</Divider>
                            {(() => {
                                const startAt = getHourlyStartAt(currentDispatch);
                                const nowAt = dayjs(tick);
                                const diffMinutesRaw = nowAt.diff(startAt, 'minute');
                                const { diffMinutes, hours } = calcHourlyChargeHours(diffMinutesRaw);
                                const opt = String(watchedDeductMinutesOption || '');
                                let deductMinutes = 0;

                                if (/^M\d+$/.test(opt)) {
                                    deductMinutes = Number(opt.slice(1)) || 0;
                                } else if (opt === 'CUSTOM') {
                                    deductMinutes = Number(watchedDeductMinutesCustom || 0) || 0;
                                } else if (opt === 'ALL') {
                                    deductMinutes = diffMinutes;
                                }

                                deductMinutes = Math.max(0, Math.min(diffMinutes, Math.floor(deductMinutes)));
                                const afterMinutes = Math.max(0, diffMinutes - deductMinutes);
                                let afterHours = 0;
                                if (afterMinutes > 0) {
                                    afterHours = calcHourlyChargeHours(afterMinutes).hours;
                                }

                                return (
                                    <div style={{ marginBottom: 10, lineHeight: 1.9 }}>
                                        <div style={{ color: 'var(--bc-muted)' }}>
                                            接单时间：<Tag>{startAt.format('YYYY-MM-DD HH:mm')}</Tag>
                                        </div>
                                        <div style={{ color: 'var(--bc-muted)' }}>
                                            当前时间：<Tag>{nowAt.format('YYYY-MM-DD HH:mm')}</Tag>
                                        </div>
                                        <div style={{ marginTop: 6 }}>
                                            <Tag color="gold">已进行</Tag>
                                            <span style={{ fontWeight: 700 }}>{diffMinutes}</span> 分钟
                                            <span style={{ marginLeft: 10 }} />
                                            <Tag color="blue">计费时长</Tag>
                                            <span style={{ fontWeight: 800, fontSize: 16 }}>{hours}</span> 小时
                                        </div>
                                        <div style={{ marginTop: 6 }}>
                                            <Tag color="red">本次减免</Tag>
                                            <span style={{ fontWeight: 700 }}>{deductMinutes}</span> 分钟
                                            <span style={{ marginLeft: 10 }} />
                                            <Tag color="green">减免后</Tag>
                                            <span style={{ fontWeight: 800, fontSize: 16 }}>{afterHours}</span> 小时
                                            <span style={{ color: 'var(--bc-muted)', marginLeft: 6 }}>/ {afterMinutes} 分钟</span>
                                        </div>
                                        <div style={{ marginTop: 8, fontSize: 12, color: 'var(--bc-muted)' }}>
                                            规则：0-18分钟不计算；18-45分钟计0.5小时；大于45分钟计1小时；非全免时最低计时0.5小时
                                        </div>
                                    </div>
                                );
                            })()}

                            <Form.Item name="deductMinutesOption" label="减免选项（可选）">
                                <Select
                                    allowClear
                                    placeholder="选择减免时长（或全免/自定义）"
                                    options={[
                                        { label: '减免 10 分钟', value: 'M10' },
                                        { label: '减免 20 分钟', value: 'M20' },
                                        { label: '减免 30 分钟', value: 'M30' },
                                        { label: '减免 60 分钟', value: 'M60' },
                                        { label: '全免（扣到 0）', value: 'ALL' },
                                        { label: '手动输入分钟数', value: 'CUSTOM' },
                                    ]}
                                />
                            </Form.Item>

                            {String(watchedDeductMinutesOption || '') === 'CUSTOM' ? (
                                <Form.Item
                                    name="deductMinutesCustom"
                                    label="自定义减免时长(分钟)"
                                    rules={[{ required: true, message: '请输入自定义减免分钟' }]}
                                >
                                    <InputNumber style={{ width: '100%' }} min={0} step={1} placeholder="例如：90" />
                                </Form.Item>
                            ) : null}
                        </>
                    ) : null}

                    {currentDispatch && isGuaranteed ? (
                        <>
                            <Divider style={{ marginTop: 0 }}>保底单</Divider>

                            {finishMode === 'COMPLETE' ? (
                                <Card size="small" style={{ marginBottom: 12 }}>
                                    <div style={{ color: 'var(--bc-muted)', fontSize: 12 }}>
                                        本轮结单将按剩余保底兜底补齐。当前剩余：
                                    </div>
                                    <div style={{ fontSize: 18, fontWeight: 600 }}>
                                        {guaranteedCompleteRemainingWan == null ? '-' : guaranteedCompleteRemainingWan} 万
                                    </div>
                                </Card>
                            ) : (
                                <Form.Item
                                    name="totalProgressWan"
                                    label="本轮总保底进度(万)"
                                    rules={[{ required: true, message: '请填写本轮总保底进度' }]}
                                >
                                    <InputNumber style={{ width: '100%' }} />
                                </Form.Item>
                            )}

                            {finishMode === 'ARCHIVE' ? (
                                <div style={{ color: 'var(--bc-muted)', fontSize: 12, marginTop: -6 }}>
                                    系统会按参与者人数均分：当前每人约 {(Number(watchedTotalProgressWan || 0) / (participantsActive(currentDispatch).length || 1)).toFixed(2)} 万
                                </div>
                            ) : null}
                        </>
                    ) : null}

                    <Form.Item
                        name="remark"
                        label="处理原因"
                        rules={[{ required: true, message: `请填写客服${finishMode === 'ARCHIVE' ? '存单' : '结单'}原因` }]}
                    >
                        <Input.TextArea rows={3} placeholder="异常说明/备注" />
                    </Form.Item>
                </Form>
            </Modal>

            <Modal
                open={forceActionOpen}
                title={
                    forceActionMode === 'ADMIN_ACCEPT'
                        ? '客服代接单'
                        : forceActionMode === 'ROLLBACK_ACCEPTED'
                            ? '回退到接单中'
                            : '回退到存单'
                }
                onCancel={() => setForceActionOpen(false)}
                onOk={submitForceAction}
                confirmLoading={forceActionSubmitting}
                destroyOnClose
            >
                <Form layout="vertical">
                    <Form.Item
                        label="处理原因"
                        required
                        extra="该原因会进入订单操作日志，用于审计追溯。"
                    >
                        <Input.TextArea
                            rows={4}
                            value={forceActionRemark}
                            onChange={(e) => setForceActionRemark(e.target.value)}
                            placeholder="请填写本次客服强制处理的具体原因"
                        />
                    </Form.Item>
                </Form>
            </Modal>

            {/* 小时单补收：修改实付金额 */}
            <Modal
                title="小时单补收：修改实付金额"
                open={paidModalOpen}
                onCancel={() => setPaidModalOpen(false)}
                onOk={submitPaidAmount}
                confirmLoading={paidSubmitting}
                destroyOnClose
            >
                <Form form={paidForm} layout="vertical">
                    <Form.Item
                        name="paidAmount"
                        label="补收后累计实收（元）"
                        extra={`当前实收 ¥${toNum(order?.paidAmount).toFixed(2)}，请填写原实收加本次补收的总额。`}
                        rules={[
                            {required: true, message: '请输入实付金额'},
                            () => ({
                                validator: async (_, v) => {
                                    const nv = Number(v);
                                    if (!Number.isFinite(nv) || nv < 0) throw new Error('金额非法');
                                    if (order?.paidAmount != null && nv < Number(order?.paidAmount)) {
                                        throw new Error('仅允许增加（超时补收），不允许减少');
                                    }
                                },
                            }),
                        ]}
                    >
                        <InputNumber min={0} precision={2} style={{width: '100%'}}/>
                    </Form.Item>

                    <Form.Item name="remark" label="补收说明（建议填写）">
                        <Input placeholder="例如：超时 30 分钟补收 ¥20" allowClear/>
                    </Form.Item>
                    <Form.Item
                        name="confirmPaid"
                        valuePropName="checked"
                        extra="勾选后会将订单标记为已收款，并写入付款时间"
                    >
                        <Checkbox>勾选后即视为订单已收款入账</Checkbox>
                    </Form.Item>

                    <Tag color="blue" style={{borderRadius: 999}}>该操作会写入操作日志（UPDATE_PAID_AMOUNT）。</Tag>
                </Form>
            </Modal>

            {/* 调整收益 */}
            {/*<Modal*/}
            {/*    title="调整实际收益（奖惩/纠错）"*/}
            {/*    open={adjustOpen}*/}
            {/*    onCancel={() => setAdjustOpen(false)}*/}
            {/*    onOk={submitAdjust}*/}
            {/*    confirmLoading={adjustSubmitting}*/}
            {/*    destroyOnClose*/}
            {/*>*/}
            {/*    <Form form={adjustForm} layout="vertical">*/}
            {/*        <Form.Item*/}
            {/*            name="finalEarnings"*/}
            {/*            label="实际收益"*/}
            {/*            rules={[*/}
            {/*                {required: true, message: '请输入实际收益'},*/}
            {/*                () => ({*/}
            {/*                    validator: async (_, val) => {*/}
            {/*                        const n = Number(val);*/}
            {/*                        if (!Number.isFinite(n)) throw new Error('金额非法');*/}
            {/*                    },*/}
            {/*                }),*/}
            {/*            ]}*/}
            {/*        >*/}
            {/*            <InputNumber precision={2} style={{width: '100%'}}/>*/}
            {/*        </Form.Item>*/}
            {/*        <Form.Item name="remark" label="调整原因（必填建议）" rules={[{required: true, message: '请填写调整原因'}]}>*/}
            {/*            <Input placeholder="例如：违规扣款/优秀奖励/客服补偿" allowClear/>*/}
            {/*        </Form.Item>*/}
            {/*        <Tag color="gold" style={{borderRadius: 999}}>该操作会写入操作日志（ADJUST_SETTLEMENT）。</Tag>*/}
            {/*    </Form>*/}
            {/*</Modal>*/}

            {/* 退款 */}
            <Modal
                open={refundOpen}
                onCancel={() => setRefundOpen(false)}
                onOk={submitRefund}
                confirmLoading={refundLoading}
                title={regularHourly ? '小时单退款' : '订单退款'}
                okButtonProps={{ disabled: !refundAmount || refundAmount > refundMaxAmount }}
                okText={Number(refundAmount) > 0 && Number(refundAmount) < refundMaxAmount ? '确认部分退款' : '确认退款'}
            >
                <Space direction="vertical" size={12} style={{width: '100%'}}>
                    {regularHourly && <Alert type="info" message="时长不足可直接退差额，保留原单和派单记录。请按实际应退金额填写。" />}
                    <Space wrap>
                        <Typography.Text strong>退款金额</Typography.Text>
                        {regularHourly && <Button size="small" onClick={() => setRefundAmount(refundMaxAmount)}>填入全额</Button>}
                    </Space>
                    <InputNumber
                        style={{width: '100%'}}
                        min={0.01}
                        max={refundMaxAmount}
                        precision={2}
                        addonBefore="¥"
                        value={refundAmount as any}
                        onChange={(value) => setRefundAmount(value == null ? null : Number(value))}
                    />
                    <Typography.Text type="secondary">
                        {order?.manualHourlyPaidCents != null && <>含补收累计实付 ¥{(order.manualHourlyPaidCents / 100).toFixed(2)}，已登记退款 ¥{(order.manualHourlyPaidCents / 100 - refundMaxAmount).toFixed(2)}（包含待确认）。<br/></>}
                        当前最多可退 ¥{refundMaxAmount.toFixed(2)}；小于该金额即为部分退款。
                    </Typography.Text>

                    <Typography.Text strong>打手责任判定（部分退款必选）</Typography.Text>
                    <Radio.Group
                        value={refundStaffLiable}
                        onChange={(event) => {
                            const liable = Boolean(event.target.value);
                            setRefundStaffLiable(liable);
                            if (liable) setRefundLiableUserIds(refundRequiredLiableUserIds);
                        }}
                    >
                        <Space direction={isMobile ? 'vertical' : 'horizontal'}>
                            <Radio value={false}>打手无责</Radio>
                            <Radio value={true}>打手有责</Radio>
                        </Space>
                    </Radio.Group>

                    {Number(refundAmount || 0) > 0 && Number(refundAmount || 0) < refundMaxAmount - 0.009 ? (
                        <Alert
                            showIcon
                            type="warning"
                            message={refundStaffLiable === true
                                ? `退款后剩余 ¥${(refundMaxAmount - Number(refundAmount || 0)).toFixed(2)}；打手最终服务收益归零，其他分佣按剩余金额重算。`
                                : refundStaffLiable === false
                                  ? `退款后剩余 ¥${(refundMaxAmount - Number(refundAmount || 0)).toFixed(2)}；打手及其他分佣均按剩余金额重算。`
                                  : '请先选择打手有责或无责，才能执行部分退款。'}
                        />
                    ) : null}

                    {refundStaffLiable === true ? (
                        <Space direction="vertical" size={8} style={{width: '100%'}}>
                            <Typography.Text type="secondary">有责打手固定为本单全部打手（不可编辑）</Typography.Text>
                            <Select
                                mode="multiple"
                                style={{width: '100%'}}
                                options={refundStaffOptions}
                                value={refundLiableUserIds}
                                disabled
                            />
                        </Space>
                    ) : null}

                    <Checkbox
                        checked={refundHasCompensation}
                        onChange={(e) => setRefundHasCompensation(Boolean(e.target.checked))}
                    >
                        产生赔付（由本单打手共同承担）
                    </Checkbox>

                    {refundHasCompensation ? (
                        <InputNumber
                            style={{width: '100%'}}
                            min={0.1}
                            precision={2}
                            placeholder="请输入赔付金额"
                            value={refundCompensationAmount as any}
                            onChange={(v) => setRefundCompensationAmount(v == null ? null : Number(v))}
                        />
                    ) : null}

                    <Checkbox
                        checked={manualOfflineRefundCompleted}
                        onChange={(e) => setManualOfflineRefundCompleted(Boolean(e.target.checked))}
                    >
                        客户款项已由财务线下退回（不再调用原支付渠道）
                    </Checkbox>
                    {manualOfflineRefundCompleted ? (
                        <Alert
                            showIcon
                            type="warning"
                            message="确认后将直接结案退款并冲正本单收益，不会向支付渠道发起退款。"
                        />
                    ) : null}

                    <Input.TextArea
                        rows={3}
                        value={refundRemark}
                        onChange={(e) => setRefundRemark(e.target.value)}
                        placeholder={manualOfflineRefundCompleted ? '请填写线下退款凭证或备注（必填）' : '退款备注（可选）'}
                    />
                </Space>
            </Modal>

            <Modal
                open={manualRefundConfirmOpen}
                onCancel={() => setManualRefundConfirmOpen(false)}
                onOk={submitManualRefundConfirmation}
                confirmLoading={manualRefundConfirmLoading}
                okText="确认退款已完成"
                okButtonProps={{danger: true}}
                title="确认人工退款完成"
            >
                <Space direction="vertical" size={12} style={{width: '100%'}}>
                    <Alert
                        showIcon
                        type="warning"
                        message="请仅在客户款项已实际退回后确认"
                        description="确认后会将待人工退款转为退款已完成，并以当前确认时间计入财务退款流水；不会再次冲正订单收益或重复扣款。"
                    />
                    <Descriptions bordered size="small" column={1}>
                        <Descriptions.Item label="退款单号">{pendingManualRefund?.refundNo || '-'}</Descriptions.Item>
                        <Descriptions.Item label="退款金额">¥{Number(pendingManualRefund?.amount || 0).toFixed(2)}</Descriptions.Item>
                        <Descriptions.Item label="申请时间">
                            {pendingManualRefund?.createdAt ? dayjs(pendingManualRefund.createdAt).format('YYYY-MM-DD HH:mm:ss') : '-'}
                        </Descriptions.Item>
                    </Descriptions>
                    <Input.TextArea
                        rows={3}
                        maxLength={500}
                        showCount
                        value={manualRefundConfirmRemark}
                        onChange={(event) => setManualRefundConfirmRemark(event.target.value)}
                        placeholder="请填写退款凭证号、退款渠道或其他可核查说明（必填）"
                    />
                </Space>
            </Modal>

            {/* 编辑订单 */}
            <OrderUpsertModal
                open={editOpen}
                title="编辑订单"
                initialValues={{
                    id: order?.id,
                    isPaid: order?.isPaid,
                    projectId: order?.projectId,
                    receivableAmount: order?.receivableAmount,
                    paidAmount: order?.paidAmount,
                    settlementAmount: (() => {
                        const explicit = toNum(order?.settlementBaseAmount);
                        if (explicit > 0) return explicit;
                        const paid = toNum(order?.paidAmount);
                        if (paid > 0) return paid;
                        const receivable = toNum(order?.receivableAmount);
                        if (receivable > 0) return receivable;
                        const original = toNum(order?.originalAmount);
                        if (original > 0) return original;
                        return 0;
                    })(),
                    customerGameId: order?.customerGameId,
                    orderTime: order?.orderTime,
                    paymentTime: order?.paymentTime,
                    csRate: order?.csRate,
                    inviteRate: order?.inviteRate,
                    inviter: order?.inviter,
                    customClubRate: order?.customClubRate,
                    remark: '',
                }}
                onCancel={() => setEditOpen(false)}
                onSubmit={async (payload) => {
                    await updateOrder(payload);
                    setEditOpen(false);
                    loadDetail();
                }}
            />


            {/* ==========================
                存单后修复（方案 B）：仅 ARCHIVED 轮
                - 修改“本轮总保底进度（万）”，系统均分给本轮成员
                - 仅影响该轮 participants.progressBaseWan（落库），然后剩余保底会随之变化（页面已按详情重新计算）
                isHourly 判断小时单
                isHourly 判断小时单
               ========================== */}
            <Modal
                open={archFixOpen}
                title={`存单修复：第 ${archFixDispatch?.round ?? '-'} 轮${isHourly ? '（调整小时单时长）' : '（总保底进度均分）'}`}
                onCancel={() => setArchFixOpen(false)}
                onOk={submitArchFix}
                confirmLoading={archFixSubmitting}
                okText="保存"
                destroyOnClose
            >
                <Space direction="vertical" size={10} style={{width: '100%'}}>
                    <Typography.Text type="secondary">
                        说明：仅对“存单”轮开放修复入口。你只需要输入本轮总进度（万）/时长，系统会根据订单类型调整本轮所有成员。
                    </Typography.Text>

                    <div>
                        <div style={{marginBottom: 6}}>
                            {isHourly ? '本轮计费时长（小时）' : '本轮总保底进度（万，允许负数）'}
                        </div>

                        <InputNumber
                            style={{width: '220px'}}
                            precision={isHourly ? 1 : 0}
                            step={isHourly ? 0.5 : 1}
                            value={archFixValue}
                            addonAfter={isHourly ? '小时' : '万/哈夫币'}
                            onChange={(v) => {
                                if (isHourly) {
                                    const n = Number(v ?? 0);
                                    if (!Number.isFinite(n)) {
                                        setArchFixValue(0);
                                        return;
                                    }
                                    // 向最接近的 0.5 对齐
                                    const fixed = Math.round(n * 2) / 2;
                                    setArchFixValue(fixed);
                                } else {
                                    setArchFixValue(Number(v ?? 0))
                                }
                            }}
                        />

                        <div style={{marginTop: 6, fontSize: 12, opacity: 0.65}}>
                            本轮成员数：
                            {Array.isArray(archFixDispatch?.participants)
                                ? archFixDispatch.participants.length
                                : 0}人参与 <br/>
                            注意：{isHourly ? '小时单最小单位为0.5小时' : '保底单存单最低大于30万'}
                        </div>
                    </div>

                    <Tag color="gold" style={{borderRadius: 999}}>
                        注意：这是“纠错/修复”入口，不可逆。请务必和参与成员与客户核对确认后再保存。
                    </Tag>
                </Space>
            </Modal>

            {/* ==========================
                工具：钱包对齐 / 重新结算（低权重入口）
                ========================== */}
            <Drawer
                open={toolsOpen}
                title="工具：重新结算 / 钱包对齐"
                placement="right"
                width={isMobile ? '100vw' : 640}
                onClose={() => {
                    setToolsOpen(false)
                    setDebugJsonEnabled(false);
                }}
                destroyOnClose
                bodyStyle={{padding: 16, overflow: 'auto'}}
            >
                <Space direction="vertical" size={12} style={{width: '100%'}}>
                    <Card size="small" style={{borderRadius: 14}} bodyStyle={{padding: 12}}>
                        <Space align="center" size={8}>
                            <Switch
                                checked={debugJsonEnabled}
                                onChange={(v) => setDebugJsonEnabled(v)}
                            />
                            <Typography.Text type="secondary">
                                调试模式（显示原始 JSON，仅研发/主管使用）
                            </Typography.Text>
                        </Space>
                        <Space direction="vertical" size={10} style={{width: '100%'}}>
                            <Typography.Text strong>操作备注（可选）</Typography.Text>
                            <Input.TextArea
                                value={toolsRemark}
                                onChange={(e) => setToolsRemark(e.target.value)}
                                rows={3}
                                placeholder="用于审计追溯：例如“客户投诉核对后修复结算/补收后重新计算”等"
                            />
                            <div>
                                <Typography.Text strong>重算结算金额</Typography.Text>
                                <Typography.Text type="secondary" style={{display: 'block', marginBottom: 8, fontSize: 12}}>
                                    为空时按订单当前结算金额兜底；老数据 0/空值则按实付金额兜底。
                                </Typography.Text>
                                {isHourly && !order?.customerUserId && !order?.isGifted && (
                                    <Radio.Group style={{marginBottom: 8}} value={recalcBasis} onChange={(event) => {
                                        setRecalcBasis(event.target.value);
                                        setRepairPreview(null);
                                        setRecalcResult(null);
                                        setToolsResult(null);
                                        setToolsStep('INIT');
                                    }}>
                                        <Radio value="SETTLEMENT_BASE_AMOUNT">当前结算 ¥{getOrderSettlementBasisAmount(order).toFixed(2)}</Radio>
                                        <Radio value="PAID_AMOUNT">按实收 ¥{getRecalcReceivedAmount().toFixed(2)}</Radio>
                                        <Radio value="MANUAL">手动输入</Radio>
                                    </Radio.Group>
                                )}
                                <InputNumber
                                    style={{width: '100%'}}
                                    min={0}
                                    precision={2}
                                    step={1}
                                    disabled={recalcBasis !== 'MANUAL'}
                                    value={recalcBasis === 'MANUAL' ? recalcSettlementBaseAmount
                                        : recalcBasis === 'PAID_AMOUNT' ? getRecalcReceivedAmount() : getOrderSettlementBasisAmount(order)}
                                    placeholder={`默认：${getOrderSettlementBasisAmount(order, 'SETTLEMENT_BASE_AMOUNT').toFixed(2)}`}
                                    onChange={(v) => {
                                        setRecalcSettlementBaseAmount(v == null ? null : Number(v));
                                        setRepairPreview(null);
                                        setRecalcResult(null);
                                        setToolsResult(null);
                                        setToolsStep('INIT');
                                    }}
                                    addonAfter="¥"
                                />
                            </div>
                            {renewalGroup ? (
                                <Card size="small" style={{borderRadius: 12, border: '1px solid #bae0ff', background: 'var(--bc-tint,#f0f5ff)'}}>
                                    <Space direction="vertical" size={8} style={{width: '100%'}}>
                                        <Space wrap>
                                            <Typography.Text strong>分红归因修正</Typography.Text>
                                            {renewalGroupMembers.map((name: string, idx: number) => (
                                                <Tag key={`${name}-${idx}`}>{name}</Tag>
                                            ))}
                                        </Space>
                                        <Radio.Group
                                            value={toolsRenewalAction}
                                            onChange={(e) => {
                                                const action = e.target.value as 'KEEP' | 'ADJUST' | 'INVALIDATE';
                                                setToolsRenewalAction(action);
                                                setToolsInvalidateRenewal(action === 'INVALIDATE');
                                                setRepairPreview(null);
                                                setRecalcResult(null);
                                                setToolsResult(null);
                                                setToolsStep('INIT');
                                            }}
                                        >
                                            <Space wrap>
                                                <Radio value="KEEP">保持归因不变</Radio>
                                                <Radio value="ADJUST">调整归因人员</Radio>
                                                <Radio value="INVALIDATE">置为无效</Radio>
                                            </Space>
                                        </Radio.Group>
                                        {toolsRenewalAction === 'ADJUST' ? (
                                            <>
                                                <Radio.Group
                                                    value={toolsRenewalAttributionType}
                                                    onChange={(e) => {
                                                        setToolsRenewalAttributionType(e.target.value);
                                                        setRepairPreview(null);
                                                        setRecalcResult(null);
                                                        setToolsStep('INIT');
                                                    }}
                                                >
                                                    <Radio value="RENEWAL">续单归因</Radio>
                                                    <Radio value="DESIGNATED">指定归因</Radio>
                                                </Radio.Group>
                                                <Select
                                                    mode="multiple"
                                                    allowClear
                                                    value={toolsRenewalUserIds}
                                                    options={renewalAttributionOptions}
                                                    onChange={(ids) => {
                                                        setToolsRenewalUserIds(ids.map(Number).filter((id) => id > 0));
                                                        setRepairPreview(null);
                                                        setRecalcResult(null);
                                                        setToolsStep('INIT');
                                                    }}
                                                    placeholder="选择本订单实际参与服务者"
                                                    style={{width: '100%'}}
                                                />
                                            </>
                                        ) : null}
                                        {toolsRenewalAction !== 'KEEP' ? (
                                            <Input.TextArea
                                                rows={2}
                                                value={toolsRenewalInvalidateReason}
                                                onChange={(e) => setToolsRenewalInvalidateReason(e.target.value)}
                                                placeholder={toolsRenewalAction === 'ADJUST'
                                                    ? '请填写调整原因；已到账的旧分红会先冲正，再按新归因重新发放'
                                                    : '请填写置无效原因；已产生续单分红时后端会冲正'}
                                            />
                                        ) : null}
                                    </Space>
                                </Card>
                            ) : null}

                            {isModePlay ? (
                                <Card size="small"
                                      style={{borderRadius: 12, background: 'var(--bc-warn-bg,#fffbe6)', border: '1px solid #ffe58f'}}
                                      bodyStyle={{padding: 12}}>
                                    <Space direction="vertical" size={10} style={{width: '100%'}}>
                                        <Typography.Text strong style={{color: '#d48806'}}>
                                            玩法单：每轮收入（重算必填）
                                        </Typography.Text>

                                        {recalcModePlayAlloc?.need ? (
                                            <>
                                                <Space wrap>
                                                    <Button
                                                        size="small"
                                                        onClick={() => {
                                                            const paid = Number(order?.paidAmount ?? 0);
                                                            const rows = recalcModePlayAlloc?.rows ?? [];
                                                            const seeded = seedModePlayEqualByRound(rows as any, paid);
                                                            setRecalcModePlayAlloc({
                                                                ...recalcModePlayAlloc,
                                                                rows: seeded
                                                            });
                                                        }}
                                                        style={{borderRadius: 10}}
                                                    >
                                                        按轮均分实付金额
                                                    </Button>
                                                    <Typography.Text type="secondary" style={{fontSize: 12}}>
                                                        默认按轮次均分（最后一轮自动补尾差），可手动微调，支持负数扣款
                                                    </Typography.Text>
                                                </Space>

                                                {(() => {
                                                    const paid = Number(order?.paidAmount ?? 0);
                                                    const rows = recalcModePlayAlloc?.rows ?? [];
                                                    const v = validateModePlayAlloc(rows as any, paid);

                                                    return (
                                                        <>
                                                            <Table
                                                                size="small"
                                                                rowKey="key"
                                                                pagination={false}
                                                                dataSource={rows}
                                                                columns={[
                                                                    {title: '轮次', dataIndex: 'round', width: 80},
                                                                    {
                                                                        title: '参与者',
                                                                        dataIndex: 'participantNames',
                                                                        render: (names: string[]) => (
                                                                            <Space size={4} wrap>
                                                                                {(names || []).map((n, idx) => (
                                                                                    <Tag key={idx}
                                                                                         style={{borderRadius: 999}}>
                                                                                        {n}
                                                                                    </Tag>
                                                                                ))}
                                                                            </Space>
                                                                        ),
                                                                    },
                                                                    {
                                                                        title: '人数',
                                                                        dataIndex: 'participantCount',
                                                                        width: 70
                                                                    },
                                                                    {
                                                                        title: '本轮收入',
                                                                        dataIndex: 'income',
                                                                        width: 180,
                                                                        render: (_: any, row: any) => (
                                                                            <InputNumber
                                                                                style={{width: '100%'}}
                                                                                precision={2}
                                                                                step={1}
                                                                                value={row.income}
                                                                                placeholder="可输入负数，如 -10.00"
                                                                                onChange={(val) => {
                                                                                    const nv = Number(val ?? 0);
                                                                                    setRecalcModePlayAlloc((prev: any) => {
                                                                                        if (!prev) return prev;
                                                                                        return {
                                                                                            ...prev,
                                                                                            rows: (prev.rows || []).map((r: any) =>
                                                                                                r.key === row.key ? {
                                                                                                    ...r,
                                                                                                    income: nv
                                                                                                } : r,
                                                                                            ),
                                                                                        };
                                                                                    });
                                                                                }}
                                                                                addonAfter="¥"
                                                                            />
                                                                        ),
                                                                    },
                                                                ]}
                                                            />

                                                            <div style={{
                                                                display: 'flex',
                                                                gap: 8,
                                                                marginTop: 10,
                                                                alignItems: 'center',
                                                                flexWrap: 'wrap'
                                                            }}>
                                                                <Tag
                                                                    style={{borderRadius: 999}}>已分配：¥{v.sum.toFixed(2)}</Tag>
                                                                <Tag
                                                                    style={{borderRadius: 999}}>实付金额：¥{paid.toFixed(2)}</Tag>
                                                                <Tag color={v.ok ? 'green' : 'red'}
                                                                     style={{borderRadius: 999}}>
                                                                    {v.ok ? '校验通过' : '校验不通过'}
                                                                </Tag>
                                                                {!v.ok ? (
                                                                    <Typography.Text type="danger"
                                                                                     style={{fontSize: 12}}>
                                                                        {v.err}
                                                                    </Typography.Text>
                                                                ) : null}
                                                            </div>
                                                        </>
                                                    );
                                                })()}
                                            </>
                                        ) : (
                                            <Typography.Text type="secondary" style={{fontSize: 12}}>
                                                当前玩法单各派单轮参与者一致：无需录入每轮收入，可直接重算。
                                            </Typography.Text>
                                        )}
                                    </Space>
                                </Card>
                            ) : null}

                            {false ? <div style={{
                                border: '1px solid #e5e7eb',
                                background: 'var(--bc-soft,#fafafa)',
                                borderRadius: 12,
                                padding: 12,
                            }}>
                                <Space style={{justifyContent: 'space-between', width: '100%', marginBottom: 8}} align="start">
                                    <div>
                                        <div style={{fontWeight: 600, marginBottom: 8}}>
                                            轮次评价
                                        </div>
                                        <Typography.Text type="secondary" style={{display: 'block', marginBottom: 10, fontSize: 12}}>
                                            重算前可直接修改历史轮次评价；修改后请重新点击“① 重新核算（预览）”。
                                        </Typography.Text>
                                    </div>
                                    <Space wrap>
                                        <Button size="small" onClick={() => {
                                            setPlayerEvalRows((prev) => prev.map((row) => ({...row, score: 5, tipEnabled: false, tippedUserIds: []})));
                                            setOrderTip({ enabled: false, tippedUserIds: [] });
                                        }}>一键全员好评</Button>
                                        <Button size="small" danger onClick={() => {
                                            setPlayerEvalRows((prev) => prev.map((row) => ({...row, score: 1, tipEnabled: false, tippedUserIds: []})));
                                            setOrderTip({ enabled: false, tippedUserIds: [] });
                                            setOrderAfterSale({ enabled: true, action: orderAfterSale.action, responsibleUserIds: orderAfterSale.responsibleUserIds });
                                        }}>一键全员差评</Button>
                                    </Space>
                                </Space>
                                <Table
                                    size="small"
                                    rowKey="key"
                                    pagination={false}
                                    dataSource={playerEvalRows}
                                    scroll={{x: true}}
                                    columns={[
                                        {
                                            title: '轮次 / 参与者',
                                            width: 220,
                                            render: (_: any, row: PlayerEvalRow) => (
                                                <Space direction="vertical" size={2}>
                                                    <Tag style={{borderRadius: 999}}>第{row.round}轮</Tag>
                                                    <Space size={4} wrap>
                                                        {row.participantNames.map((name, idx) => (
                                                            <Tag key={idx} style={{borderRadius: 999}}>{name}</Tag>
                                                        ))}
                                                    </Space>
                                                </Space>
                                            ),
                                        },
                                        {
                                            title: '评分',
                                            width: 260,
                                            render: (_: any, row: PlayerEvalRow) => (
                                                <Radio.Group
                                                    value={row.score}
                                                    onChange={(e) => {
                                                        const nextScore = Number(e.target.value);
                                                        patchPlayerEvalRow(row.key, {score: nextScore, tipEnabled: false, tippedUserIds: []});
                                                        if (nextScore <= 2) {
                                                            setOrderTip((prev) => ({
                                                                ...prev,
                                                                tippedUserIds: prev.tippedUserIds.filter((id) => !row.participantIds.includes(id)),
                                                            }));
                                                        }
                                                    }}
                                                >
                                                    <Space direction="vertical" size={2}>
                                                        <Radio value={5}>好评</Radio>
                                                        <Radio value={3}>中评</Radio>
                                                        <Radio value={1}>差评</Radio>
                                                    </Space>
                                                </Radio.Group>
                                            ),
                                        },
                                    ]}
                                />

                                <div style={{marginTop: 12, borderTop: '1px dashed #d9d9d9', paddingTop: 12}}>
                                    <div style={{fontWeight: 600, marginBottom: 8}}>打赏</div>
                                    <Typography.Text type="secondary" style={{display: 'block', marginBottom: 10, fontSize: 12}}>
                                        仅好评轮参与者可进入候选；差评轮参与者不进入打赏列表。
                                    </Typography.Text>
                                    {playerEvalUserOptions.length ? (
                                        <Space direction="vertical" size={8} style={{width: '100%'}}>
                                            <Space size={8} align="center">
                                                <Switch
                                                    checked={orderTip.enabled}
                                                    onChange={(checked) => setOrderTip((prev) => ({
                                                        ...prev,
                                                        enabled: checked,
                                                        tippedUserIds: checked ? prev.tippedUserIds : [],
                                                    }))}
                                                />
                                                <Typography.Text>是否打赏</Typography.Text>
                                            </Space>
                                            {orderTip.enabled ? (
                                                <Select
                                                    mode="multiple"
                                                    allowClear
                                                    placeholder="选择被打赏打手"
                                                    style={{width: '100%'}}
                                                    options={playerEvalUserOptions}
                                                    value={orderTip.tippedUserIds}
                                                    onChange={(vals) => setOrderTip((prev) => ({
                                                        ...prev,
                                                        tippedUserIds: Array.isArray(vals)
                                                            ? vals.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n > 0)
                                                            : [],
                                                    }))}
                                                />
                                            ) : (
                                                <Typography.Text type="secondary">未开启打赏</Typography.Text>
                                            )}
                                        </Space>
                                    ) : (
                                        <Typography.Text type="secondary">暂无可打赏打手。</Typography.Text>
                                    )}
                                </div>

                                {hasBadRound ? (
                                    <div style={{marginTop: 12, borderTop: '1px dashed #d9d9d9', paddingTop: 12}}>
                                        <div style={{fontWeight: 600, marginBottom: 8}}>订单售后</div>
                                        <Space direction="vertical" size={8} style={{width: '100%'}}>
                                            <Space size={8} align="center">
                                                <Switch
                                                    checked={orderAfterSale.enabled}
                                                    onChange={(checked) => setOrderAfterSale((prev) => ({...prev, enabled: checked, responsibleUserIds: checked ? prev.responsibleUserIds : [], action: checked ? prev.action : undefined}))}
                                                />
                                                <Typography.Text>已售后</Typography.Text>
                                            </Space>
                                            {orderAfterSale.enabled ? (
                                                <>
                                                    <Select
                                                        value={orderAfterSale.action}
                                                        placeholder="选择处理方式"
                                                        style={{width: '100%'}}
                                                        options={[
                                                            {label: '有责扣除收益 50%', value: 'RESPONSIBLE_50'},
                                                            {label: '有责扣除收益 100%', value: 'RESPONSIBLE_100'},
                                                            {label: '已维护客户，无需处理陪玩', value: 'NO_ACTION'},
                                                        ]}
                                                        onChange={(val) => setOrderAfterSale((prev) => ({...prev, action: String(val || '')}))}
                                                    />
                                                    <Select
                                                        mode="multiple"
                                                        allowClear
                                                        placeholder="选择责任打手"
                                                        style={{width: '100%'}}
                                                        options={Array.from(new Map(
                                                            playerEvalRows
                                                                .filter((row) => row.score <= 2)
                                                                .flatMap((row) => row.participantIds.map((pid, idx) => [pid, row.participantNames[idx] || `#${pid}`] as const))
                                                        ).entries()).map(([value, label]) => ({value, label}))}
                                                        value={orderAfterSale.responsibleUserIds}
                                                        onChange={(vals) => setOrderAfterSale((prev) => ({
                                                            ...prev,
                                                            responsibleUserIds: Array.isArray(vals)
                                                                ? vals.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n > 0)
                                                                : [],
                                                        }))}
                                                    />
                                                </>
                                            ) : null}
                                        </Space>
                                    </div>
                                ) : null}
                            </div> : null}

                            <Space wrap>
                                {canRecalculateSettlements ? <Button
                                    loading={toolsLoading}
                                    type="primary"
                                    onClick={runRecalcPreview} // ✅ ① 只预览（不落库）
                                    icon={<ReloadOutlined/>}
                                    style={{borderRadius: 12}}
                                    disabled={(() => {
                                        if (!(isModePlay && recalcModePlayAlloc?.need)) return false;
                                        const paid = Number(order?.paidAmount ?? 0);
                                        const v = validateModePlayAlloc((recalcModePlayAlloc?.rows ?? []) as any, paid);
                                        return !v.ok;
                                    })()}
                                >
                                    ① 重新核算（预览）
                                </Button> : null}

                                {canRecalculateSettlements ? <Button
                                    loading={toolsLoading}
                                    danger
                                    onClick={runRecalcApply}   // ✅ ② 确认覆盖（落库）
                                    disabled={(() => {
                                        // 原逻辑：必须先预览
                                        if (!recalcResult || toolsStep !== 'PREVIEWED') return true;
                                        // 玩法单校验
                                        if (!(isModePlay && recalcModePlayAlloc?.need)) return false;
                                        const paid = Number(order?.paidAmount ?? 0);
                                        const v = validateModePlayAlloc((recalcModePlayAlloc?.rows ?? []) as any, paid);
                                        return !v.ok;
                                    })()}
                                    icon={<CheckCircleOutlined/>}
                                    style={{borderRadius: 12}}
                                >
                                    ② 确认重算（覆盖收益）
                                </Button> : null}

                                <Button
                                    loading={toolsLoading}
                                    onClick={() => {
                                        setRecalcResult(null);
                                        setToolsResult(null);
                                        setToolsStep('INIT');
                                        initRecalcModePlayAlloc();
                                    }}
                                    style={{borderRadius: 12}}
                                >
                                    清空结果
                                </Button>

                                <Button
                                    loading={toolsLoading}
                                    onClick={() => {
                                        rollbackWrongSettlementReversalsFn();
                                    }}
                                    style={{borderRadius: 12}}
                                >
                                    反修复冲正流水
                                </Button>
                            </Space>

                            <Typography.Text type="secondary" style={{fontSize: 12}}>
                                建议流程：① 重新核算（仅预览差异）→ 核对轮次/参与人/各列收益变化 → ② 确认重算（覆盖写入结算收益）。
                            </Typography.Text>
                        </Space>
                    </Card>

                    {/* 结果展示：优先用“可读 UI”，必要时兜底展示 JSON */}
                    {recalcResult ? renderRecalcResult(recalcResult) : null}

                    {/* 兜底：若后端返回结构未知，仍可查看原始 JSON */}

                    {debugJsonEnabled && toolsResult ? (
                        <Card
                            size="small"
                            title="结果（原始 JSON / 调试）"
                            style={{borderRadius: 14}}
                            bodyStyle={{maxHeight: isMobile ? '42vh' : 280, overflow: 'auto'}}
                        >
                            <pre style={{margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word'}}>
                              {JSON.stringify(toolsResult, null, 2)}
                            </pre>
                        </Card>
                    ) : null}

                </Space>
            </Drawer>

            {/* ==========================
    客服确认结单（两段式结单第二步）
    ========================== */}
            <Modal
                open={confirmCompleteOpen}
                title={`确认结单：${order?.autoSerial || ''}`}
                onCancel={() => {
                    setConfirmCompleteOpen(false);
                    setConfirmRenewalInvalid(false);
                    setConfirmRenewalInvalidReason('');
                }}
                onOk={submitConfirmComplete}
                confirmLoading={confirmCompleteLoading}
                okText="确认"
                width={isMobile ? '96vw' : 1280}
                style={{ top: 24 }}
                destroyOnClose
                okButtonProps={{
                    // ✅ 玩法单 + 需要分配：校验不过不允许确认
                    disabled: (() => {
                        if (order?.balanceSettlementMode === 'RESERVE_CAPTURE' && isHourly && (balancePricingLoading || !balancePricingPreview)) return true;
                        if (!(isModePlay && modePlayAlloc?.need)) return false;
                        const v = validateModePlayAlloc(
                            modePlayAlloc.rows,
                            order?.balanceSettlementMode === 'RESERVE_CAPTURE' && isHourly
                                ? Number(balancePricingPreview?.finalPayableAmount || 0)
                                : getOrderSettlementBasisAmount(order, confirmCompleteSettlementBaseMode),
                        );
                        return !v.ok;
                    })(),
                }}
            >
                <Space direction="vertical" size={12} style={{width: '100%'}}>

                    {order?.balanceSettlementMode === 'RESERVE_CAPTURE' && isHourly ? (
                        <Card size="small" style={{borderRadius: 12, borderColor: '#91caff', background: 'var(--bc-tint,#f0f7ff)'}}>
                            <Space direction="vertical" size={8} style={{width: '100%'}}>
                                <Typography.Text strong>储值订单最终结算</Typography.Text>
                                <Typography.Text type="secondary">
                                    下单预占 ¥{Number(order?.balanceReservedAmount || 0).toFixed(2)}。请按实际服务时长填写最终消费；少于预占会自动释放差额，超出预占会在本次确认中直接补收并完成结单。
                                </Typography.Text>
                                <InputNumber
                                    min={0.5}
                                    precision={1}
                                    step={0.5}
                                    value={confirmActualHours}
                                    disabled={order?.balanceReservationStatus !== 'HELD'}
                                    addonBefore="真实服务时长"
                                    addonAfter="小时"
                                    style={{width: 320, maxWidth: '100%'}}
                                    onChange={(value) => {
                                        setConfirmActualHours(Number(value || 0));
                                    }}
                                />
                                {balancePricingLoading ? <Typography.Text type="secondary">正在计算最终扣款…</Typography.Text> : null}
                                {balancePricingPreview ? (
                                    <Descriptions size="small" column={isMobile ? 1 : 3} bordered>
                                        <Descriptions.Item label="小时单价"><Typography.Text strong style={{color: '#286fbe'}}>¥{Number(balancePricingPreview.unitPrice || 0).toFixed(2)}</Typography.Text></Descriptions.Item>
                                        <Descriptions.Item label="真实时长"><Typography.Text strong style={{color: '#286fbe'}}>{Number(balancePricingPreview.actualHours || 0)} 小时</Typography.Text></Descriptions.Item>
                                        <Descriptions.Item label="消费原价"><Typography.Text strong style={{color: '#1677ff'}}>¥{Number(balancePricingPreview.originalAmount || 0).toFixed(2)}</Typography.Text></Descriptions.Item>
                                        <Descriptions.Item label="会员折扣">
                                            <Typography.Text strong style={{color: '#d48806'}}>-¥{Number(balancePricingPreview.memberDiscountAmount || 0).toFixed(2)}</Typography.Text>
                                        </Descriptions.Item>
                                        <Descriptions.Item label={balancePricingPreview.couponName ? `优惠券（${balancePricingPreview.couponName}）` : '优惠券'}>
                                            <Typography.Text strong style={{color: '#d46b08'}}>-¥{Number(balancePricingPreview.couponDiscountAmount || 0).toFixed(2)}</Typography.Text>
                                        </Descriptions.Item>
                                        <Descriptions.Item label="其他优惠"><Typography.Text style={{color: '#d48806'}}>-¥{Number(
                                            Number(balancePricingPreview.activityDiscountAmount || 0) + Number(balancePricingPreview.manualAdjustAmount || 0),
                                        ).toFixed(2)}</Typography.Text></Descriptions.Item>
                                        <Descriptions.Item label="优惠合计"><Typography.Text strong style={{color: '#cf1322'}}>-¥{Number(balancePricingPreview.discountAmount || 0).toFixed(2)}</Typography.Text></Descriptions.Item>
                                        <Descriptions.Item label="下单预占"><Typography.Text strong style={{color: '#722ed1'}}>¥{Number(balancePricingPreview.reservedAmount || 0).toFixed(2)}</Typography.Text></Descriptions.Item>
                                        <Descriptions.Item label="最终扣款">
                                            <Typography.Text strong style={{color: '#e94979', fontSize: 18}}>
                                                ¥{Number(balancePricingPreview.finalPayableAmount || 0).toFixed(2)}
                                            </Typography.Text>
                                        </Descriptions.Item>
                                    </Descriptions>
                                ) : null}
                                {balancePricingPreview && Number(balancePricingPreview.differenceAmount || 0) !== 0 ? (
                                    <Alert
                                        type={Number(balancePricingPreview.differenceAmount) > 0 ? 'warning' : 'success'}
                                        showIcon
                                        message={Number(balancePricingPreview.differenceAmount) > 0
                                            ? `确认后将直接补收 ¥${Number(balancePricingPreview.differenceAmount).toFixed(2)} 并完成结单`
                                            : `少于预占，将释放 ¥${Math.abs(Number(balancePricingPreview.differenceAmount)).toFixed(2)}`}
                                    />
                                ) : null}
                            </Space>
                        </Card>
                    ) : null}

                    {renewalGroup ? (
                        <Card size="small" style={{borderRadius: 12, borderColor: renewalGroupPending ? '#91caff' : '#d9d9d9'}}>
                            <Space direction="vertical" size={8} style={{width: '100%'}}>
                                <Space wrap>
                                    <Typography.Text strong>分红归因</Typography.Text>
                                    <Tag color={renewalGroupPending ? 'blue' : String(renewalGroup?.status) === 'SETTLED' ? 'green' : 'default'}>
                                        {String(renewalGroup?.status || '-')}
                                    </Tag>
                                    {renewalGroupMembers.map((name: string, idx: number) => (
                                        <Tag key={`${name}-${idx}`}>{name}</Tag>
                                    ))}
                                </Space>
                                {renewalGroupPending ? (
                                    <>
                                        <Typography.Text type="secondary" style={{fontSize: 12}}>
                                            确认结单时默认按后端分红配置结算并到账；如核对后归因不成立，可在本步骤置为无效。
                                        </Typography.Text>
                                        {(() => {
                                            const base = getOrderSettlementBasisAmount(order, 'PAID_AMOUNT');
                                            const rate = base <= 300 ? 0.01 : 0.02;
                                            const totalBonus = Math.round(base * rate * 100) / 100;
                                            const count = renewalGroupMembers.length || 1;
                                            return (
                                                <Space wrap>
                                                    <Tag color="blue">预估基数 ¥{base.toFixed(2)}</Tag>
                                                    <Tag color="cyan">兜底比例 {(rate * 100).toFixed(0)}%</Tag>
                                                    <Tag color="green">预估总分红 ¥{totalBonus.toFixed(2)}</Tag>
                                                    <Tag>约 ¥{(totalBonus / count).toFixed(2)} / 人</Tag>
                                                </Space>
                                            );
                                        })()}
                                        <Checkbox
                                            checked={confirmRenewalInvalid}
                                            onChange={(e) => setConfirmRenewalInvalid(e.target.checked)}
                                        >
                                            将本单分红归因置为无效
                                        </Checkbox>
                                        {confirmRenewalInvalid ? (
                                            <Input.TextArea
                                                rows={2}
                                                value={confirmRenewalInvalidReason}
                                                onChange={(e) => setConfirmRenewalInvalidReason(e.target.value)}
                                                placeholder="请填写置无效原因，后端会记录并用于冲正追溯"
                                            />
                                        ) : null}
                                    </>
                                ) : (
                                    <Typography.Text type="secondary" style={{fontSize: 12}}>
                                        当前分红归因状态已确定，确认结单不会重复处理分红。
                                    </Typography.Text>
                                )}
                            </Space>
                        </Card>
                    ) : null}

                    {/* ✅ 玩法单：多轮不同参与者 -> 分轮收入输入 */}
                    {isModePlay && modePlayAlloc?.need ? (() => {
                        const basisAmount = getOrderSettlementBasisAmount(order, confirmCompleteSettlementBaseMode);
                        const v = validateModePlayAlloc(modePlayAlloc.rows, basisAmount);

                        return (
                            <div style={{
                                border: '1px solid #ffe58f',
                                background: 'var(--bc-warn-bg,#fffbe6)',
                                borderRadius: 12,
                                padding: 12
                            }}>
                                <div style={{fontWeight: 600, color: '#d48806', marginBottom: 6}}>
                                    ⚠ 当前玩法单存在多轮不同参与者
                                </div>
                                <div style={{color: '#8c8c8c', marginBottom: 10}}>
                                    请按派单轮次分配每一轮收益基数（系统将自动均分给该轮参与者，支持输入负数表示扣款）。分配合计不得大于当前选定基数。
                                </div>
                                <Space style={{marginBottom: 8}} wrap>
                                    <Button
                                        size="small"
                                        onClick={() => {
                                            setModePlayAlloc((prev: any) => {
                                                if (!prev) return prev;
                                                    return {
                                                        ...prev,
                                                        rows: seedModePlayEqualByRound(
                                                            prev.rows,
                                                            getOrderSettlementBasisAmount(order, confirmCompleteSettlementBaseMode),
                                                        ),
                                                    };
                                                });
                                            }}
                                        >
                                        按轮均分收益基数
                                    </Button>
                                    <Typography.Text type="secondary" style={{fontSize: 12}}>
                                        默认已按轮次均分（最后一轮自动补尾差），支持负数扣款
                                    </Typography.Text>
                                </Space>
                                <Table
                                    size="small"
                                    rowKey="key"
                                    pagination={false}
                                    dataSource={modePlayAlloc.rows}
                                    columns={[
                                        {title: '轮次', dataIndex: 'round', width: 50},
                                        {
                                            title: '参与者',
                                            dataIndex: 'participantNames',
                                            render: (names: string[]) => (
                                                <Space size={4} wrap>
                                                    {names.map((n, idx) => (
                                                        <Tag key={idx} style={{borderRadius: 999}}>
                                                            {n}
                                                        </Tag>
                                                    ))}
                                                </Space>
                                            ),
                                        },
                                        {
                                            title: '本轮收入',
                                            width: 160,
                                            dataIndex: 'income',
                                            render: (_: any, row: ModePlayRoundRow) => (
                                                <InputNumber
                                                    style={{width: '100%'}}
                                                    precision={2}
                                                    step={1}
                                                    value={row.income}
                                                    placeholder="可输入负数，如 -10.00"
                                                    onChange={(val) => {
                                                        const nv = Number(val ?? 0);
                                                        setModePlayAlloc((prev: any) => {
                                                            if (!prev) return prev;
                                                            return {
                                                                ...prev,
                                                                rows: prev.rows.map((r: any) => (r.key === row.key ? {
                                                                    ...r,
                                                                    income: nv
                                                                } : r)),
                                                            };
                                                        });
                                                    }}
                                                    addonAfter="¥"
                                                />
                                            ),
                                        },
                                    ]}
                                />

                                <div style={{
                                    display: 'flex',
                                    gap: 8,
                                    marginTop: 10,
                                    alignItems: 'center',
                                    flexWrap: 'wrap'
                                }}>
                                    <Tag style={{borderRadius: 999}}>已分配：¥{v.sum.toFixed(2)}</Tag>
                                    <Tag style={{borderRadius: 999}}>收益基数：¥{basisAmount.toFixed(2)}</Tag>
                                    <Tag color={v.ok ? 'green' : 'red'} style={{borderRadius: 999}}>
                                        {v.ok ? '可继续分配' : '分配超额/非法'}
                                    </Tag>
                                </div>

                                <div style={{marginTop: 8, color: v.ok ? '#8c8c8c' : '#cf1322'}}>
                                    {v.ok
                                        ? '说明：每轮收入将自动均分给该轮所有参与者；允许存在未分配金额。'
                                        : (v.err || '请检查分配金额')}
                                </div>
                            </div>
                        );
                    })() : null}

                    <div style={{
                        border: '1px solid #e5e7eb',
                        background: 'var(--bc-soft,#fafafa)',
                        borderRadius: 12,
                        padding: 12,
                    }}>
                        <div style={{fontWeight: 600, marginBottom: 8}}>结算金额</div>
                        <Typography.Text type="secondary" style={{display: 'block', marginBottom: 10, fontSize: 12}}>
                            {netHourly ? '已计入补收，扣除已退和待人工确认的退款。' : '结单时决定本单收益基数，不影响“收钱吧”人工收款对账。'}
                        </Typography.Text>
                        {(() => {
                            if (order?.balanceSettlementMode === 'RESERVE_CAPTURE' && isHourly) {
                                const finalAmount = Number(balancePricingPreview?.finalPayableAmount || 0);
                                const originalAmount = Number(balancePricingPreview?.originalAmount || 0);
                                const discountAmount = Number(balancePricingPreview?.discountAmount || 0);
                                return (
                                    <div style={{
                                        border: '1px solid #91caff',
                                        borderRadius: 10,
                                        background: 'var(--bc-tint,#f0f7ff)',
                                        padding: '12px 16px',
                                    }}>
                                        <Space size={[18, 8]} wrap>
                                            <Typography.Text style={{color: '#595959'}}>
                                                优惠前 <span style={{color: '#1677ff', fontWeight: 700}}>¥{originalAmount.toFixed(2)}</span>
                                            </Typography.Text>
                                            <Typography.Text style={{color: '#595959'}}>
                                                优惠合计 <span style={{color: '#d48806', fontWeight: 700}}>-¥{discountAmount.toFixed(2)}</span>
                                            </Typography.Text>
                                            <Typography.Text strong>
                                                最终结算金额 <span style={{color: '#e94979', fontSize: 22}}>¥{finalAmount.toFixed(2)}</span>
                                            </Typography.Text>
                                        </Space>
                                        <div style={{marginTop: 8, color: '#506b86', fontSize: 12}}>
                                            储值小时单固定按最终扣款金额结算，确认后订单结算基数将同步更新为 ¥{finalAmount.toFixed(2)}。
                                        </div>
                                    </div>
                                );
                            }
                            if (netHourly) return <Typography.Text strong>按剩余实收结算 ¥{getRecalcReceivedAmount().toFixed(2)}</Typography.Text>;
                            const paidAmount = toNum(order?.isGifted !== true ? order?.paidAmount : order?.receivableAmount);
                            const settlementBaseAmount = (() => {
                                const explicit = toNum(order?.settlementBaseAmount);
                                if (explicit > 0) return explicit;
                                const paid = toNum(order?.paidAmount);
                                if (paid > 0) return paid;
                                const receivable = toNum(order?.receivableAmount);
                                if (receivable > 0) return receivable;
                                const original = toNum(order?.originalAmount);
                                if (original > 0) return original;
                                return 0;
                            })();

                            return (
                                <Radio.Group
                                    value={confirmCompleteSettlementBaseMode}
                                    onChange={(e) => {
                                        const nextMode = String(e.target.value) as 'PAID_AMOUNT' | 'SETTLEMENT_BASE_AMOUNT';
                                        setConfirmCompleteSettlementBaseMode(nextMode);
                                        if (isModePlay && modePlayAlloc?.rows?.length) {
                                            setModePlayAlloc((prev: any) => {
                                                if (!prev) return prev;
                                                return {
                                                    ...prev,
                                                    rows: seedModePlayEqualByRound(
                                                        prev.rows,
                                                        getOrderSettlementBasisAmount(order, nextMode),
                                                    ),
                                                };
                                            });
                                        }
                                    }}
                                >
                                    <Space direction="vertical" size={6}>
                                        <Radio value="SETTLEMENT_BASE_AMOUNT">
                                            使用订单结算金额
                                            <Typography.Text type="secondary" style={{marginLeft: 8}}>
                                                ¥{settlementBaseAmount.toFixed(2)}
                                            </Typography.Text>
                                        </Radio>
                                        <Radio value="PAID_AMOUNT">
                                            使用实收金额
                                            <Typography.Text type="secondary" style={{marginLeft: 8}}>
                                                ¥{paidAmount.toFixed(2)}
                                            </Typography.Text>
                                        </Radio>
                                    </Space>
                                </Radio.Group>
                            );
                        })()}
                    </div>

                    <div style={{
                        display: 'none',
                        border: '1px solid #e5e7eb',
                        background: 'var(--bc-soft,#fafafa)',
                        borderRadius: 12,
                        padding: 12,
                    }}>
                        <Space style={{justifyContent: 'space-between', width: '100%', marginBottom: 8}} align="start">
                            <div>
                                <div style={{fontWeight: 600, marginBottom: 8}}>
                                    轮次评价
                                </div>
                                <Typography.Text type="secondary" style={{display: 'block', marginBottom: 10, fontSize: 12}}>
                                    按轮次综合评价：默认中评；好评可打赏；差评轮不进入打赏候选。
                                </Typography.Text>
                            </div>
                            <Space wrap>
                                <Button size="small" onClick={() => {
                                    setPlayerEvalRows((prev) => prev.map((row) => ({...row, score: 5, tipEnabled: false, tippedUserIds: []})));
                                    setOrderTip({ enabled: false, tippedUserIds: [] });
                                }}>一键全员好评</Button>
                                <Button size="small" danger onClick={() => {
                                    setPlayerEvalRows((prev) => prev.map((row) => ({...row, score: 1, tipEnabled: false, tippedUserIds: []})));
                                    setOrderTip({ enabled: false, tippedUserIds: [] });
                                    setOrderAfterSale({ enabled: true, action: orderAfterSale.action, responsibleUserIds: orderAfterSale.responsibleUserIds });
                                }}>一键全员差评</Button>
                            </Space>
                        </Space>
                        <Table
                            size="small"
                            rowKey="key"
                            pagination={false}
                            dataSource={playerEvalRows}
                            scroll={{x: true}}
                            columns={[
                                {
                                    title: '轮次 / 参与者',
                                    width: 220,
                                    render: (_: any, row: PlayerEvalRow) => (
                                        <Space direction="vertical" size={2}>
                                            <Tag style={{borderRadius: 999}}>第{row.round}轮</Tag>
                                            <Space size={4} wrap>
                                                {row.participantNames.map((name, idx) => (
                                                    <Tag key={idx} style={{borderRadius: 999}}>{name}</Tag>
                                                ))}
                                            </Space>
                                        </Space>
                                    ),
                                },
                                {
                                    title: '评分',
                                    width: 260,
                                    render: (_: any, row: PlayerEvalRow) => (
                                        <Radio.Group
                                            value={row.score}
                                            onChange={(e) => {
                                                const nextScore = Number(e.target.value);
                                                patchPlayerEvalRow(row.key, {score: nextScore, tipEnabled: false, tippedUserIds: []});
                                                if (nextScore <= 2) {
                                                    setOrderTip((prev) => ({
                                                        ...prev,
                                                        tippedUserIds: prev.tippedUserIds.filter((id) => !row.participantIds.includes(id)),
                                                    }));
                                                }
                                            }}
                                        >
                                            <Space direction="vertical" size={2}>
                                                <Radio value={5}>好评</Radio>
                                                <Radio value={3}>中评</Radio>
                                                <Radio value={1}>差评</Radio>
                                            </Space>
                                        </Radio.Group>
                                    ),
                                },
                            ]}
                        />

                        <div style={{marginTop: 12, borderTop: '1px dashed #d9d9d9', paddingTop: 12}}>
                            <div style={{fontWeight: 600, marginBottom: 8}}>打赏</div>
                            <Typography.Text type="secondary" style={{display: 'block', marginBottom: 10, fontSize: 12}}>
                                仅好评轮参与者可进入候选；差评轮参与者不进入打赏列表。
                            </Typography.Text>
                            {playerEvalUserOptions.length ? (
                                <Space direction="vertical" size={8} style={{width: '100%'}}>
                                    <Space size={8} align="center">
                                        <Switch
                                            checked={orderTip.enabled}
                                            onChange={(checked) => setOrderTip((prev) => ({
                                                ...prev,
                                                enabled: checked,
                                                tippedUserIds: checked ? prev.tippedUserIds : [],
                                            }))}
                                        />
                                        <Typography.Text>是否打赏</Typography.Text>
                                    </Space>
                                    {orderTip.enabled ? (
                                        <Select
                                            mode="multiple"
                                            allowClear
                                            placeholder="选择被打赏打手"
                                            style={{width: '100%'}}
                                            options={playerEvalUserOptions}
                                            value={orderTip.tippedUserIds}
                                            onChange={(vals) => setOrderTip((prev) => ({
                                                ...prev,
                                                tippedUserIds: Array.isArray(vals)
                                                    ? vals.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n > 0)
                                                    : [],
                                            }))}
                                        />
                                    ) : (
                                        <Typography.Text type="secondary">未开启打赏</Typography.Text>
                                    )}
                                </Space>
                            ) : (
                                <Typography.Text type="secondary">暂无可打赏打手。</Typography.Text>
                            )}
                        </div>

                        {hasBadRound ? (
                            <div style={{marginTop: 12, borderTop: '1px dashed #d9d9d9', paddingTop: 12}}>
                                <div style={{fontWeight: 600, marginBottom: 8}}>订单售后</div>
                                <Space direction="vertical" size={8} style={{width: '100%'}}>
                                    <Space size={8} align="center">
                                        <Switch
                                            checked={orderAfterSale.enabled}
                                            onChange={(checked) => setOrderAfterSale((prev) => ({...prev, enabled: checked, responsibleUserIds: checked ? prev.responsibleUserIds : [], action: checked ? prev.action : undefined}))}
                                        />
                                        <Typography.Text>已售后</Typography.Text>
                                    </Space>
                                    {orderAfterSale.enabled ? (
                                        <>
                                            <Select
                                                value={orderAfterSale.action}
                                                placeholder="选择处理方式"
                                                style={{width: '100%'}}
                                                options={[
                                                    {label: '有责扣除收益 50%', value: 'RESPONSIBLE_50'},
                                                    {label: '有责扣除收益 100%', value: 'RESPONSIBLE_100'},
                                                    {label: '已维护客户，无需处理陪玩', value: 'NO_ACTION'},
                                                ]}
                                                onChange={(val) => setOrderAfterSale((prev) => ({...prev, action: String(val || '')}))}
                                            />
                                            <Select
                                                mode="multiple"
                                                allowClear
                                                placeholder="选择责任打手"
                                                style={{width: '100%'}}
                                                options={Array.from(new Map(
                                                    playerEvalRows
                                                        .filter((row) => row.score <= 2)
                                                        .flatMap((row) => row.participantIds.map((pid, idx) => [pid, row.participantNames[idx] || `#${pid}`] as const))
                                                ).entries()).map(([value, label]) => ({value, label}))}
                                                value={orderAfterSale.responsibleUserIds}
                                                onChange={(vals) => setOrderAfterSale((prev) => ({
                                                    ...prev,
                                                    responsibleUserIds: Array.isArray(vals)
                                                        ? vals.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n > 0)
                                                        : [],
                                                }))}
                                            />
                                        </>
                                    ) : null}
                                </Space>
                            </div>
                        ) : null}
                    </div>

                    <Input.TextArea
                        value={confirmCompleteRemark}
                        onChange={(e) => setConfirmCompleteRemark(e.target.value)}
                        rows={3}
                        placeholder="备注（可不填）：例如核对无误/补充说明"
                    />
                </Space>
            </Modal>


            <Modal
                open={paymentCodeOpen}
                title="订单付款码"
                centered
                width={isMobile ? '94vw' : 420}
                onCancel={() => setPaymentCodeOpen(false)}
                footer={null}
            >
                <Space direction="vertical" size={12} style={{ width: '100%' }}>
                    <div className="bc-payment-ticket-capture" aria-hidden="true">
                        <div className="bc-payment-ticket" ref={paymentCodeTicketRef}>
                            <div className="bc-payment-ticket-brand">蓝猫爽打</div>
                            <div className="bc-payment-ticket-subtitle">订单在线付款</div>
                            <div className="bc-payment-ticket-info">
                                <span>订单</span><strong>{order?.autoSerial || `#${order?.id}`}</strong>
                                <span>项目</span><strong>{order?.project?.name || order?.projectSnapshot?.name || '-'}</strong>
                                <span>客户</span><strong>{order?.customerOriginalIdentifier || displayCustomerGameId() || '未填写'}</strong>
                            </div>
                            <QRCode value={String(paymentCode?.qrCodeContent || paymentCode?.paymentUrl || '')} size={220} bordered={false}/>
                            <div className="bc-payment-ticket-amount">¥{Number(paymentCode?.amount || order?.finalPayableAmount || 0).toFixed(2)}</div>
                            <div className="bc-payment-ticket-scan">请使用微信或支付宝扫码付款</div>
                            {paymentCodeExpiryLabel ? (
                                <div className="bc-payment-ticket-expiry">
                                    请在 {paymentCodeExpiryLabel} 前完成支付，过期请联系客服重新生成
                                </div>
                            ) : null}
                            <div className="bc-payment-ticket-notice">派单系统已升级为实时流程。支付成功后系统会自动通知服务者接单，客服无法手动修改付款及派单状态，感谢您的理解与配合。</div>
                        </div>
                    </div>
                    {detailPaymentCodeExpired ? (
                        <Alert
                            type="warning"
                            showIcon
                            message="当前付款码已过期"
                            description="请生成新付款码，勿继续发送旧图或链接。"
                        />
                    ) : paymentCodeImage
                        ? <img className="bc-payment-ticket-image" src={paymentCodeImage} alt="蓝猫爽打订单付款码，可右键复制图片" />
                        : <div className="bc-payment-ticket-rendering">正在生成完整付款图…</div>}
                    {!detailPaymentCodeExpired ? <Typography.Text type="secondary" style={{ textAlign: 'center' }}>可直接右键复制整张付款图发送给客户</Typography.Text> : null}
                    <Button block disabled={detailPaymentCodeExpired} onClick={async () => {
                        await navigator.clipboard.writeText(String(paymentCode?.paymentUrl || ''));
                        message.success('付款链接已复制');
                    }}>复制付款链接</Button>
                    <Button type={detailPaymentCodeExpired ? 'primary' : 'default'} block loading={paymentCodeLoading} onClick={() => {
                        Modal.confirm({
                            title: '重新生成付款码？',
                            content: '系统会撤销当前付款码，并按订单最新金额生成新码。',
                            okText: '确认重新生成',
                            cancelText: '取消',
                            onOk: () => openPaymentCode(true),
                        });
                    }}>{detailPaymentCodeExpired ? '重新生成有效付款码' : '重新生成付款码'}</Button>
                </Space>
            </Modal>

            {/* 小票：移动端更贴合 */}
            <Modal
                open={receiptOpen}
                title="订单小票"
                onCancel={() => setReceiptOpen(false)}
                width={isMobile ? '96vw' : 900}
                destroyOnClose
                footer={null}
            >
                <Row gutter={16}>
                    <Col xs={24} lg={12}>
                        <div style={{border: '1px solid var(--bc-line)', borderRadius: 14, padding: 12, background: 'var(--bc-surface,#fff)'}}>
                            <Space style={{justifyContent: 'space-between', width: '100%', marginBottom: 10}}>
                                <Typography.Text strong>客户小票</Typography.Text>
                                <Button
                                    size="small"
                                    type="primary"
                                    icon={<CopyOutlined/>}
                                    onClick={() => copyText(receiptTextCustomer)}
                                    style={{borderRadius: 10}}
                                >
                                    复制文案
                                </Button>
                            </Space>

                            {receiptImgCustomer ? (
                                <div style={{display: 'flex', justifyContent: 'center'}}>
                                    <img
                                        src={receiptImgCustomer}
                                        alt="receipt"
                                        style={{
                                            width: isMobile ? 250 : 290,
                                            maxWidth: '100%',
                                            height: 'auto',
                                            maxHeight: isMobile ? '52vh' : '58vh',
                                            objectFit: 'contain',
                                            border: '1px solid var(--bc-line)',
                                            borderRadius: 14,
                                            background: 'var(--bc-surface,#fff)',
                                        }}
                                    />
                                </div>
                            ) : null}

                            <div style={{marginTop: 10, color: 'var(--bc-muted)', fontSize: 12}}>
                                提示：小票图片请直接长按/右键复制图片即可。
                            </div>
                        </div>
                    </Col>

                    <Col xs={24} lg={12}>
                        <div style={{border: '1px solid var(--bc-line)', borderRadius: 14, padding: 12, background: 'var(--bc-surface,#fff)'}}>
                            <Space style={{justifyContent: 'space-between', width: '100%', marginBottom: 10}}>
                                <Typography.Text strong>派单话术</Typography.Text>
                                <Button
                                    size="small"
                                    type="primary"
                                    icon={<CopyOutlined/>}
                                    onClick={() => copyText(receiptTextStaff)}
                                    style={{borderRadius: 10}}
                                >
                                    一键复制
                                </Button>
                            </Space>

                            <Input.TextArea value={receiptTextStaff} readOnly rows={isMobile ? 5 : 8}/>

                            <div style={{marginTop: 10, color: 'var(--bc-muted)', fontSize: 12}}>
                                提示：建议先复制派单话术发派单群，再复制客户小票发客户。
                            </div>
                        </div>
                    </Col>
                </Row>
            </Modal>

            {/* 移动端：右下角更多导航（可选） */}
            {isMobile ? (
                <FloatButton.Group trigger="click" type="primary" icon={<AppstoreOutlined/>}
                                   style={{right: 16, bottom: 'calc(92px + env(safe-area-inset-bottom))'}}>
                    <FloatButton icon={<ReloadOutlined/>} tooltip="刷新" onClick={() => loadDetail()}/>
                    {access.canViewOrdersList && <FloatButton icon={<ProfileOutlined/>} tooltip="订单列表" onClick={() => history.push('/orders')}/>}
                    {access.canViewWalletOverview && <FloatButton icon={<WalletOutlined/>} tooltip="钱包"
                                 onClick={() => history.push('/wallet/overview')}/>}
                    {canUseReceipt ? <FloatButton icon={<FileImageOutlined/>} tooltip={showPaymentCodeInsteadOfReceipt ? '生成付款码' : '订单小票'} onClick={() => showPaymentCodeInsteadOfReceipt ? void openPaymentCode() : openReceipt('customer')}/> : null}
                </FloatButton.Group>
            ) : null}

            <Modal
                open={markPaidOpen}
                title={`确认收款：${order?.autoSerial || ''}`}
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

export default OrderDetailPage;
