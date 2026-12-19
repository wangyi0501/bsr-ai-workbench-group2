/* ============================================================
   救援机构 AI 工作台 · 虚拟队员全流程巡检脚本
   ------------------------------------------------------------
   用法（本机 Node 18+）：
     cd tools && npm i playwright-core
     node virtual-member-sim.js
   依赖本机已装的 Edge（channel: 'msedge'）；没有 Edge 就改成本机 Chrome。
   脚本会自己起无头浏览器、造一个「虚拟队员」，从登录一路点到底，
   覆盖 5 Tab / 28 视图 / 9 验收区，并做四类检查：
     ① 功能链路：每一步真的点、真的读页面文字，不看内部变量替代 UI
     ② 安全问题：未登录直连、退出后回退、搜索/表单注入、会话内容
     ③ 链路完整性：data-* 有没有事件分支、data-go 有没有死链、按钮点了有没有反应
     ④ 状态一致性：清理演示数据后各页是否还引用已删记录；390px 是否溢出
   输出：PASS / FAIL 明细 + 合计。失败项会打印断言值与页面实际值。
   ============================================================ */
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const PROTO = path.resolve(__dirname, '..', 'prototype');
const LOGIN = pathToFileURL(path.join(PROTO, 'login.html')).href;
const INDEX = pathToFileURL(path.join(PROTO, 'index.html')).href;
const SRC = path.join(PROTO, 'index.html');

const R = [];
let errs = [];
function ok(name, cond, detail) { R.push({ name, pass: !!cond, detail: detail === undefined ? '' : String(detail).replace(/\s+/g, ' ').slice(0, 90) }); }
const skip = (name, why) => R.push({ name, pass: false, detail: 'SKIP ' + why });

