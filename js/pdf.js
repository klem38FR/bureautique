/* Bureautique - PDF : lecture, annotation, formulaires et assemblage.
   Rendu : pdf.js dans un worker, un canvas par page visible (3 au plus). Le fichier source n'est jamais modifié ni copié :
   D (état léger, sérialisable) décrit les pages et les ajouts ; js/pdf-io.js (chargé à la demande) écrit le fichier final avec pdf-lib.
   Coordonnées : points PDF, origine en haut à gauche de la page NON pivotée. .pd-in applique zoom, rotation et recadrage. */
{
const $e = T.el, PT = 96 / 72, GAP = 10, CAP = 2.2e6, MAXC = 3, dpr = () => Math.min(2.5, Math.max(1, window.devicePixelRatio || 1)), NS = 'http://www.w3.org/2000/svg', r2 = v => Math.round(v * 100) / 100, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/* Polices standard des lecteurs PDF, équivalent à l'écran et position de la ligne de base (interligne 1,2). */
const FONTS = { Arial: ['Arial,"Liberation Sans",Helvetica,sans-serif', .9465], 'Times New Roman': ['"Times New Roman","Liberation Serif",Times,serif', .9375], 'Courier New': ['"Courier New","Liberation Mono",Courier,monospace', .866] };
const A4 = [595.28, 841.89];
/* D = {v, srcs:[{id,name,size}], pages:[{k,s,i,r,c?,w,h,r0,u}], o:{id:objet}, f:{'src|champ':valeur}, x:{'src|annotation':1}, m:{réglages}, imgs:[{id,w,h}], view} */
let D, S = new Map(), V = new Map(), pk = new Map(), byP = new Map(), imgs = new Map();
let scroll, docEl, root, tops = [], lefts = [], cur = 0, alive = 0, ready = Promise.resolve(), scale = 1;
let mode = 'cont', fit = 'w', vrot = 0, dark = false, tool = 'select', sel = null, selP = new Set(), selT = null, fmt = null, editing = null, drag = null;
const st = { font: 'Arial', size: 12, color: '#17211E', hl: '#FFE14D', ul: '#C2442A', ink: '#1F3FBF', iw: 2, stroke: '#C2442A', fill: null, sw: 1.5 };
const uid = () => Math.random().toString(36).slice(2, 9);
const io = async () => { await T.load('js/pdf-io.js'); return app.io; }, ioRun = (n, ...a) => () => io().then(i => i[n](...a));

/* ---------- Annulation : différences [table, clé, avant, après] ; les objets sont immuables et partagés ---------- */
let U = [], R = [];
const tbl = t => t === 'd' ? D : D[t];
const edit = (ch, tag) => {
  const L = []; for (const [t, k, v] of ch) { const b = tbl(t)[k]; if (b !== v) L.push([t, k, b, v]); } if (!L.length) return;
  const last = U[U.length - 1], now = Date.now();
  if (tag && last?.tag === tag && now - last.at < 2500 && !R.length) { for (const c of L) { const o = last.ch.find(x => x[0] === c[0] && x[1] === c[1]); o ? o[3] = c[3] : last.ch.push(c); } last.at = now; }
  else { U.push({ ch: L, tag, at: now }); if (U.length > 150) U.shift(); }
  R = []; play(L, 3); T.changed();
};
const play = (L, side) => {
  const pages = new Set(); let lay = false, deco = false, hide = false;
  for (const [t, k, b, a] of side === 3 ? L : [...L].reverse()) {
    const v = side === 3 ? a : b, tab = tbl(t); if (v === undefined) delete tab[k]; else tab[k] = v;
    if (t === 'o') { for (const o of [a, b]) if (o) { pages.add(o.p); byP.get(o.p)?.delete(k); } if (v) { if (!byP.has(v.p)) byP.set(v.p, new Set()); byP.get(v.p).add(k); } }
    else if (t === 'd') lay = true; else if (t === 'x') hide = true; else if (t === 'm') deco = true; else syncField(k);
  }
  if (sel && !obj(sel)) select(null);
  if (hide) { hiddenSync(); for (const v of V.values()) { v.done = ''; pages.add(v.k); } }
  if (lay) { selP = new Set([...selP].filter(k => D.pages.some(p => p.k === k))); relayout(); }
  for (const v of V.values()) if (deco || lay || pages.has(v.k)) drawObjs(v);
  for (const k of deco ? [...thumbs.keys()] : pages) dropThumb(k); drawThumbs(); if (pages.size) annChanged(); update();
};
const undo = () => { if (editing) commitText(); const h = U.pop(); if (!h) return; R.push(h); play(h.ch, 2); T.changed(); };
const redo = () => { const h = R.pop(); if (!h) return; U.push(h); play(h.ch, 3); T.changed(); };
const obj = id => D.o[id] || (id && id.startsWith('a:') ? foreign(id) : null);
const objsOf = k => [...byP.get(k) || []].map(id => D.o[id]).sort((a, b) => a.z - b.z);
const topZ = () => Object.values(D.o).reduce((m, o) => Math.max(m, o.z), 0) + 1;

/* ---------- pdf.js : un worker partagé, un document par source ---------- */
let wk = null, wkBlob = null, bootP = null;
const cmapPack = n => /Korea|^KSC|^UniKS|AKR/.test(n) ? 'cmap-ko' : /GB/.test(n) ? 'cmap-zhs' : /CNS|^B5|^ET|^HK/.test(n) ? 'cmap-zht' : 'cmap-ja';
/* Polices, tables CJK et décodeurs : données base64 dans des scripts, seul moyen de les lire en file://. */
class PdfData { async fetch({ kind, filename: f }) { await T.load('vendor/pdf-data/' + (kind === 'cMapUrl' ? cmapPack(f) : f) + '.js'); const s = window.PDF_DATA?.[f]; if (!s) throw new Error('Donnée absente : ' + f); const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; } }
/* Le worker signale « prêt » dès son chargement ; sinon on passe au moyen suivant. */
const tryWorker = make => new Promise(ok => { let w; try { w = make(); } catch { return ok(null); } const end = v => { clearTimeout(t); w.onmessage = w.onerror = null; if (!v) w.terminate(); ok(v && w); }, t = setTimeout(() => end(false), 20000); w.onmessage = () => end(true); w.onerror = e => { e.preventDefault?.(); end(false); }; });
const boot = () => bootP ||= (async () => {
  const me = alive; await T.load('vendor/pdf.js'); let w = null;
  if (/^https?:$/.test(location.protocol)) w = await tryWorker(() => new Worker('vendor/pdf-worker.js'));
  if (!w && !globalThis.pdfjsWorker) {
    if (!wkBlob) { await T.load('vendor/pdf-worker.js'); wkBlob = new Blob(['(' + window.PDF_WORKER_FN + ')()'], { type: 'text/javascript' }); }
    const u = URL.createObjectURL(wkBlob); w = await tryWorker(() => new Worker(u)); URL.revokeObjectURL(u); if (!w) window.PDF_WORKER_FN(); /* repli : même code, dans la page */ window.PDF_WORKER_FN = null;
  }
  if (me !== alive) { w?.terminate(); throw new Error('fermé'); }
  wk = w; return w ? new PDFJS.PDFWorker({ port: w }) : new PDFJS.PDFWorker();
})();
const params = async blob => {
  const base = { worker: await boot(), BinaryDataFactory: PdfData, useWorkerFetch: false, cMapUrl: 'x/', standardFontDataUrl: 'x/', wasmUrl: 'x/', verbosity: 0, canvasMaxAreaInBytes: 32e6 };
  if (blob.size < 3e6) return { ...base, data: new Uint8Array(await blob.arrayBuffer()) };
  /* Gros fichier : lu par morceaux depuis le disque, jamais entier en mémoire. */
  class Range extends PDFJS.PDFDataRangeTransport { requestDataRange(a, b) { stable(blob).slice(a, b).arrayBuffer().then(x => this.onDataRange(a, new Uint8Array(x)), e => { console.error(e); T.toast('Lecture du fichier interrompue. Rouvrez le document.', true); }); } }
  return { ...base, range: new Range(blob.size, null), rangeChunkSize: 131072, disableAutoFetch: true, disableStream: true };
};
/* Une fois la copie locale faite, on lit cette copie : le fichier d'origine peut être réécrit par Ctrl+S. */
const stable = b => { for (const s of S.values()) if (s.first === b) return s.blob; return b; };
const askPw = (name, again) => new Promise(res => { let out = null; const i = $e('input', { class: 'in', type: 'password', 'aria-label': 'Mot de passe', autocomplete: 'off' }); T.dialog({ title: 'Document protégé', width: 380, body: $e('div', {}, $e('p', { text: (again ? 'Mot de passe incorrect. ' : '') + '« ' + name + ' » demande un mot de passe.' }), i, $e('p', { class: 'note', text: "Le mot de passe n'est pas enregistré : il sera redemandé à chaque ouverture." })), onclose: () => res(out), actions: [{ label: 'Annuler' }, { label: 'Ouvrir', primary: true, run: () => { out = i.value; } }] }); });
const openTask = async (blob, name, pw) => { const o = await params(blob), task = PDFJS.getDocument({ ...o, password: pw }); task.onPassword = async (set, why) => { const p = await askPw(name, why === PDFJS.PasswordResponses.INCORRECT_PASSWORD); if (p === null) return set(new Error('mot de passe')); pw = p; set(p); }; const doc = await task.promise; return { task, doc, pw }; };
const src = id => { const s = S.get(id); if (!s) return Promise.reject(new Error('Source absente')); return s.pr ||= (async () => {
  s.blob ||= await T.store.getFile(T.shell.doc.id, id); if (!s.blob) throw new Error('source');
  const { task, doc, pw } = await openTask(s.blob, s.name, s.pw); s.task = task; s.pw = pw; s.doc = doc; s.perm = await doc.getPermissions(); s.enc = !!pw || !!s.perm; if (S.get(id) !== s) { task.destroy(); throw new Error('fermé'); } hiddenSync(s); return doc;
})(); };
const page = async p => (await src(p.s)).getPage(p.i + 1);
const keepFile = async s => { const id = T.shell.doc.id; try { await T.store.putFile(id, s.id, s.blob); const b = T.store.volatile ? null : await T.store.getFile(id, s.id); if (b) { s.first ||= s.blob; s.blob = b; } else if (s.blob instanceof File) { const m = new Blob([await s.blob.arrayBuffer()], { type: 'application/pdf' }); s.first ||= s.blob; s.blob = m; } } catch (e) { console.error(e); T.toast("La copie de travail n'a pas pu être gardée dans le navigateur (place insuffisante). Enregistrez votre fichier avant de fermer.", true); } };
/* Ajoute un PDF comme source et renvoie ses pages (tailles exactes lues ensuite, à temps perdu). */
const importPdf = async f => {
  let n = D.srcs.length; while (D.srcs.some(s => s.id === 's' + n)) n++; const s = { id: 's' + n, name: f.name || 'document.pdf', blob: f }; S.set(s.id, s); D.srcs.push({ id: s.id, name: s.name, size: f.size });
  try { const d = await src(s.id), g = await d.getPage(1); s.kept = keepFile(s); return pagesOf(s.id, d.numPages, g); } catch (e) { if (D) { S.delete(s.id); D.srcs = D.srcs.filter(x => x.id !== s.id); } throw e; } };
const dims = g => { const [a, b, c, d] = g.view, u = g.userUnit || 1; return { w: r2((c - a) * u), h: r2((d - b) * u), r0: g.rotate, u }; };
const pagesOf = (s, n, g) => Array.from({ length: n }, (_, i) => ({ k: uid(), s, i, r: 0, ...dims(g), est: i > 0 }));
let sizeJob = 0;
const sizes = async () => { const me = ++sizeJob; let ch = false, t = performance.now(); for (const p of D.pages) { if (!p.est) continue; let g; try { g = await page(p); } catch { return; } if (me !== sizeJob || !D) return; const d = dims(g); if (d.w !== p.w || d.h !== p.h || d.r0 !== p.r0) ch = true; for (const q of D.pages) if (q.s === p.s && q.i === p.i) { Object.assign(q, d); delete q.est; } if (performance.now() - t > 30) { if (ch) { ch = false; relayout(); } await new Promise(r => setTimeout(r, 40)); if (me !== sizeJob || !D) return; t = performance.now(); } } if (ch) relayout(); };

/* ---------- Géométrie et mise en page ---------- */
const crop = p => p.c || [0, 0, p.w, p.h], rotOf = p => ((p.r0 + p.r + vrot) % 360 + 360) % 360;
const geo = p => { const c = crop(p), q = rotOf(p), w = c[2] - c[0], h = c[3] - c[1], o = q % 180; return { q, c, w: o ? h : w, h: o ? w : h, cw: w, ch: h }; };
/* Sans la rotation d'affichage : ce que contiendra le fichier. */
const flat = f => { const old = vrot; vrot = 0; try { return f(); } finally { vrot = old; } };
/* point page -> affichage (échelle 1) et inverse */
const fwd = (p, x, y) => { const g = geo(p), u = x - g.c[0], v = y - g.c[1]; return g.q === 90 ? [g.ch - v, u] : g.q === 180 ? [g.cw - u, g.ch - v] : g.q === 270 ? [v, g.cw - u] : [u, v]; };
const inv = (p, X, Y) => { const g = geo(p), [u, v] = g.q === 90 ? [Y, g.ch - X] : g.q === 180 ? [g.cw - X, g.ch - Y] : g.q === 270 ? [g.cw - Y, X] : [X, Y]; return [u + g.c[0], v + g.c[1]]; };
const mtx = (p, k) => { const [e, f] = fwd(p, 0, 0), [a, b] = fwd(p, 1, 0), [c, d] = fwd(p, 0, 1); return [a - e, b - f, c - e, d - f, e, f].map(v => v * k); };
const single = () => mode === 'page';
const relayout = keep => {
  if (!scroll || !D) return; pk = new Map(D.pages.map((p, i) => [p.k, i])); cur = clamp(cur, 0, Math.max(0, D.pages.length - 1));
  const a = keep !== false && anchor(); doFit(); scale = app.zoom * PT; let y = GAP, w = 0; tops = []; lefts = []; const W = scroll.clientWidth, H = scroll.clientHeight, only = single();
  const g = D.pages.map(geo); g.forEach((q, i) => { if (!only || i === cur) w = Math.max(w, q.w * scale); }); const full = Math.max(W, Math.ceil(w) + 16);
  g.forEach((q, i) => { lefts[i] = Math.max(8, Math.round((full - q.w * scale) / 2)); if (only) tops[i] = i === cur ? Math.max(GAP, Math.round((H - q.h * scale) / 2)) : -1e6; else { tops[i] = y; y += Math.round(q.h * scale) + GAP; } });
  if (only && g[cur]) y = tops[cur] + Math.round(g[cur].h * scale) + GAP; docEl.style.width = full + 'px'; docEl.style.height = y + 'px';
  for (const v of [...V.values()]) if (!pk.has(v.k)) drop(v); else place(v);
  if (a) restore(a); if (!a || fit === 'w') midX(cur); update(); T.refresh();
};
const doFit = () => { if (!fit || !D.pages.length) return; const g = geo(D.pages[cur]), W = scroll.offsetWidth - 34, H = scroll.offsetHeight - 2 * GAP; app.zoom = clamp(fit === 'w' ? W / g.w / PT : Math.min(W / g.w, H / g.h) / PT, .25, 4); };
/* Point au tiers haut de la fenêtre : il reste en place quand le zoom ou les tailles changent. */
const anchor = () => { const v = [...V.values()].find(v => v.i === cur); if (!v || !pk.has(v.k)) return null; const s = v.el.style; return { k: v.k, x: (scroll.scrollLeft + scroll.clientWidth / 2 - parseFloat(s.left)) / scale, y: (scroll.scrollTop + scroll.clientHeight / 3 - parseFloat(s.top)) / scale }; };
const restore = a => { const i = pk.get(a.k); scroll.scrollLeft = lefts[i] + a.x * scale - scroll.clientWidth / 2; scroll.scrollTop = tops[i] + a.y * scale - scroll.clientHeight / 3; };
const place = v => { const i = v.i = pk.get(v.k), p = v.p = D.pages[i], g = geo(p), s = v.el.style, n = v.inn.style; s.left = lefts[i] + 'px'; s.top = tops[i] + 'px'; s.width = Math.round(g.w * scale) + 'px'; s.height = Math.round(g.h * scale) + 'px';
  n.width = p.w + 'px'; n.height = p.h + 'px'; n.transform = 'matrix(' + mtx(p, scale).map(n => +n.toFixed(5)) + ')'; v.svg.setAttribute('viewBox', `0 0 ${p.w} ${p.h}`);
  if (v.cv) stretch(v); if (sel && obj(sel)?.p === v.k) drawSel(v); };
const stretch = v => { const k = scale / v.cs, s = v.cv.style; s.left = v.reg[0] * k + 'px'; s.top = v.reg[1] * k + 'px'; s.width = v.reg[2] * k + 'px'; s.height = v.reg[3] * k + 'px'; };

/* ---------- Pages visibles (recyclées) ---------- */
const mk = k => {
  const el = $e('div', { class: 'pd-page' }), svg = document.createElementNS(NS, 'svg'), text = $e('div', { class: 'pd-text' }), form = $e('div', { class: 'pd-form' }), inn = $e('div', { class: 'pd-in' }, text, form); inn.append(svg); el.append(inn);
  svg.innerHTML = '<g></g><g></g><g></g><g></g>'; const [find, obs, tmp, hnd] = svg.children, v = { k, el, inn, svg, text, form, done: '', find, obs, tmp, sel: hnd };
  V.set(k, v); el.dataset.k = k; place(v); docEl.append(el); drawObjs(v); layer(v).catch(e => alive && console.warn(e)); return v;
};
const free = c => { if (c) { c.width = c.height = 0; c.remove(); } };
const drop = v => { if (editing?.v === v) commitText(); v.task?.cancel(); v.dead = true; free(v.cv); v.cv = null; v.el.remove(); V.delete(v.k); v.pg?.cleanup(); if (selT && (selT.a.k === v.k || selT.b.k === v.k)) selT = null; };
const range = () => { if (!D?.pages.length) return [0, -1]; if (single()) return [cur, cur]; const y = scroll.scrollTop, H = scroll.clientHeight; let a = 0, b = tops.length - 1; while (a < b) { const m = (a + b + 1) >> 1; tops[m] <= y ? a = m : b = m - 1; } if (tops[a + 1] - GAP <= y + 1) a++; let e = a; while (e + 1 < tops.length && tops[e + 1] < y + H) e++; return [a, e]; };
let raf = 0, later = 0, lastY = 0;
const update = () => { if (!raf && scroll) raf = requestAnimationFrame(tick); };
const tick = () => {
  raf = 0; if (!D || !scroll) return; const [a, b] = range(), y = scroll.scrollTop + scroll.clientHeight / 2;
  if (!single()) { let c = a; for (let i = a; i <= b; i++) if (tops[i] <= y) c = i; if (c !== cur && c < D.pages.length) { cur = c; status(); curThumb(); } }
  for (const v of [...V.values()]) if (v.i < a - 1 || v.i > b + 1 || (single() && v.i !== cur)) drop(v);
  for (let i = a; i <= b; i++) if (!V.has(D.pages[i].k)) mk(D.pages[i].k);
  /* Pendant un défilement rapide, on attend que ça se pose avant de dessiner. */
  const fast = Math.abs(scroll.scrollTop - lastY) > scroll.clientHeight * .8; lastY = scroll.scrollTop; clearTimeout(later); fast ? later = setTimeout(pump, 90) : pump();
};

/* ---------- Rendu : une page à la fois, la plus utile d'abord ---------- */
let busy = false, idleT = 0, dirt = 0;
/* Page dessinée en entier ? Le plafond compte les pixels réels ; il est relevé sur les écrans denses, où un pixel CSS en vaut plusieurs. */
const whole = g => { const d = dpr(); return g.w * g.h * scale * scale * d * d <= (d > 1 ? CAP * 2 : CAP); };
const key0 = v => dpr() + '|' + scale.toFixed(4) + '|' + rotOf(v.p) + '|' + (v.p.c || '') + '|' + dark;
/* Zone à dessiner, ou null si l'affichage est à jour. Au-delà du plafond de pixels, seule la partie visible (plus une marge) est dessinée. */
const need = v => { const g = geo(v.p), W = Math.round(g.w * scale), H = Math.round(g.h * scale), ok = v.done === key0(v); if (whole(g)) return ok ? null : [0, 0, W, H];
  const x0 = clamp(scroll.scrollLeft - lefts[v.i], 0, W), y0 = clamp(scroll.scrollTop - tops[v.i], 0, H), x1 = clamp(scroll.scrollLeft - lefts[v.i] + scroll.clientWidth, 0, W), y1 = clamp(scroll.scrollTop - tops[v.i] + scroll.clientHeight, 0, H), r = v.reg, m = 160; if (x1 <= x0 || y1 <= y0) return null;
  if (ok && r && x0 >= r[0] && y0 >= r[1] && x1 <= r[0] + r[2] && y1 <= r[1] + r[3]) return null; const X = Math.max(0, x0 - m), Y = Math.max(0, y0 - m); return [X, Y, Math.min(W, x1 + m) - X, Math.min(H, y1 + m) - Y]; };
const pump = async () => {
  if (busy || !scroll || !D) return; busy = true; const me = alive;
  try { for (let guard = 0; guard < 50; guard++) { const y = scroll.scrollTop + scroll.clientHeight / 2, [a, b] = range(), v = [...V.values()].filter(v => v.i >= a && v.i <= b && need(v)).sort((p, q) => Math.abs(tops[p.i] - y) - Math.abs(tops[q.i] - y))[0]; if (!v) break; await draw(v, need(v)); if (me !== alive) return; } }
  finally { if (me === alive) busy = false; } idle();
};
/* Quand tout est affiché : couche de texte, puis page suivante d'avance, puis vignettes et ménage. */
const idle = () => { clearTimeout(idleT); idleT = setTimeout(async () => {
  if (!D || !scroll || busy) return; const me = alive, [a, b] = range(); for (const v of [...V.values()]) if (v.i >= a && v.i <= b && !v.txt) await textLayer(v); if (me !== alive || busy) return;
  if (!single() && b + 1 < D.pages.length && b - a + 2 <= MAXC) { const p = D.pages[b + 1], g = geo(p), v = V.get(p.k) || mk(p.k); if (v.done !== key0(v) && whole(g)) { busy = true; try { await draw(v, need(v)); } finally { if (me === alive) busy = false; } if (me !== alive) return; const r = range(); if (r[1] !== b || r[0] !== a) return pump(); } }
  await thumbJob(); if (me === alive && !busy && dirt > 5) { dirt = 0; for (const s of S.values()) s.doc?.cleanup().catch(() => { }); } }, 140); };
const viewport = (g, p, s, rx, ry) => { const q = rotOf(p), c = crop(p), o = q === 90 ? [p.h - c[3], c[0]] : q === 180 ? [p.w - c[2], p.h - c[3]] : q === 270 ? [c[1], p.w - c[2]] : [c[0], c[1]]; return g.getViewport({ scale: s, rotation: q, offsetX: -o[0] * s - rx, offsetY: -o[1] * s - ry }); };
/* Dessine le contenu d'une page (sans les ajouts). hold = vue à annuler si elle disparaît. */
const paintPage = async (p, cv, s, rx, ry, hold) => {
  const m = mtx(p, s); if (!p.s) { const c = cv.getContext('2d', { alpha: false }); c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); const im = p.bg && await imgEl(p.bg); if (im) { c.setTransform(m[0], m[1], m[2], m[3], m[4] - rx, m[5] - ry); c.drawImage(im, 0, 0, p.w, p.h); c.setTransform(1, 0, 0, 1, 0, 0); } return; }
  const old = vrot, g = await page(p); await annots(p); if (hold?.dead) return; const now = vrot; vrot = old; let vp; try { vp = viewport(g, p, s, rx, ry); } finally { vrot = now; }
  const t = g.render({ canvas: cv, viewport: vp, annotationMode: 3 }); if (hold) { hold.task = t; hold.pg = g; } try { await t.promise; } finally { if (hold) hold.task = null; else g.cleanup(); }
};
const draw = async (v, reg) => {
  const s = scale, d = dpr(), c = $e('canvas'); c.width = Math.round(reg[2] * d); c.height = Math.round(reg[3] * d); const show = () => { if (v.dead) return; const o = v.cv; v.cv = c; v.cs = s; v.cd = d; v.reg = reg; stretch(v); v.el.prepend(c); if (o !== c) free(o); };
  v.done = key0(v); if (!v.cv && !dark) show(); dirt++;
  try { await paintPage(v.p, c, s * d, reg[0] * d, reg[1] * d, v); if (v.dead) return free(c); if (dark) invert(c); if (v.cv !== c) show(); grab(v); }
  catch (e) { if (v.dead) return free(c); if (e?.name === 'RenderingCancelledException') { v.done = ''; if (v.cv !== c) free(c); return; } console.error(e); if (v.cv !== c) show(); if (!v.bad) { v.bad = 1; v.el.append($e('div', { class: 'pd-wait', text: "Cette page n'a pas pu être affichée." })); } }
};
const invert = c => { const x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); for (const [op, f] of [['difference', '#fff'], ['lighten', '#1c1c1c']]) { x.globalCompositeOperation = op; x.fillStyle = f; x.fillRect(0, 0, c.width, c.height); } x.globalCompositeOperation = 'source-over'; };
/* Page complète (contenu, champs, ajouts) : impression, png, envoi, caviardage. L'appelant libère le canvas. */
const pageCanvas = async (k, s, max = 9e6, noDeco) => { const p = D.pages[pk.get(k)], c = $e('canvas'); const job = flat(() => { const g = geo(p); s = Math.min(s, Math.sqrt(max / (g.w * g.h))); c.width = Math.max(1, Math.round(g.w * s)); c.height = Math.max(1, Math.round(g.h * s)); return { m: mtx(p, s), pr: paintPage(p, c, s, 0, 0) }; }); await job.pr; await paintObjs(c.getContext('2d'), p, job.m, noDeco); return c; };

