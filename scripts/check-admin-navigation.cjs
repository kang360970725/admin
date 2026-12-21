// Offline regression check: evaluate only local route configuration and pure view helpers.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const { getMenuData } = require("@ant-design/pro-layout/lib/utils/getMenuData");
function load(path) {
  const { outputText } = ts.transpileModule(fs.readFileSync(path, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });
  const result = {};
  new Function("exports", "require", "process", outputText)(
    result,
    (id) => (id === "@umijs/max" ? { defineConfig: (x) => x } : require(id)),
    { env: { NODE_ENV: "production", UMI_ENV: "production" } }
  );
  return result;
}
const { adminMenu, permissionView } = load("src/utils/adminNavigation.ts");
const routes = load("config/config.ts").default.routes.filter(
  (route) => route.layout !== false
);
const access = load("src/access.ts").default;
const leaves = (nodes) =>
  nodes
    .flatMap((n) => (n.children?.length ? leaves(n.children) : [n.path]))
    .filter(Boolean)
    .sort();
const { clearMenuItem } = require("@ant-design/pro-layout/lib/utils/utils");
const before = clearMenuItem(getMenuData(routes).menuData),
  after = getMenuData(routes, undefined, undefined, adminMenu).menuData;
assert.deepEqual(leaves(after), leaves(before));
assert.equal(after.length, 13);
for (const group of after) {
  assert(group.children?.length, group.path);
  assert(
    group.children.every((item) => !item.children?.length),
    group.path
  );
}
for (const [route, key, group] of [
  ["/orders/complaints", "orders:complaints:page", "support"],
  ["/wallet/pending-bills", "finance:offline-fees:page", "bills"],
  [
    "/finance/equipment-rental-fees",
    "finance:equipment-rental-fees:page",
    "bills",
  ],
  [
    "/wallet/deposit-reconciliation",
    "wallet:deposit-reconciliation:page",
    "bills",
  ],
  ["/membership/member-recharges", "wallet:member-recharges:page", "members"],
  ["/goods/list", "system:game-project:page", "goods"],
  ["/staff/workbench", "staff:workbench:page", "personal"],
  ["/merchant-business/rental-orders", "rental-orders:page", "rental"],
  ["/miniapp-config/home", "miniapp:home:page", "mini"],
]) {
  assert(
    after
      .find((g) => g.path === "/nav-" + group)
      ?.children.some((item) => item.path === route),
    route
  );
  assert.equal(
    permissionView([{ id: 1, key, name: route }])[0].id,
    "nav:" + group
  );
}
assert.deepEqual(
  adminMenu([
    {
      path: "/goods",
      children: [{ name: "商品", path: "/goods/list", unaccessible: true }],
    },
  ]),
  []
);
const sqbPath = "/finance/sqb";
const sqb = routes.find((r) => r.path === sqbPath);
assert.equal(sqb?.access, "canReconcileSqb");
assert.equal(sqb.name, "收钱吧对账");
assert.deepEqual(
  after.find((g) => g.path === "/nav-bills").children.slice(0, 3).map((n) => n.path),
  ["/wallet/pending-bills", sqbPath, "/finance/stored-value"]
);
for (const [roleName, permissions, allowed] of [
  ["SUPER_ADMIN", [], true],
  ["ADMIN", ["finance:dashboard:view"], true],
  ["ADMIN", ["finance:expense:manage"], true],
  ["ADMIN", ["finance:records:list"], false],
  ["ADMIN", ["finance:expense:apply"], false],
  ["ADMIN", [], false],
]) {
  const rights = access({ currentUser: { roleName, permissions } });
  assert.equal(rights[sqb.access], allowed);
  assert.deepEqual(
    leaves(adminMenu([{ ...sqb, unaccessible: !rights[sqb.access] }])),
    allowed ? [sqbPath] : []
  );
}
for (const [permissions, expected] of [
  [["finance:dashboard:view"], false],
  [["wallet:transactions:page"], false],
  [["finance:dashboard:view","wallet:transactions:page"], true],
  [["finance:expense:manage","finance:records:list"], true],
]) assert.equal(access({currentUser:{permissions}}).canReconcileStored,expected);
const rentalPath = "/finance/equipment-rental-fees";
assert.deepEqual(
  leaves(after).filter((p) => p.startsWith("/finance/")),
  [rentalPath, sqbPath, "/finance/stored-value"]
);
assert.equal(
  routes.find((r) => r.path === rentalPath)?.access,
  "canViewFinanceEquipmentRentalFees"
);
assert.deepEqual(
  adminMenu([{ path: rentalPath, name: "设备租赁管理", unaccessible: true }]),
  []
);
assert(leaves(after).includes("/wallet/pending-bills"));
const permissions = [
  {
    id: 1,
    key: "menu:finance",
    name: "财务管理",
    children: [
      { id: 2, key: "finance:offline-fees:page", name: "线下费用" },
      {
        id: 3,
        key: "rental-orders:page",
        name: "租号订单",
        children: [{ id: 4, key: "rental-orders:create:button", name: "新增" }],
      },
      { id: 5, key: "finance:records:list", name: "财务明细" },
      { id: 6, key: "custom:page", name: "自定义" },
      { id: 7, key: "finance:dashboard:view", name: "财务看板" },
      { id: 8, key: "finance:expense:manage", name: "财务记账" },
      { id: 9, key: "finance:expense:apply", name: "费用申请" },
    ],
  },
];
const ids = (nodes) =>
  nodes
    .flatMap((n) => [
      ...(n.key.startsWith("menu:") ? [] : [n.id]),
      ...ids(n.children || []),
    ])
    .sort();
const original = JSON.stringify(permissions);
const view = permissionView(permissions);
assert.deepEqual(ids(view), ids(permissions));
const bills = view.find((n) => n.id === "nav:bills");
assert.deepEqual(
  bills.children.filter((n) => n.displayName.startsWith("收钱吧对账")).map((n) => n.id),
  [7, 8]
);
assert.deepEqual(ids(view.find((n) => n.id === "nav:hidden").children), [5, 9]);
assert.equal(JSON.stringify(permissions), original);
assert(view.every((n) => n.disableCheckbox));
for (const [key, off, rent] of [
  ["finance:records:list", true, true],
  ["finance:offline-fees:page", true, false],
  ["finance:equipment-rental-fees:page", false, true],
  ["wallet:overview:page", false, false],
]) {
  const a = access({
    currentUser: { userType: "FINANCE", permissions: [key] },
  });
  assert.equal(a.canViewPendingBills, off || rent);
  assert.equal(a.canViewFinanceOfflineFees, off);
  assert.equal(a.canViewFinanceEquipmentRentalFees, rent);
}
console.log(
  "Navigation and permission checks passed:",
  after.length,
  "groups,",
  leaves(after).length,
  "visible routes."
);
assert(leaves(after).includes("/club"));
for (const [roleName, permissions, allowed] of [
  ["店长", [], true],
  ["STORE_MANAGER", [], true],
  ["SUPER_ADMIN", [], true],
  ["ADMIN", ["finance:dashboard:view"], false],
  ["ADMIN", ["performance:club:view"], true],
  ["STAFF", [], false],
])
  assert.equal(
    access({ currentUser: { roleName, permissions } }).canViewClub,
    allowed
  );
assert.equal(
  permissionView([
    { id: 987, name: "经营总览", key: "performance:club:view" },
  ])[0].id,
  "nav:desk"
);
