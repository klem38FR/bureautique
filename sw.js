/* Service worker de Bureautique (généré par tools/build.mjs). Tout est mis en cache : l'application marche sans réseau. */
const CACHE = 'bureautique-d4ab556f8423', FILES = [
 "./",
 "css/calcul.css",
 "css/diapo.css",
 "css/pdf.css",
 "css/scan.css",
 "css/suite.css",
 "css/texte.css",
 "img/192.png",
 "img/512.png",
 "img/maskable.png",
 "index.html",
 "js/calcul-fx.js",
 "js/calcul-io.js",
 "js/calcul.js",
 "js/charts.js",
 "js/core.js",
 "js/diapo-io.js",
 "js/diapo.js",
 "js/icons.js",
 "js/pdf-io.js",
 "js/pdf.js",
 "js/scan.js",
 "js/shapes.js",
 "js/shell.js",
 "js/texte-io.js",
 "js/texte.js",
 "manifest.webmanifest",
 "vendor/jszip.min.js",
 "vendor/pdf-data/FoxitDingbats.pfb.js",
 "vendor/pdf-data/FoxitSymbol.pfb.js",
 "vendor/pdf-data/cmap-ja.js",
 "vendor/pdf-data/cmap-ko.js",
 "vendor/pdf-data/cmap-zhs.js",
 "vendor/pdf-data/cmap-zht.js",
 "vendor/pdf-data/jbig2.wasm.js",
 "vendor/pdf-data/openjpeg.wasm.js",
 "vendor/pdf-lib.min.js",
 "vendor/pdf-worker.js",
 "vendor/pdf.js"
];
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
