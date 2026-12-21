import type { MenuDataItem as Item } from "@ant-design/pro-components";
// Navigation is a presentation of the existing routes and permission IDs.
// Group keys are never roles, persisted parent IDs, or authorization rules.
export const sections = [
  {
    id: "desk",
    name: "经营看板",
    paths: [
      "/club",
      "/welcome",
      "/orders/store-dashboard",
      "/performance/dashboard",
      "/performance/leaderboard",
    ],
    keys: ["performance:", "orders:store-dashboard:"],
  },
  {
    id: "orders",
    name: "订单管理",
    paths: [
      "/orders",
      "/orders/reviews",
      "/orders/renewal-leaderboard",
      "/orders/archive-instructions",
    ],
    keys: ["orders:"],
  },
  {
    id: "support",
    name: "客服与售后",
    paths: [
      "/workbench",
      "/orders/complaints",
      "/orders/feedback",
      "/system/duty-cs",
    ],
    keys: [
      "orders:workbench:",
      "orders:complaints:",
      "service:",
      "system:duty-cs:",
    ],
  },
  {
    id: "rental",
    name: "租号业务",
    paths: [
      "/merchant-business/rental-orders",
      "/merchant-business/rental-risk",
    ],
    keys: ["rental-orders:", "users:staff-rental-risk:"],
  },
  {
    id: "members",
    name: "会员管理",
    paths: ["/membership"],
    keys: [
      "users:member:",
      "wallet:member-",
      "wallet:recharge-plans:",
      "member:",
    ],
  },
  {
    id: "personal",
    name: "我的服务",
    paths: [
      "/staff/workbench",
      "/staff/my-orders",
      "/staff/leave",
      "/staff/my-card",
      "/staff/questionnaires",
    ],
    keys: ["staff:"],
  },
  {
    id: "staff",
    name: "服务者管理",
    paths: [
      "/users/staff",
      "/users/staff-cards",
      "/users/staff-leaves",
      "/users/excellent-staff",
      "/staff-ratings",
      "/penalties",
    ],
    keys: [
      "users:staff:",
      "users:excellent-staff:",
      "staff-ratings:",
      "penalties:",
    ],
  },
  {
    id: "funds",
    name: "钱包与提现",
    paths: ["/wallet/overview", "/wallet/transactions", "/wallet/withdrawals"],
    keys: ["wallet:"],
  },
  {
    id: "bills",
    name: "账单与核算",
    paths: [
      "/wallet/pending-bills",
      "/finance/sqb",
      "/finance/stored-value",
      "/finance/equipment-rental-fees",
      "/wallet/deposit-reconciliation",
      "/wallet/replay-preview",
      "/settlements",
    ],
    keys: [
      "finance:offline-fees:",
      "finance:dashboard:view",
      "finance:expense:manage",
      "finance:equipment-rental-fees:",
      "wallet:deposit-reconciliation:",
      "wallet:replay-preview:",
      "settlements:",
    ],
  },
  {
    id: "goods",
    name: "商品管理",
    paths: ["/goods"],
    keys: ["system:game-project:"],
  },
  {
    id: "ops",
    name: "活动与赛事",
    paths: ["/ops"],
    keys: ["live-tournament:", "marketing:", "ops:", "chest:", "coupons:"],
  },
  {
    id: "mini",
    name: "小程序配置",
    paths: ["/miniapp-config"],
    keys: ["miniapp:"],
  },
  {
    id: "settings",
    name: "系统与权限",
    paths: ["/users/internal", "/system", "/user-logs"],
    keys: ["system:", "users:internal:"],
  },
] as const;

// A specific route or permission takes precedence over a broader module prefix.
function sectionFor(value: string, field: "paths" | "keys") {
  let best = -1,
    length = 0;
  sections.forEach((section, index) => {
    for (const prefix of section[field]) {
      if (
        prefix.length > length &&
        (field === "paths"
          ? belongs(value, prefix)
          : prefix.endsWith(":") || prefix.endsWith("-")
          ? value.startsWith(prefix)
          : value === prefix)
      ) {
        best = index;
        length = prefix.length;
      }
    }
  });
  return best;
}
const pageLabels: Record<string, string> = {
  "/welcome": "首页",
  "/membership/members": "会员列表",
  "/users/staff": "服务者列表",
  "/goods/categories": "商品分类",
  "/goods/tags": "商品标签",
  "/miniapp-config/home": "小程序首页",
  "/wallet/transactions": "钱包流水",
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
        (n.path?.startsWith("/finance/") &&
          n.path !== "/finance/sqb" &&
          n.path !== "/finance/stored-value" &&
          n.path !== "/finance/equipment-rental-fees")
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
    const target = sectionFor(path, "paths");
    if (target < 0) {
      rest.push(item);
      continue;
    }
    const root = groups[target];
    root.children.push({
      ...item,
      name: pageLabels[path] || item.name,
      icon: undefined,
      children: undefined,
      routes: undefined,
    });
  }
  for (const [i, group] of groups.entries()) {
    const rank = (item: Item) =>
      sections[i].paths.findIndex((p) => belongs(item.path!, p));
    group.children.sort((a, b) => rank(a) - rank(b));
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
  "orders:list:page": "订单列表、评价与续单榜单（含客诉与反馈）",
  "staff:workbench:page": "服务者工作台与请假报备",
  "finance:dashboard:view": "收钱吧对账 · 查看（含财务看板，储值对账另需钱包流水权限）",
  "finance:expense:manage": "收钱吧对账 · 管理（含财务记账，储值跟进另需钱包流水权限）",
  "finance:offline-fees:page": "待结账单 · 线下费用",
  "finance:equipment-rental-fees:page": "设备租赁管理（含待结账单）",
  "finance:records:list": "财务明细（含设备租赁管理及两类待结账单）",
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
    const idx = sectionFor(node.key, "keys");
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
