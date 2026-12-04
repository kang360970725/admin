import {
  CalendarOutlined,
  CrownOutlined,
  DownOutlined,
  ExclamationCircleOutlined,
  IdcardOutlined,
  InboxOutlined,
  ReloadOutlined,
  TagOutlined,
  TeamOutlined,
  WalletOutlined,
} from '@ant-design/icons';
import { useState, type FormEvent } from 'react';
import './index.less';

const member = { name: '林小满', number: 'BC-103628', level: '黄金会员', balance: '268.50' };

const coupons = [
  { id: 'new-service', name: '陪玩满减券', value: '¥20', condition: '满 ¥100 可用', expires: '12 月 18 日到期' },
  { id: 'renew', name: '续单优惠券', value: '¥10', condition: '续单满 ¥68 可用', expires: '12 月 25 日到期' },
];

const orders = [
  {
    number: 'PX-20261204-083',
    service: '无畏契约 · 双排上分',
    status: '待开局',
    appointment: '12 月 4 日 20:30',
    provider: '小北',
    duration: '2 小时',
  },
  {
    number: 'PX-20261205-016',
    service: '英雄联盟 · 双排陪练',
    status: '已预约',
    appointment: '12 月 5 日 19:00',
    provider: '白川',
    duration: '1 小时',
  },
];

const scenarios = [
  { value: 'active', label: '已绑定 · 有订单' },
  { value: 'empty', label: '已绑定 · 无订单' },
  { value: 'unbound', label: '未绑定' },
  { value: 'failure', label: '读取失败' },
] as const;

type Scenario = (typeof scenarios)[number]['value'];

export default function WecomMemberSidebar() {
  const [scenario, setScenario] = useState<Scenario>('active');
  const [showBinding, setShowBinding] = useState(false);
  const [memberNumber, setMemberNumber] = useState('');
  const [bindingError, setBindingError] = useState(false);

  function changeScenario(next: Scenario) {
    setScenario(next);
    setShowBinding(false);
    setMemberNumber('');
    setBindingError(false);
  }

  function bindPreviewMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (memberNumber.trim().toUpperCase() !== member.number) {
      setBindingError(true);
      return;
    }
    changeScenario('active');
  }

  const isBound = scenario === 'active' || scenario === 'empty';

  return (
    <main className="wecom-sidebar">
      <div className="wecom-sidebar__inner">
        <header className="wecom-sidebar__header">
          <h1>会员订单</h1>
          <span className="wecom-sidebar__preview">本地预览</span>
        </header>

        <div className="wecom-sidebar__switch">
          <label htmlFor="sidebar-scenario">预览状态</label>
          <select
            id="sidebar-scenario"
            value={scenario}
            onChange={(event) => changeScenario(event.target.value as Scenario)}
          >
            {scenarios.map(({ value, label }) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>

        {isBound && (
          <>
            <section className="wecom-sidebar__member" aria-labelledby="sidebar-member">
              <div className="wecom-sidebar__member-header">
                <span className="wecom-sidebar__avatar" aria-hidden="true">{member.name[0]}</span>
                <div className="wecom-sidebar__identity">
                  <h2 id="sidebar-member">{member.name}</h2>
                  <p>会员号 {member.number}</p>
                </div>
                <span className="wecom-sidebar__level">
                  <CrownOutlined aria-hidden="true" /> {member.level}
                </span>
              </div>
              <div className="wecom-sidebar__assets">
                <div className="wecom-sidebar__asset">
                  <span><WalletOutlined aria-hidden="true" /> 可用余额</span>
                  <strong><small>¥</small>{member.balance}</strong>
                </div>
                <div className="wecom-sidebar__asset">
                  <span><TagOutlined aria-hidden="true" /> 可用优惠券</span>
                  <strong>{coupons.length}<small> 张</small></strong>
                </div>
              </div>
            </section>

            <section aria-labelledby="sidebar-orders">
              <div className="wecom-sidebar__section-title">
                <h2 id="sidebar-orders">进行中订单</h2>
                <span>{scenario === 'active' ? orders.length : 0} 笔</span>
              </div>
              {scenario === 'active' ? (
                <div className="wecom-sidebar__orders">
                  {orders.map((order) => (
                    <details className="wecom-sidebar__order" key={order.number}>
                      <summary>
                        <div className="wecom-sidebar__order-heading">
                          <span className="wecom-sidebar__service">{order.service}</span>
                          <span className="wecom-sidebar__status" data-upcoming={order.status === '待开局'}>
                            {order.status}
                          </span>
                        </div>
                        <div className="wecom-sidebar__order-meta">
                          <span><CalendarOutlined aria-hidden="true" />{order.appointment}</span>
                          <span><TeamOutlined aria-hidden="true" />{order.provider}</span>
                          <DownOutlined className="wecom-sidebar__chevron" aria-hidden="true" />
                        </div>
                      </summary>
                      <dl>
                        <div><dt>订单编号</dt><dd>{order.number}</dd></div>
                        <div><dt>服务时长</dt><dd>{order.duration}</dd></div>
                      </dl>
                    </details>
                  ))}
                </div>
              ) : (
                <div className="wecom-sidebar__message">
                  <InboxOutlined aria-hidden="true" />
                  <p>当前会员没有进行中订单</p>
                </div>
              )}
            </section>

            <details className="wecom-sidebar__coupons">
              <summary>
                <TagOutlined aria-hidden="true" />
                <span>查看可用优惠券</span>
                <DownOutlined className="wecom-sidebar__chevron" aria-hidden="true" />
              </summary>
              <ul>
                {coupons.map((coupon) => (
                  <li key={coupon.id}>
                    <strong>{coupon.value}</strong>
                    <div>
                      <span>{coupon.name}</span>
                      <small>{coupon.condition} · {coupon.expires}</small>
                    </div>
                  </li>
                ))}
              </ul>
            </details>
          </>
        )}

        {scenario === 'unbound' && (
          <section className="wecom-sidebar__message" aria-labelledby="sidebar-unbound">
            <IdcardOutlined aria-hidden="true" />
            <h2 id="sidebar-unbound">当前联系人未绑定会员</h2>
            {showBinding ? (
              <form onSubmit={bindPreviewMember}>
                <label htmlFor="sidebar-member-number">会员号</label>
                <input
                  id="sidebar-member-number"
                  autoFocus
                  required
                  value={memberNumber}
                  placeholder={member.number}
                  aria-invalid={bindingError}
                  aria-describedby="sidebar-binding-hint"
                  onChange={(event) => {
                    setMemberNumber(event.target.value);
                    setBindingError(false);
                  }}
                />
                <p id="sidebar-binding-hint" role={bindingError ? 'alert' : undefined}>
                  {bindingError ? '未找到该模拟会员，请核对会员号。' : `预览会员号为 ${member.number}。`}
                </p>
                <button type="submit">确认模拟绑定</button>
              </form>
            ) : (
              <>
                <p>核实会员身份后，即可绑定并查询订单。</p>
                <button type="button" onClick={() => setShowBinding(true)}>查找并绑定</button>
              </>
            )}
          </section>
        )}

        {scenario === 'failure' && (
          <section className="wecom-sidebar__message" aria-labelledby="sidebar-error">
            <ExclamationCircleOutlined aria-hidden="true" />
            <h2 id="sidebar-error">暂时无法读取会员信息</h2>
            <p>当前页面未显示会员或订单信息。</p>
            <button type="button" onClick={() => changeScenario('active')}>
              <ReloadOutlined aria-hidden="true" /> 模拟重试
            </button>
          </section>
        )}
      </div>
    </main>
  );
}
