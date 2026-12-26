// Fabrique vendor/pdf*.js depuis pdf.js (build legacy) et pdf-lib : scripts classiques, utilisables en file:// avec Chrome 109 et Firefox 115.
// node tools/vendor-pdf.mjs [dossier node_modules]
import fs from 'fs'; import { createRequire } from 'module';
const NM = process.argv[2] || '/opt/npm-tools/node_modules', R = createRequire(NM + '/x.js'), esbuild = R('esbuild'), acorn = R('acorn');
const root = new URL('..', import.meta.url).pathname, V = root + 'vendor/', J = NM + '/pdfjs-dist/', L = J + 'legacy/build/', target = ['chrome109', 'firefox115'];

/* Ce que pdf.js suppose et que core-js (déjà inclus dans le build legacy) ne fournit pas. Injecté dans la page ET dans le worker. */
const poly = `
{ const G = globalThis, def = (o, k, v) => { if (o && !(k in o)) Object.defineProperty(o, k, { value: v, writable: true, configurable: true }); };
const bytes = async function () { return new Uint8Array(await this.arrayBuffer()); };
def(G.Response && Response.prototype, 'bytes', bytes); def(G.Blob && Blob.prototype, 'bytes', bytes);
def(G.ReadableStream && ReadableStream.prototype, Symbol.asyncIterator, async function* () { const r = this.getReader(); try { for (;;) { const { done, value } = await r.read(); if (done) return; yield value; } } finally { r.releaseLock(); } });
const move = function (n = this.byteLength) { const b = structuredClone(this, { transfer: [this] }); if (n === b.byteLength) return b; const r = new Uint8Array(n); r.set(new Uint8Array(b, 0, Math.min(n, b.byteLength))); return r.buffer; };
def(ArrayBuffer.prototype, 'transfer', move); def(ArrayBuffer.prototype, 'transferToFixedLength', move);
def(Array, 'fromAsync', async (it, f) => { const a = []; let i = 0; for await (const x of it) a.push(f ? await f(x, i++) : x); return a; });
def(G.AbortSignal, 'any', l => { const c = new AbortController(), go = s => c.abort(s.reason); for (const s of l) { if (s.aborted) { go(s); break; } s.addEventListener('abort', () => go(s), { once: true, signal: c.signal }); } return c.signal; });
}`;
const entryPage = `import { getDocument, PDFWorker, PDFDataRangeTransport, PasswordResponses, RenderingCancelledException, AnnotationMode, PermissionFlag, OPS } from ${JSON.stringify(L + 'pdf.mjs')};
globalThis.PDFJS = { getDocument, PDFWorker, PDFDataRangeTransport, PasswordResponses, RenderingCancelledException, AnnotationMode, PermissionFlag, OPS };`;
/* pdf.js publie tout dans globalThis.pdfjsLib : sans cela, éditeurs, XFA et couches inutilisées sont éliminés. */
const slim = { name: 'slim', setup: b => b.onLoad({ filter: /[\\/]pdf\.mjs$/ }, a => { const s = fs.readFileSync(a.path, 'utf8'), t = s.replace('globalThis.pdfjsLib = {', 'const unusedLib = {'); if (s === t) throw new Error('pdfjsLib introuvable'); 
  /* Une classe avec champs statiques est gardée par esbuild même inutilisée : on la déclare « pure ». */
  return { contents: t.replace(/^class (\w+)( extends [\w.]+)? \{\n[\s\S]*?^\}$/gm, (m, n) => /^  static /m.test(m) ? `const ${n} = /* @__PURE__ */ (() => { ${m}\nreturn ${n}; })();` : m), loader: 'js' }; }) };
