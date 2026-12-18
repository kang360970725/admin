import {AppearanceButton, AppearanceProvider} from '@/components/Appearance';
import { CustomerServiceOutlined, SafetyCertificateOutlined, AccountBookOutlined, ShopOutlined, MobileOutlined, AppstoreOutlined, ShoppingCartOutlined, TeamOutlined, IdcardOutlined, WalletOutlined, GiftOutlined, SettingOutlined } from '@ant-design/icons';
import {adminMenu} from '@/utils/adminNavigation';
import type { RuntimeConfig } from '@umijs/max';
import React from 'react';
import {Avatar, Badge, Button, Dropdown, Input, List, message, Modal, Popover, Result, Space, Typography, notification, Watermark} from 'antd';
import { BellOutlined, InfoCircleFilled, UserOutlined } from '@ant-design/icons';
import {
    appealMyPenaltyTicket,
    confirmMyPenaltyTicket,
    getMyPenaltyPendingStats,
    getMyPenaltyTickets,
    clearAllRealtimeNotifications,
    clearOneRealtimeNotification,
    getCurrentUser,
    getPublicLatestAppVersion,
    getRealtimeStreamUrl,
    myAnnouncements,
    myPendingForceAnnouncements,
    myRealtimeNotifications,
    readAnnouncement,
    RealtimeNotificationItem,
} from './services/api';
import { useIsMobile } from '@/utils/useIsMobile';
import './global.less';
import { history } from '@umijs/max';
import { maskPhone } from '@/utils/privacy';
import { canAccessAdminPortal } from '@/utils/adminAccess';
import { markRequestErrorNotified, normalizeRequestError } from '@/utils/requestError';

// 后端请求错误由全局入口统一提示。限制同时展示数量，避免历史页面的
// catch 再次提示时形成两个并排错误弹窗。
message.config({ maxCount: 1 });

function showGlobalRequestError(content: string) {
    // 页面级 catch 会在当前 Promise 链中先执行。延后一拍展示全局错误，
    // 可确保旧页面即使仍弹了通用文案，最终保留的也是后端具体 message。
    window.setTimeout(() => message.error(content), 0);
}

const { Text } = Typography;

interface CurrentUser {
    id: number;
    phone: string;
    name?: string;
    username?: string;
    userType: string;
    staffEmploymentStatus?: string;
    level: number;
    balance: number;
    avatar?: string;
    permissions?: string[];
    needResetPwd?: boolean;
    workStatus?: string;
}

interface VersionManifest {
    version?: string;
    buildId?: string;
    releasedAt?: string;
    forceRefresh?: boolean;
    title?: string;
    notes?: string[];
}

const loginPath = '/login';
const API_BASE =
    process.env.NODE_ENV === 'production'
        ? (process.env.API_BASE || 'https://api.lmsdclub.cn')
        : '/api';
const LOCAL_APP_VERSION = String(process.env.APP_VERSION || '');
const LOCAL_APP_BUILD_ID = String(process.env.APP_BUILD_ID || '');
const DEV_VERSION_ACK_STORAGE_KEY = 'DEV_VERSION_REFRESH_ACK_KEY';
const VERSION_ACK_STORAGE_KEY = 'VERSION_REFRESH_ACK_KEY';
const LOCAL_BUILD_PLACEHOLDER_REGEX = /^(development|test|pre|production)-0\.0\.0$/i;
const ICP_RECORD_TEXT = '蜀ICP备2026039511号-1';
const CHUNK_RELOAD_STORAGE_KEY = 'BC_CHUNK_LOAD_RETRY_AT';
const CHUNK_LOAD_ERROR_REGEX = /ChunkLoadError|Loading chunk \d+ failed|Failed to fetch dynamically imported module/i;

function installChunkLoadRecovery() {
    if (typeof window === 'undefined') return;

    const reloadOnce = (reason: unknown) => {
        const text = String((reason as any)?.message || reason || '');
        if (!CHUNK_LOAD_ERROR_REGEX.test(text)) return;

        const now = Date.now();
        const lastRetryAt = Number(sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY) || 0);
        // 同一故障一分钟内只恢复一次，避免资源持续异常时陷入刷新循环。
        if (lastRetryAt > 0 && now - lastRetryAt < 60_000) return;

        sessionStorage.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now));
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.set('__chunk_retry', String(now));
        window.location.replace(nextUrl.toString());
    };

    window.addEventListener('error', (event) => {
        const target = event.target as HTMLScriptElement | null;
        if (target?.tagName === 'SCRIPT' && /\.async\.js(?:\?|$)/i.test(target.src || '')) {
            reloadOnce(`Loading chunk 0 failed: ${target.src}`);
            return;
        }
        reloadOnce(event.error || event.message);
    }, true);
    window.addEventListener('unhandledrejection', (event) => reloadOnce(event.reason));
}

installChunkLoadRecovery();

const IcpRecordFooter: React.FC = () => (
    <div className="bc-icp-footer" aria-label="ICP备案信息">
        <a href="https://beian.miit.gov.cn/" target="_blank" rel="noreferrer">
            {ICP_RECORD_TEXT}
        </a>
    </div>
);

export function rootContainer(container: React.ReactNode) {
    return (
        <AppearanceProvider>
            {container}
            <IcpRecordFooter />
        </AppearanceProvider>
    );
}

async function fetchVersionManifest(): Promise<VersionManifest | null> {
    try {
        const remote: any = await getPublicLatestAppVersion();
        const version = String(remote?.version || '').trim();
        const buildId = String(remote?.buildId || '').trim();
        if (!version || !buildId) {
            // 后台未初始化版本记录，或返回为空对象时，不触发强刷弹窗
            return null;
        }
        return {
            version,
            buildId,
            releasedAt: String(remote.releasedAt || '').trim(),
            forceRefresh: Boolean(remote.forceRefresh),
            title: String(remote.title || '').trim(),
            notes: Array.isArray(remote.notes) ? remote.notes : [],
        };
    } catch (e: any) {
        console.warn('[app-version] load failed, skip popup', e?.message || e);
        return null;
    }
}

function buildVersionKey(manifest?: VersionManifest | null) {
    const version = String(manifest?.version || 'unknown').trim();
    const buildId = String(manifest?.buildId || 'unknown').trim();
    return `${version}#${buildId}`;
}

