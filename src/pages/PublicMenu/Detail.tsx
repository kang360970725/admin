import { getPublicMenuDetail, PublicMenuDetail } from '@/services/api';
import { useParams } from '@umijs/max';
import { Alert, Button, Spin, Tag } from 'antd';
import React, { useEffect, useState } from 'react';
import { imageFallback, ShareButton, useCard } from '../MenuCenter/Share';
import { billingLabel, money } from '../MenuCenter/api';

// Only project plain copy and HTTPS images into the customer page, never arbitrary editor HTML.
function content(raw: string) {
  const template = document.createElement('template');
  template.innerHTML = raw;
  const root = template.content;
  root.querySelectorAll('script,style,noscript').forEach((el) => el.remove());
  if (/^请输入商品图文详情[；。]?$/.test(root.textContent?.trim() || '') && !root.querySelector('img'))
    return null;
  const nodes: React.ReactNode[] = [];
  function visit(node: Node) {
    if (node.nodeType === 3) {
      nodes.push(node.textContent);
      return;
    }
    if (node instanceof HTMLImageElement) {
      const src = node.getAttribute('src') ?? '';
      if (/^https:\/\//i.test(src) || /^\/(?!\/)/.test(src))
        nodes.push(<img className="mc-image" alt="商品详情" key={nodes.length} src={src} />);
      return;
    }
    node.childNodes.forEach(visit);
    if (/^(P|BR|DIV|LI|H[1-6])$/.test(node.nodeName)) nodes.push('\n');
  }
  visit(root);
  return nodes;
}

export default function PublicMenuDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const valid = /^[1-9]\d{0,9}$/.test(id);
  const share = useCard(valid ? id : '', true);
  const [item, set] = useState<PublicMenuDetail | null>();
  useEffect(() => {
    let active = true;
    if (!valid) {
      set(null);
      return;
    }
    set(undefined);
    getPublicMenuDetail(Number(id))
      .then((d) => {
        if (active) set(d || null);
      })
      .catch(() => {
        if (active) set(null);
      });
    return () => {
      active = false;
    };
  }, [id]);
  return (
    <div className="mc-public">
      <article className="mc-item">
        {item === undefined ? (
          <Spin style={{ margin: 30 }} />
        ) : !item ? (
          <Alert message="商品暂不可用，请返回菜单查看其他服务" type="info" />
        ) : (
          <>
            <img src={item.coverImage || '/menu-assets/menu.png'} onError={imageFallback} alt={item.name} />
            <div className="mc-copy">
              <h1>{item.name}</h1>
              {Array.from(
                new Set(
                  [
                    item.gameTypeName || item.gameType,
                    item.categoryName || item.category,
                    ...(item.projectTypeNames?.length ? item.projectTypeNames : [item.projectType]),
                    billingLabel(item.billingMode),
                  ].filter(Boolean)
                )
              ).map((label) => (
                <Tag key={label}>{label}</Tag>
              ))}
              <div className="mc-price">{money(item)}</div>
              <p className="mc-description">{item.description}</p>
              <div className="mc-description">{content(item.richContent || '')}</div>
              <a href="/menu/rights" className="mc-banner">
                <b>老板权益须知</b>
                <em>查看完整权益 →</em>
              </a>
            </div>
          </>
        )}
        <div className="mc-bottom">
          <a href="/menu">← 全部服务</a>
          <Button href="/menu/rights">老板权益</Button>
          {item && <ShareButton page={id} live={share} label="分享商品" type="primary" />}
        </div>
      </article>
    </div>
  );
}
