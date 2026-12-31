import { DownloadOutlined, LinkOutlined, ShareAltOutlined } from '@ant-design/icons';
import { Alert, Button, message, Modal, QRCode, Space } from 'antd';
import React, { useEffect, useRef, useState } from 'react';
import { CardData, linkFor, money, readCard, wechatShare } from './api';
import './center.less';

function shareLink(data: CardData, page: string) {
  return linkFor(page) + new URL(data.url).search;
}

export function useCard(page: string, publicPage = false) {
  const [card, set] = useState<CardData>();
  const [error, fail] = useState(false);
  const [wx, ready] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    set(undefined);
    fail(false);
    ready(false);
    if (!page) return;
    if (publicPage)
      document.title =
        '蓝猫爽打｜' + (page === 'menu' ? '服务菜单' : page === 'rights' ? '老板权益须知' : '商品详情');
    readCard(page)
      .then((data) => {
        if (!active || !data?.url) return;
        const live = { ...data, url: shareLink(data, page) };
        set(live);
        if (!publicPage) return;
        document.title = data.title;
        for (const [prop, val] of Object.entries({
          'og:title': data.title,
          'og:image': data.image,
          'og:description': data.description,
          'og:url': live.url,
        })) {
          let el = document.querySelector<HTMLMetaElement>('meta[property="' + prop + '"]');
          if (!el) {
            el = document.createElement('meta');
            el.setAttribute('property', prop);
            document.head.append(el);
          }
          el.content = val;
        }
        wechatShare(live)
          .then((ok) => {
            if (active) ready(ok);
          })
          .catch(() => {});
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
    };
  }, [page, publicPage, attempt]);
  return { card, error, wx, retry: () => retry((i) => i + 1) };
}

export function CardPreview({ card }: { card: CardData }) {
  return (
    <div className="mc-preview">
      <strong>{card.title}</strong>
      <div>
        <span>{card.description}</span>
        <img src={card.image || '/menu-assets/menu.png'} alt="分享封面" onError={imageFallback} />
      </div>
      <small>蓝猫爽打俱乐部</small>
    </div>
  );
}
export function imageFallback(e: React.SyntheticEvent<HTMLImageElement>) {
  const target = e.currentTarget;
  if (!target.src.endsWith('/menu-assets/menu.png')) target.src = '/menu-assets/menu.png';
}
export async function copyLink(url: string) {
  try {
    await navigator.clipboard.writeText(url);
    message.success('链接已复制');
  } catch {
    Modal.info({
      title: '请长按或选中复制链接',
      content: <input style={{ width: '100%' }} readOnly onFocus={(e) => e.target.select()} value={url} />,
    });
  }
}
function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name + '.png';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 15000);
}
export function DownloadQr({ url }: { url: string }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div className="mc-qrcode" ref={ref}>
      <QRCode value={url} size={140} errorLevel="M" bgColor="#fff" />
      <Button
        type="link"
        onClick={() => {
          const qr = ref.current?.querySelector('canvas');
          if (!qr) return;
          const canvas = document.createElement('canvas');
          const scale = Math.max(1, Math.ceil(520 / qr.width));
          const edge = qr.width * scale;
          const pad = Math.ceil(edge / 6);
          canvas.width = canvas.height = edge + pad * 2;
          const ctx = canvas.getContext('2d')!;
          ctx.imageSmoothingEnabled = false;
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(qr, pad, pad, edge, edge);
          canvas.toBlob((b) => {
            if (b) download(b, '蓝猫爽打-二维码');
          });
        }}
      >
        下载二维码
      </Button>
    </div>
  );
}

export async function exportImage(node: HTMLElement) {
  const { default: render } = await import('html2canvas');
  await document.fonts.ready;
  for (let i = 0; i < 55 && node.querySelector('[data-pending=yes]'); i++)
    await new Promise((resolve) => setTimeout(resolve, 100));
  const imgs = Array.from(node.querySelectorAll('img'));
  await Promise.all(imgs.map((i) => i.decode().catch(() => {})));
  const canvas = await render(node, {
    useCORS: true,
    backgroundColor: '#fff',
    logging: false,
    scale: Math.min(2, 15000 / node.scrollHeight),
    windowWidth: 1080,
    imageTimeout: 8000,
    onclone: (doc) => {
      doc.querySelectorAll<HTMLElement>('.mc-offscreen').forEach((el) => {
        el.style.left = '0';
        el.style.top = '0';
      });
    },
  });
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('无法生成图片'))), 'image/png')
  );
}

export function ImageActions({ target, name }: { target: React.RefObject<HTMLDivElement>; name: string }) {
  const [busy, set] = useState(false);
  const [preview, show] = useState('');
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview]
  );
  const run = async (mode: string) => {
    if (!target.current || busy) return;
    set(true);
    try {
      const blob = exportImage(target.current);
      if (mode === 'copy' && navigator.clipboard?.write && window.ClipboardItem) {
        try {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          message.success('图片已复制，可粘贴发送');
          return;
        } catch {
          message.info('当前环境无法直接复制，请长按保存');
        }
      }
      if (mode === 'download') download(await blob, name);
      else show(URL.createObjectURL(await blob));
    } catch {
      message.error('图片生成失败，请稍后重试');
    } finally {
      set(false);
    }
  };
  return (
    <>
      <Space wrap>
        <Button loading={busy} icon={<DownloadOutlined />} onClick={() => run('download')}>
          下载{name}
        </Button>
        <Button disabled={busy} onClick={() => run('copy')}>
          复制图片
        </Button>
        <Button type="link" disabled={busy} onClick={() => run('view')}>
          长按保存
        </Button>
      </Space>
      <Modal title="长按图片保存" open={!!preview} footer={null} onCancel={() => show('')} zIndex={1350}>
        <img style={{ width: '100%' }} src={preview || undefined} alt={name} />
      </Modal>
    </>
  );
}