/* ---------- Vignettes : basse résolution, cache borné, dessinées à temps perdu ---------- */
const thumbs = new Map(), TH = 108, grids = new Set(), tScale = p => { const g = geo(p); return Math.min(TH / g.w, 134 / g.h); };
const dropThumb = k => { free(thumbs.get(k)); thumbs.delete(k); };
const setThumb = (k, c) => { dropThumb(k); thumbs.set(k, c); while (thumbs.size > 60) dropThumb(thumbs.keys().next().value); };
/* Réduit la page déjà affichée : vignette gratuite. */
const grab = v => { if (!grids.size || dark || vrot || v.reg[0] || v.reg[1] || v.reg[3] < geo(v.p).h * scale - 2) return; const g = geo(v.p), k = tScale(v.p), c = $e('canvas'); c.width = Math.max(1, g.w * k); c.height = Math.max(1, g.h * k); const x = c.getContext('2d'); x.imageSmoothingQuality = 'medium'; x.drawImage(v.cv, 0, 0, c.width, c.height); paintObjs(x, v.p, mtx(v.p, k)).then(() => { if (!D) return free(c); setThumb(v.k, c); drawThumbs(); }); };
const thumbJob = async () => { const me = alive; while (grids.size && !busy && me === alive && D) { let k = null; for (const g of grids) if ((k = g.want())) break; if (!k) return; busy = true; let c; try { c = await pageCanvas(k, flat(() => tScale(D.pages[pk.get(k)]))); } catch (e) { if (me !== alive) return; console.warn(e); c = $e('canvas'); c.width = c.height = 1; } if (me !== alive) return free(c); busy = false; dirt++; setThumb(k, c); drawThumbs(); const [a, b] = range(); if ([...V.values()].some(v => v.i >= a && v.i <= b && need(v))) return pump(); await T.pause(); } };
const drawThumbs = () => { for (const g of grids) g.draw(); }, curThumb = () => { for (const g of grids) g.follow(); };
/* Grille virtuelle partagée par le volet et la vue Organiser. */
const grid = (host, big) => {
  const box = $e('div', { class: 'pd-th', tabindex: '0' }), inner = $e('div'), cells = new Map(); box.append(inner); host.append(box); let cols = 2, cw = 110, r = 0, from = null, first = 0, ins = null; const ch = 164;
  const win = () => { const W = box.clientWidth; cols = Math.max(1, Math.floor(W / (big ? 128 : 100))); cw = Math.floor(W / cols); const a = Math.max(0, Math.floor(box.scrollTop / ch)) * cols; return [a, Math.min(D.pages.length, a + (Math.ceil(box.clientHeight / ch) + 1) * cols)]; };
  const paint = () => { r = 0; if (!D || !box.isConnected) return; const [a, b] = win(), live = new Set(); inner.style.height = Math.ceil(D.pages.length / cols) * ch + 8 + 'px';
    for (let i = a; i < b; i++) { const p = D.pages[i], k = p.k; live.add(k); let c = cells.get(k); if (!c) { c = $e('div', { class: 'pd-cell' }, $e('span', { class: 'pd-ph' }), $e('span')); c.dataset.k = k; cells.set(k, c); inner.append(c); }
      const q = flat(() => geo(p)), z = Math.min((cw - 14) / q.w, (ch - 36) / q.h), s = c.style, ph = c.firstChild, t = thumbs.get(k); s.left = i % cols * cw + 'px'; s.top = Math.floor(i / cols) * ch + 'px'; s.width = cw - 4 + 'px'; s.height = ch - 4 + 'px'; ph.style.width = Math.round(q.w * z) + 'px'; ph.style.height = Math.round(q.h * z) + 'px'; ph.style.marginTop = Math.round((ch - 36 - q.h * z) / 2) + 'px'; c.lastChild.textContent = i + 1; c.className = 'pd-cell' + (selP.has(k) ? ' on' : '') + (i === cur ? ' cur' : ''); if (t ? ph.firstChild !== t && !t.parentNode : ph.firstChild) ph.replaceChildren(...t ? [t] : []); }
    for (const [k, c] of cells) if (!live.has(k)) { c.firstChild.textContent = ''; c.remove(); cells.delete(k); } };
  const g = { box, draw: () => { if (!r) r = requestAnimationFrame(paint); }, want: () => { if (!box.isConnected) return null; const [a, b] = win(); for (let i = a; i < b; i++) if (!thumbs.has(D.pages[i].k)) return D.pages[i].k; return null; },
    follow: () => { if (!from) { const y = Math.floor(cur / cols) * ch; if (y < box.scrollTop || y + ch > box.scrollTop + box.clientHeight) box.scrollTop = Math.max(0, y - ch / 2); } g.draw(); idle(); }, end: () => { grids.delete(g); cancelAnimationFrame(r); for (const c of cells.values()) c.firstChild.textContent = ''; } };
  const pick = (e, i) => { const k = D.pages[i].k; if (e.shiftKey) selP = new Set(D.pages.slice(Math.min(first, i), Math.max(first, i) + 1).map(p => p.k)); else { if (e.ctrlKey || e.metaKey) selP.has(k) ? selP.delete(k) : selP.add(k); else selP = new Set([k]); first = i; } goTo(i); g.draw(); };
  const at = e => { const q = inner.getBoundingClientRect(), x = clamp(Math.round((e.clientX - q.left) / cw), 0, cols), y = clamp(Math.floor((e.clientY - q.top) / ch), 0, 1e6); return [clamp(y * cols + x, 0, D.pages.length), x, y]; }, stop = () => { from = null; ins?.remove(); ins = null; };
  box.onscroll = () => { g.draw(); idle(); };
  box.onpointerdown = e => { const c = e.target.closest('.pd-cell'); box.focus({ preventScroll: true }); if (!c || e.button) return; e.preventDefault(); from = { k: c.dataset.k, x: e.clientX, y: e.clientY, i: pk.get(c.dataset.k) }; box.setPointerCapture(e.pointerId); };
  box.onpointermove = e => { if (!from || (!from.on && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 6)) return; if (!from.on) { from.on = true; if (!selP.has(from.k)) { selP = new Set([from.k]); g.draw(); } ins = $e('div', { class: 'pd-ins' }); inner.append(ins); } const [i, x, y] = at(e), b = box.getBoundingClientRect(); from.to = i; Object.assign(ins.style, { left: Math.max(0, x * cw - 3) + 'px', top: y * ch + 'px', height: ch - 8 + 'px' }); if (e.clientY > b.bottom - 24) box.scrollTop += 18; if (e.clientY < b.top + 24) box.scrollTop -= 18; };
  box.onpointerup = e => { const f = from; stop(); if (!f) return; if (f.on) { if (f.to != null) moveP(f.to); } else pick(e, f.i); };
  box.onpointercancel = stop; box.ondblclick = () => { if (big) organise(false); };
  box.oncontextmenu = e => { const c = e.target.closest('.pd-cell'); if (!c) return; e.preventDefault(); if (!selP.has(c.dataset.k)) { selP = new Set([c.dataset.k]); g.draw(); } T.menu({ x: e.clientX, y: e.clientY }, pageMenu()); };
  box.onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.key], eat = f => { e.preventDefault(); e.stopPropagation(); f(); }; if (d) eat(() => pick(e, clamp(cur + d, 0, D.pages.length - 1))); else if (e.key === 'Delete') eat(delP); else if (e.key === 'Enter' || e.key === 'Escape') eat(() => organise(false)); else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') eat(() => { selP = new Set(D.pages.map(p => p.k)); g.draw(); status(); }); };
  grids.add(g); requestAnimationFrame(() => { if (!D) return; paint(); g.follow(); }); return g;
};

/* ---------- Texte : modèle par page, couche sélectionnable, sélection calculée sans mesurer le DOM ---------- */
const texts = new Map(), folded = new Map(); let mctx, mfont;
const measure = (font, s) => { mctx ||= document.createElement('canvas').getContext('2d'); if (mfont !== font) mctx.font = mfont = font; return mctx.measureText(s).width; };
/* Élément : s texte, x y ligne de base, w h taille, a angle, asc hampe, f police à l'écran, n nom interne, eol fin de ligne. */
const getText = async k => {
  if (texts.has(k)) return texts.get(k); const p = D.pages[pk.get(k)], M = { items: [], str: '', at: [] }; if (!p) return M;
  if (p.s) { const g = await page(p), t = await g.getTextContent(), [vx, , , vy] = g.view, u = g.userUnit || 1; let str = '';
    for (const i of t.items) { if (i.str === undefined) continue; const m = i.transform, y = t.styles[i.fontName] || {}, s = i.str.normalize('NFC'), h = Math.hypot(m[2], m[3]) * u || 1; if (s) { M.at.push(str.length); M.items.push({ s, x: (m[4] - vx) * u, y: (vy - m[5]) * u, w: (y.vertical ? i.height : i.width) * u, h, a: -Math.atan2(m[1], m[0]) + (y.vertical ? Math.PI / 2 : 0), asc: y.ascent > 0 ? Math.min(1, y.ascent) : y.descent ? 1 + y.descent : .8, f: y.fontFamily || 'sans-serif', n: i.fontName, eol: i.hasEOL }); str += s; } else if (M.items.length && i.hasEOL) M.items[M.items.length - 1].eol = true; if (i.hasEOL) str += '\n'; }
    M.str = str; }
  if (!D) return M; texts.set(k, M); while (texts.size > 24) texts.delete(texts.keys().next().value); return M;
};
const fold = s => (/^[\x00-\x7f]*$/.test(s) ? s : s.replace(/[^\x00-\x7f]/g, c => { const n = c.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); return n === '\u2019' ? "'" : n === '\u00a0' ? ' ' : n.length === 1 ? n : c; })).toLowerCase();
const fnt = i => `${r2(i.h)}px ${i.f}`;
const textLayer = async v => { let M; try { M = await getText(v.k); } catch { return; } if (v.dead || v.txt) return; v.txt = M; v.spans = []; const fr = document.createDocumentFragment();
  if (M.items.length < 6000) for (const i of M.items) { const e = document.createElement('span'), w = measure(fnt(i), i.s); e.textContent = i.s; e.style.cssText = `left:${r2(i.x + i.asc * i.h * Math.sin(i.a))}px;top:${r2(i.y - i.asc * i.h * Math.cos(i.a))}px;font:${fnt(i)};line-height:1;transform:${i.a ? `rotate(${i.a.toFixed(4)}rad) ` : ''}scaleX(${w > 0 ? (i.w / w).toFixed(4) : 1})`; v.spans.push(e); fr.append(e); }
  v.text.replaceChildren(fr); drawFind(v); };
