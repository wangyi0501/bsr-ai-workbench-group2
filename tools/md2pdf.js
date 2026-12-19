/* md2pdf.js — 把 docs 下的 Markdown 转成 A4 PDF（Edge headless 打印）
 * 用法：node md2pdf.js <md1> <md2> ...   输出到 docs/pdf/<同名>.pdf
 */
const { chromium } = require('playwright-core');
const path = require('path');
const fs = require('fs');

/* ---------- 极简 Markdown → HTML（覆盖本文档集所需语法） ---------- */
function esc(s){ return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function inline(s){
  s = esc(s);
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  s = s.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<i>$2</i>');
  s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
  return s;
}
function md2html(md){
  const lines = md.split(/\r?\n/);
  let h = [], i = 0, inTable = false, listStack = [];
  const closeTable = () => { if (inTable){ h.push('</tbody></table>'); inTable = false; } };
  const closeLists = () => { while (listStack.length){ listStack.pop(); h.push('</ul>'); } };
  const flushList = (ind) => {
    while (listStack.length && listStack[listStack.length-1] >= ind){ listStack.pop(); h.push('</ul>'); }
  };
  while (i < lines.length){
    const L = lines[i];
    if (/^\s*$/.test(L)){ closeTable(); i++; continue; }
    if (/^---+\s*$/.test(L) || /^\*\*\*+\s*$/.test(L)){ closeTable(); closeLists(); h.push('<hr>'); i++; continue; }
    const hm = /^(#{1,4})\s+(.*)$/.exec(L);
    if (hm){ closeTable(); closeLists(); h.push('<h'+hm[1].length+'>'+inline(hm[2])+'</h'+hm[1].length+'>'); i++; continue; }
    if (/^\s*>/.test(L)){ closeTable(); closeLists();
      let buf = [];
      while (i < lines.length && /^\s*>/.test(lines[i])){ buf.push(lines[i].replace(/^\s*>\s?/,'')); i++; }
      h.push('<blockquote>' + buf.map(x => inline(x)).join('<br>') + '</blockquote>'); continue; }
    /* table */
    if (/\|/.test(L) && i+1 < lines.length && /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i+1])){
      closeLists();
      const head = L.split('|').map(x=>x.trim()).filter((x,k,arr)=> !(x==='' && (k===0||k===arr.length-1)));
      i += 2;
      h.push('<table><thead><tr>' + head.map(c=>'<th>'+inline(c)+'</th>').join('') + '</tr></thead><tbody>');
      inTable = true;
      while (i < lines.length && /\|/.test(lines[i]) && !/^\s*$/.test(lines[i])){
        let cells = lines[i].split('|').map(x=>x.trim());
        if (cells[0]==='') cells.shift();
        if (cells[cells.length-1]==='') cells.pop();
        h.push('<tr>' + cells.map(c=>'<td>'+inline(c)+'</td>').join('') + '</tr>');
        i++;
      }
      closeTable(); continue;
    }
    /* lists（统一用 ul；有序列表本文档未用到） */
    const li = /^(\s*)([-*•]|\d+[.)])\s+(.*)$/.exec(L);
    if (li){
      closeTable();
      const ind = Math.floor(li[1].replace(/\t/g,'  ').length / 2);
      flushList(ind);
      if (!listStack.length || listStack[listStack.length-1] < ind){ listStack.push(ind); h.push('<ul>'); }
      h.push('<li>'+inline(li[3])+'</li>'); i++; continue;
    }
    flushList(0); closeTable();
    /* paragraph：连续非空行 */
    let buf = [L]; i++;
    while (i < lines.length && !/^\s*$/.test(lines[i]) && !/^#{1,4}\s/.test(lines[i]) &&
           !/^\s*>/.test(lines[i]) && !/^(\s*)([-*•]|\d+[.)])\s+/.test(lines[i]) && !/^\s*\|/.test(lines[i]) &&
           !/^---+\s*$/.test(lines[i])){ buf.push(lines[i]); i++; }
    h.push('<p>'+inline(buf.join(' ').trim())+'</p>');
  }
  closeLists(); closeTable();
  return h.join('\n');
}

const CSS = `
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  body { font-family: "Microsoft YaHei","PingFang SC","Segoe UI",sans-serif; color:#22303F;
         font-size:10.8pt; line-height:1.72; margin:0; padding:22mm 18mm; }
  h1 { font-size:19pt; color:#0F4C8C; border-bottom:2.5px solid #0F5FA8; padding-bottom:8px;
       margin:0 0 6px; line-height:1.4; }
  h2 { font-size:14pt; color:#0F5FA8; margin:20px 0 8px; border-left:4px solid #F08A24; padding-left:9px; }
  h3 { font-size:12pt; color:#143B53; margin:14px 0 6px; }
  h4 { font-size:11pt; color:#143B53; margin:12px 0 4px; }
  p  { margin:6px 0; text-align:justify; }
  table { border-collapse:collapse; width:100%; margin:9px 0; font-size:9.4pt; }
  th { background:#0F5FA8; color:#fff; font-weight:600; padding:5px 7px; text-align:left; }
  td { border:0.6px solid #C9D6E4; padding:4.5px 7px; vertical-align:top; }
  tr:nth-child(even) td { background:#F4F8FC; }
  blockquote { margin:10px 0; padding:8px 12px; background:#EFF5FB; border-left:4px solid #0F5FA8;
               color:#3C5069; font-size:9.9pt; }
  code { background:#EFF3F8; border:0.5px solid #DCE5EF; border-radius:3px; padding:0.5px 4px;
         font-family:Consolas,monospace; font-size:0.88em; color:#0F4C8C; }
  hr { border:0; border-top:0.8px solid #D5DEE9; margin:14px 0; }
  a { color:#0F5FA8; text-decoration:none; }
  ul { margin:5px 0; padding-left:20px; }
  li { margin:3px 0; }
  b { color:#143B53; }
  .meta { color:#7A8CA0; font-size:9.2pt; margin:0 0 16px; }
`;

(async () => {
  const args = process.argv.slice(2);
  if (!args.length){ console.error('用法：node md2pdf.js <md 文件...>'); process.exit(1); }
  const b = await chromium.launch({ channel: 'msedge', headless: true });
  const outDir = path.join(__dirname, '..', 'docs', 'pdf');
  fs.mkdirSync(outDir, { recursive: true });
  for (const f of args){
    const src = path.resolve(f);
    const md = fs.readFileSync(src, 'utf8');
    const html = '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><style>' + CSS + '</style></head><body>' +
      md2html(md) + '</body></html>';
    const tmp = path.join(outDir, '.tmp.html');
    fs.writeFileSync(tmp, html);
    const name = path.basename(src).replace(/\.md$/i, '') + '.pdf';
    const out = path.join(outDir, name);
    const p = await b.newPage();
    await p.goto('file:///' + tmp.replace(/\\/g, '/'), { waitUntil: 'load' });
    await p.pdf({ path: out, format: 'A4', printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: '<div></div>',
      footerTemplate: '<div style="width:100%;text-align:center;font-size:8px;color:#8FA0B3;font-family:Microsoft YaHei;">' +
        '<span class="pageNumber"></span> / <span class="totalPages"></span></div>',
      margin: { top: '18mm', bottom: '14mm', left: '16mm', right: '16mm' } });
    await p.close();
    fs.unlinkSync(tmp);
    console.log('OK', name, Math.round(fs.statSync(out).size / 1024) + 'KB');
  }
  await b.close();
})();
