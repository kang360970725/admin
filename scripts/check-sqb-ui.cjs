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
const auditDay=shanghai.subtract(10,'day').format('YYYY-MM-DD');
const splitDay=shanghai.subtract(12,'day').format('YYYY-MM-DD');
const comboDay=shanghai.subtract(13,'day').format('YYYY-MM-DD');
let staleSeed=false;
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
  if(path==='sqb/month-preview'){
    assert.deepEqual(Object.keys(body),['month']);
    return {mode:'preview',month:body.month,covered:1,short:-38800,extra:0,net:10000,system:48800,fetched:1,days:[
      {day:body.month+'-01',source:'preview',net:10000,gross:10000,refund:0,count:1,system:48800,systemCount:2,difference:-38800,pairs:[
        {serial:'PAIR-TEST',id:11,ref:'001234567890123456789',time:body.month+'-01 10:01:02',at:body.month+'-01 10:00:02',cents:10000,billCents:10000,status:'ambiguous',basis:'payment'}
      ],tasks:[{title:'查前一晚付款',difference:-38800,reason:['跨日同额线索'],next:'核实付款人',orders:[{role:'本组',serial:'MONTH-TEST',id:10,cents:38800,time:'2026-12-14 00:04:00'}],flows:[]}]},
      {day:body.month+'-02',source:'missing',net:null,system:1234,difference:null,pairs:[],tasks:[]}]};
  }
  const day = body.day;
  if(path==='sqb/hourly-audit')return {checked:2,items:[{day:auditDay,serial:'HIST-144',id:99,paid:14400,pending:9600,confirmed:0,gap:4800,full:true,refunds:[]}]};
  if(path==='stored-value/list'){
    const items=[10,7,3150].map((seconds,i)=>({id:i+1,serial:'BAL-'+i,opened:day+' 19:45:46',assigned:day+' 19:45:46',
      seconds,issues:[],entries:[],debit:12800,net:12800,service:10360,expected:12800,paid:12800,refunds:0,
      reserved:12800,released:0,pending:0,credit:0,gap:0}));
    return {day,items,groups:[{orders:items,risk:25600,serviceRisk:20720}],notes:[]};
  }
  if(day===auditDay){
    if(path==='sqb/analysis')return {day,negative:0,positive:100000,plan:[],cards:[],checklist:[{
      cases:[{label:'流水 123456',key:'TEST',caseId:'cash-case'}],orders:[],title:'收款待认领',priority:0,difference:100000,
      flows:[{ref:'123456',time:day+' 18:48:40',cents:100000,role:'本组'}],reason:['付款人待查'],next:'查付款凭证',
      events:[{time:day+' 18:48:40',label:'收钱吧到账'}]}]};
    if(path==='sqb/backlog')return {items:[{caseId:'cash-case',steps:[],day,row:{bill:{key:'TEST',refs:['123456'],cents:100000,time:day+' 18:48:40'},status:'billOnly'}},
      {caseId:'old-case',day:historyDay,steps:[],row:{receipt:{id:'old',serial:'OLD999',cents:100000,time:historyDay+' 14:00:00',refs:[]},status:'systemOnly'}}],archive:[]};
    if(path==='sqb/balance-options')return {};
  }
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
  if(day===comboDay){
    const flows=[{lineKey:'pay',time,ref:'MAN-156',cents:15600}];
    const targets=[6800,8800].map((cents,i)=>({receiptId:'SUPPLEMENT:'+i,serial:'DEMO-'+i,time,cents,kind:'SUPPLEMENT'}));
    const split={day,flows,targets,cents:15600,serial:'DEMO-0、DEMO-1'};
    if(path==='sqb/list')return {day,count:1,gross:15600,refund:0,rows:targets.map(t=>({status:'systemOnly',receipt:{...t,id:t.receiptId,refs:[]}})),pool:{remaining:0,allocated:0,breakdown:[],poolEffect:0}};
    if(path==='sqb/backlog')return {items:[],archive:[]};
    if(path==='sqb/analysis')return {day,negative:-15600,positive:15600,plan:[],cards:[],checklist:[{split,
      title:'多单补收可能合付',priority:1,difference:0,flows,orders:[],events:[],reason:['凭证待核'],next:'核实',cases:[{caseId:'DEMO',key:'pay'}]}]};
    if(path==='sqb/pool')return {day,sourceDay:day,items:targets.map(t=>({...t,id:t.receiptId,due:t.cents,remaining:t.cents})),history:[],originals:[],funds:flows.map(f=>({...f,face:f.cents,used:0,remaining:f.cents,status:'billOnly'}))};
    if(path==='sqb/pool-group-preview'){
      assert.deepEqual(body.parts.map(p=>[p.lineKey,p.receiptId,p.cents]),[['pay','SUPPLEMENT:0',6800],['pay','SUPPLEMENT:1',8800]]);
      return {token:'proof',verifyOwner:true,total:15600,before:0,after:0,items:targets.map(t=>({...t,used:t.cents,remaining:0})),funds:[{ref:'MAN-156',used:15600,remaining:0}]};
    }
    if(path==='sqb/pool-group-confirm'){
      assert(manage&&body.confirmed&&body.verifiedPayer&&body.note==='凭证齐全');
      assert.equal(body.token,'proof');assert.deepEqual(body.references,['MAN-156']);
      return {success:true};
    }
    throw Error('unexpected '+path);
  }
  if(day===splitDay){
    const t={...row.receipt,id:'ORDER:1',cents:21800,due:21800,remaining:21800};
    const flows=[{lineKey:'part-a',cents:1800,time,ref:'one'},{lineKey:'part-b',cents:20000,time,ref:'two'}];
    const split={day,receiptId:t.id,serial:t.serial,time,cents:t.cents,flows};
    const related={...t,id:'OTHER',serial:'OTHER'};
    const data=flows.map(f=>({key:f.lineKey,refs:[f.ref],time,cents:f.cents}));
    const card={id:cardId,kind:'split',orders:[t],bills:data,related:[],relatedBills:[],difference:0,reason:'分笔',next:'核对付款人',confirmable:false,split};
    const cases=[t.id,...flows.map(f=>f.lineKey)].map(key=>({key,label:key,caseId:key}));
    const missing={title:'收款待认领',priority:0,difference:100000,orders:[],flows:[{ref:'received',time,cents:100000,role:'本组'}],reason:['付款人待查'],events:[],next:'核实',cases:[{key:'big',caseId:'big',label:'收款'}]};
    if(path==='sqb/analysis')return {day,negative:-21800,positive:121800,plan:[cardId],cards:[card],checklist:[missing,{cases,orders:[{...t,role:'本组'}],
      title:'部分退款后分笔付款吻合',priority:1,difference:0,flows,reason:['退款后'],events:[],next:'核实',split}]};
    if(path==='sqb/list')return {day,count:5,gross:165400,refund:0,rows:[{status:'billOnly',bill:{key:'big',cents:100000,refs:['received'],time}},{receipt:t,status:'systemOnly'},...data.map(bill=>({bill,status:'billOnly'})),
      {status:'ambiguous',receipt:related,bill:{...bill,key:'x',cents:21800}},
      {status:'offset',receipt:{...related,id:'OFFSET',serial:'TIME'},bill:{...bill,key:'z',cents:21800}}],
      pool:{remaining:100000,raw:100000,more:121800,less:21800,allocated:0,breakdown:[],poolEffect:0,inherited:0}};
    if(path==='sqb/pool')return {day,sourceDay:day,items:[t],history:[],originals:[],funds:flows.map((f,i)=>({...f,face:f.cents,used:0,
      remaining:staleSeed&&!i?0:f.cents,status:'billOnly',notices:[{level:'candidate',message:'普通候选'}]}))};
    if(path==='sqb/pool-group-preview'){
      assert.deepEqual(body.parts.map(p=>[p.lineKey,p.cents,p.receiptId]),[['part-a',1800,t.id],['part-b',20000,t.id]]);
      return {total:21800,before:100000,after:100000,items:[{receiptId:t.id,serial:t.serial,used:21800,remaining:0}],funds:[],warnings:[],notices:[{level:'candidate',message:'普通候选'}]};
    }
    if(path==='sqb/backlog')return {items:[],archive:[]};
    throw Error('Unexpected split write '+path);
  }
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
    case 'sqb/pool':
      return {day,sourceDay:day,items:[{...row.receipt,remaining:3000,due:3000}],history:[],originals:[],
        funds:[{lineKey:bill.key,ref:bill.refs[0],face:5000,remaining:5000,used:0,time,status:'billOnly'},
          {lineKey:'line2',ref:'NET-102',face:10000,net:1800,remaining:1800,used:0,time,status:'changed',
            trace:{payment:{key:'line2',ref:'NET-102',time,day,cents:10000},refunds:[{key:'return',ref:'R-102',day:'2027-01-01',time:'2027-01-01 00:00:00',cents:-8200}],returned:8200,net:1800,evidence:'交易编号一致'}}]};
    case 'sqb/pool-group-preview':
      assert.deepEqual(body.parts.map(p=>[p.lineKey,p.receiptId,p.cents]),[['line2','R1',1800],['line1','R1',1200]]);
      return {total:3000,before:-1500,after:-1500,items:[{receiptId:'R1',serial:'TEST-101',used:3000,remaining:0}],
        funds:[{ref:'NET-102',used:1800,remaining:0},{ref:'PAY-101',used:1200,remaining:3800}],warnings:['候选订单待核对']};
    case 'sqb/pool-preview':
      assert.deepEqual(body,{day,sourceDay:day,lineKey:'line1',sourceId:undefined,receiptId:'R1',cents:3000});
      return {token:'pool-test',basis:'按凭证核销',sourceLeft:2000,targetLeft:0,cents:3000,before:-1500,after:-1500};
    case 'sqb/list':
      return {
        pool:{raw:-1500,more:5000,less:6500,remaining:-1500,allocated:0,trialCount:0,contestedCount:0,inherited:0,poolEffect:0,
          breakdown:[{label:'订单收款待核实',count:3,cents:-6500}]},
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
    DatePicker: ({ value, onChange, picker }) =>
      React.createElement('input', {
        id: picker==='month'?'select-month':'select-day',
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
  assert.equal(all('.sqba-daily').length, day >= '2026-12-20' ? 1 : 0);
}
async function dialog(title) {
  return wait(
    () => dialogs().length === 1 && dialogs()[0].textContent.includes(title) && dialogs()[0],
    title,
  );
}
async function checkSplit(){
 const start=calls.length;
 const switchDay=async d=>{Simulate.change(document.querySelector('#select-day'),{target:{value:d}});await single(d)};
 await switchDay(splitDay);
 const tab=async name=>(await wait(()=>all('.audit-sections button').find(n=>n.textContent.includes(name)),name)).click();
 await wait(()=>button('带入组合试算',document.querySelector('.audit-shortcut')||document),'gap shortcut');
 assert(document.querySelector('.audit-guide').textContent.includes('1,000.00'));
 await tab('另需复核');
 await wait(()=>document.querySelector('.audit-record')?.textContent.includes('同额争用'),'contested');
 await tab('暂无异常');
 await wait(()=>document.querySelector('.audit-record')?.textContent.includes('时间试配'),'trial');
 await tab('金额吻合');
 await click('带入组合试算');
 const verify=async()=>{
  const drawer=await dialog('收款资金池');
  await wait(()=>drawer.textContent.includes('试算合计 ¥218.00'),'seeded net split');
  assert(!drawer.querySelector('.pool-hints').open);
  assert(!drawer.textContent.includes('确认核销'));
  drawer.querySelector('.ant-drawer-close').click();await single(splitDay);
 };
 await verify();
 await click('排查分析');
 await click('带入组合试算',await dialog('排查分析'));
 await verify();
 staleSeed=true;
 await click('带入组合试算');
 const panel=await dialog('收款资金池');
 await wait(()=>panel.textContent.includes('分笔方案已变化'),'stale split');
 assert.equal(calls.slice(start).filter(c=>c.path==='sqb/pool-group-preview').length,2);
 assert(calls.slice(start).every(c=>['sqb/list','sqb/analysis','sqb/pool','sqb/backlog','sqb/pool-group-preview'].includes(c.path)));
 staleSeed=false;
 panel.querySelector('.ant-drawer-close').click();await single(splitDay);
 await switchDay(comboDay);
 await wait(()=>document.querySelector('.audit-shortcut')?.textContent.includes('156.00'),'provisional amount');
 await click('带入组合试算');
 const group=await dialog('收款资金池');
 await wait(()=>group.textContent.includes('试算合计 ¥156.00'),'combo preview');
 const writes=()=>calls.slice(start).filter(x=>x.path==='sqb/pool-group-confirm').length;
 assert.equal(writes(),0);
 if(manage){
   const author=await wait(()=>group.querySelector('.pool-authorize'),'confirm gate');
   const submit=author.querySelector('button');
   assert(submit.disabled);
   Simulate.change(author.querySelector('textarea'),{target:{value:'凭证齐全'}});
   const boxes=all('input[type=checkbox]',author);
   assert.equal(boxes.length,2);boxes[1].click();
   assert(submit.disabled);
   boxes[0].click();
   await wait(()=>!submit.disabled,'approval after evidence');
   submit.click();
   await wait(()=>writes()===1&&group.textContent.includes('暂无核销记录'),'group posted');
 } else {
   assert(!group.querySelector('.pool-authorize'));assert.equal(writes(),0);
 }
 group.querySelector('.ant-drawer-close').click();await single(comboDay);
 await switchDay(yesterday);
}
async function checkPool() {
  await click(manage?'查看资金与核销':'查看资金去向');
  const panel=await dialog('收款资金池');
  await click(manage?'选择订单':'试算',panel);
  const selector=await wait(()=>panel.querySelector('.ant-select-selector'),'target selector');
  Simulate.mouseDown(selector,{button:0});
  const item=await wait(()=>all('.ant-select-item-option').find(n=>n.textContent.includes('TEST-101')),'pool target');
  item.click();
  await click('只读试算',panel);
  await wait(()=>panel.textContent.includes('核销后原款剩'),'pool preview');
  assert(panel.textContent.includes('20.00'));
  assert(panel.textContent.includes('同日核销不改变净差额'));
  const confirm=all('button',panel).find(n=>n.textContent.includes('确认核销'));
  assert(manage ? confirm?.disabled : !confirm);
  await click('返回资金列表',panel);
  const tab=await wait(()=>all('[role="tab"]',panel).find(n=>n.textContent.includes('组合试算')),'group tab');
  tab.click();
  const multi=await wait(()=>panel.querySelector('.pool-multi'),'multi');
  const choose=async(index,label)=>{
    const node=all('.ant-select-selector',multi)[index];
    Simulate.mouseDown(node,{button:0});
    const opt=await wait(()=>all('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option').find(n=>n.textContent.includes(label)),label);
    opt.click();
    await wait(()=>node.textContent.includes(label),'selected '+label);
  };
  await choose(0,'NET-102');
  assert(multi.textContent.includes('已退 ¥82.00'));
  await choose(1,'TEST-101');
  await choose(2,'NET-102');
  await choose(3,'TEST-101');
  assert(button('只读组合试算',multi).disabled);
  await choose(2,'PAY-101');
  await click('只读组合试算',multi);
  await wait(()=>multi.textContent.includes('候选订单待核对'),'group preview');
  assert(multi.textContent.includes('剩 ¥38.00'));
  assert(!all('button',multi).some(n=>n.textContent.includes('确认核销')));
  await click('再加一行',multi);
  await wait(()=>!multi.textContent.includes('候选订单待核对'),'clear stale preview');
  panel.querySelector('.ant-drawer-close').click();
  await single(yesterday);
  assert(!calls.some(c=>['sqb/pool-confirm','sqb/pool-undo'].includes(c.path)));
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
function checkDailyTotals() {
  const { default: DailyTotals, dailyTotals } = require('../src/pages/Finance/Operations/DailyTotals.tsx');
  const { renderToStaticMarkup } = require('react-dom/server');
  const data = dailyTotals({ gross: 1511900, refund: 69600, rows: [
    { receipt: { cents: 1374100 } }, { receipt: { cents: 92200 } }, { receipt: { cents: 14500 } },
  ] });
  assert.deepEqual(data, {status:'incomplete',systemGross:1480800,systemRefund:0,grossGap:31100,refundGap:69600,netGap:-38500});
  const render = (props) => renderToStaticMarkup(React.createElement(DailyTotals,props));
  const html = render({check:data, fallback:true});
  assert(html.includes('服务端未返回') && html.includes('14,423.00') && html.includes('-¥385.00'));
  const check = {status:'difference',systemGross:1731900,systemRefund:0,grossGap:-6400,refundGap:0,netGap:-6400,
    partialTrial:{systemGross:1725500,systemNet:1725500,netGap:0,partials:[{orderId:1,serial:'TEST',original:12800,pending:6400,remaining:6400,seconds:82,ref:'123456789'}]}};
  const trial = render({check, canOpen:false});
  assert(trial.includes('17,255.00') && trial.includes('17,319.00') && trial.includes('456789') && trial.includes('82 秒'));
  assert(!trial.includes('123456789') && !trial.includes('/orders/'));
  assert(render({check, canOpen:true}).includes('/orders/1'));
}
async function main() {
  checkDailyTotals();
  root.render(
    React.createElement(
      antd.ConfigProvider,
      { theme: { token: { motion: false } } },
      React.createElement(Statement),
    ),
  );
  await single(yesterday);
  assert(!calls.some(x=>x.path==='sqb/hourly-audit'));
  await click('历史月度试算');
  const monthPanel=await dialog('历史月度试算');
  assert(!calls.some(x=>x.path==='sqb/month-preview'));
  const beforeMonth=calls.length;
  await click('按月抓取并试算',monthPanel);
  await wait(()=>monthPanel.querySelectorAll('.month-day').length===2,'monthly preview');
  assert(monthPanel.textContent.includes('缺明细'));
  monthPanel.querySelector('.month-day').click();
  await wait(()=>monthPanel.textContent.includes('跨日同额线索'),'prior evening');
  const pairs=monthPanel.querySelector('.month-drill details');
  assert(pairs && pairs.querySelector('summary').textContent.includes('逐笔对应'));
  pairs.querySelector('summary').click();
  assert(pairs.open && pairs.textContent.includes('PAIR-TEST'));
  assert(pairs.textContent.includes('001234567890123456789'));
  assert(pairs.textContent.includes('同额多候选'));
  assert(!monthPanel.querySelector('a[href="/orders/11"]'));
  assert(!monthPanel.querySelector('a[href="/orders/10"]'));
  assert(!button('确认核销',monthPanel));
  await click('返回逐日清单',monthPanel);
  monthPanel.querySelector('.ant-drawer-close').click();
  await single(yesterday);
  assert.deepEqual(calls.slice(beforeMonth).map(x=>x.path),['sqb/month-preview']);
  await click('开始检查');
  await wait(()=>document.body.textContent.includes('HIST-144'),'historical hourly refund');
  assert(document.body.textContent.includes('登记少了 ¥48.00'));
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
  Simulate.change(document.querySelector('#select-day'),{target:{value:auditDay}});
  await single(auditDay);
  await wait(()=>document.querySelector('details.audit-item'),'task list');
  const oldest=await wait(()=>all('.audit-days button').find(n=>n.textContent.includes(historyDay)),'history queue');
  oldest.click();
  await wait(()=>document.querySelector('.audit-history a')?.getAttribute('href')==='/finance/sqb?day='+historyDay,'focus history');
  await click('所有日期',document.querySelector('.audit-history'));
  document.querySelector('details.audit-item summary').click();
  assert(document.body.textContent.includes('付款人待查'));
  await click('跟进·流水123456');
  const cash=await dialog('差额跟进');
  assert(cash.textContent.includes('跨日同额线索'));
  assert(cash.textContent.includes('OLD999'));
  assert(cash.textContent.includes('认领用途'));
  cash.querySelector('.ant-drawer-close').click();
  await single(auditDay);
  Simulate.change(document.querySelector('#select-day'),{target:{value:yesterday}});
  await single(yesterday);
  await checkDuplicate();
  duplicateCase=false;
  await checkPool();
  await checkSplit();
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
  assert(!button('历史月度试算'));
  Simulate.change(document.querySelector('#select-day'),{target:{value:yesterday}});
  await single(yesterday);
  await checkExchange();
  Simulate.change(document.querySelector('#select-day'), { target: { value: yesterday } });
  await single(yesterday);
  await checkPool();
  await checkSplit();
  assert(!button('合并付款'));
  await click('排查分析');
  assert(!button('跟进核查', await dialog('排查分析')));
  const beforeLedger=calls.length;
  const StoredValue=require('../src/pages/Finance/Operations/StoredValue.tsx').default;
  global.location=window.location;
  root.render(React.createElement(StoredValue));
  await wait(()=>document.body.textContent.includes('疑似重复派单'),'stored alert');
  assert(document.body.textContent.includes('256.00'));
  assert(document.body.textContent.includes('207.20'));
  await click('核查');
  const audit=await dialog('储值扣退核查');
  assert(!button('仅保存跟进记录',audit));
  assert(!button('退单并冲正收益',audit));
  assert(calls.slice(beforeLedger).every(x=>x.path==='stored-value/list'));
  assert.deepEqual(duplicateKeys, []);
  console.log(
    'SQB history filters, combination approval and permissions, status filters, split previews, stale suggestions, tiered notices, summary, follow-up, details, modal dismissal, merge, exchange, both duplicate correction choices, customer balance and reusing a trial passed.',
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
