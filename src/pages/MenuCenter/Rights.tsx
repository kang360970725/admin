import { getPublicMiniappCustomerServiceConfig } from '@/services/api';
import { ArrowLeftOutlined, DownOutlined, RightOutlined } from '@ant-design/icons';
import { Alert, Button, Spin } from 'antd';
import { useEffect, useState } from 'react';
import { RightsDoc, Snapshot, linkFor, readRights, when } from './api';
import './center.less';
import { QrFooter, ShareButton, useCard } from './Share';

function marked(text: string) {
  return text
    .split(/([+＋]?\d+(?:\.\d+)?\s*(?:万|元|小时|%|局)|折半计入|补一把撤离)/g)
    .map((part, n) => (n % 2 ? <strong key={n}>{part}</strong> : part));
}
function RulesTable({ matrix }: { matrix: string[][] }) {
  const bonus = matrix.length === 2;
  return (
    <table className={bonus ? 'mc-bonus' : ''}>
      <thead>
        <tr>
          {matrix[0].map((v, i) => (
            <th key={i}>{v}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {matrix.slice(1).map((row, n) => (
          <tr key={n}>
            {row.map((v, i) => {
              const Cell = i === 0 && !bonus ? 'th' : 'td';
              return (
                <Cell key={i}>{v.split('\n').map((t, j) => (j ? <strong key={j}>{t}</strong> : t))}</Cell>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
export function Handbook({
  data,
  compact = false,
  qr = linkFor('rights'),
  version,
}: {
  data: RightsDoc;
  compact?: boolean;
  qr?: string;
  version?: string;
}) {
  const [folded, fold] = useState<number[]>([]);
  const sections = data.sections.filter((s) => !s.hidden && (!compact || !s.detailOnly));
  const jump = (i: number, el: HTMLElement) => {
    fold((prev) => prev.filter((j) => j !== i));
    requestAnimationFrame(() =>
      el
        .closest('.mc-book')
        ?.querySelectorAll('section')
        [i]?.scrollIntoView({ block: 'start', behavior: 'smooth' })
    );
  };
  return (
    <div className={'mc-book' + (compact ? ' is-compact' : '')}>
      <header>
        <div>蓝猫爽打俱乐部</div>
        <h1>
          {compact ? '老板权益' : data.title.slice(0, 4)}
          <span>{compact ? '速览' : data.title.slice(4)}</span>
        </h1>
      </header>
      <div className="mc-key">
        {data.highlights.map(([value, label], i) => (
          <div key={i}>
            <strong>{value}</strong>
            <b>{label}</b>
          </div>
        ))}
      </div>
      {!compact && (
        <>
          <div className="mc-edition">
            {version || '权益详情'}
            <button onClick={() => fold(folded.length ? [] : sections.map((_, i) => i))}>
              {folded.length ? '全部展开' : '全部收起'}
            </button>
          </div>
          <nav>
            {sections.map((s, i) => (
              <button key={i} onClick={(e) => jump(i, e.currentTarget)}>
                {s.nav}
              </button>
            ))}
          </nav>
        </>
      )}
      <div className="mc-chapters">
        {sections.map((s, i) => {
          const closed = !compact && folded.includes(i);
          const rows = s.rows.filter((r) => !compact || !r[2]);
          if (compact && !s.table?.length && !s.intro && !s.note && !rows.length) return null;
          return (
            <section key={i} className={s.warning ? 'mc-warning' : ''}>
              <h2>
                <button
                  aria-expanded={!closed}
                  disabled={compact}
                  onClick={() => fold(closed ? folded.filter((n) => n !== i) : [...folded, i])}
                >
                  <em>{String(i + 1).padStart(2, '0')}</em>
                  {s.title}
                  {!compact && (closed ? <RightOutlined /> : <DownOutlined />)}
                </button>
              </h2>
              {!closed && (
                <>
                  {s.intro && <p>{marked(s.intro)}</p>}
                  {!!s.table?.length && <RulesTable matrix={s.table} />}
                  {s.note && <p className="mc-note">{s.note}</p>}
                  {rows.map(([label, text], j) => (
                    <div className="mc-clause" key={j}>
                      <b>{label}</b>
                      <span>{marked(text)}</span>
                    </div>
                  ))}
                </>
              )}
            </section>
          );
        })}
        <div className="mc-footnote">{data.footer}</div>
        <div aria-hidden className="mc-stamps">
          {Array.from({ length: 120 }, (_, n) => (
            <span key={n}>蓝猫爽打</span>
          ))}
        </div>
      </div>
      {compact && <QrFooter title="长按查看完整老板权益" url={qr} />}
    </div>
  );
}

export default function Rights() {
  const live = useCard('rights', true);
  const [snap, set] = useState<Snapshot<RightsDoc>>();
  const [failed, fail] = useState(false);
  const [contact, show] = useState('');
  const [open, toggle] = useState(false);
  const load = () => {
    fail(false);
    readRights()
      .then(set)
      .catch(() => fail(true));
  };
  useEffect(() => {
    load();
    getPublicMiniappCustomerServiceConfig()
      .then((c) => show(c?.qrCodeUrl || ''))
      .catch(() => {});
  }, []);
  return (
    <div className="mc-public">
      <div className="mc-reader">
        {snap ? (
          <Handbook
            data={snap.content}
            version={
              snap.revision ? '版本 ' + snap.revision + ' · ' + when(snap.createdAt) : '蓝猫爽打 · 服务保障'
            }
          />
        ) : failed ? (
          <Alert type="error" message="权益内容加载失败" action={<Button onClick={load}>重试</Button>} />
        ) : (
          <Spin style={{ margin: 36 }} />
        )}
        {open && contact && (
          <div className="mc-service">
            <img src={contact} alt="客服二维码" />
            <p>长按识别，联系客服</p>
            <Button onClick={() => toggle(false)}>关闭</Button>
          </div>
        )}
        <div className="mc-bottom">
          <a href="/menu">
            <ArrowLeftOutlined /> 服务菜单
          </a>
          {contact && <Button onClick={() => toggle(!open)}>联系客服</Button>}
          <ShareButton page="rights" type="primary" live={live} label="分享权益" />
        </div>
      </div>
    </div>
  );
}