const rotp = (x, y, a) => { const c = Math.cos(a), s = Math.sin(a); return [x * c - y * s, x * s + y * c]; }, local = (i, x, y) => i.a ? rotp(x - i.x, y - i.y, -i.a) : [x - i.x, y - i.y];
const adv = (i, o) => { if (o <= 0) return 0; if (o >= i.s.length) return i.w; const w = measure(fnt(i), i.s); return w ? measure(fnt(i), i.s.slice(0, o)) / w * i.w : 0; };
const offAt = (i, X) => { if (X <= 0) return 0; if (X >= i.w) return i.s.length; let a = 0, b = i.s.length; while (a < b) { const m = (a + b) >> 1; (adv(i, m) + adv(i, m + 1)) / 2 < X ? a = m + 1 : b = m; } return a; };
/* Élément de texte le plus proche d'un point : {n, o, d} (index, position dans la chaîne, distance). */
const nearest = (M, x, y) => { let b = null, bd = 1e18; for (let n = 0; n < M.items.length; n++) { const i = M.items[n], [X, Y] = local(i, x, y), t = -i.asc * i.h, dx = X < 0 ? -X : X > i.w ? X - i.w : 0, dy = Y < t ? t - Y : Y > t + i.h ? Y - t - i.h : 0, d = dx * dx + dy * dy * 9; if (d < bd) { bd = d; b = { n, X, d: Math.hypot(dx, dy) }; if (!d) break; } } if (b) b.o = offAt(M.items[b.n], b.X); return b; };
const ord = (a, b) => pk.get(a.k) - pk.get(b.k) || a.n - b.n || a.o - b.o;
const setSel = (a, b) => { selT = { a, b }; const na = V.get(a.k)?.spans?.[a.n]?.firstChild, nb = V.get(b.k)?.spans?.[b.n]?.firstChild; if (na && nb) getSelection().setBaseAndExtent(na, Math.min(a.o, na.length), nb, Math.min(b.o, nb.length)); };
const clearSel = () => { if (selT) { selT = null; getSelection().removeAllRanges(); T.refresh(); } };
const hasSel = () => !!selT && ord(selT.a, selT.b) !== 0;
/* Sélection découpée par page : [{k, M, n0, o0, n1, o1}] */
const selParts = () => { if (!hasSel()) return []; let { a, b } = selT; if (ord(a, b) > 0) [a, b] = [b, a]; const out = []; for (let i = pk.get(a.k); i <= pk.get(b.k); i++) { const k = D.pages[i].k, M = V.get(k)?.txt; if (!M?.items.length) continue; const l = M.items.length - 1; out.push({ k, M, n0: k === a.k ? a.n : 0, o0: k === a.k ? a.o : 0, n1: k === b.k ? b.n : l, o1: k === b.k ? b.o : M.items[l].s.length }); } return out; };
const partText = ({ M, n0, o0, n1, o1 }) => { let s = ''; for (let n = n0; n <= n1; n++) { const i = M.items[n]; s += i.s.slice(n === n0 ? o0 : 0, n === n1 ? o1 : undefined) + (i.eol && n < n1 ? '\n' : ''); } return s; };
const selText = () => selParts().map(partText).join('\n');
/* Rectangles [x,y,w,h] d'une portion, regroupés par ligne. */
const rects = ({ M, n0, o0, n1, o1 }) => { const L = []; for (let n = n0; n <= n1; n++) { const i = M.items[n], a = adv(i, n === n0 ? o0 : 0), b = adv(i, n === n1 ? o1 : i.s.length); if (b - a < .1 || !i.s.trim()) continue; const y = -i.asc * i.h, P = [[a, y], [b, y], [a, y + i.h], [b, y + i.h]].map(q => rotp(...q, i.a)), xs = P.map(q => i.x + q[0]), ys = P.map(q => i.y + q[1]), r = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], l = L[L.length - 1];
  if (l && !i.a && Math.abs(l[3] - r[3]) < i.h * .4 && r[0] - l[2] < i.h * 1.2 && r[0] >= l[0] - 1) { l[1] = Math.min(l[1], r[1]); l[2] = Math.max(l[2], r[2]); l[3] = Math.max(l[3], r[3]); } else L.push(r); } return L.map(r => [r2(r[0]), r2(r[1]), r2(r[2] - r[0]), r2(r[3] - r[1])]); };

/* ---------- Recherche incrémentale, à partir de la page courante ---------- */
const F = { q: '', hits: [], at: -1, job: 0, done: 0 };
const pageFold = async k => { const p = D.pages[pk.get(k)]; if (!p?.s) return { s: '', r: '' }; const id = p.s + '|' + p.i; if (folded.has(id)) return folded.get(id); const had = texts.has(k), M = await getText(k); if (!had && !V.has(k)) texts.delete(k); const s = { s: fold(M.str), r: M.str }; if (D && folded.size < 2000) folded.set(id, s); return s; };
const drawFinds = () => { for (const v of V.values()) drawFind(v); };
const find = async q => { const me = ++F.job; F.q = q; F.hits = []; F.at = -1; F.done = 0; drawFinds(); const s = fold(q.trim().normalize('NFC')); F.run = !!s; if (!s) return F.ui?.(); const re = new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'), 'g'), n = D.pages.length, from = cur; let t = performance.now(), first = true;
  for (let j = 0; j < n; j++) { const i = (from + j) % n, k = D.pages[i]?.k; let str; try { str = (await pageFold(k)).s; } catch { continue; } if (me !== F.job || !D) return; const L = []; re.lastIndex = 0; let m; while ((m = re.exec(str)) && L.length < 500) { L.push({ k, i, a: m.index, b: m.index + m[0].length }); if (!m[0].length) re.lastIndex++; }
    F.done = j + 1; if (L.length) { const at = F.hits.findIndex(h => h.i > i), c = F.hits[F.at]; at < 0 ? F.hits.push(...L) : F.hits.splice(at, 0, ...L); if (c) F.at = F.hits.indexOf(c); if (V.has(k)) drawFind(V.get(k)); if (first) { first = false; hit(F.hits.indexOf(L[0])); } }
    if (performance.now() - t > 24) { F.ui?.(); await T.pause(); if (me !== F.job || !D) return; t = performance.now(); } }
  F.run = false; F.ui?.(); };
const span = (M, a, b) => { let n0 = 0; while (n0 + 1 < M.at.length && M.at[n0 + 1] <= a) n0++; let n1 = n0; while (n1 + 1 < M.at.length && M.at[n1 + 1] < b) n1++; return { M, n0, o0: a - M.at[n0], n1, o1: b - M.at[n1] }; };
const hit = async n => { const L = F.hits.length; if (!L) return; F.at = (n + L) % L; const h = F.hits[F.at]; F.ui?.(); const M = await getText(h.k); if (!D || !pk.has(h.k)) return; const r = rects(span(M, h.a, h.b))[0], i = pk.get(h.k); if (single() && cur !== i) { cur = i; relayout(false); status(); } const [x, y] = r ? fwd(D.pages[i], r[0], r[1] + r[3]) : [0, 0], Y = tops[i] + y * scale, X = lefts[i] + x * scale; if (Y < scroll.scrollTop + 30 || Y > scroll.scrollTop + scroll.clientHeight - 30) scroll.scrollTop = Y - scroll.clientHeight / 3; if (X < scroll.scrollLeft || X > scroll.scrollLeft + scroll.clientWidth - 60) scroll.scrollLeft = X - scroll.clientWidth / 3; update(); drawFinds(); };
const drawFind = v => { if (!F.hits.length || !v.txt) { if (v.find.firstChild) v.find.textContent = ''; return; } let s = ''; for (const h of F.hits) if (h.k === v.k) for (const r of rects(span(v.txt, h.a, h.b))) s += `<rect x="${r[0]}" y="${r[1]}" width="${r[2]}" height="${r[3]}" fill="${h === F.hits[F.at] ? '#E8590C' : '#F5C04A'}" fill-opacity=".45"/>`; v.find.innerHTML = s; };

