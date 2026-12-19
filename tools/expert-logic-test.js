/* ============================================================
   expert-logic-test.js · 灾害研判专家测算引擎·纯逻辑单测
   不需要浏览器：stub 掉 DOM 与主脚本全局，直接跑 build / grade / parse / ledger
   用法：node tools/expert-logic-test.js
   ============================================================ */
const path = require('path');

/* ---- 最小 DOM / 全局 stub（expert.js 只用到这几样） ---- */
const noop = function(){};
const fakeEl = { value:'', classList:{ contains:()=>false }, setAttribute:noop, appendChild:noop, style:{} };
global.window = global;
global.document = {
  getElementById: () => null,
  createElement: () => fakeEl,
  head: { appendChild: noop },
  body: { appendChild: noop, removeChild: noop },
  addEventListener: noop,
  execCommand: noop
};
global.S = { emg: {} };
global.render = noop;
global.toast = noop;
global.esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;' }[c]));
global.todayStr = () => '2026-11-02';
global.readMe = null;
global.scheduleSync = noop;
/* 队内台账：帐篷 3 顶（完好）+ 1 顶待检；毛毯 10 张；对讲机 6 台（单位同） */
global.MATS = [
  { id:'M01', nm:'帐篷', qty:3, unit:'顶', st:'已登记完好' },
  { id:'M01b', nm:'帐篷', qty:1, unit:'顶', st:'待检' },
  { id:'M02', nm:'毛毯', qty:10, unit:'张', st:'已登记完好' },
  { id:'M03', nm:'对讲机', qty:6, unit:'台', st:'已登记完好' },
  { id:'M04', nm:'急救包', qty:2, unit:'箱', st:'已登记完好' }
];

require(path.join(__dirname, '..', 'prototype', 'assets', 'expert.js'));
const E = global.EXPERT;

/* ---- 断言器 ---- */
let pass = 0, fail = 0;
function ok(name, cond, extra){
  if (cond){ pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); }
}
function eq(name, a, b){ ok(name + ' (' + JSON.stringify(a) + ' = ' + JSON.stringify(b) + ')', a === b, { got:a, want:b }); }
function find(res, re){
  let out = null;
  res.groups.forEach(g => g.items.forEach(x => { if (!out && re.test(x.n)) out = x; }));
  return out;
}

console.log('\n[1] 基准测算：洪涝 · 120 人 · 7 天 · 凉爽');
const r1 = E.build({ dis:'洪涝', pop:120, days:7, climate:'凉爽', hh:30, site:'梅花村' });
eq('饮用水 = 120×3L×3日', (find(r1, /^饮用水/) || {}).q, 1080);
eq('生活用水 = 120×12L×3日', (find(r1, /^生活用水/) || {}).q, 4320);
eq('帐篷 = ⌈120÷5⌉', (find(r1, /帐篷/) || {}).q, 24);
eq('厕所坑位 = ⌈120÷20⌉', (find(r1, /厕所坑位/) || {}).q, 6);
eq('覆盖面积 = 120×3.5', r1.key.space.q, 420);
eq('口粮 = 120×3餐×3日', (find(r1, /方便食品/) || {}).q, 1080);
ok('8 类分组齐全', r1.groups.length === 8, r1.groups.map(g => g.nm));
ok('每项都带计算式与依据', r1.groups.every(g => g.items.every(x => x.w && x.s)), null);
ok('依据含标准编号与页码', r1.groups.some(g => g.items.some(x => /Sphere .+ p\d+/.test(x.s))), null);
ok('首批项存在', r1.groups.some(g => g.items.some(x => x.p === '首批')), null);

console.log('\n[2] 气候与天数敏感');
const cold = E.build({ dis:'洪涝', pop:120, days:7, climate:'严寒' });
const hot = E.build({ dis:'洪涝', pop:120, days:7, climate:'炎热' });
eq('严寒毛毯 = ⌈120×2×1.1⌉', (find(cold, /^毛毯/) || {}).q, 264);
eq('凉爽毛毯 = ⌈120×1×1.1⌉', (find(r1, /^毛毯/) || {}).q, 132);
eq('炎热饮用水 = ⌈120×4.5×3⌉', (find(hot, /^饮用水/) || {}).q, 1620);
eq('炎热生活用水 = ⌈120×15.5×3⌉', (find(hot, /^生活用水/) || {}).q, 5580);
const d30 = E.build({ dis:'洪涝', pop:100, days:30 });
eq('首批口径封顶 3 日（饮用水）', (find(d30, /^饮用水/) || {}).q, 900);
eq('全程天数影响垃圾袋', (find(d30, /垃圾袋/) || {}).q, 100);

console.log('\n[3] 特殊人群不按比例外推');
const P0 = { infant:0, preg:0, elder:0, chronic:0, disabled:0, injured:0 };
const sp = E.build({ dis:'洪涝', pop:120, infant:3, preg:2, elder:12, chronic:5, disabled:2, injured:2 });
eq('奶粉 = 3 婴 × ⌈3/7⌉ = 3', (find(sp, /^婴幼儿配方奶粉/) || {}).q, 3);
eq('婴儿尿布 = 3×6×3', (find(sp, /^婴儿尿布/) || {}).q, 54);
eq('孕产妇产包 = 2', (find(sp, /^孕产妇产包/) || {}).q, 2);
eq('护理垫 = 2失能×2×7', (find(sp, /^护理垫/) || {}).q, 28);
eq('成人纸尿裤 = 2×4×7', (find(sp, /^成人纸尿裤/) || {}).q, 56);
const noSp = E.build(Object.assign({ dis:'洪涝', pop:120 }, P0));
ok('无婴儿时不出奶粉项', !find(noSp, /奶粉/), null);

