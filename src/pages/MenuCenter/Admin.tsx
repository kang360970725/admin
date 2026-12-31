import { postPublicMenuList, PublicMenuItem } from '@/services/api';
import { uploadFileToCosBySts } from '@/utils/cosUpload';
import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  DeleteOutlined,
  PlusOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { useLocation } from '@umijs/max';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Collapse,
  Drawer,
  Input,
  message,
  Popconfirm,
  Segmented,
  Select,
  Space,
  Spin,
  Tag,
  Upload,
} from 'antd';
import React, { useEffect, useRef, useState } from 'react';
import './admin.less';
import {
  CardData,
  EditorState,
  Kind,
  linkFor,
  MenuDoc,
  money,
  readEditor,
  RightsDoc,
  saveEditor,
  Section,
  version,
  when,
} from './api';
import { Handbook } from './Rights';
import { CardPreview, copyLink, DownloadQr, ImageActions, ShareButton } from './Share';

type Doc = RightsDoc | MenuDoc;
function Field({
  label,
  value,
  change,
  limit = 80,
  multi = false,
}: {
  label: string;
  value?: string;
  change: (s: string) => void;
  limit?: number;
  multi?: boolean;
}) {
  const props = {
    value: value || '',
    maxLength: limit,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => change(e.target.value),
  };
  return (
    <label className="mc-field">
      <span>{label}</span>
      {multi ? <Input.TextArea {...props} autoSize={{ minRows: 2, maxRows: 7 }} /> : <Input {...props} />}
    </label>
  );
}
function Picture({
  label,
  value,
  change,
  kind,
}: {
  label: string;
  value: string;
  change: (s: string) => void;
  kind: Kind;
}) {
  const [busy, set] = useState(false);
  return (
    <div className="mc-media">
      <Field label={label} value={value} limit={2048} change={change} />
      <Upload
        accept="image/jpeg,image/png,image/webp"
        showUploadList={false}
        beforeUpload={(file) => {
          set(true);
          uploadFileToCosBySts({
            file,
            module: kind === 'rights' ? 'miniapp-protocol' : 'game-project',
            scene: 'cover',
          })
            .then((res) => change(res.url))
            .catch((e) => message.error(e.message || '上传失败'))
            .finally(() => set(false));
          return false;
        }}
      >
        <Button loading={busy} icon={<UploadOutlined />}>
          上传
        </Button>
      </Upload>
    </div>
  );
}

function Chapter({ s, patch }: { s: Section; patch: (v: Partial<Section>) => void }) {
  return (
    <>
      <div className="mc-pair">
        <Field label="导航" limit={8} value={s.nav} change={(nav) => patch({ nav })} />
        <Field label="栏目标题" value={s.title} limit={36} change={(title) => patch({ title })} />
      </div>
      <Space wrap>
        <Checkbox checked={s.detailOnly} onChange={(e) => patch({ detailOnly: e.target.checked })}>
          仅详细版
        </Checkbox>
        <Checkbox checked={s.hidden} onChange={(e) => patch({ hidden: e.target.checked })}>
          全部隐藏
        </Checkbox>
        <Checkbox checked={s.warning} onChange={(e) => patch({ warning: e.target.checked })}>
          橙色提醒
        </Checkbox>
      </Space>
      <Field label="引言" limit={600} multi value={s.intro} change={(intro) => patch({ intro })} />
      {!!s.table?.length && (
        <div className="mc-table-input">
          {s.table.map((row, i) => (
            <div key={i}>
              {row.map((cell, j) => (
                <Input.TextArea
                  key={j}
                  aria-label={'第' + (i + 1) + '行第' + (j + 1) + '列'}
                  autoSize
                  maxLength={80}
                  value={cell}
                  onChange={(e) => {
                    const table = s.table!.map((r) => r.slice());
                    table[i][j] = e.target.value;
                    patch({ table });
                  }}
                />
              ))}
            </div>
          ))}
        </div>
      )}
      <Field label="补充说明" value={s.note} limit={500} multi change={(note) => patch({ note })} />
      {s.rows.map((r, i) => (
        <div key={i} className="mc-clause-edit">
          <div>
            <Input
              aria-label="条款名称"
              maxLength={18}
              value={r[0]}
              onChange={(e) =>
                patch({ rows: s.rows.map((v, j) => (j === i ? [e.target.value, v[1], v[2]] : v)) })
              }
            />
            <Checkbox
              checked={!!r[2]}
              onChange={(e) =>
                patch({ rows: s.rows.map((v, j) => (j === i ? [v[0], v[1], e.target.checked] : v)) })
              }
            >
              仅详细版
            </Checkbox>
            <Popconfirm
              title="移除此条款？"
              onConfirm={() => patch({ rows: s.rows.filter((_, j) => i !== j) })}
            >
              <Button aria-label="删除条款" type="text" danger icon={<DeleteOutlined />} />
            </Popconfirm>
          </div>
          <Input.TextArea
            aria-label="条款内容"
            maxLength={600}
            value={r[1]}
            autoSize={{ minRows: 2 }}
            onChange={(e) =>
              patch({ rows: s.rows.map((v, j) => (j === i ? [v[0], e.target.value, v[2]] : v)) })
            }
          />
        </div>
      ))}
      <Button
        onClick={() => patch({ rows: [...s.rows, ['', '']] })}
        icon={<PlusOutlined />}
        disabled={s.rows.length >= 25}
      >
        添加条款
      </Button>
    </>
  );
}

