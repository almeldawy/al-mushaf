/* Service worker : tout est servi depuis l'appareil dès qu'il a été enregistré. */
const SHELL = 'qa-shell-v51';
const CDN_MAIN = 'https://cdn.jsdelivr.net/npm/quran-qcf4@1.1.0/fonts-woff2/';
const CDN_MIRRORS = [CDN_MAIN, 'https://unpkg.com/quran-qcf4@1.1.0/fonts-woff2/'];
const DATA = 'qa-data-v4';
const SHELL_FILES = ['./', 'index.html', 'version.js', 'app.js', 'styles.css', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-180.png'];
const DATA_FILES = ['data/meta.json', 'data/mushaf.json', 'data/versets.json', 'fonts/ui/naskh.woff2', 'fonts/ui/naskh-bold.woff2'];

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
  // Polices QCF4 du CDN : servies depuis l'appareil dès qu'elles ont été enregistrées
  if (url.pathname.includes('/QCF4_')) {
    e.respondWith((async () => {
      // Clé unique (adresse jsDelivr) quel que soit le CDN qui a servi le fichier
      const file = url.pathname.split('/').pop();
      const key = CDN_MAIN + file;
      const hit = await caches.match(req, { ignoreSearch: true }) || await caches.match(key);
      if (hit) return hit;
      let res = null;
      for (const u of [req.url, ...CDN_MIRRORS.map(m => m + file).filter(u => u !== req.url)]) {
        try { res = await fetch(u, { mode: 'cors' }); if (res.ok) break; } catch { res = null; }
      }
      if (!res) return Response.error();
      if (res.ok) { const c = await caches.open(DATA); c.put(key, res.clone()); }
      return res;
    })());
    return;
  }
  if (url.origin !== location.origin) return;
  if (url.pathname.endsWith('/data/version.json')) return; // toujours depuis le réseau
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

/* Mise à jour des données en arrière-plan : si data/version.json change, tous les fichiers JSON
   déjà enregistrés (Mushaf, traductions, tafsirs) sont re-téléchargés et remplacés. */
async function refreshData() {
  let v;
  try { const r = await fetch('data/version.json', { cache: 'no-store' }); if (!r.ok) return; v = await r.text(); } catch { return; }
  const meta = await caches.open('qa-meta');
  const old = await meta.match('version');
  if (!old) { await meta.put('version', new Response(v)); return; }
  if ((await old.text()) === v) return;
  for (const name of await caches.keys()) {
    if (!name.startsWith('qa-data-') && !name.startsWith('qa-taf-')) continue;
    const c = await caches.open(name);
    for (const req of await c.keys()) {
      if (!req.url.endsWith('.json')) continue;
      try { const r = await fetch(req.url, { cache: 'reload' }); if (r.ok) await c.put(req, r); } catch { return; }
    }
  }
  await meta.put('version', new Response(v));
}
self.addEventListener('message', e => { if (e.data === 'refresh') e.waitUntil(refreshData()); });
self.addEventListener('periodicsync', e => {
  if (e.tag === 'maj-coran') e.waitUntil(Promise.all([self.registration.update().catch(() => {}), refreshData()]));
});
