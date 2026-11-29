const CACHE = 'qalam-web-v4';
const CORE = ['./', 'index.html', 'viewer.css', 'viewer.js', 'pwa.js', 'manifest.webmanifest',
  'lib/pdf.min.js', 'lib/pdf.worker.min.js', 'lib/pdf-lib.min.js', 'icons/192.png', 'icons/512.png'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
const put = (r, res) => { if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(r, copy)); } return res; };
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;
  const heavy = /\/(lib|icons)\//.test(u.pathname);
  if (heavy) {
    // المكتبات والخطوط: من الذاكرة أولاً (لا تتغيّر)
    e.respondWith(caches.match(r).then((hit) => hit || fetch(r).then((res) => put(r, res))));
  } else {
    // ملفات التطبيق: من الشبكة أولاً، وعند انقطاع الإنترنت من الذاكرة
    e.respondWith(fetch(r).then((res) => put(r, res)).catch(() => caches.match(r)));
  }
});