function RulesForm({ doc, patch }: { doc: RightsDoc; patch: (v: Partial<RightsDoc>) => void }) {
  function move(i: number, offset: number) {
    const next = doc.sections.slice();
    next.splice(i + offset, 0, ...next.splice(i, 1));
    patch({ sections: next });
  }
  return (
    <>
      <Picture
        label="菜单横幅背景（留空使用蓝猫插画）"
        value={doc.banner}
        change={(banner) => patch({ banner })}
        kind="rights"
      />
      <h3>首屏速览</h3>
      {doc.highlights.map(([n, t], i) => (
        <div className="mc-pair" key={i}>
          <Input
            aria-label="关键数字"
            maxLength={12}
            value={n}
            onChange={(e) =>
              patch({ highlights: doc.highlights.map((v, j) => (j === i ? [e.target.value, t] : v)) })
            }
          />
          <Input
            aria-label="速览说明"
            maxLength={60}
            value={t}
            onChange={(e) =>
              patch({ highlights: doc.highlights.map((v, j) => (j === i ? [n, e.target.value] : v)) })
            }
          />
        </div>
      ))}
      <h3>权益栏目</h3>
      <Collapse
        accordion
        items={doc.sections.map((s, i) => ({
          key: String(i),
          label: (
            <>
              {s.nav} · {s.title} {s.hidden ? <Tag>已隐藏</Tag> : s.detailOnly ? <Tag>仅详细版</Tag> : null}
            </>
          ),
          extra: (
            <span onClick={(e) => e.stopPropagation()}>
              <Button
                title="上移"
                size="small"
                type="text"
                disabled={!i}
                icon={<ArrowUpOutlined />}
                onClick={() => move(i, -1)}
              />
              <Button
                title="下移"
                size="small"
                type="text"
                disabled={i === doc.sections.length - 1}
                icon={<ArrowDownOutlined />}
                onClick={() => move(i, 1)}
              />
              <Popconfirm
                title="确认删除整个栏目？"
                onConfirm={() => patch({ sections: doc.sections.filter((_, j) => j !== i) })}
              >
                <Button aria-label="删除栏目" size="small" danger type="text" icon={<DeleteOutlined />} />
              </Popconfirm>
            </span>
          ),
          children: (
            <Chapter
              s={s}
              patch={(v) =>
                patch({ sections: doc.sections.map((current, j) => (j === i ? { ...s, ...v } : current)) })
              }
            />
          ),
        }))}
      />
      <Button
        type="dashed"
        icon={<PlusOutlined />}
        block
        disabled={doc.sections.length >= 18}
        onClick={() =>
          patch({ sections: [...doc.sections, { nav: '新增', title: '新栏目', rows: [['', '']] }] })
        }
      >
        新增栏目
      </Button>
      <Field label="页尾说明" multi value={doc.footer} limit={400} change={(footer) => patch({ footer })} />
    </>
  );
}

