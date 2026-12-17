export const presets = [
  ["鸢尾紫", "#7448c4"],
  ["海洋蓝", "#2166bf"],
  ["松石绿", "#08796d"],
  ["玫瑰红", "#b73968"],
  ["琥珀橙", "#ae5216"],
  ["石墨灰", "#526078"],
];
export type Mode = "light" | "dark" | "system";
export type Preference = { mode: Mode; color: string };
export const defaults: Preference = { mode: "system", color: presets[0][1] };
export const storageKey = "bluecat.appearance.v1";
export function parsePreference(value: string | null): Preference {
  try {
    const p = JSON.parse(value || "null");
    if (
      ["light", "dark", "system"].includes(p?.mode) &&
      typeof p.color === "string" &&
      /^#[\da-f]{6}$/i.test(p.color)
    )
      return { mode: p.mode, color: p.color.toLowerCase() };
  } catch {}
  return defaults;
}
const rgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
function blend(hex: string, target: number, amount: number) {
  return (
    "#" +
    rgb(hex)
      .map((n) =>
        Math.round(n + (target - n) * amount)
          .toString(16)
          .padStart(2, "0")
      )
      .join("")
  );
}
export function luminance(hex: string) {
  return rgb(hex).reduce((sum, c, i) => {
    const n = c / 255;
    return (
      sum +
      [0.2126, 0.7152, 0.0722][i] *
        (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4)
    );
  }, 0);
}
// White labels on filled actions and readable links on a separate surface.
export function palette(hex: string, dark: boolean) {
  let primary = hex,
    ink = hex;
  for (let i = 1; i <= 20 && luminance(primary) > 0.18; i++)
    primary = blend(hex, 0, i / 20);
  for (let i = 1; i <= 20 && luminance(ink) < 0.42; i++)
    ink = blend(hex, 255, i / 20);
  return {
    primary,
    accent: dark ? ink : primary,
    deep: blend(primary, 0, 0.45),
    glow: blend(primary, 255, 0.18),
  };
}
