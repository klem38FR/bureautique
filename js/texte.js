/* Bureautique - Texte : traitement de texte.
   Modèle : le DOM est le document. Blocs de premier niveau = <p class="style">, <table>, <div data-o="toc">.
   Dans un paragraphe : texte, <span style> non imbriqués, <a>, <sup>/<sub>, objets (img, [data-o]). Un saut de ligne est un "\n".
   Toute opération autre que la frappe simple passe par une liste de « runs » {t|o, f:format, a:lien}, puis fill(). */
{
const $e = T.el, MM = 96 / 25.4, GAP = 14, NB = '\u00a0', CM = 72 / 2.54;
const PAGES = { A4: [210, 297], A5: [148, 210], Lettre: [215.9, 279.4], 'Légal': [215.9, 355.6], A3: [297, 420] };
const MARGES = [['Normales', 25, 25, 25, 25], ['Étroites', 12.7, 12.7, 12.7, 12.7], ['Moyennes', 25.4, 25.4, 19, 19], ['Larges', 25.4, 25.4, 50.8, 50.8]];
const LANGS = { fr: 'Français', en: 'Anglais', es: 'Espagnol', de: 'Allemand', it: 'Italien' };
const defMeta = () => ({ page: { fmt: 'A4', w: 210, h: 297, mt: 25, mb: 25, ml: 25, mr: 25, cols: 1 }, theme: 'trame', styles: {}, hf: { h: ['', '', ''], f: ['', '', ''], first: false, h1: ['', '', ''], f1: ['', '', ''] }, notes: {}, com: {}, lang: 'fr', spell: true, auto: true, hnum: false });

/* ---------- Styles de paragraphe ---------- */
/* Caractère : font size color b i u ; paragraphe (points) : al li ri fi sb sa lh bg bd{t,r,b,l,c,w}. Les couleurs dk2, a1… et les polices head/body suivent le thème. */
const STY = {
  normal: { n: 'Normal', font: 'body', size: 11, color: 'dk1', lh: 1.1, sb: 0, sa: 8 },
  title: { n: 'Titre', font: 'head', size: 28, color: 'dk2', b: true, sa: 4, lh: 1 },
  subtitle: { n: 'Sous-titre', font: 'head', size: 14, color: 'a1', sa: 16 },
  h1: { n: 'Titre 1', font: 'head', size: 18, color: 'dk2', b: true, sb: 18, sa: 6, lh: 1 },
  h2: { n: 'Titre 2', font: 'head', size: 14, color: 'a1', b: true, sb: 14, sa: 4, lh: 1 },
  h3: { n: 'Titre 3', font: 'head', size: 12, color: 'dk2', b: true, sb: 10, sa: 3, lh: 1 },
  h4: { n: 'Titre 4', font: 'head', size: 11, color: 'a1', b: true, i: true, sb: 8, sa: 2, lh: 1 },
  quote: { n: 'Citation', i: true, li: 18, ri: 18, sb: 4, sa: 10, bd: { l: 1, c: 'a1', w: 2.25 } },
  code: { n: 'Code', font: 'Consolas', size: 9.5, lh: 1, sa: 0, bg: 'lt2' },
  caption: { n: 'Légende', size: 9, i: true, color: 'a1', sa: 12 },
};
const HEADS = ['h1', 'h2', 'h3', 'h4'], NUMS = 'nprma';
let M = defMeta(), resC = {};
const themeCols = id => { const c = { ...T.theme(id || M.theme).colors }; if (T.isDark(c.lt1)) Object.assign(c, { dk1: c.lt1, lt1: 'FFFFFF', dk2: c.lt2, lt2: 'EEF0FA', a1: T.hex(T.mix(c.a1, '#000000', .35)), a2: T.hex(T.mix(c.a2, '#000000', .25)) }); return c; };
const col = (c, m = M) => { if (!c) return null; const t = themeCols(m.theme)[c]; return '#' + (t || T.hex(c) || '000000'); };
const fnt = (f, m = M) => f === 'head' || f === 'body' ? T.theme(m.theme).fonts[f] : f;
/* Définition complète d'un style (héritage : Normal). */
const rawStyle = (id, m = M) => { const n = { ...STY.normal, ...m.styles.normal }; return id === 'normal' || !STY[id] ? n : { ...n, ...STY[id], ...m.styles[id] }; };
const resolve = (id, m) => { const s = { ...rawStyle(id, m) }; s.color = col(s.color, m); s.font = fnt(s.font, m); s.bg = s.bg && col(s.bg, m); s.bd = s.bd && { ...s.bd, c: col(s.bd.c || 'dk1', m) }; return s; };
const RS = id => resC[id || 'normal'] || (resC[id || 'normal'] = resolve(id || 'normal'));

/* ---------- Format de caractère <-> CSS ---------- */
const fCss = f => {
  let s = '';
  if (f.font) s += 'font-family:' + T.fontCss(f.font) + ';'; if (f.size) s += `font-size:${f.size}pt;`; if (f.b != null) s += `font-weight:${f.b ? 700 : 400};`; if (f.i != null) s += `font-style:${f.i ? 'italic' : 'normal'};`;
  if (f.u != null || f.s != null) s += 'text-decoration:' + (((f.u ? 'underline ' : '') + (f.s ? 'line-through' : '')).trim() || 'none') + ';';
  if (f.color) s += `color:${f.color};`; if (f.hl) s += `background-color:${f.hl};`; if (f.caps) s += f.caps === 'all' ? 'text-transform:uppercase;' : 'font-variant:small-caps;';
  return s;
};
const px2pt = v => { const n = parseFloat(v); return !isFinite(n) ? null : Math.round((/px$/.test(v) ? n * .75 : /cm$/.test(v) ? n * CM : /mm$/.test(v) ? n * CM / 10 : /in$/.test(v) ? n * 72 : n) * 100) / 100; };
let fC = new Map(), cx2;
/* Accepte aussi les noms de couleur CSS (« red »). */
const hexC = v => { if (!v) return null; const h = T.hex(v); if (h || !/^[a-z]{3,}$/i.test(v) || v === 'transparent') return h; cx2 = cx2 || $e('canvas').getContext('2d'); cx2.fillStyle = '#000'; cx2.fillStyle = v; return T.hex(cx2.fillStyle); };
const cssF = (e, base) => {
  const k = e.getAttribute('style') || '', c = e.getAttribute('data-c'); if (!k && !c) return base; let f = fC.get(k);
  if (!f) { const s = e.style, d = s.textDecorationLine || s.textDecoration; f = {}; const fw = s.fontWeight, z = s.fontSize, w = hexC(s.color), h = hexC(s.backgroundColor);
    if (s.fontFamily) f.font = T.fontName(s.fontFamily); if (/\d(pt|px)$/.test(z)) f.size = Math.round(px2pt(z) * 2) / 2; if (fw) f.b = /bold|[6-9]00/.test(fw); if (s.fontStyle) f.i = /ital|obl/.test(s.fontStyle);
    if (d) { f.u = /underline/.test(d); f.s = /through/.test(d); } if (w) f.color = '#' + w; if (h) f.hl = '#' + h; if (/super|sub/.test(s.verticalAlign)) f.va = s.verticalAlign === 'sub' ? 'sub' : 'super'; if (s.textTransform === 'uppercase') f.caps = 'all'; if (/small/.test(s.fontVariant)) f.caps = 'small';
    if (fC.size > 800) fC = new Map(); fC.set(k, f); }
  return c ? { ...base, ...f, c } : base === F0 ? f : { ...base, ...f };
};
const F0 = {}, TAGF = { B: { b: true }, STRONG: { b: true }, I: { i: true }, EM: { i: true }, U: { u: true }, S: { s: true }, STRIKE: { s: true }, DEL: { s: true }, SUP: { va: 'super' }, SUB: { va: 'sub' }, MARK: { hl: '#FFFF00' }, CODE: { font: 'Consolas' } };
const same = (a, b) => a === b || (a.c === b.c && a.va === b.va && fCss(a) === fCss(b));

/* ---------- Format de paragraphe <-> CSS ---------- */
/* Espace entre deux éléments d'une même liste (points). */
const LSA = 3;
const n2 = v => Math.round(v * 100) / 100, SIDE = { t: 'top', r: 'right', b: 'bottom', l: 'left' };
const pCss = o => {
  let s = ''; const bx = o.bd && (o.bd.l || o.bd.r), pad = bx ? 6 : 0;
  if (o.al) s += `text-align:${o.al};`; if (o.li != null || bx) s += `padding-left:${n2((o.li || 0) + pad)}pt;`; if (o.ri != null || bx) s += `padding-right:${n2((o.ri || 0) + pad)}pt;`; if (o.fi != null) s += `text-indent:${n2(o.fi)}pt;`;
  if (o.sb != null) s += `padding-top:${n2(o.sb)}pt;`; if (o.sa != null) s += `margin-bottom:${n2(o.sa)}pt;`; if (o.lh != null) s += `line-height:${n2(o.lh * 1.2)};`;
  if (o.bg) s += `background-color:${o.bg};box-shadow:-5px 0 ${o.bg},5px 0 ${o.bg};`;
  if (o.bd) { for (const k in SIDE) if (o.bd[k]) s += `border-${SIDE[k]}:${o.bd.w || .75}pt solid ${o.bd.c || '#000000'};`; if (bx) s += 'margin-left:-6pt;margin-right:-6pt;'; }
  return s;
};
let pC = new Map();
/* Attributs directs d'un paragraphe (hors style). */
const ppOf = p => {
  const k = strip(p.getAttribute('style') || ''); if (!k) return {}; let o = pC.get(k); if (o) return o; o = {}; const s = p.style, bx = parseFloat(s.marginLeft) === -6 ? 6 : 0;
  if (/^(left|center|right|justify)$/.test(s.textAlign)) o.al = s.textAlign; const g = (n, v, d = 0) => { if (v) { const x = px2pt(v); if (x != null) o[n] = n2(x - d); } };
  g('li', s.paddingLeft, bx); g('ri', s.paddingRight, bx); g('fi', s.textIndent); g('sb', s.paddingTop); g('sa', s.marginBottom); if (bx && !o.li) delete o.li; if (bx && !o.ri) delete o.ri;
  if (s.lineHeight && !isNaN(s.lineHeight)) o.lh = n2(s.lineHeight / 1.2); if (T.hex(s.backgroundColor)) o.bg = '#' + T.hex(s.backgroundColor);
  for (const q in SIDE) { const w = s.getPropertyValue(`border-${SIDE[q]}-style`); if (w && w !== 'none') { o.bd = o.bd || {}; o.bd[q] = 1; o.bd.c = '#' + (T.hex(s.getPropertyValue(`border-${SIDE[q]}-color`)) || '000000'); o.bd.w = px2pt(s.getPropertyValue(`border-${SIDE[q]}-width`)) || .75; } }
  if (pC.size > 800) pC = new Map(); pC.set(k, o); return o;
};
/* Variables de mise en page posées sur les blocs (jamais enregistrées). */
const strip = s => s.indexOf('--tx-') < 0 ? s : s.replace(/ ?--tx-\w+: ?[^;"]*;/g, '');
const setPP = (p, patch, all) => { const o = all ? {} : { ...ppOf(p) }; for (const k in patch) if (patch[k] == null) delete o[k]; else o[k] = patch[k]; if (p.hasAttribute('data-l')) { delete o.li; delete o.fi; } const v = ['--tx-g', '--tx-h', '--tx-s'].map(n => [n, p.style.getPropertyValue(n)]); const c = pCss(o); c ? p.setAttribute('style', c) : p.removeAttribute('style'); v.forEach(([n, x]) => x && p.style.setProperty(n, x)); };
const eff = (p, k) => { const o = ppOf(p); return o[k] !== undefined ? o[k] : k === 'sa' && p.hasAttribute('data-l') && !p.hasAttribute('data-e') ? LSA : RS(p.className)[k]; };

/* ---------- Runs ---------- */
const isObj = n => n.nodeType === 1 && (n.nodeName === 'IMG' || n.hasAttribute('data-o'));
const push = (out, r) => { const l = out[out.length - 1]; if (l && !l.o && !r.o && l.a === r.a && same(l.f, r.f)) l.t += r.t; else out.push(r); };
const runsOf = p => { const out = []; const w = (n, f, a) => { for (let c = n.firstChild; c; c = c.nextSibling) { if (c.nodeType === 3) { if (c.data) push(out, { t: c.data, f, a }); } else if (c.nodeType === 1 && c.nodeName !== 'BR') { if (isObj(c)) out.push({ o: c, f, a }); else { let g = f; const t = TAGF[c.nodeName]; if (t) g = { ...g, ...t }; if (c.nodeName === 'FONT' && T.hex(c.getAttribute('color'))) g = { ...g, color: '#' + T.hex(c.getAttribute('color')) }; w(c, cssF(c, g), c.nodeName === 'A' && c.getAttribute('href') || a); } } } }; w(p, F0, undefined); return out; };
const rlen = r => r.o ? 1 : r.t.length;
const cut = (runs, a, b = 1e9) => { const out = []; let i = 0; for (const r of runs) { const n = rlen(r), x = Math.max(a - i, 0), y = Math.min(b - i, n); if (y > x) out.push(r.o ? r : { ...r, t: r.t.slice(x, y) }); i += n; if (i >= b) break; } return out; };
const txt = runs => runs.map(r => r.o ? '\ufffc' : r.t).join('');
/* Réécrit le contenu d'un paragraphe sous sa forme canonique. */
const fill = (p, runs) => {
  const fr = document.createDocumentFragment(), m = []; let a = null, last = '';
  for (const r of runs) if (r.o || r.t) push(m, { ...r, t: r.o ? undefined : r.t.replace(/\u200b/g, '') });
  for (const r of m) { if (!r.o && !r.t) continue; let e = r.o || document.createTextNode(r.t); const f = r.f; if (f.va && !r.o) { const s = document.createElement(f.va === 'sub' ? 'sub' : 'sup'); s.append(e); e = s; } const c = fCss(f);
    if (c || f.c) { const s = document.createElement('span'); if (c) s.setAttribute('style', c); if (f.c) s.setAttribute('data-c', f.c); s.append(e); e = s; }
    if (r.a) { if (!a || a.getAttribute('href') !== r.a) { a = document.createElement('a'); a.setAttribute('href', r.a); fr.append(a); } a.append(e); } else { a = null; fr.append(e); } last = r.o ? '' : r.t; }
  if (!fr.childNodes.length || last.endsWith('\n')) fr.append(document.createElement('br'));
  p.replaceChildren(fr);
};
const newP = (cls, runs = [], like) => { const p = document.createElement('p'); if (cls && cls !== 'normal') p.className = cls; if (like) { for (const a of ['style', 'data-l', 'data-li', 'data-lv']) if (like.hasAttribute(a)) p.setAttribute(a, a === 'style' ? strip(like.getAttribute(a)) : like.getAttribute(a)); if (!p.getAttribute('style')) p.removeAttribute('style'); } fill(p, runs); return p; };
const plen = p => runsLen(p);
const runsLen = p => { let c = 0; const w = x => { for (let k = x.firstChild; k; k = k.nextSibling) if (k.nodeType === 3) c += k.length; else if (isObj(k)) c++; else w(k); }; w(p); return c; };
const offOf = (p, n, o) => { let c = 0, done = false; const tgt = n.nodeType === 3 ? n : n.childNodes[o] || null; const w = x => { for (let k = x.firstChild; k && !done; k = k.nextSibling) { if (k === tgt) { if (k === n) c += o; done = true; return; } if (k.nodeType === 3) c += k.length; else if (isObj(k)) { if (k.contains(n)) { done = true; return; } c++; } else w(k); } if (x === n) done = true; }; w(p); return c; };
const ptAt = (p, off) => { let res = null; const w = x => { for (let k = x.firstChild; k; k = k.nextSibling) { if (k.nodeType === 3) { if (off <= k.length) { res = [k, off]; return true; } off -= k.length; } else if (isObj(k)) { if (!off) { res = [x, [...x.childNodes].indexOf(k)]; return true; } off--; } else if (w(k)) return true; } }; w(p); return res || [p, p.childNodes.length - (p.lastChild?.nodeName === 'BR' ? 1 : 0)]; };

/* ---------- Listes ---------- */
const LISTS = { b: ['Puces', ['\u2022', '\u25e6', '\u25aa']], d: ['Tirets', ['-']], k: ['Coches', ['\u2713']], f: ['Flèches', ['\u27a4', '\u2022']], c: ['Cases à cocher', ['\u2610']], n: ['1. a. i.'], p: ['1) a) i)'], m: ['1. 1.1. 1.1.1.'], r: ['I. A. 1.'], a: ['A. 1. a.'] };
const NFMT = { n: ['dec', 'low', 'rom'], p: ['dec', 'low', 'rom'], m: ['dec'], r: ['ROM', 'UP', 'dec'], a: ['UP', 'dec', 'low'] };
const nstr = (n, f) => f === 'dec' ? String(n) : /rom/i.test(f) ? (s => f === 'rom' ? s.toLowerCase() : s)([[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']].reduce((s, [v, c]) => { while (n >= v) { s += c; n -= v; } return s; }, '')) : (s => f === 'low' ? s.toLowerCase() : s)(String.fromCharCode(65 + (n - 1) % 26).repeat(Math.ceil(n / 26)));
const lfmt = (l, lv) => NFMT[l][lv % NFMT[l].length], isNum = l => !!l && NUMS.includes(l);
/* Numérote listes, titres et notes : attributs dérivés data-n, jamais enregistrés. */
const renum = (host = doc) => {
  const cnt = {}, h = [0, 0, 0, 0];
  for (const p of host.getElementsByTagName('p')) {
    const l = p.getAttribute('data-l'); let n = null;
    if (l) { const lv = +p.getAttribute('data-lv') || 0; if (NUMS.includes(l)) { const id = p.getAttribute('data-li') || l, c = cnt[id] || (cnt[id] = []), s = p.getAttribute('data-ls'); c[lv] = s && !c[lv] ? +s : (c[lv] || 0) + 1; c.length = lv + 1; n = l === 'm' ? Array.from(c, x => x || 1).join('.') + '.' : nstr(c[lv], lfmt(l, lv)) + (l === 'p' ? ')' : '.'); } else if (l === 'c') n = p.hasAttribute('data-ck') ? '\u2611' : '\u2610'; else { const b = (LISTS[l] || LISTS.b)[1]; n = b[lv % b.length]; } }
    else if (M.hnum && p.className.length === 2 && p.className[0] === 'h') { const k = +p.className[1] - 1; h[k]++; h.fill(0, k + 1); n = h.slice(0, k + 1).map(x => x || 1).join('.') + '.'; }
    if (l) { const e = !p.nextElementSibling?.hasAttribute('data-l'); if (e !== p.hasAttribute('data-e')) p.toggleAttribute('data-e', e); } else if (p.hasAttribute('data-e')) p.removeAttribute('data-e');
    if (p.getAttribute('data-n') !== n) n == null ? p.removeAttribute('data-n') : p.setAttribute('data-n', n);
  }
  let i = 0; for (const s of host.querySelectorAll('sup[data-o=fn]')) { const t = String(++i); if (s.textContent !== t) s.textContent = t; }
};
const newLi = () => { let m = 0; for (const p of doc.querySelectorAll('p[data-li]')) m = Math.max(m, +p.getAttribute('data-li') || 0); return String(m + 1); };

/* ---------- Équations : notation linéaire (a/b, x^2, x_1, sqrt(x), sum_(i=1)^n, alpha…) ---------- */
const GREEK = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', theta: 'θ', lambda: 'λ', mu: 'μ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', omega: 'ω', Delta: 'Δ', Gamma: 'Γ', Sigma: 'Σ', Omega: 'Ω', Phi: 'Φ', sum: '∑', prod: '∏', int: '∫', inf: '∞', '+-': '±', '<=': '≤', '>=': '≥', '!=': '≠', '~=': '≈', '->': '→', '*': '×', '-': '−' };
const eqParse = src => {
  const tk = String(src).match(/\+-|<=|>=|!=|~=|->|\d+(?:[.,]\d+)?|[a-zA-Z]+|\S/g) || []; let i = 0;
  const row = end => { const o = []; while (i < tk.length && tk[i] !== end) { const a = item(); if (tk[i] === '/') { i++; o.push(['frac', un(a), un(item())]); } else o.push(a); } i++; return ['row', o]; }, un = a => a[0] === 'par' ? a[1] : a;
  const item = () => { let a = atom(), sb, sp; while (tk[i] === '^' || tk[i] === '_') { const t = tk[i++]; const x = un(atom()); t === '^' ? sp = x : sb = x; } return sb && sp ? ['ss', a, sb, sp] : sp ? ['sup', a, sp] : sb ? ['sub', a, sb] : a; };
  const atom = () => { const t = tk[i++]; if (t == null) return ['t', '']; if (t === '(') return ['par', row(')')]; if (t === '{') return row('}'); if (t === 'sqrt') return ['sqrt', un(atom())]; return ['t', GREEK[t] || t]; };
  const o = []; while (i < tk.length) o.push(...row(')')[1]); return ['row', o];
};
const eqMl = a => { const E = T.esc, k = a[0], r = x => { const s = eqMl(x); return x[0] === 'row' ? s : `<mrow>${s}</mrow>`; }; return k === 'row' ? `<mrow>${a[1].map(eqMl).join('')}</mrow>` : k === 't' ? (/^[\d.,]+$/.test(a[1]) ? `<mn>${a[1]}</mn>` : /^[\p{L}∞]+$/u.test(a[1]) ? `<mi>${E(a[1])}</mi>` : `<mo>${E(a[1])}</mo>`) : k === 'par' ? `<mrow><mo>(</mo>${eqMl(a[1])}<mo>)</mo></mrow>` : k === 'frac' ? `<mfrac>${r(a[1])}${r(a[2])}</mfrac>` : k === 'sqrt' ? `<msqrt>${r(a[1])}</msqrt>` : k === 'ss' ? `<msubsup>${r(a[1])}${r(a[2])}${r(a[3])}</msubsup>` : `<m${k}>${r(a[1])}${r(a[2])}</m${k}>`; };

/* ---------- Objets et images ---------- */
let imgs = {}, urls = new Map();
const toBlob = src => { const [h, b] = src.split(','), s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new Blob([u], { type: (h.match(/data:([^;]+)/) || [])[1] || 'image/png' }); };
const imgUrl = id => { let u = urls.get(id); if (!u && imgs[id]) { try { u = URL.createObjectURL(toBlob(imgs[id])); } catch { u = ''; } urls.set(id, u); } return u || ''; };
const addImg = (src, store = imgs) => { for (const k in store) if (store[k] === src) return k; const id = 'i' + T.uid(); store[id] = src; return id; };
const od = e => { try { return JSON.parse(e.getAttribute('data-d') || '{}'); } catch { return {}; } };
const hx = (c, d = null) => T.hex(c) ? '#' + T.hex(c) : d;
const shapeHtml = d => { const w = Math.max(4, +d.w || 160), h = Math.max(4, +d.h || 90); return T.shapeSvg(d.id, w, h, { fill: hx(d.fill), stroke: hx(d.stroke, 'none'), sw: +d.sw || 1.5, dash: d.dash ? '6 4' : '' }) + (d.t ? `<i style="color:${hx(d.tc, '#FFFFFF')};font-size:${+d.ts || 11}pt">${T.esc(d.t)}</i>` : ''); };
/* Dessine le contenu d'un objet depuis ses données. */
const paint = e => {
  const k = e.getAttribute('data-o'), d = od(e); e.setAttribute('contenteditable', 'false');
  if (k === 'shape' || k === 'chart') { e.style.width = (+d.w || 160) + 'px'; e.style.height = (+d.h || 90) + 'px'; try { e.innerHTML = k === 'shape' ? shapeHtml(d) : T.chart.svg(d.spec, { w: +d.w || 480, h: +d.h || 290, font: T.fontCss(RS().font) }); } catch { e.textContent = 'Graphique'; } }
  else if (k === 'eq') e.innerHTML = `<math>${eqMl(eqParse(d.e || ''))}</math>`;
  else if (k === 'toc') e.replaceChildren(...(d.t ? [$e('div', { class: 't0', text: d.t })] : []), ...(d.e || []).map(([lv, t, p], i) => $e('div', { class: 't' + lv, 'data-i': String(i) }, $e('span', { text: t }), $e('b'), $e('span', { text: String(p) }))), ...(d.e?.length ? [] : [$e('div', { class: 't1', text: 'Aucun titre : appliquez les styles Titre 1 à Titre 3, puis actualisez.' })]));
};
const mkObj = (k, d, cls) => { const e = document.createElement(k === 'fn' ? 'sup' : k === 'toc' ? 'div' : 'span'); e.setAttribute('data-o', k); if (cls) e.className = cls; if (k === 'fn') { e.setAttribute('data-id', d.id); e.setAttribute('contenteditable', 'false'); e.textContent = '*'; } else { e.setAttribute('data-d', JSON.stringify(d)); paint(e); } return e; };
const mkImg = (id, w, h, cls, alt) => { const i = document.createElement('img'); i.setAttribute('data-i', id); i.alt = alt || ''; if (cls) i.className = cls; if (w) i.style.cssText = `width:${Math.round(w)}px;height:${Math.round(h)}px`; return i; };
const hydrate = r => { for (const i of r.querySelectorAll('img[data-i]')) if (!i.getAttribute('src')) i.src = imgUrl(i.getAttribute('data-i')); for (const e of r.querySelectorAll('[data-o]')) if (e.getAttribute('data-o') !== 'fn') paint(e); else e.setAttribute('contenteditable', 'false'); };
/* HTML canonique d'un bloc : sans données dérivées (numéros, mise en page, blob:, dessins). */
const htmlOf = b => {
  if (b.nodeName === 'DIV' || b.querySelector('[data-o]')) { b = b.cloneNode(true); for (const o of [...b.querySelectorAll('[data-o]'), b]) if (o.hasAttribute('data-o')) o.textContent = ''; }
  let h = b.outerHTML; if (h.indexOf('--tx-') > 0) h = h.replace(/ ?--tx-\w+: ?[^;"]*;/g, ''); if (h.indexOf(' data-n="') > 0) h = h.replace(/ data-n="[^"]*"/g, '').replace(/ data-e=""/g, ''); if (h.indexOf('src="blob:') > 0) h = h.replace(/ src="blob:[^"]*"/g, ''); if (h.indexOf('\u200b') > 0) h = h.replace(/\u200b/g, ''); return h.indexOf(' style=""') > 0 ? h.replace(/ style=""/g, '') : h;
};

/* ---------- Conversion d'un HTML quelconque (nettoyé) en blocs Texte ---------- */

/* ---------- Dialogues et commandes occasionnelles : dans texte-io.js, chargé au premier usage ---------- */
let UI = null;
const loadUI = () => T.load('js/texte-io.js').then(() => UI = UI || T.texteUI(X)), ui = n => (...a) => UI ? UI[n](...a) : loadUI().then(() => doc && UI[n](...a));
const findPane = ui('findPane'), print = ui('print'), linkDlg = ui('linkDlg'), hfDlg = ui('hfDlg'), tabProps = ui('tabProps'), sortTab = ui('sortTab'), styleDlg = ui('styleDlg'), paraDlg = ui('paraDlg'), comPane = ui('comPane'), splitCell = ui('splitCell'), symPanel = ui('symPanel'), caption = ui('caption'), margDlg = ui('margDlg'), eqDlg = ui('eqDlg'), comDlg = ui('comDlg'), stats = ui('stats'), imgProps = ui('imgProps'), shapeText = ui('shapeText'), noteDlg = ui('noteDlg'), bmDlg = ui('bmDlg'), sumCol = ui('sumCol'), tocUpdate = ui('tocUpdate'), addToc = ui('addToc'), delRows = ui('delRows'), delCols = ui('delCols'), mergeCells = ui('mergeCells'), cellBd = ui('cellBd'), styleFrom = ui('styleFrom'), relist = ui('relist'), applyPaint = ui('applyPaint'), pasteBtn = ui('pasteBtn');

/* ---------- Tableaux ---------- */
const TS = { grid: 'Quadrillage', none: 'Sans bordure', lines: 'Lignes', band: 'Bandes colorées', light: 'En-tête clair', total: 'Avec total' };
const gridOf = t => { const g = []; [...t.rows].forEach((tr, r) => { g[r] = g[r] || []; let c = 0; for (const td of tr.cells) { while (g[r][c]) c++; for (let i = 0; i < td.rowSpan && r + i < t.rows.length; i++) for (let j = 0; j < td.colSpan; j++) (g[r + i] = g[r + i] || [])[c + j] = { td, r, c }; c += td.colSpan; } }); return g; };
const colW = t => [...t.querySelectorAll('col')].map(c => parseFloat(c.style.width) || 60);
const setCols = (t, ws) => { let cg = t.querySelector('colgroup'); if (!cg) { cg = document.createElement('colgroup'); t.prepend(cg); } cg.replaceChildren(...ws.map(w => { const c = document.createElement('col'); c.style.width = n2(w) + 'px'; return c; })); t.style.width = n2(ws.reduce((a, b) => a + b, 0)) + 'px'; };
const mkTable = (r, c, { style = 'grid', head = true, cells, w } = {}) => { const t = document.createElement('table'), tb = document.createElement('tbody'); t.setAttribute('data-ts', style); t.append(tb); for (let i = 0; i < r; i++) { const tr = document.createElement('tr'); if (!i && head) tr.className = 'hd'; for (let j = 0; j < c; j++) { const td = document.createElement('td'), x = cells?.[i]?.[j]; const p = newP('', x?.text ? [{ t: String(x.text), f: { ...(x.bold ? { b: true } : {}), ...(hx(x.color) ? { color: hx(x.color) } : {}) } }] : []); if (x?.align && x.align !== 'left') setPP(p, { al: x.align }); if (hx(x?.bg)) td.style.backgroundColor = hx(x.bg); td.append(p); tr.append(td); } tb.append(tr); } setCols(t, w || Array(c).fill(textW() / c)); return t; };
const textW = () => { const p = M.page, k = p.cols || 1; return ((p.w - p.ml - p.mr) * MM - (k - 1) * CGAP) / k; }, CGAP = 34;

/* ---------- État de l'éditeur ---------- */
let root, scroll, sizer, paper, doc, bands, over, ac, mo, ro = false, draft = false, zoom = 1, pages = [], pend = null, selObj = null, painter = null, marks = false;
let blocks = [], html = [], dirty = new Set(), struct = false, metaB = null, U = [], R = [], usize = 0, preSel = null, loading = false;
const ps = () => [...doc.getElementsByTagName('p')], topOf = n => { while (n && n.parentNode !== doc) n = n.parentNode; return n; };

/* ---------- Sélection : {p0,o0,p1,o1,col} (ordre du document), conservée quand le focus part dans un champ ---------- */
let raw = null, SEL = null, seen = null;
const closestP = n => { const p = (n.nodeType === 3 ? n.parentNode : n).closest?.('p'); return p && doc.contains(p) ? p : null; };
const resPt = (n, o, end) => {
  const p = closestP(n); if (p) return [p, offOf(p, n, o)]; if (!doc.contains(n)) return null;
  const k = n.childNodes[end && o ? o - 1 : Math.min(o, n.childNodes.length - 1)]; let q = null;
  if (k?.nodeName === 'P') q = k; else if (k?.getElementsByTagName) { const l = k.getElementsByTagName('p'); q = l[end ? l.length - 1 : 0]; }
  if (!q) { const ref = k || n, all = ps(); q = all.find(x => ref.compareDocumentPosition(x) & 4) || all[all.length - 1]; if (!q) return null; return [q, 0]; }
  return [q, end ? plen(q) : 0];
};
/* Un champ qui prend le focus efface la sélection du navigateur : elle est gardée (held) puis remise au retour. */
let held = null, hold = null;
const live = () => { if (hold) { const h = hold; hold = null; if (h.p0.isConnected && h.p1.isConnected) { setSel(h.p0, h.o0, h.p1, h.o1); return true; } } const s = getSelection(), n = s.anchorNode; if (!n || !doc.contains(n) || raw && raw[0] === n && raw[1] === s.anchorOffset && raw[2] === s.focusNode && raw[3] === s.focusOffset) return false; raw = [n, s.anchorOffset, s.focusNode, s.focusOffset]; SEL = null; stc = null; return true; };
const S = () => {
  live();
  if (SEL) { if (SEL.p0.isConnected && SEL.p1.isConnected) return SEL; SEL = null; }
  if (raw && doc.contains(raw[0]) && doc.contains(raw[2])) {
    let [a, ao, f, fo] = raw; const same = a === f && ao === fo, c = a.compareDocumentPosition(f), back = a === f ? fo < ao : (c & 2) && !(c & 16); if (back) [a, ao, f, fo] = [f, fo, a, ao];
    const x = resPt(a, ao), y = same ? x : resPt(f, fo, true); if (x && y) { SEL = { p0: x[0], o0: x[1], p1: y[0], o1: y[1], back }; if (SEL.p0 !== SEL.p1 && !SEL.o1) { const l = ps(), i = l.indexOf(SEL.p1); if (i > 0) { SEL.p1 = l[i - 1]; SEL.o1 = plen(SEL.p1); } } SEL.col = SEL.p0 === SEL.p1 && SEL.o0 === SEL.o1; return SEL; }
  }
  const l = doc.getElementsByTagName('p')[0]; return l ? SEL = { p0: l, o0: 0, p1: l, o1: 0, col: true } : null;
};
const setSel = (p0, o0, p1 = p0, o1 = o0, nofocus) => {
  held = null;  SEL = { p0, o0, p1, o1, col: p0 === p1 && o0 === o1 }; stc = null; if (nofocus) return; if (document.activeElement !== doc) doc.focus({ preventScroll: true }); hold = null;
  const a = ptAt(p0, o0), b = SEL.col ? a : ptAt(p1, o1); try { getSelection().setBaseAndExtent(a[0], a[1], b[0], b[1]); } catch { } raw = seen = [a[0], a[1], b[0], b[1]];
};
const onSel = () => { if (!doc) return; live(); if (raw === seen) return; seen = raw; if (Date.now() - lastKey > 60) { pend = null; lateRef.cancel(); T.refresh(); marquee(); } else lateRef(); };
const lateRef = T.debounce(() => { if (doc) { T.refresh(); marquee(); status(); } }, 140);
let lastKey = 0, stc = null;
/* Cellules sélectionnées quand la sélection couvre plusieurs cellules d'un même tableau. */
const tdOf = p => p?.closest('td'), tabOf = p => p?.closest('table');
const cells = (s = S()) => { if (!s) return null; const a = tdOf(s.p0), b = tdOf(s.p1); if (!a || !b || a === b) return null; const t = tabOf(s.p0); if (t !== tabOf(s.p1)) return null; const g = gridOf(t); let r0 = 1e9, r1 = -1, c0 = 1e9, c1 = -1; const inc = td => g.forEach((row, r) => row.forEach((x, c) => { if (x.td === td) { r0 = Math.min(r0, r); r1 = Math.max(r1, r); c0 = Math.min(c0, c); c1 = Math.max(c1, c); } })); inc(a); inc(b); for (let ch = true; ch;) { ch = false; const k = [r0, r1, c0, c1].join(); for (const td of new Set(g.slice(r0, r1 + 1).flatMap(r => r.slice(c0, c1 + 1)).map(x => x?.td))) if (td) inc(td); ch = k !== [r0, r1, c0, c1].join(); } return { t, g, r0, r1, c0, c1, list: [...new Set(g.slice(r0, r1 + 1).flatMap(r => r.slice(c0, c1 + 1)).map(x => x?.td).filter(Boolean))] }; };
/* Paragraphes touchés : [[p, début, fin]…] */
const spans = (s = S()) => { if (!s) return []; const c = cells(s); if (c) return c.list.flatMap(td => [...td.getElementsByTagName('p')]).map(p => [p, 0, plen(p)]); if (s.p0 === s.p1) return [[s.p0, s.o0, s.o1]]; const l = ps(), a = l.indexOf(s.p0), b = l.indexOf(s.p1); return l.slice(a, b + 1).map(p => [p, p === s.p0 ? s.o0 : 0, p === s.p1 ? s.o1 : plen(p)]); };

/* ---------- Historique par différences de blocs ---------- */
const snap = (s = S()) => { if (!s) return null; const f = (p, o) => { const t = topOf(p); return [Array.prototype.indexOf.call(doc.children, t), t === p ? 0 : [...t.getElementsByTagName('p')].indexOf(p), o]; }; return [f(s.p0, s.o0), f(s.p1, s.o1)]; };
const unsnap = z => { if (!z) return; const f = ([b, i, o]) => { const t = doc.children[Math.min(b, doc.children.length - 1)]; let p = t.nodeName === 'P' ? t : t.getElementsByTagName('p')[i]; if (!p) p = ps()[0]; return p ? [p, Math.min(o, plen(p))] : null; }; const a = f(z[0]), b = f(z[1]); if (a && b) setSel(...a, ...b); };
const onMut = l => { for (const r of l) { let t = r.target; if (t === doc) { if (r.type === 'childList') struct = true; continue; } while (t && t.parentNode !== doc) t = t.parentNode; if (t) dirty.add(t); } };
const flushObs = () => onMut(mo.takeRecords());
const setMeta = f => { if (!metaB) metaB = JSON.stringify(M); f(M); };
const commit = () => {
  if (!doc) return false; flushObs(); if (!dirty.size && !struct && !metaB) { preSel = null; return false; }
  if (struct) { renum(); flushObs(); }
  const hk = [], cur = struct ? [...doc.children] : blocks; let from = 1e9;
  if (struct) { let p = 0, s = 0; const n = blocks.length, m = cur.length; while (p < n && p < m && blocks[p] === cur[p]) p++; while (s < n - p && s < m - p && blocks[n - 1 - s] === cur[m - 1 - s]) s++; if (p < n - s || p < m - s) { const ins = cur.slice(p, m - s); ins.forEach(b => { dirty.delete(b); b._h = b._w = null; }); const h = { at: p, del: html.slice(p, n - s), ins: ins.map(htmlOf) }; hk.push(h); html.splice(p, h.del.length, ...h.ins); blocks = cur; from = p; } }
  if (dirty.size) { const idx = dirty.size > 8 ? new Map(blocks.map((b, i) => [b, i])) : { get: b => blocks.indexOf(b) }; for (const b of dirty) { const i = idx.get(b); if (i == null || i < 0) continue; const h = htmlOf(b); b._h = b._w = null; from = Math.min(from, i); if (h !== html[i]) { hk.push({ at: i, del: [html[i]], ins: [h] }); html[i] = h; } } }
  dirty.clear(); struct = false; const now = metaB && JSON.stringify(M), m = metaB && now !== metaB ? [metaB, now] : null; metaB = null;
  if (hk.length || m) { const e = { h: hk, m, s0: preSel, s1: snap(), z: hk.reduce((a, h) => a + h.del.concat(h.ins).reduce((x, y) => x + y.length, 40), 0) }; U.push(e); usize += e.z; R = []; while (U.length > 1 && (U.length > 300 || usize > 6e6)) usize -= U.shift().z; }
  preSel = null; lay(from); return hk.length || m;
};
const parse = l => { const t = document.createElement('template'); t.innerHTML = l.join(''); hydrate(t.content); return [...t.content.children]; };
const replay = (e, back) => {
  if (e.h.length > 20 || e.h.some(h => h.del.length + h.ins.length > 40)) root.classList.remove('cv');
  let from = 1e9; for (const h of back ? [...e.h].reverse() : e.h) { const out = back ? h.ins : h.del, put = back ? h.del : h.ins, n = parse(put), ref = blocks[h.at + out.length] || null; for (let i = 0; i < out.length; i++) blocks[h.at + i].remove(); n.forEach(x => doc.insertBefore(x, ref)); blocks.splice(h.at, out.length, ...n); html.splice(h.at, out.length, ...put); from = Math.min(from, h.at); }
  if (e.m) { M = JSON.parse(e.m[back ? 0 : 1]); applyMeta(); from = 0; } renum(); mo.takeRecords(); dirty.clear(); struct = false; metaB = null; preSel = null; pick(null); lay(from); unsnap(back ? e.s0 || e.s1 : e.s1); show(); T.changed(); panes();
};
/* Toute commande : un point d'annulation, puis mise à jour différée. */
const edit = f => { if (!doc || ro) return; tick.cancel(); commit(); preSel = snap(); const r = f(); commit(); stc = null; T.changed(); show(); marquee(); return r; };
const tick = T.debounce(() => { if (doc && commit()) { T.changed(); stc = null; status(); } }, 350);
/* Amène le curseur à l'écran. */
const show = () => { const s = getSelection(); if (!s.rangeCount || !doc.contains(s.focusNode)) return; const r = document.createRange(); try { r.setStart(s.focusNode, s.focusOffset); } catch { return; } let b = r.getClientRects()[0]; if (!b) { const n = s.focusNode.nodeType === 1 ? s.focusNode.childNodes[s.focusOffset] || s.focusNode : s.focusNode.parentNode; b = (n.nodeType === 1 ? n : n.parentNode).getBoundingClientRect(); } const v = scroll.getBoundingClientRect(); if (b.top < v.top + 8) scroll.scrollTop -= v.top + 40 - b.top; else if (b.bottom > v.bottom - 10) scroll.scrollTop += b.bottom - v.bottom + 40; };

/* ---------- Mise en page ---------- */
/* Les blocs gardent leur flux continu ; un saut de page est une marge (--tx-g) avant un bloc ou une ligne de tableau, ou une bande
   flottante dans un paragraphe (--tx-h, --tx-s : shape-outside). Hauteurs mémorisées par bloc : seuls les blocs modifiés sont mesurés. */
const geo = () => { const p = M.page, H = p.h * MM, t = p.mt * MM, b = p.mb * MM; return { W: p.w * MM, H, t, b, l: p.ml * MM, r: p.mr * MM, C: H - t - b }; };
const noteH = new Map(); let ruler;
const noteOf = id => { let h = noteH.get(id); if (h == null) { if (!ruler) { ruler = $e('div', { class: 'tx-notes tx-ruler' }); paper.append(ruler); } ruler.style.width = textW() + 'px'; ruler.textContent = '9 ' + (M.notes[id] || ''); h = ruler.offsetHeight; noteH.set(id, h); } return h; };
const notesH = l => l.length ? l.reduce((a, id) => a + noteOf(id), 14) : 0;
const measure = b => {
  if (b._h != null) return; b._h = b.getBoundingClientRect().height / zoom - (b._g || 0); const cs = getComputedStyle(b), f0 = parseFloat; b._m = f0(cs.marginBottom) || 0; b._pt = f0(cs.paddingTop) || 0; b._in = b._h - b._pt - f0(cs.borderTopWidth) - f0(cs.borderBottomWidth); b._ls = null;
  const f = b.getElementsByTagName('sup'); b._f = null; if (f.length) { const l = [...f].filter(x => x.hasAttribute('data-o') && M.notes[x.getAttribute('data-id')] != null); if (l.length) { const y = b.getBoundingClientRect().top; b._f = l.map(x => [x.getAttribute('data-id'), unGap(b, (x.getBoundingClientRect().top - y) / zoom)]); } }
};
const unGap = (b, y) => { let g = 0; for (const [c, G] of b._c || []) { if (y > c + g + G - 2) g += G; else break; } return y - g; };
/* Limites naturelles où un bloc peut être coupé (lignes, rangées). */
const limits = b => {
  if (b._ls) return b._ls; const y0 = b.getBoundingClientRect().top, out = [];
  if (b.nodeName === 'P') { if (!b.querySelector('.fl,.fr')) { const r = document.createRange(); r.selectNodeContents(b); const L = []; for (const q of r.getClientRects()) { if (!q.height) continue; const t = unGap(b, (q.top - y0) / zoom), e = t + q.height / zoom, l = L[L.length - 1]; if (l && t < l[1] - (l[1] - l[0]) * .4) { l[0] = Math.min(l[0], t); l[1] = Math.max(l[1], e); } else L.push([t, e]); } for (let i = 2; i <= L.length - 2; i++) out.push((L[i - 1][1] + L[i][0]) / 2); } }
  else { const rows = b.nodeName === 'TABLE' ? [...b.rows] : [...b.children]; const bad = new Set(); let hd = 0; if (b.nodeName === 'TABLE') rows.forEach((tr, i) => { if (tr.className === 'hd' && i === hd) hd++; for (const c of tr.cells) for (let k = 1; k < c.rowSpan; k++) bad.add(i + k); }); rows.forEach((tr, i) => { if (i && !bad.has(i) && i >= Math.max(1, hd)) { const t = unGap(b, (tr.getBoundingClientRect().top - y0) / zoom); out.push(t); (out.rows = out.rows || []).push(tr); } }); if (hd && hd < rows.length) out.hd = rows[hd - 1].getBoundingClientRect().bottom / zoom - rows[0].getBoundingClientRect().top / zoom; }
  return b._ls = out;
};
const keep = b => HEADS.includes(b.className);
/* Calcule les pages depuis la page du bloc `from`. dry : sans écrire (Brouillon). */
const paginate = (from = 0, dry) => {
  const g = geo(), n = blocks.length; if (!n) return; if ((M.page.cols || 1) > 1) return pagCols(g, dry); const old = pages, G0 = b => b._gv || 0; let pi = 0, last = -1; for (let k = n - 1; k >= 0; k--) if (blocks[k]._h == null) { last = k; break; }
  const cvOff = lazyOff();
  for (let k = 0; k < n; k++) { const b = blocks[k]; if (b._h == null && b._c?.length) put(b, { g: G0(b), c: [] }); }
  for (let k = 0; k < old.length; k++) if (old[k].i < from - 1 && !old[k].c && old[k].b.parentNode === doc && blocks[old[k].i] === old[k].b) pi = k;
  pages = old.slice(0, pi); let i = pages.length ? old[pi].i : 0, y = 0, N = [], P, wr = []; const start = i, seen = new Map();
  const open = (b, i, c) => { P = { b, i, c: c || 0, n: N = [], u: 0, hd: 0 }; pages.push(P); y = 0; }, room = extra => g.C - notesH(extra ? N.concat(extra) : N) - y - P.hd;
  const plan = b => { let w = seen.get(b); if (!w) { w = { g: 0, c: [] }; seen.set(b, w); wr.push(b); } return w; }, gapTo = end => (P.u = end, P.x = Math.max(0, end + notesH(N) + P.hd - g.C), g.C + P.x - end - P.hd + g.b + GAP + g.t);
  open(blocks[i], i); if (i) plan(blocks[i]).g = G0(blocks[i]); let done = false;
  for (; i < n && !done; i++) {
    const b = blocks[i]; measure(b); let w = plan(b); if (b !== P.b) w.g = 0; w.c = []; b._y = y; b._pg = pages.length;
    const brk = () => { let j = i; if (!b.hasAttribute('data-pb')) while (j - 1 > P.i && keep(blocks[j - 1])) j--; if (j === P.i) j = i; const q = blocks[j], pv = blocks[j - 1]; if (j < i) for (let k = j; k < i; k++) { const f = blocks[k]._f; if (f) f.forEach(x => { const z = N.indexOf(x[0]); if (z >= 0) N.splice(z, 1); }); } const G = gapTo(q._y - (pv ? pv._m : 0)); open(q, j); plan(q).g = G; return j; };
    if (b.hasAttribute('data-pb') && i > P.i) { const k = pages.length; brk(); if (sync()) { done = true; break; } w = plan(b); b._y = 0; b._pg = k + 1; }
    let top = 0;
    for (; ;) {
      const nf = (b._f || []).filter(x => x[1] >= top).map(x => x[0]), rest = b._h - top;
      if (rest <= room(nf) + .5) { N.push(...nf); y += rest; break; }
      const L = limits(b); let c = 0, ci = -1; for (let k = 0; k < L.length; k++) { if (L[k] <= top + 1) continue; const f = (b._f || []).filter(x => x[1] >= top && x[1] < L[k]).map(x => x[0]); if (L[k] - top <= room(f) + .5) { c = L[k]; ci = k; } else break; }
      if (!c && y > 0 && !top) { const j = brk(); if (j < i) { i = j - 1; w = null; break; } if (sync()) { done = true; break; } w = plan(b); b._y = 0; b._pg = pages.length; w.c = []; continue; }
      if (!c) { const k = L.findIndex(v => v > top + 1); if (k < 0) { N.push(...nf); y += rest; break; } c = L[k]; ci = k; }
      N.push(...(b._f || []).filter(x => x[1] >= top && x[1] < c).map(x => x[0])); const G = gapTo(y + c - top); open(b, i, c); if (L.hd) P.hd = L.hd; w.c.push([c, G + P.hd, L.rows?.[ci]]); top = c;
    }
    if (done) break; if (w) y += b._m;
  }
  if (!done) { P.u = y - (blocks[n - 1]._m || 0); P.x = Math.max(0, P.u + notesH(N) + P.hd - g.C); }
  /* Resynchronisation : la page ouverte commence comme une ancienne page située après la zone modifiée. */
  function sync() { if (dry || P.i <= last || P.i <= from || P.b._c?.length) return false; const k = old.findIndex(q => q.b === P.b && !q.c && q.i + n - old.n === P.i); if (k < 0) return false; const d = P.i - old[k].i, dp = pages.length - 1 - k; pages.pop(); for (let m = k; m < old.length; m++) { const q = old[m]; q.i += d; pages.push(q); } P.b._pg = k + dp + 1; if (dp) for (let m = P.i + 1; m < n; m++) blocks[m]._pg += dp; return true; }
  pages.n = n; let t = 0; for (const q of pages) { q.t = t; t += g.H + (q.x || 0) + GAP; } pages.H = t - GAP; if (!dry) for (const b of wr) put(b, seen.get(b)); lazyOn(cvOff); if (dry) return;
  mo.takeRecords(); paper.style.height = pages.H + 'px'; sizer.style.height = pages.H * zoom + 'px'; rev++; draw(); reframe();
};
/* Chrome : les blocs hors écran ne sont ni mis en page ni peints ; leur hauteur mesurée (--tx-i) tient leur place.
   Les blocs à mesurer sont rendus pour de bon le temps de la mesure. Sans objet flottant seulement. */
const LAZY = window.CSS?.supports?.('content-visibility', 'auto');
const lazyOff = () => { const l = []; if (!LAZY) return l; for (const b of blocks) if (b._h == null) l.push(b); if (l.length > 20) root.classList.remove('cv'); else for (const b of l) b.style.setProperty('--tx-v', 'visible'); return l; };
const lazyOn = l => { if (!LAZY) return; if (l.length <= 20) for (const b of l) { b.style.removeProperty('--tx-v'); if (!b.getAttribute('style')) b.removeAttribute('style'); } root.classList.toggle('cv', blocks.length > 60 && (M.page.cols || 1) < 2 && !doc.querySelector('.fl,.fr')); };
const put = (b, w) => {
  const k = n2(w.g) + '|' + w.c.map(c => n2(c[0]) + ',' + n2(c[1])).join(';') + '|' + (LAZY && b.nodeName !== 'TABLE' ? n2(b._in) : ''); if ((b._k || '0||') === k) return; if (LAZY && b.nodeName !== 'TABLE' && b._h != null) b.style.setProperty('--tx-i', n2(b._in + w.c.reduce((a, c) => a + c[1], 0)) + 'px'); b._k = k; b._gv = w.g; b._c = w.c.map(c => [c[0], c[1]]); b._g = w.c.reduce((a, c) => a + c[1], 0); w.g ? b.style.setProperty('--tx-g', n2(w.g) + 'px') : b.style.removeProperty('--tx-g');
  if (b.nodeName === 'P') { if (!w.c.length) { b.style.removeProperty('--tx-h'); b.style.removeProperty('--tx-s'); } else { const pt = b._pt || 0; let g = 0; const q = []; let e = 0; for (const [c, G] of w.c) { const a = c - pt + g; e = a + G; q.push(`0 ${n2(a + 2)}px,100% ${n2(a + 2)}px,100% ${n2(e)}px,0 ${n2(e)}px`); g += G; } b.style.setProperty('--tx-h', n2(e) + 'px'); b.style.setProperty('--tx-s', `polygon(${q.join(',')})`); } }
  else { for (const r of b.querySelectorAll('[style*="--tx-r"]')) { r.style.removeProperty('--tx-r'); if (!r.getAttribute('style')) r.removeAttribute('style'); } for (const [, G, r] of w.c) r?.style.setProperty('--tx-r', n2(G) + 'px'); }
  if (!b.getAttribute('style')) b.removeAttribute('style');
};
/* Colonnes : chaque bloc est déplacé tel quel (position relative) dans sa colonne ; un paragraphe n'est pas coupé. */
const pagCols = (g, dry) => {
  root.classList.remove('cv'); const nc = M.page.cols, cw = textW(), n = blocks.length; let y = 0, nat = 0, c = 0, wr = [], P; pages = []; const open = i => { P = { b: blocks[i], i, c: 0, n: [], u: 0, hd: 0, x: 0, cols: [i] }; pages.push(P); c = 0; y = 0; P.t = (pages.length - 1) * (g.H + GAP); }; open(0);
  for (let i = 0; i < n; i++) { const b = blocks[i]; measure(b); const nf = (b._f || []).map(x => x[0]), over = y + b._h > g.C - notesH(P.n.concat(nf)); if (i > P.i && b.hasAttribute('data-pb')) open(i); else if (y && (over || (keep(b) && y + b._h + 40 > g.C))) { if (++c < nc) { y = 0; P.cols.push(i); } else open(i); } P.n.push(...nf); wr.push([b, c * (cw + CGAP), P.t + y - nat]); b._pg = pages.length; y += b._h + b._m; nat += b._h + b._m; }
  pages.n = n; pages.H = pages.length * (g.H + GAP) - GAP; if (dry) return;
  for (const [b, x, dy] of wr) { const k = 'c' + n2(x) + ',' + n2(dy); if (b._k === k) continue; b._k = k; b.style.setProperty('--tx-x', n2(x) + 'px'); b.style.setProperty('--tx-y', n2(dy) + 'px'); } mo.takeRecords(); paper.style.height = pages.H + 'px'; sizer.style.height = pages.H * zoom + 'px'; rev++; draw(); reframe();
};
/* Retire toutes les marques de page (changement de mode, de format). */
const unpage = () => { flushObs(); for (const b of blocks) { b._h = null; if (!b._k) continue; b._k = b._c = null; b._g = b._gv = 0; for (const x of [b, ...b.querySelectorAll('[style*="--tx-"]')]) { for (const v of ['g', 'h', 's', 'r', 'x', 'y', 'i', 'v']) x.style.removeProperty('--tx-' + v); if (!x.getAttribute('style')) x.removeAttribute('style'); } } pages = []; noteH.clear(); mo.takeRecords(); };
let layFrom = 1e9;
const lay = from => { layFrom = Math.min(layFrom, from); layLater(); };
/* flushObs d'abord : la mise en page vide l'observateur, il ne faut pas y perdre une vraie modification en attente. */
const layNow = () => { layLater.cancel(); if (!doc || layFrom > 1e8) return; flushObs(); const f = Math.min(layFrom, blocks.length - 1); layFrom = 1e9; if (!draft) paginate(f); else { pages = []; paper.style.height = ''; } status(); if (T.paneTitle === 'Plan') outline(); };
const layLater = T.debounce(layNow, 60);
const relayout = () => { if (!doc) return; root.classList.remove('cv'); unpage(); layFrom = 0; if (draft) { bands.textContent = ''; lazyOn([]); paper.style.height = ''; if (zoom !== 1) sizer.style.height = paper.offsetHeight * zoom + 'px'; else sizer.style.height = ''; } layNow(); };
/* Pages à jour, même en Brouillon (impression, export, table des matières). */
const ensurePages = () => { commit(); if (draft) paginate(0, true); else layNow(); return pages; };

/* ---------- Bandes : pied de page, intervalle, en-tête ; seules les pages visibles existent ---------- */
let rev = 0, bandKey = '';
const hfText = (s, k) => s.replace(/\{page\}/g, k + 1).replace(/\{pages\}/g, pages.length).replace(/\{date\}/g, new Date().toLocaleDateString('fr-FR')).replace(/\{titre\}/g, T.shell.doc?.name || '');
const hfEl = (k, foot) => { const h = M.hf, a = h.first && k === 0 ? (foot ? h.f1 : h.h1) : foot ? h.f : h.h; return $e('div', { class: 'tx-hf' + (foot ? ' ft' : '') }, a.map(s => $e('span', { text: hfText(s, k) }))); };
const noteEl = k => { const l = pages[k].n; if (!l.length) return null; let i = 0; for (let q = 0; q < k; q++) i += pages[q].n.length; return $e('div', { class: 'tx-notes' }, l.map((id, j) => $e('div', { 'data-fn': id }, $e('sup', { text: String(i + j + 1) }), ' ' + (M.notes[id] || '')))); };
const hdClone = p => { const t = p.b.cloneNode(false); for (const v of ['g', 'h', 's']) t.style.removeProperty('--tx-' + v); t.append(p.b.querySelector('colgroup').cloneNode(true)); const tb = document.createElement('tbody'); for (const r of p.b.rows) { if (r.className !== 'hd') break; tb.append(r.cloneNode(true)); } t.append(tb); return t; };
const draw = () => {
  if (draft || !pages.length || !doc) return; const g = geo(), y0 = scroll.scrollTop / zoom - 300, y1 = y0 + scroll.clientHeight / zoom + 600; let a = pages.findIndex(p => p.t + g.H + (p.x || 0) > y0), b = a; if (a < 0) a = b = pages.length - 1; while (b + 1 < pages.length && pages[b + 1].t < y1) b++;
  const key = rev + ',' + a + ',' + b; if (key === bandKey) return; bandKey = key; const out = [], px = v => v + 'px';
  if (a === 0) out.push($e('div', { class: 'tx-top', style: { height: px(g.t) } }, hfEl(0)));
  for (let k = a; k <= b; k++) { const p = pages[k], N = notesH(p.n), nx = pages[k + 1], e = $e('div', { class: 'tx-band', style: { top: px(p.t + g.H + (p.x || 0) - g.b - N), height: px(N + g.b + (nx ? GAP + g.t + nx.hd : 0)) } }, noteEl(k), $e('div', { class: 'tx-bot', style: { top: px(N), height: px(g.b) } }, hfEl(k, true)));
    if (nx) { e.append($e('div', { class: 'tx-gap', style: { top: px(N + g.b), height: px(GAP) } }), $e('div', { class: 'tx-top', style: { top: px(N + g.b + GAP), height: px(g.t) } }, hfEl(k + 1))); if (nx.hd) e.append($e('div', { class: 'tx-doc tx-hd', style: { top: px(N + g.b + GAP + g.t) } }, hdClone(nx))); else if (nx.c && nx.b.nodeName === 'TABLE') e.classList.add('cutt'); } out.push(e); }
  bands.replaceChildren(...out);
};
const pageAt = y => { let k = pages.length - 1; while (k > 0 && pages[k].t > y) k--; return k; };
let words = 0;
const countW = b => { if (b._w == null) { let n = 0; for (const p of b.nodeName === 'P' ? [b] : b.getElementsByTagName('p')) n += (p.textContent.match(/[\p{L}\p{N}][\p{L}\p{N}'’\-.,]*/gu) || []).length; b._w = n; } return b._w; };
const status = () => {
  if (!doc) return; const s = S(); if (!s) return; words = 0; for (const b of blocks) words += countW(b); const it = [];
  if (!draft && pages.length) { let k = (topOf(s.p0)?._pg || 1) - 1; const b = topOf(s.p0); if (b?._c?.length && raw?.[0]?.isConnected) { const r = document.createRange(); try { r.setStart(raw[0], raw[1]); const q = r.getClientRects()[0]; if (q) k = pageAt((q.top - paper.getBoundingClientRect().top) / zoom); } catch { } } it.push({ text: `Page ${Math.min(k + 1, pages.length)} / ${pages.length}`, title: 'Plan du document', run: () => outline(true) }); }
  let sw = 0; if (!s.col) for (const [p, a, b] of spans(s)) sw += (txt(cut(runsOf(p), a, b)).match(/[\p{L}\p{N}][\p{L}\p{N}'’\-.,]*/gu) || []).length;
  it.push({ text: (sw ? T.chart.fmt(sw) + ' / ' : '') + T.chart.fmt(words) + (words > 1 ? ' mots' : ' mot'), title: 'Statistiques', run: stats }, { text: LANGS[M.lang] + (M.spell ? '' : ' (correcteur désactivé)'), title: 'Langue et correcteur', run: () => T.menu({ x: 160, y: innerHeight - 24 }, langItems()) }); if (draft) it.push({ text: 'Brouillon', title: 'Revenir à la vue Page', run: () => setDraft(false) }); if (ro) it.push({ text: 'Lecture seule', run: () => setRo(false) }); T.status(it);
};

/* ---------- Format courant ---------- */
const fAt = (p, o) => { let i = 0, f = F0; for (const r of runsOf(p)) { f = r.f; i += rlen(r); if (i >= o && (o || i)) break; } return f; };
const st = () => { if (stc) return stc; const s = doc && S(); if (!s) return { p: null, f: F0, rs: RS(), id: 'normal' }; const id = s.p0.className || 'normal', f = pend || fAt(s.p0, s.col ? s.o0 : s.o0 + 1); return stc = { s, p: s.p0, f, id, rs: RS(id), td: tdOf(s.p0), l: s.p0.getAttribute('data-l') }; };
const cf = k => { const q = st(); return q.f[k] ?? (k === 'b' && q.td?.parentNode.className === 'hd' ? true : q.rs[k]); };
const cp = k => { const q = st(); return q.p ? eff(q.p, k) : null; };
const tidy = (f, p) => { const o = {}, rs = RS(p.className), hd = p.closest('tr.hd'); for (const k in f) if (f[k] != null && !(!f[k] && (k === 'u' || k === 's' || (!hd && !rs[k])))) o[k] = f[k]; if (o.u && o.s == null) o.s = false; return o; };
const mapSel = (fn, s = S()) => { for (const [p, a, b] of spans(s)) if (b > a) { const r = runsOf(p); fill(p, [...cut(r, 0, a), ...cut(r, a, b).flatMap(x => fn(x, p)), ...cut(r, b)]); } };
const WORD = /[\p{L}\p{N}]/u;
const wordAt = (p, o) => { const t = txt(runsOf(p)); let a = o, b = o; while (a && WORD.test(t[a - 1])) a--; while (b < t.length && WORD.test(t[b])) b++; return [a, b]; };
const fmt = patch => {
  const s = S(); if (!s || ro) return; let t = s;
  if (s.col) { const [a, b] = wordAt(s.p0, s.o0); if (a < s.o0 && b > s.o0) t = { ...s, o0: a, o1: b, col: false }; else { pend = tidy({ ...st().f, ...patch }, s.p0); doc.focus({ preventScroll: true }); stc = null; return T.refresh(); } }
  edit(() => { mapSel((x, p) => [{ ...x, f: tidy({ ...x.f, ...patch }, p) }], t); setSel(s.p0, s.o0, s.p1, s.o1); });
};
const tog = k => fmt({ [k]: !cf(k) }), grow = d => { const z = cf('size'), l = T.fontSizes; fmt({ size: d > 0 ? l.find(x => x > z) || z + 10 : [...l].reverse().find(x => x < z) || Math.max(1, z - 1) }); };
const clearF = () => { const s = S(); if (s.col) { pend = {}; stc = null; return T.refresh(); } edit(() => { mapSel(x => [{ ...x, f: x.f.c ? { c: x.f.c } : F0 }]); for (const [p, a, b] of spans(s)) if (!a && b === plen(p)) setPP(p, {}, true); setSel(s.p0, s.o0, s.p1, s.o1); }); };
const CASES = [['MAJUSCULES', t => t.toLocaleUpperCase('fr')], ['minuscules', t => t.toLocaleLowerCase('fr')], ['Majuscule en début de phrase', (t, st) => t.toLocaleLowerCase('fr').replace(/(^|[.!?…]\s+)(\p{L})/gu, (m, a, b, i) => i === 0 && !st && !a ? m : a + b.toLocaleUpperCase('fr'))], ['Majuscule À Chaque Mot', t => t.toLocaleLowerCase('fr').replace(/(^|[\s\-'’(])(\p{L})/gu, (m, a, b) => a + b.toLocaleUpperCase('fr'))]];
let caseI = -1;
const setCase = i => { let s = S(); if (s.col) { const [a, b] = wordAt(s.p0, s.o0); if (a === b) return; s = { ...s, o0: a, o1: b, col: false }; } edit(() => { let first = true; mapSel(x => { if (x.o) return [x]; const r = { ...x, t: CASES[i][1](x.t, first) }; first = false; return [r]; }, s); setSel(s.p0, s.o0, s.p1, s.o1); }); };
const pmap = f => { const s = S(); if (!s) return; edit(() => { for (const [p] of spans(s)) f(p); setSel(s.p0, s.o0, s.p1, s.o1); }); };
const pfmt = patch => pmap(p => { const o = {}, d = RS(p.className); for (const k in patch) o[k] = patch[k] != null && typeof patch[k] !== 'object' && patch[k] === (d[k] ?? (k === 'al' ? 'left' : undefined)) ? null : patch[k]; setPP(p, o); });
const setStyle = (id, only) => pmap(p => { if (id === 'normal') p.removeAttribute('class'); else p.className = id; if (HEADS.includes(id) || id === 'title') { for (const a of ['data-l', 'data-li', 'data-lv']) p.removeAttribute(a); const r = runsOf(p); fill(p, r.map(x => { const { font, size, color, b, ...f } = x.f; return { ...x, f }; })); setPP(p, { sb: null, sa: null, lh: null, fi: null, li: null }); } });
const setList = l => { const on = st().l === l; pmap2(p => { for (const a of ['data-l', 'data-li', 'data-ls', 'data-ck']) p.removeAttribute(a); if (on) return p.removeAttribute('data-lv'); if (l) { p.setAttribute('data-l', l); p.setAttribute('data-li', liId(p, l)); setPP(p, { li: null, fi: null }); } }); };
const pmap2 = f => { struct = true; pmap(f); };
const liId = (p, l) => { const q = p.previousElementSibling; return q?.getAttribute('data-l') === l ? q.getAttribute('data-li') : newLi(); };
const indent = d => pmap2(p => { if (p.hasAttribute('data-l')) { const lv = Math.max(0, Math.min(8, (+p.getAttribute('data-lv') || 0) + d)); lv ? p.setAttribute('data-lv', lv) : p.removeAttribute('data-lv'); } else setPP(p, { li: Math.max(0, (eff(p, 'li') || 0) + d * 35.4) || null }); });

/* ---------- Édition du texte ---------- */
const insRuns = runs => { if (!S().col) delSel(); const { p0: p, o0: o } = S(), r = runsOf(p); fill(p, [...cut(r, 0, o), ...runs, ...cut(r, o)]); setSel(p, o + runs.reduce((a, x) => a + rlen(x), 0)); };
const insText = (t, f) => { const s = S(); insRuns([{ t, f: f || fAt(s.p0, s.o0), a: linkAt(s) }]); };
const linkAt = s => { let i = 0, prev, next; for (const r of runsOf(s.p0)) { const n = i + rlen(r); if (i < s.o0 && n >= s.o0) prev = r.a; if (i <= s.o0 && n > s.o0) next = r.a; i = n; } return prev && prev === next ? prev : undefined; };
const delSel = () => {
  const s = S(); if (!s || s.col) return; const m = cells(s); if (m) { m.list.forEach(td => td.replaceChildren(newP('', [], td.querySelector('p')))); return setSel(m.list[0].querySelector('p'), 0); }
  const { p0, o0, p1, o1 } = s; if (p0 === p1) { const r = runsOf(p0); fill(p0, [...cut(r, 0, o0), ...cut(r, o1)]); return setSel(p0, o0); }
  const A = topOf(p0), B = topOf(p1), list = spans(s).map(x => x[0]); for (let b = A.nextElementSibling; A !== B && b && b !== B;) { const x = b.nextElementSibling; b.remove(); b = x; }
  const h = cut(runsOf(p0), 0, o0), t = cut(runsOf(p1), o1), joinable = p0.parentNode === p1.parentNode; fill(p0, joinable ? [...h, ...t] : h);
  for (const p of list) if (p !== p0 && p !== p1 && p.isConnected) p.parentNode === doc || p.parentNode === p0.parentNode ? p.remove() : fill(p, []); if (joinable) p1.remove(); else fill(p1, t); setSel(p0, o0);
};
const enter = () => {
  if (!S().col) delSel(); const { p0: p, o0: o } = S(), n = plen(p), f = fAt(p, o); if (p.hasAttribute('data-l') && !n) { const lv = +p.getAttribute('data-lv') || 0; if (lv) p.setAttribute('data-lv', lv - 1); else for (const a of ['data-l', 'data-li', 'data-lv', 'data-ck']) p.removeAttribute(a); struct = true; return setSel(p, 0); }
  if (p.className === 'code' && o === n && n && !p.hasAttribute('data-x')) { const q = newP('code', []); p.after(q); return setSel(q, 0); }
  if (M.auto && /^(-{3,}|_{3,})$/.test(p.textContent)) { fill(p, []); setPP(p, { bd: { b: 1, c: '#A6A6A6', w: .75 }, sa: 8 }); const q = newP(); p.after(q); return setSel(q, 0); }
  if (!o && n) { const q = newP(p.className, [], p); for (const a of ['data-pb', 'data-bm']) if (p.hasAttribute(a)) { q.setAttribute(a, p.getAttribute(a)); p.removeAttribute(a); } p.before(q); return setSel(p, 0); }
  const r = runsOf(p), nx = o === n && (HEADS.includes(p.className) || /^(title|subtitle|caption)$/.test(p.className)), q = nx ? newP() : newP(p.className, cut(r, o), p); if (o < n) fill(p, cut(r, 0, o)); if (!nx && ppOf(p).bd && !n) setPP(q, { bd: null }); p.after(q); setSel(q, 0); if (o === n && !nx) { const { c, ...g } = f; const { a, ...h } = g; pend = Object.keys(h).length ? h : null; }
};
/* Retour arrière au début d'un paragraphe : retire la puce, le retrait, le saut de page, puis fusionne. */
const backStart = () => {
  const p = S().p0; if (p.hasAttribute('data-l')) { for (const a of ['data-l', 'data-li', 'data-lv', 'data-ls', 'data-ck']) p.removeAttribute(a); struct = true; return setSel(p, 0); }
  if (p.hasAttribute('data-pb')) { p.removeAttribute('data-pb'); return setSel(p, 0); } if (ppOf(p).fi || ppOf(p).li) { setPP(p, { fi: null, li: null }); return setSel(p, 0); }
  const q = p.previousElementSibling; if (!q) return; if (q.nodeName === 'TABLE') { const l = q.getElementsByTagName('p'), z = l[l.length - 1]; if (!plen(p) && p.nextElementSibling) p.remove(); return setSel(z, plen(z)); } if (q.nodeName !== 'P') return pick(q); join(q, p);
};
const join = (q, p) => { const n = plen(q); if (!n) { const b = q.hasAttribute('data-pb'); if (ppOf(q).bd && !ppOf(p).bd) { q.remove(); return setSel(p, 0); } q.remove(); if (b) p.setAttribute('data-pb', '1'); return setSel(p, 0); } const r = runsOf(p); fill(q, [...runsOf(q), ...r]); p.remove(); setSel(q, n); };
const fwdEnd = () => { const p = S().p0, q = p.nextElementSibling; if (!q) return; if (q.nodeName === 'P') { if (q.hasAttribute('data-l')) q.removeAttribute('data-l'); return join(p, q); } if (q.nodeName === 'DIV') return pick(q); if (!plen(p)) { p.remove(); setSel(q.querySelector('p'), 0); } };
/* Corrections pendant la frappe. Renvoie true si le caractère a été traité. */
const autofmt = (ch, s) => {
  const p = s.p0, o = s.o0; if (!M.auto || p.className === 'code') return false; const b = o > 80 ? txt(cut(runsOf(p), o - 80, o)) : txt(cut(runsOf(p), 0, o));
  if (ch === ' ') {
    if (o <= 4 && !p.hasAttribute('data-l') && !HEADS.includes(p.className)) { const m = b.match(/^(\d{1,2})([.)])$/), l = /^[-*•]$/.test(b) ? (b === '-' ? 'd' : 'b') : m ? (m[2] === '.' ? 'n' : 'p') : /^\[ ?\]$/.test(b) ? 'c' : null; if (l && (!m || +m[1] < 100)) { edit(() => { struct = true; fill(p, cut(runsOf(p), o)); p.setAttribute('data-l', l); const prev = m && m[1] !== '1' && ps().slice(0, ps().indexOf(p)).reverse().find(x => x.getAttribute('data-l') === l); p.setAttribute('data-li', prev ? prev.getAttribute('data-li') : liId(p, l)); if (m && m[1] !== '1' && !prev) p.setAttribute('data-ls', m[1]); setSel(p, 0); }); return true; } }
    const u = b.match(/(?:^|[\s(])((?:https?:\/\/|www\.)[^\s<>"]{3,})$/); if (u) { const e = o, a = o - u[1].length; edit(() => { const r = runsOf(p); fill(p, [...cut(r, 0, a), ...cut(r, a, e).map(x => ({ ...x, a: x.a || (u[1][0] === 'w' ? 'https://' : '') + u[1] })), { t: ' ', f: F0 }, ...cut(r, e)]); setSel(p, e + 1); }); return true; }
    if (linkEnd(s)) { edit(() => insText(' ', F0)); return true; } return false;
  }
  const put = (del, t) => { edit(() => { const r = runsOf(p), f = fAt(p, o); fill(p, [...cut(r, 0, o - del), { t, f }, ...cut(r, o)]); setSel(p, o - del + t.length); }); return true; }, last = b[b.length - 1];
  if (ch === '"' && M.lang === 'fr') return put(0, !last || /[\s(\[\u2019]/.test(last) ? '«' + NB : NB + '»'); if (ch === "'" && last && WORD.test(last)) return put(0, '’'); if (ch === '.' && b.endsWith('..') && !b.endsWith('...')) return put(2, '…'); if (/[:;!?»]/.test(ch) && last === ' ' && M.lang === 'fr') return put(1, NB + ch); return false;
};
const linkEnd = s => { const a = (raw?.[0]?.nodeType === 3 ? raw[0].parentNode : raw?.[0])?.closest?.('a'); return a && !linkAt(s); };
const onBefore = e => {
  const t = e.inputType, no = f => { e.preventDefault(); f && edit(f); }; if (ro || /^(history|format)/.test(t) || t === 'insertFromDrop' || t === 'deleteByDrag' || t === 'insertFromPaste' || t === 'deleteByCut') return e.preventDefault(); lastKey = Date.now(); if (selObj) pick(null);
  if (e.isComposing || t === 'insertCompositionText') return; const s = S(); if (!s) return e.preventDefault(); if (!preSel) preSel = snap(s); const multi = !s.col && s.p0 !== s.p1;
  if (t === 'insertText') { if (multi) { e.preventDefault(); return edit(() => { delSel(); insText(e.data); }); } if (pend) { e.preventDefault(); if (!s.col) delSel(); insText(e.data, pend); pend = null; stc = null; return typed(); } if (s.col && /[ "'.:;!?»]/.test(e.data) && autofmt(e.data, s)) return e.preventDefault(); if (linkEnd(s) && s.col) { e.preventDefault(); insText(e.data, F0); return typed(); } return; }
  if (t === 'insertParagraph') return no(enter); if (t === 'insertLineBreak') return no(() => insText('\n'));
  if (/^delete/.test(t)) { if (!s.col) { if (multi || spans(s).some(([p]) => p.querySelector('[data-o]'))) return no(delSel); return; } if (/Backward/.test(t) && !s.o0) return no(backStart); if (/Forward/.test(t) && s.o0 === plen(s.p0)) return no(fwdEnd); }
};
let notified = false;
/* Frappe native : travail minimal, la suite est différée. */
const typed = () => { lastKey = Date.now(); if (!notified) { notified = true; T.changed(); setTimeout(() => notified = false, 1500); } tick(); };
const onKey = e => {
  const c = e.ctrlKey || e.metaKey, k = e.key; if (e.isComposing || ro) return; if (k === 'Tab' && !c && !e.altKey) { e.preventDefault(); const s = S(), td = tdOf(s.p0); if (td) return cellTab(e.shiftKey ? -1 : 1); if (s.p0.hasAttribute('data-l') && (!s.col || !s.o0 || e.shiftKey) || s.p0 !== s.p1) return indent(e.shiftKey ? -1 : 1); return e.shiftKey ? indent(-1) : edit(() => insText('\t')); }
  if (selObj && /^(Delete|Backspace)$/.test(k)) { e.preventDefault(); return delObj(); } if (selObj && k === 'Enter') { e.preventDefault(); return openObj(selObj); }
  if (k === 'Escape') { if (painter) { painter = null; root.classList.remove('paint'); } else if (selObj) pick(null); }
  if (c && !e.shiftKey && !e.altKey && k.toLowerCase() === 'a') { const td = tdOf(S()?.p0); if (td) { const l = [...tabOf(S().p0).getElementsByTagName('p')], z = l[l.length - 1], s = S(); if (!(s.p0 === l[0] && s.p1 === z)) { e.preventDefault(); return setSel(l[0], 0, z, plen(z)); } } e.preventDefault(); const l = ps(), z = l[l.length - 1]; setSel(l[0], 0, z, plen(z)); T.refresh(); return; }
  if (c && e.shiftKey && k.toLowerCase() === 'v') plainPaste = true; if (selObj && k.length > 1 && !/^(Control|Shift|Alt|Meta)$/.test(k)) pick(null);
  if (c && e.altKey && !e.getModifierState('AltGraph') && /^Digit[0-4]$/.test(e.code)) { e.preventDefault(); setStyle(e.code[5] === '0' ? 'normal' : 'h' + e.code[5]); }
};
let plainPaste = false;

/* ---------- Insertion de blocs, presse-papiers ---------- */
/* Dernier bloc toujours éditable. */
const tail = () => { const l = doc.lastElementChild; if (!l || l.nodeName !== 'P') doc.append(newP()); };
const insBlocks = list => {
  if (!list.length) return; if (!S().col) delSel(); let { p0: p, o0: o } = S(); const td = tdOf(p);
  if (td && list.every(b => b.nodeName === 'P')) { if (!plen(p)) { p.replaceWith(...list); } else { const r = runsOf(p); const q = newP(p.className, cut(r, o), p); fill(p, cut(r, 0, o)); p.after(...list, ...(plen(q) ? [q] : [])); } }
  else { if (td) { const t = topOf(p); t.after(...list); } else { const n = plen(p); if (!n && !p.hasAttribute('data-pb')) p.replaceWith(...list); else if (o === n) p.after(...list); else if (!o) p.before(...list); else { const r = runsOf(p), q = newP(p.className, cut(r, o), p); fill(p, cut(r, 0, o)); p.after(...list, q); } } }
  tail(); hydrate(doc); let z = list[list.length - 1]; if (z.nodeName === 'TABLE') z = z.querySelector('p'); else if (z.nodeName !== 'P') z = z.nextElementSibling; if (z?.nodeName === 'P') setSel(z, list[list.length - 1] === z ? plen(z) : 0);
};
const pasteBlocks = l => { if (!l.length) return; if (l.length === 1 && l[0].nodeName === 'P' && !l[0].hasAttribute('data-l') && !HEADS.includes(l[0].className)) insRuns(runsOf(l[0])); else insBlocks(l); };
const textBlocks = t => t.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n').map(x => newP('', x ? [{ t: x, f: F0 }] : []));
const selBlocks = () => { const s = S(); if (s.col) return []; const m = cells(s); if (m) { const t = document.createElement('table'), tb = document.createElement('tbody'); t.setAttribute('data-ts', m.t.getAttribute('data-ts')); setCols(t, colW(m.t).slice(m.c0, m.c1 + 1)); t.append(tb); for (let r = m.r0; r <= m.r1; r++) { const tr = document.createElement('tr'); tr.className = m.t.rows[r].className; const seen = new Set(); m.g[r].slice(m.c0, m.c1 + 1).forEach(x => { if (x && x.r === r && !seen.has(x.td)) { seen.add(x.td); tr.append(x.td.cloneNode(true)); } }); if (!tr.className) tr.removeAttribute('class'); tb.append(tr); } return [t]; }
  const A = topOf(s.p0), B = topOf(s.p1), part = ([p, a, b]) => { const q = newP(p.className, cut(runsOf(p), a, b).map(r => r.o ? { ...r, o: r.o.cloneNode(true) } : r), p); for (const x of ['data-pb', 'data-ck']) if (p.hasAttribute(x) && !a) q.setAttribute(x, '1'); if (a && A !== B) q.removeAttribute('data-l'); return q; }; if (A === B) return spans(s).map(part);
  const sp = new Map(spans(s).map(x => [x[0], x])), out = []; for (let b = A; b; b = b.nextElementSibling) { if (b.nodeName === 'P') out.push(part(sp.get(b))); else if (b.nodeName === 'TABLE') out.push(b.cloneNode(true)); if (b === B) break; } return out; };
const copyData = () => { let l = selBlocks(); if (selObj && !l.length) l = [newP('', [{ o: selObj.cloneNode(true), f: F0 }])]; if (!l.length) return null; const box = $e('div', { 'data-trame': 'texte' }); box.innerHTML = l.map(htmlOf).join(''); renum(box); const lines = [...box.children].map(b => b.nodeName === 'TABLE' ? [...b.rows].map(r => [...r.cells].map(c => c.textContent).join('\t')).join('\n') : (b.getAttribute('data-n') ? b.getAttribute('data-n') + ' ' : '') + b.textContent).join('\n'); for (const i of box.querySelectorAll('img[data-i]')) i.setAttribute('src', imgs[i.getAttribute('data-i')] || ''); const h = box.outerHTML;
  const t = l.length === 1 && l[0].nodeName === 'TABLE' ? { kind: 'table', rows: tabRows(l[0]) } : selObj && od(selObj).spec ? { kind: 'chart', spec: od(selObj).spec } : selObj?.nodeName === 'IMG' ? imgPayload(selObj) : { kind: 'text', text: lines }; T.setClip({ ...t, html: h, own: 'texte' }); return { h, text: lines }; };
const tabRows = t => gridOf(t).map((r, i) => r.map((x, j) => { if (!x || x.r !== i || x.c !== j) return { text: '' }; const p = x.td.querySelector('p'), text = [...x.td.querySelectorAll('p')].map(q => q.textContent).join('\n'), bg = T.hex(x.td.style.backgroundColor), f = p ? runsOf(p)[0]?.f || F0 : F0; return { text, ...(f.b || t.rows[i].className === 'hd' ? { bold: true } : {}), ...(f.color ? { color: f.color } : {}), ...(bg ? { bg: '#' + bg } : {}), ...(p && ppOf(p).al ? { align: ppOf(p).al } : {}) }; }));
const imgPayload = i => ({ kind: 'image', src: imgs[i.getAttribute('data-i')], w: i.offsetWidth, h: i.offsetHeight });
const onCopy = e => { const d = copyData(); if (!d) return; e.preventDefault(); e.clipboardData.setData('text/html', d.h); e.clipboardData.setData('text/plain', d.text); if (e.type === 'cut' && !ro) edit(() => selObj ? rmObj() : delSel()); };
const pasteHtml = async h => { await loadUI(); if (doc) edit(() => pasteBlocks(UI.fromHtml(h, /data-trame="texte"/.test(h)))); };
const onPaste = async e => {
  e.preventDefault(); if (ro) return; const d = e.clipboardData, h = d.getData('text/html'), t = d.getData('text/plain'), plain = plainPaste; plainPaste = false; if (h && !plain) return pasteHtml(h); if (t) return edit(() => pasteBlocks(textBlocks(t))); const f = [...d.files].find(x => /^image\//.test(x.type)); if (f) return app.receive({ kind: 'image', ...await T.loadImage(f) }); if (T.clip) pasteBtn();
};
const copyBtn = async cutIt => { const d = copyData(); if (!d) return; await T.copy({ text: d.text, html: d.h }); if (cutIt) edit(() => selObj ? rmObj() : delSel()); };
const paintFmt = () => { const q = st(); if (!q.p) return; painter = { f: q.f, id: q.id, pp: ppOf(q.p), whole: q.s.col || q.s.p0 !== q.s.p1 || (!q.s.o0 && q.s.o1 === plen(q.p)) }; root.classList.add('paint'); T.toast('Sélectionnez le texte à mettre en forme (Échap pour annuler).'); };

/* ---------- Commandes de tableau ---------- */
const tctx = () => { const s = S(), td = tdOf(s?.p0); if (!td) return null; const t = tabOf(s.p0), g = gridOf(t); let r = 0, c = 0; g.some((row, i) => row.some((x, j) => x.td === td && (r = i, c = j, true))); const m = cells(s); return { t, g, td, r, c, nc: Math.max(...g.map(x => x.length)), r0: m ? m.r0 : r, r1: m ? m.r1 : r + td.rowSpan - 1, c0: m ? m.c0 : c, c1: m ? m.c1 : c + td.colSpan - 1, list: m ? m.list : [td] }; };
const blankTd = src => { const td = document.createElement('td'); if (src) { if (src.getAttribute('style')) td.setAttribute('style', src.getAttribute('style')); const p = src.querySelector('p'); td.append(newP(p?.className, [], p?.hasAttribute('data-l') ? null : p)); } else td.append(newP()); return td; };
const tedit = f => { const x = tctx(); if (!x) return; edit(() => { const td = f(x); if (td === null) return; if (!x.t.rows.length || ![...x.t.rows].some(r => r.cells.length)) return rmTable(x.t); const p = (td || (x.td.isConnected ? x.td : null) || x.t.rows[Math.min(x.r0, x.t.rows.length - 1)].cells[0] || x.t.querySelector('td')).querySelector('p'); if (p) setSel(p, 0); }); };
const rmTable = t => { const q = t.nextElementSibling; t.remove(); tail(); setSel(q?.nodeName === 'P' ? q : doc.lastElementChild, 0); };
const insRow = after => tedit(({ t, g, r0, r1, nc }) => { const k = after ? r1 + 1 : r0, tr = document.createElement('tr'); let first; for (let c = 0; c < nc;) { const up = g[k - 1]?.[c], dn = g[k]?.[c]; if (up && dn && up.td === dn.td) { up.td.rowSpan++; c += up.td.colSpan; continue; } const src = (after ? up || dn : dn || up).td, td = blankTd(src); if (src.closest('tr').className === 'hd' && after) td.style.backgroundColor = ''; td.colSpan = src.colSpan; if (src.colSpan === 1) td.removeAttribute('colspan'); tr.append(td); first = first || td; c += src.colSpan; } const ref = t.rows[k]; ref ? ref.before(tr) : t.tBodies[0].append(tr); return first; });
const insCol = after => tedit(({ t, g, c0, c1, r }) => { const k = after ? c1 + 1 : c0, done = new Set(); let first; for (let i = 0; i < g.length; i++) { const L = g[i][k - 1], q = g[i][k]; if (L && q && L.td === q.td) { if (!done.has(L.td)) { L.td.colSpan++; done.add(L.td); } continue; } const src = (after ? L || q : q || L); if (done.has(src.td)) continue; done.add(src.td); const td = blankTd(src.td); if (src.td.rowSpan > 1) td.rowSpan = src.td.rowSpan; const nx = [...t.rows[i].cells].find(x => g[i].findIndex(y => y.td === x) >= k); nx ? nx.before(td) : t.rows[i].append(td); if (i === r || !first) first = td; } const ws = colW(t), tot = ws.reduce((a, b) => a + b, 0); ws.splice(k, 0, ws[Math.min(after ? k - 1 : k, ws.length - 1)]); const s = ws.reduce((a, b) => a + b, 0), lim = Math.max(tot, textW()); setCols(t, s > lim ? ws.map(w => w * lim / s) : ws); return first; });
const cellBg = v => { const x = tctx(); if (x) edit(() => x.list.forEach(td => { td.style.backgroundColor = v || ''; if (!td.getAttribute('style')) td.removeAttribute('style'); })); };
const cellVal = v => { const x = tctx(); if (x) edit(() => x.list.forEach(td => { td.style.verticalAlign = v; if (!td.getAttribute('style')) td.removeAttribute('style'); })); };
let bCol = '#7F7F7F', bW = .75;
const cellTab = d => { const s = S(), t = tabOf(s.p0), l = [...t.querySelectorAll('td')], i = l.indexOf(tdOf(s.p0)) + d; if (i < 0) return; if (i >= l.length) return insRowEnd(t); const q = l[i].getElementsByTagName('p'), z = q[q.length - 1]; setSel(q[0], 0, z, plen(z)); T.refresh(); show(); };
const insRowEnd = t => { const l = t.rows[t.rows.length - 1]; setSel(l.cells[0].querySelector('p'), 0); insRow(true); };
const gridPanel = () => { const lab = $e('div', { class: 'note', text: 'Insérer un tableau' }), g = $e('div', { class: 'tx-grid' }); for (let i = 0; i < 80; i++) g.append($e('button', { type: 'button', 'data-i': String(i), 'aria-label': `${i % 10 + 1} x ${(i / 10 | 0) + 1}` })); const at = e => e.target.dataset.i == null ? null : [+e.target.dataset.i % 10, +e.target.dataset.i / 10 | 0]; g.addEventListener('mouseover', e => { const a = at(e); if (!a) return; lab.textContent = `${a[0] + 1} colonnes x ${a[1] + 1} lignes`; [...g.children].forEach((b, i) => b.classList.toggle('on', i % 10 <= a[0] && (i / 10 | 0) <= a[1])); }); g.addEventListener('click', e => { const a = at(e); if (a) { T.closePops(); addTable(a[1] + 1, a[0] + 1); } });
  return $e('div', { class: 'tx-gp' }, lab, g, $e('button', { type: 'button', class: 'c', text: 'Dimensions…', onclick: async () => { T.closePops(); const v = await T.form('Insérer un tableau', [{ id: 'c', label: 'Colonnes', type: 'number', value: 4, min: 1, max: 30, half: 1 }, { id: 'r', label: 'Lignes', type: 'number', value: 5, min: 1, max: 500, half: 1 }], 'Insérer'); if (v) addTable(Math.max(1, Math.min(500, v.r || 1)), Math.max(1, Math.min(30, v.c || 1))); } })); };
const addTable = (r, c) => { if (tdOf(S()?.p0)) T.toast('Le tableau est ajouté après le tableau en cours.'); edit(() => { const t = mkTable(r, c); insBlocks([t]); setSel(t.querySelector('p'), 0); }); T.tab('tab'); };

/* ---------- Objets : sélection, poignées, propriétés ---------- */
const pick = o => { if (selObj === o) return reframe(); selObj = o; over.textContent = ''; stc = null; if (o) { const r = document.createRange(); r.selectNode(o); const s = getSelection(); if (document.activeElement !== doc) doc.focus({ preventScroll: true }); s.removeAllRanges(); s.addRange(r); reframe(); T.tab(o.nodeName === 'IMG' ? 'img' : { shape: 'forme', chart: 'graph' }[o.getAttribute('data-o')] || T.shell.tab); } T.refresh(); };
const box = e => { const a = e.getBoundingClientRect(), b = paper.getBoundingClientRect(); return { x: (a.left - b.left) / zoom, y: (a.top - b.top) / zoom, w: a.width / zoom, h: a.height / zoom }; };
const frame = b => ({ left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' });
const reframe = () => { over.textContent = ''; if (!doc) return; if (selObj && !selObj.isConnected) selObj = null; if (!selObj) return marquee(); const f = $e('div', { class: 'tx-frame', style: frame(box(selObj)) }); if (!ro && (selObj.nodeName === 'IMG' || /shape|chart/.test(selObj.getAttribute('data-o')))) for (const h of ['nw', 'ne', 'sw', 'se', 'e', 's']) f.append($e('i', { class: h, 'data-h': h })); over.append(f); };
let mq = '';
const marquee = () => { if (selObj || !doc) return; const m = cells(); if (!m) { if (mq) { over.textContent = ''; mq = ''; } root.classList.remove('cellsel'); return; } const a = m.list.map(box), x = Math.min(...a.map(b => b.x)), y = Math.min(...a.map(b => b.y)), X = Math.max(...a.map(b => b.x + b.w)), Y = Math.max(...a.map(b => b.y + b.h)); mq = 'x'; root.classList.add('cellsel'); over.replaceChildren($e('div', { class: 'tx-cells', style: frame({ x, y, w: X - x, h: Y - y }) })); };
const objSize = (o, w, h) => { w = Math.max(8, Math.round(w)); h = Math.max(8, Math.round(h)); if (o.nodeName === 'IMG') { o.style.width = w + 'px'; o.style.height = h + 'px'; } else objSet(o, { w, h }); };
const objSet = (o, patch) => { o.setAttribute('data-d', JSON.stringify({ ...od(o), ...patch })); paint(o); };
const oedit = f => { const o = selObj; if (!o) return; edit(() => { f(o); }); selObj = o; stc = null; layNow(); reframe(); T.refresh(); };
const rmObj = () => { const o = selObj; selObj = null; over.textContent = ''; if (o.nodeName === 'DIV') { const q = o.nextElementSibling; o.remove(); tail(); return setSel(q?.nodeName === 'P' ? q : doc.lastElementChild, 0); } const p = closestP(o), i = offOf(p, o.parentNode, [...o.parentNode.childNodes].indexOf(o)), r = runsOf(p); fill(p, [...cut(r, 0, i), ...cut(r, i + 1)]); setSel(p, i); };
const delObj = () => { if (selObj) edit(rmObj); };
const setAl = v => { const o = selObj; if (!o) return; if (v === 'c') { oedit(o => { o.removeAttribute('class'); setPP(closestP(o), { al: 'center' }); }); } else oedit(o => { v ? o.className = v : o.removeAttribute('class'); if (!v && ppOf(closestP(o)).al === 'center') setPP(closestP(o), { al: null }); }); };
const alItems = () => [['Dans le texte', '', 'image'], ['Habillage, à gauche', 'fl', 'align-left'], ['Habillage, à droite', 'fr', 'align-right'], ['Centré sur la ligne', 'c', 'align-center']].map(([label, v, icon]) => ({ label, icon, checked: selObj && (v === 'c' ? cp('al') === 'center' && !selObj.className : v === selObj.className && v), run: () => setAl(v) }));
const openObj = async o => { const k = o.getAttribute('data-o'); if (k === 'chart') { const s = await T.chart.edit(od(o).spec); if (s) { selObj = o; oedit(o => objSet(o, { spec: s })); } } else if (k === 'shape') shapeText(o); else if (k === 'eq') eqDlg(o); else if (k === 'fn') noteDlg(o.getAttribute('data-id')); else if (k === 'toc') tocUpdate(o); else if (o.nodeName === 'IMG') imgProps(o); };
const putInline = o => edit(() => { insRuns([{ o, f: F0 }]); layNow(); });
const addImage = async i => { if (!i) return; const w0 = i.w || 400, h0 = i.h || 300, k = Math.min(1, textW() / w0, geo().C * .8 / h0), e = mkImg(addImg(i.src), w0 * k, h0 * k, '', i.alt); e.src = imgUrl(e.getAttribute('data-i')); putInline(e); pick(e); };
const addShape = id => { const c = col('a1'), op = T.shape(id).open, e = mkObj('shape', { id, w: 170, h: op ? 40 : 90, fill: op ? null : c, stroke: op ? c : null, sw: 1.5 }); putInline(e); pick(e); };
const addChart = async spec => { const s = await T.chart.edit({ ...(spec || T.chart.sample()), themeId: M.theme }, { ok: 'Insérer' }); if (s) { const w = Math.min(520, textW()); const e = mkObj('chart', { spec: s, w: Math.round(w), h: Math.round(w * .58) }); putInline(e); pick(e); } };

/* ---------- Liens, notes, commentaires, signets, table des matières ---------- */
const bmName = t => { const b = (t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '_').replace(/^_+|_+$/g, '') || 'signet').slice(0, 30); let n = b, i = 1; while (doc.querySelector(`p[data-bm="${n}"]`)) n = b + '_' + ++i; return /^\d/.test(n) ? '_' + n : n; };
const goTo = p => { if (!p) return; setSel(p, 0); const b = p.getBoundingClientRect(), v = scroll.getBoundingClientRect(); scroll.scrollTop += b.top - v.top - 30; draw(); T.refresh(); };
const follow = href => { if (href[0] === '#') { goTo([...doc.querySelectorAll('p[data-bm]')].find(p => p.getAttribute('data-bm') === href.slice(1))); } else if (/^(https?:|mailto:|tel:)/i.test(href)) window.open(href, '_blank', 'noopener'); };
const heads = () => ps().filter(p => /^h[1-3]$/.test(p.className) && p.textContent.trim());
const tocData = () => { ensurePages(); return heads().map(p => [+p.className[1], (p.getAttribute('data-n') ? p.getAttribute('data-n') + ' ' : '') + p.textContent.trim(), topOf(p)._pg || 1]); };

/* ---------- Volets et dialogues ---------- */
let olKey = '';
const outline = open => { if (!open && T.paneTitle !== 'Plan') return; const l = heads4(), key = l.map(p => p.className + p.textContent).join('|') + M.hnum; if (!open && key === olKey) return; olKey = key; const m = $e('div', { class: 'tx-ol' }, l.map((p, i) => $e('button', { type: 'button', class: p.className, text: (p.getAttribute('data-n') ? p.getAttribute('data-n') + ' ' : '') + p.textContent, onclick: () => goTo(heads4()[i]) })), l.length ? null : $e('p', { class: 'note', text: 'Les titres du document (styles Titre 1 à Titre 4) apparaissent ici.' })); if (T.paneTitle === 'Plan') document.querySelector('#pane .body').replaceChildren(m); else T.pane('Plan', m); };
const heads4 = () => ps().filter(p => keep(p) && p.textContent.trim());
const panes = () => { outline(); if (T.paneTitle === 'Commentaires') comPane(); };
const cm = v => n2(v / CM), pt = v => v == null ? 0 : n2(v * CM);
const LHS = [1, 1.1, 1.15, 1.5, 2, 2.5, 3];
const ALS = [{ value: 'left', label: 'Gauche' }, { value: 'center', label: 'Centré' }, { value: 'right', label: 'Droite' }, { value: 'justify', label: 'Justifié' }];
const styleSet = (id, d) => { edit(() => setMeta(m => m.styles[id] = { ...m.styles[id], ...d })); applyMeta(); relayout(); T.refresh(); };
const setPage = f => { edit(() => setMeta(m => f(m.page))); applyMeta(); relayout(); };
const setHf = f => { edit(() => setMeta(m => f(m.hf))); rev++; draw(); };
const numItems = () => [['En bas, au centre', 'f', 1, '{page}'], ['En bas, à droite', 'f', 2, '{page}'], ['En bas : Page X sur Y', 'f', 1, 'Page {page} sur {pages}'], ['En haut, à droite', 'h', 2, '{page}']].map(([label, k, i, t]) => ({ label, run: () => setHf(h => { for (const q of ['h', 'f']) h[q] = h[q].map(x => /\{page\}/.test(x) ? '' : x); h[k][i] = t; }) })).concat('-', { label: 'Retirer les numéros', run: () => setHf(h => { for (const q of ['h', 'f']) h[q] = h[q].map(x => /\{page\}/.test(x) ? '' : x); }) });
const langItems = () => [...Object.keys(LANGS).map(k => ({ label: LANGS[k], checked: M.lang === k, run: () => { edit(() => setMeta(m => m.lang = k)); applyMeta(); status(); } })), '-', { label: 'Correcteur du navigateur', checked: M.spell, run: () => setSpell() }];
const setSpell = () => { edit(() => setMeta(m => m.spell = !m.spell)); applyMeta(); status(); T.refresh(); };
const themePanel = () => $e('div', { class: 'menu' }, T.themes.map(t => { const c = themeCols(t.id); return $e('button', { type: 'button', class: t.id === M.theme ? 'on' : null, onclick: () => { T.closePops(); edit(() => setMeta(m => m.theme = t.id)); applyMeta(); relayout(); T.refresh(); } }, $e('span', { text: t.name, style: 'font-family:' + T.fontCss(t.fonts.head) }), $e('b', { class: 'tx-sw' }, ['dk2', 'a1', 'a2', 'a3', 'a4'].map(k => $e('i', { style: { background: '#' + c[k] } })))); }));

/* ---------- Application des réglages, vues ---------- */
let sheet;
const applyMeta = () => {
  resC = {}; const n = RS(), g = geo(), c = themeCols(), v = k => '#' + c[k], ch = s => `font-family:${T.fontCss(s.font)};font-size:${s.size}pt;color:${s.color};font-weight:${s.b ? 700 : 400};font-style:${s.i ? 'italic' : 'normal'};${s.u ? 'text-decoration:underline;' : ''}`, para = s => pCss({ sb: 0, ...s });
  let css = `.tx-doc,.tx-notes,.tx-hf{${ch(n)}--a1:${v('a1')};--tint:${T.mix(v('a1'), '#FFFFFF', .88)};--dk2:${v('dk2')}}.tx-doc p{${para(n)}}.tx-doc td p{margin-bottom:0;line-height:1.2}`; for (const id in STY) if (id !== 'normal') { const s = RS(id); css += `.tx-doc p.${id}{${ch(s)}${para(s)}}`; } css += `.tx-doc p[data-l]:not([data-e]){margin-bottom:${LSA}pt}`; sheet.textContent = css;
  doc.lang = M.lang; doc.spellcheck = M.spell; const w = g.l + textW() + g.r; paper.style.width = g.W + 'px'; doc.style.cssText = draft ? `width:${w}px;padding:20px ${g.r}px 200px ${g.l}px` : `width:${w}px;padding:${g.t}px ${g.r}px 0 ${g.l}px`; bands.style.cssText = `--ml:${g.l}px;--mr:${g.r}px`; sizer.style.width = g.W * zoom + 'px'; paper.classList.toggle('cols', !draft && M.page.cols > 1);
};
const setZoom = z => { const k = scroll.scrollTop / zoom; zoom = app.zoom = Math.max(.25, Math.min(3, z)); paper.style.transform = zoom === 1 ? '' : `scale(${zoom})`; sizer.style.width = geo().W * zoom + 'px'; sizer.style.height = draft ? (zoom === 1 ? '' : paper.offsetHeight * zoom + 'px') : pages.H * zoom + 'px'; scroll.scrollTop = k * zoom; bandKey = ''; draw(); reframe(); };
const setDraft = v => { if (v === draft) return; commit(); draft = v; root.classList.toggle('draft', v); applyMeta(); relayout(); show(); T.refresh(); };
const setRo = v => { ro = v; doc.contentEditable = String(!v); root.classList.toggle('ro', v); status(); T.refresh(); };
const setFocus = v => { document.documentElement.classList.toggle('tx-focus', v); root.querySelector('.tx-exit')?.remove(); if (v) { T.pane(null); root.append($e('button', { type: 'button', class: 'tx-exit', text: 'Quitter la concentration (Échap)', onclick: () => setFocus(false) })); } dispatchEvent(new Event('resize')); doc.focus({ preventScroll: true }); };

/* ---------- Impression : les pages affichées sont recopiées une à une, la page imprimée est identique à l'écran ---------- */

/* ---------- Souris ---------- */
let colR = null, drag = null, autoZ = 0;
const nearCol = e => { const td = e.target.closest?.('.tx-doc td'); if (!td || ro) return null; const r = td.getBoundingClientRect(), t = td.closest('table'), R = Math.abs(e.clientX - r.right) < 5, L = Math.abs(e.clientX - r.left) < 5; if (!R && !L) return null; const g = gridOf(t), row = g[td.parentNode.rowIndex], c = row.findIndex(x => x.td === td); const k = R ? c + td.colSpan - 1 : c - 1; return k < 0 ? null : { t, k }; };
const onMove = e => { if (drag) return; const n = e.buttons ? null : nearCol(e); if (!!n !== !!colR) root.classList.toggle('colr', !!n); colR = n; };
const track = (e, move, up) => { e.preventDefault(); drag = true; const k = new AbortController(), o = { signal: k.signal }; addEventListener('mousemove', move, o); addEventListener('mouseup', u => { k.abort(); drag = false; up(u); }, o); };
const onDown = e => {
  if (e.button) return; const t = e.target, h = t.dataset?.h;
  if (h && selObj) { const o = selObj, b = box(o), x = e.clientX, y = e.clientY, f = over.firstChild; let w = b.w, H = b.h; return track(e, m => { let dx = (m.clientX - x) / zoom, dy = (m.clientY - y) / zoom; if (h.includes('w')) dx = -dx; if (h[0] === 'n') dy = -dy; w = Math.max(12, b.w + (h === 's' ? 0 : dx)); H = Math.max(12, b.h + (h === 'e' ? 0 : dy)); if (h.length === 2 && !m.shiftKey) { const k = Math.max(w / b.w, H / b.h); w = b.w * k; H = b.h * k; } if (o.nodeName === 'IMG' || h !== 's') w = Math.min(w, textW()); if (h.length === 2 && !m.shiftKey) H = w * b.h / b.w; f.style.width = w + 'px'; f.style.height = H + 'px'; }, () => oedit(o => objSize(o, w, H))); }
  if (colR) { const { t: tb, k } = colR, ws = colW(tb), x = e.clientX, b = box(tb), left = ws.slice(0, k + 1).reduce((a, v) => a + v, 0), g = $e('div', { class: 'tx-guide', style: { left: b.x + left + 'px', top: b.y + 'px', height: b.h + 'px' } }); over.append(g); let d = 0; return track(e, m => { d = Math.max(16 - ws[k], (m.clientX - x) / zoom); if (k + 1 < ws.length && !m.shiftKey) d = Math.min(d, ws[k + 1] - 16); else d = Math.min(d, textW() * 1.1 - ws.reduce((a, v) => a + v, 0)); g.style.left = b.x + left + d + 'px'; }, u => { g.remove(); if (Math.abs(d) > 1) edit(() => { ws[k] += d; if (k + 1 < ws.length && !u.shiftKey) ws[k + 1] -= d; setCols(tb, ws); }); }); }
  const o = t.closest?.('.tx-doc img,.tx-doc [data-o]'); if (o) { if (o.getAttribute('data-o') === 'toc') { const l = t.closest('[data-i]'); e.preventDefault(); if (l) return goTo(heads()[+l.dataset.i]); return pick(o); } e.preventDefault(); return pick(o); }
  if (selObj && !over.contains(t)) pick(null); const p = (t === doc || t.nodeName === 'TD' ? document.elementFromPoint(e.clientX + 26 * zoom, e.clientY) || t : t).closest?.('.tx-doc p[data-l=c]'); if (p && !ro) { if (e.clientX < p.getBoundingClientRect().left + 2) { e.preventDefault(); return edit(() => { p.hasAttribute('data-ck') ? p.removeAttribute('data-ck') : p.setAttribute('data-ck', '1'); struct = true; }); } }
  if (t === scroll || t === sizer || t === paper || t === doc) { const l = doc.lastElementChild; if (l && e.clientY > l.getBoundingClientRect().bottom) { e.preventDefault(); if (l.nodeName === 'P') setSel(l, plen(l)); T.refresh(); } }
};
const onClick = e => { const a = e.target.closest?.('.tx-doc a'); if (a) { e.preventDefault(); if (e.ctrlKey || e.metaKey || ro) follow(a.getAttribute('href')); } };
const onDbl = e => { const t = e.target, hf = t.closest?.('.tx-top,.tx-bot'), fn = t.closest?.('[data-fn]'); if (fn) return noteDlg(fn.dataset.fn); if (hf) return hfDlg(); const o = t.closest?.('.tx-frame') ? selObj : t.closest?.('.tx-doc img,.tx-doc [data-o]'); if (o && !ro) { e.preventDefault(); openObj(o); } };
const onCtx = e => {
  if (e.shiftKey) return; const t = e.target; if (!t.closest('.tx-doc,.tx-over')) return; e.preventDefault(); const o = t.closest('.tx-frame') ? selObj : t.closest('img,[data-o]'), at = { x: e.clientX, y: e.clientY }, cc = [{ label: 'Couper', icon: 'scissors', key: 'Ctrl+X', run: () => copyBtn(true) }, { label: 'Copier', icon: 'copy', key: 'Ctrl+C', run: () => copyBtn() }, { label: 'Coller', icon: 'clipboard-paste', key: 'Ctrl+V', run: () => pasteBtn() }, { label: 'Coller le texte seul', key: 'Ctrl+Maj+V', run: () => pasteBtn(true) }, '-'];
  if (o) { pick(o); const k = o.getAttribute('data-o'); return T.menu(at, [...cc, { label: k === 'toc' ? 'Actualiser la table' : k === 'fn' ? 'Modifier la note…' : k === 'eq' ? "Modifier l'équation…" : k === 'chart' ? 'Modifier le graphique…' : k ? 'Texte de la forme…' : "Propriétés de l'image…", icon: 'square-pen', run: () => openObj(o) }, !/toc|fn|eq/.test(k || '') && { label: 'Position', icon: 'wrap-text', items: alItems() }, !/toc|fn|eq/.test(k || '') && { label: 'Légende…', icon: 'captions', run: () => caption(k === 'chart' ? 'Graphique' : 'Figure') }, { label: 'Supprimer', icon: 'trash-2', key: 'Suppr', run: delObj }]); }
  onSel(); const a = t.closest('a'), td = t.closest('td'), li = isNum(st().l);
  T.menu(at, [...cc, a && { label: 'Ouvrir le lien', icon: 'link', key: 'Ctrl+clic', run: () => follow(a.getAttribute('href')) }, { label: a ? 'Modifier le lien…' : 'Lien…', icon: 'link', run: linkDlg }, { label: 'Commentaire…', icon: 'message-square-plus', run: comDlg }, { label: 'Paragraphe…', icon: 'pilcrow', run: paraDlg }, li && { label: 'Recommencer à 1', icon: 'list-ordered', run: () => relist(true) }, li && { label: 'Continuer la liste précédente', run: () => relist(false) }, ...(td ? ['-', { label: 'Lignes et colonnes', icon: 'table-2', items: rcItems() }, { label: 'Fusionner les cellules', icon: 'table-cells-merge', disabled: !cells(), run: mergeCells }, { label: 'Propriétés du tableau…', icon: 'table-properties', run: tabProps }] : []), '-', { label: "Orthographe : Maj + clic droit", disabled: true }]);
};
const rcItems = () => [{ label: 'Ligne au-dessus', run: () => insRow(false) }, { label: 'Ligne en dessous', run: () => insRow(true) }, { label: 'Colonne à gauche', run: () => insCol(false) }, { label: 'Colonne à droite', run: () => insCol(true) }, '-', { label: 'Supprimer les lignes', icon: 'trash-2', run: delRows }, { label: 'Supprimer les colonnes', icon: 'trash-2', run: delCols }, { label: 'Supprimer le tableau', icon: 'trash-2', run: () => { const x = tctx(); if (x) edit(() => rmTable(x.t)); } }];

/* ---------- Envois vers les autres outils ---------- */
const outlineItems = () => { let h = 0; const out = []; for (const p of doc.children) { if (p.nodeName !== 'P') continue; const t = p.textContent.trim(); if (!t) continue; if (p.className === 'title' || keep(p)) { h = p.className === 'title' ? 1 : +p.className[1]; out.push({ level: h, text: t }); } else if (p.hasAttribute('data-l') && h) out.push({ level: h + 1 + (+p.getAttribute('data-lv') || 0), text: t }); } return out; };
const sendItems = () => { const x = tctx(), d = selObj && od(selObj), hs = outlineItems(), s = S(); return [{ label: 'Tableau vers Calcul', icon: 'table-2', disabled: !x, run: () => T.sendTo('calcul', { kind: 'table', rows: tabRows(x.t) }) }, { label: 'Tableau vers Diapo', icon: 'presentation', disabled: !x, run: () => T.sendTo('diapo', { kind: 'table', rows: tabRows(x.t) }) }, { label: 'Graphique vers Diapo', icon: 'chart-column', disabled: !d?.spec, run: () => T.sendTo('diapo', { kind: 'chart', spec: d.spec }) }, { label: 'Graphique vers Calcul', icon: 'chart-column', disabled: !d?.spec, run: () => T.sendTo('calcul', { kind: 'chart', spec: d.spec }) }, { label: 'Image vers Diapo', icon: 'image', disabled: selObj?.nodeName !== 'IMG', run: () => T.sendTo('diapo', imgPayload(selObj)) }, { label: 'Texte sélectionné vers Diapo', icon: 'type', disabled: !s || s.col, run: () => T.sendTo('diapo', { kind: 'text', text: copyData()?.text || '' }) }, { label: 'Plan du document vers Diapo', icon: 'list-tree', disabled: !hs.length, run: () => T.sendTo('diapo', { kind: 'outline', items: hs }) }]; };

/* ---------- Rubans ---------- */
const inTab = () => !!st().td, isO = k => () => !!selObj && (k === 'img' ? selObj.nodeName === 'IMG' : selObj.getAttribute('data-o') === k), od0 = k => selObj ? od(selObj)[k] : null;
const szG = k => ({ label: 'Taille', controls: [{ t: 'num', tip: 'Largeur (cm)', width: 56, min: .3, max: 60, step: .5, value: () => selObj ? n2(selObj.offsetWidth / MM / 10) : null, run: v => oedit(o => { const r = o.offsetHeight / o.offsetWidth, w = v * 10 * MM; objSize(o, w, k ? w * r : o.offsetHeight); }) }, { t: 'num', tip: 'Hauteur (cm)', width: 56, min: .3, max: 60, step: .5, value: () => selObj ? n2(selObj.offsetHeight / MM / 10) : null, run: v => oedit(o => { const r = o.offsetWidth / o.offsetHeight, h = v * 10 * MM; objSize(o, k ? h * r : o.offsetWidth, h); }) }] }), posG = cap => ({ label: 'Position', controls: [{ t: 'menu', icon: 'wrap-text', label: 'Position', text: true, items: alItems }, { icon: 'captions', tip: 'Légende', run: () => caption(cap) }, { icon: 'trash-2', tip: 'Supprimer', run: delObj }] });
const al = (icon, v, label, key) => ({ icon, tip: label, key, active: () => (cp('al') || 'left') === v, run: () => pfmt({ al: v }) });
const mk = (icon, k, tip, key) => ({ icon, tip, key, active: () => !!cf(k), run: () => tog(k) });
const app = {
  id: 'texte', root: null, zoom: 1,
  formats: [{ ext: 'docx', label: 'Document Word', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }, { ext: 'html', label: 'Page web autonome', mime: 'text/html' }, { ext: 'txt', label: 'Texte brut', mime: 'text/plain' }, { ext: 'md', label: 'Markdown', mime: 'text/markdown' }],
  setZoom, fit: () => { if (!T.m) return setZoom(Math.min(2, (scroll.clientWidth - 24) / geo().W)); /* téléphone : on cadre sur le texte, sans les marges de la page */ const g = geo(), w = g.W - g.l - g.r + 24; setZoom(Math.min(1.2, scroll.clientWidth / w)); scroll.scrollLeft = 12 + (g.l - 12) * zoom; }, themeId: () => M.theme,
  ribbon: [
    { id: 'home', label: 'Accueil', groups: [
      { label: 'Presse-papiers', controls: [{ icon: 'clipboard-paste', tip: 'Coller', key: 'Ctrl+V', run: () => pasteBtn() }, { icon: 'scissors', tip: 'Couper', key: 'Ctrl+X', run: () => copyBtn(true) }, { icon: 'copy', tip: 'Copier', key: 'Ctrl+C', run: () => copyBtn() }, { icon: 'paintbrush', tip: 'Reproduire la mise en forme', key: 'Ctrl+Maj+C', active: () => !!painter, run: paintFmt }] },
      { label: 'Style', controls: [{ t: 'select', tip: 'Style de paragraphe', width: 86, value: () => st().id, options: () => [...Object.keys(STY).map(id => ({ value: id, label: STY[id].n, style: `font-family:${T.fontCss(RS(id).font)};font-size:${Math.min(17, RS(id).size)}px;${RS(id).b ? 'font-weight:700;' : ''}${RS(id).i ? 'font-style:italic;' : ''}color:${RS(id).color}` })), { value: '*mod', label: 'Modifier le style actuel…' }, { value: '*sel', label: 'Mettre à jour selon la sélection' }], run: v => v === '*mod' ? styleDlg(st().id) : v === '*sel' ? styleFrom() : setStyle(v) }] },
      { label: 'Police', controls: [{ t: 'select', tip: 'Police', width: 88, value: () => cf('font'), options: () => { const c = cf('font'), l = T.fonts.map(f => ({ value: f.name, label: f.name, style: 'font-family:' + f.css.replace(/"/g, "'") })); return l.some(x => x.value === c) ? l : [{ value: c, label: c }, ...l]; }, run: v => fmt({ font: v }) }, { t: 'num', tip: 'Taille', width: 48, min: 1, max: 400, value: () => cf('size'), options: () => T.fontSizes, run: v => fmt({ size: v }) }, mk('bold', 'b', 'Gras', 'Ctrl+B'), mk('italic', 'i', 'Italique', 'Ctrl+I'), mk('underline', 'u', 'Souligné', 'Ctrl+U'), mk('strikethrough', 's', 'Barré'), { t: 'color', icon: 'baseline', tip: 'Couleur du texte', none: 'Automatique', value: () => cf('color'), run: v => fmt({ color: v }) }, { t: 'color', icon: 'highlighter', tip: 'Surlignage', none: 'Aucun', value: () => st().f.hl, run: v => fmt({ hl: v }) }, { t: 'menu', icon: 'case-sensitive', tip: 'Autres effets de texte', items: () => [{ label: 'Exposant', icon: 'superscript', key: 'Ctrl+Maj+=', checked: st().f.va === 'super', run: () => fmt({ va: st().f.va === 'super' ? null : 'super' }) }, { label: 'Indice', icon: 'subscript', key: 'Ctrl+=', checked: st().f.va === 'sub', run: () => fmt({ va: st().f.va === 'sub' ? null : 'sub' }) }, { label: 'Petites majuscules', checked: st().f.caps === 'small', run: () => fmt({ caps: st().f.caps === 'small' ? null : 'small' }) }, { label: 'Tout en majuscules', checked: st().f.caps === 'all', run: () => fmt({ caps: st().f.caps === 'all' ? null : 'all' }) }, '-', { title: 'Changer la casse (Maj+F3)' }, ...CASES.map(([label], i) => ({ label, run: () => setCase(i) })), '-', { label: 'Effacer la mise en forme', icon: 'remove-formatting', key: 'Ctrl+Espace', run: clearF }] }] },
      { label: 'Alignement', controls: [al('align-left', 'left', 'Aligner à gauche', 'Ctrl+Maj+G'), al('align-center', 'center', 'Centrer', 'Ctrl+E'), al('align-right', 'right', 'Aligner à droite', 'Ctrl+Maj+D'), al('align-justify', 'justify', 'Justifier', 'Ctrl+J')] },
      { label: 'Paragraphe', controls: [{ t: 'split', icon: 'list', tip: 'Puces', key: 'Ctrl+Maj+L', active: () => /^[bdkf]$/.test(st().l || ''), run: () => setList(/^[bdkf]$/.test(st().l || '') ? st().l : 'b'), items: () => ['b', 'd', 'k', 'f', 'c'].map(k => ({ label: LISTS[k][0] + '  ' + LISTS[k][1].join(' '), checked: st().l === k, run: () => st().l !== k && setList(k) })) }, { t: 'split', icon: 'list-ordered', tip: 'Numérotation', active: () => isNum(st().l), run: () => setList(isNum(st().l) ? st().l : 'n'), items: () => [...'npmra'].map(k => ({ label: LISTS[k][0], checked: st().l === k, run: () => st().l !== k && setList(k) })).concat('-', { label: 'Recommencer à 1', disabled: !isNum(st().l), run: () => relist(true) }, { label: 'Continuer la liste précédente', disabled: !isNum(st().l), run: () => relist(false) }, '-', { label: 'Numéroter les titres', checked: M.hnum, run: () => { edit(() => { setMeta(m => m.hnum = !m.hnum); struct = true; }); relayout(); } }) },
        { t: 'menu', icon: 'arrow-up-down', tip: 'Retrait, interligne et espacement', items: () => [{ label: 'Augmenter le retrait', icon: 'indent-increase', key: 'Tab', run: () => indent(1) }, { label: 'Diminuer le retrait', icon: 'indent-decrease', key: 'Maj+Tab', run: () => indent(-1) }, '-', ...LHS.map(v => ({ label: String(v).replace('.', ','), checked: cp('lh') === v, run: () => pfmt({ lh: v }) })), '-', { label: (cp('sb') > 0 ? "Retirer" : 'Ajouter') + " l'espace avant", run: () => pfmt({ sb: cp('sb') > 0 ? 0 : 12 }) }, { label: (cp('sa') > 0 ? 'Retirer' : 'Ajouter') + " l'espace après", run: () => pfmt({ sa: cp('sa') > 0 ? 0 : 8 }) }, '-', { label: 'Paragraphe…', icon: 'pilcrow', run: paraDlg }] },
        { t: 'menu', icon: 'square-dashed', tip: 'Bordure et trame', items: () => [['Aucune', null], ['Bas', 'b'], ['Haut', 't'], ['Haut et bas', 'tb'], ['Gauche', 'l'], ['Encadrement', 'trbl']].map(([label, k]) => ({ label, run: () => pfmt({ bd: k ? { ...Object.fromEntries([...k].map(x => [x, 1])), c: bCol, w: bW } : null }) })).concat('-', { label: 'Couleur de bordure', items: bdCols() }, { label: 'Trame de fond…', icon: 'paint-bucket', run: () => T.popover({ x: innerWidth / 2 - 110, y: 70 }, T.paletteEl({ value: ppOf(st().p).bg, none: 'Aucune', run: v => pfmt({ bg: v }) })) }) }] },
      { label: 'Édition', controls: [{ icon: 'search', tip: 'Rechercher', key: 'Ctrl+F', run: () => findPane() }] }] },
    { id: 'ins', label: 'Insertion', groups: [
      { label: 'Contenu', controls: [{ t: 'panel', icon: 'table-2', label: 'Tableau', text: true, render: gridPanel }, { icon: 'image', label: 'Image', text: true, run: async () => addImage(await T.pickImage()) }, { icon: 'chart-column', label: 'Graphique', text: true, run: () => addChart() }, { t: 'panel', icon: 'shapes', label: 'Formes', text: true, render: () => T.shapesEl(addShape) }] },
      { label: 'Références', controls: [{ icon: 'link', tip: 'Lien', key: 'Ctrl+Alt+K', run: linkDlg }, { icon: 'bookmark', tip: 'Signet', run: bmDlg }, { icon: 'list-tree', tip: 'Table des matières (insérer ou actualiser)', run: addToc }, { icon: 'footprints', tip: 'Note de bas de page', key: 'Ctrl+Alt+B', run: () => noteDlg() }, { icon: 'captions', tip: 'Légende numérotée', run: () => caption() }, { icon: 'message-square-plus', tip: 'Commentaire', key: 'Ctrl+Alt+M', run: comDlg }] },
      { label: 'Texte', controls: [{ t: 'panel', icon: 'omega', tip: 'Symboles', render: symPanel }, { icon: 'sigma', tip: 'Équation', run: () => eqDlg() }, { t: 'menu', icon: 'calendar', tip: 'Date et heure', items: () => { const d = new Date(); return [d.toLocaleDateString('fr-FR'), d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }), d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }), d.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })].map(t => ({ label: t, run: () => edit(() => insText(t)) })); } }, { icon: 'minus', tip: 'Trait horizontal', run: () => edit(() => { const p = newP(); setPP(p, { bd: { b: 1, c: '#A6A6A6', w: .75 } }); insBlocks([p, newP()]); }) }, { icon: 'between-horizontal-start', tip: 'Saut de page', key: 'Ctrl+Entrée', run: () => pageBreak() }] },
      { label: 'Envoyer', controls: [{ t: 'menu', icon: 'send', tip: 'Envoyer', label: 'Envoyer', items: sendItems }] }] },
    { id: 'page', label: 'Page', groups: [
      { label: 'Format', controls: [{ t: 'menu', icon: 'file', label: 'Format', text: true, items: () => Object.keys(PAGES).map(k => ({ label: `${k} (${PAGES[k].map(v => String(v / 10).replace('.', ',')).join(' x ')} cm)`, checked: M.page.fmt === k, run: () => setPage(p => { const [a, b] = PAGES[k], land = p.w > p.h; p.fmt = k; p.w = land ? b : a; p.h = land ? a : b; }) })) }, { icon: 'rectangle-vertical', tip: 'Portrait', active: () => M.page.h >= M.page.w, run: () => M.page.w > M.page.h && setPage(turn) }, { icon: 'rectangle-horizontal', tip: 'Paysage', active: () => M.page.w > M.page.h, run: () => M.page.w <= M.page.h && setPage(turn) }, { t: 'menu', icon: 'scan-text', label: 'Marges', text: true, items: () => MARGES.map(([label, t, b, l, r]) => ({ label, checked: M.page.mt === t && M.page.ml === l, run: () => setPage(p => Object.assign(p, { mt: t, mb: b, ml: l, mr: r })) })).concat('-', { label: 'Personnalisées…', run: margDlg }) }, { t: 'menu', icon: 'columns-2', label: 'Colonnes', text: true, items: () => [1, 2, 3].map(n => ({ label: n + (n > 1 ? ' colonnes' : ' colonne'), checked: (M.page.cols || 1) === n, run: () => setPage(p => p.cols = n) })) }] },
      { label: 'En-tête', controls: [{ icon: 'panel-top', label: 'En-tête et pied', text: true, run: hfDlg }, { t: 'menu', icon: 'hash', tip: 'Numéros de page', items: numItems }] },
      { label: 'Thème', controls: [{ t: 'panel', icon: 'palette', label: 'Thème', text: true, render: themePanel }, { icon: 'between-horizontal-start', tip: 'Saut de page', key: 'Ctrl+Entrée', run: () => pageBreak() }] }] },
    { id: 'rev', label: 'Révision', groups: [
      { label: 'Vérification', controls: [{ icon: 'spell-check', label: 'Orthographe', text: true, tip: 'Correcteur du navigateur (Maj + clic droit pour les suggestions)', active: () => M.spell, run: setSpell }, { t: 'menu', icon: 'languages', tip: 'Langue', items: langItems }, { icon: 'sparkles', tip: 'Correction automatique (guillemets, listes, liens)', active: () => M.auto, run: () => { edit(() => setMeta(m => m.auto = !m.auto)); T.refresh(); } }, { icon: 'calculator', label: 'Statistiques', text: true, run: stats }] },
      { label: 'Commentaires', controls: [{ icon: 'message-square-plus', label: 'Commenter', text: true, run: comDlg }, { icon: 'message-square', tip: 'Afficher les commentaires', active: () => T.paneTitle === 'Commentaires', run: () => T.paneTitle === 'Commentaires' ? T.pane(null) : comPane(true) }] },
      { label: 'Recherche', controls: [{ icon: 'replace', label: 'Remplacer', text: true, key: 'Ctrl+H', run: () => findPane(true) }] }] },
    { id: 'tab', label: 'Tableau', when: inTab, groups: [
      { label: 'Style', controls: [{ t: 'select', tip: 'Style de tableau', width: 110, value: () => tabOf(st().p)?.getAttribute('data-ts'), options: () => Object.keys(TS).map(k => ({ value: k, label: TS[k] })), run: v => { const x = tctx(); if (x) edit(() => { x.t.setAttribute('data-ts', v); }); } }, { t: 'color', icon: 'paint-bucket', tip: 'Couleur de cellule', none: 'Aucune', value: () => st().td && T.hex(st().td.style.backgroundColor), run: cellBg }, { t: 'menu', icon: 'grid-2-x-2', tip: 'Bordures', items: () => [['Toutes', 'all'], ['Aucune', 'none'], ['Extérieures', 'out'], ['Intérieures horizontales', 'h'], ['Intérieures verticales', 'v'], ['Haut', 't'], ['Bas', 'b']].map(([label, k]) => ({ label, run: () => cellBd(k) })).concat('-', { label: 'Couleur', items: bdCols() }, { label: 'Épaisseur', items: [.5, .75, 1.5, 2.25, 3].map(v => ({ label: String(v).replace('.', ',') + ' pt', checked: bW === v, run: () => { bW = v; } })) }) }] },
      { label: 'Lignes et colonnes', controls: [{ icon: 'between-horizontal-start', tip: 'Ajouter une ligne en dessous', run: () => insRow(true) }, { icon: 'between-vertical-start', tip: 'Ajouter une colonne à droite', run: () => insCol(true) }, { t: 'menu', icon: 'table-2', tip: 'Insérer ou supprimer', items: rcItems }, { icon: 'table-cells-merge', tip: 'Fusionner les cellules', disabled: () => !cells(), run: mergeCells }, { icon: 'table-cells-split', tip: 'Fractionner la cellule', run: splitCell }] },
      { label: 'Cellule', controls: [{ t: 'menu', icon: 'align-vertical-justify-center', tip: 'Alignement vertical', items: () => [['Haut', ''], ['Milieu', 'middle'], ['Bas', 'bottom']].map(([label, v]) => ({ label, checked: (st().td?.style.verticalAlign || '') === v, run: () => cellVal(v) })) }, { icon: 'fold-horizontal', tip: 'Uniformiser les colonnes', run: () => tedit(({ t }) => { const w = colW(t), s = w.reduce((a, b) => a + b, 0) / w.length; setCols(t, w.map(() => s)); }) }, { icon: 'arrow-down-a-z', tip: 'Trier', run: sortTab }, { icon: 'sigma', tip: 'Somme des cellules au-dessus', run: sumCol }, { icon: 'table-properties', tip: 'Propriétés du tableau', run: tabProps }, { t: 'menu', icon: 'send', tip: 'Envoyer le tableau', items: () => sendItems().slice(0, 2) }] }] },
    { id: 'img', label: 'Image', when: isO('img'), groups: [szG(true), posG('Figure'), { label: 'Image', controls: [{ icon: 'square-pen', label: 'Texte alternatif', text: true, run: () => imgProps(selObj) }, { icon: 'replace', tip: "Remplacer l'image", run: async () => { const o = selObj, i = await T.pickImage(); if (i && o) { selObj = o; oedit(o => { const id = addImg(i.src), w = o.offsetWidth; o.setAttribute('data-i', id); o.src = imgUrl(id); objSize(o, w, w * i.h / i.w); }); } } }] }] },
    { id: 'forme', label: 'Forme', when: isO('shape'), groups: [{ label: 'Style', controls: [{ t: 'color', icon: 'paint-bucket', tip: 'Remplissage', none: 'Aucun', value: () => od0('fill'), run: v => oedit(o => objSet(o, { fill: v })) }, { t: 'color', icon: 'square-dashed', tip: 'Contour', none: 'Aucun', value: () => od0('stroke'), run: v => oedit(o => objSet(o, { stroke: v })) }, { t: 'num', tip: 'Épaisseur du contour', width: 48, min: .25, max: 20, value: () => od0('sw'), options: () => [.5, 1, 1.5, 2.25, 3, 4.5, 6], run: v => oedit(o => objSet(o, { sw: v, stroke: od(o).stroke || '#17211E' })) }, { icon: 'type', label: 'Texte', text: true, run: () => shapeText(selObj) }, { t: 'panel', icon: 'shapes', tip: 'Changer de forme', render: () => T.shapesEl(id => oedit(o => objSet(o, { id }))) }] }, szG(), posG('Figure')] },
    { id: 'graph', label: 'Graphique', when: isO('chart'), groups: [{ label: 'Données', controls: [{ icon: 'square-pen', label: 'Modifier', text: true, run: () => openObj(selObj) }, { t: 'menu', icon: 'chart-column', tip: 'Type', items: () => T.chart.types.map(t => ({ label: t.name, icon: t.icon, run: () => oedit(o => objSet(o, { spec: { ...od(o).spec, type: t.id } })) })) }] }, szG(), posG('Graphique'), { label: 'Envoyer', controls: [{ t: 'menu', icon: 'send', tip: 'Envoyer', items: () => sendItems().slice(2, 4) }] }] },
    { id: 'aff', label: 'Affichage', groups: [
      { label: 'Vue', controls: [{ icon: 'file-text', label: 'Page', text: true, active: () => !draft, run: () => setDraft(false) }, { icon: 'letter-text', label: 'Brouillon', text: true, tip: 'Vue continue, plus rapide pour les longs documents', active: () => draft, run: () => setDraft(true) }, { icon: 'book-open', label: 'Lecture', text: true, active: () => ro, run: () => setRo(!ro) }, { icon: 'maximize', label: 'Concentration', text: true, run: () => setFocus(true) }] },
      { label: 'Afficher', controls: [{ icon: 'list-tree', label: 'Plan', text: true, active: () => T.paneTitle === 'Plan', run: () => T.paneTitle === 'Plan' ? T.pane(null) : outline(true) }, { icon: 'pilcrow', tip: 'Marques de paragraphe', active: () => marks, run: () => { marks = !marks; root.classList.toggle('marks', marks); T.refresh(); } }, { icon: 'zoom-in', tip: 'Ajuster à la largeur', run: () => { app.fit(); T.refresh(); } }] }] }],
  shortcuts: [
    ...[['Ctrl+B', 'b', 'Gras'], ['Ctrl+G', 'b', 'Gras (Word)'], ['Ctrl+I', 'i', 'Italique'], ['Ctrl+U', 'u', 'Souligné']].map(([keys, k, label]) => ({ keys, label, run: () => tog(k) })),
    ...[['Ctrl+Maj+G', 'left', 'Aligner à gauche'], ['Ctrl+E', 'center', 'Centrer'], ['Ctrl+Maj+D', 'right', 'Aligner à droite'], ['Ctrl+J', 'justify', 'Justifier']].map(([keys, v, label]) => ({ keys, label, run: () => pfmt({ al: v }) })),
    { keys: 'Ctrl+Alt+1 à 4', label: 'Titres 1 à 4' }, { keys: 'Ctrl+Alt+0', label: 'Style Normal' }, { keys: 'Ctrl+Maj+N', label: 'Style Normal', run: () => setStyle('normal') }, { keys: 'Alt+Maj+ArrowLeft', label: 'Hausser le titre', run: () => level(-1) }, { keys: 'Alt+Maj+ArrowRight', label: 'Abaisser le titre', run: () => level(1) }, { keys: 'Ctrl+Maj+L', label: 'Puces', run: () => setList('b') },
    { keys: 'Ctrl+Enter', label: 'Saut de page', run: () => pageBreak() }, { keys: 'Maj+Enter', label: 'Saut de ligne' }, { keys: 'Ctrl+ ', label: 'Effacer la mise en forme' }, { keys: 'Ctrl+Espace', label: 'Effacer la mise en forme', run: clearF }, { keys: 'Maj+F3', label: 'Changer la casse', run: () => setCase(caseI = (caseI + 1) % 3) },
    { keys: 'Ctrl+=', label: 'Indice', run: () => fmt({ va: st().f.va === 'sub' ? null : 'sub' }) }, { keys: 'Ctrl+Maj++', label: 'Exposant', run: () => fmt({ va: st().f.va === 'super' ? null : 'super' }) }, { keys: 'Ctrl+Maj+=', label: 'Exposant', run: () => fmt({ va: st().f.va === 'super' ? null : 'super' }) }, { keys: 'Ctrl+Maj+>', label: 'Agrandir la police', run: () => grow(1) }, { keys: 'Ctrl+<', label: 'Réduire la police', run: () => grow(-1) },
    { keys: 'Ctrl+Maj+C', label: 'Reproduire la mise en forme', run: paintFmt }, { keys: 'Ctrl+Maj+V', label: 'Coller le texte seul' }, { keys: 'Ctrl+F', label: 'Rechercher', run: () => findPane() }, { keys: 'Ctrl+H', label: 'Remplacer', run: () => findPane(true) }, { keys: 'Ctrl+Alt+K', label: 'Lien', run: linkDlg }, { keys: 'Ctrl+Alt+B', label: 'Note de bas de page', run: () => noteDlg() }, { keys: 'Ctrl+Alt+M', label: 'Commentaire', run: comDlg }, { keys: 'F9', label: 'Actualiser la table des matières', run: () => { const t = doc.querySelector('div[data-o=toc]'); if (t) tocUpdate(t); } }, { keys: 'Escape', label: 'Quitter la concentration', run: () => document.documentElement.classList.contains('tx-focus') && setFocus(false) }],
  mount(r) {
    root = r; pages = []; pend = selObj = painter = raw = SEL = stc = null; draft = ro = marks = drag = false; colR = null; mq = bandKey = ''; zoom = 1; autoZ = 0; sheet = $e('style'); doc = $e('div', { class: 'tx-doc', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Document' }); bands = $e('div', { class: 'tx-bands' }); over = $e('div', { class: 'tx-over' });
    paper = $e('div', { class: 'tx-paper' }, doc, bands, over); sizer = $e('div', { class: 'tx-sizer' }, paper); scroll = $e('div', { class: 'tx-scroll', tabindex: '-1' }, sizer); root.append(sheet, scroll); try { document.execCommand('defaultParagraphSeparator', false, 'p'); document.execCommand('enableObjectResizing', false, false); document.execCommand('enableInlineTableEditing', false, false); } catch { }
    ac = new AbortController(); const on = (t, n, f, o) => t.addEventListener(n, f, { signal: ac.signal, ...o });
    on(doc, 'beforeinput', onBefore); on(doc, 'input', () => { stc = null; SEL = null; typed(); }); on(doc, 'keydown', onKey); on(doc, 'copy', onCopy); on(doc, 'cut', onCopy); on(doc, 'paste', onPaste); on(doc, 'dragstart', e => e.preventDefault()); on(doc, 'blur', () => { held = S(); }); on(doc, 'focus', () => { hold = held; held = null; if (hold) setTimeout(() => doc && live()); }); on(scroll, 'mousedown', () => { held = hold = null; }, { capture: true });
    on(doc, 'compositionstart', () => { lastKey = Date.now(); const s = S(); if (!s) return; if (!s.col && s.p0 !== s.p1) edit(delSel); if (pend) { insText('\u200b', pend); pend = null; } }); on(doc, 'compositionend', () => { SEL = null; typed(); });
    on(doc, 'drop', e => { const r = document.caretRangeFromPoint ? document.caretRangeFromPoint(e.clientX, e.clientY) : (p => p && { startContainer: p.offsetNode, startOffset: p.offset })(document.caretPositionFromPoint(e.clientX, e.clientY)); if (r && doc.contains(r.startContainer)) { const q = resPt(r.startContainer, r.startOffset); if (q) setSel(...q); } if (!e.dataTransfer.files.length) { e.preventDefault(); const h = e.dataTransfer.getData('text/html'), t = e.dataTransfer.getData('text/plain'); if (h) pasteHtml(h); else if (t) edit(() => pasteBlocks(textBlocks(t))); } });
    on(scroll, 'mousedown', onDown); on(scroll, 'mousemove', onMove, { passive: true }); on(scroll, 'click', onClick); on(scroll, 'dblclick', onDbl); on(scroll, 'contextmenu', onCtx); on(document, 'selectionchange', onSel); on(document, 'mouseup', () => { if (painter && doc.contains(getSelection().anchorNode)) setTimeout(() => { if (painter && doc) { onSel(); applyPaint(); } }); });
    let q = 0; on(scroll, 'scroll', () => { if (!q) q = requestAnimationFrame(() => { q = 0; draw(); }); }, { passive: true }); mo = new MutationObserver(onMut); setTimeout(() => doc && loadUI(), 4000);
  },
  unmount() { for (const f of [tick, layLater, lateRef]) f.cancel(); app.endPrint?.(); app.endPrint = null; ac?.abort(); mo?.disconnect(); setFocusOff(); for (const u of urls.values()) u && URL.revokeObjectURL(u); urls = new Map(); imgs = {}; blocks = []; html = []; U = []; R = []; usize = 0; pages = []; dirty = new Set(); struct = false; metaB = preSel = raw = SEL = held = hold = stc = pend = selObj = painter = colR = null; noteH.clear(); fC.clear(); pC.clear(); layFrom = 1e9; window.CSS?.highlights?.delete('tx-find'); M = defMeta(); resC = {}; olKey = ''; root = scroll = sizer = paper = doc = bands = over = sheet = ruler = mo = ac = null; },
  newDoc(tpl) { const d = tpl && TPLS[tpl] ? TPLS[tpl]() : { b: ['<p><br></p>'] }; return { v: 1, imgs: {}, ...d, meta: { ...defMeta(), ...d.meta } }; },
  load(d) {
    d = d || app.newDoc(null); mo.disconnect(); M = { ...defMeta(), ...T.clone(d.meta || {}) }; imgs = { ...(d.imgs || {}) }; html = [...(d.b || ['<p><br></p>'])]; U = []; R = []; usize = 0; draft = html.length > 1500; root.classList.toggle('draft', draft); applyMeta(); doc.innerHTML = html.join(''); if (doc.children.length !== html.length) html = [...doc.children].map(htmlOf); tail(); if (doc.children.length > html.length) html.push('<p><br></p>'); hydrate(doc); renum(); blocks = [...doc.children]; mo.observe(doc, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['style', 'class', 'data-l', 'data-li', 'data-lv', 'data-ls', 'data-ck', 'data-pb', 'data-bm', 'data-ts', 'data-al', 'data-d', 'data-i', 'colspan', 'rowspan', 'alt', 'href'] });
    zoom = app.zoom = 1; paper.style.transform = ''; relayout(); const p = doc.querySelector('p'); if (p) setSel(p, 0); scroll.scrollTop = 0; draw(); if (draft) T.toast('Document long : vue Brouillon activée.');
  },
  serialize() { commit(); const s = html.join(''), im = {}; for (const m of s.matchAll(/data-i="([^"]+)"/g)) if (imgs[m[1]]) im[m[1]] = imgs[m[1]]; return { v: 1, meta: T.clone(M), b: [...html], imgs: im }; },
  async exportAs(ext) { await T.load('js/texte-io.js'); ensurePages(); return T.texteIO.save(ext, X); },
  async importFile(file, ext) { await T.load('js/texte-io.js'); return T.texteIO.open(file, ext, X); },
  undo() { tick.cancel(); commit(); const e = U.pop(); if (!e) return; usize -= e.z; replay(e, true); R.push(e); T.refresh(); }, redo() { commit(); const e = R.pop(); if (!e) return; replay(e, false); U.push(e); usize += e.z; T.refresh(); }, canUndo: () => U.length > 0 || dirty.size > 0, canRedo: () => R.length > 0,
  focus() { if (doc) { const s = S(); if (s) setSel(s.p0, s.o0, s.p1, s.o1); } }, resize() { if (!scroll) return; const big = geo().W + 24 > scroll.clientWidth; if (big && zoom === 1) { app.fit(); autoZ = zoom; } else if (autoZ && zoom === autoZ && scroll.clientWidth >= geo().W + 24) { autoZ = 0; setZoom(1); } bandKey = ''; draw(); reframe(); }, print,
  fileItems: () => [{ label: 'Statistiques…', icon: 'calculator', run: stats }],
  async receive(p) {
    if (!p) return; if (!doc.contains(document.activeElement) && !raw) goEnd(); const td = tdOf(S()?.p0); if (td && p.kind !== 'text') { const t = topOf(td); let q = t.nextElementSibling; if (!q || q.nodeName !== 'P') { edit(() => { q = newP(); t.after(q); }); } setSel(q, 0); }
    if (p.kind === 'image' && /^data:image\//.test(p.src || '')) { if (!p.w) p = await T.loadImage(p.src); return addImage(p); }
    if (p.kind === 'chart' && p.spec) { const w = Math.min(520, Math.round(textW())), s = T.clone(p.spec); delete s.catRef; s.series.forEach(x => { delete x.ref; delete x.nameRef; }); putInline(mkObj('chart', { spec: s, w, h: Math.round(w * .58) })); edit(() => { const q = newP(); topOf(S().p0).after(q); setSel(q, 0); }); return; }
    edit(() => { if (p.kind === 'table' && p.rows?.length) { const c = Math.min(60, Math.max(...p.rows.map(r => r.length))); insBlocks([mkTable(p.rows.length, c, { cells: p.rows, head: p.rows[0].every(x => x?.bold) })]); } else if (p.kind === 'outline') insBlocks((p.items || []).map(i => newP(i.level <= 4 ? 'h' + Math.max(1, i.level || 1) : '', [{ t: String(i.text || ''), f: F0 }]))); else if (p.kind === 'text') pasteBlocks(textBlocks(String(p.text || ''))); });
  },
};
const setFocusOff = () => document.documentElement.classList.remove('tx-focus'), goEnd = () => { const l = doc.lastElementChild; if (l.nodeName === 'P') { if (plen(l)) edit(() => { const q = newP(); l.after(q); setSel(q, 0); }); else setSel(l, 0); } };
const turn = p => { [p.w, p.h] = [p.h, p.w]; };
const pageBreak = () => edit(() => { if (!S().col) delSel(); const { p0: p, o0: o } = S(), t = topOf(p); if (t !== p) { t.previousElementSibling && t.setAttribute('data-pb', '1'); return; } const r = runsOf(p); if (!o && t.previousElementSibling && plen(p)) { p.setAttribute('data-pb', '1'); return setSel(p, 0); } const q = newP(o === plen(p) && keep(p) ? '' : p.className, cut(r, o), p); fill(p, cut(r, 0, o)); p.after(q); q.setAttribute('data-pb', '1'); setSel(q, 0); });
const level = d => { const p = st().p; if (!p) return; const k = keep(p) ? +p.className[1] + d : d < 0 ? 1 : 0; setStyle(k < 1 || k > 4 ? (k > 4 ? 'h4' : 'normal') : 'h' + k); };
const bdCols = () => [['Gris', '#7F7F7F'], ['Noir', '#000000'], ['Clair', '#D0D5D3'], ['Accent 1', col('a1')], ['Accent 2', col('a2')], ['Foncé du thème', col('dk2')]].map(([label, c]) => ({ label, html: `<b class="tx-dot" style="background:${c}"></b>`, checked: bCol === c, run: () => { bCol = c; } }));
/* Accès au modèle pour texte-io.js : fonctions, et variables d'état lues en direct. */
const X = {
  $e, ALS, CGAP, CM, F0, HEADS, LISTS, LSA, MM, NB, NFMT, PAGES, RS, S, SIDE, STY, TS, WORD, addImg, app, applyMeta, blankTd, bmName, closestP, cm, colW, commit, cp, cut, defMeta, edit, ensurePages, eqMl, eqParse, fAt, fCss, fill, geo, goTo, gridOf, hdClone, hfEl, htmlOf, imgUrl, insBlocks, insRuns, insText, isNum, keep, lfmt, mapSel, mkImg, mkObj, n2, newLi, newP, noteEl, noteH, notesH, objSet, objSize, od, oedit, pCss, paint, pasteBlocks, pasteHtml, pick, plen, pmap, ppOf, ps, pt, ptAt, putInline, px2pt, rawStyle, relayout, renum, resolve, rlen, runsOf, setCols, setHf, setMeta, setPP, setPage, setSel, shapeHtml, spans, st, status, styleSet, tabOf, tctx, tedit, textBlocks, textW, themeCols, tocData, topOf, txt, wordAt, GAPC: CGAP,
  get M() { return M; }, get doc() { return doc; }, get pages() { return pages; }, get blocks() { return blocks; }, get words() { return words; }, get root() { return root; }, get scroll() { return scroll; }, get paper() { return paper; }, get pend() { return pend; }, get rev() { return rev; }, get draft() { return draft; }, get U() { return U; }, get zoom() { return zoom; }, get imgs() { return imgs; }, get bCol() { return bCol; }, get bW() { return bW; },
  get selObj() { return selObj; }, set selObj(v) { selObj = v; }, get raw() { return raw; }, set raw(v) { raw = v; }, get SEL() { return SEL; }, set SEL(v) { SEL = v; }, get seen() { return seen; }, set seen(v) { seen = v; }, get stc() { return stc; }, set stc(v) { stc = v; }, get struct() { return struct; }, set struct(v) { struct = v; }, get held() { return held; }, set held(v) { held = v; }, get painter() { return painter; }, set painter(v) { painter = v; },
  useMeta: m => { const o = M; M = m; resC = {}; return () => { M = o; resC = {}; }; },
};

/* ---------- Modèles ---------- */
const P = (t = '', cls = '', css = '', at = '') => `<p${cls ? ` class="${cls}"` : ''}${at}${css ? ` style="${css}"` : ''}>${t || '<br>'}</p>`, B = t => `<span style="font-weight:700;">${t}</span>`, G = (t, c = '#6B7773') => `<span style="color:${c};">${t}</span>`, LI = (t, l = 'b', id = 1, x = '') => P(t, '', '', ` data-l="${l}" data-li="${id}"${x}`);
const TB = (ws, rows, { style = 'grid', al = [], hd = true } = {}) => `<table data-ts="${style}" style="width:${ws.reduce((a, b) => a + b, 0)}px;"><colgroup>${ws.map(w => `<col style="width:${w}px;">`).join('')}</colgroup><tbody>${rows.map((r, i) => `<tr${!i && hd ? ' class="hd"' : ''}>${r.map((c, j) => c === null ? '' : `<td${c.s ? ` colspan="${c.s}"` : ''}>${[].concat(c.t ?? c).map(t => P(t, '', (c.a || al[j]) ? `text-align:${c.a || al[j]};` : '')).join('')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const today = () => new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const TPLS = {
  lettre: () => ({ meta: { hf: { ...defMeta().hf, f: ['', '', ''] } }, b: [P(B('Prénom Nom'), '', 'margin-bottom:0pt;'), P('12 rue des Tilleuls', '', 'margin-bottom:0pt;'), P('69003 Lyon', '', 'margin-bottom:0pt;'), P('04 00 00 00 00 - prenom.nom@exemple.fr', '', 'margin-bottom:24pt;'), P(B('Nom du destinataire'), '', 'padding-left:255pt;margin-bottom:0pt;'), P('Service ou société', '', 'padding-left:255pt;margin-bottom:0pt;'), P('4 place de la Mairie', '', 'padding-left:255pt;margin-bottom:0pt;'), P('38000 Grenoble', '', 'padding-left:255pt;margin-bottom:24pt;'), P(`Lyon, le ${today()}`, '', 'padding-left:255pt;margin-bottom:24pt;'), P(B('Objet : ') + "demande de rendez-vous au sujet de l'inscription de septembre", '', 'margin-bottom:4pt;'), P(G("P. J. : formulaire d'inscription, justificatif de domicile"), '', 'margin-bottom:18pt;'), P('Madame, Monsieur,', '', 'margin-bottom:12pt;'), P("Je souhaite vous rencontrer afin de compléter le dossier d'inscription déposé le 3 juin. Deux points restent à préciser : le choix de l'option et les modalités de règlement.", '', 'text-align:justify;margin-bottom:12pt;'), P("Je suis disponible les mardis et jeudis à partir de 16\u00a0h, ainsi que le samedi matin. Si un autre créneau vous convient mieux, je m'adapterai volontiers. Vous pouvez me joindre au numéro indiqué en tête de cette lettre.", '', 'text-align:justify;margin-bottom:12pt;'), P("Dans l'attente de votre réponse, je vous prie d'agréer, Madame, Monsieur, l'expression de mes salutations distinguées.", '', 'text-align:justify;margin-bottom:36pt;'), P('Prénom Nom', '', 'padding-left:255pt;'), P()] }),
  rapport: () => ({ meta: { hf: { h: ['Titre du rapport', '', '{date}'], f: ['Service ou auteur', '', 'Page {page} sur {pages}'], first: true, h1: ['', '', ''], f1: ['', '', ''] }, notes: { 1: "Source : relevés internes, de janvier à juin. Les montants sont exprimés hors taxes." } }, b: [P('Rapport', '', 'padding-top:150pt;margin-bottom:6pt;').replace('Rapport', G('RAPPORT', '#08746B')), P('Titre du rapport', 'title'), P('Sous-titre : objet et période étudiée', 'subtitle', 'margin-bottom:120pt;'), P(B('Auteur : ') + 'Prénom Nom', '', 'margin-bottom:2pt;'), P(B('Service : ') + 'Nom du service', '', 'margin-bottom:2pt;'), P(B('Date : ') + today(), '', 'margin-bottom:2pt;'), P(B('Version : ') + '1.0', '', 'margin-bottom:36pt;'),
    `<div data-o="toc" data-d="${T.esc(JSON.stringify({ t: 'Sommaire', e: [[1, 'Résumé', 2], [1, 'Contexte et méthode', 2], [2, 'Périmètre', 2], [2, 'Méthode', 2], [1, 'Résultats', 3], [2, 'Évolution', 3], [2, 'Points de vigilance', 3], [1, 'Recommandations', 3]] }))}"></div>`, P('Résumé', 'h1', '', ' data-pb="1"'), P("Présentez ici l'essentiel en cinq lignes : la question posée, la réponse apportée et la décision attendue. Le lecteur pressé ne lira que ce paragraphe.", '', 'text-align:justify;'), P("L'activité progresse de 18\u00a0% sur le semestre, à effectif constant.", 'quote'), P('Contexte et méthode', 'h1'), P('Périmètre', 'h2'), P("Précisez ce que couvre l'étude, la période retenue et ce qui a été volontairement écarté.", '', 'text-align:justify;'), P('Méthode', 'h2'), LI('Entretiens avec les responsables des trois sites'), LI('Analyse des relevés mensuels' + '<sup data-o="fn" data-id="1">1</sup>'), LI('Comparaison avec le semestre précédent'), P('Résultats', 'h1', '', ' data-pb="1"'), P('Évolution', 'h2'), P('Le volume traité augmente chaque trimestre, avec une accélération nette au second.', '', 'text-align:justify;'),
    P(`<span data-o="chart" data-d="${T.esc(JSON.stringify({ w: 480, h: 250, spec: { type: 'col', title: 'Dossiers traités par trimestre', cats: ['T1', 'T2', 'T3', 'T4'], series: [{ name: 'Année précédente', values: [310, 342, 335, 368] }, { name: 'Année en cours', values: [352, 401, 418, 447] }], legend: true, labels: false, xTitle: '', yTitle: '' } }))}"></span>`, '', 'text-align:center;margin-bottom:4pt;'), P(`Graphique${NB}1 - Dossiers traités, tous sites confondus`, 'caption', 'text-align:center;'), TB([200, 134, 134, 134], [['Indicateur', 'Précédent', 'En cours', 'Évolution'], ['Dossiers traités', '1\u202f355', '1\u202f618', '+ 19\u00a0%'], ['Délai moyen (jours)', '9,4', '7,8', '- 17\u00a0%'], ['Réclamations', '41', '36', '- 12\u00a0%']], { style: 'band', al: ['', 'right', 'right', 'right'] }), P(`Tableau${NB}1 - Indicateurs du semestre`, 'caption', 'padding-top:4pt;'), P('Points de vigilance', 'h2'), P("Signalez les limites des données et les risques identifiés, du plus important au plus accessoire.", '', 'text-align:justify;'), P('Recommandations', 'h1'), LI('Généraliser la procédure testée sur le site pilote avant la fin du trimestre.', 'n', 2), LI('Former deux référents par site.', 'n', 2), LI('Mesurer de nouveau les délais dans six mois.', 'n', 2), P()] }),
  cr: () => ({ meta: { hf: { ...defMeta().hf, f: ['Compte rendu de réunion', '', 'Page {page} sur {pages}'] } }, b: [P('Compte rendu de réunion', 'title'), P('Point mensuel du projet - ' + today(), 'subtitle'), TB([130, 473], [[B('Date et lieu'), today() + ', 14\u00a0h à 15\u00a0h\u00a030, salle 2'], [B('Présents'), 'Nadia Morel, Karim Benali, Sophie Lefèvre, Paul Girard'], [B('Excusés'), 'Claire Petit'], [B('Rédaction'), 'Prénom Nom']], { style: 'lines', hd: false }), P('Ordre du jour', 'h2'), LI('Avancement des travaux', 'n'), LI('Budget', 'n'), LI('Questions diverses', 'n'), P('Échanges', 'h2'), P('Avancement des travaux', 'h3'), P("La première phase est terminée. La livraison du lot 2 est décalée d'une semaine, sans conséquence sur la date finale."), P('Budget', 'h3'), P('62\u00a0% du budget est engagé. Le devis complémentaire est accepté sous réserve de validation du service achats.'), P('Questions diverses', 'h3'), P('Aucune question.'), P('Décisions', 'h2'), LI('Le devis complémentaire est approuvé.', 'k', 2), LI('Le comité se réunit désormais toutes les deux semaines.', 'k', 2), P('Actions à mener', 'h2'), TB([293, 160, 150], [['Action', 'Responsable', 'Échéance'], ['Envoyer le planning mis à jour', 'Karim Benali', 'Vendredi'], ['Relancer le fournisseur du lot 2', 'Sophie Lefèvre', 'Lundi'], ['Préparer la démonstration', 'Paul Girard', 'Fin du mois']], { style: 'band' }), P(B('Prochaine réunion : ') + 'à préciser, même lieu.', '', 'padding-top:14pt;'), P()] }),
  cv: () => { const L = (a, b, c, d) => [{ t: [G(a, '#08746B')] }, { t: [B(b), G(c), ...d] }], sec = t => P(t, 'h2', 'border-bottom:0.75pt solid #CFD6D3;padding-top:12pt;margin-bottom:6pt;'); return { meta: { page: { ...defMeta().page, mt: 18, mb: 16, ml: 20, mr: 20 }, styles: { normal: { sa: 4, size: 10.5 } } }, b: [P('Prénom Nom', 'title', 'margin-bottom:0pt;'), P('Chargée de projet - 6 ans d\'expérience', 'subtitle', 'margin-bottom:4pt;'), P(G('Lyon - 06 00 00 00 00 - prenom.nom@exemple.fr - permis B')), sec('Profil'), P("Habituée à coordonner des équipes de 4 à 10 personnes, je pilote des projets de la définition du besoin jusqu'à la mise en service. Je cherche un poste à responsabilité dans une structure à taille humaine."), sec('Expérience'), TB([120, 522], [L('2021 - 2025', 'Chargée de projet', 'Société Exemple, Lyon', ['Conduite de 12 projets, budget moyen de 80\u202f000\u00a0€.', 'Délais respectés sur 11 projets sur 12.']), L('2019 - 2021', 'Assistante de projet', 'Agence Modèle, Villeurbanne', ['Suivi des plannings et des prestataires.', 'Mise en place du tableau de bord mensuel.'])], { style: 'none', hd: false }), sec('Formation'), TB([120, 522], [L('2019', 'Master Management de projet', 'Université Lyon 3', []), L('2017', 'Licence Économie et gestion', 'Université Grenoble Alpes', [])], { style: 'none', hd: false }), sec('Compétences'), LI('Gestion de projet : planification, suivi budgétaire, animation de réunions'), LI('Outils : tableur avancé, présentation, traitement de texte'), LI('Langues : anglais courant (C1), espagnol intermédiaire (B1)'), sec("Centres d'intérêt"), P("Randonnée, photographie, bénévolat dans une association d'aide aux devoirs.")] }; },
  facture: () => { const e = v => v.toLocaleString('fr-FR', { minimumFractionDigits: 2 }) + '\u00a0€'; return { meta: { hf: { ...defMeta().hf, f: ['', 'Société Exemple - SIRET 000 000 000 00000 - TVA intracommunautaire FR00000000000', ''] } }, b: [TB([320, 283], [[{ t: [B('Société Exemple'), '12 rue des Tilleuls', '69003 Lyon', 'contact@exemple.fr'] }, { t: ['<span style="font-size:24pt;font-weight:700;color:#17302B;">FACTURE</span>', B('N° ') + '2025-001', B('Date : ') + new Date().toLocaleDateString('fr-FR'), B('Échéance : ') + '30 jours'], a: 'right' }]], { style: 'none', hd: false }), P('', '', 'margin-bottom:6pt;'), P(B('Facturé à'), '', 'padding-left:240pt;margin-bottom:0pt;'), P('Nom du client', '', 'padding-left:240pt;margin-bottom:0pt;'), P('Adresse du client', '', 'padding-left:240pt;margin-bottom:0pt;'), P('00000 Ville', '', 'padding-left:240pt;margin-bottom:18pt;'), TB([283, 70, 120, 130], [['Désignation', 'Qté', 'Prix unitaire HT', 'Montant HT'], ['Prestation de conseil', '2', e(450), e(900)], ['Formation, demi-journée', '1', e(380), e(380)], ['Frais de déplacement', '1', e(60), e(60)], [{ s: 3, t: 'Total HT', a: 'right' }, { t: e(1340), a: 'right' }], [{ s: 3, t: 'TVA 20\u00a0%', a: 'right' }, { t: e(268), a: 'right' }], [{ s: 3, t: B('Total TTC'), a: 'right' }, { t: B(e(1608)), a: 'right' }]], { style: 'band', al: ['', 'right', 'right', 'right'] }), P(B('Règlement : ') + 'par virement, IBAN FR00 0000 0000 0000 0000 0000 000.', '', 'padding-top:18pt;margin-bottom:4pt;'), P(G("Pas d'escompte pour paiement anticipé. En cas de retard, une pénalité au taux légal en vigueur et une indemnité forfaitaire de 40\u00a0€ pour frais de recouvrement sont exigibles.")), P()] }; },
};
T.register(app);
}