const bundle = async (contents, name) => {
  const r = await esbuild.build({ stdin: { contents, resolveDir: L, loader: 'js' }, bundle: true, format: 'iife', minify: true, legalComments: 'none', plugins: [slim], target, write: false, treeShaking: true, charset: 'ascii', logLevel: 'error', define: { 'import.meta.url': '"about:blank"', 'process.versions.nw': 'undefined' } });
  const code = r.outputFiles[0].text; acorn.parse(code, { ecmaVersion: 2022, sourceType: 'script', allowHashBang: false }); // refuse toute syntaxe postérieure à ES2022
  if (/[^\x00-\x7f]/.test(code)) throw new Error(name + ' : caractères non ASCII'); return code;
};
fs.rmSync(V + 'pdf-data', { recursive: true, force: true }); fs.mkdirSync(V + 'pdf-data', { recursive: true });
for (const f of fs.readdirSync(V)) if (/^pdf.*\.js$/.test(f)) fs.rmSync(V + f);
const head = '/* pdf.js 6.2.108, licence Apache 2.0, (c) Mozilla Foundation. Voir pdf-LICENCES.txt. Produit par tools/vendor-pdf.mjs */\n';
fs.writeFileSync(V + 'pdf.js', head + await bundle(poly + entryPage, 'pdf'));
/* Un seul fichier pour trois usages : worker direct (https), source pour un worker Blob (file://), exécution dans la page (repli). */
const w = await bundle(poly + `import ${JSON.stringify(L + 'pdf.worker.mjs')};`, 'worker');
fs.writeFileSync(V + 'pdf-worker.js', head + `(function(){var f=function(){${w}};if(typeof window==="undefined")f();else window.PDF_WORKER_FN=f})();\n`);
fs.writeFileSync(V + 'pdf-lib.min.js', '/* pdf-lib 1.17.1, licence MIT, (c) Andrew Dillon. Voir pdf-LICENCES.txt */\n' + fs.readFileSync(NM + '/pdf-lib/dist/pdf-lib.min.js', 'utf8').replace(/\n\/\/# sourceMappingURL.*/, ''));
/* Données chargées à la demande : base64 dans des scripts. */
const data = (file, map) => fs.writeFileSync(V + 'pdf-data/' + file + '.js', `Object.assign(window.PDF_DATA||(window.PDF_DATA={}),${JSON.stringify(map)});\n`), b64 = p => fs.readFileSync(J + p).toString('base64');
for (const f of ['FoxitSymbol.pfb', 'FoxitDingbats.pfb']) data(f, { [f]: b64('standard_fonts/' + f) });
for (const f of ['openjpeg.wasm', 'jbig2.wasm']) data(f, { [f]: b64('wasm/' + f) });
/* Tables CJK : un paquet par écriture (japonais, chinois simplifié, traditionnel, coréen). */
const pack = n => /Korea|^KSC|^UniKS|^UniAKR|AKR/.test(n) ? 'cmap-ko' : /GB|^UniGB/.test(n) ? 'cmap-zhs' : /CNS|^B5|^ET|^HK|^UniCNS|^ETen|^ETHK|^TW/.test(n) ? 'cmap-zht' : 'cmap-ja', groups = {};
for (const f of fs.readdirSync(J + 'cmaps').filter(f => f.endsWith('.bcmap'))) { const g = pack(f); (groups[g] ||= {})[f] = b64('cmaps/' + f); }
for (const g in groups) data(g, groups[g]);
const L1 = p => fs.readFileSync(p, 'utf8').trim(), sep = '\n\n' + '='.repeat(78) + '\n';
fs.writeFileSync(V + 'pdf-LICENCES.txt', ['Composants tiers du module PDF de Bureautique', 'pdf.js 6.2.108 (vendor/pdf.js, vendor/pdf-worker.js) et core-js inclus (MIT, (c) Denis Pushkarev)\n' + L1(J + 'LICENSE'), 'pdf-lib 1.17.1 (vendor/pdf-lib.min.js), avec pako (MIT), tslib (0BSD), UPNG (MIT)\n' + L1(NM + '/pdf-lib/LICENSE.md'), 'Polices Foxit Symbol et Dingbats (vendor/pdf-data)\n' + L1(J + 'standard_fonts/LICENSE_FOXIT'), 'OpenJPEG\n' + L1(J + 'wasm/LICENSE_OPENJPEG') + '\n\n' + L1(J + 'wasm/LICENSE_PDFJS_OPENJPEG'), 'JBIG2 / CCITT (PDFium)\n' + L1(J + 'wasm/LICENSE_JBIG2') + '\n\n' + L1(J + 'wasm/LICENSE_PDFJS_JBIG2'), 'Tables CMap Adobe\n' + (fs.existsSync(J + 'cmaps/LICENSE') ? L1(J + 'cmaps/LICENSE') : 'BSD, (c) Adobe Systems')].join(sep) + '\n');
let tot = 0; for (const f of [...fs.readdirSync(V).filter(f => /^pdf/.test(f) && !fs.statSync(V + f).isDirectory()), ...fs.readdirSync(V + 'pdf-data').map(f => 'pdf-data/' + f)]) { const s = fs.statSync(V + f).size; tot += s; console.log(String(Math.round(s / 1024)).padStart(6) + ' Ko  ' + f); } console.log(String(Math.round(tot / 1024)).padStart(6) + ' Ko  total');