function MenuForm({
  doc,
  patch,
  goods,
}: {
  doc: MenuDoc;
  patch: (v: Partial<MenuDoc>) => void;
  goods: PublicMenuItem[];
}) {
  return (
    <>
      <h3>精选商品</h3>
      <p>最多选 3 个，按选择顺序展示。留空时使用最近更新的公开商品。未设置菜单封面时优先展示首个商品。</p>
      <Select
        mode="multiple"
        allowClear
        maxCount={3}
        value={doc.featured}
        optionFilterProp="label"
        placeholder="选择菜单分享商品"
        onChange={(featured) => patch({ featured })}
        options={goods.map((p) => ({ value: p.id, label: p.name + ' · ' + money(p) }))}
      />
      <h3>单品分享模板</h3>
      <p>
        可使用 {'{商品名}'}、{'{价格}'}、{'{简介}'}，发布后自动替换为实际商品信息。
      </p>
      <Field label="单品标题" value={doc.itemTitle} change={(itemTitle) => patch({ itemTitle })} />
      <Field
        label="单品摘要"
        multi
        limit={140}
        value={doc.itemDescription}
        change={(itemDescription) => patch({ itemDescription })}
      />
    </>
  );
}

function Editor({ kind }: { kind: Kind }) {
  const [state, setState] = useState<EditorState<Doc>>();
  const [value, setValue] = useState<Doc>();
  const [busy, setBusy] = useState(false);
  const [failed, fail] = useState(false);
  const [mode, choose] = useState('简版长图');
  const [history, view] = useState(false);
  const [goods, setGoods] = useState<PublicMenuItem[]>([]);
  const [item, pick] = useState<number>();
  const poster = useRef<HTMLDivElement>(null);
  const rights = kind === 'rights';
  const url = linkFor(kind);
  const apply = (res: EditorState<Doc>) => {
    setState(res);
    setValue(res.latest.content);
  };
  const load = () => {
    fail(false);
    readEditor<Doc>(kind)
      .then(apply)
      .catch(() => fail(true));
    if (!rights)
      postPublicMenuList({})
        .then((r) => setGoods(r.list || []))
        .catch(() => message.error('商品列表加载失败'));
  };
  useEffect(load, [kind]);
  const dirty = !!state && JSON.stringify(value) !== JSON.stringify(state.latest.content);
  useEffect(() => {
    if (!dirty) return;
    const prevent = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', prevent);
    return () => window.removeEventListener('beforeunload', prevent);
  }, [dirty]);
  if (failed)
    return <Alert type="error" message="无法加载配置" action={<Button onClick={load}>重试</Button>} />;
  if (!state || !value) return <Spin style={{ padding: 40 }} />;
  const save = async (publish: boolean) => {
    setBusy(true);
    try {
      const res = await saveEditor(kind, state.latest.revision, value, publish);
      apply(res);
      message.success(publish ? '已发布到公开页面' : '草稿已保存，线上内容未变');
    } catch (e: any) {
      message.error(e?.response?.data?.message || '未保存，请检查内容或刷新后重试');
    } finally {
      setBusy(false);
    }
  };
  const restore = async (n: number) => {
    try {
      setValue(await version<Doc>(kind, n));
      view(false);
      message.info('已载入编辑区，发布后才会生效');
    } catch {
      message.error('无法读取此版本');
    }
  };
  const patch = (v: Partial<Doc>) => setValue((old) => ({ ...old, ...v } as Doc));
  const menu = value as MenuDoc;
  const selected = rights
    ? []
    : menu.featured.length
    ? menu.featured.map((id) => goods.find((p) => p.id === id)).filter((p): p is PublicMenuItem => !!p)
    : goods.slice(0, 3);
  const sample = goods.find((p) => p.id === item) || selected[0] || goods[0];
  const format = (t: string) =>
    t.replace(/\{(商品名|价格|简介)\}/g, (_, k) =>
      k === '价格' ? money(sample) : k === '商品名' ? sample.name : sample.description || value.description
    );
  const preview: CardData = {
    ...value,
    title: rights ? '蓝猫爽打｜' + value.title : value.title,
    description: [
      selected.map((p) => Array.from(p.name).slice(0, 15).join('') + ' ' + money(p)).join(' ｜ '),
      value.description,
    ]
      .filter(Boolean)
      .join(' · '),
    image: value.image || selected[0]?.coverImage || '/menu-assets/' + kind + '.png',
    url,
    featured: selected,
  };
  return (
    <div className="mc-admin">
      <div className="mc-toolbar">
        <div>
          <h2>{rights ? '老板权益管理' : '菜单与分享配置'}</h2>
          <span>
            线上{' '}
            {state.live.revision
              ? 'v' + state.live.revision + ' · ' + when(state.live.createdAt)
              : '初始版本'}
          </span>
          <Tag color={dirty ? 'orange' : state.latest.published ? 'green' : 'gold'}>
            {dirty ? '未保存' : state.latest.published ? '已发布' : '草稿'}
          </Tag>
        </div>
        <Space wrap>
          <Button onClick={() => view(true)}>历史版本</Button>
          <Button loading={busy} disabled={!dirty} onClick={() => save(false)}>
            保存草稿
          </Button>
          <Popconfirm title="发布后将立即更新客户页面" okText="确认发布" onConfirm={() => save(true)}>
            <Button loading={busy} type="primary">
              发布更新
            </Button>
          </Popconfirm>
        </Space>
      </div>
      <div className="mc-admin-grid">
        <Card title={rights ? '权益内容' : '菜单分享信息'}>
          <fieldset disabled={busy} className="mc-edit">
            <Field
              label={rights ? '权益标题' : '分享标题'}
              value={value.title}
              limit={50}
              change={(title) => patch({ title })}
            />
            <Field
              label="分享摘要"
              multi
              limit={120}
              value={value.description}
              change={(description) => patch({ description })}
            />
            <Picture
              kind={kind}
              label="分享封面（建议正方形）"
              value={value.image}
              change={(image) => patch({ image })}
            />
            {rights ? (
              <RulesForm doc={value as RightsDoc} patch={patch} />
            ) : (
              <MenuForm doc={menu} patch={patch} goods={goods} />
            )}
          </fieldset>
        </Card>
        <div className="mc-side">
          <Card
            title="实时预览"
            extra={<Tag>{!dirty && state.latest.published ? '线上版本' : '编辑中'}</Tag>}
          >
            {rights ? (
              <>
                <Segmented
                  block
                  value={mode}
                  onChange={(v) => choose(String(v))}
                  options={['简版长图', '详细版', '分享卡片']}
                />
                {mode === '分享卡片' ? (
                  <CardPreview card={preview} />
                ) : (
                  <div className="mc-phone">
                    <Handbook data={value as RightsDoc} compact={mode === '简版长图'} />
                  </div>
                )}
              </>
            ) : (
              <>
                <CardPreview card={preview} />
                {sample && (
                  <>
                    <h3>单品预览</h3>
                    <Select
                      style={{ width: '100%' }}
                      value={sample.id}
                      showSearch
                      optionFilterProp="label"
                      onChange={pick}
                      options={goods.map((g) => ({ label: g.name, value: g.id }))}
                    />
                    <CardPreview
                      card={{
                        ...preview,
                        title: format(menu.itemTitle),
                        description: format(menu.itemDescription),
                        image: sample.coverImage || value.image || '/menu-assets/menu.png',
                      }}
                    />
                    <ShareButton page={String(sample.id)} label="分享线上单品" />
                  </>
                )}
                <p className="mc-hint">好友和朋友圈由客户端决定最终样式，朋友圈可能仅显示标题与封面。</p>
              </>
            )}
          </Card>
          <Card
            title="已发布内容"
            extra={
              <Button type="link" target="_blank" href={url}>
                打开客户页 ↗
              </Button>
            }
          >
            <Space wrap>
              <Button onClick={() => copyLink(url)}>复制公开链接</Button>
              <ShareButton page={kind} label={rights ? '分享权益' : '分享菜单与海报'} />
            </Space>
            <DownloadQr url={url} />
            {rights && (
              <>
                <div ref={poster} className="mc-offscreen" aria-hidden>
                  <Handbook data={state.live.content as RightsDoc} compact />
                </div>
                <ImageActions target={poster} name="权益长图" />
                <p className="mc-hint">下载使用已发布版本。二维码固定，扫码始终显示最新详情。</p>
              </>
            )}
          </Card>
        </div>
      </div>
      <Drawer open={history} title="历史版本 · 载入后可重新发布" onClose={() => view(false)}>
        {state.history.map((h) => (
          <div className="mc-version" key={h.revision}>
            <div>
              <b>
                v{h.revision} · {h.editor}
              </b>
              <br />
              {when(h.createdAt)}
            </div>
            <Popconfirm title="覆盖编辑区内容？" onConfirm={() => restore(h.revision)}>
              <Button>载入</Button>
            </Popconfirm>
          </div>
        ))}
        <Popconfirm title="用初始内容覆盖编辑区？" onConfirm={() => restore(0)}>
          <Button>载入初始版本</Button>
        </Popconfirm>
      </Drawer>
    </div>
  );
}
export default function Admin() {
  const { pathname } = useLocation();
  const kind = pathname.replace(/\/$/, '').endsWith('rights') ? 'rights' : 'menu';
  return <Editor key={kind} kind={kind} />;
}
