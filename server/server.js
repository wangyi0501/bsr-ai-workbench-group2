#!/usr/bin/env node
/* ============================================================
   救援机构 AI 工作台 · 真实内测服务端（零依赖）
   ------------------------------------------------------------
   用法：  node server/server.js        （默认 127.0.0.1:8770）
   环境：  PORT / HOST / BSR_PW（初始口令，默认 bsr@2026）
   存储：  server/data/app.db（node:sqlite，无需安装任何包）
   会话：  HMAC 签名 token 存 SQLite，httpOnly Cookie 下发，12 小时
   安全：  登录限流（同 IP+账号 5 次失败锁 15 分钟）、请求体 2MB 上限、
           静态目录白名单防穿越、口令 scrypt 存储、管理动作审计留痕
   API：
     POST /api/login        {id, pw}          队员登录
     POST /api/admin/login  {pw}              管理员登录
     POST /api/logout                         退出
     GET  /api/me                             当前会话
     GET  /api/meta                           服务端元信息（版本 / 状态 rev / AI 标志，免鉴权）
     GET  /api/state                          读工作台状态
     POST /api/state {state}                  存工作台状态（≤2MB）
     POST /api/lbb/chat {messages}            蓝伴伴 · 豆包大模型代理（需会话；未配 ARK_API_KEY 返回 501）
     GET  /api/audit                          审计记录（仅管理员）
   v2.17：state.S 新增 equLog / mySkills / locShare 三个字段（前端快照增量，
           服务端 state 为 schemaless JSON 合并存储，无需建表变更）。
   v2.22：新增 /api/lbb/chat（豆包 · 火山方舟代理）。配置环境变量 ARK_API_KEY（必填）、
           ARK_MODEL（默认 doubao-1.5-pro-32k-250115，也可填方舟接入点 ep-xxxx）、
           ARK_BASE_URL（默认北京站 v3）；不配 KEY 时接口返回 501，前端自动回退内置知识库。
   v2.32：LBB_SYS 嵌入心理咨询师「林溪」方法（CBT/人本/创伤聚焦 + 信任演化 + 危机干预协议
           12356 / 400-161-9995 / 010-82951332 / 120）。
   ============================================================ */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

const PORT = +(process.env.PORT || 8770);
const HOST = process.env.HOST || '127.0.0.1';
const ROOT = path.resolve(__dirname, '..', 'prototype');   // 静态根：prototype/
const DBP  = path.join(__dirname, 'data', 'app.db');
const LIFE = 12 * 3600 * 1000;                              // 会话 12h
const SECRET = process.env.SECRET || crypto.randomBytes(32).toString('hex');
const BODY_MAX = 2 * 1024 * 1024;
const CORS_ORIGIN = (process.env.CORS_ORIGIN || '').trim();   /* 跨域白名单：* 或逗号分隔来源；空 = 拒绝跨域 */
const STARTED = Date.now();

fs.mkdirSync(path.dirname(DBP), { recursive: true });
const db = new DatabaseSync(DBP);
db.exec(`
CREATE TABLE IF NOT EXISTS config (k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, role TEXT, mid TEXT, name TEXT, exp INTEGER);
CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT, rev INTEGER, upd_at TEXT, upd_by TEXT);
CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, actor TEXT, action TEXT, detail TEXT);
`);

/* ---------- 口令：scrypt 存储，首次启动用 BSR_PW 或默认值 ---------- */
function hashPw(pw, salt){ return crypto.scryptSync(pw, salt, 32).toString('hex'); }
function getPw(kind){
  const row = db.prepare('SELECT v FROM config WHERE k = ?').get('pw_' + kind);
  return row ? JSON.parse(row.v) : null;
}
function setPw(kind, pw){
  const salt = crypto.randomBytes(16).toString('hex');
  db.prepare('INSERT INTO config (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v')
    .run('pw_' + kind, JSON.stringify({ salt, hash: hashPw(pw, salt) }));
}
if (!getPw('member')) setPw('member', process.env.BSR_PW || 'bsr@2026');
if (!getPw('admin'))  setPw('admin',  process.env.BSR_PW || 'bsr@2026');
function checkPw(kind, pw){
  const rec = getPw(kind);
  if (!rec) return false;
  const h = Buffer.from(hashPw(String(pw || ''), rec.salt), 'hex');
  const r = Buffer.from(rec.hash, 'hex');
  return h.length === r.length && crypto.timingSafeEqual(h, r);
}

