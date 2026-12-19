#!/usr/bin/env node
/* 线上实测 v2.18：验证分享码在整条跳转链路上不丢 */
const { chromium } = require('playwright-core');
const BASE = 'https://bsr-workbench.app.workbuddy.host';
const SC = '6OQZJAGSBO';
const LINK = BASE + '/?sharecode=' + SC;

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  let pass = 0, fail = 0;
  const ok = (n, c, extra) => { c ? pass++ : fail++; console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (c ? '' : '   ← ' + (extra || ''))); };
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));

  // 1. 裸链接应被服务器拦
  const r = await ctx.request.get(BASE + '/index.html');
  ok('ON-01 裸链接被 403 拦住（说明必须带分享码）', r.status() === 403, String(r.status()));

  // 2. 打开完整分享链接 → 门禁跳登录页
  await page.goto(LINK, { waitUntil: 'load', timeout: 40000 });
  await page.waitForTimeout(2500);
  console.log('  URL: ' + page.url());
  ok('ON-02 未登录被转到登录页', /login\.html/.test(page.url()), page.url());
  ok('ON-03 跳转后分享码仍在', page.url().includes('sharecode=' + SC), page.url());

  // 3. 登录
  await page.waitForSelector('#no', { timeout: 15000 });
  await page.fill('#no', 'BSR-001');
  await page.fill('#pw', 'bsr@2026');
  await page.click('#submit');
  await page.waitForURL(/\/index\.html/, { timeout: 30000 }).catch(() => {});
  await page.waitForLoadState('load').catch(() => {});
  await page.waitForTimeout(3000);
  console.log('  URL: ' + page.url());
  ok('ON-04 登录后进入工作台', /\/index\.html/.test(page.url()), page.url());
  ok('ON-05 回跳地址带分享码', page.url().includes('sharecode=' + SC), page.url());
  const txt = await page.evaluate(() => (document.body ? document.body.innerText : ''));
  const shown = await page.evaluate(() => {
    const b = document.body;
    return !!b && !document.documentElement.hasAttribute('data-gate') && getComputedStyle(b).visibility !== 'hidden';
  });
  ok('ON-06 工作台真的渲染出来（不是 403 页）', shown && txt.length > 200);
  ok('ON-07 内容是工作台而非「链接不完整」', !txt.includes('链接不完整'));
  ok('ON-08 版本 v2.18', (await page.evaluate(() => document.documentElement.innerHTML)).includes('v2.19 内测'));

  // 4. 工作台 → 管理后台
  await page.goto(LINK + '#me', { waitUntil: 'load', timeout: 40000 });
  await page.waitForTimeout(2200);
  const hasAdmin = await page.evaluate(() => !!document.querySelector('[data-link="admin.html"]'));
  ok('ON-09 我的中心有管理后台入口', hasAdmin);
  if (hasAdmin) {
    await page.click('[data-link="admin.html"]');
    await page.waitForTimeout(2600);
    console.log('  URL: ' + page.url());
    ok('ON-10 跳后台仍带分享码', /admin\.html/.test(page.url()) && page.url().includes('sharecode=' + SC), page.url());
    const at = await page.evaluate(() => document.body.innerText);
    ok('ON-11 后台可见、非 403', at.length > 100 && !at.includes('链接不完整'));
    const hrefs = await page.evaluate(() =>
      [...document.querySelectorAll('a[href$=".html"], a[href*=".html?"]')].map(a => a.getAttribute('href')));
    ok('ON-12 后台内 .html 链接都带分享码', hrefs.length > 0 && hrefs.every(h => h.includes('sharecode=')), JSON.stringify(hrefs));
  }

  // 5. 分享页
  await page.goto(LINK + '#share', { waitUntil: 'load', timeout: 40000 });
  await page.waitForFunction(() => document.body && document.body.innerText.includes('链接与口令'), { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(1200);
  const sh = await page.evaluate(() => document.body.innerText);
  ok('ON-13 分享页无旧 app 链接', !sh.includes('relief-material-workbench'));
  ok('ON-14 分享页显示当前分享码', sh.includes(SC), '');
  const logoOk = await page.evaluate(() => {
    const i = [...document.querySelectorAll('img')].find(x => (x.getAttribute('src') || '').startsWith('data:image/png'));
    return i ? (i.complete && i.naturalWidth > 0) : null;
  });
  ok('ON-15 二维码（内嵌）正常显示', logoOk === true, String(logoOk));

  ok('ON-16 全程零 JS 错误', errs.length === 0, errs.slice(0, 2).join(' | '));

  await browser.close();
  console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('脚本异常:', e.message); process.exit(1); });
