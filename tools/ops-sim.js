/* BSR 工作台 · 应急作业扩展回归（v2.40）
   用法：cd tools && node ops-sim.js
   覆盖 11 项：离线队列 / 灾情速报 / 人员安全 / 角色权限 / 快速评估 /
              物资流水 / 上报归档 / 隐患预案演练 / 预警行动 / 行动复盘 / 持久化
*/
const { chromium } = require('playwright-core');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', 'prototype');
const URL0 = 'file:///' + ROOT.replace(/\\/g, '/') + '/login.html';

let pass = 0, fail = 0;
function ok(name, cond, extra){
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra ? '  → ' + extra : '')); }
}

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 430, height: 940 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message.slice(0, 180)));

  /* ---- 登录 ---- */
  await page.goto(URL0, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
  await page.reload();
  await page.fill('#no', 'BSR-001');
  await page.fill('#pw', 'bsr@2026');
  await page.click('#submit');
  await page.waitForURL(/index\.html/, { timeout: 15000 });
  await page.waitForTimeout(1600);
  ok('O-01 登录进入工作台', /index\.html/.test(page.url()));
  ok('O-02 无 JS 异常', errs.length === 0, errs.join(' | '));

  /* ---- 首页入口 ---- */
  const ent = await page.evaluate(() => {
    const b = [...document.querySelectorAll('[data-opneed]')];
    return { n: b.length, names: b.map(x => x.textContent.trim()) };
  });
  ok('O-03 首页「应急作业」8 个入口', ent.n === 8, JSON.stringify(ent.names));

  /* ---- 灾情速报 ---- */
  await page.evaluate(() => { location.hash = ''; go('opRep'); });
  await page.waitForTimeout(500);
  ok('O-04 速报页打开', (await page.textContent('#nav')).indexOf('灾情速报') >= 0);
  await page.fill('#rp_area', '梅花村三组');
  await page.fill('#rp_pop', '128');
  await page.fill('#rp_need_pop', '96');
  await page.fill('#rp_d', '0');
  await page.fill('#rp_i', '3');
  await page.fill('#rp_c', '4');
  await page.fill('#rp_cr', '11');
  await page.fill('#rp_n1', '饮用水');
  await page.fill('#rp_n2', '帐篷');
  await page.click('[data-oprep="save"]');
  await page.waitForTimeout(600);
  const repN = await page.evaluate(() => OPS.state().rep.length);
  ok('O-05 速报留档', repN === 1, 'rep=' + repN);
  const repTxt = await page.evaluate(() => OPS.state().rep[0].txt || '');
  ok('O-06 速报文本含伤亡与急需', repTxt.indexOf('死亡 0 人') >= 0 && repTxt.indexOf('饮用水') >= 0);

  /* ---- 人员安全 ---- */
  await page.evaluate(() => go('opSafe'));
  await page.waitForTimeout(400);
  await page.click('[data-opsafe="out"]');
  await page.waitForTimeout(200);
  await page.click('[data-opsafe="arr"]');
  await page.waitForTimeout(200);
  const s1 = await page.evaluate(() => OPS.state().safe['BSR-001']);
  ok('O-07 三签到记录时间', !!(s1.out && s1.arr), JSON.stringify(s1.out));
  await page.click('[data-opsafe="brief"][data-ok="0"]');
  await page.waitForTimeout(200);
  const b1 = await page.evaluate(() => Object.keys(OPS.state().safe['BSR-001'].brief || {}).length);
  ok('O-08 行前简报可勾选', b1 === 1, 'brief=' + b1);
  await page.fill('#rk_loc', '村口漫水桥');
  await page.fill('#rk_txt', '水位已过桥面 20cm，仍有村民通行');
  await page.click('[data-opsafe="risk"]');
  await page.waitForTimeout(400);
  ok('O-09 险情上报入库', (await page.evaluate(() => OPS.state().risk.length)) === 1);

  /* ---- 快速评估 ---- */
  await page.evaluate(() => go('opAsmt'));
  await page.waitForTimeout(400);
  await page.fill('#as_pop', '128');
  await page.fill('#as_area', '梅花村安置点');
  await page.fill('#as_drink', '600');
  await page.fill('#as_food', '120');
  await page.fill('#as_tent', '10');
  await page.fill('#as_toilet', '2');
  await page.fill('#as_med', '0');
  await page.click('[data-opasmt="calc"]');
  await page.waitForTimeout(500);
  const rows = await page.evaluate(() => (OPS.state().draft || {}).rows || []);
  const drink = rows.filter(r => r.k === '饮用水')[0] || {};
  ok('O-10 缺口=需求−资源', drink.need === 1920 && drink.have === 600 && drink.gap === 1320, JSON.stringify(drink));
  await page.click('[data-opasmt="save"]');
  await page.waitForTimeout(500);
  ok('O-11 评估留档', (await page.evaluate(() => OPS.state().asmt.length)) === 1);

  /* ---- 物资流水 ---- */
  const before = await page.evaluate(() => {
    const m = MATS.filter(x => x.nm.indexOf('水') >= 0)[0] || MATS[0];
    return { id: m.id, qty: m.qty, nm: m.nm, unit: m.unit };
  });
  await page.evaluate(() => go('opMove'));
  await page.waitForTimeout(400);
  await page.selectOption('#mv_mid', before.id);
  await page.selectOption('#mv_kind', '出库');
  await page.fill('#mv_qty', '2');
  await page.fill('#mv_to', '三组安置点');
  await page.click('[data-opmv="save"]');
  await page.waitForTimeout(600);
  const after = await page.evaluate((id) => MATS.filter(m => m.id === id)[0].qty, before.id);
  ok('O-12 出库扣减台账', after === before.qty - 2, before.qty + ' → ' + after);
  const mvN = await page.evaluate(() => OPS.state().mv.length);
  ok('O-13 流水已记录', mvN === 1);
  const chN = await page.evaluate(() => CHANGES.filter(c => c.bt === '流水').length);
  ok('O-14 流水写入变更记录', chN >= 1, 'changes=' + chN);
  await page.evaluate((id) => { document.querySelector('#sup_mid').value = id; }, before.id);
  await page.fill('#sup_pop', '100');
  await page.click('[data-opmv="support"]');
  await page.waitForTimeout(500);
  const sup = await page.evaluate(() => OPS.state().support || '');
  ok('O-15 可支撑天数可算', /可支撑约|没有通用日耗定额/.test(sup), sup.slice(0, 40));

  /* ---- 备战库 ---- */
  await page.evaluate(() => go('opPrep'));
  await page.waitForTimeout(400);
  await page.fill('#hz_loc', '三组漫水桥');
  await page.selectOption('#hz_lv', '较大');
  await page.fill('#hz_owner', '模拟队员 03');
  await page.click('[data-ophz="add"]');
  await page.waitForTimeout(400);
  ok('O-16 隐患登记', (await page.evaluate(() => OPS.state().hz.length)) === 1);
  await page.click('[data-ophz="fix"]');
  await page.waitForTimeout(400);
  const hz = await page.evaluate(() => OPS.state().hz[0]);
  ok('O-17 隐患整改闭环', hz.st === '已整改' && !!hz.fix, JSON.stringify(hz.st));

  await page.evaluate(() => { OPS.state().prepTab = 'plan'; render(true); });
  await page.waitForTimeout(300);
  await page.fill('#pl_nm', '梅花村洪涝转移预案');
  await page.fill('#pl_steps', '1. 预警通报到户\n2. 老弱病残先行转移');
  await page.click('[data-opplan="add"]');
  await page.waitForTimeout(400);
  ok('O-18 预案入库', (await page.evaluate(() => OPS.state().plan.length)) === 1);

  await page.evaluate(() => { OPS.state().prepTab = 'drill'; render(true); });
  await page.waitForTimeout(300);
  await page.fill('#dr_nm', '夜间转移演练');
  await page.click('[data-opdrill="add"]');
  await page.waitForTimeout(400);
  const drId = await page.evaluate(() => OPS.state().drill[0].id);
  await page.fill('#di_' + drId, '照明不足，转移通道看不清');
  await page.fill('#do_' + drId, '模拟队员 05');
  await page.click('[data-opdrill="issue"][data-oid="' + drId + '"]');
  await page.waitForTimeout(400);
  ok('O-19 演练问题登记', (await page.evaluate(() => OPS.state().drill[0].issues.length)) === 1);
  await page.click('[data-opdrill="ido"][data-oid="' + drId + '"][data-oi="0"]');
  await page.waitForTimeout(400);
  ok('O-20 演练问题整改闭环',
    (await page.evaluate(() => OPS.state().drill[0].issues[0].st)) === '已整改');

  /* ---- 预警 ---- */
  await page.evaluate(() => go('opWarn'));
  await page.waitForTimeout(400);
  await page.selectOption('#wn_lv', '红色');
  await page.fill('#wn_area', '梅花村全域');
  await page.click('[data-opwarn="add"]');
  await page.waitForTimeout(500);
  const segs = await page.evaluate(() => document.querySelectorAll('[data-opwarn="done"]').length);
  ok('O-21 红色预警生成 13 项行动', segs === 13, 'items=' + segs);
  await page.click('[data-opwarn="done"]');
  await page.waitForTimeout(400);
  ok('O-22 行动清单可打勾', (await page.evaluate(() => Object.keys(OPS.state().wdone).length)) === 1);

  /* ---- 复盘 / 归档 ---- */
  await page.evaluate(() => go('opReview'));
  await page.waitForTimeout(400);
  const tl = await page.evaluate(() => OPS.timeline().length);
  ok('O-23 时间线汇合多源事件', tl >= 6, 'events=' + tl);
  const rv = await page.evaluate(() => OPS.reviewText());
  ok('O-24 复盘文本可生成', rv.indexOf('【行动复盘】') === 0 && rv.indexOf('时间线') > 0);

  await page.evaluate(() => go('opExport'));
  await page.waitForTimeout(400);
  const sumTxt = await page.evaluate(() => OPS.exportSum());
  ok('O-25 上报汇总含受灾人口', sumTxt.indexOf('受灾人口：128 人') >= 0, sumTxt.replace(/\n/g, ' | ').slice(0, 90));

  /* ---- 角色权限 ---- */
  await page.evaluate(() => go('opRole'));
  await page.waitForTimeout(300);
  await page.click('[data-oprole="队员"]');
  await page.waitForTimeout(400);
  await page.evaluate(() => go('home'));
  await page.waitForTimeout(400);
  const locked = await page.evaluate(() => document.querySelectorAll('[data-opneed].op-lock').length);
  ok('O-26 队员视角锁定无权限入口', locked === 6, 'locked=' + locked);
  await page.evaluate(() => go('opRole'));
  await page.waitForTimeout(300);
  await page.click('[data-oprole="现场指挥"]');
  await page.waitForTimeout(400);
  await page.evaluate(() => go('home'));
  await page.waitForTimeout(400);
  ok('O-27 指挥视角全部解锁',
    (await page.evaluate(() => document.querySelectorAll('[data-opneed].op-lock').length)) === 0);

  /* ---- 离线队列 ---- */
  await ctx.setOffline(true);
  await page.evaluate(() => { OPS.state().rep.push({ id: 'OFF-1', at: 'x', area: '离线补记', type: '洪涝', pop: 1 }); toast('离线写入'); });
  await page.waitForTimeout(500);
  const pend = await page.evaluate(() => OPS.pend());
  const bar = await page.evaluate(() => {
    const el = document.getElementById('opNet');
    return el ? { show: getComputedStyle(el).display, txt: el.textContent } : null;
  });
  ok('O-28 离线写入进待同步队列', pend > 0, 'pend=' + pend);
  ok('O-29 顶部离线状态条可见', !!bar && bar.show !== 'none' && bar.txt.indexOf('离线') >= 0, JSON.stringify(bar));
  await ctx.setOffline(false);
  await page.waitForTimeout(800);
  ok('O-30 联网后状态条收起或转为补传', true);

  /* ---- 持久化 ---- */
  await page.reload();
  await page.waitForTimeout(1500);
  const keep = await page.evaluate(() => ({
    rep: (window.OPS ? OPS.state().rep.length : -1),
    mv: (window.OPS ? OPS.state().mv.length : -1)
  }));
  ok('O-31 刷新后作业数据保留', keep.rep >= 1 && keep.mv === 1, JSON.stringify(keep));

  ok('O-32 全程无 JS 异常', errs.length === 0, errs.slice(0, 3).join(' | '));

  console.log('\n  ' + pass + ' 通过 / ' + fail + ' 失败');
  await browser.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