/* ---------- Objets ajoutés : une seule description (prims) pour l'écran, le canvas et le fichier ---------- */
const css = f => (FONTS[f] || FONTS.Arial)[0], BL = f => (FONTS[f] || FONTS.Arial)[1], tw = (o, s) => measure((o.i ? 'italic ' : '') + (o.b ? 'bold ' : '') + '100px ' + css(o.font), s) * o.size / 100;
const lineC = new WeakMap();
/* Coupe un texte en lignes ; nw = pas de retour automatique. */
const lay = o => { let c = lineC.get(o); if (c) return c; const L = [], W = o.w + .5; for (const para of String(o.text || '').split('\n')) { if (o.nw || tw(o, para) <= W) { L.push(para); continue; } let l = ''; for (const w of para.split(/(?<= )/)) { if (!l || tw(o, l + w.trimEnd()) <= W) l += w; else { L.push(l.trimEnd()); l = w; } while (tw(o, l.trimEnd()) > W && l.trimEnd().length > 1) { let n = l.length - 1; while (n > 1 && tw(o, l.slice(0, n)) > W) n--; L.push(l.slice(0, n)); l = l.slice(n); } } L.push(l.trimEnd()); } c = { L, W: o.nw ? Math.max(4, ...L.map(s => tw(o, s))) : o.w, H: L.length * o.size * 1.2 }; lineC.set(o, c); return c; };
const box = o => { if (o.t === 'text') { const l = lay(o); return { x: o.x, y: o.y, w: l.W, h: l.H }; } return { x: Math.min(o.x, o.x + o.w), y: Math.min(o.y, o.y + o.h), w: Math.abs(o.w), h: Math.abs(o.h) }; };
/* Primitives dans le repère de l'objet : k:'p' tracé, k:'t' texte, k:'i' image. */
const prims = o => {
  const P = [], b = box(o), t = (x, y, s, f = {}) => P.push({ k: 't', x, y, s, font: o.font || 'Arial', size: o.size, color: o.color, b: o.b, i: o.i, op: o.op, ...f }), d = (d, f) => P.push({ k: 'p', d, ...f }), R = (x, y, w, h) => `M${r2(x)} ${r2(y)}H${r2(x + w)}V${r2(y + h)}H${r2(x)}Z`;
  switch (o.t) {
    case 'text': { const l = lay(o); if (o.bg) d(R(0, 0, l.W, l.H), { fill: o.bg }); l.L.forEach((s, n) => { if (!s) return; const w = o.al || o.u ? tw(o, s) : 0, x = o.al === 'center' ? (l.W - w) / 2 : o.al === 'right' ? l.W - w : 0, y = (n * 1.2 + BL(o.font)) * o.size; t(x, y, s); if (o.u) d(`M${r2(x)} ${r2(y + o.size * .12)}H${r2(x + w)}`, { stroke: o.color, sw: o.size * .06 }); }); break; }
    case 'hl': for (const q of o.q) d(R(...q), { fill: o.color, op: .42, mul: true }); break;
    case 'ul': case 'st': for (const [x, y, w, h] of o.q) d(`M${x} ${r2(y + h * (o.t === 'ul' ? .93 : .58))}H${r2(x + w)}`, { stroke: o.color, sw: Math.max(.6, h * .06) }); break;
    case 'ink': d(o.d.map(l => 'M' + l[0] + ' ' + l[1] + (l.length === 2 ? 'H' + (l[0] + .01) : l.slice(2).map((n, i) => (i % 2 ? ' ' : 'L') + n).join(''))).join(''), { stroke: o.color, sw: o.sw, round: true }); break;
    case 'line': { const x0 = o.w < 0 ? b.w : 0, y0 = o.h < 0 ? b.h : 0, x1 = b.w - x0, y1 = b.h - y0, L = Math.hypot(x1 - x0, y1 - y0) || 1, u = (x1 - x0) / L, v = (y1 - y0) / L, a = o.head ? Math.min(L, 6 + o.sw * 3) : 0, z = a * .4; d(`M${r2(x0)} ${r2(y0)}L${r2(x1 - u * a * .8)} ${r2(y1 - v * a * .8)}`, { stroke: o.stroke, sw: o.sw, op: o.op }); if (a) d(`M${r2(x1)} ${r2(y1)}L${r2(x1 - u * a - v * z)} ${r2(y1 - v * a + u * z)}L${r2(x1 - u * a + v * z)} ${r2(y1 - v * a - u * z)}Z`, { fill: o.stroke, op: o.op }); break; }
    case 'shape': { const s = T.shape(o.sh); d(s.path(b.w, b.h), { fill: s.open ? null : o.fill, stroke: o.stroke, sw: o.sw, op: o.op }); break; }
    case 'white': d(R(0, 0, b.w, b.h), { fill: o.fill || '#FFFFFF' }); break;
    case 'redact': d(R(0, 0, b.w, b.h), o.final ? { fill: '#000000' } : { fill: '#000000', op: .55, stroke: '#C2442A', sw: 1 }); break;
    case 'img': P.push({ k: 'i', id: o.img, x: 0, y: 0, w: b.w, h: b.h, op: o.op }); break;
    case 'note': { const k = b.w / 20; d('M1 1H19V14H9L4 19V14H1Z'.replace(/\d+/g, n => r2(n * k)), { fill: o.color, stroke: '#5b4a00', sw: k }); d(`M${r2(5 * k)} ${r2(5.5 * k)}H${r2(15 * k)}M${r2(5 * k)} ${r2(9.5 * k)}H${r2(12 * k)}`, { stroke: '#5b4a00', sw: k }); break; }
    case 'stamp': { const m = Math.min(b.w, b.h) * .06, L = String(o.text).split('\n'), f = { font: 'Arial', b: true, i: false }, w = Math.max(...L.map(s => tw({ ...f, size: 100 }, s))) || 1, size = Math.min(b.h * .62 / L.length, (b.w - m * 6) / w * 100); d(R(m, m, b.w - 2 * m, b.h - 2 * m), { stroke: o.color, sw: m }); L.forEach((s, n) => t((b.w - tw({ ...f, size }, s)) / 2, b.h / 2 + size * (.36 + (n - (L.length - 1) / 2) * 1.2), s, { ...f, size })); break; }
    case 'table': { const kx = b.w / o.cw.reduce((a, c) => a + c, 0), rh = b.h / o.rows.length, z = Math.min(rh * .62, o.size); let x = 0, g = ''; o.rows.forEach((r, n) => { let x = 0; r.forEach((c, j) => { const w = o.cw[j] * kx, f = { font: o.font, b: c.bold, size: z }; if (c.bg) d(R(x, n * rh, w, rh), { fill: c.bg }); let s = c.text; while (s && tw(f, s) > w - 6) s = s.slice(0, -1); const W = tw(f, s); if (s) t(c.align === 'right' ? x + w - W - 3 : c.align === 'center' ? x + (w - W) / 2 : x + 3, n * rh + rh / 2 + z * .35, s, { ...f, color: c.color || '#17211E' }); x += w; }); });
      for (const c of [0, ...o.cw]) g += `M${r2(x += c * kx)} 0V${r2(b.h)}`; for (let n = 0; n <= o.rows.length; n++) g += `M0 ${r2(n * rh)}H${r2(b.w)}`; d(g, { stroke: '#7C8A85', sw: .5 }); }
  } return P;
};
const xf = o => { if (o.q) return ''; const b = box(o); return `translate(${r2(b.x)} ${r2(b.y)})` + (o.rot ? ` rotate(${o.rot} ${r2(b.w / 2)} ${r2(b.h / 2)})` : ''); };
const svgP = P => P.map(p => { const op = p.op != null && p.op < 1 ? ` opacity="${p.op}"` : ''; if (p.k === 't') return `<text x="${r2(p.x)}" y="${r2(p.y)}" font-family='${css(p.font)}' font-size="${r2(p.size)}" fill="${p.color}"${p.b ? ' font-weight="700"' : ''}${p.i ? ' font-style="italic"' : ''}${op} style="white-space:pre">${T.esc(p.s)}</text>`; if (p.k === 'i') { const m = imgs.get(p.id); return m ? `<image href="${m.url}" width="${r2(p.w)}" height="${r2(p.h)}" preserveAspectRatio="none"${op}/>` : ''; } return `<path d="${p.d}" fill="${p.fill || 'none'}" fill-rule="evenodd"${p.stroke && p.sw ? ` stroke="${p.stroke}" stroke-width="${r2(p.sw)}"${p.round ? ' stroke-linecap="round" stroke-linejoin="round"' : ''}` : ''}${op}/>`; }).join('');
const inner = o => { const b = box(o), P = prims(o), Q = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${r2(w)}" height="${r2(h)}" fill="transparent"/>`; return (o.vis === false ? '' : svgP(P)) + (o.lock ? '' : o.q ? o.q.map(q => Q(...q)).join('') : o.t === 'ink' || o.t === 'line' ? `<path d="${P[0].d}" fill="none" stroke="transparent" stroke-width="12"/>` : Q(0, 0, b.w, b.h)); };
const svgO = o => (o.cv ? `<rect x="${o.cv[0]}" y="${o.cv[1]}" width="${o.cv[2]}" height="${o.cv[3]}" fill="${o.cc}"/>` : '') + `<g${o.lock ? '' : ' class="o"'} data-id="${T.esc(o.id)}" transform="${xf(o)}">${inner(o)}</g>`;
const drawObjs = v => { const n = D.pages.length; v.obs.innerHTML = [...(v.fx || []).filter(o => !D.x[o.aid]), ...objsOf(v.k).filter(o => o.id !== editing?.id), ...deco(v.p, v.i, n)].map(svgO).join(''); drawSel(v); };
/* Pendant un glissement : seul l'objet bouge. */
const drawOne = o => { const v = V.get(o.p), g = v?.obs.querySelector(`[data-id="${CSS.escape(o.id)}"]`); if (!g) return; g.setAttribute('transform', xf(o)); if (drag?.redraw !== false) g.innerHTML = inner(o); drawSel(v, o); };
const HN = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'], handles = o => o.q || o.lock || o.fix || o.t === 'note' ? [] : o.t === 'line' ? ['a', 'b'] : o.t === 'text' ? ['w', 'e', 'se'] : HN;
const drawSel = (v, o = sel && obj(sel)) => { if (!o || o.p !== v.k || editing) { if (v.sel.firstChild) v.sel.textContent = ''; return; } const b = box(o), z = (T.tc ? 13 : 7) / scale, sw = 1.2 / scale, turned = (geo(v.p).q + (o.rot || 0)) % 180 === 90, Q = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#74306b" stroke-width="${sw}"${o.t === 'line' ? ' stroke-opacity=".3"' : ''}/>`; let s = o.q ? o.q.map(q => Q(...q)).join('') : Q(0, 0, b.w, b.h);
  /* Au doigt : l'objet choisi se déplace par toute sa surface (les autres laissent défiler la page), et les poignées ont une zone d'appui large. */
  if (T.tc && !o.q && !o.lock && !o.fix) s += `<rect class="h" data-h="move" x="0" y="0" width="${b.w}" height="${b.h}" fill="transparent"/>`; const fat = (x, y, h) => T.tc ? `<circle class="h" data-h="${h}" cx="${x}" cy="${y}" r="${20 / scale}" fill="transparent"/>` : '';
  for (const h of handles(o)) { const L = o.t === 'line', x = L ? ((o.w < 0) !== (h === 'b') ? b.w : 0) : h.includes('w') ? 0 : h.includes('e') ? b.w : b.w / 2, y = L ? ((o.h < 0) !== (h === 'b') ? b.h : 0) : h.includes('n') ? 0 : h.includes('s') ? b.h : b.h / 2, c = L ? 'crosshair' : (/^[ns]$/.test(h) !== turned && h.length === 1 ? 'ns' : h.length === 1 ? 'ew' : (h === 'nw' || h === 'se') !== turned ? 'nwse' : 'nesw') + '-resize'; s += fat(x, y, h) + `<rect class="h" data-h="${h}" x="${x - z / 2}" y="${y - z / 2}" width="${z}" height="${z}" fill="#fff" stroke="#74306b" stroke-width="${sw}" style="cursor:${c}"/>`; }
  if (!o.fix && ['text', 'img', 'stamp', 'shape', 'table'].includes(o.t)) s += fat(b.w / 2, (T.tc ? -36 : -16) / scale, 'rot') + `<circle class="h" data-h="rot" cx="${b.w / 2}" cy="${(T.tc ? -36 : -16) / scale}" r="${z * .6}" fill="#fff" stroke="#74306b" stroke-width="${sw}" style="cursor:grab"><title>Faire pivoter</title></circle>`;
  v.sel.setAttribute('transform', xf(o)); v.sel.innerHTML = s; };
/* Même description, dessinée sur un canvas (vignettes, impression, png). */
const paintP = async (x, P) => { for (const p of P) { x.globalAlpha = p.op ?? 1; if (p.k === 't') { x.font = `${p.i ? 'italic ' : ''}${p.b ? 'bold ' : ''}${p.size}px ${css(p.font)}`; x.fillStyle = p.color; x.fillText(p.s, p.x, p.y); } else if (p.k === 'i') { const im = await imgEl(p.id); if (im) x.drawImage(im, p.x, p.y, p.w, p.h); } else { const q = new Path2D(p.d); if (p.mul) x.globalCompositeOperation = 'multiply'; if (p.fill) { x.fillStyle = p.fill; x.fill(q, 'evenodd'); } if (p.stroke && p.sw) { x.strokeStyle = p.stroke; x.lineWidth = p.sw; x.lineCap = p.round ? 'round' : 'butt'; x.lineJoin = p.round ? 'round' : 'miter'; x.stroke(q); } x.globalCompositeOperation = 'source-over'; } x.globalAlpha = 1; } };
const paintObjs = async (x, p, m, noDeco) => { const i = pk.get(p.k), n = D.pages.length, D0 = D, W = await widgets(p), A = await foreignOf(p); if (D !== D0) return; for (const o of [...W, ...A.filter(o => o.vis !== false && !D.x[o.aid]), ...objsOf(p.k), ...noDeco ? [] : deco(p, i, n)]) { x.setTransform(...m); if (o.cv) { x.fillStyle = o.cc; x.fillRect(...o.cv); } if (!o.q) { const b = box(o); x.translate(b.x + b.w / 2, b.y + b.h / 2); x.rotate((o.rot || 0) * Math.PI / 180); x.translate(-b.w / 2, -b.h / 2); } await paintP(x, o.P || prims(o)); } x.setTransform(1, 0, 0, 1, 0, 0); };

/* Images : Blob rangé une fois dans le stockage, adresse blob: à l'écran. */
const addImg = async (blob, w, h) => { const id = 'i' + uid(); imgs.set(id, { id, blob, w, h, url: URL.createObjectURL(blob) }); D.imgs.push({ id, w, h }); T.store.putFile(T.shell.doc.id, id, blob).catch(() => T.toast("L'image n'a pas pu être gardée dans la copie de travail : enregistrez le fichier.", true)); return id; };
const imgEl = async id => { const m = imgs.get(id); if (!m) return null; if (m.el) return m.el; const im = new Image(); im.src = m.url; try { await im.decode(); } catch { return null; } m.el = im; setTimeout(() => { m.el = null; }, 15000); return im; };

/* Numéros, en-têtes, pieds et filigrane : objets calculés, écrits dans le contenu à l'enregistrement. X, Y = centre à l'affichage. */
const deco = (p, i, n) => { const m = D.m, out = []; if (!m.wm && !m.hf) return out; return flat(() => { const g = geo(p), put = (text, size, color, X, Y, a, f) => { const o = { id: 'd', p: p.k, t: 'text', text, size, color, font: 'Arial', nw: true, lock: true, x: 0, y: 0, ...f }, b = lay(o), [x, y] = inv(p, f.al === 'l' ? X + b.W / 2 : f.al === 'r' ? X - b.W / 2 : X, Y); return { ...o, al: undefined, x: r2(x - b.W / 2), y: r2(y - b.H / 2), rot: ((a - g.q) % 360 + 360) % 360 }; };
  if (m.wm) { const w = m.wm, a = w.flat ? 0 : -45, L = a ? Math.hypot(g.w, g.h) * .62 : g.w * .85, size = w.size || Math.min(110, L / Math.max(1, tw({ font: 'Arial', b: true, size: 1 }, w.text))); out.push(put(w.text, size, w.color || '#808080', g.w / 2, g.h / 2, a, { b: true, op: (w.op || 25) / 100 })); } if (!m.hf) return out;
  const h = m.hf, s0 = h.start || 1, v = s => String(s).replace(/\{page\}/g, i + s0).replace(/\{pages\}/g, n + s0 - 1).replace(/\{date\}/g, new Date().toLocaleDateString('fr-FR')).replace(/\{nom\}/g, T.shell.doc?.name || ''); if (!(h.skip && !i)) for (const [k, Y] of [['h', 24], ['f', g.h - 24]]) (h[k] || []).forEach((s, j) => { if (s) out.push(put(v(s), h.size || 9, h.color || '#3C4744', [36, g.w / 2, g.w - 36][j], Y, 0, { al: 'lcr'[j] })); }); return out; }); };

/* ---------- Annotations et champs déjà présents dans le fichier ---------- */
const annC = new Map();
const annots = p => { if (!p.s) return Promise.resolve([]); const id = p.s + '|' + p.i; if (annC.has(id)) return annC.get(id); const pr = (async () => { const g = await page(p), L = await g.getAnnotations(), store = S.get(p.s)?.doc.annotationStorage; for (const a of L) if (isField(a)) store?.setValue(a.id, { noView: true }); return L.map(a => ({ ...a, vw: g.view, u: g.userUnit || 1 })); })(); annC.set(id, pr); pr.catch(() => annC.delete(id)); if (annC.size > 40) annC.delete(annC.keys().next().value); return pr; };
const isField = a => a.subtype === 'Widget' && !a.hidden && (a.fieldType === 'Tx' || a.fieldType === 'Ch' || (a.fieldType === 'Btn' && (a.checkBox || a.radioButton)));
/* Annotations masquées (supprimées ou remplacées) : pdf.js ne les dessine plus. */
const hiddenSync = s => { for (const q of s ? [s] : S.values()) { if (!q.doc) continue; const now = new Set(Object.keys(D.x).filter(k => k.startsWith(q.id + '|')).map(k => k.slice(q.id.length + 1))), st = q.doc.annotationStorage; for (const a of now) st.setValue(a, { noView: true }); for (const a of q.hid || []) if (!now.has(a)) st.remove(a); q.hid = now; } };
const hexC = c => c?.length >= 3 ? '#' + T.hex(`rgb(${c[0]},${c[1]},${c[2]})`) : null;
const rectP = a => { const [x0, , , y1] = a.vw, u = a.u, r = a.rect; return { x: r2((r[0] - x0) * u), y: r2((y1 - r[3]) * u), w: r2((r[2] - r[0]) * u), h: r2((r[3] - r[1]) * u) }; };
/* Annotation existante -> objet équivalent. Il ne remplace l'original qu'à la première modification. fix = seulement supprimable. */
const adopt = (a, p) => { if (a.hidden || a.noView) return null; const aid = p.s + '|' + a.id, r = rectP(a), X = x => r2((x - a.vw[0]) * a.u), Y = y => r2((a.vw[3] - y) * a.u), sw = a.borderStyle?.width ?? 1, c = hexC(a.color), o = { id: 'a:' + aid, aid, p: p.k, z: 0, ...r, vis: false, text: a.contentsObj?.str || '', color: c || '#C2442A' }, op = a.opacity < 1 ? { op: a.opacity } : {}, fix = { ...o, t: 'foreign', fix: 1 };
  switch (a.annotationType) {
    case 1: return { ...o, t: 'note', w: 20, h: 20, vis: a.hasAppearance ? false : undefined, color: c || '#FFE14D' };
    case 3: { const f = a.defaultAppearanceData || {}, n = f.fontName || ''; return a.rotation ? fix : { ...o, t: 'text', size: r2(f.fontSize) || 11, color: hexC(f.fontColor) || '#000000', font: /cour|mono/i.test(n) ? 'Courier New' : /tim|serif|roman/i.test(n) ? 'Times New Roman' : 'Arial', b: /bold|bd/i.test(n) || undefined, i: /obli|ital/i.test(n) || undefined, bg: c || undefined, w: r.w + 1, text: o.text.replace(/\r\n?/g, '\n') }; }
    case 4: { const l = a.lineCoordinates; /* pdf.js trie ces coordonnées : le sens d'une oblique est perdu */ return l && (Math.abs(l[0] - l[2]) < .5 || Math.abs(l[1] - l[3]) < .5) && !/Arrow/.test(a.lineEndings) ? { ...o, t: 'line', x: X(l[0]), y: Y(l[1]), w: r2(X(l[2]) - X(l[0])), h: r2(Y(l[3]) - Y(l[1])), stroke: o.color, sw, ...op } : fix; }
    case 5: case 6: return { ...o, t: 'shape', sh: a.annotationType === 5 ? 'rect' : 'ellipse', x: r2(r.x + sw / 2), y: r2(r.y + sw / 2), w: r2(Math.max(1, r.w - sw)), h: r2(Math.max(1, r.h - sw)), stroke: sw && c ? c : null, fill: hexC(a.interiorColor), sw, ...op };
    case 9: case 10: case 11: case 12: { const q = a.quadPoints, Q = []; if (!q) return fix; for (let i = 0; i + 7 < q.length; i += 8) { const xs = [0, 2, 4, 6].map(j => X(q[i + j])), ys = [1, 3, 5, 7].map(j => Y(q[i + j])); Q.push([Math.min(...xs), Math.min(...ys), r2(Math.max(...xs) - Math.min(...xs)), r2(Math.max(...ys) - Math.min(...ys))]); } return { ...o, t: a.annotationType === 9 ? 'hl' : a.annotationType === 12 ? 'st' : 'ul', q: Q }; }
    case 15: { const L = (a.inkLists || []).map(l => Array.from(l, (v, i) => i % 2 ? Y(v) : X(v))), xs = L.flat().filter((_, i) => i % 2 === 0), ys = L.flat().filter((_, i) => i % 2); if (!xs.length) return fix; const x = Math.min(...xs), y = Math.min(...ys); return { ...o, t: 'ink', sw, x, y, w: r2(Math.max(...xs) - x), h: r2(Math.max(...ys) - y), d: L.map(l => l.map((v, i) => r2(v - (i % 2 ? y : x)))) }; }
    case 7: case 8: case 13: case 14: return fix;
  } return null; };
const foreignOf = async p => (await annots(p)).map(a => adopt(a, p)).filter(Boolean);
const foreign = id => { for (const v of V.values()) { const o = v.fx?.find(o => o.id === id); if (o && !D.x[o.aid]) return o; } return null; };
const KIND = { text: 'Texte', hl: 'Surlignage', ul: 'Soulignement', st: 'Texte barré', ink: 'Dessin', line: 'Trait', shape: 'Forme', white: 'Masque', redact: 'Zone à caviarder', img: 'Image', note: 'Note', stamp: 'Tampon', table: 'Tableau', foreign: 'Annotation' };
const addObj = (o, pick = true) => { const id = 'o' + uid(); edit([['o', id, { ...o, id, z: topZ() }]]); if (pick) select(id, true); return id; };
/* Modifie un objet ; une annotation existante est alors masquée et remplacée par sa copie modifiable. */
const setObj = (o, ch, tag) => { if (o.id.startsWith('a:')) { const { aid, vis, ...n } = { ...o, ...ch }, id = 'o' + uid(); edit([['x', aid, 1], ['o', id, { ...n, id, z: topZ() }]]); select(id); return id; } edit([['o', o.id, { ...o, ...ch }]], tag); return o.id; };
const delObj = id => { const o = obj(id); if (!o || o.lock) return; select(null); edit(o.aid ? [['x', o.aid, 1]] : [['o', id, undefined]]); };

/* Champs de formulaire : éléments HTML légers, seulement sur les pages visibles. */
const fval = (p, a) => { const k = p.s + '|' + a.fieldName; return k in D.f ? D.f[k] : a.fieldValue; };
const isOn = (p, a) => { const v = [].concat(fval(p, a))[0]; return v != null && v !== 'Off' && v === (a.radioButton ? a.buttonValue : a.exportValue); };
const layer = async v => { const p = v.p, L = await annots(p); if (v.dead || !D) return; v.fx = L.map(a => adopt(a, p)).filter(Boolean); if (v.fx.length) drawObjs(v); const fr = document.createDocumentFragment();
  for (const a of L) { const r = rectP(a), pos = e => { const q = a.rotation || 0, s = q % 180, w = s ? r.h : r.w, h = s ? r.w : r.h; Object.assign(e.style, { left: r2(r.x + (r.w - w) / 2) + 'px', top: r2(r.y + (r.h - h) / 2) + 'px', width: r2(w) + 'px', height: r2(h) + 'px', transform: q ? `rotate(${-q}deg)` : '' }); fr.append(e); };
    if (a.annotationType === 2) { const url = okUrl(a.url || a.unsafeUrl); if (url || a.dest || a.action) pos($e('div', { class: 'pd-link', title: url || (a.dest ? "Aller à l'emplacement lié" : null), onclick: () => { if (tool === 'select' && !hasSel()) url ? openUrl(url) : a.dest ? goDest(p.s, a.dest) : act(a.action); } })); continue; }
    if (!isField(a)) continue; const k = p.s + '|' + a.fieldName, set = (x, tag) => edit([['f', k, x]], tag), fs = a.defaultAppearanceData?.fontSize, name = a.alternativeText || a.fieldName; let e;
    if (a.fieldType === 'Tx') { e = $e(a.multiLine ? 'textarea' : 'input', { 'aria-label': name, title: a.alternativeText || null, spellcheck: 'false', autocomplete: 'off', style: { fontSize: r2(fs || (a.multiLine ? 10 : Math.min(12, r.h * .7))) + 'px', textAlign: ['left', 'center', 'right'][a.textAlignment] || 'left', lineHeight: a.multiLine ? '1.2' : 'normal' }, oninput: () => set(e.value, 'f:' + k) }); if (a.maxLen) e.maxLength = a.maxLen; if (a.password) e.type = 'password'; e.sync = () => { const x = fval(p, a) ?? ''; if (e.value !== x) e.value = x; }; }
    else if (a.fieldType === 'Ch') { e = $e('select', { 'aria-label': name, multiple: !!a.multiSelect, style: { fontSize: r2(fs || Math.min(11, a.combo ? r.h * .65 : 11)) + 'px' }, onchange: () => set(a.multiSelect ? [...e.selectedOptions].map(o => o.value) : e.value) }, a.options.map(o => $e('option', { value: o.exportValue, text: o.displayValue }))); if (!a.combo) e.size = 2 + Math.floor(r.h / 14); e.sync = () => { const x = [].concat(fval(p, a) ?? []); for (const o of e.options) o.selected = x.includes(o.value) || x.includes(o.text); if (!x.length && !e.multiple) e.selectedIndex = -1; }; }
    else { const val = a.radioButton ? a.buttonValue : a.exportValue; e = $e('input', { type: a.radioButton ? 'radio' : 'checkbox', 'aria-label': name, onclick: () => { set(isOn(p, a) && !a.radioButton ? 'Off' : val); e.sync(); } }); e.sync = () => { e.checked = isOn(p, a); }; }
    if (hexC(a.backgroundColor)) e.style.background = hexC(a.backgroundColor); if (hexC(a.borderColor)) e.style.border = `${a.borderStyle?.width || 1}px solid ${hexC(a.borderColor)}`; e.style.color = hexC(a.defaultAppearanceData?.fontColor) || '#000'; e.disabled = !!a.readOnly; e.dataset.f = k; e.onfocus = () => select(null); e.sync(); pos(e); }
  v.form.replaceChildren(fr); };
const syncField = k => { const s = k.split('|')[0]; for (const v of V.values()) { for (const e of v.form.children) if (e.dataset.f === k) e.sync(); if (v.p.s === s) dropThumb(v.k); } };
/* Champs remplis dessinés (impression, png, vignettes). */
const widgets = async p => (await annots(p)).filter(isField).map(a => { const r = rectP(a), q = a.rotation || 0, s = q % 180, w = s ? r.h : r.w, h = s ? r.w : r.h, P = [], bc = hexC(a.borderColor), c = hexC(a.defaultAppearanceData?.fontColor) || '#000000'; if (a.backgroundColor || bc) P.push({ k: 'p', d: a.radioButton ? T.shape('ellipse').path(w, h) : `M0 0H${w}V${h}H0Z`, fill: hexC(a.backgroundColor), stroke: bc, sw: bc ? a.borderStyle?.width || 1 : 0 });
  if (a.fieldType === 'Btn') { if (isOn(p, a)) P.push(a.radioButton ? { k: 'p', d: `M${w * .28} ${h / 2}A${w * .22} ${h * .22} 0 1 1 ${w * .72} ${h / 2}A${w * .22} ${h * .22} 0 1 1 ${w * .28} ${h / 2}Z`, fill: '#000000' } : { k: 'p', d: `M${w * .2} ${h * .52}L${w * .42} ${h * .75}L${w * .8} ${h * .24}`, stroke: '#000000', sw: Math.min(w, h) * .12 }); }
  else { const list = a.fieldType === 'Ch' && !a.combo, many = a.multiLine || list, v = list ? a.options.map(o => o.displayValue) : [].concat(fval(p, a) ?? '').map(x => a.options?.find(o => o.exportValue === x)?.displayValue ?? x), on = list && [].concat(fval(p, a) ?? []), z = a.defaultAppearanceData?.fontSize || (many ? 10 : Math.min(12, h * .7)), f = { font: 'Arial', size: z, w: w - 4, text: v.join('\n'), nw: !a.multiLine }; lay(f).L.forEach((t, n) => { const y = many ? 2 + (n + .8) * z * 1.2 : h / 2 + z * .35, x = a.textAlignment === 1 ? (w - tw(f, t)) / 2 : a.textAlignment === 2 ? w - 2 - tw(f, t) : 2; if (y > h + z * .3) return; if (on && (on.includes(a.options[n]?.exportValue) || on.includes(t))) P.push({ k: 'p', d: `M1 ${r2(y - z)}H${r2(w - 1)}V${r2(y + z * .25)}H1Z`, fill: '#B9CCE8' }); P.push({ k: 't', x, y, s: a.password ? '*'.repeat(t.length) : t, font: 'Arial', size: z, color: c }); }); } return { t: 'img', x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h, rot: -q, P }; });

/* ---------- Liens et navigation ---------- */
const okUrl = u => { try { const x = new URL(u); return /^(https?|mailto):$/.test(x.protocol) ? x.href : null; } catch { return null; } };
const openUrl = async u => { if (await T.confirm('Ouvrir ce lien ?', u.slice(0, 300), 'Ouvrir')) window.open(u, '_blank', 'noopener,noreferrer'); };
const act = n => { ({ NextPage: () => goTo(cur + 1), PrevPage: () => goTo(cur - 1), FirstPage: () => goTo(0), LastPage: () => goTo(1e9) })[n]?.(); };
const goDest = async (sid, d) => { try { const doc = await src(sid); if (typeof d === 'string') d = await doc.getDestination(d); if (!Array.isArray(d) || !D) return; const i = typeof d[0] === 'number' ? d[0] : await doc.getPageIndex(d[0]), n = D.pages.findIndex(p => p.s === sid && p.i === i); if (n < 0) return T.toast('La page liée a été supprimée.'); const g = await doc.getPage(i + 1), t = d[1]?.name, y = t === 'XYZ' ? d[3] : t === 'FitR' ? d[5] : /^FitB?H$/.test(t) ? d[2] : null; goTo(n, y != null ? (g.view[3] - y) * (g.userUnit || 1) : 0); } catch (e) { console.warn(e); } };
const goTo = (i, y = 0) => { if (!D.pages.length) return; i = clamp(i, 0, D.pages.length - 1); const same = cur === i; cur = i; if (single()) { if (!same || !V.size) relayout(false); scroll.scrollTop = y * scale; } else { const p = D.pages[i], Y = y ? Math.max(0, fwd(p, crop(p)[0], clamp(y, 0, p.h))[1]) : 0; scroll.scrollTop = tops[i] - GAP + Y * scale; } midX(i); status(); curThumb(); update(); };
/* Centre la page en largeur quand le document en contient de plus larges. */
const midX = i => { if (scroll.scrollWidth > scroll.clientWidth && D.pages[i]) { const w = geo(D.pages[i]).w * scale; scroll.scrollLeft = w <= scroll.clientWidth ? lefts[i] + (w - scroll.clientWidth) / 2 : lefts[i] - 8; } };
const askPage = async () => { const r = await T.form('Aller à la page', [{ id: 'n', label: `Numéro (1 à ${D.pages.length})`, type: 'number', min: 1, max: D.pages.length, value: cur + 1 }], 'Aller', 300); if (r?.n) goTo(r.n - 1); };
const setZoom = (z, f = null) => { if (editing) commitText(); fit = f; if (!f) app.zoom = clamp(z, .25, 4); relayout(); };
const status = () => { if (!D) return; T.status([{ text: D.pages.length ? `Page ${cur + 1} / ${D.pages.length}` : 'Aucune page', title: 'Aller à la page (Ctrl+G)', run: askPage }, ...(tool !== 'select' ? T.tc ? [{ text: 'Terminer', go: 1, title: "Quitter l'outil", run: () => setTool('select') }, (HINT[tool.split(':')[0]] || '').replace(/ \(.*\)$/, '').replace(/^Cliquez/, 'Touchez')] : [HINT[tool.split(':')[0]] || ''] : selP.size > 1 ? [selP.size + ' pages sélectionnées'] : [])]); T.refresh(); };

/* ---------- Outils à la souris ---------- */
const HINT = { hand: 'Main : glissez pour déplacer la vue', hl: 'Glissez sur le texte à surligner (Échap pour finir)', ul: 'Glissez sur le texte à souligner (Échap pour finir)', st: 'Glissez sur le texte à barrer (Échap pour finir)', text: 'Cliquez où écrire (Échap pour annuler)', edit: 'Cliquez une ligne à réécrire (Échap pour finir)', note: 'Cliquez où placer la note', ink: 'Dessinez (Échap pour finir)', shape: 'Glissez pour tracer', line: 'Glissez pour tracer', arrow: 'Glissez pour tracer', white: 'Glissez sur la zone à masquer', redact: 'Glissez sur les zones à caviarder (Échap pour finir)', crop: 'Glissez pour choisir la zone à garder', put: 'Cliquez pour placer' };
let putObj = null, prevTab = null, redactTold = false, lastInk = null;
const setTool = t => { if (editing) commitText(); if (!docEl) return; if (t !== 'select') { select(null); clearSel(); organise(false); } tool = t; docEl.className = 'pd-doc' + (t === 'hand' ? ' pd-hand' : /^(hl|ul|st)$/.test(t) ? ' pd-mark' : t !== 'select' ? ' pd-draw' : ''); status(); };
const markTool = t => hasSel() ? mark(t) : setTool(tool === t ? 'select' : t);
/* Un objet par page touchée par la sélection. */
const mark = t => { const ch = []; let z = topZ(); for (const s of selParts()) { const q = rects(s); if (!q.length) continue; const id = 'o' + uid(), x = Math.min(...q.map(r => r[0])), y = Math.min(...q.map(r => r[1])); ch.push(['o', id, { id, p: s.k, t, z: z++, q, x, y, w: r2(Math.max(...q.map(r => r[0] + r[2])) - x), h: r2(Math.max(...q.map(r => r[1] + r[3])) - y), color: t === 'hl' ? st.hl : st.ul, text: '', src: partText(s).slice(0, 200) }]); } clearSel(); edit(ch); };
const redactRects = (k, L, ch) => { for (const r of L) { const id = 'o' + uid(); ch.push(['o', id, { id, z: topZ(), p: k, t: 'redact', x: r2(r[0] - 1), y: r2(r[1] - 1), w: r2(r[2] + 2), h: r2(r[3] + 2) }]); } return ch; };
const select = (id, tab) => {
  const o = id && obj(id); if (sel === id) return; sel = o ? id : null; for (const v of V.values()) if (v.sel.firstChild || o?.p === v.k) drawSel(v);
  if (o) { clearSel(); if (o.t === 'text') { st.font = o.font; st.size = o.size; } if (tab) { if (T.shell.tab !== 'obj') prevTab = T.shell.tab; T.tab('obj'); } } else backTab();
  if (side === 'annots') for (const b of sideB.querySelectorAll('button')) b.classList.toggle('on', b.dataset.id === sel); T.refresh(); };
const backTab = () => { if (T.shell.tab === 'obj' && !editing) T.tab(prevTab && prevTab !== 'obj' ? prevTab : 'accueil'); };
/* Page et point (en points) sous le pointeur ; hors page, la page la plus proche. */
const inPage = (v, e) => { const r = docEl.getBoundingClientRect(); return inv(v.p, (e.clientX - r.left - lefts[v.i]) / scale, (e.clientY - r.top - tops[v.i]) / scale); };
const where = e => { const el = e.target.closest?.('.pd-page'); let v = el && V.get(el.dataset.k); if (!v) { const Y = e.clientY - docEl.getBoundingClientRect().top; let bd = 1e9; for (const q of V.values()) { const d = Y < tops[q.i] ? tops[q.i] - Y : Math.max(0, Y - tops[q.i] - geo(q.p).h * scale); if (d < bd) { bd = d; v = q; } } } if (!v) return null; const [x, y] = inPage(v, e); return { v, x, y, on: !!el }; };
const tpos = w => { const n = w.v.txt && nearest(w.v.txt, w.x, w.y); return n && { k: w.v.k, n: n.n, o: n.o, d: n.d }; };
const wordAt = p => { const s = V.get(p.k).txt.items[p.n].s, W = /[\p{L}\p{N}_'\u2019-]/u; let a = p.o, b = p.o; while (a > 0 && W.test(s[a - 1])) a--; while (b < s.length && W.test(s[b])) b++; setSel({ ...p, o: a }, { ...p, o: b }); };
const lineAt = p => { const I = V.get(p.k).txt.items; let a = p.n, b = p.n; while (a > 0 && !I[a - 1].eol) a--; while (b < I.length - 1 && !I[b].eol) b++; setSel({ ...p, n: a, o: 0 }, { ...p, n: b, o: I[b].s.length }); };
/* Le focus et la sélection native sont gérés ici ; les champs gardent leur comportement. */
const noNative = e => { if (!e.target.closest('input,textarea,select') && e.target !== scroll) e.preventDefault(); };
const down = e => {
  if (!e.isPrimary) return;
  if (e.target === scroll && (e.offsetX > scroll.clientWidth || e.offsetY > scroll.clientHeight)) return; if (e.target.closest('.pd-edit')) return;
  if (editing) { const was = tool; commitText(); if (was === 'text') return; } if (e.target.closest('.pd-form>*') && tool === 'select') return; scroll.focus({ preventScroll: true }); if (e.button === 2) return;
  if (tool === 'hand' || e.button === 1) { drag = { t: 'pan', x: e.clientX, y: e.clientY, l: scroll.scrollLeft, u: scroll.scrollTop }; return; }
  const w = where(e); if (!w) return; const { v, x, y } = w, g = e.target.closest('.h,.o'), marking = /^(hl|ul|st)$/.test(tool);
  if (tool === 'select' && e.pointerType === 'touch' && !(g && g.dataset.h)) { const p = fmt || !g ? null : g.dataset.id; if (g && fmt) return pasteFmt(obj(g.dataset.id)); drag = { t: 'tap', id: p, x: e.clientX, y: e.clientY }; textLayer(v); return; } /* le doigt fait défiler ; un appui bref choisit */
  if (tool === 'select' && g) { if (g.dataset.h === 'move') { const o = obj(sel); if (o) drag = { t: 'move', v, o, x, y, redraw: false }; return; } if (g.dataset.h) { drag = { t: g.dataset.h === 'rot' ? 'rot' : 'size', h: g.dataset.h, v, o: obj(sel), x, y }; return; } const o = obj(g.dataset.id); if (!o) return; if (fmt) return pasteFmt(o); select(o.id); drag = o.q || o.fix ? null : { t: 'move', v, o, x, y, redraw: false }; return; }
  if (tool === 'select' || marking) {
    select(null); if (e.target.closest('.pd-link') && !marking) return clearSel(); const p = tpos(w); if (!p) { clearSel(); textLayer(v); return; }
    if (e.shiftKey && selT) return setSel(selT.a, p); if (!marking && p.d > 24) return clearSel(); if (e.detail > 1) { e.detail === 2 ? wordAt(p) : lineAt(p); if (marking) mark(tool); T.refresh(); return; }
    clearSel(); selT = { a: p, b: p }; drag = { t: 'text', a: p }; return;
  }
  if (!w.on) return; const rot = (360 - geo(v.p).q) % 360;
  if (tool === 'text') openText(v, textAt(v, x, y), true);
  else if (tool === 'edit') io().then(i => i.editLine(v, x, y));
  else if (tool === 'note') { setTool('select'); addNote(v, x - 10, y - 10); }
  else if (tool === 'put') { const o = { ...putObj, p: v.k, rot: rot || undefined }; o.x = r2(clamp(x - o.w / 2, 0, Math.max(0, v.p.w - o.w))); o.y = r2(clamp(y - o.h / 2, 0, Math.max(0, v.p.h - o.h))); setTool('select'); addObj(o); }
  else if (tool === 'ink') drag = { t: 'ink', v, pts: [r2(x), r2(y)] };
  else drag = { t: 'new', v, x, y, rot, k: tool };
};
const mkShape = (d, x, y, keep) => { let w = x - d.x, h = y - d.y; const [t, sh] = d.k.split(':'), L = t === 'line' || t === 'arrow'; if (keep) { if (L) { const l = Math.hypot(w, h), a = Math.round(Math.atan2(h, w) / (Math.PI / 4)) * Math.PI / 4; w = l * Math.cos(a); h = l * Math.sin(a); } else { const m = Math.max(Math.abs(w), Math.abs(h)); w = m * Math.sign(w || 1); h = m * Math.sign(h || 1); } }
  if (L) return { p: d.v.k, t: 'line', head: t === 'arrow' || undefined, x: r2(d.x), y: r2(d.y), w: r2(w), h: r2(h), stroke: st.stroke || '#C2442A', sw: st.sw }; const b = { p: d.v.k, t, x: Math.min(d.x, d.x + w), y: Math.min(d.y, d.y + h), w: Math.abs(w), h: Math.abs(h) }; if (t === 'shape') { if (d.rot % 180) { b.x += (b.w - b.h) / 2; b.y += (b.h - b.w) / 2;[b.w, b.h] = [b.h, b.w]; } Object.assign(b, { sh, stroke: st.stroke, fill: st.fill, sw: st.sw, rot: d.rot || undefined }); } if (t === 'white') b.fill = '#FFFFFF'; for (const k of ['x', 'y', 'w', 'h']) b[k] = r2(b[k]); return b; };
const move = e => {
  if (!drag || !e.isPrimary) return; if (!e.buttons) return up(e); if (drag.t === 'tap') { if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 10) drag = null; return; } if (drag.t === 'pan') { scroll.scrollLeft = drag.l - e.clientX + drag.x; scroll.scrollTop = drag.u - e.clientY + drag.y; return; }
  if (drag.t === 'text') { const w = where(e), p = w && tpos(w), r = scroll.getBoundingClientRect(); if (p) setSel(drag.a, p); if (e.clientY > r.bottom - 12) scroll.scrollTop += 24; else if (e.clientY < r.top + 12) scroll.scrollTop -= 24; return; }
  const [x, y] = inPage(drag.v, e), dx = x - drag.x, dy = y - drag.y, o = drag.o; if (!drag.on && drag.t !== 'ink' && Math.hypot(dx, dy) * scale < 3) return; drag.on = true;
  if (drag.t === 'ink') { const P = drag.pts, n0 = P.length; /* points intermédiaires : sans eux, un geste rapide au doigt donne un trait anguleux */
    for (const q of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const [a, b] = inPage(drag.v, q), n = P.length; if (Math.hypot(a - P[n - 2], b - P[n - 1]) * scale >= 1.2) P.push(r2(a), r2(b)); } if (P.length === n0) return; let l = drag.el; if (!l) { l = drag.el = document.createElementNS(NS, 'polyline'); for (const [k, q] of Object.entries({ fill: 'none', stroke: st.ink, 'stroke-width': st.iw, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) l.setAttribute(k, q); drag.v.tmp.append(l); } l.setAttribute('points', P.join(' ')); return; }
  if (drag.t === 'new') { const n = drag.n = mkShape(drag, x, y, e.shiftKey); drag.v.tmp.innerHTML = tool === 'crop' ? `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" fill="#74306b" fill-opacity=".12" stroke="#74306b" stroke-width="${1.5 / scale}" stroke-dasharray="${5 / scale}"/>` : `<g transform="${xf(n)}">${svgP(prims(n))}</g>`; return; }
  if (drag.t === 'move') { const [X, Y] = e.shiftKey ? Math.abs(dx) > Math.abs(dy) ? [dx, 0] : [0, dy] : [dx, dy]; drag.n = { ...o, x: r2(o.x + X), y: r2(o.y + Y) }; if (o.vis === false) drag.redraw = true; }
  else if (drag.t === 'rot') { const b = box(o); let a = Math.atan2(y - b.y - b.h / 2, x - b.x - b.w / 2) * 180 / Math.PI + 90; a = e.shiftKey ? Math.round(a / 15) * 15 : [0, 90, 180, 270, -90].find(k => Math.abs(a - k) < 4) ?? Math.round(a); drag.n = { ...o, rot: (a + 360) % 360 || undefined }; }
  else drag.n = resize(o, drag.h, dx, dy, e.shiftKey); drawOne({ ...drag.n, vis: undefined });
};
/* Redimensionne dans le repère de l'objet pivoté : le côté opposé ne bouge pas. */
const resize = (o, h, dx, dy, swap) => {
  if (h === 'a') return { ...o, x: r2(o.x + dx), y: r2(o.y + dy), w: r2(o.w - dx), h: r2(o.h - dy) }; if (h === 'b') return { ...o, w: r2(o.w + dx), h: r2(o.h + dy) };
  const b = box(o), a = (o.rot || 0) * Math.PI / 180, [u, v] = rotp(dx, dy, -a), n = { ...o }, sx = h.includes('w') ? -1 : 1, sy = h.includes('n') ? -1 : 1; let w = Math.max(6, b.w + (/[ew]/.test(h) ? u * sx : 0)), H = Math.max(4, b.h + (/[ns]/.test(h) ? v * sy : 0));
  if (o.t === 'text') { if (h === 'se') { n.size = clamp(Math.round(o.size * w / b.w * 2) / 2, 4, 300); if (!o.nw) n.w = r2(o.w * n.size / o.size); } else { n.nw = undefined; n.w = r2(w); } const m = box(n); w = m.w; H = m.h; }
  else if (h.length === 2 && ['img', 'stamp', 'ink'].includes(o.t) !== swap) { const k = Math.max(w / b.w, H / b.h); w = b.w * k; H = b.h * k; }
  const [ex, ey] = rotp((w - b.w) / 2 * sx, (H - b.h) / 2 * sy, a); n.x = r2(b.x + b.w / 2 + ex - w / 2); n.y = r2(b.y + b.h / 2 + ey - H / 2);
  if (o.t !== 'text') { n.w = r2(w); n.h = r2(H); if (o.t === 'ink') { const kx = w / (b.w || 1), ky = H / (b.h || 1); n.d = o.d.map(l => l.map((q, i) => r2(q * (i % 2 ? ky : kx)))); } } return n;
};
/* Geste interrompu (défilement repris par le navigateur, deuxième doigt) : on abandonne sans rien modifier. */
const abort = () => { const d = drag; drag = null; if (!d) return; if (d.v) { d.v.tmp.textContent = ''; if (d.o) drawObjs(d.v); } };
const up = e => {
  if (e.isPrimary === false) return; const d = drag; drag = null; if (!d || d.t === 'pan') return;
  if (d.t === 'tap') { if (d.id) { if (d.id === sel) openObj(obj(sel)); else select(d.id); } else { select(null); clearSel(); } return; }
  if (d.t === 'text') { if (!hasSel()) clearSel(); else if (tool !== 'select') mark(tool); T.refresh(); return; }
  if (d.t === 'ink') { d.v.tmp.textContent = ''; const last = lastInk && D.o[lastInk.id], now = Date.now(), join = last && last.p === d.v.k && now - lastInk.at < 1500 && last.color === st.ink && last.sw === st.iw; /* traits rapprochés = un seul dessin */
    const L = [...join ? last.d.map(l => l.map((q, i) => q + (i % 2 ? last.y : last.x))) : [], d.pts], all = L.flat(), xs = all.filter((_, i) => i % 2 === 0), ys = all.filter((_, i) => i % 2), x = r2(Math.min(...xs)), y = r2(Math.min(...ys)), id = join ? last.id : 'o' + uid(); edit([['o', id, { ...join ? last : { id, p: d.v.k, t: 'ink', z: topZ(), color: st.ink, sw: st.iw }, x, y, w: r2(Math.max(...xs) - x), h: r2(Math.max(...ys) - y), d: L.map(l => l.map((q, i) => r2(q - (i % 2 ? y : x)))) }]]); lastInk = { id, at: now }; return; }
  if (d.t === 'new') { d.v.tmp.textContent = ''; const n = d.n; if (!n || Math.abs(n.w) + Math.abs(n.h) < 5) return; if (tool === 'crop') return cropMenu(d.v, n, e); if (n.t === 'redact' || n.t === 'white') { addObj(n, false); if (n.t === 'redact' && !redactTold) { redactTold = true; T.toast('Zone marquée. Le contenu sera retiré avec « Appliquer le caviardage ».'); } } else { setTool('select'); addObj(n); } return; }
  if (d.n && d.on) setObj(d.o, d.n); else if (d.t === 'move' && e.pointerType === 'touch') openObj(d.o);
};
const cropMenu = (v, n, e) => { const c = [Math.max(0, n.x), Math.max(0, n.y), Math.min(v.p.w, n.x + n.w), Math.min(v.p.h, n.y + n.h)].map(r2), go = keys => { setPages(D.pages.map(p => keys.has(p.k) && p.w >= c[2] - 1 && p.h >= c[3] - 1 ? { ...p, c } : p)); setTool('select'); }; T.menu({ x: e.clientX, y: e.clientY }, [{ label: 'Recadrer cette page', icon: 'crop', run: () => go(new Set([v.k])) }, { label: 'Recadrer toutes les pages', run: () => go(new Set(D.pages.map(p => p.k))) }, { title: 'Le contenu hors cadre reste dans le fichier.' }]); };
const addNote = (v, x, y) => { const id = addObj({ p: v.k, t: 'note', x: r2(x), y: r2(y), w: 20, h: 20, color: '#FFE14D', text: '' }); noteDlg(id); };
const noteDlg = async id => { const o = obj(id); if (!o || o.fix) return; const r = await T.form(o.t === 'note' ? 'Note' : 'Commentaire', [{ id: 't', label: 'Texte', type: 'textarea', rows: 5, value: o.text }], 'Valider', 380); if (r && D && obj(id)) setObj(obj(id), { text: r.t }); };

/* ---------- Texte ajouté ---------- */
const newText = (text, f = {}) => ({ t: 'text', text, font: st.font, size: st.size, color: st.color, nw: true, x: 0, y: 0, w: 0, ...f });
/* Coin haut gauche visible (objet pivoté compris) et inverse. */
const corner = o => { const b = box(o), [x, y] = rotp(-b.w / 2, -b.h / 2, (o.rot || 0) * Math.PI / 180); return [b.x + b.w / 2 + x, b.y + b.h / 2 + y]; };
const pinCorner = (o, [px, py]) => { const b = box(o), [x, y] = rotp(b.w / 2, b.h / 2, (o.rot || 0) * Math.PI / 180); o.x = r2(px + x - b.w / 2); o.y = r2(py + y - b.h / 2); return o; };
const textAt = (v, x, y) => { const o = newText('', { p: v.k, rot: (360 - geo(v.p).q) % 360 || undefined }), [a, b] = rotp(0, -o.size * .6, (o.rot || 0) * Math.PI / 180); return pinCorner(o, [x + a, y + b]); };
const openText = (v, o, fresh) => {
  if (editing) commitText(); if (T.shell.tab !== 'obj') prevTab = T.shell.tab; const ta = $e('textarea', { class: 'pd-edit', 'aria-label': 'Texte', spellcheck: 'false' }), E = { v, o, ta, fresh, id: o.id, pin: corner(o), src: o.text }; ta.value = o.text; editing = E; v.inn.append(ta); drawObjs(v); sel = null;
  E.fit = () => { const c = E.o = { ...E.o, text: ta.value }, b = box({ ...c, text: ta.value + (/(^|\n)$/.test(ta.value) ? ' ' : '') }); Object.assign(ta.style, { font: `${c.i ? 'italic ' : ''}${c.b ? 'bold ' : ''}${c.size}px/1.2 ${css(c.font)}`, color: c.color, textAlign: c.al || 'left', whiteSpace: c.nw ? 'pre' : 'pre-wrap', background: c.bg || c.cc || 'rgba(255,255,255,.9)', width: b.w + (c.nw ? c.size * .8 : 1) + 'px', height: b.h + 'px', left: E.pin[0] + 'px', top: E.pin[1] + 'px', transformOrigin: '0 0', transform: c.rot ? `rotate(${c.rot}deg)` : '' }); };
  ta.oninput = E.fit; E.fit(); ta.onkeydown = e => { const c = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(); if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); commitText(); if (tool !== 'select') setTool('select'); scroll.focus({ preventScroll: true }); } else if (c && 'biu'.includes(k)) { e.preventDefault(); e.stopPropagation(); prop(k, 't'); } else if (c && k === 's') commitText(); else e.stopPropagation(); };
  ta.onblur = () => setTimeout(() => { if (editing === E && document.hasFocus() && !document.activeElement?.closest?.('#tools,.pop,.dlg')) commitText(); }, 0); ta.focus({ preventScroll: true }); ta.select(); T.tab('obj'); };
const commitText = () => {
  const E = editing; if (!E) return; editing = null; const text = E.ta.value, n = pinCorner({ ...E.o, text }, E.pin), { id, ...f } = n, same = text === E.src && !E.touched; E.ta.onblur = null; E.ta.remove();
  let out = null; if (E.fresh) { if (E.fresh === 'cover' ? !same : text.trim()) { if (tool === 'text') setTool('select'); out = addObj(f, false); } } else if (!text.trim() && !n.cv) delObj(E.id); else out = same ? E.id : setObj(obj(E.id), f);
  if (!E.v.dead) drawObjs(E.v); if (out && tool === 'select') select(out, true); else backTab(); T.refresh(); };

/* ---------- Style de l'objet sélectionné ---------- */
const cs = () => editing?.o || (sel && obj(sel)) || null, is = (...t) => t.includes(cs()?.t);
const prop = (k, v) => { const o = cs(); if (!o) return; if (v === 't') v = o[k] ? undefined : true; const m = { color: { text: 'color', hl: 'hl', ul: 'ul', st: 'ul', ink: 'ink' }[o.t], font: 'font', size: 'size', stroke: 'stroke', fill: 'fill', sw: o.t === 'ink' ? 'iw' : 'sw' }[k]; if (m && (v != null || k === 'fill')) st[m] = v;
  if (editing) { editing.touched = true; editing.o = { ...editing.o, [k]: v }; if (k === 'al' && editing.o.nw && v) editing.o = { ...editing.o, w: box(editing.o).w, nw: undefined }; editing.fit(); editing.ta.focus({ preventScroll: true }); T.refresh(); return; } setObj(o, k === 'al' && o.nw && v ? { al: v, w: r2(box(o).w), nw: undefined } : { [k]: v }, 'p:' + k + o.id); };
const pasteFmt = o => { const f = {}; for (const k of ['font', 'size', 'color', 'b', 'i', 'u', 'al', 'stroke', 'fill', 'sw', 'op']) if (o.t === fmt.t ? k in fmt : k in o && fmt[k] != null) f[k] = fmt[k]; fmt = null; setObj(o, f); T.refresh(); };
const order = d => { const o = cs(), zs = objsOf(o.p).map(q => q.z); setObj(o, { z: d > 0 ? Math.max(0, ...zs) + 1 : Math.min(0, ...zs) - 1 }); };
const dupObj = () => { const o = cs(); if (!o || o.q || o.fix || editing) return; const { aid, vis, ...n } = o; addObj({ ...n, x: r2(o.x + 12), y: r2(o.y + 12) }); };
const place2 = o => { putObj = o; setTool('put'); };

/* ---------- Pages ---------- */
const targets = () => { const L = D.pages.filter(p => selP.has(p.k)).map(p => p.k); return L.length && (grids.size || L.length > 1) ? L : D.pages[cur] ? [D.pages[cur].k] : []; };
const setPages = (L, extra = []) => edit([...extra, ['d', 'pages', L]]);
const turnP = d => { const s = new Set(targets()); for (const k of s) dropThumb(k); setPages(D.pages.map(p => s.has(p.k) ? { ...p, r: (p.r + d + 360) % 360 } : p)); };
const delP = () => { const s = new Set(targets()); if (!s.size) return; if (s.size >= D.pages.length) return T.toast('Un PDF doit garder au moins une page.', true); select(null); setPages(D.pages.filter(p => !s.has(p.k)), [...s].flatMap(k => objsOf(k)).map(o => ['o', o.id, undefined])); T.toast(s.size > 1 ? s.size + ' pages supprimées' : 'Page supprimée'); };
const dupP = () => { const s = new Set(targets()), L = [], ch = []; let z = topZ(); for (const p of D.pages) { L.push(p); if (!s.has(p.k)) continue; const k = uid(); L.push({ ...p, k }); for (const o of objsOf(p.k)) { const id = 'o' + uid(); ch.push(['o', id, { ...o, id, p: k, z: z++ }]); } } setPages(L, ch); };
const moveP = to => { const s = new Set(targets()), f = (L, y) => L.filter(p => s.has(p.k) === y), L = [...f(D.pages.slice(0, to), false), ...f(D.pages, true), ...f(D.pages.slice(to), false)]; if (L.some((p, i) => p !== D.pages[i])) setPages(L); };
const stepP = d => { const k = targets(), L = k.map(k => pk.get(k)); moveP(d < 0 ? Math.max(0, L[0] - 1) : Math.min(D.pages.length, L[L.length - 1] + 2)); goTo(pk.get(k[0])); };
const insert = (L, at = cur + 1) => { if (!L.length) return; setPages([...D.pages.slice(0, at), ...L, ...D.pages.slice(at)]); goTo(at); sizes(); };
const blank = () => { const p = D.pages[cur], g = p ? flat(() => geo(p)) : { w: A4[0], h: A4[1] }; insert([{ k: uid(), s: null, r: 0, r0: 0, w: r2(g.w), h: r2(g.h) }]); };
const pageMenu = () => [{ label: 'Pivoter à droite', icon: 'rotate-cw', run: () => turnP(90) }, { label: 'Pivoter à gauche', icon: 'rotate-ccw', run: () => turnP(-90) }, { label: 'Dupliquer', icon: 'copy', run: dupP }, { label: 'Supprimer', icon: 'trash-2', key: 'Suppr', run: delP }, '-', { label: 'Insérer une page blanche', icon: 'file-plus', run: blank }, { label: 'Extraire…', icon: 'file-output', run: () => io().then(i => i.extract(targets())) }];
let org = null;
const organise = on => { if (on === !!org || !root) return; if (org) { org.g.end(); org.el.remove(); org = null; scroll.focus({ preventScroll: true }); } else { if (tool !== 'select') setTool('select'); const el = $e('div', { class: 'pd-org' }); root.append(el); org = { el, g: grid(el, true) }; org.g.box.focus(); } T.refresh(); };

/* ---------- Volet : vignettes, signets, annotations ; recherche ---------- */
let side = null, sideG = null, sideB = null;
const pane = which => { if (side === which) return T.pane(null); const b = $e('div', { class: 'pd-b' }), tabs = $e('div', { class: 'pd-tabs' }, [['thumbs', 'files', 'Vignettes'], ['tree', 'bookmark', 'Signets'], ['annots', 'message-square-text', 'Annotations']].map(([id, ic, n]) => $e('button', { type: 'button', title: n, 'aria-label': n, 'aria-pressed': String(id === which), html: T.icon(ic), onclick: () => { if (side !== id) pane(id); } })));
  T.pane({ thumbs: 'Pages', tree: 'Signets', annots: 'Annotations' }[which], $e('div', { class: 'pd-side' }, tabs, b), () => { side = null; sideG?.end(); sideG = null; T.refresh(); }); side = which; sideB = b; if (which === 'thumbs') sideG = grid(b); else io().then(i => i[which](b)); idle(); };
const annChanged = T.debounce(() => { if (side === 'annots' && D) io().then(i => i.annots(sideB)); }, 200);
const findPane = () => {
  const s = hasSel() ? selText().split('\n')[0].trim().slice(0, 80) : F.q, q = $e('input', { class: 'in', placeholder: 'Rechercher', 'aria-label': 'Rechercher', value: s || '' }), info = $e('span', { class: 'note', style: { flex: '1' } }), list = $e('div', { class: 'pd-list' }), btn = (ic, l, f) => $e('button', { type: 'button', class: 'c', title: l, 'aria-label': l, html: T.icon(ic), onclick: f });
  T.pane('Rechercher', $e('div', {}, q, $e('div', { class: 'row', style: { margin: '4px 0' } }, info, btn('chevron-up', 'Précédent (Maj+Entrée)', () => hit(F.at - 1)), btn('chevron-down', 'Suivant (Entrée)', () => hit(F.at + 1))), list), () => { F.ui = null; F.job++; F.hits = []; drawFinds(); }); let shown = '';
  F.ui = () => { const n = F.hits.length, key = n + '|' + F.at + F.q; info.textContent = !F.q.trim() ? '' : (n ? `${F.at + 1} sur ${n}` : F.run ? 'Recherche…' : 'Aucun résultat') + (F.run ? ` (page ${F.done} / ${D.pages.length})` : ''); if (key === shown) return; shown = key; const a = clamp(F.at - 12, 0, Math.max(0, n - 40)); list.replaceChildren(...F.hits.slice(a, a + 40).map((h, j) => { const p = D.pages[h.i], str = p && folded.get(p.s + '|' + p.i)?.r || ''; return $e('button', { type: 'button', class: a + j === F.at ? 'on' : null, onclick: () => hit(F.hits.indexOf(h)) }, $e('span', { class: 'note', text: 'p. ' + (h.i + 1) + '  ' }), str.slice(Math.max(0, h.a - 18), h.a), $e('b', { text: str.slice(h.a, h.b) }), str.slice(h.b, h.b + 36)); })); list.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); };
  const go = T.debounce(() => D && find(q.value), 180); q.oninput = go; q.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); if (F.q !== q.value) { go.cancel(); find(q.value); } else hit(F.at + (e.shiftKey ? -1 : 1)); } else if (e.key === 'Escape') { T.pane(null); app.focus(); } }; q.focus(); q.select(); if (s) find(s); };