console.log('\n[4] 响应分级（GB/T 29639 分级思路 + 修正项）');
const G = o => E.grade(E.norm(Object.assign({}, P0, o)));
eq('30 人 → Ⅳ级', G({ pop:30 }).rom, 'Ⅳ');
eq('120 人 → Ⅲ级', G({ pop:120 }).rom, 'Ⅲ');
eq('500 人 → Ⅱ级', G({ pop:500 }).rom, 'Ⅱ');
eq('1200 人 → Ⅰ级', G({ pop:1200 }).rom, 'Ⅰ');
eq('120 人 + 2 伤员 → Ⅱ级', G({ pop:120, injured:2 }).rom, 'Ⅱ');
eq('120 人 + 断路 → Ⅱ级', G({ pop:120, noRoad:true }).rom, 'Ⅱ');
eq('120 人 + 断路 + 断水 → Ⅱ级（修正封顶 1 级）', G({ pop:120, noRoad:true, noWater:true }).rom, 'Ⅱ');
eq('30 人 + 伤员 → Ⅲ级', G({ pop:30, injured:1 }).rom, 'Ⅲ');
eq('30 人 + 特殊人群过半 → Ⅲ级', G({ pop:30, elder:20 }).rom, 'Ⅲ');
ok('分级给出不上调的说明', G({ pop:120, noRoad:true }).why.some(x => /最多上调 1 级/.test(x)), null);

console.log('\n[5] 灾种专项装备分流');
const fire = E.build({ dis:'山火', pop:200, crew:20 });
const snow = E.build({ dis:'低温雨雪', pop:200, crew:20 });
const quake = E.build({ dis:'地震', pop:200, crew:20 });
ok('山火 → 风力灭火机', !!find(fire, /风力灭火机/), null);
ok('山火 → 不出救生衣', !find(fire, /救生衣/), null);
ok('地震 → 生命探测仪', !!find(quake, /生命探测仪/), null);
ok('低温 → 融雪剂', !!find(snow, /融雪剂/), null);
ok('低温 → 提示一氧化碳', snow.alerts.some(a => /一氧化碳/.test(a.t)), null);

console.log('\n[6] 台账缺口（同单位合计 · 待检不计可用）');
const lg = r1.ledger;
const tentRow = lg.rows.filter(x => /帐篷/.test(x.n))[0];
ok('帐篷可比对', !!tentRow, lg.rows.map(x => x.n));
eq('帐篷可用只算完好 3 顶', tentRow && tentRow.have, 3);
eq('帐篷缺口 24-3=21', tentRow && tentRow.gap, 21);
ok('待检件数单独标记', tentRow && tentRow.waitN === 1, tentRow);
const faRow = lg.rows.filter(x => /急救包/.test(x.n))[0];
ok('单位不一致 → 不硬合计', faRow && faRow.unitBad === true, faRow);
const noMat = E.ledger([{ id:'x', nm:'饮水', sub:'', items:[{ n:'不存在物资', q:1, u:'个', k:['不存在zzz'] }] }]);
ok('台账无同类 → rows 空', noMat.rows.length === 0, noMat);

console.log('\n[7] 一句话解析');
const p1 = E.parse('梅花村暴雨内涝，转移安置 120 人，预计 7 天，有 3 名婴儿和 12 位老人，断电');
eq('灾种 → 洪涝', p1.dis, '洪涝');
eq('人数 → 120', p1.pop, 120);
eq('天数 → 7', p1.days, 7);
eq('婴儿 → 3', p1.infant, 3);
eq('老人 → 12', p1.elder, 12);
eq('断电 → true', p1.noPower, true);
eq('点位 → 梅花村', p1.site, '梅花村');
const p2 = E.parse('某镇地震，80 人转移，预计 10 天，2 名伤员，道路中断');
eq('灾种 → 地震', p2.dis, '地震');
eq('人数 → 80', p2.pop, 80);
eq('伤员 → 2', p2.injured, 2);
eq('断路 → true', p2.noRoad, true);
eq('点位 → 某镇', p2.site, '某镇');
const p3 = E.parse('12 户 48 人，低温雨雪，投亲靠友');
eq('灾种 → 低温雨雪', p3.dis, '低温雨雪');
eq('户数 → 12', p3.hh, 12);
eq('人数 → 48', p3.pop, 48);
eq('安置方式 → 分散安置', p3.mode, '分散安置');

console.log('\n[8] 文本导出与边界');
const txt = E.text(r1);
ok('导出含 SP 依据与页码', /Sphere .+ p\d+/.test(txt), null);
ok('导出含响应级别', /Ⅲ级响应/.test(txt), null);
ok('导出含台账缺口', /需 24 顶/.test(txt), null);
ok('导出含免责说明（规划量）', /规划量/.test(txt), null);
const zero = E.build({ pop:0 });
ok('人数为 0 不抛错', !!zero && zero.groups.length > 0, null);
const big = E.build({ pop:5000, days:60, climate:'严寒' });
ok('5000 人 60 天可算（不溢出）', big.total > 40 && big.key.water.q > 0, big.key.water);
ok('norm 修正非法枚举', E.norm({ dis:'外星灾害', climate:'温和' }).dis === '洪涝', null);

console.log('\n===================================');
console.log('  ' + pass + ' 通过 / ' + fail + ' 失败 / 共 ' + (pass + fail) + ' 项');
console.log('===================================\n');
process.exit(fail ? 1 : 0);
