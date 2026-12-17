import type { MenuDataItem as Item } from '@ant-design/pro-components';
// Navigation is a presentation of the existing routes and permission IDs.
// Group keys are never roles, persisted parent IDs, or authorization rules.
export const sections = [
  {
    id: "desk",
    name: "工作台",
    paths: [
      "/club",
      "/welcome",
      "/workbench",
      "/staff/workbench",
      "/orders/store-dashboard",
      "/performance/dashboard",
    ],
    keys: [
      "service:online-board:",
      "orders:workbench:",
      "staff:workbench:",
      "performance:club:",
      "performance:dashboard:",
      "orders:store-dashboard:",
    ],
  },
  {
    id: "orders",
    name: "订单中心",
    paths: ["/orders", "/merchant-business"],
    keys: [
      "orders:",
      "service:feedback:",
      "rental-orders:",
      "users:staff-rental-risk:",
    ],
  },
  {
    id: "members",
    name: "客户中心",
    paths: ["/membership"],
    keys: [
      "users:member:",
      "wallet:member-",
      "wallet:recharge-plans:",
      "member:",
    ],
  },
  {
    id: "staff",
    name: "服务者中心",
    paths: [
      "/staff",
      "/users",
      "/staff-ratings",
      "/performance/leaderboard",
      "/penalties",
    ],
    keys: [
      "staff:",
      "users:staff:",
      "users:excellent-staff:",
      "staff-ratings:",
      "penalties:",
    ],
  },
  {
    id: "funds",
    name: "资金与结算",
    paths: ["/wallet"],
    keys: [
      "finance:offline-fees:",
      "finance:equipment-rental-fees:",
      "wallet:",
      "settlements:",
    ],
  },
  {
    id: "ops",
    name: "运营中心",
    paths: ["/ops", "/goods"],
    keys: [
      "live-tournament:",
      "marketing:",
      "ops:",
      "chest:",
      "coupons:",
      "system:game-project:",
    ],
  },
  {
    id: "settings",
    name: "系统设置",
    paths: ["/system", "/miniapp-config", "/user-logs", "/users/internal"],
    keys: ["system:", "miniapp:", "users:internal:"],
  },
] as const;
const nested: Record<string, string> = {
  "/merchant-business": "商行业务",
  "/goods": "商品管理",
  "/miniapp-config": "小程序配置",
  "/system/notification-test-push": "测试工具",
  "/system/wechat-binding-test": "测试工具",
  "/staff/my-orders": "我的服务",
  "/staff/leave": "我的服务",
  "/staff/questionnaires": "我的服务",
  "/staff/my-card": "我的服务",
  "/wallet/deposit-reconciliation": "核算工具",
  "/wallet/replay-preview": "核算工具",
  "/orders/renewal-leaderboard": "订单分析",
  "/orders/reviews": "订单分析",
};
const belongs = (path: string, prefix: string) =>
  path === prefix || path.startsWith(prefix + "/");
export function adminMenu(items: Item[]): Item[] {
  const leaves: Item[] = [];
  const walk = (nodes: Item[]) =>
    nodes.forEach((n) => {
      if (
        n.hideInMenu ||
        n.unaccessible ||
        n.redirect ||
        n.path === "/finance" ||
        n.path?.startsWith("/finance/")
      )
        return;
      const children = n.children;
      if (children?.length) {
        walk(children);
        return;
      }
      if (
        n.name &&
        n.path &&
        ![
          "/system",
          "/goods",
          "/ops",
          "/users",
          "/staff",
          "/wallet",
          "/membership",
          "/merchant-business",
          "/miniapp-config",
        ].includes(n.path)
      )
        leaves.push(n);
    });
  walk(items);
  const groups = sections.map((s) => ({
    name: s.name,
    path: "/nav-" + s.id,
    key: "nav-" + s.id,
    children: [] as Item[],
  }));
  const rest: Item[] = [];
  for (const item of leaves) {
    const path = item.path!;
    const index = sections.findIndex((s) => s.paths.some((p) => path === p));
    const target =
      index >= 0
        ? index
        : sections.findIndex((s) => s.paths.some((p) => belongs(path, p)));
    if (target < 0) {
      rest.push(item);
      continue;
    }
    const root = groups[target];
    const name =
      nested[path] ||
      Object.entries(nested).find(([p]) => belongs(path, p))?.[1];
    let parent = root.children;
    if (name) {
      let sub = parent.find((n) => n.name === name && n.children);
      if (!sub) {
        sub = { name, path: root.path + "-" + parent.length, children: [] };
        parent.push(sub);
      }
      parent = sub.children!;
    }
    parent.push({
      ...item,
      name: path === "/welcome" ? "首页" : item.name,
      icon: undefined,
      children: undefined,
      routes: undefined,
    });
  }
  return [...groups.filter((g) => g.children.length), ...rest];
}

type Permission = {
  id: number | string;
  name: string;
  key: string;
  children?: Permission[];
  [key: string]: any;
};
const feeNames: Record<string, string> = {
  "performance:dashboard:view": "业绩看板与陪玩竞技榜",
  "orders:list:page": "订单列表、评价与续单榜单",
  "staff:workbench:page": "服务者工作台与请假报备",
  "finance:offline-fees:page": "待结账单 · 线下费用",
  "finance:equipment-rental-fees:page": "待结账单 · 设备租赁费",
  "finance:records:list": "财务明细（兼有两类待结账单权限）",
};
export function permissionView(nodes: Permission[]) {
  const groups = [
    ...sections,
    { id: "hidden", name: "财务管理（入口已隐藏）" },
    { id: "other", name: "其他与兼容权限" },
  ].map((s) => ({
    id: "nav:" + s.id,
    key: "menu:nav:" + s.id,
    name: s.name,
    virtual: true,
    disableCheckbox: true,
    children: [] as Permission[],
  }));
  const visit = (node: Permission) => {
    if (node.key.startsWith("menu:")) {
      node.children?.forEach(visit);
      return;
    }
    const idx = sections.findIndex((s) =>
      s.keys.some((k) => node.key.startsWith(k))
    );
    const group =
      idx >= 0
        ? idx
        : sections.length + (node.key.startsWith("finance:") ? 0 : 1);
    groups[group].children.push({
      ...node,
      displayName: feeNames[node.key] || node.name,
    });
  };
  nodes.forEach(visit);
  return groups.filter((g) => g.children.length);
}
