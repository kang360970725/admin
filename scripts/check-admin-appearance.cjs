// Offline checks. No network, database or application bootstrap.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
function load(file) {
  const exports = {};
  const { outputText } = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  });
  new Function("exports", outputText)(exports);
  return exports;
}
const { defaults, palette, presets, luminance, parsePreference } = load(
  "src/components/Appearance/palette.ts"
);
for (const invalid of [
  null,
  "not-json",
  "{}",
  '{"mode":"dark","color":"#ff"}',
  '{"mode":"other","color":"#000000"}',
]) {
  assert.deepEqual(parsePreference(invalid), defaults);
}
for (const mode of ["light", "dark", "system"]) {
  assert.deepEqual(
    parsePreference(JSON.stringify({ mode, color: "#AB32FE" })),
    { mode, color: "#ab32fe" }
  );
}
const colors = presets.map(([, hex]) => hex);
const { mascotSvg } = load("src/components/Appearance/mascot.ts");
for (const hex of [...colors, "#abcdef", "#000000", "#ffffff"]) {
  const day = palette(hex, false);
  const logo = mascotSvg(day, false);
  assert(logo.includes(day.primary));
  assert.notEqual(logo, mascotSvg(palette(hex, true), true));
  assert.notEqual(logo, mascotSvg(day, false, true));
}
for (const [name, small] of [["bluecat", false], ["bluecat-tab", true]]) {
  assert.equal(
    fs.readFileSync("public/" + name + ".svg", "utf8").trim(),
    mascotSvg(palette(defaults.color, false), false, small)
  );
}
for (let r = 0; r <= 255; r += 17)
  for (let g = 0; g <= 255; g += 17)
    for (let b = 0; b <= 255; b += 17) {
      colors.push(
        "#" + [r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")
      );
    }
for (const hex of colors) {
  for (const dark of [false, true]) {
    const { primary, accent } = palette(hex, dark);
    assert(1.05 / (luminance(primary) + 0.05) >= 4.5, hex + " filled action");
    const background = dark ? "#292938" : "#ffffff";
    const [light, deep] = [accent, background]
      .map(luminance)
      .sort((a, b) => b - a);
    assert((light + 0.05) / (deep + 0.05) >= 4.5, hex + " link");
  }
}
const { default: access } = load("src/access.ts");
for (const [permission, read, manage] of [
  ["users:staff:page", false, false],
  ["users:staff:wallet-stats:button", false, false],
  ["wallet:transactions:page", true, false],
  ["wallet:withdrawals:page", true, true],
  ["finance:records:list", true, true],
]) {
  const rights = access({ currentUser: { permissions: [permission] } });
  assert.equal(rights.canReadUserTransactions, read);
  assert.equal(rights.canManageUserDeposit, manage);
}
const { recordCards } = load("src/utils/recordCards.ts");
const columns = [{ title: "订单号", onCell: (row) => ({ id: row.id }) }];
assert.deepEqual(recordCards(columns)[0].onCell({ id: 4 }), {
  id: 4,
  "data-record-field": "订单号",
});
assert.deepEqual(columns[0].onCell({ id: 4 }), { id: 4 });
console.log(
  "Appearance checks passed:",
  colors.length,
  "colors, both modes, stored settings and record labels."
);
