// 平板手簽的 Service Worker：讓 sign.html 可以離線使用、加到主畫面。
// 改了 sign.html 以外的快取內容（例如換函式庫版本）時，把 VERSION 加一。
const VERSION = 'sign-v1';
const FONT_CACHE = 'sign-fonts';
const CORE = ['sign.html', 'sign.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
const LIBS = [
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
  'https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js',
];

self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(VERSION);
  await c.addAll(CORE);
  // 函式庫抓不到不讓安裝失敗，之後第一次用到時再存
  await Promise.all(LIBS.map(u => c.add(new Request(u, {mode: 'cors'})).catch(() => {})));
  await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('sign-v') && k !== VERSION) await caches.delete(k);
  await self.clients.claim();
})()));

async function networkFirst(req) {
  const c = await caches.open(VERSION);
  try {
    const res = await fetch(req);
    if (res.ok) c.put(req, res.clone());
    return res;
  } catch {
    return (await c.match(req, {ignoreSearch: true})) || Response.error();
  }
}
async function cacheFirst(req, name = VERSION) {
  const c = await caches.open(name);
  const hit = await c.match(req, {ignoreSearch: name === VERSION});
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') c.put(req, res.clone());
  return res;
}
async function staleWhileRevalidate(req) {
  const c = await caches.open(FONT_CACHE);
  const hit = await c.match(req);
  const net = fetch(req).then(res => { if (res.ok || res.type === 'opaque') c.put(req, res.clone()); return res; });
  if (hit) { net.catch(() => {}); return hit; }
  return net;
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin === self.location.origin) {
    const base = new URL('./', self.registration.scope).pathname;
    const rel = u.pathname.startsWith(base) ? u.pathname.slice(base.length) : null;
    if (rel === 'sign.html') e.respondWith(networkFirst(req));          // 有網路就拿最新版
    else if (CORE.includes(rel)) e.respondWith(cacheFirst(req));
    return;                                                              // 網站其他頁面不經過快取
  }
  if (LIBS.includes(u.origin + u.pathname)) e.respondWith(cacheFirst(req));
  else if (u.hostname === 'fonts.googleapis.com') e.respondWith(staleWhileRevalidate(req));
  else if (u.hostname === 'fonts.gstatic.com') e.respondWith(cacheFirst(req, FONT_CACHE));
});
