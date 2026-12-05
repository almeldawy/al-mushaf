/* Service worker : tout est servi depuis l'appareil dès qu'il a été enregistré. */
const SHELL = 'qa-shell-v9';
const DATA = 'qa-data-v2';
const SHELL_FILES = ['./', 'index.html', 'app.js', 'styles.css', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-180.png'];
const DATA_FILES = ['data/meta.json', 'data/mushaf.json', 'data/versets.json', 'fonts/p/bsml.woff2', 'fonts/ui/naskh.woff2', 'fonts/ui/naskh-bold.woff2'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const s = await caches.open(SHELL);
    await s.addAll(SHELL_FILES.map(u => new Request(u, { cache: 'reload' })));
    const d = await caches.open(DATA);
    // Les données du Mushaf sont toujours rafraîchies à chaque nouvelle version (les polices restent en cache)
    for (const u of DATA_FILES) {
      try { await d.add(new Request(u, { cache: 'reload' })); } catch { /* hors ligne : on garde l'ancienne copie */ }
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => (k.startsWith('qa-shell-') && k !== SHELL) || (k.startsWith('qa-data-') && k !== DATA)).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

function cacheFor(url) {
  const m = url.pathname.match(/\/data\/tafsir\/([a-z]+)\/\d+\.json$/);
  if (m) return 'qa-taf-' + m[1];
  if (url.pathname.includes('/data/') || url.pathname.includes('/fonts/')) return DATA;
  return null;
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  e.respondWith((async () => {
    const hit = await caches.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try {
      const res = await fetch(req);
      const name = res.ok ? cacheFor(url) : null;
      if (name) { const c = await caches.open(name); c.put(req, res.clone()); }
      return res;
    } catch (err) {
      if (req.mode === 'navigate') {
        const s = await caches.match(new URL('index.html', self.registration.scope).href);
        if (s) return s;
      }
      throw err;
    }
  })());
});
