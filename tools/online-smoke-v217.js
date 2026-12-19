/* 线上冒烟：bsr-workbench v2.17 新功能黑盒验证 */
'use strict';
const { chromium } = require('playwright-core');
const BASE = 'https://bsr-workbench.app.workbuddy.host';
const SC = '?sharecode=6OQZJAGSBO';
let fails = 0;
function ok(name, cond, detail){
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ⟵ ' + detail));
  if (!cond) fails++;
}
(async () => {
  const b = await chromium.launch({ channel: 'msedge', headless: true });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));

  await p.goto(BASE + '/login.html' + SC, { waitUntil: 'load', timeout: 30000 });
  await p.waitForTimeout(1200);
  ok('W1 登录页可达且品牌语已更新', (await p.evaluate(() => document.body.innerText)).includes('蓝伴同行~共赴山海'), p.url());
  await p.fill('#no', 'BSR-001'); await p.fill('#pw', 'bsr@2026'); await p.waitForTimeout(300);
  await p.click('#submit'); await p.waitForTimeout(2500);
  ok('W2 登录进入工作台', /index\.html/.test(p.url()), p.url());
  ok('W3 版本为 v2.17', await p.evaluate(() => document.querySelector('h1 em') && /v2\.17/.test(document.querySelector('h1 em').textContent)), await p.evaluate(() => (document.querySelector('h1 em') || {}).textContent || ''));

  ok('W4 首页有协调员高频场景四入口', await p.evaluate(() => document.querySelector('#vp').innerText.includes('协调员高频场景')), '');
  await p.click('[data-go="equip"]'); await p.waitForTimeout(900);
  ok('W5 线上装备台账可开（10 条）', await p.evaluate(() => document.querySelectorAll('#vp [data-eqd]').length === 10), '');
  await p.click('[data-eqd="E10"]'); await p.waitForTimeout(700);
  ok('W6 装备详情逾期可见', await p.evaluate(() => document.querySelector('#vp').innerText.includes('已逾期')), '');
  await p.evaluate(() => { S.stack = [{ n: 'certs' }]; render(); }); await p.waitForTimeout(600);
  ok('W7 证件到期提醒可开', await p.evaluate(() => document.querySelector('#vp').innerText.includes('需要处理的证件') && document.querySelector('#vp').innerText.includes('已过期')), '');
  await p.evaluate(() => { S.stack = [{ n: 'assess' }]; render(); }); await p.waitForTimeout(600);
  await p.evaluate(() => { document.querySelector('#asn').value = '120'; });
  await p.click('[data-ascalc="1"]'); await p.waitForTimeout(600);
  ok('W8 灾害研判测算（120 人厕位 6）', await p.evaluate(() => document.querySelector('#vp').innerText.includes('SP-07')), '');
  await p.evaluate(() => { S.stack = [{ n: 'kb' }]; S.tab = 'kb'; render(); }); await p.waitForTimeout(600);
  ok('W9 知识库统计含 231 指标', await p.evaluate(() => document.querySelector('#vp').innerText.replace(/\s+/g, '').includes('231') && document.querySelector('#vp').innerText.includes('结构化指标')), '');
  await p.evaluate(() => { S.kbq = '15升'; render(); }); await p.waitForTimeout(700);
  ok('W10 指标检索「15升」命中 WASH-2.1', await p.evaluate(() => document.querySelector('#vp').innerHTML.includes('WASH-2.1')), '');
  await p.evaluate(() => { S.stack = [{ n: 'meC' }]; render(); }); await p.waitForTimeout(600);
  ok('W11 我的中心新卡齐（技能/需求报告/位置/蓝伴伴）', await p.evaluate(() => {
    const t = document.querySelector('#vp').innerText; const h = document.querySelector('#vp').innerHTML;
    return t.includes('技能专长') && t.includes('需求报告') && t.includes('位置共享') && h.includes('蓝伴同行~共赴山海') && h.includes('BSR-001');
  }), '');
  await p.evaluate(() => { S.stack = [{ n: 'lbb' }]; render(); }); await p.waitForTimeout(500);
  await p.evaluate(() => { const i = document.querySelector('#lbbq'); if (i) i.value = '物资借还怎么登记'; });
  await p.click('[data-lbbsend]'); await p.waitForTimeout(1400);
  ok('W12 蓝伴伴兜底引用知识库编号', await p.evaluate(() => /KB\d+/.test(document.querySelector('#vp').innerHTML)), '');
  ok('W13 线上零页面异常', errs.length === 0, errs.slice(0, 2).join(' | '));

  await b.close();
  console.log(fails ? '✗ ' + fails + ' 项失败' : '✓ 线上冒烟全通过');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('E2E ERROR', e.message); process.exit(2); });
