#!/usr/bin/env node
/* ============================================================
   分享码透传专项回归（v2.18）
   ------------------------------------------------------------
   线上托管是「分享链接」，服务器要求每个请求都带授权：
     · 首次带 ?sharecode=XXX 访问 → 200，同时下发会话 Cookie
     · 之后的同源请求靠 Cookie 放行
     · 既没分享码、也没 Cookie（比如跳转时把参数丢了）→ 403 打不开
   本脚本用本地服务器复刻这一套行为，验证三页互跳时参数有没有丢。

   用法：cd tools && node sharecode-sim.js
   ============================================================ */
const http = require('http');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', 'prototype');
const SC = 'TESTSC2026';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

const FORBID = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<title>链接不完整</title></head><body style="font-family:sans-serif;padding:60px;color:#333">
<h2>链接不完整</h2><p>请使用完整的分享链接打开（需要带 sharecode 参数）。</p></body></html>`;

const srv = http.createServer((req, res) => {
  const full = req.url || '/';
  const u = decodeURIComponent(full.split('?')[0]);
  const hasSC = new URLSearchParams(full.split('?')[1] || '').get('sharecode') === SC;
  const hasCookie = /(?:^|;\s*)sc=1(?:;|$)/.test(req.headers.cookie || '');

  if (u.startsWith('/api/')) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('not found'); }

  if (!hasSC && !hasCookie) {
    res.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(FORBID);
  }
  const headers = { 'Content-Type': MIME[path.extname(u || '')] || 'application/octet-stream', 'Cache-Control': 'no-store' };
  if (hasSC) headers['Set-Cookie'] = 'sc=1; Path=/; SameSite=Lax';

  let f = path.normalize(path.join(ROOT, u === '/' ? 'index.html' : u));
  if (!f.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (e, buf) => {
    if (e) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('404'); }
    res.writeHead(200, headers);
    res.end(buf);
  });
});

(async () => {
  await new Promise(r => srv.listen(8902, '127.0.0.1', r));
  const { chromium } = require('playwright-core');
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const B = 'http://127.0.0.1:8902';
  let pass = 0, fail = 0;
  const ok = (n, c, extra) => { c ? pass++ : fail++; console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (c ? '' : '   ← ' + (extra || ''))); };
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));

  console.log('—— 1. 复现线上拦截 ——');
  const r403 = await ctx.request.get(B + '/index.html');
  ok('SC-01 裸链接（无分享码）被 403 拦住', r403.status() === 403, String(r403.status()));

  console.log('—— 2. 带码进入：门禁跳登录页要保住参数 ——');
  await page.goto(B + '/index.html?sharecode=' + SC + '#me', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  console.log('  URL: ' + page.url());
  ok('SC-02 未登录被转到 login.html', /\/login\.html/.test(page.url()));
  ok('SC-03 跳转后仍带 sharecode', page.url().includes('sharecode=' + SC), page.url());
  ok('SC-04 回跳锚点 next 保留', page.url().includes('next=') && page.url().includes('%23me'), page.url());

  console.log('—— 3. 登录成功 → 工作台 ——');
  await page.fill('#no', 'BSR-001');
  await page.fill('#pw', 'bsr@2026');
  await page.click('#submit');
  await page.waitForTimeout(2600);
  console.log('  URL: ' + page.url());
  ok('SC-05 登录后回到 index.html', /\/index\.html/.test(page.url()), page.url());
  ok('SC-06 回跳地址仍带 sharecode', page.url().includes('sharecode=' + SC), page.url());
  ok('SC-07 回跳后锚点还原（落到我的中心）', page.url().includes('#me'), page.url());
  const rendered = await page.evaluate(() => {
    const b = document.body;
    return !document.documentElement.hasAttribute('data-gate') &&
      getComputedStyle(b).visibility !== 'hidden' && b.innerText.length > 200;
  });
  ok('SC-08 工作台真正渲染出来（非 403 白屏）', rendered);
  const verTxt = await page.evaluate(() => document.documentElement.innerHTML);
  ok('SC-09 版本号已是 v2.44', verTxt.includes('v2.44 内测'));

  console.log('—— 4. 工作台 → 管理后台 ——');
  await page.goto(B + '/index.html?sharecode=' + SC + '#me', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  const adminLink = await page.evaluate(() => {
    const el = document.querySelector('[data-link="admin.html"]');
    return !!el;
  });
  ok('SC-10 我的中心有「管理后台」入口', adminLink);
  if (adminLink) {
    await page.click('[data-link="admin.html"]');
    await page.waitForTimeout(1600);
    console.log('  URL: ' + page.url());
    ok('SC-11 跳管理后台仍带 sharecode', /admin\.html/.test(page.url()) && page.url().includes('sharecode=' + SC), page.url());
    const admVisible = await page.evaluate(() => document.body.innerText.length > 100);
    ok('SC-12 管理后台可见（非 403 页）', admVisible);
    ok('SC-13 管理后台不再显示 403 文案', !(await page.evaluate(() => document.body.innerText)).includes('链接不完整'));
  }

  console.log('—— 5. 管理后台 → 队员端 ——');
  const hrefs = await page.evaluate(() =>
    [...document.querySelectorAll('a[href$=".html"], a[href*=".html?"]')].map(a => a.getAttribute('href')));
  ok('SC-14 后台内所有 .html 链接已补分享码', hrefs.length > 0 && hrefs.every(h => h.includes('sharecode=')), JSON.stringify(hrefs));

  console.log('—— 6. 分享页 ——');
  await page.goto(B + '/index.html?sharecode=' + SC + '#share', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  const share = await page.evaluate(() => {
    const t = document.body.innerText;
    return { hasOld: t.includes('relief-material-workbench'), txt: t };
  });
  ok('SC-15 分享页不再出现旧 app 链接', !share.hasOld);
  const qrOk = await page.evaluate(() => {
    const img = [...document.querySelectorAll('img')].find(i => (i.getAttribute('src') || '').startsWith('data:image/png'));
    return img ? (img.complete && img.naturalWidth > 0) : null;
  });
  ok('SC-16 分享二维码（内嵌）可显示', qrOk === true, String(qrOk));

  ok('SC-17 全程零 JS 错误', errs.length === 0, errs.slice(0, 2).join(' | '));

  /* v2.22：应用户要求移除「无痕/隐私模式」模拟场景（SC-18~20）。
     产品内的三通道存储兜底（localStorage→sessionStorage→Cookie）保留，正常浏览器无感知。 */

  await browser.close();
  srv.close();
  console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('脚本异常:', e.message); process.exit(1); });
