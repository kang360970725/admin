// Offline React + Ant Design integration check. Stub the API, access rights, calendar and toasts.
// npm install --prefix /tmp/sqb-ui jsdom@24
// NODE_PATH=/tmp/sqb-ui/node_modules node scripts/check-sqb-ui.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createRequire } = require('node:module');
const { JSDOM } = require('jsdom');
const ts = require('typescript');
const { window } = new JSDOM('<div id="root"></div>', {
  url: 'http://localhost/finance/sqb',
  pretendToBeVisual: true,
});
for (const key of [
  'window',
  'FormData',
  'File',
  'document',
  'HTMLElement',
  'SVGElement',
  'Element',
  'Node',
  'HTMLBodyElement',
  'HTMLHtmlElement',
  'ShadowRoot',
  'MutationObserver',
  'requestAnimationFrame',
  'cancelAnimationFrame',
])
  global[key] = window[key];
global.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
window.matchMedia = () => ({
  matches: false,
  addListener() {},
  removeListener() {},
});
window.HTMLElement.prototype.scrollIntoView = () => {};
const style = window.getComputedStyle.bind(window);
global.getComputedStyle = window.getComputedStyle = (node) => style(node);

const React = require('react');
const { createRoot } = require('react-dom/client');
const antd = require('antd');
const dayjs = require('dayjs');
const { Simulate } = require('react-dom/test-utils');
const duplicateKeys = [];
let duplicateCase = false;
const logError = console.error;
console.error = (...args) => {
  if (/same key/.test(args[0])) duplicateKeys.push(args[1]);
  else logError(...args);
};
const shanghai = dayjs(new Date(Date.now() + 28800000).toISOString().slice(0, 10));
const yesterday = shanghai.subtract(1, 'day').format('YYYY-MM-DD');
const older = shanghai.subtract(2, 'day').format('YYYY-MM-DD');
const empty = shanghai.subtract(3, 'day').format('YYYY-MM-DD');
const blocked = shanghai.subtract(4, 'day').format('YYYY-MM-DD');
const exchangeDay = shanghai.subtract(5, 'day').format('YYYY-MM-DD');
const refundedDay = shanghai.subtract(6, 'day').format('YYYY-MM-DD');
const excessDay = shanghai.subtract(7,'day').format('YYYY-MM-DD');
let balanceState = 'open';
const exchangeId = 'c'.repeat(64);
let manage = true;
let missingHistory = false;
const historyDay = '2026-10-22';
const calls = [];
const cardId = 'a'.repeat(64);
async function financePost(path, body) {
  calls.push({ path, body });
  if (path === 'sqb/import') {
    assert.equal(body.get('historyDay'),historyDay);
    assert.equal(body.get('file').name, 'history.xlsx');
    if (body.has('confirm')) {
      assert.equal(body.get('confirm'),'history-token');
      missingHistory = false;
    }
    return {verified:true,token:'history-token',count:1,days:[historyDay],sample:[],duplicates:0,
      skipped:0,gross:38800,refund:0,fee:0,settlement:388};
  }
  const day = body.day;
  const time = day + ' 10:15:00';
  const orders = [3000, 2000, 1500].map((cents, i) => ({
    status: 'systemOnly',
    receipt: {
      id: 'R' + (i + 1),
      serial: 'TEST-' + (101 + i),
      orderId: i + 1,
      kind: 'INITIAL',
      cents,
      time,
      staff: 'Test',
      refs: [],
    },
  }));
  const row = orders[0];
  const bill = { key: 'line1', time, refs: ['PAY-101'], cents: 5000, fee: 0 };
  const saved = day !== empty && day !== blocked;
  if(day===excessDay){
    const parts=orders.slice(0,2).map(({receipt},i)=>({...receipt,cents:i?50400:32000}));
    const flow={...bill,cents:84000};
    const open = balanceState==='open';
    const i={caseId:day+':B:'+bill.key,day,closed:!open,row:{bill:flow,status:'billOnly',
      ...(!open?{balance:{cents:1600,gameId:'12345678',serials:parts.map(p=>p.serial)}}:{})},
      steps:open?[]:[{version:1,action:balanceState,createdAt:time,note:'客户确认',operatorId:1}]};
    if(path==='sqb/backlog')return {items:open?[i]:[],archive:open?[]:[i]};
    if(path==='sqb/analysis')return {day,negative:open?-82400:0,positive:open?84000:0,plan:[cardId],cards:open?[{
      id:cardId,kind:'combine',orders:parts,bills:[flow],related:[],relatedBills:[],difference:1600,
      reason:'同一游戏 ID',next:'核实多付款',confirmable:false,conflict:false}]:[]};
    if(path==='sqb/balance-options'){
      assert.equal(body.caseId,i.caseId);
      if(open)assert.equal(body.cardId,cardId);
      return {token:'checked',canCredit:!open,held:!open,orders:parts,bill:flow,cents:1600,gameId:'12345678',
        member:body.memberCode==='M123'?{memberCode:'M123',label:'会员尾号 9999',evidence:'手动核对会员编号'}:undefined};
    }
    if(path==='sqb/balance'){
      assert.equal(body.mode,open?'note':'credit');
      assert.equal(body.confirmed,true);
      assert.equal(body.version,open?0:1);
      assert.equal(body.reference,flow.refs[0]);
      assert.equal(body.token,'checked');
      assert.equal(body.memberCode,open?'':'M123');
      assert.equal(body.cents,undefined);
      balanceState=open?'balance_note':'balance_credit';
      return {success:true};
    }
  }
  if (day === exchangeDay || day === refundedDay) {
    const refunded = day === refundedDay;
    const original = {
      ...row.receipt,
      id: 'ORDER:21',
      orderId: 21,
      serial: 'OLD-ORDER-21',
      cents: 38800,
      time: day + ' 09:30:00',
    };
    const replacement = {
      ...row.receipt,
      id: 'ORDER:22',
      orderId: 22,
      serial: 'NEW-ORDER-22',
      cents: 58800,
    };
    const payment = {
      key: 'old-flow',
      time: day + ' 09:30:05',
      refs: ['OLD-PAY-21'],
      cents: 38800,
    };
    const topup = {
      key: 'topup',
      time: day + ' 10:14:52',
      refs: ['TOPUP-22'],
      cents: 20000,
    };
    if (path === 'sqb/list')
      return {
        day,
        syncMode: 'preview',
        gross: 58800,
        count: 2,
        refund: 0,
        fee: 0,
        unknown: 0,
        rows: [
          { receipt: original, bill: payment, status: 'offset' },
          { receipt: replacement, status: 'systemOnly' },
          { bill: topup, status: 'billOnly' },
        ],
      };
    if (path === 'sqb/analysis')
      return {
        day,
        difference: -38800,
        negative: -58800,
        positive: 20000,
        plan: [exchangeId],
        cards: [
          {
            kind: 'exchange',
            id: exchangeId,
            orders: [replacement],
            bills: [topup],
            related: [],
            relatedBills: [],
            reason: '模拟换单补差',
            next: '核实原款去向',
            difference: -38800,
            confirmable: !refunded && !missingHistory,
            conflict: false,
            exchange: {
              original,
              payment,
              refund: {
                ...original,
                id: 'REFUND:21',
                kind: 'REFUND',
                cents: -38800,
                time: day + ' 10:10:00',
              },
              state: refunded ? 'SUCCESS' : 'MANUAL_REQUIRED',
              ...(missingHistory ? {historyDay, missingStatement:true, payment:undefined} : {}),
              block: missingHistory ? '请补录历史账单' : refunded ? '已退回客户，禁止抵用' : undefined,
              included: false,
              evidence: '原单与新单客户标识相同',
            },
          },
        ],
      };
  }
  switch (path) {
    case 'sqb/list':
      return {
        day,
        syncMode: day === older ? 'import' : 'preview',
        syncBlocked: day === blocked ? true : undefined,
        syncBlockedReason: day === blocked ? '日账已存在' : undefined,
        gross: saved ? 5000 : 0,
        count: saved ? 1 : 0,
        refund: 0,
        fee: 0,
        unknown: 0,
        rows: saved ? [...orders, { status: 'billOnly', bill }] : [],
      };
    case 'sqb/analysis':
      return {
        day,
        difference: -1500,
        negative: -6500,
        positive: 5000,
        plan: [cardId],
        cards: [
          {
            id: cardId,
            kind: duplicateCase ? 'duplicate' : 'unpaired',
            orders: [row.receipt],
            bills: [],
            related: duplicateCase ? [orders[1].receipt] : [],
            relatedBills: [],
            difference: -3000,
            reason: 'test',
            next: 'test',
            confirmable: false,
            conflict: false,
          },
        ],
      };
    case 'sqb/backlog':
      return { canCorrect: manage, items: [{ caseId: 'C1', day, row, steps: [] }], archive: [] };
    case 'sqb/duplicate-options':
      return {
        ...(body.peerId?{warning:'两单项目不同'}:{}),token: 'pair-token', bill: {...bill,cents:39500},
        options: [
          {...row.receipt, id:'SUPPLEMENT:1:55300', memberLinked:true, kind:'SUPPLEMENT', cents:39500, remaining:15800, createdAt:older+'T01:00:00Z'},
          {...orders[1].receipt, id:'ORDER:2', cents:39500, remaining:0, createdAt:day+'T01:00:00Z'},
        ],
      };
    case 'sqb/void-duplicate':
      return {success:true};
    case 'sqb/sync':
      return {
        day,
        count: 1,
        added: 0,
        net: 5000,
        confirmation: 'b'.repeat(64),
        trial: {
          systemCount: 0,
          systemNet: 0,
          difference: 5000,
          matched: 0,
          candidates: 0,
        },
        details: { amounts: [], confirmed: [] },
      };
    case 'sqb/confirm-group':
      return { success: true };
    default:
      throw Error('Unexpected endpoint: ' + path);
  }
}

