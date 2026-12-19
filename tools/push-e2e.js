/* ============================================================
   指令下达与推送全栏端到端（真实服务端 8770，v2.43）
   ------------------------------------------------------------
   用法：node server/server.js（先起）→ cd tools && node push-e2e.js
   覆盖：新建→待审→通过/驳回→推送→角标→面板→直达→已读回写→
         改派/改标题截止提醒→全部已读→待审角标→零页面异常。
   ============================================================ */
const { chromium } = require('playwright-core');
const RUN = String(Date.now()).slice(-5);
const BASE = 'http://127.0.0.1:8770';
let pass = 0, fail = 0;
function ok(name, cond, detail){
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ⟵ ' + detail));
  cond ? pass++ : fail++;
}
(async () => {
  const b = await chromium.launch({ channel: 'msedge', headless: true });
  const errs = [];

  /* ===== A. 管理端登录 ===== */
  const ctxA = await b.newContext({ viewport: { width: 1280, height: 800 } });
  const a = await ctxA.newPage();
  a.on('pageerror', e => errs.push('admin:' + e.message));
  await a.goto(BASE + '/admin.html'); await a.waitForTimeout(500);
  ok('A1 管理端门禁提示服务端在线', /服务端在线/.test(await a.textContent('#gerr')), await a.textContent('#gerr'));
  await a.fill('#gpw', 'bsr@2026'); await a.click('#gbtn'); await a.waitForTimeout(1500);
  ok('A2 管理员登录进入（服务端模式）', await a.evaluate(() =>
    document.getElementById('app').classList.contains('on') && !!window.__SRV), '');
  await a.evaluate(() => go('task')); await a.waitForTimeout(300);

  /* ===== 0. 清场：驳回上一次运行遗留的待审任务 ===== */
  for (let i = 0; i < 10; i++){
    const q = await a.evaluate(() => TASK_Q.length);
    if (!q) break;
    await a.evaluate(() => { const el = document.querySelector('[data-act="qno"]'); if (el) el.click(); });
    await a.waitForTimeout(350);
  }

  const base0 = await a.evaluate(() => ({ tasks: TASKS.length, q: TASK_Q.length, notif: NOTIF.length }));

  /* ===== B. 新建任务 → 待审核（不进列表不推送） ===== */
  await a.click('[data-act="tnew"]'); await a.waitForTimeout(300);
  await a.fill('#f_nm', '推送全栏验证·新任务#' + RUN);
  await a.selectOption('#f_who', { index: 1 });
  await a.click('[data-act="tsaveNew"]'); await a.waitForTimeout(500);
  const q1 = await a.evaluate(() => ({ q: TASK_Q.length, tasks: TASKS.length, notif: NOTIF.length, top: TASK_Q[0] || null }));
  const tid = q1.top ? q1.top.id : '';
  ok('B1 新建任务进入待审核队列', q1.q === base0.q + 1 && !!tid, JSON.stringify(q1));
  ok('B2 待审任务不进任务列表', q1.tasks === base0.tasks, 'tasks=' + q1.tasks);
  ok('B3 待审期间不推送铃铛', q1.notif === base0.notif, 'notif=' + q1.notif);
  ok('B4 队列卡显示通过/驳回按钮', await a.evaluate(() =>
    !!document.querySelector('[data-act="qok"]') && !!document.querySelector('[data-act="qno"]')), '');
  ok('B5 侧栏任务角标显示待审数', await a.evaluate(() => {
    const el = document.querySelector('nav a[href="#task"] .n.warn');
    return !!el && +el.textContent >= 1;
  }), '');

  /* ===== C. 再建一条 → 驳回路径 ===== */
  await a.click('[data-act="tnew"]'); await a.waitForTimeout(300);
  const REJ = '推送全栏验证·应被驳回#' + RUN;
  await a.fill('#f_nm', REJ);
  await a.click('[data-act="tsaveNew"]'); await a.waitForTimeout(500);
  const q2 = await a.evaluate(() => ({ q: TASK_Q.length, tasks: TASKS.length, notif: NOTIF.length }));
  ok('C1 第二条进队列（' + q2.q + ' 条）', q2.q === base0.q + 2, JSON.stringify(q2));
  /* 按 qid 精确驳回「应被驳回」那条（队列按提交顺序，不能按按钮位置） */
  await a.evaluate(() => {
    const it = TASK_Q.find(x => x.nm.indexOf('应被驳回#') >= 0);
    const btn = document.querySelector('[data-act="qno"][data-arg="' + it.qid + '"]');
    btn.click();
  }); await a.waitForTimeout(400);
  const q3 = await a.evaluate((rej) => ({ q: TASK_Q.length, tasks: TASKS.length, notif: NOTIF.length,
    gone: !TASKS.some(t => t.nm === rej) }), REJ);
  ok('C2 驳回后队列-1 且任务不落库', q3.q === base0.q + 1 && q3.gone && q3.tasks === base0.tasks, JSON.stringify(q3));
  ok('C3 驳回不推送铃铛', q3.notif === base0.notif, 'notif=' + q3.notif);

  /* ===== D. 审核通过 → 进列表 + 推送 ===== */
  await a.evaluate(() => { document.querySelector('[data-act="qok"]').click(); }); await a.waitForTimeout(500);
  const d1 = await a.evaluate((tid) => ({ q: TASK_Q.length, tasks: TASKS.length, notif: NOTIF.length,
    in: TASKS.some(t => t.id === tid),
    top: NOTIF[0] || null, badgeClear: !document.querySelector('nav a[href="#task"] .n.warn') }), tid);
  ok('D1 通过后任务进入列表', d1.in && d1.tasks === base0.tasks + 1, JSON.stringify(d1));
  ok('D2 通过后队列清空且角标消失', d1.q === base0.q && d1.badgeClear, 'q=' + d1.q);
  ok('D3 通过后铃铛推送 +1 且指向新任务', d1.notif === base0.notif + 1 && d1.top && d1.top.tid === tid, JSON.stringify(d1.top));

  /* ===== E. 改派提醒 + 改标题/截止提醒 ===== */
  await a.click('[data-act="tedit"][data-arg="' + tid + '"]'); await a.waitForTimeout(300);
  await a.selectOption('#f_who', { index: 2 });
  await a.click('[data-act="tsave"][data-arg="' + tid + '"]'); await a.waitForTimeout(700);
  const e1 = await a.evaluate(() => ({ n: NOTIF.length, top: NOTIF[0] || null }));
  ok('E1 改派产生更新提醒', e1.n === base0.notif + 2 && e1.top && e1.top.tid === tid, JSON.stringify(e1.top));
  await a.click('[data-act="tedit"][data-arg="' + tid + '"]'); await a.waitForTimeout(300);
  await a.fill('#f_nm', '推送全栏验证·改标题');
  await a.fill('#f_due', '2026-11-08');
  await a.click('[data-act="tsave"][data-arg="' + tid + '"]'); await a.waitForTimeout(700);
  const e2 = await a.evaluate(() => ({ n: NOTIF.length, top: NOTIF[0] || null }));
  ok('E2 改标题/截止产生更新提醒', e2.n === base0.notif + 3 && e2.top && e2.top.tid === tid, JSON.stringify(e2.top));

  /* ===== F. 队员端：角标 / 面板 / 直达 / 已读 ===== */
  const ctxM = await b.newContext({ viewport: { width: 390, height: 844 } });
  const m = await ctxM.newPage();
  m.on('pageerror', e => errs.push('member:' + e.message));
  await m.goto(BASE + '/index.html'); await m.waitForTimeout(700);
  await m.fill('#no', 'BSR-002'); await m.fill('#pw', 'bsr@2026'); await m.click('#submit'); await m.waitForTimeout(2500);
  const f1 = await m.evaluate(() => ({ n: NOTIF.length, unread: NOTIF.filter(x => !x.read).length, badge: (() => {
      const el = document.querySelector('[data-notifopen] .nbd'); return el ? el.textContent : ''; })() }));
  ok('F1 队员端铃铛收到 ≥3 条（含新任务+2 更新）', f1.n >= base0.notif + 3, JSON.stringify(f1));
  ok('F2 未读角标与未读条目数一致', +f1.badge === f1.unread, 'badge=' + f1.badge + ' unread=' + f1.unread);
  await m.click('[data-notifopen]'); await m.waitForTimeout(600);
  const f3 = await m.evaluate(() => ({ rows: document.querySelectorAll('#sheet .nrow').length,
    kinds: [...document.querySelectorAll('#sheet .nrow .nkd, #sheet .nrow span')].length > 0 }));
  ok('F3 通知面板条目齐全（' + f3.rows + ' 条）', f3.rows >= 3, 'rows=' + f3.rows);
  await m.evaluate(() => { const el = document.querySelector('#sheet [data-notifgo]'); if (el) el.click(); }); await m.waitForTimeout(500);
  const f4 = await m.evaluate(() => ({ view: S.stack.length ? S.stack[S.stack.length - 1].n : S.tab,
    unread: NOTIF.filter(x => !x.read).length }));
  ok('F4 点击未读条目直达任务详情', f4.view === 'taskD', 'view=' + f4.view);
  ok('F5 点击后该条已读（剩余未读 ' + f4.unread + '）', f4.unread === f1.unread - 1, '');
  await m.evaluate(() => { S.stack = []; S.tab = 'home'; render(); closeSheet && closeSheet(); }); await m.waitForTimeout(400);
  await m.click('[data-notifopen]'); await m.waitForTimeout(400);
  await m.evaluate(() => { const el = document.querySelector('[data-notifread]'); if (el) el.click(); }); await m.waitForTimeout(600);
  ok('F6 全部已读后角标清零', await m.evaluate(() =>
    NOTIF.every(x => x.read) && !(document.querySelector('[data-notifopen] .nbd') && document.querySelector('[data-notifopen] .nbd').textContent)), '');
  await m.evaluate(() => { closeSheet && closeSheet(); });

  /* ===== G. 已读状态回写管理端（轮询 ≤ 22s） ===== */
  let g1 = null;
  for (let i = 0; i < 12; i++){
    await a.waitForTimeout(2000);
    g1 = await a.evaluate((tid) => {
      const row = NOTIF.find(x => x.tid === tid);
      const unread = NOTIF.filter(x => !x.read).length;
      return { read: row ? row.read : null, unread: unread };
    }, tid);
    if (g1.unread === 0) break;
  }
  ok('G1 队员端已读状态回写管理端', g1 && g1.unread === 0, JSON.stringify(g1));

  /* ===== H. 零页面异常 ===== */
  const realErrs = errs.filter(e => !/404|Failed to load resource/.test(e));
  ok('Z1 全程零页面异常', realErrs.length === 0, realErrs.join(' | '));

  console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('脚本异常:', e.message); process.exit(2); });
