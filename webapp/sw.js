/* BSR 工作台 · Service Worker（v2.40 离线壳）
   策略：GET 同源请求 → 先走网络（保证数据新鲜），网络失败回落到缓存；
   静态资源成功返回时顺手写缓存。API 请求不拦截（离线时由前端待同步队列兜底）。 */
const CACHE = 'bsr-shell-v240';
const ASSETS = ['./', './index.html', './login.html', './admin.html',
                './assets/data.js', './assets/ops.js'];

self.addEventListener('install', function(e){
  e.waitUntil(
    caches.open(CACHE).then(function(c){
      /* 逐个 add，单个失败不影响整体安装（例如 admin.html 被平台拦截） */
      return Promise.all(ASSETS.map(function(u){
        return c.add(new Request(u, { cache: 'reload' })).catch(function(){});
      }));
    }).then(function(){ return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function(e){
  e.waitUntil(
    caches.keys().then(function(ks){
      return Promise.all(ks.filter(function(k){ return k !== CACHE; }).map(function(k){ return caches.delete(k); }));
    }).then(function(){ return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function(e){
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf('/api/') >= 0) return;          /* 接口不缓存 */
  if (url.search.indexOf('sharecode=') >= 0) {             /* 带分享码的导航：网络优先，失败用缓存 */
    e.respondWith(fetch(req).catch(function(){ return caches.match('./index.html'); }));
    return;
  }
  e.respondWith(
    fetch(req).then(function(r){
      if (r && r.ok && r.type === 'basic'){
        const cp = r.clone();
        caches.open(CACHE).then(function(c){ c.put(req, cp); }).catch(function(){});
      }
      return r;
    }).catch(function(){
      return caches.match(req).then(function(m){
        return m || caches.match('./index.html');
      });
    })
  );
});