function formatBeijingDateTime(input?: string) {
    const raw = String(input || '').trim();
    if (!raw) return '-';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return raw;
    return d.toLocaleString('zh-CN', {
        timeZone: 'Asia/Shanghai',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
    });
}

function stripNoteTrailingTime(input?: string) {
    return String(input || '')
        .replace(/\s*[（(]?\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}(?:日)?(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?[)）]?\s*$/g, '')
        .trim();
}

function getVersionAckKey() {
    try {
        const localAck = String(localStorage.getItem(VERSION_ACK_STORAGE_KEY) || '').trim();
        if (localAck) return localAck;
    } catch {
        // ignore
    }
    try {
        return String(sessionStorage.getItem(DEV_VERSION_ACK_STORAGE_KEY) || '').trim();
    } catch {
        return '';
    }
}

function setVersionAckKey(value: string) {
    const val = String(value || '').trim();
    if (!val) return;
    try {
        localStorage.setItem(VERSION_ACK_STORAGE_KEY, val);
    } catch {
        // ignore
    }
    try {
        sessionStorage.setItem(DEV_VERSION_ACK_STORAGE_KEY, val);
    } catch {
        // ignore
    }
}

function doLogout() {
    localStorage.removeItem('token');
    localStorage.removeItem('currentUser');
    window.location.href = loginPath;
}

function decodeJwtExp(token?: string | null): number {
    const raw = String(token || '').trim();
    if (!raw) return 0;
    try {
        const body = raw.split('.')[1] || '';
        const normalized = body.replace(/-/g, '+').replace(/_/g, '/');
        const payload = JSON.parse(window.atob(normalized));
        return Number(payload?.exp || 0);
    } catch {
        return 0;
    }
}

const REFRESH_AHEAD_SECONDS = 30 * 60;
let refreshingTokenPromise: Promise<string | null> | null = null;

function isPublicMenuPath(pathname?: string | null) {
    const path = String(pathname || window.location.pathname || '').trim();
    return path === '/menu' || path.startsWith('/menu/') || path.startsWith('/live-tournament/screen/');
}

async function ensureFreshTokenBeforeRequest(currentToken?: string | null): Promise<string | null> {
    const token = String(currentToken || '').trim();
    if (!token) return null;

    const exp = decodeJwtExp(token);
    const nowSec = Math.floor(Date.now() / 1000);
    if (!exp || exp - nowSec > REFRESH_AHEAD_SECONDS) {
        return token;
    }

    if (!refreshingTokenPromise) {
        refreshingTokenPromise = (async () => {
            try {
                const res = await fetch(`${API_BASE}/auth/refresh`, {
                    method: 'POST',
                    headers: {
                        Authorization: `Bearer ${token}`,
                        'Content-Type': 'application/json',
                    },
                });
                if (!res.ok) return null;
                const data: any = await res.json().catch(() => null);
                const next = String(data?.access_token || '').trim();
                if (next) {
                    localStorage.setItem('token', next);
                    return next;
                }
                return null;
            } catch {
                return null;
            } finally {
                refreshingTokenPromise = null;
            }
        })();
    }
    return refreshingTokenPromise;
}

function getDisplayName(u?: Partial<CurrentUser>) {
    return u?.name || maskPhone(u?.phone) || '当前陪玩';
}

function getWatermarkText(u?: Partial<CurrentUser>) {
    const name = String(u?.name || '').trim();
    const phone = maskPhone(u?.phone);
    return [name, phone !== '-' ? phone : ''].filter(Boolean).join(' ') || 'BlueCat';
}

function getLevelText(u?: Partial<CurrentUser>) {
    const lv = Number(u?.level || 0);
    if (!lv) return '未评级';
    return `Lv.${lv}`;
}

/**
 * 全局初始化数据配置
 */
export async function getInitialState(): Promise<{
    currentUser?: CurrentUser;
    loading?: boolean;
    fetchUserInfo?: () => Promise<CurrentUser | undefined>;
}> {
    const fetchUserInfo = async (): Promise<CurrentUser | undefined> => {
        const token = localStorage.getItem('token');
        // ✅ 未登录是正常状态：不要 throw，否则会进入 catch 并清存储
        if (!token) return undefined;

        try {
            const userInfo = await getCurrentUser();

            if (!canAccessAdminPortal(userInfo)) {
                throw new Error('当前账号无管理后台访问权限');
            }

            // （可选）缓存 currentUser
            if (userInfo) localStorage.setItem('currentUser', JSON.stringify(userInfo));

            if (userInfo?.needResetPwd && window.location.pathname !== '/reset-password') {
                window.location.href = '/reset-password';
            }

            return userInfo;
        } catch (error) {
            localStorage.removeItem('token');
            localStorage.removeItem('currentUser');
            console.error('获取用户信息失败:', error);
            return undefined;
        }
    };

    // ✅ 菜单页是公开页：即使本地有 token，也不做有效性校验，避免失效 token 触发跳转登录
    if (isPublicMenuPath(window.location.pathname)) {
        return { fetchUserInfo };
    }

    // 如果是登录页面，不执行
    if (window.location.pathname !== '/login') {
        const currentUser = await fetchUserInfo();
        return { fetchUserInfo, currentUser };
    }

    return { fetchUserInfo };
}

/**
 * ✅ Layout：PC 维持 ProLayout；/m/* 移动端走“纯内容页”
 */
