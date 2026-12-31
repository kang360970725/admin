export default function access(initialState: { currentUser?: any } | undefined) {
  const { currentUser } = initialState ?? {};

  const permissions = currentUser?.permissions || [];
  const userType = String(currentUser?.userType || '').trim().toUpperCase();
  const roleName = String(
    currentUser?.role?.name
    || currentUser?.Role?.name
    || currentUser?.roleName
    || '',
  ).trim().toUpperCase();
  const roleCode = String(
    currentUser?.role?.code
    || currentUser?.Role?.code
    || currentUser?.roleCode
    || currentUser?.roleKey
    || '',
  ).trim().toUpperCase();
  const staffEmploymentStatus = String(currentUser?.staffEmploymentStatus || '').trim().toUpperCase();
  const isSuperAdmin = userType === 'SUPER_ADMIN' || roleName === 'SUPER_ADMIN' || roleCode === 'SUPER_ADMIN';
  const isDispatchEligibleStaff = !(
    userType === 'STAFF' &&
    (staffEmploymentStatus === 'EXITED' || staffEmploymentStatus === 'BLACKLISTED')
  );
  const has = (key: string) => permissions.includes(key);
  const canViewStoreDashboard = userType === 'SUPER_ADMIN' || ['SUPER_ADMIN', 'STORE_MANAGER', '店长'].includes(roleName);
  const canResolveComplaint = canViewStoreDashboard || has('orders:complaints:resolve:button');
  const canViewMemberUsers = isSuperAdmin || has('users:member:page');
  const canViewStaffUsers = isSuperAdmin || has('users:staff:page');
  const canViewStaffRentalRisk = isSuperAdmin || has('users:staff-rental-risk:page');
  const canViewRentalOrders = isSuperAdmin || has('rental-orders:page');
  const canManageOrderArchiveInstructions = isSuperAdmin || has('orders:archive-instructions:page');
  const canViewInternalUsers = isSuperAdmin || has('users:internal:page');
  const canViewAllUsers = false;
  const canManageStaffUsers = canViewStaffUsers;
  const canCreateMemberUser = isSuperAdmin || has('users:member:create:button');
  const canCreateStaffUser = isSuperAdmin || has('users:staff:create:button');
  const canCreateInternalUser = isSuperAdmin || has('users:internal:create:button');
  const canEditMemberUser = isSuperAdmin || has('users:member:edit:button');
  const canEditStaffUser = isSuperAdmin || has('users:staff:edit:button');
  const canRejectStaffLeave = isSuperAdmin || userType === 'ADMIN' || ['CS_MANAGER', 'STORE_MANAGER'].includes(roleName) || has('users:staff:leave-reject:button');
  const canEditInternalUser = isSuperAdmin || has('users:internal:edit:button');
  const canDeleteMemberUser = isSuperAdmin || has('users:member:delete:button');
  const canGrantMemberCoupon = isSuperAdmin || has('users:member:coupon-grant:button');
  const canDeleteStaffUser = isSuperAdmin || has('users:staff:delete:button');
  const canDeleteInternalUser = isSuperAdmin || has('users:internal:delete:button');
  const canAssignStaffRole = isSuperAdmin || has('users:staff:assign-role:button');
  const canAssignInternalRole = isSuperAdmin || has('users:internal:assign-role:button');
  const canResetStaffPassword = isSuperAdmin || has('users:staff:reset-password:button');
  const canResetInternalPassword = isSuperAdmin || has('users:internal:reset-password:button');
  const hasLegacySystemAdmin = has('system:role:page');
  const hasFinanceRecords = has('finance:records:list');
  const canUseOwnStaffWallet = userType === 'STAFF' && isDispatchEligibleStaff;
  const canViewWalletOverview = has('wallet:overview:page') || has('wallet:withdrawals:page') || canUseOwnStaffWallet;
  const canViewWalletMemberLevels = has('wallet:member-levels:page') || has('wallet:withdrawals:page');
  const canViewWalletMemberBenefits = has('wallet:member-benefits:page') || canViewWalletMemberLevels;
  const canViewWalletRechargePlans = has('wallet:recharge-plans:page') || has('wallet:withdrawals:page');
  const canViewWalletMemberRecharges = has('wallet:member-recharges:page') || has('wallet:withdrawals:page');

  return {
    canViewMembership: canViewMemberUsers || canViewWalletMemberLevels || canViewWalletMemberBenefits || canViewWalletRechargePlans || canViewWalletMemberRecharges,
    canViewMerchantBusiness: canViewStaffRentalRisk || canViewRentalOrders,
    canViewRentalOrders,
    canCreateRentalOrder: isSuperAdmin || has('rental-orders:create:button'),
    canSettleRentalOrder: isSuperAdmin || has('rental-orders:settle:button'),
    canReconcileRentalOrder: isSuperAdmin || has('rental-orders:reconcile:button'),
    canVoidRentalOrder: isSuperAdmin || has('rental-orders:void:button'),
    // 系统管理
    canViewRoleManagement: has('system:role:page'),
    canViewPermissionManagement: has('system:permission:page'),
    canManageMenuSharing: isSuperAdmin || has('system:game-project:page'),
    canManageMenuRights: isSuperAdmin || has('miniapp:protocols:page') || hasLegacySystemAdmin,
    canViewGameProjectManagement: has('system:game-project:page'),
    canViewSystemConfigs: has('system:configs:page') || hasLegacySystemAdmin,
    canViewMiniappHomeConfig: has('miniapp:home:page') || hasLegacySystemAdmin,
    canViewMiniappCustomerServiceConfig: has('miniapp:customer-service:page') || hasLegacySystemAdmin,
    canViewMiniappProtocols: has('miniapp:protocols:page') || hasLegacySystemAdmin,
    canViewAppVersions: has('system:app-versions:page') || hasLegacySystemAdmin,
    canViewAnnouncements: has('system:announcements:page') || hasLegacySystemAdmin,
    canViewQuestionnairesAdmin: has('system:questionnaires:page') || hasLegacySystemAdmin,
    canViewDutyCsSchedules: has('system:duty-cs:page') || hasLegacySystemAdmin,
    canViewNotificationTestPush: has('system:notification-test-push:page') || hasLegacySystemAdmin,
    canViewWechatBindingTest: isSuperAdmin || has('system:wechat-binding-test:page'),
    canViewUserLogs: has('system:user-logs:page') || hasLegacySystemAdmin,
    canViewChestDemo: has('ops:promotion:page') || has('chest:page') || hasLegacySystemAdmin,
    canViewCoupons: has('coupons:page') || has('coupons:user-coupons:list') || hasLegacySystemAdmin,
    canViewPenalties: has('penalties:page') || has('penalties:ticket:create') || hasLegacySystemAdmin,

    // 用户/评级
    canViewUsers: canViewStaffUsers || canViewInternalUsers || canViewAllUsers,
    canViewMemberUsers,
    canViewStaffUsers,
    canViewStaffRentalRisk,
    canViewInternalUsers,
    canViewAllUsers,
    canViewStaffRatings: has('staff-ratings:page'),
    canSeeAdmin: isSuperAdmin,
    canCreateUser: canCreateMemberUser || canCreateStaffUser || canCreateInternalUser,
    canCreateMemberUser,
    canCreateStaffUser,
    canCreateInternalUser,
    canDeleteUser: canDeleteMemberUser || canDeleteStaffUser || canDeleteInternalUser,
    canDeleteMemberUser,
    canDeleteStaffUser,
    canDeleteInternalUser,
    canEditUser: canEditMemberUser || canEditStaffUser || canEditInternalUser,
    canEditMemberUser,
    canEditStaffUser,
    canRejectStaffLeave,
    canEditInternalUser,
    canAssignUserRole: canAssignStaffRole || canAssignInternalRole,
    canAssignStaffRole,
    canAssignInternalRole,
    canManageStaffUsers,
    canReadUserTransactions: isSuperAdmin || has('wallet:transactions:page') || has('wallet:withdrawals:page') || has('finance:records:list'),
    canManageUserDeposit: isSuperAdmin || has('wallet:withdrawals:page') || has('finance:records:list'),
    canViewStaffWalletStats: isSuperAdmin || has('users:staff:wallet-stats:button'),
    canChangeLevel: isSuperAdmin || has('users:staff:change-level:button'),
    canResetPassword: canResetStaffPassword || canResetInternalPassword,
    canResetStaffPassword,
    canResetInternalPassword,
    canStaffExit: isSuperAdmin || has('users:staff:exit:button'),
    canStaffClear: isSuperAdmin || has('users:staff:clear:button'),
    canResetWithdrawQrCode: isSuperAdmin || roleName === 'STORE_MANAGER' || has('users:staff:withdraw-qr-reset:button'),
    canViewExcellentStaff: isSuperAdmin || has('users:excellent-staff:page'),
    canManageExcellentStaff: isSuperAdmin || has('users:excellent-staff:manage:button'),
    canManualMemberRecharge: isSuperAdmin || has('users:member:recharge:button'),
    canGrantMemberCoupon,
    canAdjustMemberLevel: isSuperAdmin || has('users:member:level-adjust:button'),
    canManageMemberGameCards: isSuperAdmin || has('users:member:game-card:button'),
    canCreateRating: isSuperAdmin,
    canEditRating: isSuperAdmin,
    canDeleteRating: isSuperAdmin,

    // 服务者中心
    canViewMyOrders: has('staff:my-orders:page') && isDispatchEligibleStaff,
    canViewWorkbench: has('staff:workbench:page') && isDispatchEligibleStaff,
    canViewStaffQuestionnaires: (has('staff:questionnaires:page') || has('staff:workbench:page')) && isDispatchEligibleStaff,
    canViewOwnStaffCard: userType === 'STAFF',

    // 订单/结算
    canViewClub: canViewStoreDashboard || has('performance:club:view'),
    canViewStoreDashboard,
    canViewOrderManagement: canResolveComplaint || has('orders:list:page') || has('service:feedback:page') || has('orders:complaints:page') || canManageOrderArchiveInstructions,
    canViewLiveTournament: isSuperAdmin || has('live-tournament:view') || has('live-tournament:operate') ||
      has('live-tournament:score-entry:button') || has('live-tournament:score-publish:button') ||
      has('live-tournament:ticket-settle:button'),
    canOperateLiveTournament: isSuperAdmin || has('live-tournament:operate'),
    canEnterLiveTournamentScores: isSuperAdmin || has('live-tournament:score-entry:button'),
    canPublishLiveTournamentScores: isSuperAdmin || has('live-tournament:score-publish:button'),
    canSettleLiveTournamentTickets: isSuperAdmin || has('live-tournament:ticket-settle:button'),
    canViewOrdersList: has('orders:list:page'),
    canManageOrderArchiveInstructions,
    canViewOrderDetail: has('orders:detail:page'),
    canViewOrderReviews: has('orders:list:page'),
    canResolveComplaint,
    canRefundComplaint: isSuperAdmin || has('orders:detail:refund:button'),
    canSubmitComplaint: isSuperAdmin || has('orders:list:page') || has('orders:complaints:resolve:button'),
    canViewOrderComplaints: canResolveComplaint || has('orders:complaints:page') || has('orders:list:page'),
    canViewFeedback: has('service:feedback:page') || has('orders:complaints:page') || has('orders:list:page'),
    canViewRenewalLeaderboard: has('orders:list:page'),
    canViewSettlementExperience: has('settlements:experience:page'),
    canViewSettlementMonthly: has('settlements:monthly:page'),

    canViewCSWorkbench: has('orders:workbench:page') || has('orders:list:page') || has('service:online-board:page'),
    canViewServiceOnlineBoard: has('service:online-board:page') || has('orders:workbench:page'),

    canViewWalletOverview,
    canViewWalletMemberLevels,
    canViewWalletMemberBenefits,
    canViewWalletRechargePlans,
    canViewWalletMemberRecharges,
    canViewWalletTransactions: has('wallet:transactions:page') || has('wallet:withdrawals:page') || canUseOwnStaffWallet,
    canViewWalletReplayPreview: has('wallet:replay-preview:page') || has('wallet:withdrawals:page'),
    canViewWithdrawals: has('wallet:withdrawals:page'),
    canViewWalletDepositReconciliation: has('wallet:deposit-reconciliation:page'),

    // ✅ 业绩数据看板
    canViewPerformanceDashboard: has('performance:dashboard:view'),
    // ✅ 财务核账
    canViewExpenses: isSuperAdmin || has('finance:expense:apply') || has('finance:expense:manage'),
    canReconcileStored: isSuperAdmin || ((has('finance:dashboard:view') || has('finance:expense:manage')) &&
      (has('wallet:transactions:page') || has('wallet:withdrawals:page') || has('finance:records:list'))),
    canReconcileSqb: isSuperAdmin || has('finance:dashboard:view') || has('finance:expense:manage'),
    canManageExpenses: isSuperAdmin || has('finance:expense:manage'),
    canViewFinanceDashboard: isSuperAdmin || has('finance:dashboard:view'), //财务看板
    canViewFinanceReconcile: hasFinanceRecords, //财务明细
    canViewPendingBills: hasFinanceRecords || has('finance:offline-fees:page') || has('finance:equipment-rental-fees:page'),
    canViewFinanceOfflineFees: has('finance:offline-fees:page') || hasFinanceRecords,
    canViewFinanceEquipmentRentalFees: has('finance:equipment-rental-fees:page') || hasFinanceRecords,

  };
}





