#!/usr/bin/env node
/* 模拟静态托管（无 /api 后端）验证：深链打开 index.html → 门禁跳 login.html → 演示登录 → 回 index */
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
    if (e) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('404'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream' });
    res.end(buf);
  });
});

(async () => {
  await new Promise(r => srv.listen(8901, '127.0.0.1', r));
  const { chromium } = require('playwright-core');
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const page = await browser.newPage();
  const B = 'http://127.0.0.1:8901';
  let pass = 0, fail = 0;
  const ok = (n, c) => { c ? pass++ : fail++; console.log((c ? 'PASS' : 'FAIL') + '  ' + n); };

  // 1. 直接深链 index.html（无会话）→ 应被门禁转到 login.html
  await page.goto(B + '/index.html#me', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  ok('深链 index.html 被门禁跳到 login.html', page.url().includes('/login.html'));
  ok('next 参数保留锚点', page.url().includes('next=%23me') || page.url().includes('next=%23me'));

  // 2. 演示登录（服务端 404 → 回退 demoCheck）
  await page.fill('#no', 'BSR-001');
  await page.fill('#pw', 'bsr@2026');
  await page.click('#submit');
  await page.waitForTimeout(2500);
  console.log('  登录后 URL: ' + page.url());
  ok('登录成功回跳 index.html', /\/index\.html/.test(page.url()));
  ok('回跳后带原锚点 #me', page.url().includes('#me'));
  await page.waitForTimeout(1500);
  const vis = await page.evaluate(() => {
    const b = document.body;
    return !document.documentElement.hasAttribute('data-gate') && getComputedStyle(b).visibility !== 'hidden' && b.innerText.length > 200;
  });
  ok('工作台正常渲染（无门禁遮罩）', vis);

  // 3. admin.html 深链（无会话）→ 不白屏即可
  await page.goto(B + '/admin.html', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const adm = await page.evaluate(() => document.body && getComputedStyle(document.body).visibility !== 'hidden');
  ok('admin.html 静态托管下可见（本地演示回退）', adm);

  await browser.close();
  srv.close();
  console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