export const layout: RuntimeConfig['layout'] = (props: any) => {
    const { location } = props || {};
    const pathname = location?.pathname || window.location.pathname;
    const isMobileShell = pathname === '/m' || pathname.startsWith('/m/');
    const isMobile = useIsMobile(768);
    const [announcementOpen, setAnnouncementOpen] = React.useState(false);
    const [announcementList, setAnnouncementList] = React.useState<any[]>([]);
    const [selectedAnnouncementId, setSelectedAnnouncementId] = React.useState<number | null>(null);
    const [forceUnread, setForceUnread] = React.useState<any[]>([]);
    const [realtimeOpen, setRealtimeOpen] = React.useState(false);
    const [realtimeList, setRealtimeList] = React.useState<RealtimeNotificationItem[]>([]);
    const [realtimeUnreadCount, setRealtimeUnreadCount] = React.useState(0);
    const [penaltyPendingTickets, setPenaltyPendingTickets] = React.useState<any[]>([]);
    const [penaltyAppealContent, setPenaltyAppealContent] = React.useState('');
    const [penaltyActionLoading, setPenaltyActionLoading] = React.useState(false);
    const [api, contextHolder] = notification.useNotification();
    // 仅记录“本次进入已确认”的强制公告，刷新或重新登录后会再次弹出
    const [confirmedForceIds, setConfirmedForceIds] = React.useState<number[]>([]);
    const [loadingAnnouncements, setLoadingAnnouncements] = React.useState(false);
    const [versionManifest, setVersionManifest] = React.useState<VersionManifest | null>(null);
    const [versionModalOpen, setVersionModalOpen] = React.useState(false);
    const [forceReadReachedBottom, setForceReadReachedBottom] = React.useState(false);
    const [announcementReadReachedBottom, setAnnouncementReadReachedBottom] = React.useState(false);
    const realtimeEventSourceRef = React.useRef<EventSource | null>(null);
    const realtimeLeaderTimerRef = React.useRef<number | null>(null);
    const realtimeTabIdRef = React.useRef(`tab_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
    const [realtimeStreamDegraded, setRealtimeStreamDegraded] = React.useState(false);
    const forceReadContentRef = React.useRef<HTMLDivElement | null>(null);
    const announcementContentRef = React.useRef<HTMLDivElement | null>(null);
    const versionPromptedRef = React.useRef<string>('');
    const [isRealtimeLeader, setIsRealtimeLeader] = React.useState(false);
    const isDevEnv = String(process.env.UMI_ENV || '') === 'development';
    const currentUser = React.useMemo(() => {
        try {
            const raw = localStorage.getItem('currentUser');
            return raw ? JSON.parse(raw) : null;
        } catch {
            return null;
        }
    }, []);
    const isCustomerService = String(currentUser?.userType || '') === 'CUSTOMER_SERVICE';
    const forceQueue = React.useMemo(
        () => forceUnread.filter((item) => (
            !confirmedForceIds.includes(Number(item?.id))
            && (!isCustomerService || Boolean(item?.forceReadOnce))
        )),
        [forceUnread, confirmedForceIds, isCustomerService],
    );
    const isStaffUser = String(currentUser?.userType || '') === 'STAFF';
    const activePenaltyTicket = penaltyPendingTickets[0] || null;
    const penaltyForceOpen = isStaffUser && penaltyPendingTickets.length > 0;
    const currentForceAnnouncement = forceQueue[0] || null;
    const selectedAnnouncement = React.useMemo(() => {
        if (!announcementList.length) return null;
        const matched = announcementList.find((item: any) => Number(item?.id) === Number(selectedAnnouncementId));
        return matched || announcementList[0] || null;
    }, [announcementList, selectedAnnouncementId]);

    const checkForceReadReachedBottom = React.useCallback(() => {
        const el = forceReadContentRef.current;
        if (!el) return;
        const reached = el.scrollHeight - el.scrollTop - el.clientHeight <= 8;
        setForceReadReachedBottom(reached);
    }, []);

    const checkAnnouncementReadReachedBottom = React.useCallback(() => {
        const el = announcementContentRef.current;
        if (!el) return;
        setAnnouncementReadReachedBottom(el.scrollHeight - el.scrollTop - el.clientHeight <= 8);
    }, []);

    const isPenaltyForceItem = React.useCallback((item?: RealtimeNotificationItem | null) => {
        if (!item) return false;
        const force = Boolean((item as any)?.payload?.force);
        if (!force) return false;
        return ['PENALTY_TICKET', 'PENALTY_APPEAL_REVIEW'].includes(String(item.type || ''));
    }, []);

    const loadAnnouncements = React.useCallback(async () => {
        try {
            setLoadingAnnouncements(true);
            const [list, force] = await Promise.all([myAnnouncements(), myPendingForceAnnouncements()]);
            const rows = Array.isArray(list) ? list : [];
            setAnnouncementList(rows);
            setSelectedAnnouncementId((current) => {
                if (current && rows.some((item: any) => Number(item?.id) === Number(current))) return current;
                return rows[0]?.id ? Number(rows[0].id) : null;
            });
            setForceUnread(Array.isArray(force?.list) ? force.list : []);
        } catch (e: any) {
            console.error('[announcement] load failed', e?.message || e);
        } finally {
            setLoadingAnnouncements(false);
        }
    }, []);

    React.useEffect(() => {
        const token = localStorage.getItem('token');
        if (!token) return;
        setConfirmedForceIds([]);
        loadAnnouncements();
    }, [loadAnnouncements]);

    React.useEffect(() => {
        setForceReadReachedBottom(false);
        const timer = window.setTimeout(() => checkForceReadReachedBottom(), 0);
        return () => window.clearTimeout(timer);
    }, [currentForceAnnouncement?.id, checkForceReadReachedBottom]);

    React.useEffect(() => {
        setAnnouncementReadReachedBottom(false);
        if (!announcementOpen || !selectedAnnouncement) return;
        const timer = window.setTimeout(() => checkAnnouncementReadReachedBottom(), 0);
        return () => window.clearTimeout(timer);
    }, [announcementOpen, selectedAnnouncement?.id, checkAnnouncementReadReachedBottom]);

    const loadPenaltyPendingTickets = React.useCallback(async () => {
        const token = String(localStorage.getItem('token') || '').trim();
        if (!token || !isStaffUser) return;
        try {
            // 仅“待确认/待申诉”需要强制动作，不包含 APPEAL_PENDING
            const listRes: any = await getMyPenaltyTickets({
                page: 1,
                limit: 20,
                status: 'PENDING_CONFIRM',
            });
            const list = Array.isArray(listRes?.data) ? listRes.data : [];
            setPenaltyPendingTickets(list);
            if (!list.length) setPenaltyAppealContent('');
        } catch (e: any) {
            console.error('[penalty-force] load failed', e?.message || e);
        }
    }, [isStaffUser]);

    React.useEffect(() => {
        // 仅陪玩身份：初始化 + 路由变化时主动拉取，不做自动轮询
        if (!isStaffUser) return;
        void loadPenaltyPendingTickets();
    }, [isStaffUser, pathname, loadPenaltyPendingTickets]);

    const loadRealtimeNotifications = React.useCallback(async () => {
        try {
            const res = await myRealtimeNotifications();
            const list = Array.isArray(res?.list) ? res.list : [];
            setRealtimeList(list);
            setRealtimeUnreadCount(Number(res?.unreadCount || list.length));
        } catch (e: any) {
            console.error('[realtime-notification] load failed', e?.message || e);
        }
    }, []);

    React.useEffect(() => {
        const token = String(localStorage.getItem('token') || '').trim();
        if (!token) return;
        const leaderKey = 'bc_realtime_leader';
        const myTabId = realtimeTabIdRef.current;

        const electLeader = () => {
            if (document.hidden) {
                setIsRealtimeLeader(false);
                return;
            }
            const now = Date.now();
            let owner = '';
            let ts = 0;
            try {
                const raw = localStorage.getItem(leaderKey);
                if (raw) {
                    const parsed = JSON.parse(raw);
                    owner = String(parsed?.tabId || '');
                    ts = Number(parsed?.ts || 0);
                }
            } catch {
                // ignore
            }
            const stale = now - ts > 12000;
            if (!owner || owner === myTabId || stale) {
                try {
                    localStorage.setItem(leaderKey, JSON.stringify({ tabId: myTabId, ts: now }));
                } catch {
                    // ignore
                }
                setIsRealtimeLeader(true);
            } else {
                setIsRealtimeLeader(false);
            }
        };

        const onStorage = (evt: StorageEvent) => {
            if (evt.key === leaderKey || evt.key === null) electLeader();
        };
        const onVisibilityChange = () => electLeader();
        electLeader();
        realtimeLeaderTimerRef.current = window.setInterval(electLeader, 5000);
        window.addEventListener('storage', onStorage);
        document.addEventListener('visibilitychange', onVisibilityChange);
        return () => {
            if (realtimeLeaderTimerRef.current) {
                window.clearInterval(realtimeLeaderTimerRef.current);
                realtimeLeaderTimerRef.current = null;
            }
            window.removeEventListener('storage', onStorage);
            document.removeEventListener('visibilitychange', onVisibilityChange);
            if (isRealtimeLeader) {
                try {
                    const raw = localStorage.getItem(leaderKey);
                    if (raw) {
                        const parsed = JSON.parse(raw);
                        if (String(parsed?.tabId || '') === myTabId) localStorage.removeItem(leaderKey);
                    }
                } catch {
                    // ignore
                }
            }
        };
    }, [isRealtimeLeader]);

    const handleRealtimeJump = React.useCallback((item: RealtimeNotificationItem) => {
        if (!item?.route) return;
        const shouldOpenInNewTab =
            Boolean((item as any)?.payload?.openInNewTab) ||
            item.type === 'DISPATCH_ARCHIVED' ||
            item.type === 'DISPATCH_COMPLETED';

        if (shouldOpenInNewTab) {
            window.open(item.route, '_blank', 'noopener,noreferrer');
            return;
        }
        history.push(item.route);
    }, []);

    React.useEffect(() => {
        const token = String(localStorage.getItem('token') || '').trim();
        if (!token || !isRealtimeLeader || document.hidden) return;

        loadRealtimeNotifications();

        // 复用浏览器原生 SSE，减少前端依赖；服务端通过 query.token 鉴权
        const eventSource = new EventSource(getRealtimeStreamUrl(token));
        realtimeEventSourceRef.current = eventSource;
        setRealtimeStreamDegraded(false);

        eventSource.onopen = () => {
            setRealtimeStreamDegraded(false);
        };

        eventSource.onmessage = (evt) => {
            try {
                const payload = JSON.parse(evt.data || '{}');
                const msg = payload?.data ?? payload;
                if (msg?.type === 'snapshot') {
                    const items = Array.isArray(msg?.items) ? msg.items : [];
                    setRealtimeList(items);
                    setRealtimeUnreadCount(Number(msg?.unreadCount || items.length));
                    return;
                }
                if (msg?.type === 'message' && msg?.item) {
                    const item = msg.item as RealtimeNotificationItem;
                    setRealtimeStreamDegraded(false);
                    setRealtimeList((prev) => [msg.item as RealtimeNotificationItem, ...prev].slice(0, 200));
                    setRealtimeUnreadCount(Number(msg?.unreadCount || 0));
                    if (isPenaltyForceItem(item)) {
                        void loadPenaltyPendingTickets();
                    }
                    // 弱提示：右上角实时弹出，可点击直接跳转
                    api.open({
                        key: item.id,
                        message: item.title || '消息通知',
                        description: item.content || '',
                        placement: 'topRight',
                        icon: <InfoCircleFilled style={{ color: '#d46b08' }} />,
                        style: {
                            background: '#fff7e6',
                            border: '1px solid #ffd591',
                            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.18)',
                        },
                        // 弱提示保留更久，便于客服/打手在忙碌中注意到消息
                        duration: 180,
                        onClick: () => {
                            handleRealtimeJump(item);
                        },
                    });
                    return;
                }
                if (msg?.type === 'clear_one' || msg?.type === 'clear_all') {
                    setRealtimeUnreadCount(Number(msg?.unreadCount || 0));
                }
            } catch (e) {
                console.error('[realtime-notification] parse failed', e);
            }
        };

        eventSource.onerror = () => {
            // 连接中断时静默重连（浏览器会自动重连）
            console.warn('[realtime-notification] stream disconnected, browser will retry');
            setRealtimeStreamDegraded(true);
            // 兜底拉取，避免重连间隙错过提醒
            loadRealtimeNotifications();
        };

        return () => {
            eventSource.close();
            realtimeEventSourceRef.current = null;
        };
    }, [loadRealtimeNotifications, api, handleRealtimeJump, isPenaltyForceItem, loadPenaltyPendingTickets, isRealtimeLeader]);

    React.useEffect(() => {
        const token = String(localStorage.getItem('token') || '').trim();
        if (!token || !isRealtimeLeader || document.hidden || !realtimeStreamDegraded) return;
        // SSE 异常时兜底轮询（仅异常期间启用）
        const timer = window.setInterval(() => {
            loadRealtimeNotifications();
        }, 10000);
        return () => window.clearInterval(timer);
    }, [loadRealtimeNotifications, isRealtimeLeader, realtimeStreamDegraded]);

    const submitPenaltyConfirmInModal = React.useCallback(async () => {
        if (!activePenaltyTicket?.id) return;
        try {
            setPenaltyActionLoading(true);
            await confirmMyPenaltyTicket({ ticketId: Number(activePenaltyTicket.id) });
            message.success('处罚已确认');
            setPenaltyAppealContent('');
            await loadPenaltyPendingTickets();
        } catch (e: any) {
            message.error(e?.data?.message || e?.response?.data?.message || e?.message || '确认处罚失败');
        } finally {
            setPenaltyActionLoading(false);
        }
    }, [activePenaltyTicket, loadPenaltyPendingTickets]);

    const submitPenaltyAppealInModal = React.useCallback(async () => {
        if (!activePenaltyTicket?.id) return;
        const content = String(penaltyAppealContent || '').trim();
        if (!content) {
            message.warning('请先填写申诉说明');
            return;
        }
        try {
            setPenaltyActionLoading(true);
            await appealMyPenaltyTicket({
                ticketId: Number(activePenaltyTicket.id),
                content,
            });
            message.success('申诉已提交');
            setPenaltyAppealContent('');
            await loadPenaltyPendingTickets();
        } catch (e: any) {
            message.error(e?.data?.message || e?.response?.data?.message || e?.message || '提交申诉失败');
        } finally {
            setPenaltyActionLoading(false);
        }
    }, [activePenaltyTicket, penaltyAppealContent, loadPenaltyPendingTickets]);

    React.useEffect(() => {
        const token = String(localStorage.getItem('token') || '').trim();
        if (!token) return;

        const checkVersionManifest = async () => {
            try {
                const manifest = await fetchVersionManifest();
                if (!manifest) {
                    console.warn('[app-version] no active release record, skip popup');
                    return;
                }
                const remoteVersion = String(manifest?.version || '').trim();
                const remoteBuildId = String(manifest?.buildId || '').trim();
                const forceRefresh = Boolean(manifest?.forceRefresh);
                if (!forceRefresh) return;

                const hasReliableLocalBuildId = Boolean(
                    LOCAL_APP_BUILD_ID && !LOCAL_BUILD_PLACEHOLDER_REGEX.test(LOCAL_APP_BUILD_ID),
                );
                const hasReliableLocalVersion = Boolean(
                    LOCAL_APP_VERSION && LOCAL_APP_VERSION !== '0.0.0',
                );

                // 优先按 buildId 判定；若本地 buildId 丢失，退化到 version 判定；
                // 如远端有 buildId 但本地缺失，也按“需刷新”处理，避免漏弹窗。
                const mismatchByBuildId = Boolean(
                    remoteBuildId && hasReliableLocalBuildId && remoteBuildId !== LOCAL_APP_BUILD_ID,
                );
                const mismatchByVersion = Boolean(
                    remoteVersion && hasReliableLocalVersion && remoteVersion !== LOCAL_APP_VERSION,
                );
                // 本地版本信息是占位值时，不做强刷判定，先允许进入后台完成基线配置
                const mismatchByMissingLocalBuildId = Boolean(
                    remoteBuildId && !hasReliableLocalBuildId && hasReliableLocalVersion,
                );
                const needRefresh = mismatchByBuildId || mismatchByVersion || mismatchByMissingLocalBuildId;
                if (!needRefresh) return;

                const remoteKey = `${remoteVersion || 'unknown'}#${remoteBuildId || 'unknown'}`;
                const ackKey = getVersionAckKey();
                // 同一 version/build 已确认过刷新，则不再重复弹窗
                if (ackKey === remoteKey) return;
                if (versionPromptedRef.current === remoteKey) return;
                versionPromptedRef.current = remoteKey;

                setVersionManifest(manifest);
                setVersionModalOpen(true);
            } catch (e: any) {
                console.error('[version-manifest] check failed', e?.message || e);
            }
        };

        checkVersionManifest();
    }, [isDevEnv]);

    return {
        logo: 'https://img.alicdn.com/tfs/TB1YHEpwUT1gK0jSZFhXXaAtVXa-28-27.svg',
        title: '蓝猫陪玩管理系统',
        layout: 'side',
        collapsible: false,

        // ✅ /m/* 仍走纯内容；普通后台页面在移动端保留 ProLayout 顶部菜单入口，避免竖屏无菜单。
        menuDataRender: isMobileShell ? undefined : (items) => {
            const icons: Record<string,React.ReactNode> = {
                'nav-desk': <AppstoreOutlined/>,
                'nav-orders': <ShoppingCartOutlined/>,
                'nav-support': <CustomerServiceOutlined/>,
                'nav-rental': <SafetyCertificateOutlined/>,
                'nav-members': <TeamOutlined/>,
                'nav-personal': <UserOutlined/>,
                'nav-staff': <IdcardOutlined/>,
                'nav-funds': <WalletOutlined/>,
                'nav-bills': <AccountBookOutlined/>,
                'nav-goods': <ShopOutlined/>,
                'nav-ops': <GiftOutlined/>,
                'nav-mini': <MobileOutlined/>,
                'nav-settings': <SettingOutlined/>,
            };
            return adminMenu(items).map(item => ({...item, icon: icons[String(item.key)] || item.icon}));
        },
        menuRender: isMobileShell ? false : undefined,
        menuHeaderRender: isMobileShell ? false : undefined,
        headerRender: isMobileShell ? false : undefined,
        footerRender: isMobileShell ? false : undefined,
        collapsedButtonRender: isMobileShell ? false : undefined,
        siderWidth: isMobileShell ? 0 : undefined,
        pageTitleRender: isMobileShell ? false : undefined,

        // ✅ 关键：移动端去掉内容区域 padding，让页面成为“纯内容”
        contentStyle: isMobileShell ? { padding: 0, margin: 0 } : undefined,

        // ✅ pure 模式（可选，支持则更干净）
        pure: isMobileShell ? true : undefined,

        menuFooterRender: (props: any) => {
            if (isMobileShell) return null;
            const collapsed = Boolean(props?.collapsed);
            const name = getDisplayName(currentUser);
            const levelText = getLevelText(currentUser);
            const avatar = currentUser?.avatar ? (
                <Avatar size={collapsed ? 32 : 36} src={currentUser.avatar} />
            ) : (
                <Avatar size={collapsed ? 32 : 36} icon={<UserOutlined />} />
            );

            return (
                <Dropdown
                    menu={{
                        items: [{ key: 'logout', label: '退出登录' }],
                        onClick: ({ key }) => {
                            if (key === 'logout') doLogout();
                        },
                    }}
                    placement="top"
                >
                    <div className={collapsed ? 'bc-sider-user-footer collapsed' : 'bc-sider-user-footer'}>
                        {avatar}
                        {!collapsed ? (
                            <div className="bc-sider-user-meta">
                                <Text className="bc-sider-user-name">{name}</Text>
                                <Text className="bc-sider-user-level" type="secondary">
                                    {levelText}
                                </Text>
                            </div>
                        ) : null}
                    </div>
                </Dropdown>
            );
        },

        // ✅ 右上角个人信息区域（保留你原逻辑）
        avatarProps: {
            size: 'small',
            title: '当前陪玩',
            render: (_props: any, _defaultDom: React.ReactNode) => {
                let currentUser: Partial<CurrentUser> | undefined;
                try {
                    const cached = localStorage.getItem('currentUser');
                    if (cached) currentUser = JSON.parse(cached);
                } catch (e) {
                    // ignore
                }

                const name = getDisplayName(currentUser);
                const levelText = getLevelText(currentUser);
                const menuItems = [{ key: 'logout', label: '退出登录' }];

                return (
                    <Dropdown
                        menu={{
                            items: menuItems,
                            onClick: ({ key }) => {
                                if (key === 'logout') doLogout();
                            },
                        }}
                    >
            <span className="bm-user-center">
              {currentUser?.avatar ? (
                  <Avatar size="small" src={currentUser.avatar} />
              ) : (
                  <Avatar size="small" icon={<UserOutlined />} />
              )}
                <Text className="bm-user-name">{name}</Text>
                {/* 你之前的“评级文案”，保留但不抢眼 */}
                <Text className="bm-user-tag" type="secondary" style={{ fontSize: 12 }}>
                {levelText}
              </Text>
            </span>
                    </Dropdown>
                );
            },
        },

        actionsRender: () => [
            <AppearanceButton key="appearance" />,
            <Popover
                key="realtime-popover"
                trigger="click"
                placement="bottomRight"
                open={realtimeOpen}
                onOpenChange={async (open) => {
                    setRealtimeOpen(open);
                    if (open) await loadRealtimeNotifications();
                }}
                content={(
                    <div style={{ width: 'min(360px, calc(100vw - 56px))', maxHeight: 'min(460px, 70dvh)', overflow: 'auto' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                            <Text strong>实时消息</Text>
                            <Button
                                danger
                                size="small"
                                onClick={async () => {
                                    await clearAllRealtimeNotifications();
                                    setRealtimeList([]);
                                    setRealtimeUnreadCount(0);
                                    message.success('已全部清空');
                                }}
                            >
                                全部清空
                            </Button>
                        </div>
                        <List
                            dataSource={realtimeList}
                            locale={{ emptyText: '暂无实时消息' }}
                            renderItem={(item) => (
                                <List.Item
                                    actions={[
                                        item.route ? (
                                            <a
                                                key="goto"
                                                onClick={() => {
                                                    handleRealtimeJump(item);
                                                    setRealtimeOpen(false);
                                                }}
                                            >
                                                跳转
                                            </a>
                                        ) : null,
                                        <a
                                            key="clear-one"
                                            onClick={async () => {
                                                await clearOneRealtimeNotification({ id: item.id });
                                                setRealtimeList((prev) => prev.filter((x) => x.id !== item.id));
                                                setRealtimeUnreadCount((prev) => Math.max(0, prev - 1));
                                            }}
                                        >
                                            清空
                                        </a>,
                                    ].filter(Boolean as any)}
                                >
                                    <List.Item.Meta
                                        title={<Space><span>{item.title}</span><Text type="secondary">{item.type}</Text></Space>}
                                        description={(
                                            <div>
                                                <div>{item.content}</div>
                                                <Text type="secondary" style={{ fontSize: 12 }}>
                                                    {new Date(item.createdAt).toLocaleString()}
                                                </Text>
                                            </div>
                                        )}
                                    />
                                </List.Item>
                            )}
                        />
                    </div>
                )}
            >
                <Badge key="realtime-badge" count={realtimeUnreadCount} offset={[-2, 4]}>
                    <Button
                        aria-label="消息中心" key="realtime-notifications"
                        type={realtimeUnreadCount > 0 ? 'primary' : 'text'}
                        icon={<BellOutlined />}
                    >
                        {isMobile ? '消息' : '消息中心'}
                    </Button>
                </Badge>
            </Popover>,
            <Badge key="announcements-badge" count={forceQueue.length} offset={[-2, 4]}>
                <Button
                    aria-label="公告中心" key="announcements"
                    type={forceQueue.length > 0 ? 'primary' : 'text'}
                    danger={forceQueue.length > 0}
                    icon={<InfoCircleFilled />}
                    onClick={async () => {
                        setAnnouncementOpen(true);
                        await loadAnnouncements();
                    }}
                >
                    {isMobile ? '公告' : '公告中心'}
                </Button>
            </Badge>,
        ],

        onPageChange: ({ location }: any) => {
            const token = localStorage.getItem('token');
            const path = window.location.pathname;
            const allowAnonymous =
                path === '/login' ||
                path === '/reset-password' ||
                isPublicMenuPath(path) ||
                path === '/chest-event';

            if (!token && !allowAnonymous) {
                window.location.href = '/login';
            }

            const pathname = location?.pathname || window.location.pathname;

            const isMobileRoute = pathname === '/m' || pathname.startsWith('/m/');
            const isTournamentStageRoute =
                pathname.startsWith('/ops/live-tournament/stage/') ||
                pathname.startsWith('/live-tournament/screen/');

            const cls = 'bc-mobile-fullscreen';
            if (isMobileRoute) {
                document.body.classList.add(cls);
            } else {
                document.body.classList.remove(cls);
            }

            const stageCls = 'bc-tournament-stage-fullscreen';
            if (isTournamentStageRoute) {
                document.body.classList.add(stageCls);
            } else {
                document.body.classList.remove(stageCls);
            }
        },
        childrenRender: (children) => {
            // ✅ 兜底：清掉历史遗留 403 标记，防止全站被截胡
            try {
                sessionStorage.removeItem('LAST_403_CODE');
                sessionStorage.removeItem('LAST_403_MESSAGE');
            } catch {}
            const pathname = window.location.pathname || '';
            const skipWatermark =
                pathname === '/login' ||
                pathname === '/reset-password' ||
                isPublicMenuPath(pathname) ||
                pathname === '/chest-event';
            const watermarkContent = skipWatermark ? children : (
                <Watermark
                    content={getWatermarkText(currentUser)}
                    gap={[140, 108]}
                    font={{ fontSize: 14, color: 'rgba(0,0,0,0.075)' }}
                    zIndex={1}
                >
                    {children}
                </Watermark>
            );

            return (
                <>
                    {contextHolder}
                    {watermarkContent}

                    <Modal
                        title="公告中心"
                        open={announcementOpen}
                        width="min(1040px, calc(100vw - 32px))"
                        styles={{
                            body: {
                                height: 'min(680px, calc(100vh - 180px))',
                                overflowY: 'hidden',
                                overflowX: 'hidden',
                                paddingTop: 8,
                            },
                        }}
                        footer={null}
                        onCancel={() => setAnnouncementOpen(false)}
                    >
                        <div className="bc-announcement-center">
                            <div className="bc-announcement-list">
                                <List
                                    loading={loadingAnnouncements}
                                    dataSource={announcementList}
                                    locale={{ emptyText: '暂无公告' }}
                                    renderItem={(item: any) => {
                                        const active = Number(item?.id) === Number(selectedAnnouncement?.id);
                                        const summary = stripNoteTrailingTime(String(item?.content || '').replace(/<[^>]+>/g, ' '));
                                        return (
                                            <List.Item
                                                className={active ? 'bc-announcement-item active' : 'bc-announcement-item'}
                                                onClick={() => setSelectedAnnouncementId(Number(item.id))}
                                            >
                                                <div className="bc-announcement-item-main">
                                                    <Space size={6} wrap>
                                                        <Text strong={!item.isRead}>{item.title || '-'}</Text>
                                                        {item.forceRead ? <Text type="danger">强制阅读</Text> : null}
                                                        {item.forceReadOnce ? <Text type="warning">首次强制</Text> : null}
                                                        {!item.isRead ? <Badge status="processing" text="未读" /> : null}
                                                    </Space>
                                                    <Text className="bc-announcement-summary" type="secondary">
                                                        {summary || '暂无正文'}
                                                    </Text>
                                                </div>
                                            </List.Item>
                                        );
                                    }}
                                />
                            </div>
                            <div className="bc-announcement-detail">
                                {selectedAnnouncement ? (
                                    <>
                                        <div className="bc-announcement-detail-head">
                                            <div>
                                                <Typography.Title level={5} style={{ margin: 0 }}>
                                                    {selectedAnnouncement.title || '-'}
                                                </Typography.Title>
                                                <Space size={8} wrap style={{ marginTop: 6 }}>
                                                    {selectedAnnouncement.forceRead ? <Text type="danger">强制阅读</Text> : null}
                                                    {selectedAnnouncement.forceReadOnce ? <Text type="warning">首次强制</Text> : null}
                                                    <Text type="secondary">{selectedAnnouncement.isRead ? '已读' : '未读'}</Text>
                                                </Space>
                                            </div>
                                            {!selectedAnnouncement.isRead ? (
                                                <Button
                                                    type="primary"
                                                    disabled={Boolean(selectedAnnouncement.forceReadOnce) && !announcementReadReachedBottom}
                                                    onClick={async () => {
                                                        await readAnnouncement({ announcementId: selectedAnnouncement.id });
                                                        await loadAnnouncements();
                                                    }}
                                                >
                                                    标记已读
                                                </Button>
                                            ) : null}
                                        </div>
                                        <div
                                            ref={announcementContentRef}
                                            onScroll={checkAnnouncementReadReachedBottom}
                                            className="bc-announcement-content"
                                            dangerouslySetInnerHTML={{ __html: selectedAnnouncement.content || '' }}
                                        />
                                    </>
                                ) : (
                                    <div className="bc-announcement-empty">
                                        <Text type="secondary">暂无公告</Text>
                                    </div>
                                )}
                            </div>
                        </div>
                    </Modal>

                    <Modal
                        title={currentForceAnnouncement?.forceReadOnce ? '首次强制阅读公告' : '强制阅读公告（每次进入需确认）'}
                        // 客服免除“每次进入”强弹，但首次未读公告仍需强制阅读。
                        open={!versionModalOpen && forceQueue.length > 0}
                        closable={false}
                        maskClosable={false}
                        width="min(960px, calc(100vw - 32px))"
                        styles={{
                            body: {
                                paddingTop: 12,
                                maxHeight: 'calc(100vh - 230px)',
                                overflow: 'hidden',
                            },
                        }}
                        okButtonProps={{ disabled: !forceReadReachedBottom }}
                        cancelButtonProps={{ style: { display: 'none' } }}
                        okText="已阅读，下一条"
                        onOk={async () => {
                            const current = currentForceAnnouncement;
                            if (!current) return;
                            await readAnnouncement({ announcementId: current.id });
                            setConfirmedForceIds((prev) => [...prev, Number(current.id)]);
                            setForceReadReachedBottom(false);
                        }}
                    >
                        {currentForceAnnouncement ? (
                            <div style={{ display: 'flex', flexDirection: 'column', maxHeight: 'calc(100vh - 290px)' }}>
                                <Typography.Title level={5} style={{ marginBottom: 12 }}>
                                    {currentForceAnnouncement.title}
                                </Typography.Title>
                                <div
                                    ref={forceReadContentRef}
                                    onScroll={checkForceReadReachedBottom}
                                    style={{
                                        flex: 1,
                                        minHeight: 160,
                                        overflowY: 'auto',
                                        overflowX: 'hidden',
                                        paddingRight: 8,
                                    }}
                                    dangerouslySetInnerHTML={{ __html: currentForceAnnouncement.content || '' }}
                                />
                                <Typography.Text type="secondary" style={{ marginTop: 10 }}>
                                    请先阅读到底，再点击“已阅读，下一条”
                                </Typography.Text>
                            </div>
                        ) : null}
                    </Modal>

                    <Modal
                        title={versionManifest?.title || '版本更新说明'}
                        open={versionModalOpen}
                        closable={false}
                        maskClosable={false}
                        keyboard={false}
                        cancelButtonProps={{ style: { display: 'none' } }}
                        okText="立即刷新"
                        onOk={() => {
                            setVersionAckKey(buildVersionKey(versionManifest));
                            window.location.reload();
                        }}
                    >
                        <Space direction="vertical" style={{ width: '100%' }} size={10}>
                            <Text>
                                检测到系统已发布新版本，为避免功能异常，请立即刷新页面加载最新资源。
                            </Text>
                            <Text type="secondary">
                                当前版本：{LOCAL_APP_VERSION || '-'}（{LOCAL_APP_BUILD_ID || '-'}）
                            </Text>
                            <Text type="secondary">
                                最新版本：{versionManifest?.version || '-'}（{versionManifest?.buildId || '-'}）
                            </Text>
                            <Text type="secondary">
                                发布时间：{formatBeijingDateTime(versionManifest?.releasedAt)}
                            </Text>
                            <List
                                size="small"
                                bordered
                                dataSource={(Array.isArray(versionManifest?.notes) ? versionManifest?.notes : [])
                                    .map((x) => stripNoteTrailingTime(String(x || '')))
                                    .filter(Boolean)}
                                locale={{ emptyText: '暂无更新说明' }}
                                renderItem={(note) => <List.Item>{note}</List.Item>}
                            />
                        </Space>
                    </Modal>

                    <Modal
                        title="强提醒：罚单待处理"
                        open={penaltyForceOpen}
                        closable={false}
                        maskClosable={false}
                        keyboard={false}
                        footer={(
                            <Space>
                                <Button
                                    loading={penaltyActionLoading}
                                    onClick={submitPenaltyAppealInModal}
                                >
                                    提交申诉
                                </Button>
                                <Button
                                    type="primary"
                                    danger
                                    loading={penaltyActionLoading}
                                    onClick={submitPenaltyConfirmInModal}
                                >
                                    确认处罚
                                </Button>
                            </Space>
                        )}
                    >
                        {activePenaltyTicket ? (
                            <div>
                                <Typography.Title level={5}>
                                    你有待处理罚单（必须确认处罚或提交申诉）
                                </Typography.Title>
                                <div style={{ marginBottom: 8 }}>罚单号：{activePenaltyTicket.ticketNo || '-'}</div>
                                <div style={{ marginBottom: 8 }}>处罚金额：{activePenaltyTicket.finalAmount ?? '-'}</div>
                                <div style={{ marginBottom: 8 }}>当前剩余待处理：{penaltyPendingTickets.length}</div>
                                <Input.TextArea
                                    rows={4}
                                    placeholder="如需申诉，请填写申诉说明（必填）"
                                    value={penaltyAppealContent}
                                    onChange={(e) => setPenaltyAppealContent(e.target.value)}
                                    maxLength={2000}
                                />
                            </div>
                        ) : null}
                    </Modal>
                </>
            );
        },

    };
};

export const request: RuntimeConfig['request'] = {
    timeout: 10000,
    errorConfig: {
        errorHandler: (error: any) => {
            const status = error?.response?.status;
            const data = error?.data ?? error?.response?.data;
            const isPublicMenu = isPublicMenuPath(window.location.pathname);

            // 先统一错误结构，兼容页面读取 error.data.message、
            // error.response.data.message 或 error.message 的历史写法。
            normalizeRequestError(error);
            markRequestErrorNotified(error);

            if (status === 401) {
                if (isPublicMenu) {
                    message.error(data?.message || '公开菜单加载失败，请稍后重试');
                    return;
                }
                message.error(data?.message || '登录已过期，请重新登录');
                doLogout();
                return;
            }
            if (status === 403) {
                const code = data?.code || '';
                const msg = data?.message || '无权访问';

                // 冻结：引导去钱包（仍在 Layout 内跳转，不刷新）
                if (code === 'ACCOUNT_FROZEN') {
                    message.warning(msg);
                    history.push('/wallet/overview');
                    return;
                }

                // 禁用：清登录态并去登录页
                if (code === 'ACCOUNT_DISABLED') {
                    message.error(msg);
                    localStorage.removeItem('token');
                    localStorage.removeItem('currentUser');
                    history.push('/login');
                    return;
                }

                // 其他 403：最简单——进 403 路由（Layout 仍然保留）
                if (isPublicMenu) {
                    message.error(msg);
                    return;
                }
                message.error(msg);
                history.push(`/403?code=${encodeURIComponent(code)}&msg=${encodeURIComponent(msg)}`);
                return;
            }





            if (status && status >= 400) {
                showGlobalRequestError(normalizeRequestError(error));
                return;
            }

            showGlobalRequestError('网络错误，请检查网络连接');
            console.error('请求错误:', error);
        },
    },
    requestInterceptors: [
        async (url: string, options: any) => {
            let token = localStorage.getItem('token');
            const isAuthLogin = String(url || '').includes('/auth/login');
            const isAuthRefresh = String(url || '').includes('/auth/refresh');
            const isTournamentControlScreen =
                window.location.pathname.startsWith('/live-tournament/screen/') &&
                new URLSearchParams(window.location.search).get('viewOnly') !== '1';
            const skipAuthForPublicMenu = isPublicMenuPath(window.location.pathname) && !isTournamentControlScreen;
            if (token && !isAuthLogin && !isAuthRefresh && !skipAuthForPublicMenu) {
                token = await ensureFreshTokenBeforeRequest(token);
            }
            const headers = { ...(options?.headers || {}) };

            if (token && !skipAuthForPublicMenu) headers.Authorization = `Bearer ${token}`;
            if (!(options.data instanceof FormData)) headers['Content-Type'] = headers['Content-Type'] || 'application/json';

            return { url, options: { ...options, headers } };
        },
    ],
    responseInterceptors: [
        (response: any) => {
            const refreshedToken = String(response?.headers?.get?.('x-access-token') || '').trim();
            if (refreshedToken) {
                localStorage.setItem('token', refreshedToken);
            }
            return response;
        },
    ],
};
