#!/usr/bin/env node
/* 登录跳转诊断：多种真实场景跑一遍，定位「登录后跳不过去」的具体类型 */
const { chromium, devices } = require('playwright-core');
const BASE = 'https://bsr-workbench.app.workbuddy.host';
const SC = '6OQZJAGSBO';
const LINK = BASE + '/?sharecode=' + SC;

const UA_WX = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.44(0x18002c2f) NetType/WIFI Language/zh_CN';

async function run(browser, name, opts, prep) {
  const ctx = await browser.newContext({ ...devices['iPhone 12'], ...opts });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  const log = [];
  try {
    if (prep) await prep(page);
    await page.goto(LINK, { waitUntil: 'load', timeout: 45000 });
    await page.waitForTimeout(2200);
    log.push('进入后: ' + page.url().replace(BASE, ''));
    const hasForm = await page.evaluate(() => !!document.querySelector('#no')
      && getComputedStyle(document.querySelector('#no')).display !== 'none');
    if (!hasForm) { log.push('!! 没看到登录表单'); }
    else {
      await page.fill('#no', 'BSR-001');
      await page.fill('#pw', 'bsr@2026');
      await page.click('#submit');
      await page.waitForURL(/index\.html/, { timeout: 12000 }).catch(() => {});
      await page.waitForTimeout(2600);
      log.push('登录后: ' + page.url().replace(BASE, ''));
      const st = await page.evaluate(() => ({
        gate: document.documentElement.getAttribute('data-gate'),
        isLogin: location.pathname.includes('login'),
        len: document.body ? document.body.innerText.length : 0,
        done: !!document.querySelector('#done.show'),
        ls: (function () { try { return !!localStorage.getItem('bsr_member'); } catch (e) { return 'ERR'; } })(),
        ss: (function () { try { return !!sessionStorage.getItem('bsr_member'); } catch (e) { return 'ERR'; } })(),
        ck: /bsr_me=/.test(document.cookie)
      }));
      log.push('状态: ' + JSON.stringify(st));
    }
  } catch (e) {
    log.push('异常: ' + e.message.split('\n')[0]);
  }
  console.log('\n=== ' + name + ' ===');
  log.forEach(l => console.log('  ' + l));
  if (errs.length) console.log('  JS错误: ' + errs.slice(0, 2).join(' | '));
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });

  await run(browser, 'A 普通手机浏览器（Safari UA）', {});

  await run(browser, 'C 微信内置浏览器 UA', { userAgent: UA_WX });

  await run(browser, 'D 直接打开登录页（无 next）', {}, async (page) => {
    await page.addInitScript(() => { window.__D = 1; });
  });

  await run(browser, 'B 禁用本地存储（隐私模式模拟）', {}, async (page) => {
    await page.addInitScript(() => {
      const boom = () => { throw new DOMException('denied', 'SecurityError'); };
      try { Object.defineProperty(window, 'localStorage', { get: boom }); } catch (e) {}
      try { Object.defineProperty(window, 'sessionStorage', { get: boom }); } catch (e) {}
    });
  });

  await browser.close();
})();
