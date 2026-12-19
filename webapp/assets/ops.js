/* ============================================================
   BSR 工作台 · 应急作业扩展包  v2.40
   把「备战台账」补成「作战闭环」：
   离线可用 / 灾情速报 / 人员安全 / 五角色权限 / 快速评估 /
   物资流水 / 上报归档 / 隐患预案演练 / 预警行动清单 / 行动复盘
   —— 本文件在 index.html 主脚本之后加载，复用其全局：
      S render go push back toast todayStr hmNow esc svg IC
      TASKS MATS LOGS CHANGES MEMBERS bsrFetch demoSave scheduleSync
   ============================================================ */
(function(){
'use strict';
if (typeof S === 'undefined' || typeof render !== 'function') return;

/* ------------------------------------------------------------
   0. 样式
   ------------------------------------------------------------ */
const CSS = [
'.op-sec{margin:14px 12px 0}',
'.op-f{display:block;margin:0 0 9px}',
'.op-l{display:block;font-size:10.4px;color:#6B7E95;margin:0 0 4px;letter-spacing:.01em}',
'.op-i,.op-sel,.op-ta{width:100%;box-sizing:border-box;border:1px solid #E2E9F3;background:#F7F9FC;',
'border-radius:10px;padding:8.5px 11px;font:12.4px/1.5 inherit;color:#0C1B2E;outline:none;-webkit-appearance:none}',
'.op-i:focus,.op-ta:focus,.op-sel:focus{border-color:#0F5FA8;background:#fff;box-shadow:0 0 0 3px rgba(15,95,168,.10)}',
'.op-ta{min-height:62px;resize:vertical}',
'.op-row2{display:flex;gap:8px}.op-row2>*{flex:1;min-width:0}',
'.op-row3{display:flex;gap:6px}.op-row3>*{flex:1;min-width:0}',
'.op-tag{display:inline-block;font-size:9.4px;padding:1.5px 7px;border-radius:9px;background:#EAF2FE;',
'color:#0F5FA8;margin-right:4px;white-space:nowrap}',
'.op-tag.warn{background:#FDF3E7;color:#A75B07}',
'.op-tag.bad{background:#FCEDEE;color:#BE2F3D}',
'.op-tag.ok{background:#E8F6F0;color:#0C8F63}',
'.op-kpi{display:flex;gap:6px;margin:0 12px}',
'.op-kpi>div{flex:1;background:#fff;border:.5px solid #E6ECF5;border-radius:11px;padding:9px 5px;text-align:center}',
'.op-kpi b{display:block;font-size:15px;font-weight:700;font-variant-numeric:tabular-nums;color:#0C1B2E}',
'.op-kpi span{display:block;font-size:9px;color:#93A3B6;margin-top:2px;white-space:nowrap}',
'.op-lock{opacity:.42}',
'.op-tl{position:relative;padding:2px 0 0 17px}',
'.op-tl:before{content:"";position:absolute;left:4.5px;top:6px;bottom:8px;width:1px;background:#E6ECF5}',
'.op-tl>div{position:relative;padding:0 0 12px;font-size:11.6px;line-height:1.65;color:#3C5069}',
'.op-tl>div:before{content:"";position:absolute;left:-15.5px;top:5px;width:6px;height:6px;border-radius:50%;',
'background:#0F5FA8;box-shadow:0 0 0 2px #fff}',
'.op-tl .tm{font:10.2px/1.4 var(--mono);color:#93A3B6}',
'.op-net{position:fixed;left:0;right:0;top:0;z-index:99;background:#F08A24;color:#fff;font-size:11px;',
'text-align:center;padding:3px 8px;display:none;letter-spacing:.02em}',
'.op-tab{display:flex;gap:6px;padding:10px 12px 0}',
'.op-tab button{flex:1;height:32px;border-radius:9px;border:1px solid #E2E9F3;background:#fff;',
'font:11.6px inherit;color:#3C5069;cursor:pointer}',
'.op-tab button.on{background:#0F5FA8;border-color:#0F5FA8;color:#fff;font-weight:600}',
'.op-chk{display:flex;align-items:flex-start;gap:8px;padding:7px 0;border-bottom:.5px solid #EFF4FA;',
'font-size:11.8px;color:#3C5069;line-height:1.55;cursor:pointer}',
'.op-chk:last-child{border-bottom:0}',
'.op-box{width:16px;height:16px;flex:0 0 auto;border:1.5px solid #C7D3E2;border-radius:5px;margin-top:1px;',
'display:grid;place-items:center;font-size:10px;color:#fff;background:#fff}',
'.op-chk.on .op-box{background:#0F5FA8;border-color:#0F5FA8}',
'.op-chk.on{color:#93A3B6}',
'.op-photo{width:100%;display:block;border-radius:10px}',
'.op-hl{background:#F7FAFE;border:.5px solid #E6ECF5;border-radius:10px;padding:10px 11px;font-size:11.4px;',
'line-height:1.8;color:#3C5069;white-space:pre-wrap;word-break:break-word}',
'@media print{',
'  #side,#nav,#tabs,.tabs,.op-tab,.op-noprint,.bk,.cap,#chipOk,.dock,.op-net{display:none!important}',
'  #vp{overflow:visible!important;height:auto!important}',
'  body,.app{background:#fff!important}',
'  .card{box-shadow:none!important;border:.5px solid #ccc!important;break-inside:avoid}',
'  .op-hl{background:#fff;border:0;padding:0}',
'}'
].join('\n');

(function injectCss(){
  try{
    const st = document.createElement('style');
    st.id = 'opsCss';
    st.textContent = CSS;
    document.head.appendChild(st);
  }catch(e){}
})();

/* ------------------------------------------------------------
   1. 状态
   ------------------------------------------------------------ */
function ensure(){
  if (!S.emg || typeof S.emg !== 'object' || Array.isArray(S.emg)) S.emg = {};
  const o = S.emg;
  ['rep','asmt','mv','hz','plan','drill','warn','risk','photos'].forEach(function(k){
    if (!Array.isArray(o[k])) o[k] = [];
  });
  if (!o.safe || typeof o.safe !== 'object') o.safe = {};
  if (!o.role || typeof o.role !== 'object') o.role = {};
  if (!o.meta || typeof o.meta !== 'object') o.meta = {};
  if (!o.wdone || typeof o.wdone !== 'object') o.wdone = {};
  if (typeof o.prepTab !== 'string') o.prepTab = 'hz';
  return o;
}
ensure();

function O(){ return ensure(); }
function me(){ try{ return window.readMe ? window.readMe() : null; }catch(e){ return null; } }
function myId(){ const m = me(); return m && m.id ? m.id : 'GUEST'; }
function myName(){ const m = me(); return m && m.name ? m.name : '未登录队员'; }
function today(){ return typeof todayStr === 'function' ? todayStr() : new Date().toISOString().slice(0,10); }
function hm(){ return typeof hmNow === 'function' ? hmNow() : new Date().toTimeString().slice(0,5); }
function nowStr(){ return today() + ' ' + hm(); }
function nowInput(){ return today() + 'T' + hm(); }
function uid(p){ return p + '-' + Date.now().toString(36).slice(-5).toUpperCase(); }
function esc2(s){ return typeof esc === 'function' ? esc(s == null ? '' : String(s)) : String(s == null ? '' : s); }
function num(v){ const n = parseFloat(v); return isFinite(n) ? n : 0; }

/* ------------------------------------------------------------
   2. 角色与权限位
   ------------------------------------------------------------ */
const ROLE_DEF = {
  '现场指挥': { d:'决策与调度 · 全模块', can:['rep','safe','asmt','mv','prep','warn','review','export','role'] },
  '安全官':   { d:'风险识别与安全监督', can:['safe','rep','warn','review','prep'] },
  '医疗官':   { d:'伤员救治与卫生防疫', can:['safe','asmt','rep','review'] },
  '后勤官':   { d:'物资保障与调拨', can:['mv','asmt','export','prep'] },
  '信息官':   { d:'信息汇总与上报归档', can:['rep','export','review','warn'] },
  '队员':     { d:'执行任务与自身安全', can:['safe','rep'] }
};
const ROLE_KEYS = Object.keys(ROLE_DEF);
function myRole(){ return O().role[myId()] || '现场指挥'; }   /* 演示默认按指挥视角；管理员可逐人指派 */
function can(k){ const r = ROLE_DEF[myRole()]; return !!r && r.can.indexOf(k) >= 0; }

/* ------------------------------------------------------------
   3. 表单元件
   ------------------------------------------------------------ */
function fi(id, label, ph, val, type, extra){
  return '<label class="op-f"><span class="op-l">' + label + '</span>' +
    '<input class="op-i" id="' + id + '" type="' + (type || 'text') + '" placeholder="' + esc2(ph) + '"' +
    ' value="' + esc2(val == null ? '' : val) + '"' + (extra || '') + '></label>';
}
function fs(id, label, opts, val){
  return '<label class="op-f"><span class="op-l">' + label + '</span><select class="op-sel" id="' + id + '">' +
    opts.map(function(x){
      const v = typeof x === 'object' ? x.v : x;
      const t = typeof x === 'object' ? x.t : x;
      return '<option value="' + esc2(v) + '"' + (String(v) === String(val) ? ' selected' : '') + '>' + esc2(t) + '</option>';
    }).join('') + '</select></label>';
}
function ft(id, label, ph, val){
  return '<label class="op-f"><span class="op-l">' + label + '</span>' +
    '<textarea class="op-ta" id="' + id + '" placeholder="' + esc2(ph) + '">' + esc2(val == null ? '' : val) + '</textarea></label>';
}
function fv(id){
  const el = document.getElementById(id);
  if (!el) return '';
  return String(el.value == null ? '' : el.value).trim();
}
function note(txt, tone){
  const bg = tone === 'warn' ? '#FDF6EC' : (tone === 'bad' ? '#FCF0F1' : '#F4F8FD');
  const bd = tone === 'warn' ? '#F6E2C4' : (tone === 'bad' ? '#F4D6D9' : '#E2ECF8');
  const cl = tone === 'warn' ? '#8A5A10' : (tone === 'bad' ? '#9E2F3B' : '#3C5069');
  return '<div style="margin:0 0 10px;background:' + bg + ';border:.5px solid ' + bd + ';border-radius:10px;' +
    'padding:9px 11px;font-size:11px;line-height:1.75;color:' + cl + '">' + txt + '</div>';
}
function secT(t, s){ return '<div class="sec-t"><h3>' + t + '</h3><span>' + s + '</span></div>'; }
function card(inner, style){ return '<div class="card pad" style="' + (style || '') + '">' + inner + '</div>'; }

/* ------------------------------------------------------------
   4. 入口（首页九宫格 + 我的中心）
   ------------------------------------------------------------ */
const ENTRIES = [
  { k:'opRep',    nm:'灾情速报', ic:'target', need:'rep' },
  { k:'opSafe',   nm:'人员安全', ic:'user',   need:'safe' },
  { k:'opAsmt',   nm:'快速评估', ic:'check',  need:'asmt' },
  { k:'opMove',   nm:'物资流水', ic:'box',    need:'mv' },
  { k:'opWarn',   nm:'预警行动', ic:'cal',    need:'warn' },
  { k:'opPrep',   nm:'备战库',   ic:'book',   need:'prep' },
  { k:'opReview', nm:'行动复盘', ic:'clock',  need:'review' },
  { k:'opExport', nm:'上报归档', ic:'upload', need:'export' }
];
function icon(name){
  try { return svg(IC[name] || IC.dots, 17); } catch(e){ return ''; }
}
function homeEntries(){
  return ENTRIES.map(function(e){
    const ok = can(e.need);
    return '<button class="qk' + (ok ? '' : ' op-lock') + '" data-go="' + e.k + '" data-opneed="' + e.need + '">' +
      icon(e.ic) + '<span>' + e.nm + '</span></button>';
  }).join('');
}
function meBlock(){
  const r = myRole();
  const repN = O().rep.length, safeN = Object.keys(O().safe).length;
  return secT('应急作业', '当前角色：' + r + ' · 点在下方切换') +
    card('<div class="op-kpi" style="margin:0">' +
      '<div><b>' + repN + '</b><span>速报</span></div>' +
      '<div><b>' + safeN + '</b><span>已签到</span></div>' +
      '<div><b>' + O().asmt.length + '</b><span>评估</span></div>' +
      '<div><b>' + O().hz.filter(function(h){ return h.st !== '已整改'; }).length + '</b><span>待整改</span></div>' +
    '</div>' +
    '<div class="grid4" style="margin-top:10px">' +
      '<button class="qk" data-go="opRole">' + icon('user') + '<span>角色权限</span></button>' +
      '<button class="qk" data-go="opReview">' + icon('clock') + '<span>行动复盘</span></button>' +
      '<button class="qk" data-go="opExport">' + icon('upload') + '<span>上报归档</span></button>' +
      '<button class="qk" data-go="opSafe">' + icon('check') + '<span>签到·报平安</span></button>' +
    '</div>');
}

/* ------------------------------------------------------------
   5. 灾情速报
   ------------------------------------------------------------ */
const DIS_TYPES = ['洪涝','地震','山体滑坡','泥石流','火灾','风雹','低温雨雪','干旱','其他'];
const LINE_ST = ['畅通','受阻','中断','未知'];

function vOpRep(){
  const o = O();
  const loc = o.loc || null;
  const form = card(
    secTInline('新速报', '30 秒填关键项 · 其余可后补') +
    '<div class="op-row2">' + fi('rp_area', '受灾区域（村 / 社区）', '如 梅花村三组', '') +
      fs('rp_type', '灾种', DIS_TYPES, '洪涝') + '</div>' +
    fi('rp_when', '发生时间', '', nowInput(), 'datetime-local') +
    '<div style="display:flex;align-items:center;gap:8px;margin:-2px 0 9px">' +
      '<button class="btn sm line" data-oppos="1" style="flex:none">' + (loc ? '重新定位' : '取当前位置') + '</button>' +
      '<span class="mini" style="flex:1;line-height:1.5">' + (loc
        ? '坐标 ' + loc.lat + ', ' + loc.lng + '（±' + loc.acc + 'm）'
        : '未取坐标 · 可手填地名，坐标非必填') + '</span></div>' +
    '<div class="op-row3">' + fi('rp_hh', '受灾户数', '户', '', 'number') +
      fi('rp_pop', '受灾人数', '人', '', 'number') + fi('rp_need_pop', '需救助人数', '人', '', 'number') + '</div>' +
    '<div class="op-row3">' + fi('rp_d', '死亡', '人', '0', 'number') +
      fi('rp_i', '受伤', '人', '0', 'number') + fi('rp_m', '失踪', '人', '0', 'number') + '</div>' +
    '<div class="op-row2">' + fi('rp_c', '倒塌（户）', '', '', 'number') + fi('rp_cr', '倒塌（间）', '', '', 'number') + '</div>' +
    '<div class="op-row2">' + fi('rp_s', '严重损坏（户）', '', '', 'number') + fi('rp_sr', '严重损坏（间）', '', '', 'number') + '</div>' +
    '<div class="op-row2">' + fs('rp_road', '道路', LINE_ST, '未知') + fs('rp_water', '供水', LINE_ST, '未知') + '</div>' +
    '<div class="op-row2">' + fs('rp_power', '供电', LINE_ST, '未知') + fs('rp_comm', '通信', LINE_ST, '未知') + '</div>' +
    '<div class="op-row3">' + fi('rp_n1', '最急需 1', '如 饮用水', '') +
      fi('rp_n2', '最急需 2', '如 帐篷', '') + fi('rp_n3', '最急需 3', '如 发电照明', '') + '</div>' +
    ft('rp_note', '现场补充（可选）', '伤亡明细、被困情况、已投入力量…', '') +
    '<button class="btn pri" data-oprep="save">生成速报并留档</button>' +
    note('速报只填你<b>亲眼确认</b>的，不确定的留空——空值不会被猜补。生成后可复制文字发到指挥群，也可在「上报归档」里打印。')
  );

  const list = o.rep.length ? o.rep.slice().reverse().map(function(r){
    return '<div class="card" style="margin-top:10px;padding:12px 13px">' +
      '<div style="display:flex;align-items:baseline;gap:6px">' +
        '<b style="font-size:12.6px">' + esc2(r.area || '未填区域') + '</b>' +
        '<span class="op-tag' + (r.d > 0 || r.m > 0 ? ' bad' : '') + '">' + esc2(r.type) + '</span>' +
        '<span class="mini mono" style="margin-left:auto">' + esc2(r.at) + '</span></div>' +
      '<div class="mini" style="margin-top:5px;line-height:1.7">受灾 ' + (r.pop || 0) + ' 人 · 死 ' + (r.d || 0) +
        ' / 伤 ' + (r.i || 0) + ' / 失踪 ' + (r.m || 0) + ' · 倒塌 ' + (r.c || 0) + ' 户</div>' +
      '<div style="display:flex;gap:7px;margin-top:9px">' +
        '<button class="btn sm line" data-opcopy="' + r.id + '">复制上报文字</button>' +
        '<button class="btn sm ghost" data-opdel="rep:' + r.id + '">删除</button></div></div>';
  }).join('') : '<div class="card pad"><div class="mini">还没有速报。第一条速报是整场行动的起点。</div></div>';

  return '<div class="page">' +
    note('速报用于<b>开战前 30 分钟</b>把「哪里、多严重、要什么」说清楚。字段按《自然灾害情况统计调查制度》常用口径排列，' +
      '<b>最终认定以属地应急管理部门为准</b>。', 'warn') +
    '<div class="op-sec" style="margin-top:0"></div>' + form +
    secT('已留档速报', o.rep.length + ' 条 · 按时间倒序') + list +
    '<div style="height:14px"></div></div>';
}
function secTInline(t, s){
  return '<div style="display:flex;align-items:baseline;justify-content:space-between;margin-bottom:9px">' +
    '<b style="font-size:12.6px">' + t + '</b><span class="mini">' + s + '</span></div>';
}
function repText(r){
  const L = [];
  L.push('【灾情速报】' + (r.area || '区域待确认') + ' · ' + r.type);
  L.push('报送时间：' + r.at + '　报送人：' + r.by);
  L.push('一、发生时间：' + String(r.when || '待核实').replace('T', ' '));
  L.push('二、位置：' + (r.area || '待确认') + (r.loc ? '（N' + r.loc.lat + ' E' + r.loc.lng + '，精度±' + r.loc.acc + 'm）' : '（坐标未采集）'));
  L.push('三、受灾范围：' + (r.hh || 0) + ' 户 / ' + (r.pop || 0) + ' 人；需救助 ' + (r.needPop || 0) + ' 人');
  L.push('四、人员伤亡：死亡 ' + (r.d || 0) + ' 人、受伤 ' + (r.i || 0) + ' 人、失踪 ' + (r.m || 0) + ' 人');
  L.push('五、房屋倒损：倒塌 ' + (r.c || 0) + ' 户 ' + (r.cr || 0) + ' 间；严重损坏 ' + (r.s || 0) + ' 户 ' + (r.sr || 0) + ' 间');
  L.push('六、生命线：道路 ' + r.road + '；供水 ' + r.water + '；供电 ' + r.power + '；通信 ' + r.comm);
  L.push('七、最急需：' + [r.n1, r.n2, r.n3].filter(Boolean).join('；') || '待评估');
  if (r.note) L.push('八、补充：' + r.note);
  L.push('（初报，随现场核实更新；口径以属地应急管理部门认定为准）');
  return L.join('\n');
}
function saveRep(){
  const o = O();
  if (!fv('rp_area')) return toast('请先填受灾区域');
  const r = {
    id: uid('REP'), at: nowStr(), by: myName() + '（' + myId() + '）',
    area: fv('rp_area'), type: fv('rp_type'), when: fv('rp_when'),
    loc: o.loc || null,
    hh: num(fv('rp_hh')), pop: num(fv('rp_pop')), needPop: num(fv('rp_need_pop')),
    d: num(fv('rp_d')), i: num(fv('rp_i')), m: num(fv('rp_m')),
    c: num(fv('rp_c')), cr: num(fv('rp_cr')), s: num(fv('rp_s')), sr: num(fv('rp_sr')),
    road: fv('rp_road'), water: fv('rp_water'), power: fv('rp_power'), comm: fv('rp_comm'),
    n1: fv('rp_n1'), n2: fv('rp_n2'), n3: fv('rp_n3'), note: fv('rp_note')
  };
  r.txt = repText(r);
  o.rep.push(r);
  o.loc = null;
  render(); 
  if (typeof copyText === 'function') copyText(r.txt, '速报已留档并复制 · ' + r.id);
  else toast('速报已留档 · ' + r.id);
}

/* ------------------------------------------------------------
   6. 人员安全：三签到 + 报平安 + 险情卡 + 行前简报
   ------------------------------------------------------------ */
const BRIEF_ITEMS = [
  '任务与路线已交底', '风险点与避险方案已明确', '个人防护与装备已核对',
  '通信方式与集合点已约定', '医疗与转运方案已明确', '撤离条件与触发线已明确'
];
const RISK_TYPES = ['交通','水情','地质','坠落','电气','化学品','人员失联','其他'];

function vOpSafe(){
  const o = O(), id = myId();
  const s = o.safe[id] || {};
  const b = s.brief || {};
  const doneN = BRIEF_ITEMS.filter(function(_, i){ return b['b' + i]; }).length;

  const stamp = function(k, lbl, sub){
    const v = s[k];
    return '<div style="flex:1;text-align:center">' +
      '<div style="width:34px;height:34px;margin:0 auto 4px;border-radius:50%;display:grid;place-items:center;' +
        'font-size:12px;' + (v ? 'background:#0F5FA8;color:#fff' : 'background:#F0F4FA;color:#B7C4D4;border:1px dashed #D6E0EA') + '">' +
        (v ? '✓' : '·') + '</div>' +
      '<div style="font-size:11.4px;font-weight:600;color:' + (v ? '#0C1B2E' : '#93A3B6') + '">' + lbl + '</div>' +
      '<div class="mini mono" style="font-size:9.4px;margin-top:1px">' + (v ? esc2(v.at) : sub) + '</div></div>';
  };

  return '<div class="page">' +
    secT('我的位置状态', '一点即记 · 时间与坐标同时落库') +
    card('<div style="display:flex;gap:4px;margin-bottom:10px">' +
        stamp('out', '出发', '未签到') + stamp('arr', '到达', '未签到') + stamp('leave', '撤离', '未签到') + '</div>' +
      '<div style="display:flex;gap:7px">' +
        '<button class="btn sm ' + (s.out ? 'line' : 'pri') + '" data-opsafe="out">记录出发</button>' +
        '<button class="btn sm ' + (s.arr ? 'line' : 'line') + '" data-opsafe="arr">记录到达</button>' +
        '<button class="btn sm line" data-opsafe="leave">记录撤离</button></div>' +
      (s.safe ? '<div class="mini" style="margin-top:9px;line-height:1.6">已报平安 · ' + esc2(s.safe.at) +
        (s.safe.note ? '　「' + esc2(s.safe.note) + '」' : '') + '</div>' : '') +
      '<div style="display:flex;gap:7px;margin-top:9px">' +
        '<button class="btn sm ghost" data-opsafe="safe">报平安</button>' +
        '<button class="btn sm ghost" data-opsafe="help">我需要支援</button></div>' +
      note('三点签到是救援组织最容易被追责的地方：<b>谁在场、几点到、几点撤</b>必须留痕。' +
        '离线时照样能记，联网自动补传。', 'warn')
    ) +

    secT('行前安全简报', doneN + ' / ' + BRIEF_ITEMS.length + ' 项已确认') +
    card(BRIEF_ITEMS.map(function(t, i){
      return '<div class="op-chk' + (b['b' + i] ? ' on' : '') + '" data-opsafe="brief" data-ok="' + i + '">' +
        '<span class="op-box">' + (b['b' + i] ? '✓' : '') + '</span><span>' + t + '</span></div>';
    }).join('') + '<div class="mini" style="margin-top:8px">未确认项在出发前补齐；简报由<b>安全官</b>主持，' +
      '不在场队员不得单独出队。</div>') +

    secT('险情上报', o.risk.length + ' 条 · 见险即报，不等复盘') +
    card(
      '<div class="op-row2">' + fs('rk_type', '险情类型', RISK_TYPES, '水情') + fs('rk_lv', '紧急度', ['一般','紧急','危及生命'], '一般') + '</div>' +
      fi('rk_loc', '位置', '如 村口漫水桥', '') +
      ft('rk_txt', '情况描述', '发生什么、影响谁、已采取什么措施', '') +
      '<button class="btn pri" data-opsafe="risk">上报险情</button>'
    ) +
    (o.risk.length ? '<div class="card" style="margin-top:10px">' + o.risk.slice().reverse().slice(0, 8).map(function(r){
      return '<div class="row" style="padding:10px 13px"><div class="g">' +
        '<div class="t1"><span class="op-tag' + (r.lv === '危及生命' ? ' bad' : (r.lv === '紧急' ? ' warn' : '')) + '">' + esc2(r.lv) + '</span>' +
        esc2(r.type) + ' · ' + esc2(r.loc) + '</div>' +
        '<div class="t2">' + esc2(r.txt) + '</div>' +
        '<div class="t2 mono" style="font-size:9.6px">' + esc2(r.by) + ' · ' + esc2(r.at) + '</div></div></div>';
    }).join('') + '</div>' : '') +

    secT('全队签到状态', '服务端模式下全队实时可见') +
    card(teamSafeRows()) +
    '<div style="height:14px"></div></div>';
}
function teamSafeRows(){
  const o = O();
  const keys = Object.keys(o.safe);
  if (!keys.length) return '<div class="mini">还没有人签到。第一位签到的应当是带队人。</div>';
  return keys.map(function(k){
    const s = o.safe[k] || {};
    const phase = s.leave ? '已撤离' : (s.arr ? '在场' : (s.out ? '在途' : '未签到'));
    const cls = s.leave ? '' : (s.arr ? 'ok' : (s.out ? 'warn' : ''));
    return '<div class="kv"><span class="k mono" style="min-width:66px">' + esc2(k) + '</span>' +
      '<span class="v" style="text-align:left"><span class="op-tag ' + cls + '">' + phase + '</span>' +
      (s.safe ? '<span class="mini">已报平安 ' + esc2(s.safe.at.slice(11)) + '</span>' : '') + '</span></div>';
  }).join('');
}
function stampSafety(kind){
  const o = O(), id = myId();
  if (!o.safe[id]) o.safe[id] = { risks: [] };
  const s = o.safe[id];
  const label = { out:'出发', arr:'到达', leave:'撤离' }[kind];
  s[kind] = { at: nowStr(), lat: o.loc ? o.loc.lat : null, lng: o.loc ? o.loc.lng : null };
  if (kind === 'leave' && !s.safe) s.safe = { at: nowStr(), note: '随撤离登记自动报平安' };
  render();
  toast('已记录' + label + ' · ' + s[kind].at + (o.loc ? '（含坐标）' : '（未取坐标）'));
}

/* ------------------------------------------------------------
   7. 快速评估：初评 / 详评，缺口 = 需求 − 资源
   ------------------------------------------------------------ */
const AS_ITEMS = [
  { k:'饮用水', u:'L/日', per:15,   ref:'Sphere 15L/人/日（含炊事）' },
  { k:'口粮',   u:'份/日', per:3,   ref:'3 餐/人/日' },
  { k:'帐篷',   u:'顶',    per:0.2, ref:'5 人/顶' },
  { k:'厕位',   u:'个',    per:0.05,ref:'20 人/厕位' },
  { k:'医疗',   u:'人次/日', per:0.05, ref:'5% 就诊率' }
];
function vOpAsmt(){
  const o = O();
  const d = o.draft;
  const list = o.asmt.length ? o.asmt.slice().reverse().map(function(a){
    const hi = a.rows.filter(function(r){ return r.gap > 0; }).length;
    return '<div class="card" style="margin-top:10px;padding:12px 13px">' +
      '<div style="display:flex;align-items:baseline;gap:6px">' +
        '<b style="font-size:12.6px">' + esc2(a.area) + '</b>' +
        '<span class="op-tag">' + esc2(a.kind) + '</span>' +
        (hi ? '<span class="op-tag bad">' + hi + ' 项缺口</span>' : '<span class="op-tag ok">无缺口</span>') +
        '<span class="mini mono" style="margin-left:auto">' + esc2(a.at) + '</span></div>' +
      '<div class="mini" style="margin-top:4px">安置 ' + a.pop + ' 人 · ' + a.rows.length + ' 项指标 · ' + esc2(a.by) + '</div>' +
      '<div style="margin-top:8px">' + a.rows.map(function(r){
        return '<div style="display:flex;gap:6px;font-size:10.8px;padding:3px 0;border-bottom:.5px solid #F2F6FB">' +
          '<span style="flex:1;color:#3C5069">' + esc2(r.k) + '</span>' +
          '<span class="mono" style="width:74px;text-align:right;color:#93A3B6">需 ' + r.need + '</span>' +
          '<span class="mono" style="width:74px;text-align:right;color:#93A3B6">有 ' + r.have + '</span>' +
          '<span class="mono" style="width:66px;text-align:right;font-weight:600;color:' +
            (r.gap > 0 ? '#BE2F3D' : '#0C8F63') + '">' + (r.gap > 0 ? '+' : '') + r.gap + '</span></div>';
      }).join('') + '</div>' +
      '<div style="display:flex;gap:7px;margin-top:9px">' +
        '<button class="btn sm line" data-opcopy2="as:' + a.id + '">复制评估结论</button>' +
        '<button class="btn sm ghost" data-opdel="asmt:' + a.id + '">删除</button></div></div>';
  }).join('') : '<div class="card pad"><div class="mini">还没有评估记录。先做初评，拿到缺口再去调资源。</div></div>';

  return '<div class="page">' +
    note('核心公式只有一个：<b>缺口 = 需求 − 现有资源</b>。需求量按 Sphere 关键指标下限自动算，现有量由你现场点清。' +
      '差额为正就是必须外调的，负数是余量可支援邻点。', 'warn') +
    secT('新建评估', '初评 30 分钟 · 详评 24 小时') +
    card(
      '<div class="op-row2">' + fs('as_kind', '评估类型', ['初评','详评'], '初评') + fi('as_pop', '安置人数', '人', d ? d.pop : '', 'number') + '</div>' +
      fi('as_area', '评估区域', '如 梅花村安置点', d ? d.area : '') +
      '<div class="op-row2">' + fi('as_drink', '现有饮用水', 'L', '0', 'number') + fi('as_food', '现有口粮', '份', '0', 'number') + '</div>' +
      '<div class="op-row3">' + fi('as_tent', '现有帐篷', '顶', '0', 'number') +
        fi('as_toilet', '现有厕位', '个', '0', 'number') + fi('as_med', '现有医疗', '人次/日', '0', 'number') + '</div>' +
      '<div style="display:flex;gap:7px"><button class="btn line" data-opasmt="calc" style="flex:0 0 auto;padding:0 16px">先算</button>' +
        '<button class="btn pri" data-opasmt="save" style="flex:1">计算并留档</button></div>'
    ) +
    (d ? secT('测算结果', '需求按 ' + d.pop + ' 人推算 · 未保存') + card(d.rows.map(function(r){
      return '<div style="display:flex;gap:6px;font-size:11px;padding:4px 0;border-bottom:.5px solid #F2F6FB">' +
        '<span style="flex:1">' + esc2(r.k) + '<span class="mini" style="display:block">' + esc2(r.ref) + '</span></span>' +
        '<span class="mono" style="width:60px;text-align:right">' + r.need + '</span>' +
        '<span class="mono" style="width:56px;text-align:right">' + r.have + '</span>' +
        '<span class="mono" style="width:60px;text-align:right;font-weight:600;color:' + (r.gap > 0 ? '#BE2F3D' : '#0C8F63') + '">' +
        (r.gap > 0 ? '+' : '') + r.gap + '</span></div>';
    }).join('') + '<div class="mini" style="margin-top:8px">左列需求 / 中间现有 / 右列缺口（正数=缺口）</div>') : '') +
    secT('评估记录', o.asmt.length + ' 条') + list +
    '<div style="height:14px"></div></div>';
}
function calcAsmt(){
  const o = O();
  const pop = Math.max(0, Math.round(num(fv('as_pop'))));
  if (!pop) { toast('先填安置人数'); return null; }
  const have = { '饮用水': num(fv('as_drink')), '口粮': num(fv('as_food')), '帐篷': num(fv('as_tent')),
    '厕位': num(fv('as_toilet')), '医疗': num(fv('as_med')) };
  const rows = AS_ITEMS.map(function(it){
    const need = Math.ceil(pop * it.per);
    const h = Math.round(have[it.k] || 0);
    return { k: it.k, u: it.u, need: need, have: h, gap: need - h, ref: it.ref };
  });
  o.draft = { kind: fv('as_kind'), area: fv('as_area') || '未填区域', pop: pop, rows: rows, at: nowStr() };
  return o.draft;
}

/* ------------------------------------------------------------
   8. 物资出入库 + 可支撑天数 + 有效期
   ------------------------------------------------------------ */
function matById(id){ return (typeof MATS !== 'undefined' ? MATS : []).filter(function(m){ return m.id === id; })[0]; }
function movFor(id){ return O().mv.filter(function(v){ return v.mid === id; }); }
function dailyRate(name){
  if (!name) return 0;
  if (name.indexOf('水') >= 0) return 15;        /* L/人/日 */
  if (name.indexOf('粮') >= 0 || name.indexOf('米') >= 0 || name.indexOf('食') >= 0) return 3;
  return 0;
}
function vOpMove(){
  const o = O();
  const opts = (typeof MATS !== 'undefined' ? MATS : []).map(function(m){ return { v: m.id, t: m.id + ' ' + m.nm + '（现有 ' + m.qty + m.unit + '）' }; });
  if (!opts.length) return '<div class="page">' + card('<div class="mini">台账里还没有物资，先在「台账」里登记。</div>') + '</div>';

  const rec = o.mv.slice().reverse().slice(0, 20);
  const expSoon = Object.keys(o.meta).map(function(k){
    const m = matById(k); const e = o.meta[k].exp;
    if (!m || !e) return null;
    const d = Math.round((new Date(e + 'T00:00:00') - new Date(today() + 'T00:00:00')) / 86400000);
    return { id: k, nm: m.nm, exp: e, d: d };
  }).filter(Boolean).filter(function(x){ return x.d <= 60; }).sort(function(a, b){ return a.d - b.d; });

  return '<div class="page">' +
    (expSoon.length ? note('有效期预警：' + expSoon.map(function(x){
      return '<b>' + esc2(x.nm) + '</b> ' + x.exp + '（' + (x.d < 0 ? '已过期 ' + (-x.d) : '剩 ' + x.d) + ' 天）';
    }).join('；'), expSoon.some(function(x){ return x.d < 0; }) ? 'bad' : 'warn') : '') +
    secT('记一笔出入库', '写流水，同时改台账数量') +
    card(
      fs('mv_mid', '物资', opts, opts[0].v) +
      '<div class="op-row2">' + fs('mv_kind', '类型', ['入库','出库','调拨'], '出库') + fi('mv_qty', '数量', '数量', '', 'number') + '</div>' +
      '<div class="op-row2">' + fi('mv_batch', '批号', '如 2026-A', '') + fi('mv_exp', '有效期', '', '', 'date') + '</div>' +
      fi('mv_to', '来源 / 去向', '如 县应急局调拨 / 三组安置点', '') +
      ft('mv_note', '备注（可选）', '用途、领用人…', '') +
      '<button class="btn pri" data-opmv="save">保存流水</button>'
    ) +
    secT('可支撑天数', '按人头 × 定额反算，只对水/粮有通用定额') +
    card('<div class="op-row2">' + fs('sup_mid', '物资', opts, opts[0].v) + fi('sup_pop', '安置人数', '人', '', 'number') + '</div>' +
      '<button class="btn line" data-opmv="support">算还能撑几天</button>' +
      (o.support ? '<div class="op-hl" style="margin-top:10px">' + o.support + '</div>' : '')) +
    secT('流水记录', o.mv.length + ' 条 · 最近 20 条') +
    (rec.length ? card(rec.map(function(v){
      const m = matById(v.mid);
      const cls = v.kind === '入库' ? 'ok' : (v.kind === '出库' ? 'warn' : '');
      return '<div class="kv"><span class="k" style="min-width:96px">' +
        '<span class="op-tag ' + cls + '">' + esc2(v.kind) + '</span>' + esc2(m ? m.nm : v.mid) + '</span>' +
        '<span class="v" style="text-align:left">' + (v.kind === '入库' ? '+' : '−') + v.qty + (m ? esc2(m.unit) : '') +
        (v.to ? ' · ' + esc2(v.to) : '') + '<span class="mini" style="display:block;margin-top:2px">' +
        esc2(v.by) + ' · ' + esc2(v.at) + (v.batch ? ' · 批号 ' + esc2(v.batch) : '') + '</span></span></div>';
    }).join('')) : '<div class="card pad"><div class="mini">还没有流水。物资台账只有数量时，回答不了「还能撑几天」。</div></div>') +
    '<div style="height:14px"></div></div>';
}
function saveMove(){
  const o = O();
  const m = matById(fv('mv_mid'));
  const qty = Math.round(num(fv('mv_qty')));
  if (!m) return toast('先选物资');
  if (qty <= 0) return toast('数量要大于 0');
  const kind = fv('mv_kind');
  const before = m.qty;
  if (kind === '入库') m.qty = before + qty;
  else {
    if (before < qty) return toast('现有 ' + before + m.unit + '，不够出 ' + qty);
    m.qty = before - qty;
  }
  m.countDate = today();
  o.mv.push({ id: uid('MV'), mid: m.id, kind: kind, qty: qty, at: nowStr(), by: myName(),
    to: fv('mv_to'), batch: fv('mv_batch'), exp: fv('mv_exp'), note: fv('mv_note') });
  if (fv('mv_batch') || fv('mv_exp')){
    o.meta[m.id] = { batch: fv('mv_batch'), exp: fv('mv_exp') || (o.meta[m.id] || {}).exp };
  }
  try{
    if (typeof CHANGES !== 'undefined' && CHANGES.push){
      CHANGES.push({ id: m.id, f: '数量', a: before + ' ' + m.unit, b: m.qty + ' ' + m.unit,
        at: nowStr(), why: kind + ' ' + qty + '（流水 ' + o.mv[o.mv.length - 1].id + '）', bt: '流水', rv: '已复核' });
    }
  }catch(e){}
  render();
  toast(kind + ' ' + qty + m.unit + ' 已记账 · 现存 ' + m.qty + m.unit);
}
function calcSupport(){
  const o = O();
  const m = matById(fv('sup_mid'));
  const pop = Math.round(num(fv('sup_pop')));
  if (!m) return toast('先选物资');
  if (!pop) return toast('先填安置人数');
  const rate = dailyRate(m.nm);
  if (!rate){
    o.support = '「' + m.nm + '」没有通用日耗定额，无法推算可支撑天数。\n按实际消耗登记出库后，用「流水」页的实际日均反推更准。';
  } else {
    const days = (m.qty / (pop * rate));
    o.support = '「' + m.nm + '」现有 ' + m.qty + m.unit + '，安置 ' + pop + ' 人，定额 ' + rate +
      (m.nm.indexOf('水') >= 0 ? ' L/人/日' : ' 份/人/日') + '\n→ 可支撑约 ' + (Math.floor(days * 10) / 10) + ' 天（' +
      (days < 3 ? '不足 3 天，立即申请补充' : (days < 7 ? '不足一周，列入近日补充计划' : '尚可，按消耗节奏跟进')) + '）。';
  }
  render();
  toast('已按 ' + pop + ' 人测算');
}

/* ------------------------------------------------------------
   9. 备战库：隐患 / 预案 / 演练（含整改闭环）
   ------------------------------------------------------------ */
function vOpPrep(){
  const o = O();
  const tab = o.prepTab || 'hz';
  const tabs = [['hz','隐患点'],['plan','预案库'],['drill','演练与整改']].map(function(t){
    return '<button class="' + (tab === t[0] ? 'on' : '') + '" data-opprep="' + t[0] + '">' + t[1] + '</button>';
  }).join('');

  let body = '';
  if (tab === 'hz'){
    const open = o.hz.filter(function(h){ return h.st !== '已整改'; });
    body = card(
        '<div class="op-row2">' + fi('hz_loc', '隐患位置', '如 三组漫水桥', '') + fs('hz_lv', '等级', ['一般','较大','重大'], '一般') + '</div>' +
        '<div class="op-row2">' + fs('hz_type', '类型', ['地质灾害','水患','道路','用电','消防','建筑','其他'], '水患') +
          fi('hz_owner', '责任人', '如 模拟队员 03', '') + '</div>' +
        '<button class="btn pri" data-ophz="add">登记隐患点</button>'
      ) +
      (o.hz.length ? '<div class="card" style="margin-top:10px">' + o.hz.slice().reverse().map(function(h){
        const done = h.st === '已整改';
        return '<div class="row" style="padding:10px 13px;align-items:flex-start">' +
          '<div class="g"><div class="t1">' +
            '<span class="op-tag' + (h.lv === '重大' ? ' bad' : (h.lv === '较大' ? ' warn' : '')) + '">' + esc2(h.lv) + '</span>' +
            esc2(h.loc) + '</div>' +
          '<div class="t2">' + esc2(h.type) + ' · 责任人 ' + esc2(h.owner || '待确认') + ' · 登记 ' + esc2(h.at) + '</div>' +
          (h.fix ? '<div class="t2" style="color:#0C8F63">整改：' + esc2(h.fix) + '</div>' : '') + '</div>' +
          '<div class="rt" style="text-align:right">' +
            '<span class="op-tag ' + (done ? 'ok' : 'warn') + '">' + esc2(h.st) + '</span>' +
            (done ? '' : '<div style="margin-top:5px"><button class="btn sm ghost" data-ophz="fix" data-oid="' + h.id + '">转整改</button></div>') +
          '</div></div>';
      }).join('') + '</div>' : '') +
      (open.length ? note('尚有 <b>' + open.length + '</b> 处隐患未整改。隐患台账的价值在闭环，不在登记数量。', 'warn') : '');
  } else if (tab === 'plan'){
    body = card(
        '<div class="op-row2">' + fi('pl_nm', '预案名称', '如 梅花村洪涝转移预案', '') +
          fs('pl_lv', '响应等级', ['Ⅲ级','Ⅱ级','Ⅰ级'], 'Ⅲ级') + '</div>' +
        ft('pl_steps', '处置步骤（一行一步）', '1. 预警通报到户\n2. 老弱病残先行转移\n3. …', '') +
        '<button class="btn pri" data-opplan="add">入库预案</button>'
      ) +
      (o.plan.length ? '<div class="card" style="margin-top:10px">' + o.plan.slice().reverse().map(function(p){
        return '<div class="row" style="padding:11px 13px;align-items:flex-start"><div class="g">' +
          '<div class="t1"><span class="op-tag">' + esc2(p.lv) + '</span>' + esc2(p.nm) + '</div>' +
          '<div class="t2" style="white-space:pre-wrap;line-height:1.75">' + esc2((p.steps || '').slice(0, 220)) + '</div>' +
          '<div class="t2 mono" style="font-size:9.6px">' + esc2(p.by) + ' · ' + esc2(p.at) + '</div></div></div>';
      }).join('') + '</div>' : '');
  } else {
    body = card(
        '<div class="op-row2">' + fi('dr_nm', '演练名称', '如 夜间转移演练', '') + fi('dr_at', '日期', '', today(), 'date') + '</div>' +
        '<button class="btn pri" data-opdrill="add">记录演练</button>'
      ) +
      (o.drill.length ? o.drill.slice().reverse().map(function(d){
        const openI = (d.issues || []).filter(function(x){ return x.st !== '已整改'; }).length;
        return '<div class="card" style="margin-top:10px;padding:12px 13px">' +
          '<div style="display:flex;align-items:baseline;gap:6px"><b style="font-size:12.4px">' + esc2(d.nm) + '</b>' +
          '<span class="op-tag">' + esc2(d.at) + '</span>' +
          (openI ? '<span class="op-tag bad">' + openI + ' 项待整改</span>' : '<span class="op-tag ok">已闭环</span>') + '</div>' +
          ((d.issues || []).length ? (d.issues).map(function(x, i){
            return '<div style="display:flex;gap:7px;align-items:flex-start;padding:6px 0;border-bottom:.5px solid #F2F6FB">' +
              '<span style="flex:1;font-size:11.2px;line-height:1.6;color:' + (x.st === '已整改' ? '#93A3B6' : '#3C5069') + '">' +
              esc2(x.txt) + '<span class="mini" style="display:block">责任人 ' + esc2(x.owner || '待确认') + ' · 限 ' + esc2(x.due || '待定') + '</span></span>' +
              '<button class="btn sm ghost" data-opdrill="ido" data-oid="' + d.id + '" data-oi="' + i + '" style="flex:none">' +
              (x.st === '已整改' ? '已整改' : '标记整改') + '</button></div>';
          }).join('') : '<div class="mini" style="padding:6px 0">还没有发现问题——演练没找出问题，等于没演练。</div>') +
          '<div class="op-row2" style="margin-top:8px">' +
            '<input class="op-i" id="di_' + d.id + '" placeholder="发现的问题">' +
            '<input class="op-i" id="do_' + d.id + '" placeholder="责任人" style="max-width:96px">' +
          '</div>' +
          '<button class="btn sm line" data-opdrill="issue" data-oid="' + d.id + '" style="margin-top:7px">添加问题</button></div>';
      }).join('') : '');
  }

  return '<div class="page">' +
    '<div class="op-tab">' + tabs + '</div>' +
    '<div style="height:10px"></div>' + body +
    note('备战三件事：<b>隐患先挂号、预案能照着做、演练必须找出问题并整改</b>。三项不闭环，前面做得再好也是纸上功夫。') +
    '<div style="height:14px"></div></div>';
}

/* ------------------------------------------------------------
   10. 预警与 72 小时行动清单
   ------------------------------------------------------------ */
const WARN_LV = ['蓝色','黄色','橙色','红色'];
const W72 = [
  { seg:'0–24 小时', items:['值班与联络确认到位','装备装车清单逐项核对','全员行前安全简报','预警信息通报到户','避险场所开启并检查'] },
  { seg:'24–48 小时', items:['老弱病残孕重点户转移','物资前置到点位','通信与电力备份到位','撤离路线与集合点复核'] },
  { seg:'48–72 小时', items:['轮换休整排班','次生灾害隐患巡查','与属地部门联席会商','消耗物资补充'] }
];
function curHead(w){
  return '<div style="display:flex;align-items:baseline;gap:6px;margin-bottom:8px">' +
    '<span class="op-tag ' + (w.lv === '红色' ? 'bad' : (w.lv === '橙色' ? 'warn' : '')) + '">' + esc2(w.lv) + '预警</span>' +
    '<b style="font-size:12.4px">' + esc2(w.type) + '</b>' +
    '<span class="mini" style="margin-left:auto">' + esc2(w.area) + '</span></div>';
}
function vOpWarn(){
  const o = O();
  const cur = o.warn[o.warn.length - 1];
  const segs = cur ? (cur.lv === '红色' || cur.lv === '橙色' ? 3 : (cur.lv === '黄色' ? 2 : 1)) : 0;
  const doneAll = cur ? W72.slice(0, segs).reduce(function(a, s){
    return a + s.items.filter(function(_, i){ return o.wdone[cur.id + ':' + s.seg + ':' + i]; }).length;
  }, 0) : 0;
  const totalAll = cur ? W72.slice(0, segs).reduce(function(a, s){ return a + s.items.length; }, 0) : 0;

  return '<div class="page">' +
    secT('录入预警', '接口未接入时人工录入 · 字段与气象预警对齐') +
    card(
      '<div class="op-row2">' + fs('wn_type', '类型', ['暴雨','洪水','地质灾害','大风','低温雨雪','地震','其他'], '暴雨') +
        fs('wn_lv', '等级', WARN_LV, '黄色') + '</div>' +
      fi('wn_area', '影响区域', '如 梅花村全域', '') +
      '<div class="op-row2">' + fi('wn_from', '起始', '', today(), 'date') + fi('wn_to', '结束', '', '', 'date') + '</div>' +
      '<button class="btn pri" data-opwarn="add">登记并生成行动清单</button>'
    ) +
    (cur ? secT('当前预警', cur.lv + ' · ' + cur.type + ' · 清单完成 ' + doneAll + '/' + totalAll) +
      card(curHead(cur) + W72.slice(0, segs).map(function(s){
        const dn = s.items.filter(function(_, i){ return o.wdone[cur.id + ':' + s.seg + ':' + i]; }).length;
        return '<div style="margin-top:10px"><div style="font-size:11px;font-weight:600;color:#0F5FA8;margin-bottom:2px">' +
          s.seg + '（' + dn + '/' + s.items.length + '）</div>' +
          s.items.map(function(t, i){
            const on = !!o.wdone[cur.id + ':' + s.seg + ':' + i];
            return '<div class="op-chk' + (on ? ' on' : '') + '" data-opwarn="done" data-oid="' + cur.id +
              '" data-seg="' + esc2(s.seg) + '" data-oi="' + i + '"><span class="op-box">' + (on ? '✓' : '') + '</span>' +
              '<span>' + t + '</span></div>';
          }).join('') + '</div>';
      }).join('')) : '') +
    (o.warn.length > 1 ? secT('历史预警', o.warn.length - 1 + ' 条') + card(o.warn.slice(0, -1).reverse().map(function(w){
      return '<div class="kv"><span class="k">' + esc2(w.lv) + '</span><span class="v" style="text-align:left">' +
        esc2(w.type) + ' · ' + esc2(w.area) + '<span class="mini" style="display:block">' + esc2(w.at) + ' ~ ' + esc2(w.to || '待定') + '</span></span></div>';
    }).join('')) : '') +
    note('清单不是待办清单，是<b>触发线</b>：哪一级预警、哪一段时间、必须完成哪几件事。做完打勾，没做的在交接时说明原因。', 'warn') +
    '<div style="height:14px"></div></div>';
}

/* ------------------------------------------------------------
   11. 行动复盘：时间线 + 照片水印
   ------------------------------------------------------------ */
function timeline(){
  const o = O();
  const ev = [];
  (typeof TASKS !== 'undefined' ? TASKS : []).forEach(function(t){
    ev.push({ at: t.due ? t.due + ' 23:59' : today() + ' 12:00', k: '任务', t: t.id + ' ' + t.nm + ' · ' + t.st + '（' + (t.who || '未指派') + '）' });
  });
  (typeof LOGS !== 'undefined' ? LOGS : []).forEach(function(l){
    ev.push({ at: (l.date || today()) + ' ' + (l.time || '18:00'), k: '日志', t: (l.who ? l.who + '：' : '') + (l.txt || l.content || l.note || '') });
  });
  (typeof CHANGES !== 'undefined' ? CHANGES : []).forEach(function(c){
    ev.push({ at: c.at, k: '变更', t: c.id + ' ' + c.f + ' ' + c.a + ' → ' + c.b + (c.why ? '（' + c.why + '）' : '') });
  });
  o.rep.forEach(function(r){ ev.push({ at: r.at, k: '速报', t: r.area + ' · ' + r.type + ' · 受灾 ' + (r.pop || 0) + ' 人' }); });
  o.risk.forEach(function(r){ ev.push({ at: r.at, k: '险情', t: r.lv + ' · ' + r.type + ' · ' + r.loc }); });
  o.mv.forEach(function(m){ ev.push({ at: m.at, k: '物资', t: m.kind + ' ' + m.qty + ' · ' + (matById(m.mid) || {}).nm }); });
  Object.keys(o.safe).forEach(function(k){
    const s = o.safe[k];
    ['out','arr','leave'].forEach(function(p){
      if (s[p]) ev.push({ at: s[p].at, k: '签到', t: k + ' ' + ({ out:'出发', arr:'到达', leave:'撤离' }[p]) });
    });
  });
  o.warn.forEach(function(w){ ev.push({ at: w.at, k: '预警', t: w.lv + ' · ' + w.type + ' · ' + w.area }); });
  return ev.filter(function(e){ return e.at; }).sort(function(a, b){ return String(b.at).localeCompare(String(a.at)); });
}
function vOpReview(){
  const o = O();
  const ev = timeline();
  const hit = o.rep.reduce(function(a, r){ return a + (r.pop || 0); }, 0);
  return '<div class="page">' +
    secT('行动时间线', ev.length + ' 个节点 · 倒序') +
    card(ev.length ? '<div class="op-tl">' + ev.slice(0, 40).map(function(e){
      return '<div><span class="tm">' + esc2(e.at) + ' · ' + esc2(e.k) + '</span><br>' + esc2(e.t) + '</div>';
    }).join('') + '</div>' : '<div class="mini">暂无行动记录。任务、日志、变更、速报、签到都会汇到这里。</div>') +
    '<div style="display:flex;gap:7px;margin-top:10px" class="op-noprint">' +
      '<button class="btn sm line" data-opreview="copy">复制复盘文本</button>' +
      '<button class="btn sm ghost" data-opreview="print">打印</button></div>' +
    secT('现场照片', o.photos.length + ' / 8 · 自动加时间与坐标水印') +
    card('<input type="file" id="opPhoto" accept="image/*" class="op-i" style="padding:7px">' +
      '<div class="mini" style="margin-top:7px">照片只存本机，最多 8 张。水印含拍摄时间与坐标，作为时间线佐证。</div>' +
      (o.photos.length ? '<div style="display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-top:9px">' +
        o.photos.map(function(p){
          return '<div><img class="op-photo" src="' + p.data + '" alt="现场照片"><div class="mini mono" style="font-size:9px;margin-top:3px">' +
            esc2(p.at) + '</div></div>';
        }).join('') + '</div><button class="btn sm ghost" data-opreview="clearp" style="margin-top:9px">清空照片</button>' : '')) +
    note('复盘不是写总结，是把<b>时间线摆出来对</b>：什么时候到的、什么时候报的、哪一步慢了。' +
      '速报与签到时间是最硬的证据。') +
    '<div style="height:14px"></div></div>';
}
function reviewText(){
  const ev = timeline();
  const o = O();
  const L = ['【行动复盘】' + today() + ' · ' + myName()];
  L.push('一、速报 ' + o.rep.length + ' 条，累计报告受灾 ' + o.rep.reduce(function(a, r){ return a + (r.pop || 0); }, 0) + ' 人');
  L.push('二、险情 ' + o.risk.length + ' 条；签到 ' + Object.keys(o.safe).length + ' 人');
  L.push('三、评估 ' + o.asmt.length + ' 次；物资流水 ' + o.mv.length + ' 笔');
  L.push('四、时间线（倒序，前 30 条）：');
  ev.slice(0, 30).forEach(function(e){ L.push('  ' + e.at + ' [' + e.k + '] ' + String(e.t).slice(0, 90)); });
  L.push('五、待改进：由带队人在复盘会上逐条确认（本报告不代填结论）。');
  return L.join('\n');
}

/* ------------------------------------------------------------
   12. 上报与归档（口径表 + 可打印简报）
   ------------------------------------------------------------ */
function vOpExport(){
  const o = O();
  const sum = o.rep.reduce(function(a, r){
    a.pop += r.pop || 0; a.need += r.needPop || 0; a.d += r.d || 0; a.i += r.i || 0; a.m += r.m || 0;
    a.c += r.c || 0; a.cr += r.cr || 0; a.s += r.s || 0; a.sr += r.sr || 0; a.n++;
    return a;
  }, { pop:0, need:0, d:0, i:0, m:0, c:0, cr:0, s:0, sr:0, n:0 });

  const row = function(k, v, u){
    return '<div style="display:flex;gap:8px;padding:7px 0;border-bottom:.5px solid #EFF4FA;font-size:11.8px">' +
      '<span style="flex:1;color:#3C5069">' + k + '</span>' +
      '<span class="mono" style="font-weight:600">' + v + '</span>' +
      '<span class="mini" style="width:38px;text-align:right">' + (u || '') + '</span></div>';
  };
  return '<div class="page">' +
    note('下表按《自然灾害情况统计调查制度》常用指标归集，数据来自已留档速报。' +
      '<b>直接经济损失</b>需专业核定，本表不估算，留空由财务/评估组填。', 'warn') +
    secT('灾情统计（汇总）', sum.n + ' 条速报合计') +
    card(
      row('受灾人口', sum.pop, '人') + row('需救助人口', sum.need, '人') +
      row('因灾死亡', sum.d, '人') + row('因灾失踪', sum.m, '人') + row('因灾受伤', sum.i, '人') +
      row('倒塌房屋（户）', sum.c, '户') + row('倒塌房屋（间）', sum.cr, '间') +
      row('严重损坏（户）', sum.s, '户') + row('严重损坏（间）', sum.sr, '间') +
      row('直接经济损失', '待核定', '万元')
    ) +
    secT('分区域明细', '按速报逐条') +
    (o.rep.length ? card(o.rep.slice().reverse().map(function(r){
      return '<div class="kv"><span class="k" style="min-width:92px">' + esc2(r.area) + '</span>' +
        '<span class="v" style="text-align:left">' + esc2(r.type) + ' · 受灾 ' + (r.pop || 0) + ' 人 · 死 ' + (r.d || 0) +
        ' / 伤 ' + (r.i || 0) + ' / 失踪 ' + (r.m || 0) + '<span class="mini" style="display:block">' + esc2(r.at) + '</span></span></div>';
    }).join('')) : card('<div class="mini">还没有速报数据。</div>')) +
    secT('归档输出', '打印为 A4 简报 · CSV 供上报系统导入') +
    card('<div style="display:flex;gap:8px;flex-wrap:wrap" class="op-noprint">' +
      '<button class="btn pri" data-opexport="print">打印简报</button>' +
      '<button class="btn line" data-opexport="csv">导出 CSV</button>' +
      '<button class="btn ghost" data-opexport="copy">复制汇总</button></div>' +
      '<div class="mini" style="margin-top:9px">打印样式已隐藏导航与按钮，只留表格，可直接交队长签字。</div>') +
    '<div style="height:14px"></div></div>';
}
function exportCsv(){
  const o = O();
  const head = ['序号','受灾区域','灾种','发生时间','受灾人口','需救助人口','死亡','受伤','失踪','倒塌户','倒塌间','严重损坏户','严重损坏间','报送人','报送时间'];
  const rows = o.rep.map(function(r, i){
    return [i + 1, r.area, r.type, r.when, r.pop, r.needPop, r.d, r.i, r.m, r.c, r.cr, r.s, r.sr, r.by, r.at];
  });
  const csv = [head].concat(rows).map(function(r){
    return r.map(function(c){
      let s = String(c == null ? '' : c).replace(/"/g, '""');
      if (/^[=+\-@]/.test(s)) s = "'" + s;          /* 防公式注入 */
      return '"' + s + '"';
    }).join(',');
  }).join('\r\n');
  try{
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '灾情统计_' + today() + '.csv';
    document.body.appendChild(a); a.click();
    setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 800);
    toast('已导出 ' + o.rep.length + ' 条');
  }catch(e){ toast('当前环境不支持下载，可复制汇总文字'); }
}
function exportSum(){
  const o = O();
  const s = o.rep.reduce(function(a, r){
    a.pop += r.pop || 0; a.d += r.d || 0; a.i += r.i || 0; a.m += r.m || 0; a.c += r.c || 0; return a;
  }, { pop:0, d:0, i:0, m:0, c:0 });
  const L = ['【灾情统计汇总】' + today(),
    '速报条数：' + o.rep.length,
    '受灾人口：' + s.pop + ' 人；需救助：' + o.rep.reduce(function(a, r){ return a + (r.needPop || 0); }, 0) + ' 人',
    '死亡 ' + s.d + ' / 受伤 ' + s.i + ' / 失踪 ' + s.m + ' 人',
    '倒塌房屋：' + s.c + ' 户；严重损坏：' + o.rep.reduce(function(a, r){ return a + (r.s || 0); }, 0) + ' 户',
    '直接经济损失：待核定'];
  return L.join('\n');
}

/* ------------------------------------------------------------
   13. 角色权限
   ------------------------------------------------------------ */
function vOpRole(){
  const o = O();
  const cur = myRole();
  const cells = ROLE_KEYS.map(function(r){
    return '<div style="display:flex;gap:6px;padding:8px 0;border-bottom:.5px solid #EFF4FA;align-items:flex-start">' +
      '<span style="width:64px;flex:0 0 auto;font-size:11.6px;font-weight:600;color:' + (r === cur ? '#0F5FA8' : '#0C1B2E') + '">' + r + '</span>' +
      '<span class="mini" style="flex:1;line-height:1.6">' + ROLE_DEF[r].d + '<br>' +
      ROLE_DEF[r].can.map(function(c){ return '<span class="op-tag" style="margin-top:3px">' + LABEL[c] + '</span>'; }).join('') + '</span>' +
      (r === cur ? '<span class="op-tag ok" style="flex:0 0 auto">当前</span>' : '') + '</div>';
  }).join('');

  return '<div class="page">' +
    secT('我的角色', '演示可切换 · 上线由管理员指派') +
    card('<div style="display:flex;gap:5px;flex-wrap:wrap">' +
      ROLE_KEYS.map(function(r){
        return '<button class="btn sm ' + (r === cur ? 'pri' : 'line') + '" style="flex:0 0 auto" data-oprole="' + r + '">' + r + '</button>';
      }).join('') + '</div>' +
      '<div class="mini" style="margin-top:9px;line-height:1.7">当前以 <b>' + cur + '</b> 视角使用：' +
      ROLE_DEF[cur].d + '。切换后首页与「我的中心」的入口会按权限位显隐（灰掉的即无权）。</div>') +
    secT('权限位对照', '六个角色 · 一人可兼多职但需在管理端登记') +
    card(cells) +
    secT('队员角色表', Object.keys(o.role).length + ' 人已指派') +
    (Object.keys(o.role).length ? card(Object.keys(o.role).map(function(k){
      return '<div class="kv"><span class="k mono" style="min-width:76px">' + esc2(k) + '</span>' +
        '<span class="v" style="text-align:left">' + esc2(o.role[k]) + '</span></div>';
    }).join('')) : card('<div class="mini">还没有为队员指派角色。管理端「指挥台」可按人指派。</div>')) +
    note('角色不是头衔，是<b>能做与不能做的边界</b>：谁能发指令、谁能改任务状态、谁能对外报数，必须一一对应到人。') +
    '<div style="height:14px"></div></div>';
}
const LABEL = { rep:'速报', safe:'安全', asmt:'评估', mv:'物资', prep:'备战', warn:'预警',
  review:'复盘', export:'上报', role:'角色' };

/* ------------------------------------------------------------
   14. 注册视图 + 事件
   ------------------------------------------------------------ */
const VIEWS = {
  opRep: vOpRep, opSafe: vOpSafe, opAsmt: vOpAsmt, opMove: vOpMove,
  opPrep: vOpPrep, opWarn: vOpWarn, opReview: vOpReview, opExport: vOpExport, opRole: vOpRole
};
try{
  Object.assign(TITLE, {
    opRep:'灾情速报', opSafe:'人员安全与签到', opAsmt:'快速评估', opMove:'物资出入库',
    opPrep:'隐患 · 预案 · 演练', opWarn:'预警与 72 小时行动', opReview:'行动复盘',
    opExport:'上报与归档', opRole:'角色与权限'
  });
  Object.assign(TABMAP, {
    opRep:'home', opSafe:'home', opAsmt:'home', opMove:'mat', opPrep:'kb',
    opWarn:'home', opReview:'home', opExport:'home', opRole:'meC'
  });
}catch(e){}

const _viewHtml = viewHtml;
viewHtml = function(v){
  if (v && VIEWS[v.n]) return VIEWS[v.n](v);
  return _viewHtml(v);
};

/* ---- 管理端指派的角色：coachRoles（顶层键，V001…）→ 队员端 S.emg.role（BSR-001…）---- */
function applyCoachRoles(cr){
  if (!cr || typeof cr !== 'object') return;
  const o = ensure();
  Object.keys(cr).forEach(function(mid){
    const n = parseInt(String(mid).replace(/[^0-9]/g, ''), 10);
    if (!n) return;
    const id = 'BSR-' + ('00' + n).slice(-3);
    o.role[id] = cr[mid];
  });
}
const _hydrate = srvHydrate;
srvHydrate = function(st){
  _hydrate(st);
  try{ if (st && st.coachRoles) applyCoachRoles(st.coachRoles); }catch(e){}
};

/* ---- 点击 ---- */
document.addEventListener('click', function(e){
  const el = e.target.closest('[data-oprep],[data-opsafe],[data-opasmt],[data-opmv],[data-ophz],[data-opplan],' +
    '[data-opdrill],[data-opwarn],[data-opreview],[data-opexport],[data-oprole],[data-opprep],[data-opneed],' +
    '[data-oppos],[data-opcopy],[data-opcopy2],[data-opdel]');
  if (!el) return;
  const d = el.dataset;

  /* 无权限入口的提示 */
  if (d.go && d.opneed && !can(d.opneed)){
    e.preventDefault(); e.stopPropagation();
    return toast('当前角色「' + myRole() + '」无此权限 · 到「角色权限」切换视角');
  }

  if (d.oppos){
    if (!navigator.geolocation) return toast('当前环境不支持定位，可手填地名');
    toast('正在取位置…');
    navigator.geolocation.getCurrentPosition(function(p){
      O().loc = { lat:+p.coords.latitude.toFixed(6), lng:+p.coords.longitude.toFixed(6), acc:Math.round(p.coords.accuracy || 0) };
      render(1);
      toast('坐标已记录 · ' + O().loc.lat + ', ' + O().loc.lng);
    }, function(){ toast('定位失败：未授权或不可用，可手填地名'); }, { enableHighAccuracy:true, timeout:8000, maximumAge:30000 });
    return;
  }

  if (d.oprep === 'save') return saveRep();

  if (d.opcopy){
    const r = O().rep.filter(function(x){ return x.id === d.opcopy; })[0];
    if (!r) return;
    return copyText(r.txt || repText(r), '速报文字已复制');
  }
  if (d.opcopy2){
    const a = O().asmt.filter(function(x){ return x.id === d.opcopy2.split(':')[1]; })[0];
    if (!a) return;
    const L = ['【' + a.kind + '】' + a.area + ' · ' + a.pop + ' 人 · ' + a.at];
    a.rows.forEach(function(r){
      L.push(r.k + '：需 ' + r.need + r.u + '，有 ' + r.have + r.u + '，缺口 ' + r.gap + r.u);
    });
    return copyText(L.join('\n'), '评估结论已复制');
  }
  if (d.opdel){
    const p = d.opdel.split(':');
    const key = p[0], id = p[1];
    const arr = key === 'rep' ? O().rep : (key === 'asmt' ? O().asmt : null);
    if (!arr) return;
    const i = arr.map(function(x){ return x.id; }).indexOf(id);
    if (i < 0) return;
    arr.splice(i, 1); render(); return toast('已删除');
  }

  if (d.opsafe){
    const a = d.opsafe;
    if (a === 'out' || a === 'arr' || a === 'leave') return stampSafety(a);
    if (a === 'safe'){
      const o = O(), id = myId();
      if (!o.safe[id]) o.safe[id] = { risks: [] };
      o.safe[id].safe = { at: nowStr(), note: '本人确认安全' };
      render(); return toast('已报平安 · ' + o.safe[id].safe.at);
    }
    if (a === 'help'){
      const o = O(), id = myId();
      if (!o.safe[id]) o.safe[id] = { risks: [] };
      o.safe[id].safe = { at: nowStr(), note: '请求支援（已标记）' };
      o.risk.push({ id: uid('RK'), by: myName(), at: nowStr(), type: '其他', lv: '紧急',
        loc: o.loc ? (o.loc.lat + ',' + o.loc.lng) : '位置未上报', txt: '队员主动发出支援请求' });
      render(); return toast('支援请求已发出 · 已记入险情卡');
    }
    if (a === 'brief'){
      const o = O(), id = myId();
      if (!o.safe[id]) o.safe[id] = { risks: [] };
      if (!o.safe[id].brief) o.safe[id].brief = {};
      const k = 'b' + d.ok;
      if (o.safe[id].brief[k]) delete o.safe[id].brief[k]; else o.safe[id].brief[k] = nowStr();
      return render(1);
    }
    if (a === 'risk'){
      if (!fv('rk_txt')) return toast('先写一句情况描述');
      O().risk.push({ id: uid('RK'), by: myName(), at: nowStr(), type: fv('rk_type'),
        lv: fv('rk_lv'), loc: fv('rk_loc') || '未填位置', txt: fv('rk_txt') });
      render(); return toast('险情已上报 · 队长可在指挥台看到');
    }
  }

  if (d.opasmt){
    if (d.opasmt === 'calc'){
      const dft = calcAsmt();
      if (!dft) return;
      render(1);
      return toast('已按 ' + dft.pop + ' 人算出缺口（未留档）');
    }
    const draft = calcAsmt();
    if (!draft) return;
    O().asmt.push({ id: uid('AS'), kind: draft.kind, area: draft.area, pop: draft.pop,
      rows: draft.rows, at: nowStr(), by: myName() });
    O().draft = null;
    render();
    return toast('评估已留档 · ' + draft.area + ' · ' + draft.pop + ' 人');
  }

  if (d.opmv){
    if (d.opmv === 'save') return saveMove();
    if (d.opmv === 'support') return calcSupport();
  }

  if (d.ophz){
    if (d.ophz === 'add'){
      if (!fv('hz_loc')) return toast('先填隐患位置');
      O().hz.push({ id: uid('HZ'), loc: fv('hz_loc'), type: fv('hz_type'), lv: fv('hz_lv'),
        owner: fv('hz_owner'), st: '待整改', at: nowStr(), fix: '' });
      render(); return toast('隐患已挂号');
    }
    if (d.ophz === 'fix'){
      const h = O().hz.filter(function(x){ return x.id === d.oid; })[0];
      if (!h) return;
      h.st = '已整改'; h.fix = '已整改并复核 · ' + nowStr();
      render(); return toast('已闭环 · ' + h.loc);
    }
  }
  if (d.opplan === 'add'){
    if (!fv('pl_nm')) return toast('先填预案名称');
    O().plan.push({ id: uid('PL'), nm: fv('pl_nm'), lv: fv('pl_lv'), steps: fv('pl_steps'),
      at: nowStr(), by: myName() });
    render(); return toast('预案已入库');
  }
  if (d.opdrill){
    if (d.opdrill === 'add'){
      if (!fv('dr_nm')) return toast('先填演练名称');
      O().drill.push({ id: uid('DR'), nm: fv('dr_nm'), at: fv('dr_at') || today(), issues: [] });
      render(); return toast('演练已记录 · 现在补发现的问题');
    }
    if (d.opdrill === 'issue'){
      const dr = O().drill.filter(function(x){ return x.id === d.oid; })[0];
      if (!dr) return;
      const txt = fv('di_' + d.oid);
      if (!txt) return toast('先写问题');
      if (!dr.issues) dr.issues = [];
      dr.issues.push({ txt: txt, owner: fv('do_' + d.oid), due: '', st: '待整改' });
      render(); return toast('问题已登记');
    }
    if (d.opdrill === 'ido'){
      const dr = O().drill.filter(function(x){ return x.id === d.oid; })[0];
      if (!dr || !dr.issues || !dr.issues[d.oi]) return;
      const it = dr.issues[d.oi];
      if (it.st === '已整改') return toast('该问题已闭环');
      it.st = '已整改'; it.due = today();
      render(); return toast('问题已整改闭环');
    }
  }
  if (d.opprep){ O().prepTab = d.opprep; return render(1); }

  if (d.opwarn){
    if (d.opwarn === 'add'){
      if (!fv('wn_area')) return toast('先填影响区域');
      const w = { id: uid('WN'), type: fv('wn_type'), lv: fv('wn_lv'), area: fv('wn_area'),
        from: fv('wn_from') || today(), to: fv('wn_to'), at: nowStr() };
      O().warn.push(w);
      render(); return toast(w.lv + '预警已登记 · 72 小时清单已生成');
    }
    if (d.opwarn === 'done'){
      const o = O();
      const k = d.oid + ':' + d.seg + ':' + d.oi;
      if (o.wdone[k]) delete o.wdone[k]; else o.wdone[k] = nowStr();
      return render(1);
    }
  }

  if (d.opreview){
    if (d.opreview === 'copy') return copyText(reviewText(), '复盘文本已复制');
    if (d.opreview === 'print') return window.print();
    if (d.opreview === 'clearp'){ O().photos = []; render(); return toast('照片已清空'); }
  }
  if (d.opexport){
    if (d.opexport === 'print') return window.print();
    if (d.opexport === 'csv') return exportCsv();
    if (d.opexport === 'copy') return copyText(exportSum(), '汇总已复制');
  }
  if (d.oprole){
    if (!ROLE_DEF[d.oprole]) return;
    O().role[myId()] = d.oprole;
    render(); return toast('已切换到「' + d.oprole + '」视角');
  }
}, true);

/* ---- 照片水印 ---- */
document.addEventListener('change', function(e){
  if (!e.target || e.target.id !== 'opPhoto') return;
  const f = e.target.files && e.target.files[0];
  if (!f) return;
  const o = O();
  if (o.photos.length >= 8) return toast('最多 8 张，先清空再传');
  const fr = new FileReader();
  fr.onload = function(){
    const img = new Image();
    img.onload = function(){
      try{
        const maxW = 900;
        const sc = Math.min(1, maxW / img.width);
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.width * sc);
        cv.height = Math.round(img.height * sc);
        const ctx = cv.getContext('2d');
        ctx.drawImage(img, 0, 0, cv.width, cv.height);
        const loc = o.loc;
        const line1 = nowStr();
        const line2 = loc ? ('N' + loc.lat + ' E' + loc.lng + ' ±' + loc.acc + 'm') : '坐标未采集';
        ctx.font = '600 ' + Math.max(12, Math.round(cv.width / 42)) + 'px -apple-system,sans-serif';
        const pad = Math.round(cv.width / 60);
        const h = Math.round(cv.width / 26);
        ctx.fillStyle = 'rgba(0,0,0,.55)';
        ctx.fillRect(0, cv.height - h * 2.1, cv.width, h * 2.1);
        ctx.fillStyle = '#fff';
        ctx.fillText(line1, pad, cv.height - h * 1.15);
        ctx.fillStyle = 'rgba(255,255,255,.82)';
        ctx.fillText(line2, pad, cv.height - h * 0.35);
        o.photos.push({ id: uid('PH'), data: cv.toDataURL('image/jpeg', 0.72), at: nowStr(),
          lat: loc ? loc.lat : null, lng: loc ? loc.lng : null });
        render();
        toast('照片已加水印并保存');
      }catch(err){ toast('这张图无法处理，换一张试试'); }
    };
    img.onerror = function(){ toast('图片读取失败'); };
    img.src = fr.result;
  };
  fr.readAsDataURL(f);
});

/* ------------------------------------------------------------
   15. 离线：SW 注册 + 待同步队列 + 顶部状态条
   ------------------------------------------------------------ */
const NET = { pend:0 };
try{ NET.pend = +(localStorage.getItem('bsr_pend') || 0) || 0; }catch(e){}
function setPend(n){
  NET.pend = Math.max(0, n | 0);
  try{ if (NET.pend) localStorage.setItem('bsr_pend', String(NET.pend)); else localStorage.removeItem('bsr_pend'); }catch(e){}
  paintNet();
}
function bumpPend(){ setPend(NET.pend + 1); }

let netBar = null;
function paintNet(){
  if (!netBar){
    netBar = document.createElement('div');
    netBar.className = 'op-net';
    netBar.id = 'opNet';
    document.body.appendChild(netBar);
  }
  const off = !navigator.onLine;
  if (!off && !NET.pend){ netBar.style.display = 'none'; return; }
  netBar.style.display = 'block';
  if (off){
    netBar.textContent = window.__SRV
      ? ('离线 · 已存本机' + (NET.pend ? '（' + NET.pend + ' 处修改待同步）' : '') + ' · 联网后自动补传')
      : ('离线 · 数据已存本机' + (NET.pend ? '（本次 ' + NET.pend + ' 处修改）' : '') + ' · 可用功能不受影响');
  } else {
    netBar.textContent = window.__SRV
      ? ('正在补传 ' + NET.pend + ' 处离线修改…')
      : ('已联网 · ' + NET.pend + ' 处离线修改已在本机保存');
  }
}

/* 在线推送失败 / 离线时不丢数据：落本机快照 + 计待同步 */
const _sched = scheduleSync;
scheduleSync = function(){
  if (!navigator.onLine){
    try{ demoSave(); }catch(e){}
    bumpPend();
    return;
  }
  return _sched();
};
const _push = srvPush;
srvPush = function(){
  return _push().then(function(r){
    if (NET.pend && navigator.onLine) setPend(0);
    return r;
  }).catch(function(err){
    try{ demoSave(); }catch(e){}
    bumpPend();
    throw err;
  });
};

/* 演示模式（无服务端）下 toast 直接写本机、不走 scheduleSync；
   离线时也要记一笔，让队员知道「这几步只是存在本机」。 */
const _toast = toast;
toast = function(msg){
  if (!navigator.onLine && !window.__SRV){
    try{ demoSave(); }catch(e){}
    bumpPend();
  }
  return _toast(msg);
};
window.addEventListener('online', function(){
  paintNet();
  if (window.__SRV) srvPush();
  setTimeout(function(){ if (navigator.onLine) setPend(0); }, 4000);
});
window.addEventListener('offline', function(){ paintNet(); });

/* 启动时：有遗留待同步 → 先拉回本机快照，再尝试补传 */
(function bootNet(){
  try{
    const raw = localStorage.getItem('bsr_demo_state');
    if (raw){
      const st = JSON.parse(raw);
      if (st && st.coachRoles) applyCoachRoles(st.coachRoles);
      if (NET.pend && st && st.S && st.S.emg) S.emg = st.S.emg;
    }
  }catch(e){}
  paintNet();
  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0){
    navigator.serviceWorker.register('sw.js').then(function(){
      if (!navigator.onLine) paintNet();
    }).catch(function(){});
  }
  if (window.__SRV && NET.pend) setTimeout(function(){ srvPush(); }, 1500);
})();

