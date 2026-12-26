/* Service worker de Bureautique (généré par tools/build.mjs). Tout est mis en cache : l'application marche sans réseau. */
const CACHE = 'bureautique-__VERSION__', FILES = __FICHIERS__;
self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(CACHE);
  /* un fichier après l'autre, pour ménager la mémoire des petites machines */
  for (const f of FILES) { const r = await fetch(f, { cache: 'reload' }); if (!r.ok) throw new Error(f + ' : ' + r.status); await c.put(f, r); }
})()));
/* La nouvelle version prend le relais quand toutes les fenêtres sont fermées : jamais de mélange de versions pendant le travail. */
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (/^(bureautique|trame)-/.test(k) && k !== CACHE) await caches.delete(k); await self.clients.claim(); })()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => { const c = await caches.open(CACHE); return await c.match(e.request, { ignoreSearch: true }) || (e.request.mode === 'navigate' && await c.match('./')) || fetch(e.request); })());
});