const overrides = {
  '@/services/api': { financePost },
  '@umijs/max': { useAccess: () => ({ canManageExpenses: manage }) },
  antd: {
    ...antd,
    message: { success() {}, error: assert.fail, info: assert.fail },
    DatePicker: ({ value, onChange }) =>
      React.createElement('input', {
        id: 'select-day',
        value: value.format('YYYY-MM-DD'),
        onChange: (e) => onChange(dayjs(e.target.value)),
      }),
  },
};
require.extensions['.tsx'] = require.extensions['.ts'] = (mod, filename) => {
  const local = createRequire(filename);
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  });
  new Function('exports', 'require', outputText)(mod.exports, (id) => overrides[id] || local(id));
};
require.extensions['.less'] = () => {};
const Statement = require('../src/pages/Finance/Operations/Statement.tsx').default;
const root = createRoot(document.querySelector('#root'));
const all = (selector, node = document) => [...node.querySelectorAll(selector)];
const button = (title, node = document) =>
  all('button', node).find(
    (b) => b.textContent.replace(/\s/g, '') === title || b.getAttribute('aria-label') === title,
  );
const wait = async (fn, label) => {
  for (let i = 0; i < 100; i++) {
    const value = fn();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw Error('Missing ' + label + '; ' + document.body.textContent.slice(0, 1200));
};
const click = async (name, node) => {
  const b = await wait(() => button(name, node), name);
  assert(!b.disabled, name);
  b.click();
};
const dialogs = () =>
  all('[role="dialog"]').filter(
    (el) => !el.closest('.ant-drawer-content-wrapper-hidden,[style*="display: none"]'),
  );
async function single(day) {
  await wait(
    () =>
      all('.sqba-lead').some((n) => n.textContent.includes(day) && button('排查分析', n)) &&
      dialogs().length === 0,
    'single summary ' + day,
  );
  assert.deepEqual(duplicateKeys, [], 'duplicate React keys');
  assert.equal(all('.sqba-lead').length, 1);
}
async function dialog(title) {
  return wait(
    () => dialogs().length === 1 && dialogs()[0].textContent.includes(title) && dialogs()[0],
    title,
  );
}
async function checkMerge() {
  await click('合并付款');
  const panel = await dialog('合并付款');
  const select = async (selector, label) => {
    const row = await wait(
      () => all(selector, panel).find((row) => row.textContent.includes(label)),
      label,
    );
    row.click();
  };
  await select('.ant-radio-wrapper', 'PAY-101');
  await select('.ant-checkbox-wrapper', 'TEST-101');
  assert(button('确认合并', panel).disabled);
  await select('.ant-checkbox-wrapper', 'TEST-102');
  const ref = await wait(
    () => all('input', panel).find((n) => n.placeholder.includes('主流水号')),
    'manual reference',
  );
  const fill = (input, value) => Simulate.change(input, { target: { value } });
  await select('.ant-checkbox-wrapper', 'TEST-103');
  fill(ref, 'PAY-101');
  fill(panel.querySelector('textarea'), 'test proof');
  await wait(() => panel.querySelector('textarea').value === 'test proof', 'mismatched total');
  assert(button('确认合并', panel).disabled);
  await select('.ant-checkbox-wrapper', 'TEST-103');
  fill(ref, 'BAD-REF');
  fill(panel.querySelector('textarea'), 'test proof');
  await wait(() => ref.value === 'BAD-REF', 'incorrect reference');
  assert(button('确认合并', panel).disabled);
  fill(ref, 'PAY-101');
  await wait(() => !button('确认合并', panel).disabled, 'matching reference and amount');
  await click('确认合并', panel);
  await single(yesterday);
  assert.deepEqual(
    calls.filter((c) => c.path === 'sqb/confirm-group').map((c) => c.body),
    [
      {
        day: yesterday,
        receiptIds: ['R1', 'R2'],
        lineKey: 'line1',
        references: ['PAY-101'],
        note: 'test proof',
      },
    ],
  );
}
async function checkHistory() {
  missingHistory = true;
  const label='补录'+historyDay+'账单';
  Simulate.change(document.querySelector('#select-day'), {target:{value:exchangeDay}});
  await single(exchangeDay);
  if (!manage) {
    assert(!button(label));
    assert(document.body.textContent.includes('请财务补录'));
    await click('查换单');
    const modal=await dialog('排查分析');
    assert(!button(label,modal));
    modal.querySelector('.ant-modal-close').click();
    await single(exchangeDay);
    missingHistory=false;
    return;
  }
  await click(label);
  const first=await dialog('补录历史账单');
  assert(first.textContent.includes('OLD-ORDER-21'));
  assert(button('确认补录',first).disabled);
  first.querySelector('.ant-modal-close').click();
  await single(exchangeDay);
  await click('查换单');
  await click(label,await dialog('排查分析'));
  const modal=await dialog('补录历史账单');
  assert(modal.textContent.includes(historyDay));
  const submit=button('确认补录',modal);
  assert(submit.disabled);
  const input = document.querySelector('input[type=file]');
  Simulate.change(input,{target:{files:[new File(['fixture'],'history.xlsx')]}});
  await wait(()=>!submit.disabled,'preview');
  assert.equal(calls.filter(c=>c.path==='sqb/import').length,1);
  submit.click();
  await single(exchangeDay);
  await wait(()=>!button(label),'reloaded original day');
  assert.equal(calls.filter(c=>c.path==='sqb/import').length,2);
  assert(!calls.some(c=>c.path==='sqb/confirm-group' && c.body.id===exchangeId));
}
async function checkExchange(day = exchangeDay) {
  Simulate.change(document.querySelector('#select-day'), { target: { value: day } });
  await single(day);
  assert(document.querySelector('.sqba-lead').textContent.includes('-¥388.00'));
  await click('查换单');
  const panel = await dialog('排查分析');
  for (const text of [
    'OLD-ORDER-21',
    'NEW-ORDER-22',
    'OLD-PAY-21',
    'TOPUP-22',
    '¥388.00',
    '¥200.00',
    '¥588.00',
    '原单与新单客户标识相同',
    day === refundedDay ? '已退回客户，禁止抵用' : '退款待人工处理',
  ])
    assert(panel.textContent.includes(text), text);
  if (!manage || day === refundedDay) {
    assert(!button('核实换单', panel));
    panel.querySelector('.ant-modal-close').click();
    await single(day);
    return;
  }
  assert(button('核实换单',panel));
  Simulate.mouseDown(panel.querySelector('.sqba-pick .ant-select-selector'),{button:0});
  const choice = await wait(()=>all('.sqba-pick-menu .ant-select-item-option').find(n=>n.textContent.includes('OLD-ORDER-21')), 'pick historical order');
  choice.click();
  const form = await wait(
    () => dialogs().find((node) => button('确认换单抵用', node)),
    'exchange verification',
  );
  const submit = button('确认换单抵用', form);
  assert(panel.querySelector('.sqba-pick'), 'history selector');
  const checkbox = form.querySelector('input[type=checkbox]');
  const fill = async (field, value) => {
    const input = all('input,textarea', form).find((node) => node.placeholder.includes(field));
    assert(input, field);
    Simulate.change(input, { target: { value } });
    await wait(() => input.value === value, field);
  };
  const proof = [
    ['原订单号', 'OLD-ORDER-21'],
    ['原付款凭证', 'OLD-PAY-21'],
    ['补差凭证', 'TOPUP-22'],
    ['核实依据', 'confirmed via test evidence'],
  ];
  const requests = () =>
    calls.filter((c) => c.path === 'sqb/confirm-group' && c.body.id === exchangeId);
  for (const [name, value] of proof.slice(0, 3)) {
    const el=all('input',form).find(n=>n.placeholder.includes(name));
    assert.equal(el.value,value,'auto-filled '+name);
  }
  await fill(...proof[3]);
  assert(submit.disabled, 'a matching total must never imply a transfer');
  checkbox.click();
  await wait(() => !submit.disabled, 'transfer acknowledged');
  for (const [name, value] of proof) {
    await fill(name, name === '核实依据' ? '' : 'wrong');
    assert(submit.disabled, 'must validate ' + name);
    await fill(name, value);
    await wait(() => !submit.disabled, 'valid ' + name);
  }
  assert.equal(requests().length, 0);
  await click('确认换单抵用', form);
  await single(exchangeDay);
  assert.deepEqual(
    requests().map((c) => c.body),
    [
      {
        day: exchangeDay,
        id: exchangeId,
        note: 'confirmed via test evidence',
        references: ['TOPUP-22'],
        originalSerial: 'OLD-ORDER-21',
        originalReference: 'OLD-PAY-21',
        transferConfirmed: true,
      },
    ],
  );
}
async function checkDuplicate() {
  duplicateCase = true;
  const requests=()=>calls.filter(c=>c.path==='sqb/void-duplicate');
  for(const [index,id,confirm] of [[1,'ORDER:2','确认退整单¥395.00'],[0,'SUPPLEMENT:1:55300','确认仅撤销补款¥395.00']]){
    await click('排查分析');
    await click(index===1 ? '跟进核查' : '跟进核查·合并退单',await dialog('排查分析'));
    const drawer=await dialog('差额跟进');
    await click('合并核查并选择退单',drawer);
    const submit=await wait(()=>button('核对退单信息',drawer),'review');
    const radios=all('input[type=radio]',drawer);
    assert.equal(radios.length,2);
    assert(radios.every(r=>!r.checked));
    assert(submit.disabled);
    assert(drawer.textContent.includes('按 ¥158.00 重算收益'));
    assert(drawer.textContent.includes('不向客户退款'));
    assert(drawer.textContent.includes('关联会员 · 人工收款，不变更储值余额'));
    radios[index].click();
    await wait(()=>radios[index].checked,'chose target');
    assert(submit.disabled);
    const note='一笔付款、一次服务';
    Simulate.change(drawer.querySelector('.sqb-void textarea'),{target:{value:note}});
    if(index===0){
      assert(submit.disabled);
      drawer.querySelector('.sqb-void input[type=checkbox]').click();
    }
    await wait(()=>!submit.disabled,'enabled');
    const count=requests().length;
    submit.click();
    await wait(()=>button(confirm,drawer),'final confirmation');
    assert.equal(requests().length,count);
    await click('返回修改',drawer);
    await click('核对退单信息',drawer);
    await click(confirm,drawer);
    await single(yesterday);
    assert.equal(requests().length,count+1);
    assert.deepEqual(requests().at(-1).body,{day:yesterday,caseId:'C1',version:0,token:'pair-token',receiptId:id,note,confirmed:true,...(index===0?{peerId:'R2',evidenceConfirmed:true}:{})});
  }
}
async function checkBalance() {
  Simulate.change(document.querySelector('#select-day'), {target:{value:excessDay}});
  await single(excessDay);
  await click('排查分析');
  await click('跟进核查',await dialog('排查分析'));
  let drawer=await dialog('差额跟进');
  await click('核实多付款去向',drawer);
  assert(drawer.textContent.includes('¥840.00 − 订单 ¥824.00'));
  const confirmBalance = async name=>{
    const b=await wait(()=>button(name,drawer),'balance button');
    assert(b.disabled);
    Simulate.change(drawer.querySelector('.sqb-balance textarea'),{target:{value:'客户确认'}});
    const checkbox=drawer.querySelector('.sqb-balance input[type=checkbox]');
    await wait(()=>!checkbox.disabled,'account resolved');
    assert(b.disabled);
    checkbox.click();
    await wait(()=>!b.disabled,'balance ready');
    b.click();
    await single(excessDay);
  };
  const radios=all('.sqb-balance input[type=radio]',drawer);
  assert(radios[0].disabled && !radios[1].checked);
  radios[1].click();
  await confirmBalance('确认留存¥16.00');
  await click('查看留存款');
  await click('跟进核查',document.querySelector('.sqb-follow'));
  drawer=await dialog('差额跟进');
  await click('将留存金额转入会员余额',drawer);
  const code=await wait(()=>drawer.querySelector('input[aria-label="会员编号"]'),'member code');
  Simulate.change(code,{target:{value:'M123'}});
  await wait(()=>code.value==='M123','code input');
  await click('核对会员',drawer);
  await wait(()=>drawer.textContent.includes('尾号 9999'),'member verification');
  await confirmBalance('确认充值¥16.00');
  assert.equal(calls.filter(x=>x.path==='sqb/balance').length,2);
  assert.equal(balanceState,'balance_credit');
}
async function main() {
  root.render(
    React.createElement(
      antd.ConfigProvider,
      { theme: { token: { motion: false } } },
      React.createElement(Statement),
    ),
  );
  await single(yesterday);
  for (const day of [yesterday, older, yesterday]) {
    Simulate.change(document.querySelector('#select-day'), {
      target: { value: day },
    });
    await single(day);
    const before = calls.length;
    await click('重新核对');
    await wait(
      () => calls.slice(before).some((c) => c.path === 'sqb/list' && c.body.day === day),
      'list refresh',
    );
    await single(day);
    await click('排查分析');
    await click('跟进核查', await dialog('排查分析'));
    (await dialog('差额跟进')).querySelector('.ant-drawer-close').click();
    await single(day);
    await click('查这笔');
    await click('定位明细', await dialog('排查分析'));
    await single(day);
    assert(document.querySelector('#sqb-transactions').closest('details').open);
    await click('排查分析');
    (await dialog('排查分析')).querySelector('.ant-modal-close').click();
    await single(day);
    assert(document.body.textContent.includes('已保存账单'));
    assert(!button('抓取试算') && !button('同步收钱吧'));
  }
  await checkDuplicate();
  duplicateCase=false;
  await checkMerge();
  await checkBalance();
  await checkExchange(refundedDay);
  await checkHistory();
  await checkExchange();
  assert(!calls.some((x) => x.path === 'sqb/sync'));
  Simulate.change(document.querySelector('#select-day'), {
    target: { value: blocked },
  });
  await wait(() => document.body.textContent.includes('日账已存在'), 'blocked day');
  assert(!button('抓取试算'));
  Simulate.change(document.querySelector('#select-day'), {
    target: { value: empty },
  });
  await click('抓取试算');
  await click('继续');
  await click('退出试算');
  await click('查看试算');
  await click('退出试算');
  await wait(() => button('查看试算'), 'saved trial');
  assert.equal(calls.filter((x) => x.path === 'sqb/sync').length, 1);
  manage = false;
  await checkHistory();
  Simulate.change(document.querySelector('#select-day'),{target:{value:yesterday}});
  await single(yesterday);
  await checkExchange();
  Simulate.change(document.querySelector('#select-day'), { target: { value: yesterday } });
  await single(yesterday);
  assert(!button('合并付款'));
  await click('排查分析');
  assert(!button('跟进核查', await dialog('排查分析')));
  assert.deepEqual(duplicateKeys, []);
  console.log(
    'SQB summary, follow-up, details, modal dismissal, merge, exchange, both duplicate correction choices, customer balance and reusing a trial passed.',
  );
}
main()
  .then(
    () => (process.exitCode = 0),
    (err) => {
      logError(err);
      process.exitCode = 1;
    },
  )
  .finally(() => {
    root.unmount();
    window.close();
  });