/* 暴露给管理端/测试 */
window.OPS = {
  ensure: ensure, role: myRole, can: can, ROLE_DEF: ROLE_DEF,
  homeEntries: homeEntries, meBlock: meBlock, timeline: timeline,
  reviewText: reviewText, exportSum: exportSum,
  state: function(){ return O(); },
  pend: function(){ return NET.pend; }
};

/* 首屏补渲染：主脚本的 boot 走 __AUTH 微任务，早于本文件执行，
   所以首次 render 拿不到 window.OPS。轮询到首页/我的中心已渲染但还没有作业入口时补一次。
   只在这两个视图触发且此时深链已恢复完毕（applyHash 已跑过），不会弄丢 #taskD/... 深链。 */
(function bootPaint(){
  let tries = 0;
  const t = setInterval(function(){
    tries++;
    let vp = null;
    try{ vp = document.getElementById('vp'); }catch(e){}
    const ready = vp && vp.innerHTML && vp.querySelector('.sec-t') &&
      !vp.querySelector('[data-opneed]') && !vp.querySelector('[data-api]') &&
      (S.tab === 'home' || S.tab === 'meC');
    if (ready){
      clearInterval(t);
      try{ render(true); }catch(e){}
    } else if (tries > 80 || (vp && vp.querySelector('[data-opneed]'))){
      clearInterval(t);
    }
  }, 100);
})();
})();
