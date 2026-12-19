/* ============================================================
   真实内测端到端测试（队员端 ↔ 服务端 ↔ 管理端，17 项）
   ------------------------------------------------------------
   用法：
     node server/server.js                  （先起内测服务端）
     cd tools && npm i playwright-core
     node beta-e2e.js
   覆盖：深链回跳 / 首次落库 / 双端数据共享 / 20s 轮询同步 /
         退出销毁会话 / 登录限流 429 / 审计留痕 / 零页面异常。
   ============================================================ */
const { chromium } = require('playwright-core');
const BASE = 'http://127.0.0.1:8770';
let fails = 0;
function ok(name, cond, detail){
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ⟵ ' + detail));
  if (!cond) fails++;
}
(async()=>{
  const b = await chromium.launch({ channel:'msedge', headless:true });
  const errsAll = [];

  /* ========== 1. 队员端：登录 → 首次落库 → 改数据 → 落库 ========== */
  const ctxM = await b.newContext({ viewport:{ width:390, height:844 } });
  const pm = await ctxM.newPage();
  pm.on('pageerror', e => errsAll.push('member:' + e.message));
  await pm.goto(BASE + '/index.html#taskD/K03');   // 深链
  await pm.waitForTimeout(600);
  ok('M1 未登录深链回登录页并带 next', /login\.html\?next=%23taskD%2FK03/.test(pm.url()), pm.url());
  await pm.fill('#no', 'BSR-001'); await pm.fill('#pw', 'bsr@2026'); await pm.click('#submit'); await pm.waitForTimeout(1600);
  ok('M2 登录后按深链回到工作台', /index\.html#taskD\/K03/.test(pm.url()), pm.url());
  let toastTxt = '';
  for (let i = 0; i < 10; i++){
    toastTxt = await pm.textContent('#toast');
    if (/落库|恢复/.test(toastTxt)) break;
    await pm.waitForTimeout(300);
  }
  ok('M3 首次连接提示落库', /落库|恢复/.test(toastTxt), toastTxt);
  const n0 = await pm.evaluate(() => TASKS.length);
  ok('M4 样例任务已加载 8 条', n0 === 8, 'n=' + n0);
  // 改任务 → 900ms 防抖后落库
  await pm.click('[data-taskedit]'); await pm.waitForTimeout(200);
  await pm.fill('#f_nm', '收集课前案例（内测改）');
  await pm.click('[data-savetask]'); await pm.waitForTimeout(1600);

  /* ========== 2. 服务端持久化：新 context 直接读 API ========== */
  {
    const ctx2 = await b.newContext();
    const p2 = await ctx2.newPage();
    await p2.goto(BASE + '/login.html'); await p2.waitForTimeout(200);
    await p2.fill('#no', 'BSR-001'); await p2.fill('#pw', 'bsr@2026'); await p2.click('#submit'); await p2.waitForTimeout(1500);
    await p2.waitForTimeout(1800);   // 等首次落库/恢复
    const nm = await p2.evaluate(() => (TASKS.filter(t => t.id === 'K03')[0] || {}).nm);
    ok('P1 第二名队员看到 K03 的新标题（服务端共享）', nm === '收集课前案例（内测改）', nm);
    await ctx2.close();
  }

  /* ========== 3. 管理端：登录 → 看到同一份数据 → 指派 K05 → 队员端收到 ========== */
  const ctxA = await b.newContext({ viewport:{ width:1200, height:800 } });
  const pa = await ctxA.newPage();
  pa.on('pageerror', e => errsAll.push('admin:' + e.message));
  await pa.goto(BASE + '/admin.html'); await pa.waitForTimeout(400);
  ok('A1 管理端门禁在线提示', /服务端在线/.test(await pa.textContent('#gerr')), await pa.textContent('#gerr'));
  await pa.fill('#gpw', 'bsr@2026'); await pa.click('#gbtn'); await pa.waitForTimeout(1200);
  ok('A2 管理员登录进入', await pa.evaluate(() => document.getElementById('app').classList.contains('on')), '');
  ok('A3 管理端看到 K03 新标题', await pa.evaluate(() => (TASKS.filter(t => t.id === 'K03')[0] || {}).nm) === '收集课前案例（内测改）', '');
  await pa.evaluate(() => go('task')); await pa.waitForTimeout(200);
  await pa.click('[data-act="tedit"][data-arg="K05"]'); await pa.waitForTimeout(200);
  await pa.selectOption('#f_who', '模拟队员 07');
  await pa.fill('#f_due', '2026-11-05');
  await pa.click('[data-act="tsave"][data-arg="K05"]'); await pa.waitForTimeout(1600);
  ok('A4 K05 指派落库', await pa.evaluate(() => (TASKS.filter(t => t.id === 'K05')[0] || {}).who) === '模拟队员 07', '');

  /* ========== 4. 队员端轮询拉到管理端变更 ========== */
  await pm.waitForTimeout(21000);   // 等 20s 轮询
  const k05 = await pm.evaluate(() => TASKS.filter(t => t.id === 'K05')[0]);
  ok('M5 队员端 20s 内收到 K05 指派', k05 && k05.who === '模拟队员 07', JSON.stringify(k05));

  /* ========== 5. 退出登录：服务端会话销毁 ========== */
  {
    const before = await pm.evaluate(() => !!document.querySelector('#vp'));
    ok('M6 退出前页面在', before, '');
  }
  await pm.evaluate(() => { S.stack = []; S.tab = 'me'; render(); });
  await pm.waitForTimeout(250);
  await pm.evaluate(() => { document.querySelector('#vp').scrollTop = 99999; });
  await pm.click('[data-swmem]'); await pm.waitForTimeout(250);
  // 退出弹层有确认按钮
  const btns = await pm.evaluate(() => [...document.querySelectorAll('#sheet button')].map(x => x.textContent));
  const goBtn = btns.findIndex(t => /退出|确认/.test(t));
  if (goBtn >= 0){ await pm.click('#sheet button:nth-of-type(' + (goBtn + 1) + ')').catch(async () => {
    await pm.evaluate(() => { [...document.querySelectorAll('#sheet button')].find(b => /退出|确认/.test(b.textContent)).click(); });
  }); }
  await pm.waitForTimeout(900);
  const me = await ctxM.request.get(BASE + '/api/me');
  ok('M7 退出后服务端会话失效', me.status() === 401, 'status=' + me.status());

  /* ========== 6. 登录限流：连错 5 次锁 15 分钟 ========== */
  {
    const ctx3 = await b.newContext();
    const p3 = await ctx3.newPage();
    let last = 0;
    for (let i = 0; i < 6; i++){
      const r = await ctx3.request.post(BASE + '/api/login', { data: { id: 'BSR-003', pw: 'bad' + i } });
      last = r.status();
    }
    ok('S1 连错 5 次后第 6 次被锁 429', last === 429, 'last=' + last);
    const okr = await ctx3.request.post(BASE + '/api/login', { data: { id: 'BSR-003', pw: 'bsr@2026' } });
    ok('S2 锁定期正确口令也拒绝', okr.status() === 429, 'status=' + okr.status());
    await ctx3.close();
  }

  /* ========== 7. 管理端退出后门禁回填 ========== */
  await pa.evaluate(() => go('dash')); await pa.waitForTimeout(150);
  // 找退出按钮
  await pa.click('[data-act="logout"]');
  await pa.waitForTimeout(200);
  await pa.click('[data-act="logoutGo"]').catch(async () => {
    await pa.evaluate(() => { const b = [...document.querySelectorAll('button')].find(x => x.getAttribute('data-act') === 'logoutGo'); if (b) b.click(); });
  });
  await pa.waitForTimeout(800);
  ok('S3 管理端退出后回门禁', await pa.isVisible('#gate'), '');

  /* ========== 8. 审计留痕 ========== */
  {
    const ctx4 = await b.newContext();
    const p4 = await ctx4.newPage();
    await ctx4.request.post(BASE + '/api/admin/login', { data: { pw: 'bsr@2026' } });
    const au = await (await ctx4.request.get(BASE + '/api/audit')).json();
    const acts = au.rows.map(r => r.action);
    ok('S4 审计含登录/保存/退出/冲突', ['login_ok','state_save','logout','login_fail'].every(a => acts.includes(a)), acts.slice(0, 8).join(','));
    await ctx4.close();
  }

  ok('Z1 全程零页面异常', errsAll.length === 0, errsAll.join(' | '));
  console.log(fails ? '✗ 失败 ' + fails + ' 项' : '✓ 全部通过');
  await b.close();
  process.exit(fails ? 1 : 0);
})();
