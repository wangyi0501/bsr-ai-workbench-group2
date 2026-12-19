/* 灾害研判专家测算页 · 目检与交互自测（截图 + 关键点点击）
   用法：cd tools && node diag-assess.js */
const { chromium } = require('playwright-core');
const path = require('path');
const { pathToFileURL } = require('url');
const PROTO = path.resolve(__dirname, '..', 'prototype');
const INDEX = pathToFileURL(path.join(PROTO, 'index.html')).href;

(async () => {
  const b = await chromium.launch({ channel: 'msedge', headless: true });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await p.addInitScript(() => localStorage.setItem('bsr_member', JSON.stringify(
    { id: 'BSR-001', name: '模拟队员 01', role: '队务', train: '知识检索', at: Date.now() })));

  await p.goto(INDEX, { waitUntil: 'load' });
  await p.waitForTimeout(900);
  await p.evaluate(() => { S.stack = [{ n: 'assess' }]; render(); });
  await p.waitForTimeout(900);

  const info = await p.evaluate(() => ({
    hasExpert: !!window.EXPERT,
    total: window.EXPERT ? EXPERT.result().total : 0,
    level: window.EXPERT ? EXPERT.result().level.name : '',
    groups: window.EXPERT ? EXPERT.result().groups.length : 0,
    ledger: window.EXPERT ? EXPERT.result().ledger.rows.length : 0,
    alerts: window.EXPERT ? EXPERT.result().alerts.length : 0,
    txt: document.querySelector('#vp').innerText.slice(0, 700)
  }));
  console.log(JSON.stringify(info, null, 2));

  await p.screenshot({ path: path.join(__dirname, 'shot-assess-1.png') });
  await p.screenshot({ path: path.join(__dirname, 'shot-assess-full.png'), fullPage: true });

  // 交互 1：解析
  await p.fill('#exSay', '某镇地震，转移安置 320 人，预计 10 天，有 5 名伤员、40 位老人，断路断水，天气炎热');
  await p.click('[data-ex="parse"]');
  await p.waitForTimeout(700);
  const afterParse = await p.evaluate(() => ({
    dis: EXPERT.input().dis, pop: EXPERT.input().pop, level: EXPERT.result().level.name,
    noRoad: EXPERT.input().noRoad, noWater: EXPERT.input().noWater, climate: EXPERT.input().climate,
    items: EXPERT.result().total
  }));
  console.log('解析后：', JSON.stringify(afterParse));
  await p.screenshot({ path: path.join(__dirname, 'shot-assess-2.png') });

  // 交互 2：只看首批
  await p.click('[data-extab="gap"]');
  await p.waitForTimeout(400);
  console.log('缺口视图项数：', await p.evaluate(() => document.querySelectorAll('#vp .ex-it').length));
  await p.screenshot({ path: path.join(__dirname, 'shot-assess-3.png') });

  // 交互 3：留档
  await p.click('[data-ex="save"]');
  await p.waitForTimeout(500);
  console.log('留档数：', await p.evaluate(() => (S.emg.expert || []).length));

  // 交互 4：切开关（断水 → 取消）
  await p.click('[data-extab="all"]');
  await p.waitForTimeout(300);
  await p.click('[data-exchk="noWater"]');
  await p.waitForTimeout(500);
  console.log('切开关后 noWater：', await p.evaluate(() => EXPERT.input().noWater));

  // 交互 5：改人数 + 专家测算按钮
  await p.fill('#asn', '200');
  await p.click('[data-ascalc="1"]');
  await p.waitForTimeout(600);
  console.log('改 200 人：', await p.evaluate(() => ({ assN: S.assN, pop: EXPERT.input().pop, has3000: document.querySelector('#vp').innerText.includes('3,000') })));

  // 375 小屏横向溢出检查
  const overflow = await p.evaluate(() => {
    const bad = [];
    document.querySelectorAll('#vp *').forEach(el => {
      if (el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0) bad.push(el.className + '|' + el.scrollWidth + '>' + el.clientWidth);
    });
    return bad.slice(0, 6);
  });
  console.log('横向溢出：', overflow.length ? overflow : '无');

  console.log('\n错误：', errs.length ? errs : '无');
  await b.close();
})();