function PosterImage({ src }: { src: string }) {
  const [url, set] = useState('');

  useEffect(() => {
    let active = true,
      tmp = '';
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    if (src)
      fetch(src, { credentials: 'omit', signal: controller.signal })
        .then((r) => {
          if (!r.ok || !r.headers.get('content-type')?.startsWith('image/')) throw Error();
          return r.blob();
        })
        .then((b) => {
          if (active) {
            tmp = URL.createObjectURL(b);
            set(tmp);
          }
        })
        .catch(() => {
          if (active) set('/menu-assets/menu.png');
        });
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
      if (tmp) URL.revokeObjectURL(tmp);
    };
  }, [src]);
  return (
    <div
      className="mc-product-cover"
      data-pending={!url && src ? 'yes' : undefined}
      style={{ backgroundImage: url ? 'url("' + url + '")' : undefined }}
    />
  );
}
export function Poster({ card }: { card: CardData }) {
  return (
    <div className="mc-poster">
      <div className="mc-poster-head">
        <div>蓝猫爽打俱乐部</div>
        <b>{card.featured.length === 1 ? '服务推荐' : '精选菜单'}</b>
      </div>
      <div className="mc-products">
        {card.featured.length ? (
          card.featured.map((p) => (
            <div key={p.id}>
              <PosterImage src={p.coverImage || '/menu-assets/menu.png'} />
              <div>
                <b>{p.name}</b>
                <p>{p.description?.slice(0, 56) || '扫码查看服务详情与下单须知'}</p>
                <strong>{money(p)}</strong>
              </div>
            </div>
          ))
        ) : (
          <p>{card.description}</p>
        )}
      </div>
      <QrFooter url={card.url} title="长按识别，查看详情" />
    </div>
  );
}
export function QrFooter({ url, title }: { url: string; title: string }) {
  return (
    <div className="mc-qr-footer">
      <div>
        <b>{title}</b>
        <span>扫码即可阅读，无需登录</span>
        <small>蓝猫爽打俱乐部</small>
      </div>
      <QRCode value={url} size={142} color="#0b214a" bgColor="#fff" errorLevel="M" bordered={false} />
    </div>
  );
}

export function SharePanel({
  card,
  wx = false,
  product = false,
}: {
  card: CardData;
  wx?: boolean;
  product?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const isWx = /MicroMessenger/i.test(navigator.userAgent) && !/wxwork/i.test(navigator.userAgent);
  const share = async () => {
    try {
      await navigator.share({ title: card.title, text: card.description, url: card.url });
    } catch (e: any) {
      if (e?.name !== 'AbortError') await copyLink(card.url);
    }
  };
  return (
    <div className="mc-share">
      <CardPreview card={card} />
      <Space wrap>
        {typeof navigator.share === 'function' && !isWx ? (
          <Button type="primary" icon={<ShareAltOutlined />} onClick={share}>
            系统分享
          </Button>
        ) : null}
        <Button
          type={isWx || typeof navigator.share !== 'function' ? 'primary' : 'default'}
          onClick={() => copyLink(card.url)}
          icon={<LinkOutlined />}
        >
          复制链接
        </Button>
        <Button href={card.url} target={isWx ? '_self' : '_blank'} rel="noopener">
          {product ? '打开单品分享页' : '打开分享页'}
        </Button>
      </Space>
      <p className="mc-hint">
        {product
          ? '请先打开单品分享页，再使用微信右上角的转发或分享到朋友圈。'
          : isWx
          ? '请点微信右上角「…」，选择发送给朋友或分享到朋友圈。'
          : '可在微信内打开分享页，通过右上角「…」转发或分享到朋友圈。'}
        {wx ? '微信分享信息已就绪。' : '以上为预览，直接粘贴网址可能只显示链接。'}
      </p>
      <DownloadQr url={card.url} />
      {!new URL(card.url).pathname.endsWith('/rights') && (
        <>
          <div className="mc-offscreen" aria-hidden ref={ref}>
            <Poster card={card} />
          </div>
          <ImageActions target={ref} name="商品海报" />
        </>
      )}
    </div>
  );
}
export function ShareButton({
  page,
  live,
  label = '分享',
  type = 'default',
}: {
  page: string;
  live?: ReturnType<typeof useCard>;
  label?: string;
  type?: 'link' | 'primary' | 'default';
}) {
  const [open, toggle] = useState(false);
  const fetched = useCard(!live && open ? page : '');
  const { card, error, wx, retry } = live || fetched;
  return (
    <>
      <Button
        type={type}
        className="mc-share-button"
        icon={<ShareAltOutlined />}
        onClick={() => toggle(true)}
      >
        {label}
      </Button>
      <Modal
        open={open}
        onCancel={() => toggle(false)}
        title="分享预览"
        footer={null}
        width={432}
        zIndex={1260}
        destroyOnClose
      >
        {error ? (
          <Alert
            type="warning"
            message="暂时无法分享，请确认内容已公开"
            action={<Button onClick={retry}>重试</Button>}
          />
        ) : card ? (
          <SharePanel card={card} wx={wx} product={!live && /^\d+$/.test(page)} />
        ) : (
          '正在生成预览…'
        )}
      </Modal>
    </>
  );
}
