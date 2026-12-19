/* 统计 index.html 内 STD_RAW 构成（一次性诊断脚本） */
'use strict';
const fs = require('fs');
const lines = fs.readFileSync('prototype/index.html', 'utf8').split('\n');
let start = -1, end = -1;
for (let i = 0; i < lines.length; i++) {
  if (start < 0 && /^const STD_RAW = /.test(lines[i])) start = i;
  else if (start >= 0 && /^\];\s*$/.test(lines[i])) { end = i; break; }
}
console.log('start line(0-based):', start, 'end:', end);
const txt = lines[start].replace(/^const STD_RAW = /, '').replace(/\];\s*$/, ']');
let arr;
try { arr = JSON.parse(txt); } catch (e) { console.log('parse fail:', e.message.slice(0, 200)); process.exit(1); }
console.log('STD_RAW total:', arr.length);
const byKind = {};
arr.forEach(s => { const k = String(s.id || '').split('-')[0]; byKind[k] = (byKind[k] || 0) + 1; });
console.log(byKind);
console.log('ind total:', arr.reduce((a, s) => a + (Array.isArray(s.ind) ? s.ind.length : 0), 0));
const chs = arr.filter(s => /^CHS/.test(s.id));
console.log('CHS entries:', chs.map(s => s.id + ' ' + String(s.t || '').slice(0, 24)).join(' | '));