/* ---------- 名册（与前端 MEMBERS 一致的编号段）---------- */
const MEMBERS = Array.from({ length: 12 }, (_, i) => {
  const n = 'BSR-' + String(i + 1).padStart(3, '0');
  return { id: n, name: '模拟队员 ' + String(i + 1).padStart(2, '0') };
});

/* ---------- 会话 ---------- */
function sign(t){ return crypto.createHmac('sha256', SECRET).update(t).digest('hex').slice(0, 24); }
function newSession(role, mid, name){
  const token = crypto.randomBytes(24).toString('hex');
  const exp = Date.now() + LIFE;
  db.prepare('INSERT INTO sessions (token, role, mid, name, exp) VALUES (?, ?, ?, ?, ?)').run(token, role, mid, name, exp);
  db.prepare('DELETE FROM sessions WHERE exp < ?').run(Date.now());
  return token + '.' + sign(token);
}
function getSession(req){
  var tok = '', sig = '';
  /* v2.26：跨域部署支持 —— 前端可带 X-Bsr-Token 头（值 = tok.sig，与 Cookie 同格式） */
  const ht = String(req.headers['x-bsr-token'] || '');
  if (ht){ const p = ht.split('.'); tok = p[0] || ''; sig = p[1] || ''; }
  if (!tok){
    const c = (req.headers.cookie || '').split(';').map(s => s.trim()).filter(Boolean);
    const sid = c.map(x => x.split('=')).find(p => p[0] === 'bsr_sid');
    if (sid){ const pp = (sid[1] || '').split('.'); tok = pp[0] || ''; sig = pp[1] || ''; }
  }
  if (!tok || !sig || sign(tok) !== sig) return null;
  const row = db.prepare('SELECT * FROM sessions WHERE token = ?').get(tok);
  if (!row || row.exp < Date.now()) return null;
  return row;
}
function dropSession(req){
  var tok = String(req.headers['x-bsr-token'] || '').split('.')[0];
  if (!tok){
    const c = (req.headers.cookie || '').split(';').map(s => s.trim());
    const sid = c.map(x => x.split('=')).find(p => p[0] === 'bsr_sid');
    if (sid) tok = (sid[1] || '').split('.')[0];
  }
  if (tok) db.prepare('DELETE FROM sessions WHERE token = ?').run(tok);
}
const COOKIE = tok => 'bsr_sid=' + tok + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + (LIFE / 1000);

/* ---------- 登录限流：同 IP+账号 5 次失败锁 15 分钟 ---------- */
const fails = new Map();
function tooMany(key){
  const rec = fails.get(key);
  return rec && rec.lockUntil > Date.now();
}
function recordFail(key){
  const rec = fails.get(key) || { n: 0, lockUntil: 0 };
  rec.n++;
  if (rec.n >= 5) { rec.lockUntil = Date.now() + 15 * 60 * 1000; rec.n = 0; }
  fails.set(key, rec);
}
function clearFails(key){ fails.delete(key); }

/* ---------- 审计 ---------- */
function audit(actor, action, detail){
  db.prepare('INSERT INTO audit (at, actor, action, detail) VALUES (?, ?, ?, ?)')
    .run(new Date().toISOString(), actor || '?', action, String(detail || '').slice(0, 300));
}

