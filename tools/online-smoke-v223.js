#!/usr/bin/env node
/* 线上实测 v2.24：验证分享码在整条跳转链路上不丢 */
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
  try { await page.waitForURL(/login\.html/, { timeout: 20000 }); } catch (e) {}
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
  /* 等 tab 栏渲染完成（弱网下 3s 可能不够），最多再等 12s */
  await page.waitForFunction(() => document.querySelectorAll('#tabs button').length >= 6, { timeout: 12000 }).catch(() => {});
  await page.waitForTimeout(600);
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
  ok('ON-08 版本 v2.44', (await page.evaluate(() => document.documentElement.innerHTML)).includes('v2.44 内测'));

  // 3b. v2.20 我的中心一级 tab
  const tabN = await page.evaluate(() => document.querySelectorAll('#tabs button').length);
  const tabLast = await page.evaluate(() => { const s = document.querySelector('#tabs button:last-child span'); return s ? s.innerText : ''; });
  ok('ON-08b 底部 6 个 tab 且末位为我的中心', tabN === 6 && tabLast === '我的中心', tabN + ' / ' + tabLast);
  await page.click('#tabs button:last-child');
  await page.waitForTimeout(1200);
  const mecTxt = await page.evaluate(() => document.querySelector('#vp').innerText);
  ok('ON-08c 点 tab 进入我的中心（五板块齐全）',
     ['个人信息', '技能专长', '需求报告', '位置共享', '蓝伴伴'].every(k => mecTxt.includes(k)),
     ['个人信息', '技能专长', '需求报告', '位置共享', '蓝伴伴'].filter(k => !mecTxt.includes(k)).join(','));

  // 3b2. v2.22 技能标签联动 + 语音按钮
  await page.evaluate(() => { S.stack = []; S.tab = 'roster'; render(); });
  await page.waitForTimeout(600);
  ok('ON-08h 名册显示技能标签（≥10 行带 chips）',
     await page.evaluate(() => {
       const rows = [...document.querySelectorAll('[data-memd]')];
       return rows.length >= 12 && rows.filter(r => r.innerHTML.includes('#EAF2FE')).length >= 10;
     }));
  ok('ON-08i 按技能搜索命中（绳索救援 → 仅 V009）',
     await page.evaluate(() => {
       S.rq = '绳索救援'; render();
       const r = [...document.querySelectorAll('[data-memd]')];
       return r.length === 1 && r[0].getAttribute('data-memd') === 'V009';
     }));
  await page.evaluate(() => { S.rq = ''; S.stack = [{ n: 'lbb' }]; render(); });
  await page.waitForTimeout(600);
  ok('ON-08j 蓝伴伴发送旁有语音按钮（🎤 在发送左侧）', await page.evaluate(() => {
    const mic = document.querySelector('#lbbmic'), send = document.querySelector('[data-lbbsend]');
    return !!mic && !!send && mic.nextElementSibling === send;
  }));

  // 3c. v2.21 蓝伴伴 ⇄ 知识库联动
  await page.evaluate(() => { S.stack = [{ n: 'lbb' }]; render(); });
  await page.waitForTimeout(800);
  await page.fill('#lbbq', '怎么安慰失去亲人的群众');
  await page.click('[data-lbbsend]');
  await page.waitForTimeout(1600);
  ok('ON-08d 蓝伴伴回复引用徽标可点（data-psyd）',
     await page.evaluate(() => !!document.querySelector('#vp [data-psyd]')));
  await page.click('#vp [data-psyd]');
  await page.waitForTimeout(900);
  ok('ON-08e 点引用直达心理支持详情页', await page.evaluate(() => curView().n === 'psyD'),
     await page.evaluate(() => curView().n));
  ok('ON-08f 详情页可带题问蓝伴伴', await page.evaluate(() => !!document.querySelector('[data-lbbask]')));
  await page.click('[data-lbbask]');
  await page.waitForTimeout(900);
  ok('ON-08g 回到蓝伴伴且输入框已带入条目', await page.evaluate(() => {
    const i = document.querySelector('#lbbq');
    return curView().n === 'lbb' && i && i.value.indexOf('PSY-') >= 0;
  }), await page.evaluate(() => { const i = document.querySelector('#lbbq'); return i ? i.value.slice(0, 30) : 'NO-INPUT'; }));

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

  /* v2.22：应用户要求移除「无痕/隐私模式」模拟场景（ON-17/18），三通道存储兜底保留在产品内 */

  // 7. 手动兜底入口存在（自动跳转被环境拦住时的出口）
  const p3 = await ctx.newPage();
  await p3.goto(BASE + '/login.html?sharecode=' + SC, { waitUntil: 'load', timeout: 40000 });
  await p3.waitForTimeout(800);
  const man = await p3.evaluate(() => {
    const a = document.querySelector('#manualLink');
    return a ? a.getAttribute('href') : null;
  });
  ok('ON-19 登录页有手动进入兜底入口', !!man && man.includes('index.html'), String(man));
  await p3.close();

  /* v2.23：线上「存储全禁」场景 —— localStorage/sessionStorage/Cookie 全部抛错，
     登录必须仍能进入工作台（#me= 交接），不再出现「禁止保存网站数据」拦截 */
  const ctxSB = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctxSB.addInitScript(`(() => {
    const boom = () => { throw new Error('storage blocked'); };
    const S = window.Storage && Storage.prototype;
    if (S){ S.setItem = boom; S.removeItem = boom; S.getItem = boom; }
    try { Object.defineProperty(document, 'cookie', { configurable: true, get(){ return ''; }, set(){ throw new Error('cookie blocked'); } }); } catch(e){}
  })();`);
  const psb = await ctxSB.newPage();
  const errsSB = [];
  psb.on('pageerror', e => errsSB.push(e.message));
  await psb.goto(BASE + '/login.html?sharecode=' + SC, { waitUntil: 'load', timeout: 40000 });
  await psb.waitForSelector('#no', { timeout: 15000 });
  await psb.fill('#no', 'BSR-001');
  await psb.fill('#pw', 'bsr@2026');
  await psb.click('#submit');
  await psb.waitForURL(/\/index\.html/, { timeout: 30000 }).catch(() => {});
  await psb.waitForFunction(() => document.querySelectorAll('#tabs button').length >= 6, { timeout: 15000 }).catch(() => {});
  await psb.waitForTimeout(800);
  ok('ON-20 全禁存储：登录后仍进入工作台（#me= 交接生效）', /\/index\.html/.test(psb.url()), psb.url());
  const gateSB = await psb.evaluate(() => document.documentElement.hasAttribute('data-gate'));
  ok('ON-21 全禁存储：门禁放行', !gateSB);
  const hashSB = await psb.evaluate(() => location.hash);
  ok('ON-22 全禁存储：地址栏无 me= 交接残留', !/me=/.test(hashSB), hashSB);
  const meSB = await psb.evaluate(() => (window.readMe ? window.readMe() : null));
  ok('ON-23 全禁存储：交接会话身份正确（BSR-001）', !!meSB && String(meSB.id) === 'BSR-001', JSON.stringify(meSB));
  ok('ON-24 全禁存储：零 JS 错误', errsSB.length === 0, errsSB.slice(0, 2).join(' | '));
  await ctxSB.close();

  await browser.close();
  console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('脚本异常:', e.message); process.exit(1); });