// export default function access(initialState: { currentUser?: any } | undefined) {
//   const { currentUser } = initialState ?? {};
//
//   // 权限配置
//   const isAdmin = currentUser?.userType === 'ADMIN' || currentUser?.userType === 'SUPER_ADMIN';
//   const isSuperAdmin = currentUser?.userType === 'SUPER_ADMIN';
//   const isStaff = currentUser?.userType === 'STAFF';
//   const isFinance = currentUser?.userType === 'FINANCE';
//
//   return {
//     // 页面权限
//     canAccessUserManager: isAdmin || isSuperAdmin,
//     canAccessBillManager: isFinance || isAdmin || isSuperAdmin,
//     canAccessRatingManager: isAdmin || isSuperAdmin,
//     canAccessRechargeManager: isFinance || isAdmin || isSuperAdmin,
//
//     // 用户管理按钮权限
//     canCreateUser: isAdmin || isSuperAdmin,
//     canDeleteUser: isAdmin || isSuperAdmin,
//     canEditUser: isAdmin || isSuperAdmin,
//     canChangeLevel: isAdmin || isSuperAdmin,
//     canResetPassword: isAdmin || isSuperAdmin,
//
//     // 评级管理权限
//     canCreateRating: isAdmin || isSuperAdmin,
//     canEditRating: isAdmin || isSuperAdmin,
//     canDeleteRating: isAdmin || isSuperAdmin,
//
//     // 系统管理权限
//     canAccessSystemSettings: isSuperAdmin,
//
//     // 员工权限
//     canViewOwnBills: isStaff,
//     canUpdateProfile: true,
//   };
// }