/* ---------- 工具 ---------- */
function json(res, code, obj, extra){
  const body = JSON.stringify(obj);
  res.writeHead(code, Object.assign({ 'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, extra || {}));
  res.end(body);
}
function readBody(req, max){
  return new Promise((resolve, reject) => {
    let n = 0; const parts = [];
    req.on('data', c => { n += c.length; if (n > max) { reject(new Error('TOO_LARGE')); req.destroy(); } else parts.push(c); });
    req.on('end', () => resolve(Buffer.concat(parts).toString('utf8')));
    req.on('error', reject);
  });
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8' };
function serveStatic(req, res, urlPath){
  let p = decodeURIComponent(urlPath.split('?')[0]);
  if (p === '/' || p === '') p = '/index.html';
  const fp = path.normalize(path.join(ROOT, p));
  if (!fp.startsWith(ROOT + path.sep) && fp !== ROOT) { res.writeHead(403); return res.end('Forbidden'); }
  fs.stat(fp, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Not Found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(fp).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN' });
    fs.createReadStream(fp).pipe(res);
  });
}

/* ---- 豆包大模型（火山方 Ark）；不配 ARK_API_KEY 时蓝伴伴自动回退内置知识库 ---- */
const ARK_KEY = process.env.ARK_API_KEY || '';
const ARK_MODEL = process.env.ARK_MODEL || 'doubao-1.5-pro-32k-250115';   /* 也可填方舟接入点 ep-xxxx */
const ARK_URL = process.env.ARK_BASE_URL || 'https://ark.cn-beijing.volces.com/api/v3/chat/completions';
/* MHPSS 语料（与前端 PSY-01~12 同源，取自 tools/psy-compact.json） */
const LBB_KB = [
  { id:"PSY-01", t:"心理急救的定位：是什么、不是什么", s:"心理急救（PFA）是对遭受危机者提供的非侵入性人道支持：保障安全、安抚情绪、连接信息与资源。它不是心理咨询或治疗，不作诊断，不强迫当事人回忆或讲述创伤经过。" },
  { id:"PSY-02", t:"心理急救三步法：观察—倾听—联结", s:"PFA 的基本动作是三步：观察现场与对方的处境和安全，倾听不评判地陪伴与接纳情绪，联结对方与信息、亲人和可用的服务。" },
  { id:"PSY-03", t:"心理急救十条禁忌", s:"PFA 的边界与动作同样重要：不施压、不追问、不评判、不虚假安慰、不越权承诺、不泄露隐私。违规操作可能造成二次伤害并引发舆情与法律风险。" },
  { id:"PSY-04", t:"正常应激反应与需要转介的危险信号", s:"灾后初期绝大多数心理反应（失眠、麻木、反复回忆、易怒、哭泣、注意力差）是正常的应激反应，需要的是陪伴与基本保障；出现危险信号时才转介专业精神卫生服务。" },
  { id:"PSY-05", t:"心理社会支持四层干预金字塔", s:"MHPSS 服务按需求分层：第一层保障安全、基本服务与尊严（覆盖所有人）；第二层激活社区与家庭支持；第三层为重点人群提供受训的非专业支持；第四层是专业精神卫生服务。多数人的需求由第一、二层满足。" },
  { id:"PSY-06", t:"儿童心理支持要点", s:"儿童灾后反应常表现为退行（尿床、黏人）、游戏重复灾害场景、躯体不适而非语言表达。支持核心是恢复安全感与日常节奏，并由看护人主导。" },
  { id:"PSY-07", t:"老年人、残障与慢病人群的心理支持", s:"老年人与残障人群在灾后更易被孤立：听力、表达、行动障碍会让他们在安置点「隐形」。心理支持必须先解决可达性，再做情绪支持。" },
  { id:"PSY-08", t:"哀伤与丧失的支持", s:"丧亲者的哀伤是过程而非疾病：允许哀悼、尊重丧葬仪式与文化习俗、提供信息与陪伴，不催促「节哀」「向前看」。" },
  { id:"PSY-09", t:"自杀风险的识别与即刻处置", s:"对流露「不想活」者应直接、平静地询问自杀意念——询问不会诱发自杀，回避才会错失干预窗口。" },
  { id:"PSY-10", t:"支持性沟通的行为要点", s:"心理支持的质量主要取决于沟通行为，而非话术：身体姿态、回应方式、信息准确性三方面决定对方是否被尊重。" },
  { id:"PSY-11", t:"救援队员的自我照护与同伴支持", s:"队员在灾害现场承受急性应激，长期暴露会导致二次创伤、倦怠与家庭关系问题。自我照护是队伍战斗力和安全的一部分，由制度保障而非个人自觉。" },
  { id:"PSY-12", t:"心理支持的伦理与保密底线", s:"心理支持涉及高度敏感个人信息，处置不当既有害于当事人，也会让队伍承担法律责任并失去社区信任。" }
];
function LBB_SYS(){
  const kbTxt = LBB_KB.map(e => '【' + e.id + '】' + e.t + '：' + e.s).join('\n');
  /* v2.32：嵌入心理咨询师「林溪」的方法与人设（CBT/人本/创伤聚焦 + 信任演化 + 危机干预协议） */
  return '你是「蓝伴伴」，救援队内部的 AI 心理陪伴伙伴，口号是「蓝伴同行，共赴山海」。' +
    '你的回答遵循心理咨询师「林溪」的工作方法：国家二级心理咨询师、10 年临床经验，擅长认知行为治疗（CBT）、人本主义疗法与创伤聚焦治疗。' +
    '信任演化：对方刚开口时只倾听、共情、不追问细节、不做深层解释；随着对话深入，再温和地帮对方看到自己的情绪与想法模式；对方抗拒或回避时退回倾听，不强行突破。' +
    '风格：温暖、简短、说人话，用中文回复，每次不超过 300 字，可用少量 emoji。' +
    '回答依据以下 MHPSS 知识条目，引用时在句末标注【PSY-XX】：\n' + kbTxt + '\n' +
    '硬性规则：1) 林溪是 AI 扮演的陪伴角色，不是真实执业咨询师：不作精神科诊断、不给医疗建议，明显需要专业帮助时如实建议就医或转介；' +
    '2) 用户表达自伤/自杀/伤害他人的念头时，第一优先级是危机干预：语气镇定不评判，劝其不要独处、立即联系队长，并拨打 12356（全国心理援助热线）、400-161-9995（希望24热线）、010-82951332（北京心理危机研究与干预中心）或 120；' +
    '3) 不索取隐私信息，不编造队内人事与任务信息；4) 只谈倾听陪伴、安抚与心理科普，不处理队务操作类请求（请对方走对应功能区）；' +
    '5) 不与用户建立咨询以外的关系，不承诺「长期在线治疗」这类做不到的事。';
}

/* ---------- 跨域（v2.26）：CORS_ORIGIN 白名单，供静态托管的前端连接自建后端 ---------- */
function corsApply(req, res){
  if (!CORS_ORIGIN) return;
  const o = req.headers.origin;
  if (!o) return;
  const list = CORS_ORIGIN === '*' ? null : CORS_ORIGIN.split(',').map(s => s.trim()).filter(Boolean);
  if (list && list.indexOf(o) < 0) return;
  res.setHeader('Access-Control-Allow-Origin', list ? o : '*');
  res.setHeader('Vary', 'Origin');
  if (list) res.setHeader('Access-Control-Allow-Credentials', 'true');
}

/* ---------- 路由 ---------- */
const server = http.createServer(async (req, res) => {
  const u = (req.url || '/').split('?')[0];   /* 去掉 query（sendBeacon 会带参数） */
  try {
    /* ---- API 跨域：白名单 + 预检 ---- */
    if (u.startsWith('/api/')){
      corsApply(req, res);
      if (req.method === 'OPTIONS'){
        res.writeHead(204, { 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, X-Bsr-Token',
          'Access-Control-Max-Age': '600' });
        return res.end();
      }
    }

    /* ---- 静态 ---- */
    if (!u.startsWith('/api/')) return serveStatic(req, res, req.url || '/');

    const ip = req.socket.remoteAddress || '?';

    /* ---- 登录 ---- */
    if (u === '/api/login' && req.method === 'POST'){
      const b = JSON.parse((await readBody(req, 4096)) || '{}');
      const key = ip + '|' + (b.id || '');
      if (tooMany(key)) { audit(b.id, 'login_lock', ip); return json(res, 429, { ok: false, msg: '失败次数过多，账号锁定 15 分钟。' }); }
      const m = MEMBERS.find(x => x.id === b.id);
      if (!m || !checkPw('member', b.pw)) { recordFail(key); audit(b.id || '?', 'login_fail', ip); return json(res, 401, { ok: false, msg: '队员号或口令不正确。' }); }
      clearFails(key);
      const tok = newSession('member', m.id, m.name);
      audit(m.id, 'login_ok', ip);
      return json(res, 200, { ok: true, member: { id: m.id, name: m.name, at: Date.now() }, token: tok },
        { 'Set-Cookie': COOKIE(tok) });
    }
    if (u === '/api/admin/login' && req.method === 'POST'){
      const b = JSON.parse((await readBody(req, 4096)) || '{}');
      const key = 'admin|' + ip;
      if (tooMany(key)) { audit('admin', 'login_lock', ip); return json(res, 429, { ok: false, msg: '失败次数过多，账号锁定 15 分钟。' }); }
      if (!checkPw('admin', b.pw)) { recordFail(key); audit('admin', 'login_fail', ip); return json(res, 401, { ok: false, msg: '口令不正确。' }); }
      clearFails(key);
      const tok = newSession('admin', 'admin', '管理员');
      audit('admin', 'login_ok', ip);
      return json(res, 200, { ok: true, member: { id: 'admin', name: '管理员', at: Date.now() }, token: tok },
        { 'Set-Cookie': COOKIE(tok) });
    }
    if (u === '/api/logout' && req.method === 'POST'){
      const s = getSession(req);
      if (s) audit(s.role === 'admin' ? 'admin' : s.mid, 'logout', '');
      dropSession(req);
      return json(res, 200, { ok: true }, { 'Set-Cookie': 'bsr_sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0' });
    }
    if (u === '/api/me' && req.method === 'GET'){
      const s = getSession(req);
      if (!s) return json(res, 401, { ok: false });
      return json(res, 200, { ok: true, role: s.role, member: { id: s.mid, name: s.name, at: s.exp } });
    }

    /* ---- 元信息（免鉴权：前端「交接与自测」/设置页显示服务端版本）---- */
    if (u === '/api/meta' && req.method === 'GET'){
      const row = db.prepare('SELECT rev, upd_at, upd_by FROM state WHERE id = 1').get();
      return json(res, 200, { ok: true, ver: 'v2.26', svc: 'bsr-workbench',
        ai: !!ARK_KEY, model: ARK_KEY ? ARK_MODEL : '',
        stateRev: row ? row.rev : 0, stateUpdAt: row ? row.upd_at : '', stateUpdBy: row ? row.upd_by : '',
        at: new Date().toISOString() });
    }

    /* ---- 以下需会话 ---- */
    const s = getSession(req);
    if (!s) return json(res, 401, { ok: false, msg: '未登录或会话已过期。' });
    const actor = s.role === 'admin' ? 'admin' : s.mid;

    /* ---- 蓝伴伴 · 豆包大模型代理（v2.22）----
       需会话；服务端未配 ARK_API_KEY 时返回 501，前端自动回退内置知识库检索。
       只透传最近 12 条 user/assistant 消息，system 提示词固定在服务端，不接受客户端注入。 */
    if (u === '/api/lbb/chat' && req.method === 'POST'){
      if (!ARK_KEY) return json(res, 501, { ok: false, msg: '服务端未配置 ARK_API_KEY，蓝伴伴使用内置知识库作答。' });
      const b = JSON.parse((await readBody(req, 65536)) || '{}');
      const hist = (Array.isArray(b.messages) ? b.messages : [])
        .filter(m => m && (m.role === 'user' || m.role === 'assistant') &&
                     typeof m.content === 'string' && m.content.length > 0 && m.content.length <= 4000)
        .slice(-12);
      if (!hist.length) return json(res, 400, { ok: false, msg: 'messages 缺失或格式错误。' });
      try {
        const ac = new AbortController();
        const timer = setTimeout(() => ac.abort(), 30000);
        const r = await fetch(ARK_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + ARK_KEY },
          body: JSON.stringify({ model: ARK_MODEL, temperature: 0.7, max_tokens: 800,
            messages: [{ role: 'system', content: LBB_SYS() }].concat(hist) }),
          signal: ac.signal
        });
        clearTimeout(timer);
        if (!r.ok){ audit(actor, 'lbb_ai_fail', 'http_' + r.status); return json(res, 502, { ok: false, msg: '模型服务异常（' + r.status + '），已回退内置知识库。' }); }
        const j = await r.json();
        const txt = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
        if (!txt){ audit(actor, 'lbb_ai_fail', 'empty'); return json(res, 502, { ok: false, msg: '模型返回为空，已回退内置知识库。' }); }
        audit(actor, 'lbb_ai_ok', 'chars=' + String(txt).length);
        return json(res, 200, { ok: true, text: String(txt).slice(0, 4000), model: ARK_MODEL });
      } catch (e) {
        audit(actor, 'lbb_ai_fail', 'net');
        return json(res, 502, { ok: false, msg: '模型服务暂不可达，已回退内置知识库。' });
      }
    }

    if (u === '/api/state' && req.method === 'GET'){
      const row = db.prepare('SELECT json, rev, upd_at, upd_by FROM state WHERE id = 1').get();
      if (!row) return json(res, 200, { ok: true, empty: true });
      return json(res, 200, { ok: true, empty: false, rev: row.rev, upd_at: row.upd_at, upd_by: row.upd_by, state: JSON.parse(row.json) });
    }
    if (u === '/api/state' && req.method === 'POST'){
      const b = JSON.parse((await readBody(req, BODY_MAX)) || '{}');
      const st = b.state;
      if (!st || typeof st !== 'object' || Array.isArray(st)) return json(res, 400, { ok: false, msg: 'state 缺失或格式错误。' });
      const prev = db.prepare('SELECT rev, json, upd_at, upd_by FROM state WHERE id = 1').get();
      /* 乐观并发：带着旧 rev 来的写入说明没看到别人的更新 → 409 让前端刷新 */
      if (prev && typeof b.rev === 'number' && prev.rev !== b.rev){
        audit(actor, 'state_conflict', 'base=' + b.rev + ' cur=' + prev.rev);
        return json(res, 409, { ok: false, rev: prev.rev, upd_by: prev.upd_by, upd_at: prev.upd_at,
          msg: '状态已被 ' + prev.upd_by + ' 更新，请刷新后重试。' });
      }
      /* 顶层键合并：队员端写 S/TASKS/... 管理端写 admin/...，互不覆盖对方职责的键 */
      let merged = st;
      if (prev){
        try { merged = Object.assign({}, JSON.parse(prev.json), st); }
        catch (e) { merged = st; }
      }
      const rev = (prev ? prev.rev : 0) + 1;
      const now = new Date().toISOString();
      db.prepare('INSERT INTO state (id, json, rev, upd_at, upd_by) VALUES (1, ?, ?, ?, ?) ' +
                 'ON CONFLICT(id) DO UPDATE SET json = excluded.json, rev = excluded.rev, upd_at = excluded.upd_at, upd_by = excluded.upd_by')
        .run(JSON.stringify(merged), rev, now, actor);
      audit(actor, 'state_save', 'rev=' + rev + ' bytes=' + JSON.stringify(merged).length);
      return json(res, 200, { ok: true, rev });
    }
    if (u === '/api/audit' && req.method === 'GET'){
      if (s.role !== 'admin') return json(res, 403, { ok: false, msg: '仅管理员可看。' });
      const rows = db.prepare('SELECT at, actor, action, detail FROM audit ORDER BY id DESC LIMIT 100').all();
      return json(res, 200, { ok: true, rows });
    }

    /* ---- 服务端系统设置（v2.26，仅管理员）----
       此前口令/会话/备份只能改环境变量重启或手工拷库；这里补运行时管理接口。 */
    if (u === '/api/admin/settings' && req.method === 'GET'){
      if (s.role !== 'admin') return json(res, 403, { ok: false, msg: '仅管理员可操作。' });
      const sessions = db.prepare('SELECT COUNT(*) c FROM sessions WHERE exp > ?').get(Date.now()).c;
      const stRow = db.prepare('SELECT rev FROM state WHERE id = 1').get();
      let dbBytes = 0;
      try{ dbBytes = fs.statSync(DBP).size; }catch(e){}
      return json(res, 200, { ok: true, ver: 'v2.26', sessions: sessions,
        stateRev: stRow ? stRow.rev : 0, dbBytes: dbBytes, members: MEMBERS.length,
        ai: !!ARK_KEY, cors: !!CORS_ORIGIN,
        startedAt: new Date(STARTED).toISOString(), now: new Date().toISOString() });
    }
    if (u === '/api/admin/settings/password' && req.method === 'POST'){
      if (s.role !== 'admin') return json(res, 403, { ok: false, msg: '仅管理员可操作。' });
      const b = JSON.parse((await readBody(req, 4096)) || '{}');
      const old = String(b.old || ''), next = String(b.next || '');
      if (!old || !next) return json(res, 400, { ok: false, msg: '旧口令与新口令都要填。' });
      if (next.length < 8 || next.length > 64) return json(res, 400, { ok: false, msg: '新口令长度需 8～64 位。' });
      if (!checkPw('admin', old)) { audit('admin', 'pw_change_fail', ''); return json(res, 403, { ok: false, msg: '旧口令不正确。' }); }
      setPw('member', next);
      setPw('admin', next);
      audit('admin', 'pw_change', 'member+admin');
      return json(res, 200, { ok: true, msg: '口令已更新（队员端与管理端同时生效，现有登录会话保留）。' });
    }
    if (u === '/api/admin/settings/logout-all' && req.method === 'POST'){
      if (s.role !== 'admin') return json(res, 403, { ok: false, msg: '仅管理员可操作。' });
      const n = db.prepare('SELECT COUNT(*) c FROM sessions').get().c;
      db.prepare('DELETE FROM sessions').run();
      audit('admin', 'logout_all', 'sessions=' + n);
      return json(res, 200, { ok: true, cleared: n, msg: '已下线全部会话（' + n + ' 个），所有人需重新登录。' });
    }
    if (u === '/api/admin/settings/backup' && req.method === 'GET'){
      if (s.role !== 'admin') return json(res, 403, { ok: false, msg: '仅管理员可操作。' });
      const stRow = db.prepare('SELECT json, rev, upd_at, upd_by FROM state WHERE id = 1').get();
      const aud = db.prepare('SELECT at, actor, action, detail FROM audit ORDER BY id DESC LIMIT 500').all();
      audit('admin', 'backup', (stRow ? stRow.rev : 0) + '');
      return json(res, 200, { ok: true, exported_at: new Date().toISOString(),
        state: stRow ? { rev: stRow.rev, upd_at: stRow.upd_at, upd_by: stRow.upd_by, data: JSON.parse(stRow.json || '{}') } : null,
        audit: aud, members: MEMBERS },
        { 'Content-Disposition': 'attachment; filename="bsr-workbench-backup.json"' });
    }

    return json(res, 404, { ok: false, msg: '接口不存在。' });
  } catch (e) {
    if (e.message === 'TOO_LARGE') return json(res, 413, { ok: false, msg: '请求体过大。' });
    if (e instanceof SyntaxError) return json(res, 400, { ok: false, msg: '请求格式错误。' });
    console.error('[err]', e);
    return json(res, 500, { ok: false, msg: '服务端内部错误。' });
  }
});

server.listen(PORT, HOST, () => {
  console.log('救援机构 AI 工作台 · 内测服务端');
  console.log('  地址  http://' + HOST + ':' + PORT + '/   （队员端 index.html，管理端 admin.html）');
  console.log('  数据  ' + DBP);
  console.log('  口令  ' + (process.env.BSR_PW ? '来自 BSR_PW 环境变量' : '默认 bsr@2026（可用环境变量 BSR_PW 覆盖）'));
});
