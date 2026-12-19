#!/usr/bin/env node
/* 存储全禁回归（v2.23）：复现「当前浏览器禁止保存网站数据」截图场景。
   用 Playwright 把 localStorage / sessionStorage / document.cookie 全部改成抛错，
   模拟「无痕模式 + 阻止网站存储数据」的极端浏览器环境，断言：
   1. 登录不再被拦在登录页（v2.19 会留守报错）；
   2. 会话经 #me= 交接进工作台，门禁放行、页面真实渲染；
   3. 交接完成后地址栏被清理（#me= 不残留），业务锚点恢复；
   4. 正常存储环境登录不受影响（防改坏主路径）。 */
const { chromium } = require('playwright-core');
const path = require('path');
const FILE_LOGIN = 'file:///' + path.resolve(__dirname, '../prototype/login.html').replace(/\\/g, '/');

/* 在每个页面脚本运行前，把三种持久存储全部禁掉 */
const BLOCK = `
  (() => {
    const boom = () => { throw new Error('storage blocked'); };
    const S = window.Storage && Storage.prototype;
    if (S){ S.setItem = boom; S.removeItem = boom; S.getItem = boom; }
    try {
      Object.defineProperty(document, 'cookie', {
        configurable: true,
        get(){ return ''; },
        set(){ throw new Error('cookie blocked'); }
      });
    } catch(e){}
  })();
`;

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  let pass = 0, fail = 0;
  const ok = (n, c, extra) => { c ? pass++ : fail++; console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (c ? '' : '   ← ' + (extra || ''))); };

  /* ============ A. 全禁环境 ============ */
  const ctxA = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctxA.addInitScript(BLOCK);
  const pa = await ctxA.newPage();
  const errsA = [];
  pa.on('pageerror', e => errsA.push(e.message));

  // A1. 带业务锚点打开登录页（复刻 ?next=%23meC 场景）
  await pa.goto(FILE_LOGIN + '?next=%23meC', { waitUntil: 'load' });
  await pa.waitForSelector('#no', { timeout: 10000 });
  ok('SB-01 全禁环境登录页可打开', true);

  await pa.fill('#no', 'BSR-001');
  await pa.fill('#pw', 'bsr@2026');
  await pa.click('#submit');
  await pa.waitForURL(/index\.html/, { timeout: 15000 }).catch(() => {});
  await pa.waitForLoadState('load').catch(() => {});
  await pa.waitForFunction(() => document.querySelectorAll('#tabs button').length >= 6, { timeout: 15000 }).catch(() => {});
  await pa.waitForTimeout(800);

  ok('SB-02 全禁环境登录后仍能进入工作台（不再拦回登录页）', /index\.html/.test(pa.url()), pa.url());
  const gateA = await pa.evaluate(() => document.documentElement.hasAttribute('data-gate'));
  ok('SB-03 门禁放行（data-gate 未挂）', !gateA);

  // A4. #me= 交接参数已从地址栏清理（启动后业务锚点由应用自管，如 #home）
  const hashA = await pa.evaluate(() => location.hash);
  ok('SB-04 地址栏无 #me= 交接参数残留', !/me=/.test(hashA), hashA);

  const bodyA = await pa.evaluate(() => (document.body ? document.body.innerText : ''));
  const meA = await pa.evaluate(() => (window.readMe ? window.readMe() : null));
  ok('SB-05 工作台真实渲染（内容非空且非报错页）', bodyA.length > 200 && !bodyA.includes('链接不完整'));
  ok('SB-06 交接会话身份正确（BSR-001 · 模拟队员 01）',
     meA && meA.id === 'BSR-001' && meA.name === '模拟队员 01',
     JSON.stringify(meA));
  ok('SB-07 不再出现「禁止保存网站数据」提示', !bodyA.includes('禁止保存'));

  // A8. 页内跳转（点底部 tab）仍正常 —— RAM 会话在本页生命周期内有效
  await pa.click('#tabs button:last-child');
  await pa.waitForTimeout(900);
  const mecA = await pa.evaluate(() => (document.querySelector('#vp') || document.body).innerText);
  ok('SB-08 页内切换到我的中心正常（RAM 会话有效）', mecA.includes('个人信息'), '');

  ok('SB-09 全禁环境零 JS 报错', errsA.length === 0, errsA.join(' | ').slice(0, 200));
  await ctxA.close();

  /* ============ B. 正常存储环境（防改坏主路径） ============ */
  const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const pb = await ctxB.newPage();
  await pb.goto(FILE_LOGIN, { waitUntil: 'load' });
  await pb.waitForSelector('#no', { timeout: 10000 });
  await pb.fill('#no', 'BSR-002');
  await pb.fill('#pw', 'bsr@2026');
  await pb.click('#submit');
  await pb.waitForURL(/index\.html/, { timeout: 15000 }).catch(() => {});
  await pb.waitForFunction(() => document.querySelectorAll('#tabs button').length >= 6, { timeout: 15000 }).catch(() => {});
  await pb.waitForTimeout(800);
  ok('SB-10 正常环境登录进工作台不受影响', /index\.html/.test(pb.url()), pb.url());
  const hashB = await pb.evaluate(() => location.hash);
  ok('SB-11 正常环境地址栏干净（无 me= 交接参数）', !/me=/.test(hashB), hashB);
  // 正常环境刷新仍保持登录（localStorage 落上了）
  await pb.reload({ waitUntil: 'load' });
  await pb.waitForFunction(() => document.querySelectorAll('#tabs button').length >= 6, { timeout: 15000 }).catch(() => {});
  const gateB = await pb.evaluate(() => document.documentElement.hasAttribute('data-gate'));
  ok('SB-12 正常环境刷新后仍保持登录', !gateB);
  await ctxB.close();

  await browser.close();
  console.log('\\n合计: ' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
