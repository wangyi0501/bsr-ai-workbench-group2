/* ============================================================
   BSR 工作台 · 灾害研判专家测算引擎  v2.41
   把「安全生产应急管理专家」的研判方法嵌入灾害测算：
   风险源（灾种+现场条件）→ 需求测算（Sphere 关键指标）→
   分级（GB/T 29639 响应分级思路）→ 分类物资配置 → 台账缺口 → 处置提示

   本文件在 ops.js 之后加载，复用主脚本全局：
     S render toast todayStr MATS ASSESS_RULES ASSESS_CASE esc
   输入：灾种 / 安置人数 / 户数 / 天数 / 气候 / 安置方式 /
         特殊人群（婴儿·孕妇·老人·慢病·失能）/ 伤员 / 作业队员 / 现场条件
   输出：响应级别 + 8 类物资配置清单 + 台账缺口 + 专家提示 + 可复制文本

   口径原则：
   1) 每一条配置量都带计算式与依据编号，可回核；
   2) 测算为规划量（planning figure），不是采购定案；
   3) 现场人数与特殊人群需求必须复核后才可下单/调拨。
   ============================================================ */
(function(){
'use strict';
if (typeof S === 'undefined' || typeof render !== 'function') return;

/* ------------------------------------------------------------
   0. 样式（纯平，与 v2.31 主视觉一致：救援蓝 #0F5FA8 / 警示橙 #F08A24）
   ------------------------------------------------------------ */
const CSS = [
'.ex-hd{background:#0F4C8C;color:#fff;border-radius:12px;margin:10px 12px 0;padding:14px}',
'.ex-hd h2{font-size:15px;font-weight:700;margin:0;letter-spacing:.01em}',
'.ex-hd p{font-size:11.2px;line-height:1.72;color:#C9DDEC;margin:6px 0 0}',
'.ex-tags{display:flex;gap:6px;margin-top:10px;flex-wrap:wrap}',
'.ex-tags span{font-size:9.4px;border:.5px solid rgba(255,255,255,.45);border-radius:9px;padding:2px 8px;color:#DCE9F6}',
'.ex-ta{width:100%;box-sizing:border-box;border:1px solid #E2E9F3;background:#F7F9FC;border-radius:10px;',
'padding:9px 11px;font:12.4px/1.62 inherit;color:#0C1B2E;min-height:64px;resize:vertical;outline:none;-webkit-appearance:none}',
'.ex-ta:focus{border-color:#0F5FA8;background:#fff;box-shadow:0 0 0 3px rgba(15,95,168,.10)}',
'.ex-f{display:block;margin:0 0 9px}',
'.ex-l{display:block;font-size:10.4px;color:#6B7E95;margin:0 0 4px}',
'.ex-i,.ex-s{width:100%;box-sizing:border-box;border:1px solid #E2E9F3;background:#F7F9FC;border-radius:10px;',
'padding:8.5px 10px;font:12.4px/1.5 inherit;color:#0C1B2E;outline:none;-webkit-appearance:none}',
'.ex-i:focus,.ex-s:focus{border-color:#0F5FA8;background:#fff;box-shadow:0 0 0 3px rgba(15,95,168,.10)}',
'.ex-r2{display:flex;gap:8px}.ex-r2>*{flex:1;min-width:0}',
'.ex-r3{display:flex;gap:6px}.ex-r3>*{flex:1;min-width:0}',
'.ex-chk{display:flex;align-items:center;gap:6px;font-size:11.4px;color:#3C5069;padding:7px 8px;',
'border:1px solid #E2E9F3;border-radius:9px;background:#fff;cursor:pointer;text-align:left;line-height:1.4}',
'.ex-chk.on{border-color:#0F5FA8;background:#EAF2FE;color:#0F5FA8;font-weight:600}',
'.ex-chk i{font-style:normal;font-size:10px;color:#B9C7D8}',
'.ex-chk.on i{color:#0F5FA8}',
'.ex-lv{display:flex;align-items:center;gap:11px;background:#FDF3E7;border:.5px solid #F3D8B4;border-radius:11px;padding:11px 12px}',
'.ex-lv b{font-size:20px;font-weight:700;color:#A75B07;line-height:1;flex:0 0 auto}',
'.ex-lv div{flex:1;min-width:0}',
'.ex-lv .t{font-size:12px;font-weight:600;color:#8A5A10}',
'.ex-lv .s{font-size:10.2px;color:#A6752C;line-height:1.55;margin-top:2px}',
'.ex-it{display:flex;gap:8px;padding:7px 0;border-bottom:.5px solid #F2F6FB;align-items:flex-start}',
'.ex-it:last-child{border-bottom:0}',
'.ex-nm{flex:1;min-width:0;font-size:11.6px;color:#0C1B2E;line-height:1.5}',
'.ex-wh{font-size:9.5px;color:#93A3B6;margin-top:2px;line-height:1.5;word-break:break-word}',
'.ex-q{flex:0 0 auto;text-align:right;font-family:var(--mono);font-size:12.4px;font-weight:600;color:#0F5FA8;min-width:78px}',
'.ex-q i{display:block;font-style:normal;font-size:9.2px;color:#93A3B6;font-weight:400;margin-top:1px}',
'.ex-g{padding:11px 13px 6px}',
'.ex-g h4{margin:0 0 2px;font-size:11.8px;font-weight:700;color:#0C1B2E;display:flex;align-items:center;gap:6px}',
'.ex-g h4 em{font-style:normal;font-size:9.4px;font-weight:600;color:#0F5FA8;background:#EAF2FE;border-radius:8px;padding:1px 6px}',
'.ex-g .sub{font-size:9.6px;color:#93A3B6;margin:0 0 5px}',
'.ex-lg{display:flex;gap:6px;font-size:10.8px;padding:4px 0;border-bottom:.5px solid #F2F6FB}',
'.ex-lg:last-child{border-bottom:0}',
'.ex-lg .a{flex:1;min-width:0;color:#3C5069}',
'.ex-lg .b{width:74px;text-align:right;font-family:var(--mono);color:#93A3B6}',
'.ex-lg .c{width:66px;text-align:right;font-family:var(--mono);font-weight:600}',
'.ex-sum{display:flex;gap:6px;margin:0 12px}',
'.ex-sum>div{flex:1;background:#fff;border:.5px solid #E6ECF5;border-radius:11px;padding:9px 4px;text-align:center;min-width:0}',
'.ex-sum b{display:block;font-size:14px;font-weight:700;font-variant-numeric:tabular-nums;color:#0F5FA8;line-height:1.2;white-space:nowrap}',
'.ex-sum span{display:block;font-size:8.8px;color:#93A3B6;margin-top:3px;white-space:nowrap}',
'.ex-al{margin:0 0 8px;background:#FDF3E7;border:.5px solid #F3D8B4;border-radius:10px;padding:9px 11px;',
'font-size:11px;line-height:1.72;color:#8A5A10}',
'.ex-al b{color:#A75B07}',
'.ex-al.ok{background:#E8F6F0;border-color:#C6E8D8;color:#0C6B4E}',
'.ex-al.ok b{color:#0C8F63}',
'@media print{.ex-noprint{display:none!important}}'
].join('\n');

(function injectCss(){
  try{
    if (document.getElementById('exCss')) return;
    const st = document.createElement('style');
    st.id = 'exCss'; st.textContent = CSS;
    document.head.appendChild(st);
  }catch(e){}
})();

/* ------------------------------------------------------------
   1. 依据与枚举
   ------------------------------------------------------------ */
const STDS = [
  { k:'SP',  nm:'Sphere 手册（2018）关键指标', use:'用水 / 卫生 /  shelter / 营养 的最低人均量' },
  { k:'GB',  nm:'GB/T 29639-2020', use:'应急资源调查与保障措施、响应分级要求' },
  { k:'GB2', nm:'GB/T 38565-2020', use:'应急物资分类与编码框架（本页 8 类分组的划分依据）' },
  { k:'GB3', nm:'《国家自然灾害救助应急预案》', use:'I–IV 级响应的救助规模对应关系' }
];

/* 灾种：处置重点与专项装备由这里分流 */
const DIS = {
  '洪涝':     { kw:['洪','内涝','暴雨','水淹','积水','决堤','水灾','涨水'], risk:'水域' },
  '地震':     { kw:['地震','余震','震区','震后'], risk:'建筑' },
  '滑坡泥石流':{ kw:['滑坡','泥石流','塌方','山体','崩滑'], risk:'坡体' },
  '山火':     { kw:['山火','森林火','林火','野火','山林火灾'], risk:'火场' },
  '低温雨雪': { kw:['低温','雨雪','冰冻','寒潮','冰雪','冻雨','暴雪'], risk:'严寒' },
  '风雹台风': { kw:['台风','风雹','冰雹','大风','风暴','飓风','龙卷'], risk:'风害' },
  '干旱缺水': { kw:['干旱','旱情','缺水','断水'], risk:'水源' },
  '其他':     { kw:[], risk:'通用' }
};
const DIS_KEYS = Object.keys(DIS);
const CLIMATES = ['严寒', '凉爽', '炎热'];
const MODES = ['集中安置点', '分散安置', '投亲靠友'];
const ROLE_GROUPS = [
  { id:'water', nm:'饮水与食品', sub:'Sphere WASH / FSN 关键指标 · 首批按 72 小时' },
  { id:'shelter', nm:'住宿与保暖', sub:'Sphere SHEL-3 / SHEL-4 · 覆盖面积与铺盖' },
  { id:'wash', nm:'卫生与厕所', sub:'Sphere WASH-3 · 20 人/坑位、250 人/龙头' },
  { id:'med', nm:'医疗与急救', sub:'按 5% 日就诊率配药，急救包按 50 人/套' },
  { id:'power', nm:'照明与电力', sub:'夜间作业与安置点安全照明' },
  { id:'comm', nm:'通信与信息', sub:'指挥通信不依赖公网' },
  { id:'ops', nm:'救援与作业装备', sub:'按作业队员数与灾种专项配置' },
  { id:'special', nm:'特殊人群与管理后勤', sub:'婴儿 / 孕妇 / 老人 / 失能 · 消防与登记' }
];

const DEF = {
  site:'梅花村安置点', dis:'洪涝', pop:120, hh:30, days:7,
  climate:'凉爽', mode:'集中安置点', crew:20,
  infant:3, preg:0, elder:12, chronic:5, disabled:1, injured:0,
  noWater:false, noPower:true, noRoad:false, noComm:false,
  by:''
};

/* ------------------------------------------------------------
   2. 测算
   ------------------------------------------------------------ */
function clone(o){ return JSON.parse(JSON.stringify(o)); }
function ci(n){ return Math.ceil(n - 1e-9); }
function maxi(a, b){ return Math.max(a, b); }

function norm(inp){
  const o = clone(DEF);
  if (inp && typeof inp === 'object'){
    Object.keys(inp).forEach(function(k){ if (inp[k] !== undefined && inp[k] !== null) o[k] = inp[k]; });
  }
  o.pop = Math.max(0, Math.round(+o.pop || 0));
  o.hh = Math.max(0, Math.round(+o.hh || 0)) || ci(o.pop / 4);
  o.days = Math.min(60, Math.max(1, Math.round(+o.days || 7)));
  ['infant','preg','elder','chronic','disabled','injured'].forEach(function(k){
    o[k] = Math.max(0, Math.round(+o[k] || 0));
  });
  o.crew = Math.max(1, Math.round(+o.crew || 0)) || maxi(10, ci(o.pop * 0.08));
  if (DIS_KEYS.indexOf(o.dis) < 0) o.dis = '洪涝';
  if (CLIMATES.indexOf(o.climate) < 0) o.climate = '凉爽';
  if (MODES.indexOf(o.mode) < 0) o.mode = '集中安置点';
  ['noWater','noPower','noRoad','noComm'].forEach(function(k){ o[k] = !!o[k]; });
  if (!o.site) o.site = '未命名场景';
  if (o.hh > o.pop) o.hh = ci(o.pop / 4);
  return o;
}

/* 单条配置项：n 名称 / q 数量 / u 单位 / w 计算式 / s 依据 / p 批次 / k 台账关键词 */
function it(arr, n, q, u, w, s, p, k, note){
  q = Math.round(+q || 0);
  if (!(q > 0)) return;
  arr.push({ n:n, q:q, u:u, w:w, s:s, p:p || '全程', k:k ? (Array.isArray(k) ? k : [k]) : [], note:note || '' });
}

function build(raw){
  const i = norm(raw);
  const p = i.pop, days = i.days, p3 = Math.min(days, 3);
  const cold = i.climate === '严寒', hot = i.climate === '炎热';
  const dis = i.dis, crew = i.crew, hh = i.hh;
  const kids = i.infant + (i.disabled ? 1 : 0);
  const G = {};
  ROLE_GROUPS.forEach(function(g){ G[g.id] = []; });

  /* --- 饮水与食品 --- */
  const drinkL = hot ? 4.5 : 3;          /* 饮用（含少量冲调），Sphere WASH-2.1 15L/人/日 中的饮用部分 */
  const domL = hot ? 15.5 : 12;          /* 炊事 + 基本卫生 */
  it(G.water, '饮用水（瓶装 / 水车）', ci(p * drinkL * p3), 'L',
    p + ' 人 × ' + drinkL + ' L × ' + p3 + ' 日', 'Sphere WASH-2.1 · p134', '首批', ['水','矿泉水'],
    '全程 ' + days + ' 日共 ' + ci(p * drinkL * days).toLocaleString('zh-CN') + ' L；瓶装按 550 ml 折算约 ' +
    ci(p * drinkL * p3 / 0.55).toLocaleString('zh-CN') + ' 瓶');
  it(G.water, '生活用水（炊事 + 清洁）', ci(p * domL * p3), 'L',
    p + ' 人 × ' + domL + ' L × ' + p3 + ' 日', 'Sphere WASH-2.1 · p134（15 L/人/日 合计口径）', '首批', ['水'],
    '合计 15 L/人/日；炎热气候按 20 L/人/日 上调');
  it(G.water, '储水桶 / 折叠水袋（20 L）', ci(p * 3 / 20), '个',
    '按 20 L/人 三日周转：' + p + ' × 3 ÷ 20', 'Sphere WASH-2.2 · p137', '首批', ['水桶','水袋','储水']);
  it(G.water, '净水片 / 消毒片', ci(p * 15 * p3 / 20), '片',
    '1 片 / 20 L × 总用水量', 'Sphere WASH-2.3 水处理 · p139', '首批', [],
    '浑浊水先沉淀再投药；余氯 0.2–0.5 mg/L 方可饮用');
  it(G.water, '方便食品 / 自热主食', ci(p * 3 * p3), '份',
    p + ' 人 × 3 餐 × ' + p3 + ' 日（500 kcal/份）', 'Sphere FSN-6.1 · p257（2100 kcal/人/日）', '首批', ['口粮','食品','方便面','饼干'],
    '按 2100 kcal/人/日 折 5 份（3 主餐 + 2 加餐）');
  it(G.water, '能量加餐（压缩饼干 / 能量棒）', ci(p * 2 * p3), '份',
    p + ' 人 × 2 份 × ' + p3 + ' 日', 'Sphere FSN-6.1 · p257', '首批', ['饼干','能量']);
  it(G.water, '炊事套装（大锅 / 灶具 / 燃料）', maxi(1, ci(p / 100)), '套',
    '100 人 / 套（集中安置点时配置）', 'Sphere FSN-6.2 炊事 · p261', '全程', ['锅','灶'],
    i.mode === '集中安置点' ? '' : '分散安置可不配，改为发放成品口粮');
  it(G.water, '一次性餐具（碗筷 / 勺）', ci(p * 3 * p3), '套',
    p + ' 人 × 3 餐 × ' + p3 + ' 日', '现场卫生管理要求', '首批', []);
  if (i.infant > 0){
    it(G.water, '婴幼儿配方奶粉（900 g）', i.infant * ci(p3 / 7), '罐',
      i.infant + ' 婴 × 1 罐 / 周 × ' + p3 + ' 日', 'Sphere FSN-5 婴幼儿喂养 · p249', '首批', ['奶粉'],
      '优先支持母乳喂养；无母乳时按此量，须配洁净水和消毒奶具');
    it(G.water, '婴儿尿布', i.infant * 6 * p3, '片', i.infant + ' 婴 × 6 片 × ' + p3 + ' 日',
      'Sphere FSN-5 · p249', '首批', ['尿布','尿不湿']);
  }
  if (i.preg > 0){
    it(G.water, '孕妇营养包', i.preg * p3, '袋', i.preg + ' 人 × 1 袋 × ' + p3 + ' 日',
      'Sphere FSN-4 弱势群体 · p245', '首批', []);
  }

  /* --- 住宿与保暖 --- */
  it(G.shelter, '家庭帐篷（5 人 / 顶）', ci(p / 5), '顶', p + ' 人 ÷ 5 人/顶',
    'Sphere SHEL-3 · p287', '首批', ['帐篷']);
  it(G.shelter, '帐篷覆盖面积校核', Math.round(p * 3.5), '㎡', p + ' 人 × 3.5 ㎡/人',
    'Sphere SHEL-3 · p287（不含炊事与如厕）', '全程', [],
    '安置点实际可用面积不足时须下调单点人数或增设第二点位');
  it(G.shelter, '折叠床 / 行军床', p, '张', '1 张 / 人', 'Sphere SHEL-4 铺盖 · p292', '首批', ['折叠床','行军床','床']);
  it(G.shelter, '防潮垫 / 地垫', p, '张', '1 张 / 人', 'Sphere SHEL-4 · p292', '首批', ['防潮','地垫']);
  it(G.shelter, '毛毯', ci(p * (cold ? 2 : 1) * 1.1), '张',
    p + ' 人 × ' + (cold ? 2 : 1) + ' 张 × 1.1（备损）', 'Sphere SHEL-4 · p292（严寒气候 2 张/人）', '首批', ['毛毯','毯']);
  if (cold) it(G.shelter, '棉被 / 睡袋', ci(p * 1.1), '床', p + ' 人 × 1.1（备损）', 'Sphere SHEL-4 · p292', '首批', ['棉被','睡袋','被']);
  else if (i.climate === '凉爽') it(G.shelter, '棉被（老弱优先）', ci((i.elder + i.infant + i.preg + i.disabled) * 1.1) || ci(p * 0.3), '床',
    '按特殊人群 1 床/人 优先配发', 'Sphere SHEL-4 · p292', '首批', ['棉被','被']);
  it(G.shelter, '帐篷地布 / 彩条布（30 ㎡/卷）', ci(p * 3.5 / 30), '卷', '覆盖面积 ÷ 30 ㎡',
    '现场防雨防潮要求', '首批', ['彩条布','地布','篷布']);

  /* --- 卫生与厕所 --- */
  const pits = ci(p / 20);
  it(G.wash, '厕所坑位（含围挡）', pits, '个', p + ' 人 ÷ 20 人/坑位',
    'Sphere WASH-3.2 · p143（距离宿营区 ≤50 m）', '首批', ['厕所','坑位'],
    '建议男女分设，女性坑位按 3:1 加权；远离水源 30 m 以上');
  it(G.wash, '洗手龙头 / 洗手点', maxi(2, ci(p / 250)), '个', p + ' 人 ÷ 250 人/个（不少于 2 个）',
    'Sphere WASH-2.1 · p134', '首批', ['水龙头','洗手']);
  it(G.wash, '洗浴位（简易淋浴）', ci(p / 50), '处', p + ' 人 ÷ 50 人/处',
    'Sphere WASH-3.3 · p146', '全程', ['淋浴','洗浴']);
  it(G.wash, '大号垃圾袋', ci(p * 0.5 * days / 15), '个', p + ' 人 × 0.5 kg × ' + days + ' 日 ÷ 15 kg/袋',
    'Sphere WASH-4 固体废弃物 · p150', '全程', ['垃圾袋']);
  it(G.wash, '垃圾桶（120 L，带盖）', ci(p / 50), '个', '50 人 / 个', 'Sphere WASH-4 · p150', '首批', ['垃圾桶']);
  it(G.wash, '消毒液（84 / 含氯）', maxi(1, ci(pits * 0.1 * days)), 'L', pits + ' 坑位 × 0.1 L × ' + days + ' 日',
    '现场消杀要求（厕所每日 1 次）', '全程', ['消毒']);
  it(G.wash, '肥皂 / 洗手液', ci(p * maxi(days, 7) / 7), '块', p + ' 人 × 1 块/周',
    'Sphere WASH-2.1 · p134', '全程', ['肥皂','洗手液']);
  it(G.wash, '卫生巾', ci(p * 0.5 * 0.34 * days), '片', '女性约 ' + ci(p * 0.5) + ' 人 × 0.34 片/日 × ' + days + ' 日',
    'Sphere WASH-3.4 女性卫生 · p148', '全程', ['卫生巾']);
  it(G.wash, '洗漱包（家庭装）', hh, '套', hh + ' 户 × 1 套', 'Sphere WASH 非食品物资 · p152', '首批', ['洗漱','牙']);
  if (i.injured > 0 || dis === '洪涝'){
    it(G.wash, '防护口罩（一次性）', p * 3, '只', p + ' 人 × 3 只（3 日）', '现场卫生防护要求', '首批', ['口罩']);
  }

  /* --- 医疗与急救 --- */
  it(G.med, '急救包（含创伤处置）', ci(p / 50), '套', p + ' 人 ÷ 50 人/套',
    'Sphere 医疗物资 · p308', '首批', ['急救包','急救箱','医药箱']);
  it(G.med, '常用药品（按门诊人次配）', ci(p * 0.05 * days), '人次份', p + ' 人 × 5% × ' + days + ' 日',
    'Sphere 医疗 5% 日就诊率 · p306', '全程', ['药'],
    '含退热、止泻、口服补液盐、外伤换药；处方药须医师开具');
  it(G.med, '担架（折叠）', maxi(1, ci(p / 200)), '副', '200 人 / 副（不少于 1 副）',
    '现场转运要求', '首批', ['担架']);
  it(G.med, '体温计 / 额温枪', maxi(2, ci(p / 200)), '支', '200 人 / 支（不少于 2 支）',
    '症状监测要求', '首批', ['体温计','额温']);
  if (i.injured > 0){
    it(G.med, '伤员转运（车次 / 担架组）', maxi(1, ci(i.injured / 2)), '组', i.injured + ' 名伤员 ÷ 2 人/组',
      '检伤分类（红黄绿黑）后按优先序转运', '首批', [],
      '重伤优先，转运前完成止血固定并记录生命体征');
    it(G.med, '检伤分类标签', maxi(20, i.injured * 2), '张', '伤员数 × 2（含备用）', '现场检伤分类要求', '首批', []);
  }
  if (i.chronic > 0){
    it(G.med, '慢病药品代购清单（份）', i.chronic, '份', i.chronic + ' 名慢病患者 1 份/人',
      'GB/T 29639-2020 6.5 应急资源调查', '全程', [],
      '高血压、糖尿病、癫痫等断药风险高，须 24 小时内对接家属或卫生院取药');
  }

  /* --- 照明与电力 --- */
  it(G.power, '手电 / 头灯', ci(p / 5) + 2, '个', p + ' 人 ÷ 5 + 公共区 2 个',
    'Sphere 非食品物资 照明 · p152', '首批', ['手电','头灯','照明灯']);
  it(G.power, '移动照明灯组（含三脚架）', maxi(1, ci(p / 100)), '套', '100 人 / 套（不少于 1 套）',
    '安置点夜间照明要求', '首批', ['照明','灯组','泛光']);
  const gen = p >= 300 ? 2 : 1;
  it(G.power, '发电机（3 kW）', gen, '台', '安置点 ' + p + ' 人配 ' + gen + ' 台',
    'GB/T 29639-2020 8 保障措施', '首批', ['发电机']);
  it(G.power, '发电机燃油（汽油 / 柴油）', gen * 5 * days, 'L', gen + ' 台 × 5 L × ' + days + ' 日',
    '现场油料保障', '全程', ['汽油','柴油','燃油'],
    '发电机必须室外通风处运行，严禁在帐篷内使用');
  it(G.power, '插排 / 线盘（20 m）', ci(p / 50), '个', '50 人 / 个', '临时用电要求', '首批', ['插排','线盘','电线']);
  it(G.power, '充电宝（20000 mAh）', ci(p / 20), '个', '20 人 / 个（保障通信与照明）', '现场保障', '首批', ['充电宝']);
  it(G.power, '备用电池（5 号 / 7 号）', ci(p / 5) * 4, '节', '手电数量 × 4 节', '现场保障', '首批', ['电池']);

  /* --- 通信与信息 --- */
  it(G.comm, '对讲机（含备用电池）', ci(crew / 5) + 2, '台', crew + ' 名作业队员 ÷ 5 + 指挥医疗后勤 2 台',
    'GB/T 29639-2020 8 通信保障', '首批', ['对讲机']);
  if (i.noComm || i.noRoad){
    it(G.comm, '卫星电话', 1, '台', '公网中断 / 道路中断时保底通信',
      'GB/T 29639-2020 8 通信保障', '首批', ['卫星电话'],
      '按每 2 小时定点报位；失联 2 个周期即启动搜索');
  }
  it(G.comm, '应急广播 / 手持扩音器', maxi(1, ci(p / 200)), '台', '200 人 / 台（不少于 1 台）',
    '安置点信息发布要求', '首批', ['扩音','喇叭','广播']);
  it(G.comm, '安置登记表 / 造册本', maxi(1, ci(p / 50)), '本', '50 人 / 本', 'GB/T 29639-2020 6.5', '首批', ['登记表','表单']);
  it(G.comm, '帐篷编号牌 / 标识贴', ci(p / 5) + 10, '张', '帐篷数 + 10 张公共标识', '安置点管理要求', '首批', ['标识','编号']);
  it(G.comm, '警戒带', 500, 'm', '单点位围界约 500 m', '现场安全管理', '首批', ['警戒带']);
  it(G.comm, '指挥旗 / 队旗', 2, '面', '指挥点与集结点各 1', '现场识别要求', '首批', ['旗']);

  /* --- 救援与作业装备（按 crew + 灾种） --- */
  it(G.ops, '安全帽', crew, '顶', crew + ' 名作业队员 × 1', 'GB/T 29639-2020 8 个体防护', '首批', ['安全帽','头盔']);
  it(G.ops, '防割手套', crew * 2, '副', crew + ' 人 × 2 副', '个体防护要求', '首批', ['手套']);
  it(G.ops, '反光背心 / 救援服标识', crew, '件', crew + ' 人 × 1', '现场识别要求', '首批', ['反光','背心']);
  it(G.ops, '护目镜', crew, '副', crew + ' 人 × 1', '个体防护要求', '首批', ['护目镜','眼镜']);
  if (dis === '洪涝'){
    it(G.ops, '救生衣', crew, '件', crew + ' 名作业队员 × 1', '水域作业强制要求', '首批', ['救生衣']);
    it(G.ops, '抛绳包 / 救生绳', maxi(2, ci(crew / 10)), '套', crew + ' 人 ÷ 10（不少于 2 套）', '水域救援要求', '首批', ['绳','抛绳']);
    it(G.ops, '救生圈', 4, '个', '每个临水作业点 4 个', '水域救援要求', '首批', ['救生圈']);
    it(G.ops, '雨衣 / 雨靴', crew, '套', crew + ' 人 × 1', '作业防护', '首批', ['雨衣','雨靴','雨鞋']);
    it(G.ops, '排水泵（含软管）', 1, '台', '每点位 1 台（低洼积水排除）', '现场处置需要', '首批', ['水泵','排水泵']);
    it(G.ops, '沙袋 / 挡水板', 200, '只', '按临水围挡 50 m 估算，现场复核', 'GB/T 29639-2020 现场处置措施', '首批', ['沙袋','挡水']);
  } else if (dis === '地震'){
    it(G.ops, '破拆工具组', maxi(1, ci(crew / 10)), '套', crew + ' 人 ÷ 10', '建筑倒塌搜救要求', '首批', ['破拆','撬棍','液压剪']);
    it(G.ops, '液压顶撑 / 支撑套件', 1, '套', '每个作业面 1 套', '建筑倒塌搜救要求', '首批', ['顶撑','支撑']);
    it(G.ops, '生命探测仪', 1, '台', '每点位 1 台', '搜救装备要求', '首批', ['探测仪','生命探测']);
    it(G.ops, '千斤顶', 2, '台', '每个作业面 2 台', '搜救装备要求', '首批', ['千斤顶']);
    it(G.ops, '支撑木 / 垫木', 20, '根', '每个作业面 20 根', '搜救作业要求', '首批', ['木方','垫木']);
  } else if (dis === '滑坡泥石流'){
    it(G.ops, '铁锹', ci(crew / 2), '把', crew + ' 人 ÷ 2', '清淤作业要求', '首批', ['铁锹','铲']);
    it(G.ops, '镐 / 撬棍', maxi(2, ci(crew / 5)), '把', crew + ' 人 ÷ 5', '清淤作业要求', '首批', ['镐','撬棍']);
    it(G.ops, '边坡监测桩 / 裂缝观测标', 5, '个', '每坡面 5 个观测点', 'GB/T 29639-2020 风险监测', '首批', ['监测']);
    it(G.ops, '编织袋（挡土 / 装填）', 200, '只', '按坡脚围挡估算，现场复核', '现场处置措施', '首批', ['编织袋','沙袋']);
    it(G.ops, '雨衣 / 雨靴', crew, '套', crew + ' 人 × 1', '作业防护', '首批', ['雨衣','雨靴']);
  } else if (dis === '山火'){
    it(G.ops, '风力灭火机', maxi(1, ci(crew / 5)), '台', crew + ' 人 ÷ 5', '森林火灾扑救要求', '首批', ['灭火机','风机']);
    it(G.ops, '灭火水枪 / 水带', maxi(1, ci(crew / 10)), '套', crew + ' 人 ÷ 10', '森林火灾扑救要求', '首批', ['水枪','水带']);
    it(G.ops, '阻燃服 / 防火头套', crew, '套', crew + ' 人 × 1', '个体防护强制要求', '首批', ['防火服','阻燃']);
    it(G.ops, '灭火弹 / 投掷器', 20, '枚', '按火线长度备 20 枚', '扑救装备', '首批', ['灭火弹']);
    it(G.ops, '油锯 / 砍刀（开设隔离带）', 2, '把', '每个作业组 1 把', '扑救作业要求', '首批', ['油锯','砍刀']);
  } else if (dis === '低温雨雪'){
    it(G.ops, '融雪剂 / 工业盐', 500, 'kg', '按 1 km 结冰道路 0.5 t 估算', '道路除冰要求', '首批', ['融雪','工业盐']);
    it(G.ops, '防滑链', 2, '套', '每台救援车 1 套', '车辆安全要求', '首批', ['防滑链']);
    it(G.ops, '暖风机 / 取暖器', maxi(1, ci(p / 50)), '台', '50 人 / 台', 'GB/T 29639-2020 8 保障措施', '首批', ['暖风','取暖'],
      '严禁炭火盆与无排烟燃气炉在帐篷内使用');
    it(G.ops, '除冰铲 / 铁镐', maxi(2, ci(crew / 5)), '把', crew + ' 人 ÷ 5', '除冰作业要求', '首批', ['除冰','铁镐']);
  } else if (dis === '风雹台风'){
    it(G.ops, '油锯（清障）', maxi(1, ci(crew / 10)), '台', crew + ' 人 ÷ 10', '清障作业要求', '首批', ['油锯','电锯']);
    it(G.ops, '加固绳 / 绑扎带', 500, 'm', '按帐篷与临时设施加固估算', '防风加固要求', '首批', ['绳','绑扎']);
    it(G.ops, '彩条布 / 防雨篷布', maxi(2, ci(p * 3.5 / 30)), '卷', '覆盖面积 ÷ 30 ㎡', '现场防雨要求', '首批', ['彩条布','篷布']);
  } else if (dis === '干旱缺水'){
    it(G.ops, '运水车 / 储水罐（2 t）', maxi(1, ci(p / 300)), '台', '300 人 / 台', '供水保障要求', '首批', ['水车','水罐','运水']);
    it(G.ops, '输水软管', 200, 'm', '按取水点距离估算', '供水保障要求', '首批', ['软管','水管']);
  }

  /* --- 特殊人群与管理后勤 --- */
  if (i.infant > 0) it(G.special, '婴儿护理包', i.infant, '套', i.infant + ' 名婴儿 × 1', 'Sphere FSN-5 · p249', '首批', []);
  if (i.preg > 0) it(G.special, '孕产妇产包', i.preg, '套', i.preg + ' 名孕妇 × 1', 'Sphere 妇幼保障 · p245', '首批', []);
  if (i.disabled > 0){
    it(G.special, '护理垫', i.disabled * 2 * days, '片', i.disabled + ' 名失能 × 2 片 × ' + days + ' 日', '弱势群体照护要求', '全程', []);
    it(G.special, '成人纸尿裤', i.disabled * 4 * days, '片', i.disabled + ' 名失能 × 4 片 × ' + days + ' 日', '弱势群体照护要求', '全程', []);
    it(G.special, '轮椅 / 助行器', i.disabled, '台', i.disabled + ' 名失能 / 行动障碍 × 1', '无障碍转移要求', '首批', ['轮椅']);
  }
  if (i.elder > 0) it(G.special, '老人防滑垫 / 夜灯', ci(i.elder * 0.5), '件', i.elder + ' 位老人 × 0.5', '安置点防跌倒要求', '首批', []);
  if (kids > 0) it(G.special, '儿童活动包（含心理安抚用品）', maxi(1, ci((i.infant + ci(p * 0.2)) / 20)), '套',
    '按儿童数 ÷ 20 配（含绘本、画笔、安抚玩具）', 'Sphere 儿童保护 · p18', '首批', ['儿童']);
  it(G.special, '手提式灭火器（4 kg 干粉）', maxi(2, ci(p / 100)), '具', '100 人 / 具（不少于 2 具）',
    'GB 50140 建筑灭火器配置（参照）', '首批', ['灭火器'],
    '安置点最常见消防隐患是私接电线与明火做饭，须每日巡查');
  it(G.special, '临时用电漏电保护器', maxi(1, ci(p / 100)), '个', '100 人 / 个', '临时用电安全要求', '首批', ['漏电']);
  it(G.special, '垃圾集中暂存点标识', 2, '处', '每点位 2 处', '卫生管理要求', '首批', []);

  /* 过滤空组 */
  const groups = ROLE_GROUPS.filter(function(g){ return G[g.id] && G[g.id].length; })
    .map(function(g){ return { id:g.id, nm:g.nm, sub:g.sub, items:G[g.id] }; });

  const level = grade(i);
  const alerts = advises(i);
  const ledger = ledgerMatch(groups);
  const total = groups.reduce(function(a, g){ return a + g.items.length; }, 0);
  const key = {};
  (G.water || []).forEach(function(x){ if (/^饮用水/.test(x.n)) key.water = x; });
  (G.shelter || []).forEach(function(x){ if (/帐篷/.test(x.n) && !key.tent) key.tent = x; });
  (G.wash || []).forEach(function(x){ if (/^厕所坑位/.test(x.n)) key.toilet = x; });
  key.space = { q: Math.round(p * 3.5), u: '㎡' };

  return { inp:i, groups:groups, level:level, alerts:alerts, ledger:ledger, total:total, key:key };
}

/* 响应分级：人数为主判据；风险修正合计最多上调 1 级
   （再高应由上级按《国家自然灾害救助应急预案》判定，本地测算不越权定级） */
function grade(i){
  let lv = i.pop >= 1000 ? 1 : (i.pop >= 200 ? 2 : (i.pop >= 50 ? 3 : 4));
  const why = [];
  const base = i.pop >= 1000 ? '安置 ≥1000 人' : (i.pop >= 200 ? '安置 200–999 人'
    : (i.pop >= 50 ? '安置 50–199 人' : '安置 <50 人'));
  why.push(base + ' → 基准 ' + ['Ⅰ','Ⅱ','Ⅲ','Ⅳ'][lv - 1] + ' 级');
  let add = 0;
  if (i.injured > 0){ add++; why.push('有 ' + i.injured + ' 名伤员 → 触发上调'); }
  if (i.noRoad){ add++; why.push('道路中断（外部支援受阻）→ 触发上调'); }
  if (i.noWater){ add++; why.push('供水中断（生命线中断）→ 触发上调'); }
  const vul = i.infant + i.preg + i.elder + i.chronic + i.disabled;
  if (vul > 0 && i.pop > 0 && vul > i.pop * 0.3){
    add++; why.push('特殊人群 ' + vul + ' 人占 ' + Math.round(vul / i.pop * 100) + '%（>30%）→ 触发上调');
  }
  if ((i.dis === '山火' || i.dis === '地震') && i.pop >= 200){ add++; why.push(i.dis + ' 且规模 ≥200 人 → 触发上调'); }
  if (add > 0){
    why.push('修正项合计 ' + add + ' 条，最多上调 1 级；更高等级由上级判定');
    /* Ⅰ级只由规模（≥1000 人）决定；其余场景修正后最高 Ⅱ级，避免本地测算越权定级 */
    lv = Math.max(i.pop >= 1000 ? 1 : 2, lv - 1);
  }
  const NM = ['Ⅰ级响应', 'Ⅱ级响应', 'Ⅲ级响应', 'Ⅳ级响应'];
  const SUB = ['市级以上统筹 · 全域调度', '区县级联动 · 多队协同', '队级响应 · 本队为主', '班组自救 · 就近处置'];
  return { lv:lv, name:NM[lv - 1], sub:SUB[lv - 1], why:why,
    rom:['Ⅰ','Ⅱ','Ⅲ','Ⅳ'][lv - 1] };
}

/* 专家提示：灾种核心风险 + 现场条件派生 */
function advises(i){
  const A = [];
  const DIS_RISK = {
    '洪涝': [
      ['涉水必须穿救生衣、系安全绳；水深过膝或流速 >1 m/s 禁止徒步涉水，舟艇不得超载。', 'bad'],
      ['退水后 72 小时内危房、围墙、挡墙存在延迟倒塌风险，进入前先外观排查并设警戒。', 'warn'],
      ['洪水后 3–7 天是肠道传染病与钩端螺旋体病高发期，饮水必须消毒，伤口避免接触疫水。', 'warn'],
      ['安置点人员密集，出现发热、腹泻聚集病例立即隔离并上报属地疾控。', 'warn']
    ],
    '地震': [
      ['余震期严禁进入未评估承重结构的建筑，搜救作业设观察哨与统一撤离信号。', 'bad'],
      ['燃气泄漏与电气短路是震后火灾主因，进入前断气断电，禁用明火与开关。', 'bad'],
      ['山区震后 3 日内滑坡崩塌风险显著升高，营地不得设在陡坡下方与沟口。', 'warn'],
      ['遇难者遗体处置与家属告知须专人负责，同步启动心理急救（见知识库 PSY-08）。', 'warn']
    ],
    '滑坡泥石流': [
      ['强降雨后 24–72 小时为滞后滑动高发期；坡体出现新裂缝、渗水、树木倾斜立即撤离。', 'bad'],
      ['撤离路线应垂直于滑动方向，禁止沿沟谷上下游方向撤离。', 'bad'],
      ['作业面设观察员与撤离信号，严禁在坡脚、沟口停留休息。', 'warn']
    ],
    '山火': [
      ['风向突变与飞火是主要伤亡原因，必须预设两条以上撤离路线并指定观察员。', 'bad'],
      ['火线前方顺风方向严禁设置集结点、停车区与物资堆放点。', 'bad'],
      ['烟尘 PM2.5 极高，作业佩戴 N95/KN95；心脑血管与呼吸道疾病患者不得上一线。', 'warn'],
      ['开设隔离带与点烧须由专业人员指挥，队员不得擅自点火。', 'warn']
    ],
    '低温雨雪': [
      ['帐篷内取暖严禁使用炭火盆、木炭与无排烟燃气炉——一氧化碳中毒是本类灾害最常见的次生死亡原因。', 'bad'],
      ['冻伤处置用 38–40℃ 温水复温，禁止搓揉、火烤、雪搓。', 'bad'],
      ['老年人清晨扫雪与低温作业诱发心脑血管事件风险高，控制作业时长并结伴。', 'warn'],
      ['道路结冰，车辆加装防滑链，控制车速、加大车距，非必要不夜间行车。', 'warn']
    ],
    '风雹台风': [
      ['临时建筑、广告牌、彩钢瓦屋顶是主要飞掷物来源，营地避开其影响范围。', 'bad'],
      ['作业人员佩戴安全帽与护目镜；油锯作业双人配合并划定落木区。', 'warn'],
      ['断电后私接电线与发电机室内运行是主要次生风险，逐点排查。', 'warn']
    ],
    '干旱缺水': [
      ['水源优先保障饮用，取水点设专人看护并登记，防止抢水与污染。', 'warn'],
      ['运水车辆与储水罐每次使用前清洗消毒，水质快检合格方可分发。', 'warn'],
      ['高温作业防中暑，补口服补液盐，避开 11–16 时高强度作业。', 'warn']
    ],
    '其他': [
      ['先完成现场风险辨识再作业，未辨识的风险不得进入处置流程（GB/T 29639-2020 第 6 章）。', 'warn']
    ]
  };
  (DIS_RISK[i.dis] || DIS_RISK['其他']).forEach(function(r){ A.push({ t:r[0], tone:r[1] }); });

  if (i.noPower) A.push({ t:'断电：发电机必须置于室外通风处运行，严禁在帐篷或室内；配一氧化碳报警器，噪声区设隔音围挡。', tone:'bad' });
  if (i.noWater) A.push({ t:'断水：启用备用水源并做水质快检（余氯 0.2–0.5 mg/L、浑浊度 <5 NTU），未检不得饮用。', tone:'bad' });
  if (i.noRoad) A.push({ t:'断路：按 72 小时自持标准储备物资；卫星电话每 2 小时定点报位，失联 2 个周期启动搜索。', tone:'warn' });
  if (i.noComm) A.push({ t:'通信中断：约定定时联络点与备用频率，信息官统一对外口径，避免多头发布。', tone:'warn' });
  if (i.infant + i.preg > 0) A.push({ t:'母婴：优先安排家庭单元安置，避开通道口；哺乳与冲调用水须单独保障洁净水。', tone:'warn' });
  if (i.elder > 0 || i.disabled > 0) A.push({ t:'老弱失能：单独造册、专人包干、夜间巡访；转移与如厕全程有人陪护。', tone:'warn' });
  if (i.injured > 0) A.push({ t:'伤员：按红黄绿黑完成检伤分类，重伤优先转运，转运前止血固定并记录生命体征。', tone:'bad' });
  if (i.climate === '炎热') A.push({ t:'高温：帐篷遮阳通风，供口服补液盐，重点巡视独居老人与婴幼儿，防中暑与脱水。', tone:'warn' });
  if (i.climate === '严寒') A.push({ t:'严寒：保暖优先给老人、婴幼儿与失能者；每人 2 张毛毯，湿衣物及时更换。', tone:'warn' });
  if (i.mode === '集中安置点') A.push({ t:'集中安置：出入口单向管理、帐篷编号、夜间照明与巡查；儿童活动区远离作业区与车辆通道。', tone:'warn' });
  return A;
}

/* 与队内台账比对：只对同单位合计，待检不得计入可用（C-03 / C-04 口径） */
function ledgerMatch(groups){
  let mats = [];
  try{ if (typeof MATS !== 'undefined' && Array.isArray(MATS)) mats = MATS; }catch(e){ mats = []; }
  const rows = [];
  if (!mats.length) return { rows:[], empty:true, n:0 };
  const seen = {};
  groups.forEach(function(g){
    g.items.forEach(function(x){
      if (!x.k || !x.k.length || seen[x.n]) return;
      const hit = mats.filter(function(m){
        const nm2 = String(m.nm || '');
        return x.k.some(function(kw){ return nm2.indexOf(kw) >= 0; });
      });
      if (!hit.length) return;
      seen[x.n] = 1;
      const same = hit.filter(function(m){ return String(m.unit) === String(x.u); });
      const ok = same.filter(function(m){ return m.st !== '待检'; });
      const wait = same.filter(function(m){ return m.st === '待检'; });
      const have = ok.reduce(function(a, m){ return a + (Math.round(+m.qty) || 0); }, 0);
      rows.push({ n:x.n, need:x.q, u:x.u, have:have, gap:x.q - have,
        unitBad: same.length === 0, waitN: wait.length,
        ids: hit.map(function(m){ return m.id; }).join('、') });
    });
  });
  return { rows:rows, empty:false, n:rows.length };
}

/* 纯文本（复制 / 粘贴进需求报告或调拨单） */
function toText(res){
  const i = res.inp, L = [];
  L.push('【灾害研判 · 物资配置测算】' + i.site + ' · ' + (typeof todayStr === 'function' ? todayStr() : ''));
  L.push('灾种：' + i.dis + '｜安置 ' + i.pop + ' 人 / ' + i.hh + ' 户｜预计 ' + i.days + ' 天｜气候：' + i.climate + '｜' + i.mode);
  const cond = [];
  if (i.noWater) cond.push('供水中断');
  if (i.noPower) cond.push('电力中断');
  if (i.noRoad) cond.push('道路中断');
  if (i.noComm) cond.push('通信中断');
  L.push('现场条件：' + (cond.join('、') || '无中断') + '｜作业队员 ' + i.crew + ' 人');
  const vul = [];
  if (i.infant) vul.push('婴儿 ' + i.infant);
  if (i.preg) vul.push('孕妇 ' + i.preg);
  if (i.elder) vul.push('老人 ' + i.elder);
  if (i.chronic) vul.push('慢病 ' + i.chronic);
  if (i.disabled) vul.push('失能 ' + i.disabled);
  if (i.injured) vul.push('伤员 ' + i.injured);
  L.push('特殊人群：' + (vul.join(' / ') || '无登记'));
  L.push('建议响应：' + res.level.name + '（' + res.level.sub + '）');
  L.push('');
  L.push('—— 分类配置清单（' + res.total + ' 项）——');
  res.groups.forEach(function(g, gi){
    L.push(['一','二','三','四','五','六','七','八'][gi] + '、' + g.nm);
    g.items.forEach(function(x){
      L.push(' ' + x.n + ' ' + x.q.toLocaleString('zh-CN') + ' ' + x.u +
        '｜' + x.w + '｜' + x.s + (x.p === '首批' ? '｜首批 72h' : ''));
    });
  });
  if (res.ledger.rows.length){
    L.push('');
    L.push('—— 与队内台账比对（需外调项）——');
    res.ledger.rows.forEach(function(r){
      L.push(' ' + r.n + '：需 ' + r.need + ' ' + r.u + ' / 可用 ' + (r.unitBad ? '单位不一致' : r.have + ' ' + r.u) +
        ' / ' + (r.unitBad ? '人工核定' : (r.gap > 0 ? '缺 ' + r.gap + ' ' + r.u : '余 ' + (-r.gap) + ' ' + r.u)) +
        '（' + r.ids + '）');
    });
  }
  L.push('');
  L.push('—— 处置提示 ——');
  res.alerts.forEach(function(a, k){ L.push(' ' + (k + 1) + '. ' + a.t); });
  L.push('');
  L.push('依据：Sphere 手册（2018）关键指标；GB/T 29639-2020 第 6.5 章应急资源调查、第 8 章保障措施；');
  L.push('      GB/T 38565-2020 应急物资分类框架；《国家自然灾害救助应急预案》I–IV 级响应规模。');
  L.push('说明：以上为规划量，非采购定案；下单/调拨前须现场复核人数与特殊人群需求。');
  return L.join('\n');
}

/* ------------------------------------------------------------
   3. 一句话解析（本地规则，离线可用，不依赖大模型）
   ------------------------------------------------------------ */
function grab(s, kw){
  let m = s.match(new RegExp(kw + '\\s*(\\d{1,3})'));
  if (m) return +m[1];
  m = s.match(new RegExp('(\\d{1,3})\\s*(?:名|位|个|户)?\\s*' + kw));
  return m ? +m[1] : 0;
}
function parse(text){
  const s = String(text || '');
  const o = clone(DEF);
  o.by = '解析';
  let hitDis = '';
  DIS_KEYS.forEach(function(k){
    if (hitDis) return;
    if (DIS[k].kw.some(function(kw){ return s.indexOf(kw) >= 0; })) hitDis = k;
  });
  if (hitDis) o.dis = hitDis;
  const mPop = s.match(/(\d{2,6})\s*(?:名|人|位)(?!\s*(?:伤员|婴儿|老人|孕妇))/);
  if (mPop) o.pop = +mPop[1];
  const mDay = s.match(/(\d{1,2})\s*(?:天|日)/);
  if (mDay) o.days = Math.min(60, Math.max(1, +mDay[1]));
  const mHH = s.match(/(\d{1,4})\s*户/);
  if (mHH) o.hh = +mHH[1];
  o.infant = grab(s, '(?:名|位|个)?\\s*婴儿');
  o.preg = grab(s, '(?:名|位|个)?\\s*孕妇');
  o.elder = grab(s, '(?:名|位|个)?\\s*老人');
  o.chronic = grab(s, '(?:名|位|个)?\\s*(?:慢病|慢性病)');
  o.disabled = grab(s, '(?:名|位|个)?\\s*(?:失能|残疾)');
  o.injured = grab(s, '(?:名|位|个)?\\s*(?:伤员|受伤|重伤)');
  if (/严寒|低温|冰冻|暴雪|下雪|寒潮/.test(s)) o.climate = '严寒';
  else if (/炎热|高温|酷暑|盛夏/.test(s)) o.climate = '炎热';
  if (/投亲|分散安置|居家安置/.test(s)) o.mode = '分散安置';
  o.noWater = /断水|停水|供水中断|无饮用水/.test(s);
  o.noPower = /断电|停电|无电/.test(s);
  o.noRoad = /断路|道路中断|道路被|塌方阻路|交通中断|无法通车/.test(s);
  o.noComm = /通信中断|失联|无信号|信号中断/.test(s);
  const mSite = s.match(/([\u4e00-\u9fa5]{1,10}(?:村|镇|乡|社区|街道|小区|学校|广场|安置点|营地))/);
  if (mSite) o.site = mSite[1];
  return norm(o);
}

/* ------------------------------------------------------------
   4. 状态与渲染
   ------------------------------------------------------------ */
const ST = {
  inp: clone(DEF), res: null, tab:'all',
  say: '梅花村暴雨内涝，转移安置 120 人，预计 7 天，有 3 名婴儿和 12 位老人，断电'
};

function ensureEmg(){
  if (!S.emg || typeof S.emg !== 'object' || Array.isArray(S.emg)) S.emg = {};
  if (!Array.isArray(S.emg.expert)) S.emg.expert = [];
  return S.emg;
}
function myName(){
  try{
    const m = typeof window.readMe === 'function' ? window.readMe() : null;
    return m && m.name ? m.name : '未登录队员';
  }catch(e){ return '未登录队员'; }
}
function esc2(v){ return typeof esc === 'function' ? esc(v == null ? '' : String(v)) : String(v == null ? '' : v); }
function nowStr(){
  const d = new Date();
  const p2 = n => (n < 10 ? '0' : '') + n;
  return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
}
function fmt(n){ return (+n || 0).toLocaleString('zh-CN'); }

function compute(){
  ST.res = build(ST.inp);
  S.assN = ST.inp.pop;
  return ST.res;
}

/* 表单 */
function opt(list, cur){
  return list.map(function(v){ return '<option value="' + esc2(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc2(v) + '</option>'; }).join('');
}
function field(id, label, val, ph, type){
  return '<label class="ex-f"><span class="ex-l">' + label + '</span>' +
    '<input class="ex-i" id="' + id + '" type="' + (type || 'text') + '" value="' + esc2(val) + '" placeholder="' + esc2(ph) + '"></label>';
}
function chk(k, label, on){
  return '<button class="ex-chk' + (on ? ' on' : '') + '" data-exchk="' + k + '"><i>' + (on ? '●' : '○') + '</i>' + label + '</button>';
}

function renderPage(){
  ensureEmg();
  const i = ST.inp;
  if (!ST.res) compute();
  const r = ST.res;
  const cond = [i.noWater && '断水', i.noPower && '断电', i.noRoad && '断路', i.noComm && '通信中断'].filter(Boolean).join(' · ') || '无中断';

  /* 1 头部 */
  let h = '<div class="page">' +
    '<div class="ex-hd"><h2>灾害研判 · 物资配置测算</h2>' +
      '<p>输入受灾情况，按 <b>Sphere 关键指标</b>（人均用水、厕位、覆盖面积、口粮能量）测算需求量，' +
      '按 <b>GB/T 29639-2020</b> 的资源保障要求出分类配置，并与队内台账比对缺口。每一条量都带计算式与依据页码，可回核。</p>' +
      '<div class="ex-tags"><span>离线可用</span><span>8 类物资配置</span><span>台账联动缺口</span><span>依据可回核</span></div>' +
    '</div>' +
    (typeof ASSESS_CASE !== 'undefined'
      ? '<div class="card" style="margin:10px 12px 0;padding:11px 13px;font-size:11px;line-height:1.72;color:#3C5069">' +
        '<b style="color:#0F5FA8;font-size:11.8px">' + esc2(ASSESS_CASE.nm) + '</b><br>' + esc2(ASSESS_CASE.brief) + '</div>'
      : '');

  /* 2 一句话 */
  h += '<div class="sec-t"><h3>一句话描述</h3><span>自动识别灾种 / 人数 / 天数 / 特殊人群 / 现场条件</span></div>' +
    '<div class="card pad">' +
      '<textarea class="ex-ta" id="exSay" placeholder="例：梅花村暴雨内涝，转移安置 120 人，预计 7 天，有 3 名婴儿和 12 位老人，断电断路">' +
        esc2(ST.say || '') + '</textarea>' +
      '<div style="display:flex;gap:7px;margin-top:8px">' +
        '<button class="btn line" data-ex="demo" style="flex:1 1 0;min-width:0;width:auto">填示例</button>' +
        '<button class="btn pri" data-ex="parse" style="flex:1 1 0;min-width:0;width:auto">解析并测算</button>' +
      '</div>' +
      '<div class="mini" style="margin-top:8px">解析在本地完成，不联网；识别不到的数字可在下方直接改，以表单为准。</div>' +
    '</div>';

  /* 3 表单 */
  h += '<div class="sec-t"><h3>受灾情况</h3><span>人数与特殊人群是测算的前提，必须如实</span></div>' +
    '<div class="card pad">' +
      '<div class="ex-r2">' +
        '<label class="ex-f"><span class="ex-l">灾种</span><select class="ex-s" id="exDis">' + opt(DIS_KEYS, i.dis) + '</select></label>' +
        '<label class="ex-f"><span class="ex-l">安置人数（人）</span>' +
          '<input class="ex-i" id="asn" type="number" min="0" value="' + i.pop + '" placeholder="如 120"></label>' +
      '</div>' +
      '<div class="ex-r2">' +
        field('exHH', '户数', i.hh, '默认按 4 人/户折算', 'number') +
        field('exDays', '预计持续（天）', i.days, '如 7', 'number') +
      '</div>' +
      '<div class="ex-r2">' +
        '<label class="ex-f"><span class="ex-l">气候 / 季节</span><select class="ex-s" id="exCli">' + opt(CLIMATES, i.climate) + '</select></label>' +
        '<label class="ex-f"><span class="ex-l">安置方式</span><select class="ex-s" id="exMode">' + opt(MODES, i.mode) + '</select></label>' +
      '</div>' +
      '<div class="ex-l" style="margin:2px 0 5px">特殊人群（按实际登记，不按比例外推）</div>' +
      '<div class="ex-r3">' + field('exInf', '婴儿', i.infant, '0', 'number') + field('exPreg', '孕妇', i.preg, '0', 'number') +
        field('exEld', '老人', i.elder, '0', 'number') + '</div>' +
      '<div class="ex-r3">' + field('exChr', '慢病', i.chronic, '0', 'number') + field('exDis2', '失能', i.disabled, '0', 'number') +
        field('exInj', '伤员', i.injured, '0', 'number') + '</div>' +
      '<div class="ex-r2">' + field('exCrew', '作业队员（人）', i.crew, '默认按 8% 估算', 'number') +
        field('exSite', '场景 / 点位', i.site, '如 梅花村安置点') + '</div>' +
      '<div class="ex-l" style="margin:2px 0 5px">现场条件</div>' +
      '<div class="ex-r2" style="margin-bottom:6px">' + chk('noWater', '供水中断', i.noWater) + chk('noPower', '电力中断', i.noPower) + '</div>' +
      '<div class="ex-r2" style="margin-bottom:10px">' + chk('noRoad', '道路中断', i.noRoad) + chk('noComm', '通信中断', i.noComm) + '</div>' +
      '<button class="btn pri" data-ascalc="1" style="width:100%">专家测算</button>' +
      '<div class="mini" style="margin-top:8px">当前条件：' + esc2(cond) + ' · ' + i.crew + ' 名作业队员</div>' +
    '</div>';

  /* 4 结论 */
  h += '<div class="sec-t"><h3>研判结论</h3><span>响应级别 + 关键量速览</span></div>' +
    '<div style="margin:0 12px"><div class="ex-lv"><b>' + r.level.rom + '</b><div>' +
      '<div class="t">' + r.level.name + ' · ' + r.level.sub + '</div>' +
      '<div class="s">' + r.level.why.map(esc2).join('；') + '</div></div></div></div>' +
    '<div class="ex-sum" style="margin-top:8px">' +
      '<div><b>' + fmt(r.key.water ? r.key.water.q : 0) + '</b><span>饮用水 L / 首批3日</span></div>' +
      '<div><b>' + fmt(r.key.tent ? r.key.tent.q : 0) + '</b><span>帐篷 顶</span></div>' +
      '<div><b>' + fmt(r.key.space.q) + '</b><span>覆盖面积 ㎡</span></div>' +
      '<div><b>' + fmt(r.key.toilet ? r.key.toilet.q : 0) + '</b><span>厕所坑位 个</span></div>' +
    '</div>';

  /* 5 Sphere 基准（保留原有 SP 口径表，供回核） */
  if (typeof ASSESS_RULES !== 'undefined'){
    h += '<div class="sec-t"><h3>Sphere 基准校核</h3><span>' + i.pop + ' 人 · 与专业资料台账 SP 编号一一对应</span></div>' +
      '<div class="card">' + ASSESS_RULES.map(function(x){
        const v = x.calc(i.pop);
        return '<div class="row"><span class="tagid" style="background:#EAF2F9;color:#2B6A9A">' + x.sp + '</span>' +
          '<div class="g"><div class="t1">' + esc2(x.txt) + '</div>' +
          '<div class="t2 mono">[' + x.std + ' · 第 ' + x.p + ' 页]</div></div>' +
          '<div class="rt"><span class="mono" style="font-size:13px;font-weight:600">' + fmt(v) + '</span>' +
          '<div style="font-size:9.2px;color:#8FA6C2">' + esc2(x.unit) + '</div></div></div>';
      }).join('') + '</div>';
  }

  /* 6 分类配置清单（可筛「只看缺口」= 台账比对后需要外调的项） */
  const showGap = ST.tab === 'gap';
  const gapNames = {};
  if (showGap) r.ledger.rows.forEach(function(x){ if (x.gap > 0 && !x.unitBad) gapNames[x.n] = 1; });
  h += '<div class="sec-t"><h3>物资配置清单</h3><span>' + r.total + ' 项 · 8 类 · 首批 = 72 小时内必须到位</span></div>' +
    '<div class="op-tab ex-noprint" style="padding:0 12px 8px">' +
      '<button class="' + (ST.tab === 'all' ? 'on' : '') + '" data-extab="all">全部 ' + r.total + ' 项</button>' +
      '<button class="' + (ST.tab === 'gap' ? 'on' : '') + '" data-extab="gap">只看缺口</button>' +
    '</div>';

  r.groups.forEach(function(g, gi){
    const list = g.items.filter(function(x){ return !showGap || gapNames[x.n]; });
    if (!list.length) return;
    h += '<div class="card ex-g" style="margin-top:10px">' +
      '<h4>' + (gi + 1) + '. ' + esc2(g.nm) + '<em>' + list.length + ' 项</em></h4>' +
      '<div class="sub">' + esc2(g.sub) + '</div>' +
      list.map(function(x){
        return '<div class="ex-it"><div class="ex-nm">' + esc2(x.n) +
          (x.p === '首批' ? ' <span class="op-tag warn">首批</span>' : '') +
          '<div class="ex-wh">' + esc2(x.w) + ' ｜ ' + esc2(x.s) + '</div>' +
          (x.note ? '<div class="ex-wh" style="color:#A75B07">' + esc2(x.note) + '</div>' : '') +
          '</div><div class="ex-q">' + fmt(x.q) + '<i>' + esc2(x.u) + '</i></div></div>';
      }).join('') + '</div>';
  });

  /* 7 台账缺口 */
  const lg = r.ledger;
  h += '<div class="sec-t"><h3>与队内台账比对</h3><span>只对同单位合计；待检不计入可用（C-03 / C-04）</span></div>';
  if (lg.empty){
    h += '<div class="card pad"><div class="mini">队内台账为空（可能已清理演示数据），无法比对缺口。' +
      '清单中的数量即为建议调拨量。</div></div>';
  } else if (!lg.rows.length){
    h += '<div class="card pad"><div class="mini">台账中没有与本次配置同类的物资（现有台账以训练 / 通信 / 教学物资为主），' +
      '清单数量即为建议调拨量。</div></div>';
  } else {
    const need = lg.rows.filter(function(x){ return x.gap > 0 && !x.unitBad; }).length;
    h += '<div class="card pad">' +
      '<div class="mini" style="margin-bottom:6px">可比对 ' + lg.rows.length + ' 项，其中 <b style="color:#BE2F3D">' + need +
        ' 项存在缺口</b>，可直接作为调拨申请依据。</div>' +
      lg.rows.map(function(x){
        const col = x.unitBad ? '#93A3B6' : (x.gap > 0 ? '#BE2F3D' : '#0C8F63');
        const gapTxt = x.unitBad ? '单位不一致' : (x.gap > 0 ? '缺 ' + x.gap : '余 ' + (-x.gap));
        return '<div class="ex-lg"><span class="a">' + esc2(x.n) +
          '<span class="mini" style="display:block">台账 ' + esc2(x.ids) + (x.waitN ? ' · ' + x.waitN + ' 件待检' : '') + '</span></span>' +
          '<span class="b">需 ' + x.need + '</span>' +
          '<span class="b">有 ' + (x.unitBad ? '—' : x.have) + '</span>' +
          '<span class="c" style="color:' + col + '">' + gapTxt + '</span></div>';
      }).join('') + '</div>';
  }

  /* 8 专家提示 */
  h += '<div class="sec-t"><h3>处置提示</h3><span>按灾种与现场条件生成 · 出队前逐条过</span></div>' +
    '<div style="margin:0 12px">' + r.alerts.map(function(a){
      return '<div class="ex-al' + (a.tone === 'ok' ? ' ok' : '') + '">' + esc2(a.t) + '</div>';
    }).join('') + '</div>';

  /* 9 操作 */
  h += '<div style="display:flex;gap:7px;margin:12px 12px 0" class="ex-noprint">' +
      '<button class="btn line" data-ex="copy" style="flex:1 1 0;min-width:0;width:auto">复制配置清单</button>' +
      '<button class="btn pri" data-ex="save" style="flex:1 1 0;min-width:0;width:auto">留档</button></div>' +
    '<div class="mini" style="margin:8px 14px 0">留档后写入作业态，随内测服务端与 PC 指挥台同步；含依据编号，可直接并入需求报告。</div>';

  /* 10 留档记录 */
  const arch = ensureEmg().expert;
  h += '<div class="sec-t"><h3>测算留档</h3><span>' + arch.length + ' 条</span></div>';
  if (!arch.length){
    h += '<div class="card pad"><div class="mini">还没有留档。测算完成点「留档」，现场与后台都能回看当时的判断依据。</div></div>';
  } else {
    h += arch.slice().reverse().slice(0, 8).map(function(a){
      return '<div class="card" style="margin-top:10px;padding:11px 13px">' +
        '<div style="display:flex;align-items:baseline;gap:6px;flex-wrap:wrap">' +
          '<b style="font-size:12.4px">' + esc2(a.site) + '</b>' +
          '<span class="op-tag">' + esc2(a.dis) + '</span>' +
          '<span class="op-tag ' + (a.lv <= 2 ? 'bad' : 'warn') + '">' + esc2(a.level) + '</span>' +
          '<span class="mini mono" style="margin-left:auto">' + esc2(a.at) + '</span></div>' +
        '<div class="mini" style="margin-top:4px">安置 ' + a.pop + ' 人 · ' + a.days + ' 天 · ' + a.items + ' 项配置 · ' + esc2(a.by) + '</div>' +
        '<div style="display:flex;gap:7px;margin-top:8px">' +
          '<button class="btn sm line" data-exarch="' + esc2(a.id) + '">回看</button>' +
          '<button class="btn sm ghost" data-exarchdel="' + esc2(a.id) + '">删除</button></div></div>';
    }).join('');
  }

  h += '<div style="height:14px"></div></div>';
  return h;
}

/* 从表单读回（以表单为准） */
function readForm(){
  const g = function(id){ const e = document.getElementById(id); return e ? e.value : ''; };
  const n = function(id){ const v = parseFloat(g(id)); return isFinite(v) ? v : 0; };
  const i = clone(ST.inp);
  if (document.getElementById('exDis')) i.dis = g('exDis');
  if (document.getElementById('asn')) i.pop = n('asn');
  ['exHH:hh', 'exDays:days', 'exInf:infant', 'exPreg:preg', 'exEld:elder', 'exChr:chronic',
   'exDis2:disabled', 'exInj:injured', 'exCrew:crew'].forEach(function(pair){
    const a = pair.split(':');
    if (document.getElementById(a[0])) i[a[1]] = n(a[0]);
  });
  if (document.getElementById('exSite')) i.site = g('exSite') || '未命名场景';
  if (document.getElementById('exCli')) i.climate = g('exCli');
  if (document.getElementById('exMode')) i.mode = g('exMode');
  const ta = document.getElementById('exSay');
  if (ta) ST.say = ta.value;
  ST.inp = norm(i);
  return ST.inp;
}

/* ------------------------------------------------------------
   5. 交互
   ------------------------------------------------------------ */
function toastMsg(t){
  try{ if (typeof toast === 'function') return toast(t); }catch(e){}
}
function reRender(){
  try{ render(1); }catch(e){ try{ render(); }catch(e2){} }
}
function copyText2(txt, ok){
  try{
    if (navigator.clipboard && navigator.clipboard.writeText){
      navigator.clipboard.writeText(txt).then(function(){ toastMsg(ok); }, function(){ fallback(); });
      return;
    }
  }catch(e){}
  fallback();
  function fallback(){
    try{
      const ta = document.createElement('textarea');
      ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy');
      document.body.removeChild(ta); toastMsg(ok);
    }catch(e){ toastMsg('复制失败，请长按选择文本'); }
  }
}

document.addEventListener('click', function(ev){
  const t = ev.target.closest ? ev.target.closest('[data-ex],[data-extab],[data-exchk],[data-exarch],[data-exarchdel]') : null;
  if (!t) return;

  if (t.hasAttribute('data-exchk')){
    const k = t.getAttribute('data-exchk');
    readForm();
    ST.inp[k] = !ST.inp[k];
    compute(); reRender();
    return;
  }
  if (t.hasAttribute('data-extab')){
    ST.tab = t.getAttribute('data-extab');
    reRender();
    return;
  }
  if (t.hasAttribute('data-ex')){
    const act = t.getAttribute('data-ex');
    if (act === 'demo'){
      ST.say = '梅花村暴雨内涝，转移安置 120 人，预计 7 天，有 3 名婴儿和 12 位老人，断电断路';
      reRender();
      return;
    }
    if (act === 'parse'){
      const ta = document.getElementById('exSay');
      const txt = ta ? ta.value : (ST.say || '');
      if (!String(txt).trim()) return toastMsg('先写一句受灾情况，例：安置 120 人，预计 7 天，有 12 位老人，断电');
      ST.inp = parse(txt);
      ST.say = txt;
      compute(); reRender();
      return toastMsg('已解析：' + ST.inp.dis + ' · ' + ST.inp.pop + ' 人 · ' + ST.inp.days + ' 天' +
        (ST.inp.infant || ST.inp.elder ? ' · 特殊人群已识别' : ''));
    }
    if (act === 'copy'){
      const r = ST.res || compute();
      copyText2(toText(r), '配置清单已复制 · 含计算式与依据编号');
      return;
    }
    if (act === 'save'){
      const r = ST.res || compute();
      const arch = ensureEmg().expert;
      const rec = {
        id:'EX-' + Date.now().toString(36).slice(-5).toUpperCase(),
        at: nowStr(), by: myName(), site: r.inp.site, dis: r.inp.dis,
        pop: r.inp.pop, days: r.inp.days, level: r.level.name,
        lv: r.level.lv, items: r.total,
        inp: r.inp,
        rows: [].concat.apply([], r.groups.map(function(g){
          return g.items.map(function(x){ return { n:x.n, q:x.q, u:x.u, s:x.s, p:x.p }; });
        }))
      };
      arch.push(rec);
      if (arch.length > 30) arch.splice(0, arch.length - 30);
      try{ if (typeof scheduleSync === 'function') scheduleSync(); }catch(e){}
      reRender();
      return toastMsg('已留档 · ' + rec.site + ' · ' + rec.items + ' 项 · ' + rec.level);
    }
  }
  if (t.hasAttribute('data-exarch')){
    const id = t.getAttribute('data-exarch');
    const a = ensureEmg().expert.filter(function(x){ return x.id === id; })[0];
    if (!a) return;
    ST.inp = norm(a.inp);
    compute(); reRender();
    return toastMsg('已回填 ' + a.site + ' 的受灾情况与测算');
  }
  if (t.hasAttribute('data-exarchdel')){
    const id = t.getAttribute('data-exarchdel');
    const arr = ensureEmg().expert;
    const i = arr.map(function(x){ return x.id; }).indexOf(id);
    if (i >= 0) arr.splice(i, 1);
    try{ if (typeof scheduleSync === 'function') scheduleSync(); }catch(e){}
    reRender();
    return toastMsg('已删除该条留档');
  }
});

/* 表单改动即时入状态（不重绘，避免打字时跳光标） */
document.addEventListener('input', function(ev){
  const el = ev.target;
  if (!el || !el.id) return;
  if (el.id === 'exSay'){ ST.say = el.value; return; }
  if (!/^(asn|exHH|exDays|exInf|exPreg|exEld|exChr|exDis2|exInj|exCrew|exSite|exDis|exCli|exMode)$/.test(el.id)) return;
  readForm();
});
document.addEventListener('change', function(ev){
  const el = ev.target;
  if (!el || !el.id) return;
  /* 下拉切换后立即重算并重绘；数字输入只入状态，等「专家测算」或多格填完再重绘，避免打断打字 */
  if (/^(exDis|exCli|exMode)$/.test(el.id)){
    readForm(); compute(); reRender();
  } else if (/^(asn|exHH|exDays|exCrew|exInf|exPreg|exEld|exChr|exDis2|exInj|exSite)$/.test(el.id)){
    readForm();
  }
});

/* ------------------------------------------------------------
   6. 对外
   ------------------------------------------------------------ */
window.EXPERT = {
  V: '2.41',
  DEF: DEF,
  DIS: DIS,
  GROUPS: ROLE_GROUPS,
  STDS: STDS,
  parse: parse,
  build: build,
  norm: norm,
  grade: grade,
  text: toText,
  ledger: ledgerMatch,
  state: function(){ return ST; },
  input: function(){ return ST.inp; },
  result: function(){ return ST.res; },
  run: function(){ readForm(); compute(); return ST.res; },
  setInput: function(o){ ST.inp = norm(o); compute(); return ST.res; },
  render: renderPage
};
})();