/* ---------- Presse-papiers et échanges ---------- */
const mayCopy = () => { const s = D.pages[cur]?.s && S.get(D.pages[cur].s); if (s?.perm && !s.perm.includes(16)) { T.toast("L'auteur de ce PDF n'autorise pas la copie du contenu.", true); return false; } return true; };
const copyObj = o => { const { id, aid, vis, cv, ...pdf } = o; T.setClip(o.t === 'table' ? { kind: 'table', rows: o.rows, pdf } : { kind: 'text', text: o.text || '', pdf }); const m = o.t === 'img' && imgs.get(o.img); if (m) T.readDataUrl(m.blob).then(s => T.setClip({ kind: 'image', src: s, w: m.w, h: m.h, pdf })); return o.text || ' '; };
const doCopy = async () => { if (sel) { await T.copy({ text: copyObj(obj(sel)) }); return; } if (!hasSel() || !mayCopy()) return; const text = selText(); T.setClip({ kind: 'text', text }); if (!await T.copy({ text })) T.toast('Utilisez Ctrl+C'); };
const inField = e => !!e.target?.closest?.('input,textarea,select') || !!document.querySelector('.veil');
const onCopy = e => { if (!D || inField(e) || (!sel && !hasSel())) return; e.preventDefault(); let t; if (sel) { t = copyObj(obj(sel)); if (e.type === 'cut') delObj(sel); } else { if (!mayCopy()) return; T.setClip({ kind: 'text', text: t = selText() }); } e.clipboardData.setData('text/plain', t); };
const onPaste = async e => { if (!D || inField(e)) return; e.preventDefault(); const t = e.clipboardData.getData('text/plain'), f = [...e.clipboardData.files].find(f => /^image\//.test(f.type)), c = T.clip; if (f) return receive({ kind: 'image', ...await T.loadImage(f) }); if (c && (c.pdf || c.kind !== 'text') && (!t.trim() || t.trim() === (c.text || '').trim())) return paste(); if (t.trim()) receive({ kind: 'text', text: t }); };
const paste = async () => { const c = T.clip, q = c?.pdf; if (q && (!q.img || imgs.has(q.img))) return addObj({ ...q, p: D.pages[cur].k, x: r2(q.x + 12), y: r2(q.y + 12), ...q.q ? { q: q.q.map(r => [r[0] + 12, r[1] + 12, r[2], r[3]]) } : {} }); if (c) return receive(c); try { for (const i of await navigator.clipboard.read?.() || []) { const im = i.types.find(t => /^image\/(png|jpeg)/.test(t)); if (im) return receive({ kind: 'image', ...await T.loadImage(await i.getType(im)) }); if (i.types.includes('text/plain')) return receive({ kind: 'text', text: await (await i.getType('text/plain')).text() }); } } catch { } T.toast('Utilisez Ctrl+V'); };
const receive = async c => { await ready; if (!D || !c) return; if (editing) commitText(); organise(false); await (await io()).receive(c); };
const send = () => { const s = hasSel(), n = s ? 'Texte sélectionné' : 'Texte de la page', it = (label, icon, to, kind, x) => ({ label, icon, run: ioRun('send', to, kind), ...x }); return [it(n + ' vers Texte', 'file-text', 'texte', 'text'), it(n + ' vers Diapo', 'presentation', 'diapo', 'text'), it('Tableau sélectionné vers Calcul', 'table-2', 'calcul', 'table', { disabled: !s }), '-', it('Page en image vers Diapo', 'image', 'diapo', 'image'), it('Page en image vers Texte', 'image', 'texte', 'image')]; };

/* ---------- Clavier, molette et menu contextuel ---------- */
const key = e => {
  const eat = f => { e.preventDefault(); f(); }; if (inField(e)) { if (e.key === 'Escape') scroll.focus(); return; } const o = sel && obj(sel), N = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], mod = e.ctrlKey || e.altKey || e.metaKey;
  if (e.key === 'Escape') { fmt = null; if (tool !== 'select') eat(() => setTool('select')); else { select(null); clearSel(); } return; }
  if (o && !mod) { if (e.key === 'Delete' || e.key === 'Backspace') return eat(() => delObj(sel)); if (e.key === 'Enter' || e.key === 'F2') return eat(() => openObj(o)); if (N) return eat(() => { if (o.q || o.fix) return; const k = e.shiftKey ? 10 : 1, p = D.pages[pk.get(o.p)], [a, b] = inv(p, N[0] * k, N[1] * k), [c, d] = inv(p, 0, 0); setObj(o, { x: r2(o.x + a - c), y: r2(o.y + b - d) }, 'n:' + o.id); }); }
  if (mod) return; if (single()) { const top = scroll.scrollTop < 2, end = scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 2, k = e.key; if (k === 'ArrowRight' || (end && (k === 'PageDown' || k === ' ' || k === 'ArrowDown'))) return eat(() => goTo(cur + 1)); if (k === 'ArrowLeft' || (top && (k === 'PageUp' || k === 'ArrowUp'))) return eat(() => goTo(cur - 1)); if (k === 'Home') return eat(() => goTo(0)); if (k === 'End') return eat(() => goTo(1e9)); } };
const openObj = o => { if (o.t === 'text') openText(V.get(o.p), o); else if (o.t === 'stamp') io().then(i => i.stampDlg(o)); else if (o.t === 'note' || o.q) noteDlg(o.id); };
/* touch-action n'est pas suivi partout sur les éléments SVG : on retient nous-mêmes la page quand le doigt tient une poignée ou l'objet choisi. */
const hold = e => { if (e.cancelable && e.touches.length === 1 && e.target.dataset?.h) e.preventDefault(); };
const dbl = e => { if (T.tc && e.target.dataset?.h === 'move' && sel) { e.preventDefault(); return openObj(obj(sel)); } const g = e.target.closest('.o'), o = tool === 'select' && g && obj(g.dataset.id); if (o) { e.preventDefault(); openObj(o); } };
const ctx = e => { if (e.target.closest('input,textarea,select')) return; e.preventDefault(); const w = where(e), touch = e.pointerType === 'touch', g = e.target.closest('.o') || (e.target.dataset?.h === 'move' && docEl.querySelector(`.o[data-id="${CSS.escape(sel)}"]`)); if (!w) return; if (touch) { if (tool !== 'select' && tool !== 'hand') return; abort(); if (!g && !hasSel()) { const p = tpos(w); if (p && p.d < 6) wordAt(p); } } const at = { x: e.clientX, y: e.clientY }; if (tool !== 'select') setTool('select');
  if (g) { select(g.dataset.id); const o = obj(sel); if (o) T.menu(at, [['text', 'stamp'].includes(o.t) && { label: 'Modifier le texte', icon: 'pencil', key: 'Entrée', run: () => openObj(o) }, (o.t === 'note' || o.q) && { label: 'Commentaire…', icon: 'message-square', run: () => noteDlg(o.id) }, { label: 'Copier', icon: 'copy', key: 'Ctrl+C', run: doCopy }, !o.q && !o.fix && { label: 'Dupliquer', key: 'Ctrl+D', run: dupObj }, !o.fix && { label: 'Premier plan', icon: 'bring-to-front', run: () => order(1) }, !o.fix && { label: 'Arrière-plan', icon: 'send-to-back', run: () => order(-1) }, '-', { label: 'Supprimer', icon: 'trash-2', key: 'Suppr', run: () => delObj(sel) }]); return; }
  T.menu(at, [...hasSel() ? [{ label: 'Copier', icon: 'copy', key: 'Ctrl+C', run: doCopy }, { label: 'Surligner', icon: 'highlighter', run: () => mark('hl') }, { label: 'Souligner', icon: 'underline', run: () => mark('ul') }, { label: 'Barrer', icon: 'strikethrough', run: () => mark('st') }, '-'] : [], { label: 'Coller', icon: 'clipboard-paste', key: 'Ctrl+V', run: paste }, { label: 'Ajouter du texte ici', icon: 'type', run: () => openText(w.v, textAt(w.v, w.x, w.y), true) }, { label: 'Modifier cette ligne', icon: 'square-pen', run: () => io().then(i => i.editLine(w.v, w.x, w.y)) }, { label: 'Ajouter une note', icon: 'message-square', run: () => addNote(w.v, w.x, w.y) }, '-', { label: 'Pivoter la page', icon: 'rotate-cw', run: () => { selP.clear(); cur = w.v.i; turnP(90); } }]); };
const wheel = e => { if (e.ctrlKey) { e.preventDefault(); setZoom(app.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)); } };
const full = () => document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen?.().catch(() => T.toast('Plein écran indisponible.', true));
const setDark = () => { dark = !dark; root.classList.toggle('dark', dark); for (const v of V.values()) v.done = ''; update(); T.refresh(); };

