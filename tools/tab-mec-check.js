#!/usr/bin/env node
/* v2.20 专项：底部 tab 是否有「我的中心」一级入口，能点进去、内容齐全、不溢出、不报错 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', 'prototype');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

const srv = http.createServer((req, res) => {
  const u = decodeURIComponent((req.url || '/').split('?')[0]);
  if (u.startsWith('/api/')) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('not found'); }
  let f = path.normalize(path.join(ROOT, u === '/' ? 'index.html' : u));
  if (!f.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (e, buf) => {
    if (e) { res.writeHead(404); return res.end('404'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream' });
    res.end(buf);
  });
});

(async () => {
  await new Promise(r => srv.listen(8903, '127.0.0.1', r));
  const { chromium } = require('playwright-core');
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  const B = 'http://127.0.0.1:8903';
  let pass = 0, fail = 0;
  const ok = (n, c, d) => { c ? pass++ : fail++; console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (c ? '' : '   ' + (d || ''))); };

  await page.addInitScript(() => {
    localStorage.setItem('bsr_member', JSON.stringify({ id: 'BSR-001', name: '周明', role: '队务', train: '水域救援', at: Date.now() }));
  });
  await page.goto(B + '/index.html#home', { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);

  // 1 tab 存在
  const tabs = await page.locator('#tabs button').count();
  ok('TAB-01 底部 tab 共 6 个', tabs === 6, '实际 ' + tabs);
  const labels = await page.locator('#tabs button span').allInnerTexts();
  ok('TAB-02 含「我的中心」且在末位', labels[labels.length - 1] === '我的中心', JSON.stringify(labels));

  // 2 无横向溢出 / 文字不换行
  const layout = await page.evaluate(() => {
    const bar = document.querySelector('#tabs');
    const btns = [...bar.querySelectorAll('button')];
    return {
      overflow: bar.scrollWidth - bar.clientWidth,
      rows: new Set(btns.map(b => Math.round(b.getBoundingClientRect().top))).size,
      widths: btns.map(b => Math.round(b.getBoundingClientRect().width))
    };
  });
  ok('TAB-03 tab 条无横向溢出', layout.overflow <= 0, 'overflow=' + layout.overflow);
  ok('TAB-04 六个 tab 同一行', layout.rows === 1, 'rows=' + layout.rows);

  // 3 点击进入我的中心
  await page.click('#tabs button:last-child');
  await page.waitForTimeout(600);
  ok('MC-20 点 tab 后进入我的中心', await page.evaluate(() => S.tab === 'meC' && location.hash === '#meC'), await page.evaluate(() => location.hash));
  const txt = await page.evaluate(() => document.querySelector('#vp').innerText);
  const need = ['个人信息', '技能专长', '需求报告', '位置共享', '蓝伴伴'];
  const miss = need.filter(k => txt.indexOf(k) < 0);
  ok('MC-21 五个板块齐全（个人信息/技能专长/需求报告/位置共享/蓝伴伴）', miss.length === 0, '缺 ' + miss.join(','));
  ok('MC-22 页面标题为我的中心', (await page.evaluate(() => document.querySelector('#nav .tt').innerText)).indexOf('我的中心') >= 0);

  // 4 蓝伴伴可进、可返回
  await page.click('[data-go="lbb"]');
  await page.waitForTimeout(500);
  ok('MC-23 我的中心可进入蓝伴伴', (await page.evaluate(() => curView().n)) === 'lbb', await page.evaluate(() => curView().n));
  await page.click('.nav .bk');
  await page.waitForTimeout(400);
  ok('MC-24 蓝伴伴返回落回我的中心', (await page.evaluate(() => curView().n)) === 'meC', await page.evaluate(() => curView().n));

  // 5 刷新（深链 #meC）仍然停在我的中心
  await page.goto(B + '/index.html#meC', { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  ok('MC-25 深链 #meC 直达我的中心', (await page.evaluate(() => S.tab)) === 'meC', await page.evaluate(() => S.tab));
  ok('MC-26 我的中心 tab 高亮', await page.evaluate(() => {
    const on = document.querySelector('#tabs button.on span');
    return on && on.innerText === '我的中心';
  }), await page.evaluate(() => (document.querySelector('#tabs button.on span') || {}).innerText));

  // 6 账号区：切换队员 / 退出登录 可见
  const acc = await page.evaluate(() => {
    const t = document.querySelector('#vp').innerText;
    return { sw: t.indexOf('切换队员') >= 0, ex: t.indexOf('退出登录') >= 0 };
  });
  ok('MC-27 底部账号区有切换队员与退出登录', acc.sw && acc.ex, JSON.stringify(acc));

  // 7 无横向溢出、无 JS 错误
  const ovf = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  ok('MC-28 390px 无横向溢出', ovf <= 0, 'ovf=' + ovf);
  ok('MC-29 零 JS 错误', errs.length === 0, errs.slice(0, 2).join(' | '));

  await page.screenshot({ path: path.join(__dirname, 'shots', 'v220-mec-tab.png') });
  await browser.close();
  srv.close();
  console.log('\n合计 ' + (pass + fail) + ' 项 · 通过 ' + pass + ' · 失败 ' + fail);
  process.exit(fail ? 1 : 0);
})();
