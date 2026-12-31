import type { PublicMenuItem } from '@/services/api';
import { request } from '@umijs/max';
export type Kind = 'menu' | 'rights';
export type Highlight = [string, string];
export type Clause = [string, string, boolean?];
export type Section = {
  title: string;
  nav: string;
  intro?: string;
  note?: string;
  table?: string[][];
  rows: Clause[];
  detailOnly?: boolean;
  warning?: boolean;
  hidden?: boolean;
};
type Metadata = { title: string; description: string; image: string };
export type RightsDoc = Metadata & {
  banner: string;
  highlights: Highlight[];
  sections: Section[];
  footer: string;
};
export type MenuDoc = Metadata & { featured: number[]; itemTitle: string; itemDescription: string };
export type CardData = Metadata & {
  url: string;
  featured: PublicMenuItem[];
  banner?: string;
  heading?: string;
};
export type Snapshot<T> = { revision: number; published: boolean; createdAt: string | null; content: T };
export type EditorState<T> = {
  latest: Snapshot<T>;
  live: Snapshot<T>;
  history: { revision: number; editor: string; createdAt: string }[];
};
const base = (process.env.NODE_ENV === 'production' ? process.env.API_BASE : '/api') + '/menu-center';
export const readEditor = <T>(k: Kind) => request<EditorState<T>>(base + '/' + k);
export const version = <T>(k: Kind, n: number) => request<T>(base + '/' + k + '/history/' + n);
export const saveEditor = <T>(k: Kind, revision: number, content: T, publish: boolean) =>
  request<EditorState<T>>(base + '/' + k, { method: 'POST', data: { revision, content, publish } });
export const readRights = () =>
  request<Snapshot<RightsDoc>>(base + '/public/rights', { skipErrorHandler: true });
export const readCard = (page: string) =>
  request<CardData>(base + '/public/card/' + page, { skipErrorHandler: true });
export const linkFor = (page: string) => location.origin + '/menu' + (page === 'menu' ? '' : '/' + page);
const billingModes: Record<string, string> = {
  HOURLY: '小时单',
  GUARANTEED: '保底单',
  MODE_PLAY: '玩法单',
};
export const billingLabel = (mode: string) => billingModes[mode] || '服务套餐';
export const money = (item: PublicMenuItem) =>
  '¥' + Number(item.price) + (item.billingMode === 'HOURLY' ? '/小时' : '');
export const when = (date: string | null) =>
  date ? new Date(date).toLocaleString('zh-CN', { hour12: false }) : '初始版本';
export async function wechatShare(card: CardData) {
  if (!/MicroMessenger/i.test(navigator.userAgent) || /wxwork/i.test(navigator.userAgent)) return false;
  const url = location.href.split('#')[0];
  const config = await request<any>(base + '/public/wechat', {
    method: 'POST',
    data: { url },
    skipErrorHandler: true,
  });
  if (!config?.enabled) return false;
  if (!(window as any).wx)
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.onload = () => resolve();
      script.onerror = reject;
      script.src = 'https://res.wx.qq.com/open/js/jweixin-1.6.0.js';
      document.head.appendChild(script);
    });
  if (location.href.split('#')[0] !== url) return false;
  return new Promise<boolean>((resolve) => {
    const wx = (window as any).wx;
    const methods = ['updateAppMessageShareData', 'updateTimelineShareData'];
    const timer = window.setTimeout(() => resolve(false), 6000);
    const finish = (ok: boolean) => {
      window.clearTimeout(timer);
      resolve(ok);
    };
    wx.error(() => finish(false));
    wx.ready(() => {
      if (location.href.split('#')[0] !== url) return finish(false);
      let count = 0;
      for (const method of methods)
        wx[method]({
          title: card.title,
          desc: card.description,
          link: card.url,
          imgUrl: card.image,
          success: () => {
            if (++count === 2) finish(true);
          },
          fail: () => finish(false),
        });
    });
    wx.config({ ...config, debug: false, jsApiList: methods });
  });
}