/* ---------- Ruban ---------- */
const B = (icon, tip, run, x = {}) => ({ icon, tip, run, ...x }), TB = (id, icon, tip, x) => B(icon, tip, () => setTool(tool === id ? 'select' : id), { active: () => tool === id, ...x }), one = () => !D || D.pages.length < 2;
const lab = label => ({ label, text: true }), M = (label, icon, items, tip = label) => ({ t: 'menu', icon, label, text: true, tip, items });
const shapesPanel = close => $e('div', {}, $e('div', { class: 'menu row' }, [['minus', 'Trait', 'line'], ['arrow-up-right', 'Flèche', 'arrow']].map(([ic, l, t]) => $e('button', { type: 'button', html: T.icon(ic) + `<span>${l}</span>`, onclick: () => { close(); setTool(t); } }))), T.shapesEl(id => setTool(id === 'line' ? 'line' : 'shape:' + id)));
const stamp = (text, color) => { const L = text.split('\n'), w = clamp(Math.max(...L.map(s => tw({ font: 'Arial', b: true, size: 21 }, s))) + 28, 60, 400); return { t: 'stamp', text, color, x: 0, y: 0, w: r2(w), h: 34 * Math.max(1, L.length * .8) }; };
const stamps = () => { const j = new Date().toLocaleDateString('fr-FR'); return [...[['APPROUVÉ', '#2E7D32', 'Approuvé'], ['BROUILLON', '#8A5A00', 'Brouillon'], ['CONFIDENTIEL', '#B3202A', 'Confidentiel'], ['PAYÉ', '#2E5FA3', 'Payé'], ['URGENT', '#B3202A', 'Urgent'], ['COPIE', '#3C4744', 'Copie'], ['REÇU LE\n' + j, '#2E5FA3', 'Reçu le ' + j]].map(([t, c, l]) => ({ label: l, style: 'color:' + c + ';font-weight:600', run: () => place2(stamp(t, c)) })), '-', { label: 'Personnalisé…', icon: 'pencil', run: ioRun('stampDlg') }]; };
const sigs = []; /* signatures de la séance : jamais enregistrées ailleurs que dans le document */
const redacts = () => Object.values(D.o).filter(o => o.t === 'redact');
const redactItems = () => [{ label: 'Marquer des zones', icon: 'square-dashed', run: () => setTool('redact') }, { label: 'Marquer le texte sélectionné', disabled: !hasSel(), run: () => { const ch = []; for (const s of selParts()) redactRects(s.k, rects(s), ch); clearSel(); edit(ch); } }, { label: 'Marquer tous les résultats de recherche', disabled: !F.hits.length, run: async () => { const ch = []; for (const h of [...F.hits]) redactRects(h.k, rects(span(await getText(h.k), h.a, h.b)), ch); edit(ch); } }, '-', { label: 'Appliquer le caviardage…', icon: 'check', disabled: !redacts().length, run: ioRun('redact') }];
const HL = [['Jaune', '#FFE14D'], ['Vert', '#8EE08A'], ['Bleu', '#8CC8FF'], ['Rose', '#FFA6C9'], ['Orange', '#FFBE66']];
const ribbon = [
  { id: 'accueil', label: 'Accueil', groups: [
    { label: 'Presse-papiers', controls: [B('clipboard-paste', 'Coller', () => paste(), { key: 'Ctrl+V' }), B('scissors', 'Couper', async () => { const s = sel; await doCopy(); delObj(s); }, { key: 'Ctrl+X', disabled: () => !sel }), B('copy', 'Copier', () => doCopy(), { key: 'Ctrl+C', disabled: () => !sel && !hasSel() }), B('paintbrush', 'Reproduire la mise en forme', () => { fmt = fmt ? null : cs(); T.refresh(); }, { active: () => !!fmt, disabled: () => !sel && !fmt })] },
    { label: 'Navigation', controls: [B('files', 'Vignettes', () => pane('thumbs'), { active: () => side === 'thumbs' }), B('chevron-up', 'Page précédente', () => goTo(cur - 1), { disabled: () => cur <= 0 }), { t: 'num', tip: 'Page', width: 42, value: () => cur + 1, min: 1, run: n => goTo(n - 1) }, B('chevron-down', 'Page suivante', () => goTo(cur + 1), { disabled: () => !D || cur >= D.pages.length - 1 })] },
    { label: 'Zoom', controls: [B('move-horizontal', 'Ajuster à la largeur', () => setZoom(1, 'w'), { key: 'Ctrl+0', active: () => fit === 'w' }), B('file', 'Page entière', () => setZoom(1, 'p'), { active: () => fit === 'p' })] },
    { label: 'Outils', controls: [B('mouse-pointer-2', 'Sélection', () => setTool('select'), { active: () => tool === 'select' }), TB('hand', 'hand', 'Main')] },
    { label: 'Annoter', controls: [{ t: 'split', icon: 'highlighter', tip: 'Surligner', key: 'Ctrl+Maj+H', run: () => markTool('hl'), active: () => tool === 'hl', items: () => HL.map(([l, c]) => ({ label: l, checked: st.hl === c, html: `<i style="width:14px;height:14px;background:${c};flex:none"></i>`, run: () => { st.hl = c; markTool('hl'); } })) }, B('underline', 'Souligner', () => markTool('ul'), { active: () => tool === 'ul' }), B('strikethrough', 'Barrer', () => markTool('st'), { active: () => tool === 'st' }), TB('note', 'message-square', 'Note'), TB('ink', 'pen-line', 'Dessin à main levée')] },
    { label: 'Texte', controls: [TB('text', 'type', 'Ajouter du texte', lab('Texte')), TB('edit', 'square-pen', 'Modifier un texte existant : recouvre la ligne et la réécrit', lab('Modifier'))] },
    { label: 'Recherche', controls: [B('search', 'Rechercher', () => findPane(), { key: 'Ctrl+F' })] }] },
  { id: 'insertion', label: 'Insertion', groups: [
    { label: 'Contenu', controls: [TB('text', 'type', 'Texte'), B('image', 'Image', async () => { const i = await T.pickImage(); if (i) receive({ kind: 'image', ...i }); }), { t: 'panel', icon: 'shapes', tip: 'Formes, traits et flèches', render: shapesPanel, active: () => /^(shape|line|arrow)/.test(tool) }, TB('ink', 'pen-line', 'Dessin à main levée'), TB('note', 'message-square', 'Note')] },
    { label: 'Validation', controls: [{ t: 'split', icon: 'signature', ...lab('Signature'), tip: 'Signature', run: ioRun('signDlg'), items: () => [...sigs.map((o, i) => ({ label: 'Signature ' + (i + 1), icon: 'signature', run: () => place2(o) })), { label: 'Nouvelle signature…', icon: 'plus', run: ioRun('signDlg') }] }, M('Tampon', 'stamp', stamps)] },
    { label: 'Masquer', controls: [TB('white', 'eraser', "Masque : cache à l'écran, mais le contenu reste dans le fichier", lab('Masquer')), { t: 'split', icon: 'square-dashed', ...lab('Caviarder'), tip: 'Caviarder : retire vraiment le contenu du fichier', active: () => tool === 'redact', run: () => { if (tool !== 'redact') return setTool('redact'); setTool('select'); if (redacts().length) io().then(i => i.redact()); }, items: redactItems }] },
    { label: 'Échanges', controls: [M('Envoyer', 'send', send, 'Envoyer vers un autre outil')] }] },
  { id: 'pages', label: 'Pages', groups: [
    { label: 'Vue', controls: [B('layout-grid', 'Organiser : déplacer les pages à la souris', () => organise(!org), { ...lab('Organiser'), active: () => !!org })] },
    { label: 'Insérer', controls: [M('Insérer', 'file-plus', () => [{ label: 'Page blanche', icon: 'file-plus', run: blank }, { label: "Pages d'un autre PDF…", icon: 'file-input', run: ioRun('insPdf') }, { label: 'Images en pages…', icon: 'image', run: ioRun('imgPages') }, { label: 'Numériser un document…', icon: 'scan-line', run: () => T.scan() }], 'Insérer des pages')] },
    { label: 'Numériser', controls: [B('scan-line', 'Numériser un document avec une photo', () => T.scan(), lab('Numériser'))] },
    { label: 'Modifier', controls: [B('rotate-ccw', 'Pivoter à gauche', () => turnP(-90)), B('rotate-cw', 'Pivoter à droite', () => turnP(90)), B('copy', 'Dupliquer la page', () => dupP()), B('trash-2', 'Supprimer la page', () => delP(), { disabled: one }), B('arrow-up', 'Monter la page', () => stepP(-1), { disabled: one }), B('arrow-down', 'Descendre la page', () => stepP(1), { disabled: one }), { t: 'split', icon: 'crop', tip: 'Recadrer', active: () => tool === 'crop', run: () => setTool('crop'), items: () => [{ label: 'Tracer la zone à garder', icon: 'crop', run: () => setTool('crop') }, { label: 'Annuler le recadrage', disabled: !D.pages.some(p => p.c), run: () => setPages(D.pages.map(p => p.c ? { ...p, c: undefined } : p)) }] }] },
    { label: 'Assembler', controls: [B('combine', 'Fusionner des PDF', ioRun('merge'), lab('Fusionner')), M('Extraire', 'file-output', () => [{ label: 'Extraire des pages…', icon: 'file-output', run: () => io().then(i => i.extract(targets())) }, { label: 'Diviser en plusieurs fichiers…', icon: 'square-split-vertical', disabled: one(), run: ioRun('split') }], 'Extraire ou diviser')] },
    { label: 'Habillage', controls: [B('hash', 'Numéros, en-tête et pied de page', ioRun('hfDlg'), { active: () => !!D?.m.hf }), B('droplets', 'Filigrane', ioRun('wmDlg'), { active: () => !!D?.m.wm })] }] },
  { id: 'obj', get label() { const t = cs()?.t; return ['shape', 'line', 'ink'].includes(t) ? 'Forme' : KIND[t] || 'Objet'; }, when: () => !!cs(), groups: [
    { label: 'Police', when: () => is('text'), controls: [{ t: 'select', tip: 'Police', width: 128, options: () => Object.keys(FONTS), value: () => cs()?.font, run: v => prop('font', v) }, { t: 'num', tip: 'Taille', width: 50, min: 4, max: 300, options: () => T.fontSizes, value: () => cs()?.size, run: v => prop('size', v) }, B('bold', 'Gras', () => prop('b', 't'), { key: 'Ctrl+B', active: () => !!cs()?.b }), B('italic', 'Italique', () => prop('i', 't'), { key: 'Ctrl+I', active: () => !!cs()?.i }), B('underline', 'Souligné', () => prop('u', 't'), { key: 'Ctrl+U', active: () => !!cs()?.u }), { t: 'color', icon: 'baseline', tip: 'Couleur du texte', value: () => cs()?.color, run: v => prop('color', v) }, { t: 'color', icon: 'paint-bucket', tip: 'Fond', none: 'Aucun fond', value: () => cs()?.bg, run: v => prop('bg', v || undefined) }] },
    { label: 'Alignement', when: () => is('text'), controls: [['left', 'Aligner à gauche'], ['center', 'Centrer'], ['right', 'Aligner à droite']].map(([v, l]) => B('align-' + v, l, () => prop('al', v === 'left' ? undefined : v), { active: () => (cs()?.al || 'left') === v })) },
    { label: 'Couleur', when: () => is('hl', 'ul', 'st', 'ink', 'note', 'stamp'), controls: [{ t: 'color', icon: 'palette', tip: 'Couleur', value: () => cs()?.color, run: v => v && prop('color', v) }] },
    { label: 'Commentaire', when: () => is('hl', 'ul', 'st', 'note'), controls: [B('message-square', 'Commentaire', () => noteDlg(sel), lab('Commentaire'))] },
    { label: 'Trait et fond', when: () => is('shape', 'line', 'white'), controls: [{ t: 'color', icon: 'paint-bucket', tip: 'Remplissage', none: 'Aucun remplissage', value: () => cs()?.fill, run: v => prop('fill', v), disabled: () => is('line') }, { t: 'color', icon: 'pen-line', tip: 'Contour', none: 'Aucun contour', value: () => cs()?.stroke, run: v => prop('stroke', v), disabled: () => is('white') }] },
    { label: 'Épaisseur', when: () => is('shape', 'line', 'ink'), controls: [{ t: 'num', tip: 'Épaisseur du trait', width: 74, unit: ' pt', min: .25, max: 30, options: () => [.5, 1, 1.5, 2, 3, 4, 6, 10], value: () => cs()?.sw, run: v => prop('sw', v) }] },
    { label: 'Opacité', when: () => is('shape', 'line', 'img'), controls: [{ t: 'num', tip: 'Opacité', width: 78, unit: ' %', min: 5, max: 100, options: () => [100, 75, 50, 25, 10], value: () => Math.round((cs()?.op ?? 1) * 100), run: v => prop('op', v >= 100 ? undefined : v / 100) }] },
    { label: 'Disposition', controls: [B('rotate-cw', 'Pivoter de 90°', () => setObj(cs(), { rot: ((cs().rot || 0) + 90) % 360 || undefined }), { disabled: () => !!editing || !is('text', 'img', 'shape', 'stamp', 'table') }), B('bring-to-front', 'Premier plan', () => order(1), { disabled: () => !!editing || is('foreign') }), B('send-to-back', 'Arrière-plan', () => order(-1), { disabled: () => !!editing || is('foreign') }), B('copy', 'Dupliquer', dupObj, { key: 'Ctrl+D', disabled: () => !!editing || !!cs()?.q || is('foreign') }), B('trash-2', 'Supprimer', () => { if (editing) { editing.ta.value = ''; if (editing.fresh) editing.fresh = true; editing.o = { ...editing.o, cv: undefined }; commitText(); } else delObj(sel); }, { key: 'Suppr' })] }] },
  { id: 'affichage', label: 'Affichage', groups: [
    { label: 'Défilement', controls: [B('scroll-text', 'Défilement continu', () => { mode = 'cont'; relayout(false); goTo(cur); }, { active: () => mode === 'cont' }), B('book-open', 'Page par page', () => { mode = 'page'; relayout(false); scroll.scrollTop = 0; }, { active: () => mode === 'page' })] },
    { label: 'Zoom', controls: [B('move-horizontal', 'Ajuster à la largeur', () => setZoom(1, 'w'), { ...lab('Largeur'), active: () => fit === 'w' }), B('file', 'Page entière', () => setZoom(1, 'p'), { ...lab('Page'), active: () => fit === 'p' }), B('rotate-cw', "Pivoter l'affichage (le fichier ne change pas)", () => { vrot = (vrot + 90) % 360; relayout(); for (const v of V.values()) drawObjs(v); }, { active: () => vrot > 0 })] },
    { label: 'Volet', controls: [B('files', 'Vignettes', () => pane('thumbs'), { active: () => side === 'thumbs' }), B('bookmark', 'Signets', () => pane('tree'), { active: () => side === 'tree' }), B('message-square-text', 'Annotations', () => pane('annots'), { active: () => side === 'annots' })] },
    { label: 'Lecture', controls: [B('moon', 'Couleurs inversées', setDark, { ...lab('Sombre'), active: () => dark }), B('maximize', 'Plein écran', full, lab('Plein écran'))] },
    { label: 'Document', controls: [B('info', 'Propriétés du document', ioRun('metaDlg'), lab('Propriétés'))] }] }];

