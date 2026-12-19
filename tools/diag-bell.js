/* v2.42 目检：后台口号/logo + 任务发布铃铛推送链路（8765 静态同源） */
const { chromium } = require('playwright-core');
const path = require('path');
const { pathToFileURL } = require('url');
const B = 'http://127.0.0.1:8765';

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  let pass = 0, fail = 0;
  const ok = (name, cond) => { cond ? pass++ : fail++; console.log((cond ? 'PASS ' : 'FAIL ') + name); };

  /* ---- 1. 后台门禁：口号 + LOGO ---- */
  const a = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 })).newPage();
  await a.goto(B + '/admin.html', { waitUntil: 'load' });
  await a.waitForTimeout(500);
  await a.screenshot({ path: 'shot-gate.png' });
  const gate = await a.evaluate(() => {
    const s = document.querySelector('.gate-slogan');
    const fs = s ? getComputedStyle(s).fontSize : '';
    const lg = document.querySelector('.gate-logo');
    return { fs, lgW: lg ? getComputedStyle(lg).width : '', hasEn: !!document.querySelector('.gate-slogan em'),
      txt: s ? s.textContent : '' };
  });
  ok('口号字号 ≥ 20px（现 ' + gate.fs + '）', parseFloat(gate.fs) >= 20);
  ok('门禁 LOGO 已放大 ≥ 72px（现 ' + gate.lgW + '）', parseFloat(gate.lgW) >= 72);
  ok('口号含英文副行', gate.hasEn);
  ok('口号已统一为「蓝伴同行~共赴山海」', gate.txt.indexOf('蓝伴同行~共赴山海') >= 0 && gate.txt.indexOf('蓝心同行') < 0);

  /* ---- 2. 侧栏 LOGO ---- */
  await a.evaluate(() => {
    document.getElementById('gate').style.display = 'none';
    document.getElementById('app').classList.add('on');
    if (typeof render === 'function') render();
  });
  await a.waitForTimeout(400);
  await a.screenshot({ path: 'shot-admin-side.png' });
  const side = await a.evaluate(() => {
    const img = document.querySelector('.side .brand img');
    return { has: !!img, vis: img ? img.getBoundingClientRect().width > 0 : false };
  });
  ok('侧栏品牌区含蓝天救援 LOGO', side.has && side.vis);

  /* ---- 3. 发布任务 → 待审核 → 通过 → NOTIF 推送（v2.43 审核流） ---- */
  await a.evaluate(() => { A.view = 'task'; render(); });
  await a.waitForTimeout(300);
  const before = await a.evaluate(() => ({ tasks: TASKS.length, q: TASK_Q.length, notif: NOTIF.length }));
  await a.click('[data-act="tnew"]');
  await a.waitForTimeout(300);
  await a.fill('#f_nm', '演练装备装车复核');
  await a.selectOption('#f_who', { index: 1 });
  await a.click('[data-act="tsaveNew"]');
  await a.waitForTimeout(400);
  const queued = await a.evaluate(() => ({
    q: TASK_Q.length, tasks: TASKS.length, notif: NOTIF.length,
    top: TASK_Q[0] || null, card: !!document.querySelector('[data-act="qok"]'),
    badge: !!document.querySelector('nav a[href="#task"] .n.warn')
  }));
  ok('新建任务进审核队列（' + queued.q + ' 条）', queued.q === before.q + 1);
  ok('待审任务不进 TASKS（' + queued.tasks + ' = 原 ' + before.tasks + '）', queued.tasks === before.tasks);
  ok('待审期间不推铃铛', queued.notif === before.notif);
  ok('任务页出现审核卡与通过按钮', queued.card);
  ok('侧栏任务管理亮待审角标', queued.badge);

  await a.click('[data-act="qok"]');
  await a.waitForTimeout(400);
  const approved = await a.evaluate(() => ({
    q: TASK_Q.length, tasks: TASKS.length, notif: NOTIF.length,
    top: NOTIF[0] || null, inTable: document.body.innerText.indexOf('演练装备装车复核') >= 0
  }));
  ok('审核通过后任务进入 TASKS', approved.tasks === before.tasks + 1);
  ok('审核通过后推送铃铛提醒', approved.notif === before.notif + 1);
  ok('推送内容为新任务', approved.top && approved.top.kind === 'new' && approved.top.nm === '演练装备装车复核');
  ok('任务出现在任务列表', approved.inTable);

  /* ---- 3b. 驳回流程 ---- */
  await a.click('[data-act="tnew"]');
  await a.waitForTimeout(300);
  await a.fill('#f_nm', '不该出现的任务');
  await a.click('[data-act="tsaveNew"]');
  await a.waitForTimeout(300);
  await a.click('[data-act="qno"]');
  await a.waitForTimeout(300);
  const rejected = await a.evaluate(() => ({
    q: TASK_Q.length, has: TASKS.some(t => t.nm === '不该出现的任务'),
    notif: NOTIF.some(n => n.nm === '不该出现的任务')
  }));
  ok('驳回后队列清空且不进任务表、不推送', rejected.q === 0 && !rejected.has && !rejected.notif);

  /* ---- 4. 队员端：同一 context 新开页（与 admin 共享 localStorage，模拟同一浏览器） ---- */
  await a.evaluate(() => localStorage.setItem('bsr_member', JSON.stringify({ id: 'BSR-001', name: '模拟队员 01', role: '队务', train: '知识检索', at: Date.now() })));
  const p = await a.context().newPage();
  await p.goto(B + '/index.html', { waitUntil: 'load' });
  await p.waitForTimeout(1500);
  const vis = await p.evaluate(() => ({
    all: TASKS.length,
    hasNew: TASKS.some(t => t.nm === '演练装备装车复核'),
    noQ: typeof TASK_Q === 'undefined',
    notifTids: NOTIF.every(n => TASKS.some(t => t.id === n.tid))
  }));
  ok('审核通过的任务已抵达队员端', vis.hasNew);
  ok('队员端无审核队列暴露', vis.noQ);
  ok('铃铛里的每条提醒对应队员端可见任务', vis.notifTids);
  const bell = await p.evaluate(() => {
    const b = document.querySelector('[data-notifopen]');
    return { has: !!b, badge: b && b.querySelector('.nbd') ? b.querySelector('.nbd').textContent : '' };
  });
  ok('顶栏有铃铛按钮', bell.has);
  ok('未读角标显示（现 ' + bell.badge + '）', bell.badge !== '');
  await p.screenshot({ path: 'shot-bell-nav.png' });

  await p.click('[data-notifopen]');
  await p.waitForTimeout(500);
  await p.screenshot({ path: 'shot-bell-sheet.png' });
  const sheet = await p.evaluate(() => ({
    title: document.querySelector('#sheet .sh b') ? document.querySelector('#sheet .sh b').textContent : '',
    rows: document.querySelectorAll('#sheet .nrow').length,
    unread: document.querySelectorAll('#sheet .nrow.unread').length
  }));
  ok('通知面板打开且标题含「团队通知」', /团队通知/.test(sheet.title));
  ok('面板条目 ≥ 1 且为后台推送（现 ' + sheet.rows + '）', sheet.rows >= 1);
  ok('含未读条目（现 ' + sheet.unread + '）', sheet.unread >= 1);

  await p.click('#sheet .nrow.unread');
  await p.waitForTimeout(500);
  const jumped = await p.evaluate((u0) => ({
    view: S.stack.length ? S.stack[S.stack.length - 1].n : S.tab,
    unread: NOTIF.filter(n => !n.read).length
  }), sheet.unread);
  ok('点击未读条目跳到任务详情', jumped.view === 'taskD');
  ok('点击后该条已读（剩余未读 ' + jumped.unread + '）', jumped.unread === sheet.unread - 1);

  /* ---- 5. 全部已读 → 角标消失 ---- */
  await p.evaluate(() => { document.querySelector('[data-notifopen]').click(); });
  await p.waitForTimeout(400);
  const rest = await p.evaluate(() => NOTIF.filter(n => !n.read).length);
  if (rest > 0){
    await p.click('[data-notifread]');
    await p.waitForTimeout(400);
  }
  await p.evaluate(() => closeSheet());
  await p.waitForTimeout(400);
  const badge2 = await p.evaluate(() => {
    const b = document.querySelector('[data-notifopen]');
    return b && b.querySelector('.nbd') ? b.querySelector('.nbd').textContent : '';
  });
  ok('全部已读后角标消失', badge2 === '');

  console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
  await browser.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(2); });
