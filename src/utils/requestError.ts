const REQUEST_ERROR_NOTIFIED = '__requestErrorNotified';

function normalizeMessage(value: unknown): string | undefined {
    if (Array.isArray(value)) {
        const items = value.map(item => String(item || '').trim()).filter(Boolean);
        return items.length ? items.join('；') : undefined;
    }
    if (typeof value !== 'string') return undefined;
    const text = value.trim();
    return text || undefined;
}

export function getRequestErrorMessage(error: any, fallback = '请求失败') {
    return normalizeMessage(error?.data?.message)
        || normalizeMessage(error?.response?.data?.message)
        || normalizeMessage(error?.message)
        || fallback;
}

export function normalizeRequestError(error: any, fallback = '请求失败') {
    const responseData = error?.data ?? error?.response?.data;
    const text = getRequestErrorMessage(error, fallback);
    if (error && typeof error === 'object') {
        // 兼容页面历史代码读取 error.data.message 或 error.message 的不同方式。
        if (responseData !== undefined && error.data === undefined) error.data = responseData;
        error.message = text;
    }
    return text;
}

export function markRequestErrorNotified(error: any) {
    if (error && typeof error === 'object') error[REQUEST_ERROR_NOTIFIED] = true;
}

export function wasRequestErrorNotified(error: any) {
    return Boolean(error?.[REQUEST_ERROR_NOTIFIED]);
}