/* ---------- Application ---------- */
const empty = () => ({ v: 1, srcs: [], pages: [], o: {}, f: {}, x: {}, m: {}, imgs: [] });
const onResize = T.debounce(() => scroll && relayout(), 120), LIS = [[window, 'pointermove', move], [window, 'pointerup', up], [window, 'pointercancel', abort], [window, 'resize', onResize], [document, 'copy', onCopy], [document, 'cut', onCopy], [document, 'paste', onPaste]];
const app = {
  id: 'pdf', root: null, zoom: 1, ribbon,
  formats: [{ ext: 'pdf', label: 'Document PDF', mime: 'application/pdf' }, { ext: 'txt', label: 'Texte extrait', mime: 'text/plain' }, { ext: 'png', label: 'Page courante en image', mime: 'image/png' }],
  setZoom: z => setZoom(z), fit: () => setZoom(1, 'w'),
  shortcuts: [['Ctrl+F', 'Rechercher', findPane], ['Ctrl+G', 'Aller à la page', askPage], ['Ctrl+0', 'Ajuster à la largeur', () => setZoom(1, 'w')], ['Ctrl+Maj+H', 'Surligner', () => markTool('hl')], ['Ctrl+D', "Dupliquer l'objet", dupObj], ['Ctrl+A', 'Sélectionner le texte de la page', async () => { const v = V.get(D.pages[cur]?.k); if (!v) return; if (!v.txt) await textLayer(v); const L = v.txt?.items; if (L?.length) { select(null); setSel({ k: v.k, n: 0, o: 0 }, { k: v.k, n: L.length - 1, o: L[L.length - 1].s.length }); T.refresh(); } }], ['Ctrl+B', 'Gras', () => is('text') && prop('b', 't')], ['Ctrl+I', 'Italique', () => is('text') && prop('i', 't')], ['Ctrl+U', 'Souligné', () => is('text') && prop('u', 't')], ['Suppr', "Supprimer l'objet ou les pages choisies"], ['Échap', "Quitter l'outil"], ['Ctrl+molette', 'Zoom']].map(([keys, label, run]) => ({ keys, label, run })),
  mount(r) {
    root = r; alive++; busy = false; docEl = $e('div', { class: 'pd-doc' }); scroll = $e('div', { class: 'pd-scroll', tabindex: '0', 'aria-label': 'Document PDF' }, docEl); r.append(scroll);
    for (const [n, f, o] of [['scroll', update, { passive: true }], ['pointerdown', down], ['mousedown', noNative], ['dblclick', dbl], ['contextmenu', ctx], ['touchstart', hold, { passive: false }], ['keydown', key], ['wheel', wheel, { passive: false }]]) scroll.addEventListener(n, f, o); for (const [t, n, f] of LIS) t.addEventListener(n, f);
  },
  unmount() {
    editing = null; organise(false); alive++; sizeJob++; F.job++; Object.assign(F, { ui: null, hits: [], q: '' }); for (const d of [onResize, annChanged]) d.cancel(); clearTimeout(later); clearTimeout(idleT); cancelAnimationFrame(raf); raf = 0; for (const [t, n, f] of LIS) t.removeEventListener(n, f); if (document.fullscreenElement) document.exitFullscreen().catch(() => { });
    for (const v of [...V.values()]) drop(v); for (const k of [...thumbs.keys()]) dropThumb(k); grids.clear(); for (const s of S.values()) s.task?.destroy().catch(() => { }); const w = wk; if (w) setTimeout(() => w.terminate(), 50); wk = bootP = null; for (const m of imgs.values()) URL.revokeObjectURL(m.url); if (mctx) mctx.canvas.width = 0; mctx = mfont = null;
    S = new Map(); imgs = new Map(); pk = new Map(); byP = new Map(); texts.clear(); folded.clear(); annC.clear(); tops = []; U = []; R = []; selP = new Set(); D = scroll = docEl = root = sel = selT = drag = fmt = side = sideG = sideB = lastInk = prevTab = null; tool = 'select'; vrot = cur = 0; dark = false; mode = 'cont'; fit = 'w'; ready = Promise.resolve();
  },
  newDoc: tpl => ({ ...empty(), pages: [{ k: uid(), s: null, r: 0, r0: 0, w: A4[0], h: A4[1] }], tpl }),
  /* Contrôle rapide seulement : l'ouverture se fait dans load(), quand l'identifiant du document est connu. */
  async importFile(file) { const h = new Uint8Array(await file.slice(0, 1024).arrayBuffer()); if (!String.fromCharCode(...h).includes('%PDF')) throw new Error('Pas un PDF'); return { ...empty(), file }; },
  load(data) {
    const { file, tpl, view, ...d } = data, me = alive, id = T.shell.doc.id, wait = $e('p', { class: 'pd-wait', text: 'Ouverture du document…' }); D = { ...empty(), ...d }; app.zoom = view?.zoom || 1; fit = view ? view.fit : 'w'; mode = view?.mode || 'cont'; for (const s of D.srcs) S.set(s.id, { id: s.id, name: s.name }); for (const o of Object.values(D.o)) { if (!byP.has(o.p)) byP.set(o.p, new Set()); byP.get(o.p).add(o.id); }
    if (file || D.srcs.length) scroll.append(wait);
    ready = (async () => { try {
      for (const i of D.imgs) { const b = await T.store.getFile(id, i.id); if (me !== alive) return; if (b) imgs.set(i.id, { ...i, blob: b, url: URL.createObjectURL(b) }); }
      if (file) D.pages = await importPdf(file); else if (D.srcs.length) { const s = D.pages.find(p => p.s)?.s || D.srcs[0].id, doc = await src(s); if (!D.pages.length) D.pages = pagesOf(s, doc.numPages, await doc.getPage(1)); }
      if (me !== alive) return; wait.remove(); cur = clamp(view?.i || 0, 0, D.pages.length - 1); relayout(false); if (cur) goTo(cur); status(); sizes(); const a = app.after; app.after = null; if (tpl || a) { const i = await io(); if (tpl) i.start(tpl); else i[a](); }
    } catch (e) { if (me !== alive) return; console.warn(e); wait.remove(); T.toast(/mot de passe|password/i.test(e?.message + e?.name) ? 'Ouverture annulée : ce PDF est protégé par un mot de passe.' : e?.message === 'source' ? "Le fichier d'origine n'est plus dans ce navigateur. Rouvrez-le depuis le disque." : "Ce PDF n'a pas pu être lu. Il est peut-être endommagé.", true); T.shell.dirty = false; if (file) await T.store.del(id); await T.home(); } })();
  },
  serialize: () => ({ ...D, view: { i: cur, zoom: app.zoom, fit, mode } }),
  async exportAs(ext) {
    if (editing) commitText(); await ready; if (ext === 'pdf') return (await io()).build();
    if (ext === 'png') { const c = await pageCanvas(D.pages[cur].k, 2), b = await new Promise(r => c.toBlob(r, 'image/png')); free(c); return b; }
    const L = []; for (const p of D.pages) { const had = texts.has(p.k); L.push([(await getText(p.k)).str, ...objsOf(p.k).filter(o => ['text', 'note', 'stamp'].includes(o.t) && o.text).map(o => o.text)].filter(Boolean).join('\n')); if (!had) texts.delete(p.k); } return new Blob(['\ufeff' + L.join('\n\n').replace(/\r?\n/g, '\r\n')], { type: 'text/plain' });
  },
  abort, undo, redo, canUndo: () => !!U.length || !!editing, canRedo: () => !!R.length, focus: () => (org ? org.g.box : scroll)?.focus({ preventScroll: true }), resize: () => { if (scroll) relayout(); drawThumbs(); }, receive, print: ioRun('print'),
  /* Pages issues de la numérisation : [{blob, w, h (pixels), pw, ph (points)}]. L'image est le fond de la page. */
  async addScans(L) { await ready; const { fresh } = await io(), neuf = fresh(), P = []; for (const i of L) { const bg = await addImg(i.blob, i.w, i.h); P.push({ k: uid(), s: null, r: 0, r0: 0, w: r2(i.pw), h: r2(i.ph), bg }); } if (!P.length || !D) return; const at = neuf ? 0 : cur + 1; setPages(neuf ? P : [...D.pages.slice(0, at), ...P, ...D.pages.slice(at)]); goTo(at); T.toast(P.length > 1 ? P.length + ' pages numérisées' : 'Page numérisée'); },
  fileItems: () => [{ label: 'Propriétés du document…', icon: 'info', run: ioRun('metaDlg') }, { label: 'Fusionner des PDF…', icon: 'combine', run: ioRun('merge') }, '-'],
  /* Accès interne pour js/pdf-io.js */
  $: { get D() { return D; }, get S() { return S; }, get V() { return V; }, get imgs() { return imgs; }, get pk() { return pk; }, get cur() { return cur; }, get alive() { return alive; }, get root() { return root; }, get dark() { return dark; }, get sel() { return sel; }, get scale() { return scale; }, get editing() { return editing; },
    st, sigs, src, page, annots, adopt, isField, hexC, fval, prims, box, lay, corner, deco, objsOf, obj, geo, flat, crop, fwd, inv, tw, r2, rotp, clamp, uid, BL, KIND, params, openTask, edit, addObj, setObj, select, setPages, insert, importPdf, addImg, imgEl, pageCanvas, place2, stamp, targets, redacts, redactRects, setTool, sizes, free, blank, goTo, topZ, getText, nearest, local, hasSel, selText, selParts, mayCopy, newText, openText, noteDlg, okUrl, openUrl, goDest, foreignOf },
};
T.register(app);
}
