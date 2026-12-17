const ADMIN_PORTAL_USER_TYPES = new Set([
  'SUPER_ADMIN',
  'ADMIN',
  'STAFF',
  'CUSTOMER_SERVICE',
  'OPERATION',
  'FINANCE',
]);

export const ADMIN_LOGIN_FORBIDDEN_MESSAGE = '该账号为注册用户，请通过小程序登录';

export function canAccessAdminPortal(user?: { userType?: unknown } | null) {
  const userType = String(user?.userType || '').trim().toUpperCase();
  return ADMIN_PORTAL_USER_TYPES.has(userType);
}
