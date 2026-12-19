#!/usr/bin/env node
/* 服务端设置专项回归（v2.26）：管理接口 + 跨域 + 令牌会话。
   自行拉起 8791 端口临时服务端（独立端口避免碰内测库），跑完改回口令再退出。
   覆盖：登录带 token / X-Bsr-Token 会话 / settings 概览 / 改口令（错旧口令 403、
   新口令生效旧口令失效）/ logout-all / 备份下载 / CORS 白名单与预检 / 未登录 401。 */
const { spawn } = require('child_process');
const path = require('path');
const PORT = 8791;
const BASE = 'http://127.0.0.1:' + PORT;
const ROOT = path.resolve(__dirname, '..');

let pass = 0, fail = 0;
const ok = (n, c, extra) => { c ? pass++ : fail++; console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (c ? '' : '   ← ' + (extra || ''))); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const srv = spawn(process.execPath, ['server/server.js'], {
    cwd: ROOT,
    env: Object.assign({}, process.env, { PORT: String(PORT), CORS_ORIGIN: 'http://127.0.0.1:9999' }),
    stdio: 'ignore'
  });
  // 等服务就绪
  let up = false;
  for (let i = 0; i < 40 && !up; i++){
    await sleep(150);
    up = await fetch(BASE + '/api/meta').then(r => r.ok).catch(() => false);
  }
  if (!up){ console.error('服务端未能启动'); srv.kill(); process.exit(1); }

  try {
    /* 1. meta */
    const meta = await fetch(BASE + '/api/meta').then(r => r.json());
    ok('SS-01 meta 可访问且版本 v2.26', meta.ok && meta.ver === 'v2.26', JSON.stringify(meta).slice(0, 120));

    /* 2. 未登录访问设置接口 */
    const r401 = await fetch(BASE + '/api/admin/settings');
    ok('SS-02 未登录访问 settings 被拒 401', r401.status === 401, String(r401.status));

    /* 3. 管理登录返回 token */
    const lg = await fetch(BASE + '/api/admin/login', { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pw: 'bsr@2026' }) }).then(r => r.json());
    ok('SS-03 管理登录成功且返回 token', lg.ok && /^[a-f0-9]+\.[a-f0-9]+$/.test(lg.token || ''), '');
    const TOK = lg.token;

    /* 4. 令牌头会话 */
    const me = await fetch(BASE + '/api/me', { headers: { 'X-Bsr-Token': TOK } }).then(r => r.json());
    ok('SS-04 X-Bsr-Token 头维持会话', me.ok && me.role === 'admin', JSON.stringify(me));

    /* 5. 概览 */
    const st = await fetch(BASE + '/api/admin/settings', { headers: { 'X-Bsr-Token': TOK } }).then(r => r.json());
    ok('SS-05 设置概览（会话数/rev/库大小/成员）',
       st.ok && st.sessions >= 1 && typeof st.stateRev === 'number' && st.dbBytes > 0 && st.members === 12,
       JSON.stringify(st).slice(0, 160));

    /* 6. 改口令：旧口令错 → 403 */
    const pwBad = await fetch(BASE + '/api/admin/settings/password', { method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Bsr-Token': TOK },
      body: JSON.stringify({ old: 'wrong-old', next: 'newpw@2026x' }) });
    ok('SS-06 旧口令错误 → 403', pwBad.status === 403, String(pwBad.status));

    /* 7. 改口令成功 → 旧口令失效、新口令可登录 */
    const pwOk = await fetch(BASE + '/api/admin/settings/password', { method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Bsr-Token': TOK },
      body: JSON.stringify({ old: 'bsr@2026', next: 'newpw@2026x' }) }).then(r => r.json());
    ok('SS-07 改口令成功', pwOk.ok, JSON.stringify(pwOk));
    const oldFail = await fetch(BASE + '/api/admin/login', { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pw: 'bsr@2026' }) });
    ok('SS-08 旧口令登录失效', oldFail.status === 401, String(oldFail.status));
    const newOk = await fetch(BASE + '/api/admin/login', { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pw: 'newpw@2026x' }) }).then(r => r.json());
    ok('SS-09 新口令可登录（队员端同步生效）', newOk.ok, '');

    /* 8. logout-all：旧令牌全部失效 */
    const la = await fetch(BASE + '/api/admin/settings/logout-all', { method: 'POST',
      headers: { 'X-Bsr-Token': newOk.token } }).then(r => r.json());
    ok('SS-10 下线全部会话', la.ok && la.cleared >= 2, JSON.stringify(la));
    const meAfter = await fetch(BASE + '/api/me', { headers: { 'X-Bsr-Token': TOK } });
    ok('SS-11 旧令牌已失效', meAfter.status === 401, String(meAfter.status));

    /* 9. 备份下载 */
    const lg2 = await fetch(BASE + '/api/admin/login', { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pw: 'newpw@2026x' }) }).then(r => r.json());
    const bak = await fetch(BASE + '/api/admin/settings/backup', { headers: { 'X-Bsr-Token': lg2.token } }).then(r => r.json());
    ok('SS-12 备份 JSON（含审计与状态）', bak.ok && bak.audit && typeof bak.exported_at === 'string' &&
       Array.isArray(bak.members) && bak.members.length === 12, '');
    const cd = await fetch(BASE + '/api/admin/settings/backup', { headers: { 'X-Bsr-Token': lg2.token } });
    ok('SS-13 备份带下载头', (cd.headers.get('content-disposition') || '').includes('attachment'), cd.headers.get('content-disposition'));

    /* 10. CORS：白名单内放行 + 预检；白名单外不带 CORS 头 */
    const pf = await fetch(BASE + '/api/meta', { method: 'OPTIONS',
      headers: { 'Origin': 'http://127.0.0.1:9999', 'Access-Control-Request-Method': 'POST' } });
    ok('SS-14 预检 204 且放行白名单来源', pf.status === 204 &&
       pf.headers.get('access-control-allow-origin') === 'http://127.0.0.1:9999' &&
       (pf.headers.get('access-control-allow-headers') || '').includes('X-Bsr-Token'),
       pf.status + '/' + pf.headers.get('access-control-allow-origin'));
    const pfBad = await fetch(BASE + '/api/meta', { method: 'OPTIONS',
      headers: { 'Origin': 'http://evil.example', 'Access-Control-Request-Method': 'POST' } });
    ok('SS-15 白名单外来源不给 CORS 头', pfBad.status === 204 && !pfBad.headers.get('access-control-allow-origin'), '');
    const cr = await fetch(BASE + '/api/meta', { headers: { 'Origin': 'http://127.0.0.1:9999' } });
    ok('SS-16 实际请求带 Allow-Credentials', cr.headers.get('access-control-allow-credentials') === 'true', '');

    /* 11. 队员登录同样返回 token */
    const mlg = await fetch(BASE + '/api/login', { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: 'BSR-001', pw: 'newpw@2026x' }) }).then(r => r.json());
    ok('SS-17 队员登录带 token', mlg.ok && /^[a-f0-9]+\.[a-f0-9]+$/.test(mlg.token || ''), '');
    const mme = await fetch(BASE + '/api/me', { headers: { 'X-Bsr-Token': mlg.token } }).then(r => r.json());
    ok('SS-18 队员令牌会话可用', mme.ok && mme.member.id === 'BSR-001', JSON.stringify(mme));
  } finally {
    /* 恢复口令为默认（直接改库内 config，避免污染内测口令） */
    try {
      const DatabaseSync = require('node:sqlite').DatabaseSync;
      const db = new DatabaseSync(path.join(ROOT, 'server', 'data', 'app.db'));
      const rec = JSON.parse(db.prepare('SELECT v FROM config WHERE k=?').get('pw_member').v);
      // 用默认口令重播种 member/admin
      const crypto = require('crypto');
      for (const kind of ['member', 'admin']){
        const salt = crypto.randomBytes(16).toString('hex');
        const hash = crypto.scryptSync('bsr@2026', salt, 32).toString('hex');
        db.prepare('INSERT INTO config (k,v) VALUES (?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v')
          .run('pw_' + kind, JSON.stringify({ salt, hash }));
      }
      db.close();
      console.log('口令已恢复为默认 bsr@2026（盐已更新）');
    } catch (e) { console.error('恢复口令失败（如需请手动）:', e.message); }
    srv.kill();
  }
  console.log('\n合计: ' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
