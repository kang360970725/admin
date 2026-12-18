import {
  BgColorsOutlined,
  CheckOutlined,
  DesktopOutlined,
  MoonOutlined,
  SunOutlined,
} from "@ant-design/icons";
import { history } from "@umijs/max";
import { Button, ConfigProvider, Drawer, Segmented, theme } from "antd";
import React, {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import { mascotSvg } from "./mascot";
import type { Mode, Preference } from "./palette";
import {
  defaults,
  palette,
  parsePreference,
  presets,
  storageKey,
} from "./palette";
import "./style.less";
const Brand = createContext("/bluecat.svg");
export function BlueCatLogo({ className }: { className?: string }) {
  return (
    <img
      src={useContext(Brand)}
      className={className}
      width={32}
      height={32}
      alt="蓝猫"
      draggable={false}
    />
  );
}
const svgUrl = (svg: string) =>
  "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
const Open = createContext(() => {});
export function AppearanceButton() {
  const open = useContext(Open);
  return (
    <Button
      type="text"
      className="bc-theme-launch"
      title="外观设置"
      aria-label="外观设置"
      icon={<BgColorsOutlined />}
      onClick={open}
    />
  );
}
const modes = [
  { label: "白天", value: "light", icon: <SunOutlined /> },
  { label: "深夜", value: "dark", icon: <MoonOutlined /> },
  { label: "系统", value: "system", icon: <DesktopOutlined /> },
];
const standalone = (path: string) =>
  /^\/(login|reset-password|menu|chest-event|live-tournament\/screen|ops\/live-tournament\/(stage|preheat)|wecom)(\/|$)/.test(
    path
  );
function read() {
  try {
    return parsePreference(localStorage.getItem(storageKey));
  } catch {
    return defaults;
  }
}
export function AppearanceProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [preference, set] = useState(read),
    [saved, save] = useState(true),
    [open, toggle] = useState(false);
  const [path, setPath] = useState(location.pathname);
  const [night, setNight] = useState(
    () => matchMedia("(prefers-color-scheme: dark)").matches
  );
  useEffect(() => {
    const query = matchMedia("(prefers-color-scheme: dark)");
    const update = () => setNight(query.matches);
    const viewport = window.visualViewport;
    const resize = () => {
      if (viewport && viewport.scale === 1)
        document.documentElement.style.setProperty(
          "--bc-vh",
          viewport.height + "px"
        );
    };
    resize();
    viewport?.addEventListener("resize", resize);
    const sync = (e: StorageEvent) => {
      if (e.key === storageKey || e.key === null) set(read());
    };
    query.addEventListener("change", update);
    window.addEventListener("storage", sync);
    const stop = history.listen(({ location }) => {
      setPath(location.pathname);
      toggle(false);
    });
    return () => {
      viewport?.removeEventListener("resize", resize);
      query.removeEventListener("change", update);
      window.removeEventListener("storage", sync);
      stop();
    };
  }, []);
  const change = (next: Preference) => {
    set(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      save(true);
    } catch {
      save(false);
    }
  };
  const enabled = !standalone(path),
    brandDark =
      preference.mode === "system" ? night : preference.mode === "dark",
    dark = enabled && brandDark;
  const colors = useMemo(
    () => palette(preference.color, dark),
    [preference.color, dark]
  );
  const brand = useMemo(
    () => ({
      logo: svgUrl(mascotSvg(colors, brandDark)),
      tab: svgUrl(mascotSvg(colors, brandDark, true)),
    }),
    [colors, brandDark]
  );
  useLayoutEffect(() => {
    const icon = document.querySelector<HTMLLinkElement>(
      'link[rel="icon"][type="image/svg+xml"]'
    );
    if (icon) icon.href = brand.tab;
  }, [brand.tab]);
  const config = useMemo(
    () =>
      enabled
        ? {
            algorithm: dark ? theme.darkAlgorithm : theme.defaultAlgorithm,
            token: {
              colorPrimary: colors.primary,
              colorLink: colors.accent,
              colorLinkHover: colors.accent,
              colorBgLayout: dark ? "#14141c" : "#f6f6fb",
              colorBgContainer: dark ? "#20202d" : "#ffffff",
              colorBgElevated: dark ? "#292938" : "#ffffff",
              borderRadius: 9,
            },
            components: {
              Button: {
                colorPrimary: colors.primary,
                colorPrimaryHover: colors.deep,
                colorPrimaryActive: colors.deep,
              },
              Menu: { itemSelectedColor: colors.accent },
              Segmented: { itemSelectedColor: colors.accent },
            },
          }
        : undefined,
    [enabled, dark, colors]
  );
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (enabled) root.dataset.bcTheme = dark ? "dark" : "light";
    else delete root.dataset.bcTheme;
    root.toggleAttribute("data-bc-mobile", path.startsWith("/m/"));
    for (const [key, value] of Object.entries(colors)) {
      if (enabled) root.style.setProperty("--bc-" + key, value);
      else root.style.removeProperty("--bc-" + key);
    }
    ConfigProvider.config({
      holderRender: (node) => (
        <ConfigProvider theme={config}>{node}</ConfigProvider>
      ),
    });
  }, [config, path, enabled, dark, colors]);
  return (
    <ConfigProvider theme={config}>
      <Open.Provider value={() => toggle(true)}>
        <Brand.Provider value={brand.logo}>{children}</Brand.Provider>
        {enabled && path.startsWith("/m/") && (
          <div className="bc-mobile-theme">
            <AppearanceButton />
          </div>
        )}
        <Drawer
          title="外观设置"
          width={382}
          open={open}
          onClose={() => toggle(false)}
          className="bc-appearance"
          footer={
            <Button block size="large" onClick={() => change(defaults)}>
              恢复默认外观
            </Button>
          }
        >
          <div className="bc-sample">
            <img
              src={brand.logo}
              width={48}
              height={48}
              alt=""
              style={{ float: "left", marginRight: 12 }}
            />
            <span>蓝猫俱乐部</span>
            <strong>经营总览</strong>
            <div>
              {[18, 30, 24, 39].map((v, i) => (
                <i style={{ height: v }} key={i} />
              ))}
            </div>
          </div>
          <h3>显示模式</h3>
          <Segmented
            block
            options={modes}
            value={preference.mode}
            onChange={(mode) => change({ ...preference, mode: mode as Mode })}
          />
          <p>
            {preference.mode === "system"
              ? "跟随设备设置，当前为" + (night ? "深夜" : "白天") + "模式。"
              : "所有后台页面即时生效。"}
          </p>
          <h3>主题色</h3>
          <div className="bc-swatches">
            {presets.map(([name, color]) => (
              <button
                key={color}
                aria-pressed={preference.color === color}
                onClick={() => change({ ...preference, color })}
              >
                <i style={{ background: color }}>
                  {preference.color === color && <CheckOutlined />}
                </i>
                {name}
              </button>
            ))}
          </div>
          <label className="bc-color-choice">
            自选颜色 <code>{preference.color.toUpperCase()}</code>
            <input
              type="color"
              aria-label="自选颜色"
              value={preference.color}
              onChange={(e) => change({ ...preference, color: e.target.value })}
            />
          </label>
          <p>为保证文字清晰，按钮和链接会自动调整明暗。</p>
          <p role="status">
            {saved
              ? "偏好保存在当前浏览器，不影响其他设备。"
              : "浏览器限制了本地存储，本次设置仅临时生效。"}
          </p>
        </Drawer>
      </Open.Provider>
    </ConfigProvider>
  );
}
