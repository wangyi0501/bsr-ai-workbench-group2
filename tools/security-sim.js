/* 救援机构 AI 工作台 v2.10 · 前后端安全测试（黑盒）
   攻击面：队员登录口 login.html / 队员端 index.html / 管理端 admin.html / 本地静态服务
   判定原则：不看代码自证，只看攻击是否真的执行（window.__pwn 标记 / 跳转落点 / 导出文件内容） */
const { chromium } = require('playwright-core');
const fs = require('fs');
const { execSync } = require('child_process');
const BASE = 'http://127.0.0.1:8765';
let fails = 0, notes = [];
function ok(name, cond, detail){
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  <- ' + detail));
  if (!cond) fails++;
}
function note(name, detail){ console.log('NOTE ' + name + '  <- ' + detail); notes.push(name); }
const R_SAME = new RegExp('^' + BASE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/(index\\.html(#.*)?)?$');

(async()=>{
  const b = await chromium.launch({ channel:'msedge', headless:true });

  /* ========== S-A 认证与会话 ========== */
  console.log('--- S-A 认证与会话 ---');
  {
    const ctx = await b.newContext({ viewport:{ width:390, height:844 } });
    const p = await ctx.newPage();
    await p.goto(BASE + '/index.html#taskD/K05'); await p.waitForTimeout(500);
    ok('A1 未登录深链被拦回登录页', /login\.html/.test(p.url()), p.url());

    await p.fill('#no', 'BSR-001'); await p.fill('#pw', 'bsr@2026'); await p.click('#submit'); await p.waitForTimeout(1800);
    ok('A2 正常登录进入工作台（深链保留）', /index\.html#taskD\/K05/.test(p.url()), p.url());

    await p.evaluate(() => {
      const m = JSON.parse(localStorage.getItem('bsr_member'));
      m.at = Date.now() - 13 * 3600 * 1000;
      localStorage.setItem('bsr_member', JSON.stringify(m));
    });
    await p.reload(); await p.waitForTimeout(600);
    ok('A3 会话超 12h 被过期拦截', /login\.html/.test(p.url()), p.url());
    await ctx.close();
  }
  {
    const ctx = await b.newContext({ viewport:{ width:390, height:844 } });
    const p = await ctx.newPage();
    await p.goto(BASE + '/index.html'); await p.waitForTimeout(400);
    await p.evaluate(() => localStorage.setItem('bsr_member', JSON.stringify({ id:'x"><img src=x onerror=1>', name:'入侵者' })));
    await p.goto(BASE + '/index.html'); await p.waitForTimeout(500);
    ok('A4 伪造畸形队员号被正则拦截', /login\.html/.test(p.url()), p.url());
    await p.evaluate(() => localStorage.setItem('bsr_member', JSON.stringify({ id:'BSR-999', name:'伪造队员', role:'伪造' })));
    await p.goto(BASE + '/index.html'); await p.waitForTimeout(500);
    note('A5 客户端会话可伪造（BSR-999 可进入）——原型已知限制：门禁是体验层不是安全边界，正式版必须服务端会话', p.url().slice(-30));
    const leaked = await p.evaluate(() => !!document.querySelector('img[src="x"]'));
    ok('A6 伪造姓名中的 img 未成为真实元素', !leaked, '');
    await ctx.close();
  }
  {
    const ctx = await b.newContext({ viewport:{ width:1200, height:800 } });
    const p = await ctx.newPage();
    await p.goto(BASE + '/admin.html'); await p.waitForTimeout(300);
    for (let i = 0; i < 3; i++){ await p.fill('#gpw', 'bad' + i); await p.click('#gbtn'); await p.waitForTimeout(150); }
    ok('A7 管理端连错 3 次进入冷却', await p.isDisabled('#gbtn'), await p.textContent('#gbtn'));
    const p2 = await ctx.newPage();           /* 新标签页 = 全新 sessionStorage */
    await p2.goto(BASE + '/admin.html'); await p2.waitForTimeout(400);
    ok('A8 冷却对新标签页仍生效（localStorage）', await p2.isDisabled('#gbtn'), await p2.textContent('#gbtn'));
    await p2.evaluate(() => localStorage.removeItem('bsr_admin_lock'));
    await p2.reload(); await p2.waitForTimeout(300);
    await p2.fill('#gpw', 'bsr@2026'); await p2.click('#gbtn'); await p2.waitForTimeout(400);
    ok('A9 清冷却后口令可正常登录', await p2.evaluate(() => document.getElementById('app').classList.contains('on')), '');
    note('A10 sessionStorage 管理端会话可在本机控制台伪造——原型已知限制，正式版服务端鉴权', '');
    await ctx.close();
  }

  /* ========== S-B 开放重定向 ========== */
  console.log('--- S-B 开放重定向（login?next=）---');
  {
    const ctx = await b.newContext({ viewport:{ width:390, height:844 } });
    const p = await ctx.newPage();
    const cases = [
      ['B1', encodeURIComponent('//evil.com'), '协议相对地址'],
      ['B2', encodeURIComponent('https://evil.com/pwn'), '绝对外域'],
      ['B3', encodeURIComponent('javascript:alert(1)'), 'javascript 协议'],
      ['B4', encodeURIComponent(encodeURIComponent('#task')), '双重编码'],
      ['B5', encodeURIComponent('#me#/../../etc'), '锚点带路径穿越']
    ];
    for (const [id, val, desc] of cases){
      await p.goto(BASE + '/login.html?next=' + val).catch(() => {}); await p.waitForTimeout(400);
      await p.fill('#no', 'BSR-001'); await p.fill('#pw', 'bsr@2026'); await p.click('#submit'); await p.waitForTimeout(2000);
      await p.waitForLoadState('load').catch(() => {});
      ok(id + ' ' + desc + ' 不外跳', R_SAME.test(p.url()), p.url());
    }
    await p.goto(BASE + '/login.html?next=%23me').catch(() => {}); await p.waitForTimeout(400);
    await p.fill('#no', 'BSR-001'); await p.fill('#pw', 'bsr@2026'); await p.click('#submit'); await p.waitForTimeout(2000);
    await p.waitForLoadState('load').catch(() => {});
    ok('B6 正常 next=%23me 登录后回跳', /index\.html#me$/.test(p.url()), p.url());
    await ctx.close();
  }

  /* ========== S-C 注入（存储型 / 反射型 / DOM）========== */
  console.log('--- S-C 注入 ---');
  const PAY = '<img src=x onerror="window.__pwn=1">';
  {
    const ctx = await b.newContext({ viewport:{ width:390, height:844 } });
    const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(BASE + '/index.html'); await p.waitForTimeout(300);
    await p.evaluate(() => localStorage.setItem('bsr_member', JSON.stringify({ id:'BSR-001', name:'模拟队员 01', role:'队务', train:'知识检索', at:Date.now() })));
    await p.goto(BASE + '/index.html'); await p.waitForTimeout(500);
    await p.evaluate(() => { S.stack = [{ n:'taskD', p:'K03' }]; S.tab = 'task'; render(); }); await p.waitForTimeout(250);
    await p.click('[data-taskedit]'); await p.waitForTimeout(200);
    await p.fill('#f_nm', PAY + '收集课前案例');
    await p.click('[data-savetask]'); await p.waitForTimeout(300);
    const x1 = await p.evaluate(() => ({ flag: window.__pwn, imgs: document.querySelectorAll('#vp img[src="x"]').length }));
    ok('C1 队员端任务标题注入不执行', !x1.flag && x1.imgs === 0, JSON.stringify(x1));
    ok('C2 注入文本被转义可见', await p.evaluate(() => document.querySelector('#vp').innerText.includes('<img')), '');
    await p.evaluate(() => { S.stack = []; S.tab = 'mat'; render(); }); await p.waitForTimeout(200);
    await p.click('[data-matnew]'); await p.waitForTimeout(250);
    await p.fill('#n_nm', '<svg onload=__pwn2=1>X物');
    await p.selectOption('#n_cat', { index: 1 });
    await p.fill('#n_qty', '1');
    await p.selectOption('#n_unit', { index: 1 });
    await p.fill('#n_loc', 'Z99');
    await p.fill('#n_who', PAY);
    await p.click('[data-savematnew]'); await p.waitForTimeout(300);
    const x2 = await p.evaluate(() => ({ flag: window.__pwn2, raw: document.querySelector('#vp').innerHTML.includes('<svg onload'), lit: document.querySelector('#vp').innerText.includes('<svg') }));
    ok('C3 物资名称注入不执行且被转义', !x2.flag && !x2.raw && x2.lit, JSON.stringify(x2));
    await p.click('[data-closesheet="1"]').catch(() => {}); await p.waitForTimeout(250);
    await p.evaluate(() => { const m = MATS[MATS.length - 1]; S.basket = [{ id:m.id, nm:m.nm }]; S.stack = [{ n:'ai' }]; S.tab = 'home'; render(); }); await p.waitForTimeout(250);
    await p.click('[data-mkpkg]'); await p.waitForTimeout(300);
    const x3 = await p.evaluate(() => ({ flag: window.__pwn2 || window.__pwn, raw: document.querySelector('#vp').innerHTML.includes('<svg onload') }));
    ok('C4 任务包文本注入不执行（v2.9 修复点）', !x3.flag && !x3.raw, JSON.stringify(x3));
    await p.evaluate(() => { S.stack = []; S.tab = 'task'; S.tq = ''; render(); }); await p.waitForTimeout(200);
    await p.fill('#tq', '"/><img src=x onerror=window.__pwn3=1>'); await p.press('#tq', 'Enter'); await p.waitForTimeout(250);
    const x4 = await p.evaluate(() => ({ flag: window.__pwn3, imgs: document.querySelectorAll('#vp img[src="x"]').length }));
    ok('C5 搜索词反射注入不执行', !x4.flag && x4.imgs === 0, JSON.stringify(x4));
    await p.evaluate(() => { location.hash = '#taskD/<img src=x onerror=window.__pwn4=1>'; }); await p.waitForTimeout(400);
    const x5 = await p.evaluate(() => window.__pwn4);
    const nf = await p.evaluate(() => document.querySelector('#vp').innerText);
    ok('C6 hash 深链注入不执行且有兜底页', !x5 && /不存在/.test(nf), nf.slice(0, 60));
    ok('C7 全程零页面异常', errs.length === 0, errs.join('|'));
    await ctx.close();
  }
  {
    const ctx = await b.newContext({ viewport:{ width:1200, height:800 } });
    const p = await ctx.newPage();
    await p.goto(BASE + '/admin.html'); await p.waitForTimeout(300);
    await p.fill('#gpw', 'bsr@2026'); await p.click('#gbtn'); await p.waitForTimeout(400);
    await p.evaluate(() => go('task')); await p.waitForTimeout(200);
    await p.click('[data-act="tedit"][data-arg="K07"]'); await p.waitForTimeout(200);
    await p.fill('#f_nm', PAY + '核对物资借还记录');
    await p.click('[data-act="tsave"][data-arg="K07"]'); await p.waitForTimeout(250);
    await p.evaluate(() => go('dash')); await p.waitForTimeout(300);
    const x6 = await p.evaluate(() => ({ flag: window.__pwn, imgs: document.querySelectorAll('#view img[src="x"]').length }));
    ok('C8 管理端总览风险卡注入不执行（v2.9 修复点）', !x6.flag && x6.imgs === 0, JSON.stringify(x6));
    await p.evaluate(() => go('daily')); await p.waitForTimeout(200);
    await p.fill('[data-note="D1101"]', '"><img src=x onerror=window.__pwn5=1>');
    await p.click('[data-act="noted"][data-arg="D1101"]'); await p.waitForTimeout(250);
    const x7 = await p.evaluate(() => ({ flag: window.__pwn5, imgs: document.querySelectorAll('#view img[src="x"]').length }));
    ok('C9 日报留言引号逃逸不执行', !x7.flag && x7.imgs === 0, JSON.stringify(x7));
    await ctx.close();
  }

  /* ========== S-D CSV 公式注入 ========== */
  console.log('--- S-D CSV 公式注入 ---');
  {
    const ctx = await b.newContext({ viewport:{ width:1200, height:800 } });
    const p = await ctx.newPage();
    await p.goto(BASE + '/admin.html'); await p.waitForTimeout(300);
    await p.fill('#gpw', 'bsr@2026'); await p.click('#gbtn'); await p.waitForTimeout(400);
    await p.evaluate(() => go('task')); await p.waitForTimeout(200);
    await p.click('[data-act="tnew"]'); await p.waitForTimeout(180);
    await p.fill('#f_nm', '=HYPERLINK("http://evil.com","点我")');
    await p.click('[data-act="tsaveNew"][data-arg=""]'); await p.waitForTimeout(250);
    /* v2.43 审核流：通过后任务才进 TASKS，随后导出 CSV 检查公式中和 */
    await p.evaluate(() => go('task')); await p.waitForTimeout(200);
    await p.evaluate(() => { const b = document.querySelector('[data-act="qok"]'); if (b) b.click(); }); await p.waitForTimeout(250);
    await p.evaluate(() => go('exp')); await p.waitForTimeout(200);
    const [d2] = await Promise.all([ p.waitForEvent('download', { timeout: 6000 }).catch(()=>null), p.click('[data-act="exptask"]') ]);
    if (d2){
      const csv = fs.readFileSync(await d2.path(), 'utf8');
      const line = csv.split('\r\n').find(l => l.includes('点我') || l.includes('HYPERLINK'));
      ok('D1 公式载荷被前缀单引号中和', !!line && /,"'[-=@+]/.test(line), line ? line.slice(0, 90) : '未找到该行');
    } else ok('D1 未捕获下载', false, '');
    await p.evaluate(() => go('task')); await p.waitForTimeout(150);
    await p.click('[data-act="tedit"][data-arg="K08"]'); await p.waitForTimeout(180);
    await p.fill('#f_nm', '@SUM(1+1)');
    await p.click('[data-act="tsave"][data-arg="K08"]'); await p.waitForTimeout(200);
    await p.evaluate(() => go('task')); await p.waitForTimeout(150);
    await p.click('[data-act="tedit"][data-arg="K01"]'); await p.waitForTimeout(180);
    await p.fill('#f_nm', '-2+3');
    await p.click('[data-act="tsave"][data-arg="K01"]'); await p.waitForTimeout(200);
    await p.evaluate(() => go('exp')); await p.waitForTimeout(150);
    const [d4] = await Promise.all([ p.waitForEvent('download', { timeout: 6000 }).catch(()=>null), p.click('[data-act="exptask"]') ]);
    if (d4){
      const csv = fs.readFileSync(await d4.path(), 'utf8');
      const at = csv.split('\r\n').find(l => l.includes('@SUM'));
      const mi = csv.split('\r\n').find(l => l.includes('-2+3'));
      ok('D2 @ 开头被中和', !!at && /,"'[-=@+]/.test(at), at ? at.slice(0, 60) : '未找到');
      ok('D3 负号开头被中和', !!mi && /,"'[-=@+]/.test(mi), mi ? mi.slice(0, 60) : '未找到');
    } else { ok('D2 未捕获下载', false, ''); ok('D3 未捕获下载', false, ''); }
    await ctx.close();
  }

  /* ========== S-E 原型污染 ========== */
  console.log('--- S-E 原型污染 ---');
  {
    const ctx = await b.newContext({ viewport:{ width:390, height:844 } });
    const p = await ctx.newPage();
    await p.goto(BASE + '/login.html?next=__proto__[pwned]=1').catch(() => {}); await p.waitForTimeout(300);
    await p.fill('#no', 'BSR-001'); await p.fill('#pw', 'bsr@2026'); await p.click('#submit');
    await p.waitForURL(/index\.html/, { timeout: 6000 }).catch(() => {}); await p.waitForTimeout(600);
    const noPoll = await p.evaluate(() => Object.prototype.pwned === undefined);
    ok('E1 __proto__ 参数不外跳不污染', R_SAME.test(p.url()) && noPoll, p.url());
    await p.goto(BASE + '/index.html'); await p.waitForTimeout(300);
    await p.evaluate(() => localStorage.setItem('bsr_member', '{"id":"BSR-001","__proto__":{"pwned":1}}'));
    await p.reload(); await p.waitForTimeout(500);
    ok('E2 会话 JSON 的 __proto__ 不污染原型', await p.evaluate(() => Object.prototype.pwned === undefined), '');
    await ctx.close();
  }

  /* ========== S-F 本地静态服务 ========== */
  console.log('--- S-F 本地静态服务（http.server 8765）---');
  {
    const trav = (p2) => {
      try { return execSync('curl -s -o /dev/null -w "%{http_code}" --path-as-is "' + BASE + p2 + '"').toString().trim(); } catch (e){ return 'ERR'; }
    };
    ok('F1 路径穿越 /../../etc/passwd 被拒', !/^200/.test(trav('/../../etc/passwd')), trav('/../../etc/passwd'));
    ok('F2 编码穿越 /%2e%2e%2f 被拒', !/^200/.test(trav('/%2e%2e%2fetc/passwd')), trav('/%2e%2e%2fetc/passwd'));
    const root = execSync('curl -s "' + BASE + '/" | head -c 200').toString();
    note('F3 根路径开目录列表（本地预览用，低风险；正式部署换 Nginx/云托管时关闭）', root.includes('Directory listing') ? 'listing on' : root.slice(0, 60));
  }

  await b.close();
  console.log('');
  console.log('已知限制（原型层，记录不判失败）：' + notes.length + ' 条');
  console.log(fails ? ('X 失败 ' + fails + ' 项') : 'OK 攻击类断言全部通过');
  process.exit(fails ? 1 : 0);
})();
