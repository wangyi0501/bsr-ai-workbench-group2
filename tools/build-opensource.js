#!/usr/bin/env node
/* 组装开源包：复制前端/后端/测试 → 脱敏（内测链接、内嵌二维码、服务版本）→ 校验 */
const fs = require('fs');
const path = require('path');
const QR = require('qrcode');

(async () => {
const SRC = path.join(__dirname, '..');
const OUT = path.join(SRC, '..', 'bsr-workbench-opensource');

function cp(src, dest){ fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.copyFileSync(src, dest); }
function rd(p){ return fs.readFileSync(p, 'utf8'); }
function wr(p, s){ fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); }

/* 只清理由本脚本管理的目录（docs/ 与根文档手工维护，不删） */
for (const d of ['prototype', 'server', 'tests'])
  fs.rmSync(path.join(OUT, d), { recursive: true, force: true });

/* 1. 前端（脱敏副本） */
let idx = rd(path.join(SRC, 'prototype/index.html'));
const before = idx.length;
// 1a. 兜底链接 → 占位
idx = idx.replace("get code(){ return window.__SC || '6OQZJAGSBO'; },",
                 "get code(){ return window.__SC || 'YOUR-CODE'; },");
idx = idx.replace("? 'https://bsr-workbench.app.workbuddy.host/'",
                 "? 'https://your-workbench.example.com/'");
if (idx.length === before) throw new Error('index.html 兜底替换未生效');

// 1b. 内嵌二维码 → 占位链接重新生成
const qrData = await QR.toDataURL('https://your-workbench.example.com/?sharecode=YOUR-CODE',
                            { width: 472, margin: 1, color: { dark: '#0F2B4C', light: '#FFFFFF' } });
const m = idx.match(/qr:'data:image\/png;base64,[^']+',/);
if (!m) throw new Error('未找到内嵌二维码');
idx = idx.replace(m[0], "qr:'" + qrData + "',");
wr(path.join(OUT, 'prototype/index.html'), idx);

for (const f of ['login.html', 'admin.html'])
  cp(path.join(SRC, 'prototype', f), path.join(OUT, 'prototype', f));
for (const f of ['bsr-logo.png', 'bsr-logo-256.png', 'bsr-logo.svg'])
  cp(path.join(SRC, 'prototype/assets', f), path.join(OUT, 'prototype/assets', f));
// share-qr.png / bsr-logo-src.jpg 不入开源包（前者指向内测链接，后者为原图素材）

/* 2. 后端（零依赖，仅改版本标识） */
let srv = rd(path.join(SRC, 'server/server.js'));
srv = srv.replace("ver: 'v2.17', svc: 'bsr-workbench'", "ver: 'v2.20', svc: 'rescue-workbench'");
wr(path.join(OUT, 'server/server.js'), srv);
wr(path.join(OUT, 'server/package.json'), JSON.stringify({
  name: 'rescue-workbench-server',
  version: '2.20.0',
  private: false,
  description: '救援机构 AI 工作台 · 零依赖后端（Node 内置 SQLite，无需 npm install）',
  main: 'server.js',
  scripts: { start: 'node server.js' },
  engines: { node: '>=22.5.0' },
  license: 'MIT'
}, null, 2) + '\n');
cp(path.join(SRC, 'server/README.md'), path.join(OUT, 'server/README.md'));

/* 3. 测试脚本（路径布局与原 tools/ 相同：与 prototype/ 同级） */
for (const f of ['virtual-member-sim.js', 'static-host-sim.js', 'sharecode-sim.js', 'tab-mec-check.js'])
  cp(path.join(SRC, 'tools', f), path.join(OUT, 'tests', f));

/* 4. 校验 */
let fail = 0;
const check = (name, cond) => { console.log((cond ? 'PASS' : 'FAIL') + '  ' + name); if (!cond) fail++; };
const outIdx = rd(path.join(OUT, 'prototype/index.html'));
check('index.html 无内测链接/分享码残留', !outIdx.includes('bsr-workbench.app.workbuddy.host') && !outIdx.includes('6OQZJAGSBO'));
check('index.html 占位二维码已内嵌', outIdx.includes('data:image/png;base64,'));
const outSrv = rd(path.join(OUT, 'server/server.js'));
check('server.js 无内测链接残留', !outSrv.includes('bsr-workbench.app.workbuddy.host'));
const outLogin = rd(path.join(OUT, 'prototype/login.html'));
check('login.html 无泄露', !outLogin.includes('bsr-workbench.app.workbuddy.host') && !outLogin.includes('6OQZJAGSBO'));
const outAdmin = rd(path.join(OUT, 'prototype/admin.html'));
check('admin.html 无泄露', !outAdmin.includes('bsr-workbench.app.workbuddy.host') && !outAdmin.includes('6OQZJAGSBO'));
['prototype/index.html','prototype/login.html','prototype/admin.html','server/server.js','server/package.json',
 'tests/virtual-member-sim.js','tests/static-host-sim.js','tests/sharecode-sim.js','tests/tab-mec-check.js']
  .forEach(f => check('文件存在 ' + f, fs.existsSync(path.join(OUT, f))));

console.log(fail ? '\n存在失败项' : '\n组装完成: ' + OUT);
process.exit(fail ? 1 : 0);
})().catch(e => { console.error('组装失败:', e.message); process.exit(1); });