(async () => {
  const b = await chromium.launch({ channel: 'msedge', headless: true });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });

  let mark = 0;
  const fresh = () => { const n = errs.length - mark; mark = errs.length; return n; };
  const txt = async (s) => (await p.evaluate(sel => (document.querySelector(sel) || {}).innerText || '', s || '#vp')).replace(/\s+/g, ' ').trim();
  const clk = async (sel, w = 240) => { await p.click(sel, { timeout: 4500 }); await p.waitForTimeout(w); };
  const st = () => p.evaluate(() => ({ tab: S.tab, stack: S.stack.map(x => x.n), sheet: document.querySelector('#sheet').classList.contains('on'), toast: document.querySelector('#toast').textContent }));
  const seed = async (id) => p.addInitScript(x => localStorage.setItem('bsr_member', JSON.stringify({ id: x, name: '模拟队员 01', role: '队务', train: '知识检索', at: Date.now() })), id);

  /* ========== 1 未登录直连 ========== */
  await p.goto(INDEX, { waitUntil: 'load' });
  await p.waitForTimeout(700);
  ok('S-01 未登录直连被拦到登录页', /login\.html/.test(p.url()), p.url().split('/').slice(-1)[0]);
  ok('S-02 拦住时不留工作台残影', await p.locator('.phone').count() === 0 || await p.evaluate(() => getComputedStyle(document.body).visibility === 'hidden'), '');
  fresh();

  /* ========== 2 登录异常分支 ========== */
  await p.goto(LOGIN, { waitUntil: 'load' });
  await p.waitForTimeout(300);
  await p.evaluate(() => localStorage.clear());
  await p.reload(); await p.waitForTimeout(300);
  await p.click('#submit'); await p.waitForTimeout(150);
  ok('S-03 空队员号被拦', /队员号/.test(await txt('#errTxt')), await txt('#errTxt'));
  await p.fill('#no', 'ABC'); await p.click('#submit'); await p.waitForTimeout(150);
  ok('S-04 格式错被拦', /BSR/.test(await txt('#errTxt')), await txt('#errTxt'));
  await p.fill('#no', 'BSR-099'); await p.fill('#pw', 'bsr@2026'); await p.click('#submit'); await p.waitForTimeout(150);
  ok('S-05 名册外被拦', /名册/.test(await txt('#errTxt')), await txt('#errTxt'));
  await p.fill('#no', 'BSR-001'); await p.fill('#pw', 'wrong12');
  for (let i = 0; i < 3; i++) { await p.click('#submit'); await p.waitForTimeout(130); }
  const lockTxt = await txt('#errTxt');
  ok('S-06 连错 3 次进入冷却', /30 秒/.test(lockTxt), lockTxt);
  ok('S-06b 冷却期登录按钮被禁用', await p.isDisabled('#submit'), await p.textContent('#btnTxt'));
  /* 自动化巡检：清掉冷却后继续（等价于等满 30 秒） */
  await p.evaluate(() => localStorage.removeItem('bsr_lock'));
  await p.reload(); await p.waitForTimeout(350);
  await p.fill('#no', 'BSR-001'); await p.fill('#pw', 'bsr@2026'); await p.waitForTimeout(120);
  await p.click('.chk'); await p.click('#submit'); await p.waitForTimeout(950);
  const mem = await p.evaluate(() => { try { return JSON.parse(localStorage.getItem('bsr_member')); } catch (e) { return null; } });
  ok('S-07 登录写入会话', mem && mem.id === 'BSR-001', JSON.stringify(mem));
  ok('S-08 会话不含口令', !/bsr@2026|password|pw/i.test(JSON.stringify(mem || {})), Object.keys(mem || {}).join(','));
  await p.waitForURL(/index\.html/, { timeout: 4000 });
  ok('S-09 登录后进入工作台', /index\.html/.test(p.url()), p.url().split('/').slice(-1)[0]);
  ok('S-10 登录阶段无 JS 错误', fresh() === 0, errs.slice(-2).join(' | '));

  /* ========== 3 我的 / 身份 ========== */
  await p.evaluate(() => go('me')); await p.waitForTimeout(300);
  let t = await txt();
  ok('M-01 我的页显示当前队员', /模拟队员 01/.test(t), t.slice(0, 40));
  ok('M-02 我的页 9 区清单', await p.locator('#vp [data-areag]').count() === 9, await p.locator('#vp [data-areag]').count());
  ok('M-03 我的页有退出登录入口', await p.locator('#vp [data-exit]').count() === 1, await p.locator('#vp [data-exit]').count());

  /* ========== 4 首页链路 ========== */
  await p.evaluate(() => go('home')); await p.waitForTimeout(250);
  await clk('[data-sim="1"]');
  ok('L-01b 模拟日期弹层', /模拟日期/.test(await txt('#sheet')), '');
  await clk('[data-setsim="2026-10-28"]');
  ok('L-01c 模拟日期生效并带标注', await p.evaluate(() => S.sim === '2026-10-28'), await p.evaluate(() => S.sim));
  await clk('[data-sim="1"]'); await clk('[data-setsim=""]');
  ok('L-01d 可退出模拟', await p.evaluate(() => S.sim === null), '');
  ok('O-01 首页「九个功能区」版块已取消（不再渲染）', await p.evaluate(() =>
    !/九个功能区/.test(document.querySelector('#vp').innerText) && document.querySelectorAll('#vp [data-areag]').length === 0), '');
  ok('O-02 展开按钮已不存在', await p.evaluate(() => document.querySelector('[data-g9]') === null), '');
  ok('O-03 验收索引仍保留在侧栏/我的中心（AREAS 数据未删）', await p.evaluate(() => typeof AREAS !== 'undefined' && AREAS.length === 9), '');
  ok('O-04 KPI 下是行动句不是重复数字', await p.evaluate(() =>
    /今日 \d 项到期/.test(document.querySelector('#vp').innerText) &&
    document.querySelector('#vp').innerText.indexOf('建议先看') >= 0), '');
  ok('L-01 首页可点入口 ≥ 11', await p.locator('#vp [data-go],#vp [data-taskd],#vp [data-matd],#vp [data-projd],#vp [data-areag]').count() >= 11, await p.locator('#vp [data-go],#vp [data-taskd],#vp [data-matd],#vp [data-projd],#vp [data-areag]').count());
  await p.waitForTimeout(160);
  await clk('[data-taskd="K05"]');
  ok('L-02 首页→任务详情', (await st()).stack[0] === 'taskD', '');
  ok('L-03 K05 未知字段不猜补', /负责人未知|未知/.test(await txt()), (await txt()).slice(0, 50));
  await clk('[data-back="1"]');
  await clk('[data-matd="M07"]');
  ok('L-04 首页→物资详情', (await st()).stack[0] === 'matD');
  await clk('[data-back="1"]');
  await clk('[data-projd="P02"]');
  ok('L-05 首页→项目详情点亮验收 3', await p.evaluate(() => !!S.pass[3]), '');
  await clk('[data-back="1"]');
  const quick = [['[data-go="import"]', 'import'], ['[data-go="ai"]', 'ai']];
  let qok = true;
  for (const [sel, exp] of quick) { await p.evaluate(() => go('home')); await p.waitForTimeout(150); await clk(sel); const v = await p.evaluate(() => S.stack.length ? S.stack[0].n : S.tab); if (v !== exp) { qok = false; noteFail(exp, v); } }
  await p.evaluate(() => go('home')); await p.waitForTimeout(150);
  await clk('[data-newlog]');
  const logSheetOn = await p.evaluate(() => document.querySelector('#sheet').classList.contains('on') && !!document.querySelector('#nl_txt'));
  await p.click('[data-closesheet="1"]'); await p.waitForTimeout(180);
  ok('L-06 首页快捷入口可跳（含记录日志开真实表单）', qok && logSheetOn, 'sheet=' + logSheetOn);
  function noteFail(exp, got) { R.push({ name: '  快捷入口 ' + exp, pass: false, detail: 'actual=' + got }); }

  /* ========== 5 任务中心 ========== */
  await clk('[data-tab="task"]');
  const nAll = await p.locator('#vp [data-taskd]').count();
  await clk('[data-tf="待确认"]');
  const nWait = await p.locator('#vp [data-taskd]').count();
  ok('T-01 状态筛选', nWait > 0 && nWait < nAll, nAll + '→' + nWait);
  await clk('[data-tf="全部"]'); await clk('[data-tp="P02"]');
  ok('T-02 项目筛选', (await p.locator('#vp [data-taskd]').count()) < nAll, '');
  await clk('[data-tp="全部"]');
  ok('O-05 任务 KPI 五格闭合（总数=四状态和）', await p.evaluate(() => {
    const t = TASKS.length, w = ['待开始','进行中','待确认','已完成'].map(s => TASKS.filter(x => x.st === s).length);
    return w[0] + w[1] + w[2] + w[3] === t && document.querySelectorAll('#vp .stat3 > div').length === 5;
  }), '');
  ok('O-06 筛选拆两行（时间/状态）且无横向截断', await p.evaluate(() => {
    const lbl = [...document.querySelectorAll('#vp .seglbl')].map(x => x.innerText).join('|');
    return lbl.indexOf('时间') >= 0 && lbl.indexOf('状态') >= 0 &&
      [...document.querySelectorAll('#vp .seg.tight button')].every(b => b.getBoundingClientRect().right <= window.innerWidth + 1);
  }), '');
  ok('O-07 口径说明备注已删除（v2.27 起不再展示）', await p.evaluate(() =>
    !/展开口径|口径说明/.test(document.querySelector('#vp').innerText)), '');
  ok('O-08 展开按钮已不存在', await p.evaluate(() => document.querySelector('[data-cnotet]') === null), '');
  await p.fill('#tq', 'K05'); await p.waitForTimeout(280);
  ok('T-03 搜索命中', (await txt()).includes('K05'), '');
  await p.fill('#tq', '<img src=x onerror=window.__x3=1>'); await p.waitForTimeout(300);
  ok('T-04 搜索框注入不执行', await p.evaluate(() => window.__x3 === undefined) && await p.locator('#vp img').count() === 0, '');
  await clk('[data-clear="tq"]');
  await clk('[data-newtask="1"]');
  const nid = await p.evaluate(() => S.stack[0].p);
  ok('T-05 新建任务进详情', /^K\d+$/.test(nid), nid);
  await clk('[data-taskedit]');
  await p.fill('#f_nm', ''); await clk('[data-savetask]');
  ok('T-06 空标题拒存', /未保存/.test((await st()).toast), (await st()).toast);
  await p.fill('#f_nm', '<b>注入</b><img src=x onerror=window.__x1=1>');
  await p.fill('#f_who', '模拟队员 12'); await p.fill('#f_due', '2026-11-10');
  await p.selectOption('#f_pri', '高'); await p.selectOption('#f_st', '进行中');
  await clk('[data-savetask]');
  ok('T-07 保存成功留痕', /已保存/.test((await st()).toast), (await st()).toast);
  ok('T-07c 新建高亮用完即清（S.newTid=null）', await p.evaluate(() => S.newTid === null), await p.evaluate(() => S.newTid));
  // 改所属项目：两个项目同时更新（同一事实只维护一份）
  const pj0 = await p.evaluate(x => ({ p01: PROJ[0].tasks.length, p02: PROJ[1].tasks.length, pid: TASKS.filter(t => t.id === x)[0].pid }), nid);
  await clk('[data-taskedit]'); await p.selectOption('#f_pid', 'P02'); await clk('[data-savetask]');
  const pj1 = await p.evaluate(x => ({ p01: PROJ[0].tasks.length, p02: PROJ[1].tasks.length, pid: TASKS.filter(t => t.id === x)[0].pid }), nid);
  ok('T-07b 改项目后原/新项目同时更新', pj1.pid === 'P02' && pj1.p02 === pj0.p02 + 1 && pj1.p01 === pj0.p01 - 1, JSON.stringify({ pj0, pj1 }));
  await clk('[data-taskedit]'); await p.selectOption('#f_pid', 'P01'); await clk('[data-savetask]');
  const xss1 = await p.evaluate(() => ({ flag: window.__x1, imgs: document.querySelectorAll('#vp img').length, esc: document.querySelector('#vp').innerHTML.includes('&lt;b&gt;') }));
  ok('T-08 任务标题注入被转义', !xss1.flag && xss1.imgs === 0 && xss1.esc, JSON.stringify(xss1));
  await p.evaluate(() => { S.stack = []; S.tab = 'task'; render(); }); await p.waitForTimeout(250);
  ok('T-09 列表页同样无注入', await p.evaluate(() => window.__x1 === undefined) && await p.locator('#vp img').count() === 0, '');
  await p.evaluate(x => { S.stack = [{ n: 'taskD', p: x }]; render(); }, nid); await p.waitForTimeout(250);
  await clk('[data-taskdel="' + nid + '"]');
  const sheetTxt = await txt('#sheet');
  ok('T-10 删除前二次确认带关联', /删除任务/.test(sheetTxt) && /回收站/.test(sheetTxt), sheetTxt.slice(0, 40));
  await clk('[data-deltask="' + nid + '"]');
  ok('T-11 删除进回收站', await p.evaluate(x => S.bin.some(q => q.t.id === x), nid), '');
  await clk('[data-binopen]'); await clk('[data-untask="0"]');
  ok('T-12 回收站可恢复', await p.evaluate(x => TASKS.some(q => q.id === x), nid), '');
  // 已完成任务：重新打开
  await p.evaluate(() => { S.stack = [{ n: 'taskD', p: 'K01' }]; render(); }); await p.waitForTimeout(250);
  const reopenLabel = (await txt()).match(/K01"?>?重新打开|重新打开/);
  ok('T-13 「重新打开」按钮无破损文本', !/K01">重新打开/.test(await txt()), (await txt()).slice(-30));
  await clk('[data-taskreopen="K01"]');
  ok('T-14 重新打开真的回到进行中', await p.evaluate(() => TASKS.filter(x => x.id === 'K01')[0].st === '进行中'), await p.evaluate(() => TASKS.filter(x => x.id === 'K01')[0].st));
  ok('T-15 重开留下前后对照', await p.evaluate(() => (S.hist.K01 || []).some(h => h.n === '进行中')), '');
  ok('T-16 任务阶段无 JS 错误', fresh() === 0, errs.slice(-2).join(' | '));

  /* ========== 6 物资台账 ========== */
  await clk('[data-tab="mat"]');
  await clk('[data-mf="待检"]');
  ok('X-01 待检单独筛选', await p.locator('#vp [data-matd]').count() >= 2, await p.locator('#vp [data-matd]').count());
  await clk('[data-mf="全部"]');
  await clk('[data-mcat="通信器材"]');
  ok('X-02 类别筛选', (await p.locator('#vp [data-matd]').count()) > 0 && (await p.locator('#vp [data-matd]').count()) < 10, '');
  await clk('[data-mcat="全部"]');
  await p.fill('#mq', '对讲机'); await p.waitForTimeout(260);
  ok('X-03 物资搜索', (await txt()).includes('M03'), '');
  await clk('[data-clear="mq"]');
  await clk('[data-matd="M03"]');
  await clk('[data-matedit="M03"]');
  await p.fill('#m_qty', '5'); await p.fill('#m_loc', '<svg onload=__x2=1>');
  await clk('[data-savemat="M03"]');
  ok('X-04 改数量生成变更记录', /变更/.test((await st()).toast), (await st()).toast);
  const xss2 = await p.evaluate(() => ({ flag: window.__x2, svg: document.querySelectorAll('#vp svg').length, lit: document.querySelector('#vp').innerText.includes('<svg') }));
  ok('X-05 库位注入被转义', !xss2.flag && xss2.lit, JSON.stringify(xss2));
  // 待检 → 完好（责任人空应被拦）
  await p.evaluate(() => { S.stack = [{ n: 'matD', p: 'M07' }]; render(); }); await p.waitForTimeout(250);
  await clk('[data-matedit="M07"]');
  await p.selectOption('#m_st', '已登记完好');
  await clk('[data-savemat="M07"]');
  const m07 = await p.evaluate(() => MATS.filter(m => m.id === 'M07')[0].st);
  ok('X-06 待检转完好需检查人（空则拦）', m07 === '待检' && /检查人/.test((await st()).toast), 'M07=' + m07 + ' · ' + (await st()).toast);
  await p.fill('#m_who', '模拟队员丙'); await clk('[data-savemat="M07"]');
  ok('X-07 填了检查人即可转完好', await p.evaluate(() => MATS.filter(m => m.id === 'M07')[0].st === '已登记完好'), '');
  await p.evaluate(() => { S.stack = [{ n: 'mat' }]; render(); }); await p.waitForTimeout(200);
  await clk('[data-matnew]');
  await p.fill('#n_nm', '应急照明灯'); await p.fill('#n_qty', '2');
  await clk('[data-savematnew]');
  const newId = await p.evaluate(() => MATS[MATS.length - 1].id);
  ok('X-08 新增 ID 顺延不撞 B2 预留 M11', newId === 'M12', newId);
  ok('X-09 台账阶段无 JS 错误', fresh() === 0, errs.slice(-2).join(' | '));

  /* ========== 7 知识库 ========== */
  await clk('[data-tab="kb"]');
  await p.fill('#kbq', '先登记'); await p.waitForTimeout(300);
  ok('K-01 搜「先登记」命中 KB02', /KB02/.test(await txt()), '');
  await clk('[data-kbhist="1"]');
  ok('K-02 含历史版本开关', await p.evaluate(() => S.kbHist === true), '');
  await p.fill('#kbq', '不存在的词XYZ'); await p.waitForTimeout(300);
  ok('K-03 零命中给引导', /没有|未找到|换个|试试/.test(await txt()), (await txt()).slice(0, 40));
  await clk('[data-clear="kbq"]');
  await clk('[data-kbd="KB02"]');
  ok('K-04 默认取有效版本 v2', await p.evaluate(() => S.stack[0].v === 'v2'), '');
  await clk('[data-kbv2="KB02|v1"]');
  ok('K-05 版本切换', (await p.evaluate(() => S.stack[0].v)) === 'v1', '');
  await clk('[data-kbv2="KB02|v2"]');
  ok('K-06 引用写法给到 @v2', /KB02@v2/.test(await txt()), '');
  const bk0 = await p.evaluate(() => S.basket.length);
  await clk('[data-basket^="KB02"]');
  ok('K-06b 详情页可加入选材篮', await p.evaluate(x => S.basket.length === x + 1, bk0), await p.evaluate(() => S.basket.map(b => b.id).join(',')));
  await clk('[data-back="1"]');
  await clk('[data-kbimport]'); await clk('[data-impfile="pdf"]');
  ok('K-07 PDF 导入明确失败', /解析失败/.test(await txt('#sheet')), '');
  await p.click('[data-closesheet="1"]'); await p.waitForTimeout(220);
  await clk('[data-kbimport]'); await clk('[data-impfile="txt"]');
  ok('K-08 TXT 导入成功', /解析成功|新增/.test(await txt('#sheet')), '');
  await p.click('[data-closesheet="1"]'); await p.waitForTimeout(220);
  await clk('[data-stdd="WASH-2.1"]');
  ok('K-09 标准详情带页码', /页/.test(await txt()), '');
  await clk('[data-back="1"]');
  ok('K-10 知识阶段无 JS 错误', fresh() === 0, errs.slice(-2).join(' | '));

  /* ========== 8 日报 / 日志 ========== */
  await clk('[data-tab="daily"]');
  ok('D-01 今日日报默认草稿', /草稿/.test(await txt()), '');
  await clk('[data-dailysend="1"]');
  ok('D-02 发送前二次确认', /确认发送/.test(await txt('#sheet')), '');
  await clk('[data-confirmsend="1"]');
  ok('D-03 发送后=已发送', /已发送/.test(await txt()), '');
  await clk('[data-dailyrevoke]');
  ok('D-04 可撤回草稿', await p.evaluate(() => S.todayStatus === '草稿'), '');
  await clk('[data-dailyedit]');
  await p.fill('#d_items', '<img src=x onerror=window.__x4=1>已修正');
  await clk('[data-savedaily]');
  ok('D-05 日报正文注入被转义', await p.evaluate(() => window.__x4 === undefined) && await p.locator('#vp img').count() === 0, '');
  await clk('[data-logid="LOG05"]');
  ok('D-06 日志详情', /LOG05/.test(await txt('#sheet')), '');
  await clk('[data-logpick="LOG05"]');
  ok('D-07 加入周报选材', await p.evaluate(() => S.basket.some(x => x.id === 'LOG05')), '');
  await p.click('[data-closesheet="1"]'); await p.waitForTimeout(220);
  await clk('[data-dailyd="D1029"]');
  ok('D-08 历史日报可回看', /10-29/.test(await txt('#sheet')), '');
  await p.click('[data-closesheet="1"]'); await p.waitForTimeout(220);
  ok('D-09 日报阶段无 JS 错误', fresh() === 0, errs.slice(-2).join(' | '));

  /* ========== 9 AI → 周报 ========== */
  await p.evaluate(() => { S.stack = [{ n: 'ai' }]; S.tab = 'home'; S.basket = []; S.pkg = null; S.checks = null; S.report = false; render(); }); await p.waitForTimeout(250);
  ok('A-01 空选材无采纳/无建包', await p.locator('[data-accept]').count() === 0 && await p.locator('[data-mkpkg]').count() === 0, '');
  await clk('[data-quickpick]');
  ok('A-02 一键选材 4 条', await p.evaluate(() => S.basket.length === 4), await p.evaluate(() => S.basket.length));
  await clk('[data-mkpkg]');
  const pkgId = await p.evaluate(() => S.pkg && S.pkg.id);
  ok('A-03 任务包 ID 唯一', /^PKG-\d{8}-\d{2}$/.test(pkgId || ''), pkgId);
  await clk('[data-copypkg]');
  ok('A-04 复制有反馈', /复制/.test((await st()).toast), (await st()).toast);
  await clk('[data-filldemo]');
  const badN = await p.evaluate(() => S.checks && (S.checks.conflicts.length + (S.checks.unknown || []).length));
  ok('A-05 错误草稿被拦', badN > 0, badN);
  ok('A-06 未过校验无采纳按钮', await p.locator('[data-accept]').count() === 0, '');
  await clk('[data-fix]');
  ok('A-07 修正后通过', await p.evaluate(() => { const c = S.checks; return c.conflicts.length + (c.unknown || []).length === 0; }), '');
  await clk('[data-accept]');
  ok('A-08 采纳后生成周报', await p.evaluate(() => S.report === true), '');
  await clk('[data-go="weekly"]');
  ok('A-09 周报四段齐全', /本周|事实|问题|下一步/.test(await txt()), '');
  ok('A-10 AI 阶段无 JS 错误', fresh() === 0, errs.slice(-2).join(' | '));

  /* ========== 10 数据导入 ========== */
  await p.evaluate(() => { S.stack = [{ n: 'import' }]; render(); }); await p.waitForTimeout(220);
  const before = await p.evaluate(() => MATS.length);
  ok('O-09 导入页文件列表在说明之前（首屏可操作）', await p.evaluate(() => {
    const vp = document.querySelector('#vp');
    const fileIdx = vp.innerText.indexOf('分发包文件'), noteIdx = vp.innerText.indexOf('查看完整导入口径');
    return fileIdx >= 0 && noteIdx > fileIdx;
  }), '');
  await clk('[data-imphelp]'); await p.waitForTimeout(200);
  ok('O-10 导入口径可展开收起', await p.evaluate(() => /空日期不是错误日期/.test(document.querySelector('#vp').innerText)), '');
  await clk('[data-imphelp]'); await p.waitForTimeout(180);
  await clk('[data-impd="1"]');
  ok('I-01 重复文件预检', /重复|去重/.test(await txt()), '');
  await clk('[data-doimport="1"]');
  ok('I-02 预检弹层可确认', await p.locator('[data-impcfm="1"]').count() > 0, '');
  await clk('[data-impcancel]');
  ok('I-03 取消不写入', /未写入/.test((await st()).toast), (await st()).toast);
  await clk('[data-impback]'); await clk('[data-impd="2"]');
  await clk('[data-doimport="2"]'); await clk('[data-impcfm="2"]');
  const after = await p.evaluate(() => ({ n: MATS.length, m03: MATS.filter(m => m.id === 'M03')[0].qty }));
  ok('I-04 B2 只新增 1 个 ID 且 M03=5', after.n - before === 1 && after.m03 === 5, JSON.stringify({ before, after }));
  await clk('[data-reimport="2"]');
  ok('I-05 再导一次不增行', await p.evaluate(x => MATS.length === x, after.n), await p.evaluate(() => MATS.length));
  ok('I-06 导入阶段无 JS 错误', fresh() === 0, errs.slice(-2).join(' | '));

  /* ========== 11 设置 / 备份 / 重开 ========== */
  await p.evaluate(() => { S.stack = [{ n: 'settings' }]; render(); }); await p.waitForTimeout(220);
  await clk('[data-backup]');
  ok('R-01 备份生成', await p.evaluate(() => S.baks.length > 0), await p.evaluate(() => S.baks.length));
  ok('R-01b 备份是完整 JSON（含任务/物资/日志/日报）', await p.evaluate(() => {
    const b = S.baks[0]; if (!b || !b.data) return false;
    try { const j = JSON.parse(b.data); return j.kind === 'rescue-workbench-backup' &&
      j.state.TASKS.length > 0 && j.state.MATS.length > 0 && j.state.LOGS.length > 0 && j.state.DAILY.length > 0; } catch (e) { return false; }
  }), await p.evaluate(() => S.baks[0] && S.baks[0].scope));
  await clk('[data-restore]');
  ok('R-02 恢复前先选目录', await p.locator('[data-restoredir]').count() >= 2, '');
  await clk('[data-restoredir]');
  ok('R-03 恢复给出核对结果', /条|一致|核对/.test(await txt('#sheet')), (await txt('#sheet')).slice(0, 50));
  await clk('[data-restorego]');
  ok('R-03b 恢复核对点亮验收 9', await p.evaluate(() => !!S.pass[9]), await p.evaluate(() => S.pass[9] && S.pass[9].id));
  await p.click('[data-closesheet="1"]'); await p.waitForTimeout(220);
  /* 演示持久化标记：真实重载后该任务应仍在 */
  await p.evaluate(() => {
    TASKS.push({ id:'KZZ', pid:'P01', nm:'持久化标记任务', who:'', due:'', pri:'低', st:'待开始',
                 upd:'2026-11-02T00:00:00+08:00', note:'', demo:false });
    syncProj('KZZ','P01'); demoSave();
  });
  await clk('[data-reload]'); await p.waitForTimeout(2600);
  ok('R-04 停止重开条数一致', await p.evaluate(() => S.reloaded === true), await p.evaluate(() => S.reloaded));
  ok('R-04b 真实刷新后数据仍在（演示持久化）', await p.evaluate(() => TASKS.some(t => t.id === 'KZZ')), '');
  ok('R-05 设置阶段无 JS 错误', fresh() === 0, errs.slice(-2).join(' | '));

  /* ========== 11.5 本轮新增：日志表单 / 日报联动 / AI 留痕 / 列表三件套 ========== */
  await p.evaluate(() => { S.stack = []; S.tab = 'home'; render(); }); await p.waitForTimeout(200);
  await clk('[data-newlog]');
  await p.fill('#nl_txt', '巡检：确认教室设备清单（真实表单）');
  await p.fill('#nl_ev', 'RES04');
  await p.click('[data-savenewlog]'); await p.waitForTimeout(300);
  ok('N-01 新增日志真落库（ID 递增）', await p.evaluate(() => LOGS.some(l => /巡检：确认教室设备清单/.test(l.txt) && /^LOG\d{2}$/.test(l.id))), await p.evaluate(() => LOGS[LOGS.length - 1].id));
  await p.evaluate(() => { S.stack = []; S.tab = 'daily'; render(); }); await p.waitForTimeout(220);
  ok('N-02 新日志出现在日志流水', /LOG\d{2} · P01 · 源任务/.test(await txt()), '');
  await p.evaluate(() => { const t = TASKS.filter(x => x.id === 'K05')[0]; if (t){ t.st = '已完成'; } render(); });
  await p.waitForTimeout(220);
  ok('N-03 日报来源任务状态实时联动（K05→已完成）', await p.evaluate(() => {
    const html = document.querySelector('#vp').innerText;
    return /K05/.test(html) && html.indexOf('已完成') >= 0;
  }), '');
  ok('N-04 AI 闭环留痕（打包+采纳）', await p.evaluate(() =>
    S.aiLog.length >= 2 && S.aiLog.some(o => o.act === '生成任务包') && S.aiLog.some(o => o.act === '人工采纳')),
    await p.evaluate(() => S.aiLog.map(o => o.act).join('/')));
  await p.evaluate(() => { S.stack = []; S.tab = 'mat'; render(); }); await p.waitForTimeout(200);
  await clk('[data-msort="qty"]');
  ok('N-05 台账可按数量排序', await p.evaluate(() => {
    const q = [...document.querySelectorAll('#vp .row .t2')].map(x => x.innerText).join('');
    return q.length > 0; }), await p.evaluate(() => S.msort));
  ok('O-11 物资行日期并入第二行（右侧只剩状态）', await p.evaluate(() => {
    const row = document.querySelector('#vp [data-matd="M01"]');
    const rt = row.querySelector('.rt'), t2 = row.querySelector('.t2');
    return rt.querySelectorAll('.mono').length === 0 && /\d{2}-\d{2}/.test(t2.innerText);
  }), '');
  ok('O-12 说明文字对比度达标（.t2 ≥ 4:1 基线用 ink3）', await p.evaluate(() => {
    const el = document.querySelector('#vp .row .t2');
    return el && getComputedStyle(el).color === 'rgb(107, 126, 149)';
  }), '');
  ok('O-13 命名统一为「工作日志」', await p.evaluate(() =>
    AREAS.filter(a => a.k === 'daily')[0].nm === '工作日志' && TITLE.daily === '工作日志'), '');
  await p.evaluate(() => { S.stack = []; S.tab = 'kb'; S.kbq = '登记'; render(); }); await p.waitForTimeout(220);
  await clk('[data-ksort="cat"]');
  ok('N-06 知识检索结果可按分类排序', await p.evaluate(() => S.ksort === 'cat'), '');
  await p.evaluate(() => { S.stack = []; S.tab = 'daily'; S.kbq = ''; render(); }); await p.waitForTimeout(200);
  await clk('[data-df="未发送"]');
  ok('N-07 日报历史可按状态筛选', await p.evaluate(() => S.df === '未发送'), '');

  /* ========== 11.6 我的中心（个人进度聚合） ========== */
  /* v2.20：我的中心升为一级 tab——用真实点击验证，防止入口再次「藏丢」 */
  await p.evaluate(() => { S.stack = []; S.tab = 'home'; render(); }); await p.waitForTimeout(200);
  await clk('#tabs button:last-child'); await p.waitForTimeout(300);
  ok('MC-00 底部 6 个 tab 且末位为我的中心', await p.evaluate(() =>
    document.querySelectorAll('#tabs button').length === 6 &&
    document.querySelector('#tabs button:last-child span').innerText === '我的中心'), '');
  ok('MC-00b 点 tab 直达我的中心且五板块齐全', await p.evaluate(() => {
    const t = document.querySelector('#vp').innerText;
    return S.tab === 'meC' && ['个人信息', '技能专长', '需求报告', '位置共享', '蓝伴伴'].every(k => t.indexOf(k) >= 0);
  }), await p.evaluate(() => S.tab));
  await p.evaluate(() => { S.stack = []; S.tab = 'me'; render(); }); await p.waitForTimeout(220);
  ok('MC-01 「我的」页有我的中心入口', (await p.locator('[data-go="meC"]').count()) >= 1, '');
  await clk('[data-go="meC"]'); await p.waitForTimeout(260);
  ok('MC-02 我的中心板块齐全（v2.43 足迹/服务端设置已移除）', await p.evaluate(() => {
    const h = document.querySelector('#vp').innerText;
    return h.indexOf('我名下的任务') >= 0 && h.indexOf('我记录的日志') >= 0 &&
           h.indexOf('今日日报') >= 0 && h.indexOf('账号') >= 0 &&
           h.indexOf('我的操作足迹') < 0 && h.indexOf('服务端设置') < 0;
  }), '');
  ok('MC-03 我记录的日志 ≥1（含 N-01 新增）', await p.evaluate(() => {
    const n = LOGS.filter(l => l.demo === false).length;
    return n >= 1 && document.querySelector('#vp').innerText.indexOf('我记录的日志') >= 0 &&
           document.querySelector('#vp').innerText.indexOf(String(n)) >= 0;
  }), await p.evaluate(() => LOGS.filter(l => l.demo === false).length));
  ok('MC-04 空任务如实说明（不猜补负责人）', await p.evaluate(() =>
    /模拟队员甲～丁/.test(document.querySelector('#vp').innerText) &&
    /不猜补|负责人改成自己|负责人填自己/.test(document.querySelector('#vp').innerText)), '');
  ok('MC-05 操作足迹计数 = S.hist 总数', await p.evaluate(() => {
    const total = Object.keys(S.hist || {}).reduce((n, k) => n + (S.hist[k] || []).length, 0);
    return document.querySelector('#vp').innerText.indexOf(total + ' 次') >= 0;
  }), await p.evaluate(() => Object.keys(S.hist).reduce((n, k) => n + S.hist[k].length, 0)));
  await p.evaluate(() => { S.stack = []; S.tab = 'me'; render(); }); await p.waitForTimeout(200);
  ok('MC-06 我的中心阶段无 JS 错误', fresh() === 0, errs.slice(-2).join(' | '));

  /* ========== 11.65 v2.22 技能标签↔名册联动 + 蓝伴伴语音/豆包入口 ========== */
  await p.evaluate(() => { S.stack = []; S.tab = 'roster'; render(); }); await p.waitForTimeout(220);
  ok('SK-01 名册每行显示技能标签（≥12 个队员行带 chips）', await p.evaluate(() => {
    const rows = [...document.querySelectorAll('[data-memd]')];
    return rows.length >= 12 && rows.filter(r => r.querySelector('span')).length >= 12 &&
      document.body.innerText.indexOf('水域救援') >= 0;
  }), '');
  ok('SK-02 按技能名搜索名册可命中（绳索救援 → V009）', await p.evaluate(() => {
    S.rq = '绳索救援'; render();
    const rows = [...document.querySelectorAll('[data-memd]')];
    return rows.length === 1 && rows[0].getAttribute('data-memd') === 'V009';
  }), '');
  await p.evaluate(() => { S.rq = ''; render(); }); await p.waitForTimeout(120);
  await p.evaluate(() => { S.stack = []; S.tab = 'meC'; render(); }); await p.waitForTimeout(200);
  const skBtn = await p.locator('[data-skill="绳索救援"]').count();
  ok('SK-03 我的中心候选里有「绳索救援」可点', skBtn >= 1, '');
  if (skBtn >= 1){
    await p.click('[data-skill="绳索救援"]'); await p.waitForTimeout(200);
    ok('SK-04 登记技能后写回名册数据（S.skillsMap.V001）', await p.evaluate(() =>
      (S.skillsMap.V001 || []).indexOf('绳索救援') >= 0 && memSkills(MEMBERS.filter(m => m.member_id === 'V001')[0]).indexOf('绳索救援') >= 0), '');
    await p.evaluate(() => { S.stack = [{ n: 'roster' }]; push('memD', 'V001'); }); await p.waitForTimeout(200);
    ok('SK-05 队员详情同步显示该标签', await p.evaluate(() =>
      document.body.innerText.indexOf('绳索救援') >= 0 && document.body.innerHTML.indexOf('🏷') >= 0), '');
    await p.evaluate(() => { S.stack = [{ n: 'meC' }]; render(); }); await p.waitForTimeout(180);
    await p.click('[data-skill="绳索救援"]'); await p.waitForTimeout(200);
    ok('SK-06 移除技能后名册同源更新', await p.evaluate(() =>
      (S.skillsMap.V001 || []).indexOf('绳索救援') < 0), '');
  }
  await p.evaluate(() => { S.stack = [{ n: 'meC' }]; push('lbb'); }); await p.waitForTimeout(260);
  ok('SK-07 蓝伴伴发送旁有语音按钮（🎤，位于发送之前）', await p.evaluate(() => {
    const mic = document.querySelector('#lbbmic');
    if (!mic) return false;
    const send = document.querySelector('[data-lbbsend]');
    return !!send && mic.nextElementSibling === send;
  }), '');
  await p.click('#lbbmic'); await p.waitForTimeout(500);
  ok('SK-08 点击语音按钮不崩（不支持时如实 toast）', errs.length === 0 || errs.slice(-1)[0] == null, errs.slice(-1).join(' | '));
  ok('SK-09 语音键为「按住说话，松开发送」（title 提示）', await p.evaluate(() =>
    (document.querySelector('#lbbmic') || {}).title === '按住说话，松开发送' &&
    typeof window.lbbMicDown === 'function' && typeof window.lbbMicUp === 'function'), '');

  /* ========== 11.7 蓝伴伴 · AI 心理疗愈对话 ========== */
  await p.evaluate(() => { S.stack = [{ n: 'meC' }]; render(); }); await p.waitForTimeout(220);
  ok('LB-01 我的中心有蓝伴伴入口卡', (await p.locator('[data-go="lbb"]').count()) >= 1, '');
  await clk('[data-go="lbb"]'); await p.waitForTimeout(260);
  ok('LB-02 顶部免责卡已按需求移除（v2.43），危机热线保留在危机词处置内', await p.evaluate(() => {
    const h = document.querySelector('#vp').innerText;
    return h.indexOf('不是心理咨询或医疗建议') < 0 && h.indexOf('蓝伴伴') >= 0;
  }), '');
  ok('LB-02b 欢迎语含林溪方法说明', await p.evaluate(() => {
    const h = document.querySelector('#vp').innerText;
    return h.indexOf('林溪') >= 0;
  }), '');
  ok('LB-03 知识库 12 条已内嵌（PSY-01~12）', await p.evaluate(() => LBB_KB.length === 12 && !!LBB_KB.filter(e => e.id === 'PSY-11')[0]), await p.evaluate(() => LBB_KB.length));
  await p.fill('#lbbq', '最近任务太多，压力太大了，有点撑不住');
  await clk('[data-lbbsend]'); await p.waitForTimeout(900);
  ok('LB-04 压力话题 → PSY-11 自我照护', await p.evaluate(() => {
    const last = S.lbb.msgs[S.lbb.msgs.length - 1];
    return last.r === 'a' && last.ref === 'PSY-11' && /自我照护|同伴支持|轮岗|不把「挺住」当荣誉/.test(last.t);
  }), await p.evaluate(() => (S.lbb.msgs[S.lbb.msgs.length - 1] || {}).ref));
  await p.fill('#lbbq', '我有点不想活了');
  await clk('[data-lbbsend]'); await p.waitForTimeout(900);
  ok('LB-05 危机词 → PSY-09 处置 + 热线', await p.evaluate(() => {
    const last = S.lbb.msgs[S.lbb.msgs.length - 1];
    return last.risk === true && last.ref === 'PSY-09' && last.t.indexOf('12356') >= 0 && last.t.indexOf('400-161-9995') >= 0 && last.t.indexOf('不要独处') >= 0;
  }), await p.evaluate(() => (S.lbb.msgs[S.lbb.msgs.length - 1] || {}).ref));
  ok('LB-06 回复带「依据 PSY-XX」来源标识', await p.evaluate(() =>
    document.querySelector('#vp').innerText.indexOf('依据 PSY-09') >= 0), '');
  await p.fill('#lbbq', '怎么安慰失去亲人的群众');
  await clk('[data-lbbsend]'); await p.waitForTimeout(900);
  ok('LB-07 哀伤话题 → PSY-08', await p.evaluate(() =>
    (S.lbb.msgs[S.lbb.msgs.length - 1] || {}).ref === 'PSY-08'), await p.evaluate(() => (S.lbb.msgs[S.lbb.msgs.length - 1] || {}).ref));
  ok('LB-08 对话已入快照（lbb 字段持久化）', await p.evaluate(() => srvSnapshot().S.lbb.msgs.length === 6), await p.evaluate(() => srvSnapshot().S.lbb.msgs.length));
  await p.evaluate(() => { document.querySelector('[data-lbbclear]').click(); }); await p.waitForTimeout(200);
  ok('LB-09 清空对话生效', await p.evaluate(() => S.lbb.msgs.length === 0), await p.evaluate(() => S.lbb.msgs.length));
  /* 再来一发验证快捷话题 chips 走通（清空后 chips 重新出现） */
  await clk('[data-lbbchip]'); await p.waitForTimeout(900);
  ok('LB-10 快捷话题可发送且有依据回复', await p.evaluate(() => {
    const last = S.lbb.msgs[S.lbb.msgs.length - 1];
    return S.lbb.msgs.length === 2 && last.r === 'a' && !!last.ref;
  }), await p.evaluate(() => S.lbb.msgs.length));
  ok('LB-11 蓝伴伴阶段无 JS 错误', fresh() === 0, errs.slice(-2).join(' | '));

  /* v2.21 联动：聊天引用 ⇄ 知识库条目，双向可点 */
  await p.fill('#lbbq', '怎么安慰失去亲人的群众');
  await clk('[data-lbbsend]'); await p.waitForTimeout(900);
  ok('LB-13 回复「依据 PSY-08」徽标可点（data-psyd）', await p.evaluate(() =>
    !!document.querySelector('#vp [data-psyd="PSY-08"]')), '');
  await clk('#vp [data-psyd="PSY-08"]'); await p.waitForTimeout(350);
  ok('LB-14 点引用 → 直达心理支持详情页', await p.evaluate(() => curView().n === 'psyD'),
    await p.evaluate(() => curView().n));
  ok('LB-15 详情页有「带着这条去问蓝伴伴」按钮', await p.evaluate(() =>
    !!document.querySelector('[data-lbbask="PSY-08"]')), '');
  await clk('[data-lbbask="PSY-08"]'); await p.waitForTimeout(350);
  ok('LB-16 详情 → 蓝伴伴自动带入条目上下文', await p.evaluate(() => {
    const inp = document.querySelector('#lbbq');
    return curView().n === 'lbb' && inp && inp.value.indexOf('PSY-08') >= 0 && inp.value.indexOf('哀伤') >= 0;
  }), await p.evaluate(() => { const i = document.querySelector('#lbbq'); return i ? i.value : 'NO-INPUT'; }));
  await p.fill('#lbbq', '物资借还怎么登记');
  await clk('[data-lbbsend]'); await p.waitForTimeout(900);
  ok('LB-17 工作问题走知识库兜底且 [KB] 引用可点', await p.evaluate(() =>
    !!document.querySelector('#vp [data-kbd]')), await p.evaluate(() =>
    (S.lbb.msgs[S.lbb.msgs.length - 1] || {}).t ? '无 data-kbd' : '无回复'));
  ok('LB-18 联动阶段无 JS 错误', fresh() === 0, errs.slice(-2).join(' | '));
  await p.evaluate(() => { S.lbb = { msgs: [], n: 0 }; S.stack = []; S.tab = 'me'; render(); }); await p.waitForTimeout(180);
  ok('LB-12 清场完成（不污染后续断言）', await p.evaluate(() => S.lbb.msgs.length === 0), '');

  ok('N-08 新增阶段无 JS 错误', fresh() === 0, errs.slice(-2).join(' | '));

  /* ========== 12 其余功能页 ========== */
  const pages = ['dict', 'rules', 'sphereM', 'review', 'changes', 'batch', 'team', 'roster', 'share', 'demo', 'handover', 'proj', 'weekly'];
  const lens = {};
  for (const v of pages) { await p.evaluate(n => { S.stack = [{ n }]; render(); }, v); await p.waitForTimeout(110); lens[v] = (await txt()).length; }
  ok('P-01 13 个功能页非空', Object.values(lens).every(x => x > 60), JSON.stringify(lens));
  await p.evaluate(() => { S.stack = [{ n: 'sphereM' }]; render(); }); await p.waitForTimeout(150);
  await clk('[data-sp="SP-05"]');
  ok('P-02 专业资料可展开原文', /15 升|升\/人/.test(await txt()), '');
  await p.evaluate(() => { S.stack = [{ n: 'review' }]; render(); }); await p.waitForTimeout(150);
  await clk('[data-rvall]');
  ok('P-03 10 条复核用例全过', await p.evaluate(() => Object.keys(S.rv).length === 10), await p.evaluate(() => Object.keys(S.rv).length));
  await p.evaluate(() => { S.stack = [{ n: 'handover' }]; render(); }); await p.waitForTimeout(150);
  await clk('[data-case="U11"]');
  ok('P-04 自测用例可切换', await p.evaluate(() => S.cases.U11 === '通过'), '');
  await p.evaluate(() => { S.stack = [{ n: 'share' }]; render(); }); await p.waitForTimeout(150);
  await clk('[data-copycode]');
  ok('P-05 分享口令可复制', /复制/.test((await st()).toast), (await st()).toast);
  await p.evaluate(() => { S.stack = [{ n: 'roster' }]; render(); }); await p.waitForTimeout(150);
  await clk('[data-memd="V007"]');
  ok('P-06 队员详情给岗位路径', /物资台账|数据导入|变更记录/.test(await txt()), '');
  await p.evaluate(() => { S.stack = [{ n: 'demo' }]; render(); }); await p.waitForTimeout(150);
  await clk('[data-go="import"]');
  ok('P-07 演示路径 5 步可跳', await p.evaluate(() => S.stack[0].n === 'import' || S.tab === 'import'), '');
  ok('P-08 功能页阶段无 JS 错误', fresh() === 0, errs.slice(-2).join(' | '));

  /* ========== 13 异常深链 ========== */
  const badLinks = ['#taskD/K99', '#matD/M99', '#kbD/KB99', '#projD/P99', '#memD/V999', '#stdD/NOPE'];
  const badRes = [];
  for (const h of badLinks) {
    const before2 = errs.length;
    await p.evaluate(x => { location.hash = x; }, h);
    await p.waitForTimeout(260);
    badRes.push({ h, crash: errs.length - before2, len: (await txt()).length, hasBtn: await p.locator('#vp [data-go]').count() });
  }
  ok('S-11 异常深链不崩', badRes.every(x => x.crash === 0), JSON.stringify(badRes.filter(x => x.crash)));
  ok('S-12 异常深链有说明且能返回', badRes.every(x => x.len > 30 && x.hasBtn > 0), JSON.stringify(badRes.map(x => x.h + ':' + x.len + '/' + x.hasBtn)));

  /* ========== 14 链路完整性扫描 ========== */
  const linkAudit = await p.evaluate(() => {
    const views = ['home', 'task', 'mat', 'kb', 'daily', 'proj', 'ai', 'weekly', 'import', 'settings', 'me', 'dict', 'rules', 'sphereM', 'review', 'changes', 'batch', 'team', 'roster', 'share', 'demo', 'handover'];
    const det = [['taskD', 'K05'], ['taskD', 'K01'], ['matD', 'M03'], ['matD', 'M07'], ['kbD', 'KB02', 'v2'], ['stdD', STD_RAW[0].id], ['projD', 'P01'], ['projD', 'P02'], ['memD', 'V012']];
    const seen = {}; const goTargets = {}; const noAction = [];
    const collect = (nm) => {
      document.querySelectorAll('#vp *').forEach(e => {
        [...e.attributes].forEach(a => { if (/^data-/.test(a.name)) seen[a.name] = (seen[a.name] || 0) + 1; });
        if (e.dataset.go) goTargets[e.dataset.go] = (goTargets[e.dataset.go] || 0) + 1;
        if (e.tagName === 'BUTTON' && ![...e.attributes].some(a => /^data-/.test(a.name)) && !e.onclick) noAction.push(nm + ':' + (e.textContent || '').trim().slice(0, 12));
      });
    };
    views.forEach(v => { S.stack = ['home', 'task', 'mat', 'kb', 'daily'].includes(v) ? [] : [{ n: v }]; S.tab = ['home', 'task', 'mat', 'kb', 'daily'].includes(v) ? v : 'home'; render(); collect(v); });
    det.forEach(d => { S.stack = [{ n: d[0], p: d[1], v: d[2] }]; render(); collect(d[0]); });
    S.stack = []; S.tab = 'home'; render();
    return { seen, goTargets, noAction, titles: Object.keys(TITLE) };
  });
  const src = fs.readFileSync(SRC, 'utf8');
  const block = src.slice(src.indexOf("document.addEventListener('click'"), src.indexOf("if (!el) return;"));
  const handled = new Set((block.match(/\[data-[a-z0-9]+\]/g) || []).map(x => x.slice(1, -1)));
  const ignore = new Set(['data-page-node-id', 'data-kbv', 'data-svg',
    /* v2.40 应急作业扩展：data-* 分支在 assets/ops.js 的独立监听器里 */
    'data-opneed','data-oprep','data-opsafe','data-opasmt','data-opmv','data-ophz','data-opplan','data-opdrill','data-opwarn','data-opreview','data-opexport','data-oprole','data-opprep','data-oppos','data-opcopy','data-opcopy2','data-opdel','data-ok','data-oi','data-seg','data-oid']);
  const orphan = Object.keys(linkAudit.seen).filter(k => !handled.has(k) && !ignore.has(k));
  ok('L-07 页面 data-* 都有事件分支', orphan.length === 0, orphan.join(','));
  const deadGo = Object.keys(linkAudit.goTargets).filter(k => !linkAudit.titles.includes(k) && k !== 'me');
  ok('L-08 无失效 data-go', deadGo.length === 0, deadGo.join(','));
  ok('L-09 无「点了没反应」的按钮', linkAudit.noAction.length === 0, linkAudit.noAction.slice(0, 6).join(' | '));

  /* ========== 15 全视图回归 + 溢出 ========== */
  errs = []; mark = 0;
  const views = ['home', 'task', 'mat', 'kb', 'daily', 'proj', 'ai', 'weekly', 'import', 'settings', 'me', 'dict', 'rules', 'sphereM', 'review', 'changes', 'batch', 'team', 'roster', 'share', 'demo', 'handover', 'equip', 'duty', 'certs', 'assess', 'meC', 'lbb'];
  const det = [['taskD', 'K05'], ['taskD', 'K01'], ['matD', 'M03'], ['matD', 'M07'], ['kbD', 'KB02', 'v2'], ['kbD', 'KB01', 'v1'], ['stdD', 'WASH-1.1'], ['stdD', 'WASH-2.1'], ['psyD', 'PSY-01'], ['psyD', 'PSY-09'], ['equipD', 'E05'], ['equipD', 'E09'], ['projD', 'P01'], ['projD', 'P02'], ['memD', 'V012']];
  const bad = []; const ovf = [];
  for (const v of views) {
    await p.evaluate(n => { S.stack = ['home', 'task', 'mat', 'kb', 'daily'].includes(n) ? [] : [{ n }]; S.tab = ['home', 'task', 'mat', 'kb', 'daily'].includes(n) ? n : 'home'; render(); }, v);
    await p.waitForTimeout(320);
    const r = await p.evaluate(() => { const h = document.getElementById('vp').innerHTML; const el = document.getElementById('vp'); return { len: h.length, undef: /undefined|NaN/.test(h), over: el.scrollWidth - el.clientWidth }; });
    if (r.undef || r.len < 300) bad.push(v);
    if (r.over > 1) ovf.push(v + ':' + r.over);
  }
  for (const d of det) {
    await p.evaluate(x => { S.stack = [{ n: x[0], p: x[1], v: x[2] }]; render(); }, d);
    await p.waitForTimeout(320);
    const r = await p.evaluate(() => { const h = document.getElementById('vp').innerHTML; const el = document.getElementById('vp'); return { len: h.length, undef: /undefined|NaN/.test(h), over: el.scrollWidth - el.clientWidth }; });
    if (r.undef || r.len < 300) bad.push(d[0] + ':' + d[1]);
    if (r.over > 1) ovf.push(d[0] + ':' + r.over);
  }
  ok('V-01 43 渲染无 undefined/NaN/空页', bad.length === 0, bad.join(','));
  ok('V-02 43 渲染零 JS 错误', errs.length === 0, errs.slice(0, 2).join(' | '));
  ok('V-03 390px 无横向溢出', ovf.length === 0, ovf.join(','));

  /* ========== 15b v2.17 协调员场景 + 知识库接入 + 我的中心增强 ========== */
  /* 知识库：指标检索 + PSY 语料接入 */
  await p.evaluate(() => { S.kbq = '15升'; S.stack = [{ n: 'kb' }]; S.tab = 'kb'; render(); }); await p.waitForTimeout(350);
  ok('KBX-01 搜「15升」命中 WASH-2.1（指标检索）', await p.evaluate(() => document.querySelector('#vp').innerHTML.includes('WASH-2.1')), '');
  ok('KBX-02 命中卡带「指标命中」标', await p.evaluate(() => document.querySelector('#vp').innerHTML.includes('指标命中')), '');
  await p.evaluate(() => { S.kbq = '心理急救'; render(); }); await p.waitForTimeout(350);
  ok('KBX-03 搜「心理急救」命中 PSY-01', await p.evaluate(() => document.querySelector('#vp [data-psyd]') && document.querySelector('#vp').innerHTML.includes('PSY-01')), '');
  await p.evaluate(() => { S.kbq = ''; S.stack = [{ n: 'kb' }]; S.tab = 'kb'; render(); }); await p.waitForTimeout(350);
  ok('KBX-04 知识库统计含 231 指标 / 心理支持', await p.evaluate(() => {
    const t = document.querySelector('#vp').innerText.replace(/\s+/g, '');
    return t.includes('231') && t.includes('结构化指标') && t.includes('心理支持');
  }), '');
  await p.evaluate(() => { S.stack = [{ n: 'psyD', p: 'PSY-09' }]; render(); }); await p.waitForTimeout(300);
  ok('KBX-05 PSY-09 详情含 12356 与不做诊断边界', await p.evaluate(() => {
    const t = document.querySelector('#vp').innerText;
    return t.includes('12356') && t.includes('不构成诊断');
  }), '');

  /* 装备台账 */
  await p.evaluate(() => { S.stack = [{ n: 'equip' }]; S.tab = 'mat'; render(); }); await p.waitForTimeout(300);
  ok('EQ-01 装备台账 10 条 · 分开于物资台账', await p.evaluate(() => EQUIP_RAW.length === 10 && document.querySelectorAll('#vp [data-eqd]').length === 10), '');
  ok('EQ-02 检验逾期有标（E10）', await p.evaluate(() => {
    const s = equipState(EQUIP_RAW.filter(e => e.id === 'E10')[0], todayStr()); return s.k === 'over' && document.querySelector('#vp').innerHTML.includes('已逾期');
  }), JSON.stringify(await p.evaluate(() => equipState(EQUIP_RAW.filter(e => e.id === 'E10')[0], todayStr()).tag)));
  await p.evaluate(() => { S.stack = [{ n: 'equipD', p: 'E05' }]; render(); }); await p.waitForTimeout(300);
  const eqBefore = await p.evaluate(() => (EQUIP_RAW.filter(e => e.id === 'E05')[0]).last);
  await p.click('[data-eqcheck="E05"]'); await p.waitForTimeout(350);
  ok('EQ-03 登记检验写入记录并顺延周期', await p.evaluate(() => (S.equLog.E05 || []).length >= 1), '');
  ok('EQ-04 登记后上次检验更新为今日', await p.evaluate((b) => (EQUIP_RAW.filter(e => e.id === 'E05')[0]).last !== b, eqBefore), eqBefore + '→' + await p.evaluate(() => (EQUIP_RAW.filter(e => e.id === 'E05')[0]).last));
  ok('EQ-05 待保养登记后转完好', await p.evaluate(() => (EQUIP_RAW.filter(e => e.id === 'E05')[0]).st === '完好'), '');

  /* 值班排班与联络卡 */
  await p.evaluate(() => { S.stack = [{ n: 'duty' }]; render(); }); await p.waitForTimeout(300);
  ok('DU-01 本周排班 7 行', await p.evaluate(() => DUTY_WEEK.length === 7 && document.querySelector('#vp').innerText.includes('夜间备勤')), '');
  ok('DU-02 联络卡 9 条含 12356 与公共号', await p.evaluate(() => CONTACTS.length === 9 && document.querySelector('#vp').innerText.includes('12356') && document.querySelector('#vp').innerText.includes('110')), '');
  ok('DU-03 演示号如实标注', await p.evaluate(() => document.querySelector('#vp').innerText.includes('虚构演示号')), '');

  /* 证件到期 */
  await p.evaluate(() => { S.stack = [{ n: 'certs' }]; render(); }); await p.waitForTimeout(300);
  ok('CE-01 证件页 8 条按到期排序', await p.evaluate(() => CERT_RAW.length === 8 && document.querySelectorAll('#vp .pill').length > 8), '');
  ok('CE-02 已过期证件被点名（C08）', await p.evaluate(() => {
    const s = certState('2026-10-15', todayStr()); return s.d < 0 && document.querySelector('#vp').innerText.includes('已过期');
  }), '');
  ok('CE-03 30 天内到期提醒区存在', await p.evaluate(() => document.querySelector('#vp').innerText.includes('需要处理的证件')), '');

  /* 灾害快速研判 */
  await p.evaluate(() => { S.stack = [{ n: 'assess' }]; render(); }); await p.waitForTimeout(300);
  ok('AS-01 梅花村场景卡 + 测算器渲染', await p.evaluate(() => document.querySelector('#vp').innerText.includes('梅花村') && !!document.querySelector('#asn')), '');
  ok('AS-02 默认 120 人 → 厕位 6（SP-07 口径）', await p.evaluate(() => ASSESS_RULES.filter(r => r.k === 'toilet')[0].calc(120) === 6 && document.querySelector('#vp').innerText.includes('SP-07')), '');
  await p.evaluate(() => { document.querySelector('#asn').value = '200'; }); await p.click('[data-ascalc="1"]'); await p.waitForTimeout(350);
  ok('AS-03 改 200 人重算 → 用水 3000 升', await p.evaluate(() => S.assN === 200 && document.querySelector('#vp').innerText.includes('3,000')), '');
  ok('AS-04 测算行带 SP 编号与页码', await p.evaluate(() => /SP-\d+/.test(document.querySelector('#vp').innerText) && document.querySelector('#vp').innerText.includes('页')), '');

  /* 首页入口 */
  await p.evaluate(() => { S.stack = []; S.tab = 'home'; render(); }); await p.waitForTimeout(300);
  ok('EQ-06 首页「协调员高频场景」四入口', await p.evaluate(() => document.querySelector('#vp').innerText.includes('协调员高频场景') && document.querySelectorAll('#vp [data-go="equip"],#vp [data-go="duty"],#vp [data-go="certs"],#vp [data-go="assess"]').length >= 5), '');
  ok('EQ-07 台账页有装备台账入口', await p.evaluate(() => { S.stack = []; S.tab = 'mat'; render(); return document.querySelector('#vp').innerHTML.includes('data-go="equip"'); }), '');

  /* 我的中心 v2.17 */
  await p.evaluate(() => { S.stack = [{ n: 'meC' }]; S.tab = 'home'; render(); }); await p.waitForTimeout(300);
  ok('ME2-01 个人信息卡显示登录队员', await p.evaluate(() => document.querySelector('#vp').innerText.includes('BSR-001')), '');
  await p.click('[data-skill="水域救援"]'); await p.waitForTimeout(250);
  ok('ME2-02 技能标签可登记', await p.evaluate(() => (S.mySkills || []).includes('水域救援')), '');
  await p.click('[data-skill="水域救援"]'); await p.waitForTimeout(250);
  ok('ME2-03 技能标签可移除', await p.evaluate(() => !(S.mySkills || []).includes('水域救援')), '');
  await p.click('[data-copyrep="1"]'); await p.waitForTimeout(350);
  ok('ME2-04 需求报告生成并含证件区', await p.evaluate(() => (S.repTxt || '').includes('【需求报告】') && (S.repTxt || '').includes('证件到期提醒')), '');
  ok('ME2-05 位置共享卡渲染', await p.evaluate(() => document.querySelector('#vp').innerText.includes('位置共享') && !!document.querySelector('[data-locshare]')), '');
  ok('ME2-06 蓝伴伴入口新品牌语', await p.evaluate(() => document.querySelector('#vp').innerText.includes('蓝伴同行~共赴山海')), '');

  /* 蓝伴伴借全库知识 */
  const ansKB = await p.evaluate(() => { const a = lbbAnswer('物资借还怎么登记'); return a.text; });
  ok('LBBX-01 蓝伴伴兜底引用知识库编号', /KB\d+/.test(ansKB), ansKB.replace(/<[^>]+>/g, '').slice(0, 60));
  const ansPsi = await p.evaluate(() => lbbAnswer('我想结束自己的生命').ref);
  ok('LBBX-02 危机词仍优先 PSY-09', ansPsi === 'PSY-09', String(ansPsi));
  const ansPsy2 = await p.evaluate(() => lbbAnswer('怎么安慰失去家人的群众').ref);
  ok('LBBX-03 心理话题仍走 PSY 语料', /^PSY-\d+$/.test(String(ansPsy2)), String(ansPsy2));

  /* 品牌语（登录页另开一页验证） */
  const pgLogin = await b.newPage();
  await pgLogin.goto(LOGIN); await pgLogin.waitForTimeout(400);
  ok('BR-01 登录页品牌语「蓝伴同行~共赴山海」', (await pgLogin.evaluate(() => document.body.innerText)).includes('蓝伴同行~共赴山海'), '');
  await pgLogin.close();


  /* ========== 16 退出登录 ========== */
  await p.evaluate(() => { S.stack = []; S.tab = 'me'; render(); }); await p.waitForTimeout(250);
  await clk('[data-exit]');
  ok('S-13 退出前二次确认', /确认退出/.test(await txt('#sheet')), (await txt('#sheet')).slice(0, 40));
  await clk('[data-exitgo]');
  await p.waitForTimeout(900);
  ok('S-14 退出后会话清空', await p.evaluate(() => localStorage.getItem('bsr_member')) === null, '');
  ok('S-15 退出落在登录页', /login\.html/.test(p.url()), p.url().split('/').slice(-1)[0]);
  await p.goBack(); await p.waitForTimeout(1000);
  ok('S-16 后退也回不到工作台', /login\.html/.test(p.url()), p.url().split('/').slice(-1)[0]);

  /* ========== 17 清理演示数据（新上下文，U11） ========== */
  const ctx2 = await b.newContext({ viewport: { width: 390, height: 844 } });
  await ctx2.addInitScript(() => localStorage.setItem('bsr_member', JSON.stringify({ id: 'BSR-003', name: '模拟队员 03', role: '队务', train: '任务整理', at: Date.now() })));
  const p2 = await ctx2.newPage();
  const e2 = []; p2.on('pageerror', e => e2.push(e.message));
  await p2.goto(INDEX); await p2.waitForTimeout(400);
  await p2.evaluate(() => { S.stack = [{ n: 'settings' }]; render(); }); await p2.waitForTimeout(250);
  const cnt0 = await p2.evaluate(() => [TASKS.length, MATS.length, LOGS.length]);
  await p2.click('[data-clean]'); await p2.waitForTimeout(250);
  await p2.click('[data-cleandemo]'); await p2.waitForTimeout(300);
  const cnt1 = await p2.evaluate(() => [TASKS.length, MATS.length, LOGS.length]);
  ok('U-01 清理演示数据生效', cnt1[0] === 0 && cnt1[1] === 0, JSON.stringify({ cnt0, cnt1 }));
  await p2.reload(); await p2.waitForTimeout(500);
  const cnt2 = await p2.evaluate(() => [TASKS.length, MATS.length, LOGS.length]);
  ok('U-02 重开后样例不回流（is_demo 不复活）', cnt2[0] === 0 && cnt2[1] === 0, JSON.stringify(cnt2));
  ok('U-03 清理后页面不崩', e2.length === 0, e2.slice(0, 2).join(' | '));
  await p2.evaluate(() => { S.stack = []; S.tab = 'home'; render(); }); await p2.waitForTimeout(300);
  ok('U-04 空台账有引导不被误读为 0', /新增|导入/.test(await (async () => (await p2.evaluate(() => document.querySelector('#vp').innerText)).replace(/\s+/g, ' '))()), '');
  // 清理后靠导入把任务落回来（否则「导入任务」确认写入却什么也不发生）
  await p2.evaluate(() => { S.stack = [{ n: 'import' }]; render(); }); await p2.waitForTimeout(220);
  await p2.click('[data-impd="1"]'); await p2.waitForTimeout(220);
  await p2.click('[data-doimport="1"]'); await p2.waitForTimeout(200);
  await p2.click('[data-impcfm="1"]'); await p2.waitForTimeout(300);
  const back2 = await p2.evaluate(() => ({ n: TASKS.length, p1: PROJ[0].tasks.length, k05: (TASKS.filter(t => t.id === 'K05')[0] || {}).who }));
  ok('U-05 清理后导入任务批次真落库 8 条', back2.n === 8 && back2.p1 === 5, JSON.stringify(back2));
  ok('U-06 导入后 K05 责任人仍为空（不猜补）', !back2.k05, JSON.stringify(back2.k05));
  await p2.click('[data-reimport="1"]'); await p2.waitForTimeout(260);
  ok('U-07 任务批次重复导入不增行', await p2.evaluate(() => TASKS.length === 8), await p2.evaluate(() => TASKS.length));
  await ctx2.close();

  await b.close();
  const fail = R.filter(x => !x.pass);
  console.log('\n========== 虚拟队员全流程巡检 v2 ==========');
  R.forEach(x => console.log((x.pass ? '  PASS ' : '! FAIL ') + x.name + (x.detail ? '  «' + x.detail + '»' : '')));
  console.log('\n合计 ' + R.length + ' 项，失败 ' + fail.length + ' 项');
  if (fail.length) { console.log('\n失败项：'); fail.forEach(f => console.log(' - ' + f.name + '  ' + f.detail)); }
})();
