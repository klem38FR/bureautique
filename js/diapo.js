/* Bureautique - Diapo : présentations.
   Données immuables : toute modification crée un nouvel état D qui partage les objets inchangés.
   L'annulation garde donc des références (différences) et le rendu ne touche que ce qui a changé de référence.
   D = {v,w,h,themeId,theme?,decor,layouts?:[importées],footer,slides:[{id,layout,bg?,objs,notes,hidden?,sec?,tr?,nf?}]}
   objet = {id,type:'text'|'shape'|'line'|'image'|'table'|'chart', ph?, x,y,w,h,rot?, g?(groupe), lk?, op?, an?...} ; px à 96 ppp (1280x720). */
{
const el = T.el, E = T.esc, PT = 4 / 3, r1 = v => Math.round(v * 100) / 100, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), $q = (h, s) => h.querySelector(s);
let D = null, IM = new Map(), cur = 0, sel = [], ssel = new Set(), ed = null, tsel = null, view = 'normal', Z = 1, fitted = true, ui = null, brush = null, off = [];
const pref = { grid: false, magnet: true, notes: null, anim: true, get: k => { try { return localStorage['diapo.' + k]; } catch { } }, set(k, v) { this[k] = v; try { localStorage['diapo.' + k] = v ? '1' : ''; } catch { } } };
for (const k of ['grid', 'magnet', 'anim', 'notes']) { const v = pref.get(k); if (v != null) pref[k] = !!v; }

/* ---------- Couleurs et polices : jetons du thème ('a1', 'a1+80' éclairci, 'a1-25' assombri) ou '#RRGGBB' ---------- */
const theme = () => D?.theme || T.theme(D?.themeId);
const col = (c, t = theme()) => { if (!c) return null; if (c[0] === '#') return c; const m = /^([a-z]+\d?)([+-]\d+)?$/.exec(c), b = '#' + (t.colors[m?.[1]] || '000000'), n = +(m?.[2] || 0); return n ? T.mix(b, n > 0 ? '#FFFFFF' : '#000000', Math.abs(n) / 100) : b; };
const TK = ['lt1', 'dk1', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'lt2', 'dk2'];
/* Couleur choisie dans la palette -> jeton, pour qu'elle suive le thème */
const tok = (h, t = theme()) => { if (!h) return null; h = T.hex(h); for (const k of TK) if (t.colors[k] === h) return k; for (const k of TK) for (const n of [80, 60, 40, 50, 35, 25, 15, 5, -5, -15, -25, -35, -50]) if (T.hex(T.mix(t.colors[k], n > 0 ? '#FFFFFF' : '#000000', Math.abs(n) / 100)) === h) return k + (n > 0 ? '+' : '') + n; return '#' + h; };
const rgba = (h, a) => a == null || a >= 1 ? h : `rgba(${[1, 3, 5].map(i => parseInt(h.substr(i, 2), 16)).join()},${a})`;
const fnt = (f, t) => T.fontCss(f === '+h' ? t.fonts.head : !f || f === '+b' ? t.fonts.body : f).replace(/"/g, "'");
const LH = { Arial: 1.15, Georgia: 1.14, 'Segoe UI': 1.33, Calibri: 1.22, Cambria: 1.17, Corbel: 1.22, Candara: 1.22, 'Times New Roman': 1.15, 'Trebuchet MS': 1.16, Verdana: 1.21, Tahoma: 1.21 };

/* ---------- Dispositions ---------- */
const LAY = [['title', 'Titre', 'title'], ['content', 'Titre et contenu', 'obj'], ['two', 'Deux contenus', 'twoObj'], ['compare', 'Comparaison', 'twoTxTwoObj'], ['section', 'Section', 'secHead'], ['only', 'Titre seul', 'titleOnly'], ['blank', 'Vide', 'blank'], ['picture', 'Image et légende', 'picTx'], ['quote', 'Citation', 'cust'], ['stats', 'Chiffres clés', 'cust']];
const DECOR = ['Épure', 'Bande', 'Aplat', 'Teinte'];
const lvB = (z, c) => [0, 1, 2, 3, 4].map(i => ({ z: Math.max(12, z - [0, 4, 6, 8, 8][i]), c, bu: i % 2 ? '-' : '•', ml: Math.max(24, z) + 2 + i * 28, in: -Math.max(24, z) - 2, sb: i ? 4 : 9, ls: 1 }));
const lvT = (z, c, x) => [0, 1, 2, 3, 4].map(i => ({ z: Math.max(12, z - i * 2), c, bu: false, ml: i * 27, in: 0, sb: 0, ls: 1, ...x }));
const DEF = lvT(18, 'dk1').map(l => ({ ...l, z: 18 }));
let layCache = {};
const builtin = (id, d = D.decor | 0, W = D.w, HH = D.h) => {
  const key = [id, d, W, HH].join(), fy = HH / 720; if (layCache[key]) return layCache[key];
  const def = LAY.find(l => l[0] === id) || LAY[1]; id = def[0]; let n = 0; const fx = W / 1280, deco = [], ph = [];
  const R = (x, y, w, h, fill, o) => deco.push({ id: 'd' + n++, type: 'shape', geom: 'rect', x: x * fx, y, w: w * fx, h, fill, ...o }), disc = (cx, cy, r, fill) => deco.push({ id: 'd' + n++, type: 'shape', geom: 'ellipse', x: cx * fx - r, y: cy - r, w: r * 2, h: r * 2, fill });
  const P = (k, kind, x, y, w, h, an, lv, pr) => ph.push({ k, kind, x: r1(x * fx), y, w: r1(w * fx), h, an, lv, fit: 'shrink', pr });
  const tt = (z, c, x) => lvT(z, c, { f: '+h', b: true, ls: .95, ...x }).slice(0, 1), body = 'dk1'; let bg = d === 3 ? 'lt2' : 'lt1', tc = d === 3 ? 'a1' : 'dk2', fc = 'dk1+35';
  const full = c => { bg = c; tc = fc = 'lt1'; };
  if (id === 'title' || id === 'section') {
    const s = id === 'section'; let x = 72, w = 1000, sc;
    if (d === 0) { if (s) { full('a1'); R(0, 0, 1280, 16, 'a4'); } else { R(1016, 0, 264, 720, 'a1'); R(1016, 552, 264, 168, 'a4'); w = 880; } }
    if (d === 1) { R(0, 0, 400, 720, s ? 'dk2' : 'a1'); R(400, 0, 20, 720, 'a4'); x = 480; w = 730; }
    if (d === 2) { full(s ? 'a1' : 'dk2'); disc(1130, 560, 300, s ? 'dk2' : 'a1'); disc(820, 690, 90, 'a4'); w = 860; }
    if (d === 3) { R(0, 600, 1280, 120, 'a1'); R(0, 600, 220, 120, 'a4'); if (s) { tc = 'dk2'; } }
    sc = tc === 'lt1' ? 'lt1' : 'dk1+25';
    P('title', 'title', x, s ? 210 : 150, w, s ? 180 : 240, 'b', tt(s ? 56 : 66, tc), s ? 'Titre de la section' : 'Titre de la présentation');
    P('b1', 'text', x, s ? 402 : 406, w, 110, 't', lvT(26, sc), 'Sous-titre');
  } else if (id === 'quote') {
    if (d === 2) full('dk2'); else if (d === 0) bg = 'lt2'; if (d === 1) R(0, 0, 20, 720, 'a1');
    deco.push({ id: 'd' + n++, type: 'text', x: 64 * fx, y: 34, w: 200, h: 190, an: 't', p: [{ r: [{ t: '\u201C', z: 160, f: 'Georgia', c: tc === 'lt1' ? 'a4' : 'a1' }], ls: .9 }] });
    P('b1', 'text', 150, 170, 980, 300, 'm', lvT(44, tc, { f: '+h' }), 'Citation'); P('b2', 'text', 150, 492, 980, 60, 't', lvT(20, tc === 'lt1' ? 'lt1' : 'a1', { b: true }), 'Auteur');
  } else if (id === 'picture') {
    if (d === 2) full('dk2'); if (d === 1) R(0, 0, 20, 720, 'a1');
    P('title', 'title', 72, 120, 520, 170, 'b', tt(36, tc), 'Titre'); P('b1', 'pic', 660, 0, 620, 720, 'm', lvT(18, 'dk1'), 'Ajouter une image'); P('b2', 'text', 72, 306, 520, 320, 't', lvT(24, tc === 'lt1' ? 'lt1' : body, { sb: 6 }), 'Légende');
  } else if (id !== 'blank') {
    let y = 40, h = 84; const Y = 152, H = 484;
    if (d === 1) R(0, 0, 20, 720, 'a1');
    if (d === 2) { R(0, 0, 1280, 124, 'dk2'); y = 22; h = 80; tc = 'lt1'; }
    if (d === 3) R(0, 0, 1280, 12, 'a1');
    P('title', 'title', 72, y, 1136, h, d === 2 ? 'm' : 'b', tt(36, tc), 'Titre de la diapositive');
    const lb = lvB(id === 'content' ? 28 : 26, body), hd = lvT(26, 'a1', { b: true });
    if (id === 'content') P('b1', 'any', 72, Y, 1136, H, 't', lb, 'Ajouter du texte');
    if (id === 'two') { P('b1', 'any', 72, Y, 550, H, 't', lb, 'Ajouter du texte'); P('b2', 'any', 658, Y, 550, H, 't', lb, 'Ajouter du texte'); }
    if (id === 'compare') { P('b1', 'text', 72, Y, 550, 48, 'b', hd, 'Premier point'); P('b2', 'any', 72, Y + 54, 550, H - 54, 't', lvB(24, body), 'Ajouter du texte'); P('b3', 'text', 658, Y, 550, 48, 'b', hd, 'Second point'); P('b4', 'any', 658, Y + 54, 550, H - 54, 't', lvB(24, body), 'Ajouter du texte'); }
    if (id === 'stats') [0, 1, 2].forEach(i => { P('b' + (i * 2 + 1), 'text', 72 + i * 392, 220, 352, 140, 'b', lvT(80, ['a1', 'a2', 'a3'][i], { b: true, f: '+h', ls: .9 }), '00'); P('b' + (i * 2 + 2), 'text', 72 + i * 392, 374, 352, 220, 't', lvT(24, body), 'Ce que dit ce chiffre'); });
  }
  const pic = id === 'picture', ky = o => { o.y = r1(o.y * fy); o.h = r1(o.h * fy); return o; };
  if (fy !== 1) { deco.forEach(o => { if (o.geom === 'ellipse') { o.x += o.w * (1 - fy) / 2; o.w *= fy; } ky(o); }); ph.forEach(p => { ky(p); p.lv = p.lv.map(l => ({ ...l, z: Math.round(l.z * fy), ml: r1(l.ml * fy), in: r1(l.in * fy) })); }); }
  return layCache[key] = { id, name: def[1], type: def[2], bg, deco, ph, fc, ft: { d: { x: 72 * fx, y: 668 * fy, w: 200 * fx, h: 30 * fy, z: 12 * fy, al: 'l' }, f: { x: (pic ? 270 : 390) * fx, y: 668 * fy, w: (pic ? 250 : 500) * fx, h: 30 * fy, z: 12 * fy, al: pic ? 'l' : 'c' }, n: { x: (pic ? 540 : 1128) * fx, y: 668 * fy, w: (pic ? 60 : 80) * fx, h: 30 * fy, z: 12 * fy, al: 'r' } } };
};
const layOf = s => D.layouts?.find(l => l.id === s.layout) || builtin(s.layout);
const layList = () => D.layouts?.length ? D.layouts : LAY.map(l => builtin(l[0]));
const phOf = (o, L) => o.ph && L.ph.find(p => p.k === o.ph);
const isTx = o => o.type === 'text' || o.type === 'shape';
/* Cadre effectif : propre à l'objet ou hérité de la disposition */
const box = (o, L) => {
  if (o.x != null) return o;
  const p = phOf(o, L) || { x: D.w * .06, y: 160, w: D.w * .88, h: 440 }; let { x, y, w, h } = p;
  if (o.type === 'image') { const m = IM.get(o.img); if (m && p.kind !== 'pic') { const k = Math.min(w / m.w, h / m.h), W = m.w * k, H = m.h * k; x += (w - W) / 2; y += (h - H) / 2; w = W; h = H; } }
  if (o.type === 'table') h = o.rows.reduce((a, b) => a + b, 0);
  return { x, y, w, h, rot: o.rot || 0 };
};
/* Image d'une disposition « pic » : recadrée pour remplir le cadre */
const cropOf = (o, b, L) => { if (o.cr) return o.cr; if (o.x != null || phOf(o, L)?.kind !== 'pic') return null; const m = IM.get(o.img); if (!m) return null; const k = (m.w / m.h) / (b.w / b.h), q = Math.abs(1 - Math.min(k, 1 / k)) / 2; return k > 1 ? [q, 0, q, 0] : [0, q, 0, q]; };
const styleOf = (o, L) => { const p = phOf(o, L); return { lv: p?.lv || DEF, an: o.an || p?.an || (o.type === 'shape' ? 'm' : 't'), ins: o.ins || p?.ins || [9.6, 4.8, 9.6, 4.8], fit: o.fit || p?.fit || (o.type === 'text' ? 'grow' : 'none') }; };

/* ---------- Texte : [{r:[{t,b,i,u,s,f,z,c,h,a,v}],al,l,bu,ls,sb,sa,ml,in,e}] ---------- */
const mkP = (t, o) => String(t ?? '').split('\n').map(x => ({ r: x ? [{ t: x }] : [], ...o }));
const pTxt = p => p.r.map(r => r.t).join(''), tx = P => (P || []).map(pTxt).join('\n'), blank = o => isTx(o) && !tx(o.p);
const lvOf = (lv, p) => { const b = lv[Math.min(p.l || 0, lv.length - 1)]; if (p.bu && !b.bu) return { ...b, ml: 24 + (p.l || 0) * 27, in: -24 }; if (b.bu && /^[1aAI]$/.test(p.bu || '')) return { ...b, ml: b.ml + 14, in: b.in - 14 }; if (p.bu === false && b.bu) return { ...b, ml: (p.l || 0) * 27, in: 0 }; return b; };
const roman = n => { let s = ''; for (const [v, t] of [[50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]) while (n >= v) { s += t; n -= v; } return s; };
const numLab = (k, n) => k === 'a' ? String.fromCharCode(96 + ((n - 1) % 26 + 1)) + ')' : k === 'A' ? String.fromCharCode(64 + ((n - 1) % 26 + 1)) + '.' : k === 'I' ? roman(n) + '.' : n + '.';
const rCss = (q, t, em) => { const d = [q.u && 'underline', q.s && 'line-through'].filter(Boolean).join(' '); return `font-size:${r1(q.v ? em * .65 : em) || 1}em;` + (q.f !== undefined ? `font-family:${fnt(q.f, t)};` : '') + (q.b != null ? `font-weight:${q.b ? 700 : 400};` : '') + (q.i != null ? `font-style:${q.i ? 'italic' : 'normal'};` : '') + (q.c || q.a ? `color:${col(q.c || 'a1', t)};` : '') + (d || q.a ? `text-decoration:${d || 'underline'};` : '') + (q.h ? `background:${col(q.h, t)};` : '') + (q.v ? `vertical-align:${q.v};` : ''); };
/* ed : ajoute les propriétés dans data-p / data-r pour relire le DOM pendant la saisie */
const parasHtml = (P, lv, t, ed, show) => {
  const n = [];
  return P.map(p => {
    const l = p.l || 0, b = lvOf(lv, p), r0 = p.r[0] || p.e || {}, { t: _, a: _a, u: _u, s: _s, h: _h, v: _v, ...r0s } = r0, q = { f: undefined, ...b, ...r0s }, z = q.z, bu = p.bu ?? b.bu; n.length = l + 1; const num = bu && /^[1aAI]$/.test(bu); let lab = ''; if (num) { n[l] = (n[l] || 0) + 1; lab = numLab(bu, n[l]); } else { n[l] = 0; if (bu) lab = bu; }
    const px = v => r1(v / (z * PT)) + 'em', ml = p.ml ?? b.ml ?? 0, ind = p.in ?? b.in ?? 0, fn = q.f === '+h' ? t.fonts.head : !q.f || q.f === '+b' ? t.fonts.body : q.f;
    let s = rCss({ ...q, f: q.f }, t, z / 10) + `font-family:${fnt(q.f, t)};line-height:${r1((p.ls ?? b.ls ?? 1) * (LH[fn] || 1.2))};`; const sb = p.sb ?? b.sb ?? 0, sa = p.sa ?? b.sa ?? 0, al = p.al || b.al;
    if (al && al !== 'l') s += `text-align:${{ c: 'center', r: 'right', j: 'justify' }[al]};`; if (ml) s += `padding-left:${px(ml)};`; if (ind) s += `text-indent:${px(ind)};`; if (sb) s += `margin-top:${px(sb * PT)};`; if (sa) s += `margin-bottom:${px(sa * PT)};`; if (lab) s += `--i:${ind < 0 ? px(-ind) : '1.2em'};`;
    let h = p.r.map(r => { const { t: x, ...f } = r, css = rCss({ ...f, f: f.f }, t, (f.z || b.z) / z), tag = show && f.a ? 'a' : 'span', at = tag === 'a' ? ` href="${E(f.a)}"` : ''; return `<${tag}${at}${ed ? ` data-r="${E(JSON.stringify(f))}"` : ''} style="${css}">${E(x).replace(/\n/g, '<br>')}</${tag}>`; }).join('');
    if (!h || /\n$/.test(p.r[p.r.length - 1].t)) h += '<br>';
    let at = ''; if (ed) { const { r, e, ...pp } = p, { t: _1, ...e0 } = p.r[p.r.length - 1] || p.e || {}; at = ` data-p="${E(JSON.stringify(pp))}" data-r="${E(JSON.stringify(e0))}"`; }
    return `<div class="p"${lab ? ` data-b="${E(lab)}"` : ''}${at} style="${s}">${h}</div>`;
  }).join('');
};

/* ---------- Remplissages et formes ---------- */
const fillCss = (f, t, a) => !f ? 'none' : typeof f === 'string' ? rgba(col(f, t), a) : f.g ? `linear-gradient(${(f.a || 0) + 90}deg,${f.g.map(c => rgba(col(c, t), a)).join()})` : f.img ? `url(${IM.get(f.img)?.url}) center/${f.fit === 'tile' ? 'auto' : '100% 100%'}` : 'none';
const rrPath = (w, h, a = .16667) => { const r = Math.min(w, h) * Math.min(.5, a); return `M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`; };
const cgPath = (c, w, h) => { let i = 0; const kx = w / (c.w || 1), ky = h / (c.h || 1); return c.d.replace(/[MLCQZ]|-?[\d.]+/g, m => { if (/[A-Z]/.test(m)) { i = 0; return m; } return r1(+m * (i++ % 2 ? ky : kx)) + ' '; }); };
const linePath = (k, w, h) => k === 'elbow' ? `M0 0H${w / 2}V${h}H${w}` : k === 'curve' ? `M0 0C${w / 2} 0 ${w / 2} ${h} ${w} ${h}` : `M0 0L${w} ${h}`;
const DASH = { dash: [4, 3], dot: [1, 2], ld: [8, 3], dd: [4, 3, 1, 3] }, dashOf = l => l.d && DASH[l.d] ? ` stroke-dasharray="${DASH[l.d].map(v => v * Math.max(1, l.w)).join()}"` : '';
let gid = 0;
const svgFill = (f, t, a, w, h) => {
  if (!f) return ['none', '']; if (typeof f === 'string') return [col(f, t), a != null && a < 1 ? ` fill-opacity="${a}"` : ''];
  const id = 'dg' + ++gid;
  if (f.g) { const r = (f.a || 0) * Math.PI / 180, x = Math.cos(r) / 2, y = Math.sin(r) / 2; return [`url(#${id})`, a != null && a < 1 ? ` fill-opacity="${a}"` : '', `<defs><linearGradient id="${id}" x1="${r1(.5 - x)}" y1="${r1(.5 - y)}" x2="${r1(.5 + x)}" y2="${r1(.5 + y)}">${f.g.map((c, i) => `<stop offset="${i / (f.g.length - 1)}" stop-color="${col(c, t)}"/>`).join('')}</linearGradient></defs>`]; }
  return [`url(#${id})`, '', `<defs><pattern id="${id}" width="1" height="1" patternContentUnits="objectBoundingBox"><image href="${IM.get(f.img)?.url}" width="1" height="1" preserveAspectRatio="none"/></pattern></defs>`];
};
/* Formes d'Office sans tracé propre : affichées avec la plus proche, le nom d'origine est conservé à l'export */
const ALIAS = { flowChartProcess: 'rect', flowChartDecision: 'diamond', flowChartConnector: 'ellipse', flowChartAlternateProcess: 'roundRect', flowChartPreparation: 'hexagon', flowChartMagneticDisk: 'can', flowChartManualOperation: 'trapezoid', gear6: 'star8', gear9: 'star8', sun: 'star8', star4: 'diamond', star7: 'star8', star10: 'star8', star12: 'star8', star16: 'star8', irregularSeal1: 'star8', irregularSeal2: 'star8', smileyFace: 'ellipse', teardrop: 'ellipse', pie: 'ellipse', chord: 'ellipse', blockArc: 'donut', notchedRightArrow: 'rightArrow', stripedRightArrow: 'rightArrow', upDownArrow: 'downArrow', wedgeRoundRectCallout: 'wedgeRectCallout', cloudCallout: 'cloud', round1Rect: 'roundRect', round2SameRect: 'roundRect', mathPlus: 'plus' };
const shapeBg = (o, b, t) => {
  const g = ALIAS[o.geom] || o.geom || 'rect', L = o.ln; if (!o.fill && !L) return '';
  const css = !L && !o.cg && !o.fh && !o.fv && (g === 'rect' || g === 'ellipse' || g === 'roundRect');
  if (css) return `<div class="bx" style="background:${fillCss(o.fill, t, o.fa)};${g === 'ellipse' ? 'border-radius:50%;' : g === 'roundRect' ? `border-radius:${r1(Math.min(b.w, b.h) * Math.min(.5, o.adj ?? .16667))}px;` : ''}${o.sh ? 'box-shadow:5px 5px 0 rgba(0,0,0,.22);' : ''}"></div>`;
  const s = T.shape(g), d = o.cg ? cgPath(o.cg, b.w, b.h) : g === 'roundRect' ? rrPath(b.w, b.h, o.adj) : s.path(b.w, b.h), [f, fa, defs = ''] = svgFill(s.open && !o.cg ? null : o.fill, t, o.fa, b.w, b.h);
  return `<svg class="sv" width="${Math.max(1, r1(b.w))}" height="${Math.max(1, r1(b.h))}"${o.fh || o.fv ? ` style="transform:scale(${o.fh ? -1 : 1},${o.fv ? -1 : 1})"` : ''}>${defs}${o.sh ? `<path d="${d}" transform="translate(5 5)" fill="#000" fill-opacity=".22" fill-rule="evenodd"/>` : ''}<path d="${d}" fill="${f}"${fa} fill-rule="evenodd"${L ? ` stroke="${col(L.c, t)}" stroke-width="${L.w}"${dashOf(L)}` : ''}/></svg>`;
};
const TR = { ellipse: [.146, .146, .146, .146], diamond: [.25, .25, .25, .25], triangle: [.25, .5, .25, 0], rtTriangle: [.08, .5, .4, .08], heart: [.18, .22, .18, .3], star5: [.3, .36, .3, .22], star6: [.25, .25, .25, .25], cloud: [.13, .16, .12, .18], homePlate: [0, 0, .12, 0], chevron: [.2, 0, .2, 0], rightArrow: [0, .25, .12, .25], leftArrow: [.12, .25, 0, .25], can: [0, .2, 0, 0], donut: [.2, .2, .2, .2], hexagon: [.12, .08, .12, .08], octagon: [.08, .08, .08, .08], plus: [.25, .25, .25, .25] };
const txBox = (o, b, cx, P, st, extra = '') => { const g = o.type === 'shape' && TR[o.geom], i = g ? st.ins.map((v, k) => v + g[k] * (k % 2 ? b.h : b.w)) : st.ins; return `<div class="tb ${st.an}${o.vt ? ' vt ' + o.vt : ''}" style="padding:${i.slice(1).concat(i[0]).map(v => r1(v) + 'px').join(' ')}${o.wrap === false ? ';white-space:nowrap' : ''}"><div class="tx" style="font-size:${r1((o.k || 1) * PT * 10)}px">${parasHtml(P, st.lv, cx.t, false, cx.show)}</div>${extra}</div>`; };

/* ---------- Tableaux : styles ---------- */
const TST = [['medium', 'Coloré'], ['light', 'Lignes'], ['grid', 'Quadrillage'], ['none', 'Sans style']];
const cellSt = (o, r, c) => {
  const s = o.st || 'medium', a = o.tk || 'a1', hd = o.hdr !== false && r === 0, band = o.band !== false && (r - (o.hdr !== false ? 1 : 0)) % 2 === 0 && !hd, first = o.fc && c === 0 && !hd, ce = o.cells[r][c], x = { bg: null, c: 'dk1', b: hd || first || undefined, bt: null, bb: null, bl: null, br: null };
  if (s === 'medium') { const dark = T.isDark(theme().colors.lt1); x.bg = hd ? a : dark ? band ? 'lt2' : 'lt1' : a + (band ? '+80' : '+90'); if (hd) x.c = 'lt1'; x.bb = ['lt1', 1.3]; if (o.fc && first) x.c = a; }
  if (s === 'light') { x.bb = hd ? [a, 2.5] : ['dk1+50', .7]; if (hd) x.c = a; }
  if (s === 'grid') x.bt = x.bb = x.bl = x.br = ['dk1+35', 1];
  if (ce.bg !== undefined) x.bg = ce.bg; return x;
};
const cellLv = (o, r, c) => { const s = cellSt(o, r, c); return [0, 1, 2, 3, 4].map(i => ({ z: o.z || 16, c: s.c, b: s.b, bu: false, ml: i * 20, in: 0, sb: 0, ls: 1 })); };
const colK = (o, b) => b.w / o.cols.reduce((a, c) => a + c, 0);
const tableHtml = (o, cx, b) => {
  const k = colK(o, b);
  const bd = (k, v) => v ? `border-${k}:${v[1]}px solid ${col(v[0], cx.t)};` : '';
  return `<table><colgroup>${o.cols.map(w => `<col style="width:${r1(w * k)}px">`).join('')}</colgroup>${o.cells.map((row, r) => `<tr style="height:${r1(o.rows[r])}px">${row.map((c, i) => { if (c.m) return ''; const s = cellSt(o, r, i); return `<td data-r="${r}" data-c="${i}"${c.cs > 1 ? ` colspan="${c.cs}"` : ''}${c.rs > 1 ? ` rowspan="${c.rs}"` : ''} style="${s.bg ? `background:${col(s.bg, cx.t)};` : ''}vertical-align:${{ t: 'top', b: 'bottom' }[c.an] || 'middle'};${bd('top', s.bt)}${bd('bottom', s.bb)}${bd('left', s.bl)}${bd('right', s.br)}"><div class="tx" style="font-size:${r1(PT * 10)}px">${parasHtml(c.p, cellLv(o, r, i), cx.t, false, cx.show)}</div></td>`; }).join('')}</tr>`).join('')}</table>`;
};

/* ---------- Rendu d'un objet et d'une diapo (chaînes HTML) ---------- */
const chartOpts = (o, b, t) => ({ w: Math.max(80, Math.round(b.w)), h: Math.max(60, Math.round(b.h)), ink: col('dk1+15', t), grid: T.mix(t.colors.lt1, t.colors.dk1, .14), font: fnt('+b', t), fs: (o.fs || 13) * PT });
const chartSpec = (o, t) => ({ ...o.spec, series: o.spec.series.map(s => s.color ? { ...s, color: col(s.color, t) } : s), colors: o.spec.colors || [1, 2, 3, 4, 5, 6].map(i => '#' + t.colors['a' + i]) });
const arrow = (x, y, a, w, c) => { const s = Math.max(9, w * 3.2); return `<path d="M0 0L${-s} ${s * .5}V${-s * .5}Z" transform="translate(${r1(x)} ${r1(y)}) rotate(${r1(a)})" fill="${c}"/>`; };
const objHtml = (o, cx) => {
  const b = box(o, cx.L), t = cx.t; let h = '', cls = 'o ' + o.type, css = '';
  if (isTx(o)) {
    const st = styleOf(o, cx.L), p = phOf(o, cx.L), e = blank(o);
    if (e && p && !o.fill && !o.ln) { if (!cx.ed) return ''; cls += ' ph'; h = txBox(o, b, cx, mkP(p.pr || 'Ajouter du texte', o.p?.[0] && { al: o.p[0].al }), st, p.kind === 'any' ? `<div class="ins">${[['table-2', 'table', 'un tableau'], ['chart-column', 'chart', 'un graphique'], ['image', 'image', 'une image']].map(([i, k, n]) => `<button type="button" data-ins="${k}" title="Insérer ${n}">${T.icon(i)}</button>`).join('')}</div>` : ''); }
    else h = shapeBg(o, b, t) + (e && !cx.ed ? '' : txBox(o, b, cx, o.p?.length ? o.p : mkP(''), st));
  } else if (o.type === 'line') {
    const L = o.ln, c = col(L.c, t), d = linePath(o.kind, b.w, b.h), a = o.kind ? 0 : Math.atan2(b.h, b.w) * 180 / Math.PI;
    h = `<svg class="sv" width="${Math.max(1, r1(b.w))}" height="${Math.max(1, r1(b.h))}" style="transform:scale(${o.fh ? -1 : 1},${o.fv ? -1 : 1})">${cx.ed ? `<path class="hit" d="${d}" stroke-width="16"/>` : ''}<path d="${d}" fill="none" stroke="${c}" stroke-width="${L.w}"${dashOf(L)}/>${L.e ? arrow(b.w, b.h, a, L.w, c) : ''}${L.s ? arrow(0, 0, a + 180, L.w, c) : ''}</svg>`;
  } else if (o.type === 'image') {
    const m = IM.get(o.img), c = cropOf(o, b, cx.L) || [0, 0, 0, 0], W = 1 / (1 - c[0] - c[2]), H = 1 / (1 - c[1] - c[3]), rad = o.geom === 'ellipse' ? '50%' : o.geom === 'roundRect' ? r1(Math.min(b.w, b.h) * Math.min(.5, o.adj ?? .16667)) + 'px' : 0;
    h = `<div class="im" style="border-radius:${rad};${o.sh ? 'box-shadow:5px 5px 0 rgba(0,0,0,.22);' : ''}">${m ? `<img draggable="false" alt="${E(o.alt)}" src="${m.url}" style="width:${r1(W * 100)}%;height:${r1(H * 100)}%;left:${r1(-c[0] * W * 100)}%;top:${r1(-c[1] * H * 100)}%${o.fh || o.fv ? `;transform:scale(${o.fh ? -1 : 1},${o.fv ? -1 : 1})` : ''}">` : ''}</div>${o.ln ? `<div class="bx" style="border:${o.ln.w}px ${{ dash: 'dashed', dot: 'dotted', ld: 'dashed' }[o.ln.d] || 'solid'} ${col(o.ln.c, t)};border-radius:${rad}"></div>` : ''}`;
  } else if (o.type === 'table') h = tableHtml(o, cx, b);
  else if (o.type === 'chart') h = T.chart.svg(chartSpec(o, t), chartOpts(o, b, t));
  if (cx.anim?.has(o.id)) css += 'visibility:hidden;';
  return `<div class="${cls}" data-id="${o.id}" style="left:${r1(b.x)}px;top:${r1(b.y)}px;width:${r1(b.w)}px;height:${r1(b.h)}px;${o.rot ? `transform:rotate(${o.rot}deg);` : ''}${o.op != null && o.op < 1 ? `opacity:${o.op};` : ''}${css}">${h}</div>`;
};
const today = () => new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
/* Pied de page : [clé, texte] visibles sur cette diapo */
const footOf = (s, i, L) => { const f = D.footer || {}; if (s.nf || (f.first !== true && L.type === 'title')) return []; return [f.date && ['d', f.date === 'auto' ? today() : f.date], f.text && ['f', f.text], f.num && ['n', String(i + 1)]].filter(Boolean); };
const footHtml = (s, i, cx) => footOf(s, i, cx.L).map(([k, v]) => { const f = cx.L.ft[k]; return f ? `<div class="ft" style="left:${r1(f.x)}px;top:${f.y}px;width:${r1(f.w)}px;line-height:${f.h}px;height:${f.h}px;font-family:${fnt('+b', cx.t)};color:${col(cx.L.fc, cx.t)};font-size:${(f.z || 12) * PT}px;text-align:${{ l: 'left', c: 'center', r: 'right' }[f.al]}">${E(v)}</div>` : ''; }).join('');
const cxOf = (s, o) => ({ t: theme(), L: layOf(s), ...o });
const baseHtml = (s, i, cx) => (cx.L.deco || []).map(o => objHtml(o, { ...cx, ed: false, anim: null })).join('') + footHtml(s, i, cx);
const slideHtml = (s, i, x) => { const cx = cxOf(s, x); return `<div class="sl" style="width:${D.w}px;height:${D.h}px;background:${fillCss(s.bg || cx.L.bg, cx.t)}">${baseHtml(s, i, cx)}${s.objs.map(o => objHtml(o, cx)).join('')}</div>`; };
/* Feuille commune à l'éditeur, au diaporama, à la seconde fenêtre, à l'impression et à l'image exportée */
const SLCSS = `.sl{position:relative;overflow:hidden;transform-origin:0 0;contain:layout paint style;text-align:left;font-weight:400;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sl *{box-sizing:border-box}.sl .o,.sl .bx,.sl .im,.sl .sv,.sl .ft,.sl .tb{position:absolute}.sl .bx,.sl .im,.sl .tb{top:0;right:0;bottom:0;left:0}.sl .sv{top:0;left:0;overflow:visible}
.sl .im{overflow:hidden}.sl .im img{position:absolute;max-width:none}.sl .ft{white-space:nowrap;overflow:hidden}
.sl .tb{display:flex;flex-direction:column;justify-content:flex-start}.sl .tb.m{justify-content:center}.sl .tb.b{justify-content:flex-end}
.sl .tb.vt{writing-mode:vertical-rl}.sl .tb.vert270{transform:rotate(180deg)}
.sl .tx{outline:0;flex:none;min-height:1em}.sl .p{white-space:pre-wrap;overflow-wrap:break-word;margin:0}.sl .p:first-child{margin-top:0!important}.sl .tb[style*=nowrap] .p{white-space:pre}
.sl .p[data-b]::before{content:attr(data-b);display:inline-block;width:var(--i);text-indent:0;white-space:nowrap;font-weight:400}
.sl a{cursor:pointer}.sl table{border-collapse:collapse;table-layout:fixed;width:100%;height:100%}.sl td{padding:4.8px 9.6px;overflow:hidden}
.sl .hit{fill:none;stroke:transparent}`;

/* ---------- État, annulation ---------- */
const H = { u: [], r: [], key: null, at: 0 };
const S = () => D.slides[cur], L0 = () => layOf(S()), byId = id => S().objs.find(o => o.id === id), selO = () => sel.map(byId).filter(Boolean), one = () => sel.length === 1 ? byId(sel[0]) : null, bx = o => box(o, L0());
/* key : regroupe les modifications successives de même nature (saisie, réglages au volet) en une seule étape */
const commit = (nd, { key = null, go, pick } = {}) => {
  if (nd === D) return; const now = Date.now();
  if (!(key && key === H.key && now - H.at < 2500 && H.u.length)) { H.u.push({ d: D, cur, sel }); if (H.u.length > 80) H.u.shift(); }
  H.r = []; H.key = key; H.at = now; if (pick) sel = pick; setD(nd, go); T.changed();
};
const setD = (nd, go) => {
  const was = D, full = D.w !== nd.w || D.themeId !== nd.themeId || D.theme !== nd.theme || D.decor !== nd.decor || D.layouts !== nd.layouts || D.footer !== nd.footer;
  D = nd; if (full) stamp++; if (go != null) cur = go; cur = clamp(cur, 0, D.slides.length - 1); fmtC = null;
  if (was.w !== nd.w || was.h !== nd.h) app.fit();
  if (go != null) ssel = new Set([S().id]); else { const ok = new Set(D.slides.map(s => s.id)); for (const i of ssel) if (!ok.has(i)) ssel.delete(i); }
  sel = sel.filter(byId); drawStage(); if (was.slides !== nd.slides || full) drawStrip(full || was.slides.length !== nd.slides.length); if (view === 'plan') plan.draw(); paneSoon();
};
let stamp = 0;
const setSlide = (f, o) => { const s = S(), n = f(s); if (n !== s) commit({ ...D, slides: D.slides.map((x, i) => i === cur ? n : x) }, o); };
const setObjs = (ids, f, o) => { const k = new Set(ids); setSlide(s => ({ ...s, objs: s.objs.map(x => k.has(x.id) ? f(x) || x : x) }), o); };
const setSel = f => setObjs(sel, f);
const addObjs = (list, o) => setSlide(s => ({ ...s, objs: [...s.objs, ...list] }), { pick: list.map(x => x.id), ...o });
const travel = (a, b) => { flushEd(); if (!a.length) return; const e = ed && { ...ed, pos: edSel() }; edOff(); const h = a.pop(); b.push({ d: D, cur, sel }); H.key = null; sel = h.sel; setD(h.d, h.cur); if (e && byId(e.id)) edOn(e.id, e.cell, e.pos || 'end'); T.changed(); };
/* Images : une seule copie (Blob), référencée par identifiant partout */
const addImg = async i => { const id = 'i' + T.uid(), blob = i.blob || (i.src instanceof Blob ? i.src : toBlob(i.src)); IM.set(id, { blob, w: i.w, h: i.h, url: URL.createObjectURL(blob) }); return id; };
const toBlob = src => { const [, m, b] = /^data:([^;,]+)[^,]*,(.*)$/s.exec(src) || [], s = atob(b || ''), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return new Blob([a], { type: m || 'image/png' }); };
const usedImgs = d => { const u = new Set(), f = x => { if (x?.img) u.add(x.img); if (x?.fill?.img) u.add(x.fill.img); if (x?.bg?.img) u.add(x.bg.img); }; for (const s of d.slides) { f(s); s.objs.forEach(f); } for (const l of d.layouts || []) { f(l); l.deco.forEach(f); } return u; };

/* ---------- Plan de travail ---------- */
let host, live = new Map(), shown = null, fmtC = null;
const ensureStage = () => { host.style.transform = `scale(${Z})`; ui.w.style.width = D.w * Z + 'px'; ui.w.style.height = D.h * Z + 'px'; };
const mkEl = h => { const d = document.createElement('div'); d.innerHTML = h; return d.firstElementChild; };
const drawStage = force => {
  if (!ui || view !== 'normal') { shown = null; return; }
  const s = S(), cx = cxOf(s, { ed: true }), k = s.id + '|' + stamp, sl = host.firstElementChild;
  if (force || !shown || shown.k !== k || shown.bg !== s.bg || shown.lay !== s.layout || shown.nf !== s.nf || shown.i !== cur) {
    edOff(true); live = new Map(); host.innerHTML = slideHtml(s, cur, { ed: true }); shown = { k, bg: s.bg, lay: s.layout, nf: s.nf, i: cur };
    const els = host.firstElementChild.querySelectorAll('.o[data-id]'), m = {}; els.forEach(e => m[e.dataset.id] = e); s.objs.forEach(o => { const e = m[o.id]; e.classList.add('ob'); live.set(o.id, { o, e }); }); fitIn(host, s, true);
    if (ui.n.value !== (s.notes || '')) ui.n.value = s.notes || '';
  } else if (shown.objs !== s.objs) {
    const keep = new Set(), ch = []; let prev = null;
    for (const o of s.objs) {
      keep.add(o.id); let l = live.get(o.id);
      if (!l || (l.o !== o && ed?.id !== o.id)) { const e = mkEl(objHtml(o, cx)); e.classList.add('ob'); if (l) l.e.replaceWith(e); live.set(o.id, l = { o, e }); ch.push(o); } else if (l.o !== o) { l.o = o; place(l.e, bx(o)); }
      if (prev ? prev.nextSibling !== l.e : !l.e.parentNode) prev ? prev.after(l.e) : sl.append(l.e); prev = l.e;
    }
    for (const [id, l] of live) if (!keep.has(id)) { l.e.remove(); live.delete(id); }
    if (ch.length) fitIn(host, { ...s, objs: ch }, true);
  }
  if (ui.n.value !== (s.notes || '') && document.activeElement !== ui.n) ui.n.value = s.notes || '';
  shown.objs = S().objs; drawSel(); stat();
};
const place = (e, b) => { const s = e.style; s.left = b.x + 'px'; s.top = b.y + 'px'; s.width = b.w + 'px'; s.height = b.h + 'px'; };
/* Ajuste la taille du texte (rétrécir) ou la hauteur du cadre (agrandir). o.k et o.h mesurés sont écrits sans étape d'annulation. */
const fitObj = (o, e, L) => {
  if (o.type === 'table') { const tr = e.querySelectorAll('tr'), t = e.firstElementChild; t.style.height = 'auto'; const m = [...tr].map(r => r.offsetHeight); t.style.height = ''; if (m.some((v, i) => Math.abs(v - o.rows[i]) > 1.5)) { o.rows = m.map((v, i) => Math.max(o.rows[i], v)); o.h = o.rows.reduce((a, b) => a + b, 0); e.style.height = o.h + 'px'; } return; }
  if (!isTx(o) || blank(o)) return; const st = styleOf(o, L), tb = $q(e, '.tb'), x = $q(e, '.tx'); if (!x) return;
  const pad = st.ins[1] + st.ins[3];
  if (st.fit === 'grow' && !o.vt) { const h = Math.max(20, x.offsetHeight + pad); if (Math.abs(h - bx1(o, L).h) > 1) { o.h = r1(h); e.style.height = o.h + 'px'; } }
  else if (st.fit === 'shrink') { let k = 1; const max = tb.clientHeight - pad + 1, set = v => x.style.fontSize = r1(v * PT * 10) + 'px'; set(1); let h = x.offsetHeight; for (let n = 0; h > max && n < 6 && k > .3; n++) { k = Math.max(.3, Math.floor(k * Math.min(.97, Math.sqrt(max / h) + .01) * 50) / 50); set(k); h = x.offsetHeight; } o.k = k; }
};
const bx1 = (o, L) => box(o, L);
const fitIn = (h, s, all) => { const L = layOf(s); for (const o of s.objs) if ((all || o.k == null) && (isTx(o) || o.type === 'table') && ed?.id !== o.id) { const e = h.querySelector(`[data-id="${o.id}"]`); if (e) fitObj(o, e, L); } };

/* ---------- Vignettes et trieuse : lignes virtualisées, rendu à temps perdu ---------- */
const strip = { items: new Map(), pos: [], q: null };
const TH = 108;
/* Téléphone : les vignettes passent sous la diapo, en grille. */
const geom = () => { const s = view === 'sort', g = s || T.m, cw = ui.l.clientWidth, w = s && !T.m ? 176 : g ? Math.max(60, Math.floor((cw - 16) / (s ? 2 : 3)) - 30) : TH, n = g ? Math.max(1, Math.floor((cw - 16) / (w + 30))) : 1, h = Math.round(w * D.h / D.w); return { g, w, n, h, k: w / D.w, cell: g ? w + 30 : cw }; };
const drawStrip = re => {
  if (!ui || view === 'plan') return; const G = geom();
  if (re || strip.pos.length !== D.slides.length || strip.g !== G.g + '|' + G.n + G.h || strip.sl !== D.slides) {
    let y = 6, c = 0; strip.g = G.g + '|' + G.n + G.h; strip.sl = D.slides; strip.pos = D.slides.map(s => { if (s.sec) { if (c) { y += G.h + 22; c = 0; } y += 20; } const p = { x: G.g ? 26 + c * G.cell : 24, y }; if (++c >= G.n) { c = 0; y += G.h + (G.g ? 22 : 8); } return p; }); ui.lc.style.height = y + G.h + 24 + 'px';
  }
  const top = ui.l.scrollTop, bot = top + ui.l.clientHeight, need = new Set(), todo = [];
  for (let i = 0; i < D.slides.length; i++) {
    const p = strip.pos[i]; if (p.y + G.h < top - 40 || p.y > bot + 40) continue; const s = D.slides[i]; need.add(s.id); let t = strip.items.get(s.id);
    if (!t) { const b = el('div', { class: 'di-tb' }); t = { e: el('div', { class: 'di-t' }, el('span', { class: 'n' }), b), b }; strip.items.set(s.id, t); }
    if (!t.e.parentNode) ui.lc.append(t.e); const pk = p.x + ',' + p.y; if (t.pk !== pk) { t.pk = pk; t.e.style.left = p.x + 'px'; t.e.style.top = p.y + 'px'; }
    if (t.i !== i) { t.i = i; t.e.firstChild.textContent = i + 1; t.e.dataset.i = i; }
    const c = 'di-t' + (i === cur ? ' cur' : '') + (ssel.has(s.id) ? ' on' : '') + (s.hidden ? ' hid' : '') + (s.tr || s.objs.some(o => o.fx) ? ' fx' : ''); if (t.c !== c) t.e.className = t.c = c;
    if (t.sec !== (s.sec || '')) { t.sec = s.sec || ''; t.e.dataset.sec = t.sec; } 
    if (t.w !== G.w || t.H !== G.h) { t.w = G.w; t.H = G.h; t.b.style.width = G.w + 'px'; t.b.style.height = G.h + 'px'; t.s = null; }
    if (t.s !== s || t.st !== stamp || t.fi !== (D.footer?.num ? i : 0)) todo.push([t, s, i]);
  }
  for (const [id, t] of strip.items) if (!need.has(id)) { t.e.remove(); if (strip.items.size > 40 || !D.slides.some(s => s.id === id)) strip.items.delete(id); }
  clearTimeout(strip.q); if (todo.length) { const step = () => { if (!ui) return; const x = todo.shift(); if (!x) return; const [t, s, i] = x; if (t.e.parentNode && D.slides[i] === s) { t.s = s; t.st = stamp; t.fi = D.footer?.num ? i : 0; t.b.innerHTML = slideHtml(s, i, {}); t.b.firstChild.style.transform = `scale(${geomK})`; fitIn(t.b, s); } strip.q = setTimeout(step, 12); }, geomK = G.k; strip.q = setTimeout(step, todo[0][0].s ? (ed || dragging ? 700 : 160) : 0); }
};
let dragging = false;
const showThumb = () => { const p = strip.pos[cur]; if (!p || !ui) return; const h = geom().h; if (p.y - 22 < ui.l.scrollTop) ui.l.scrollTop = p.y - 26; else if (p.y + h > ui.l.scrollTop + ui.l.clientHeight) ui.l.scrollTop = p.y + h + 10 - ui.l.clientHeight; };
const goTo = (i, o = {}) => {
  i = clamp(i, 0, D.slides.length - 1); flushEd();
  if (o.range) { const [a, b] = [Math.min(i, anchor), Math.max(i, anchor)]; ssel = new Set(D.slides.slice(a, b + 1).map(s => s.id)); } else if (o.add) { const id = D.slides[i].id; if (ssel.has(id) && ssel.size > 1) { ssel.delete(id); if (i === cur) i = D.slides.findIndex(s => ssel.has(s.id)); } else ssel.add(id); anchor = i; } else { ssel = new Set([D.slides[i].id]); anchor = i; }
  if (i !== cur) { edOff(); sel = []; tsel = null; cur = i; fmtC = null; drawStage(); } drawStrip(); showThumb(); paneSoon(); T.refresh();
};
let anchor = 0;
/* Clic, multi-sélection et glisser-déposer des vignettes */
const stripDown = e => {
  const t = e.target.closest('.di-t'); if (!t || e.button === 1) return; const i = +t.dataset.i, id = D.slides[i].id; ui.l.focus({ preventScroll: true });
  if (e.button === 2) { if (!ssel.has(id)) goTo(i); return; } e.preventDefault();
  if (e.ctrlKey || e.metaKey) return goTo(i, { add: 1 }); if (e.shiftKey) return goTo(i, { range: 1 }); const multi = ssel.has(id) && ssel.size > 1; if (!multi) goTo(i);
  let to = null; const bar = el('div', { class: 'di-bar' }), G = geom();
  drag(e, (dx, dy, ev) => {
    if (to == null && Math.abs(dx) + Math.abs(dy) < 6) return; const r = ui.l.getBoundingClientRect(); if (ev.clientY < r.top + 24) ui.l.scrollTop -= 14; else if (ev.clientY > r.bottom - 24) ui.l.scrollTop += 14;
    const y = ev.clientY - r.top + ui.l.scrollTop, x = ev.clientX - r.left; to = strip.pos.length; let best = 1e9;
    strip.pos.forEach((p, k) => { const d = G.g ? (y < p.y || y > p.y + G.h + 22 ? 1e4 : 0) + Math.abs(x - p.x) : Math.abs(y - p.y); if (d < best) { best = d; to = k; } const d2 = G.g ? (y < p.y || y > p.y + G.h + 22 ? 1e4 : 0) + Math.abs(x - p.x - G.w) : Math.abs(y - p.y - G.h); if (d2 < best) { best = d2; to = k + 1; } });
    const q = strip.pos[Math.min(to, strip.pos.length - 1)], end = to >= strip.pos.length || (G.g && to && strip.pos[to].y !== strip.pos[to - 1].y && y < strip.pos[to].y); const w = end ? strip.pos[to - 1] : q;
    bar.style.cssText = G.g ? `left:${end ? w.x + G.w + 4 : w.x - 7}px;top:${w.y}px;width:3px;height:${G.h}px` : `left:20px;top:${end ? w.y + G.h + 3 : w.y - 6}px;width:${G.w + 8}px;height:3px`; if (!bar.parentNode) ui.lc.append(bar);
  }, ok => { bar.remove(); if (ok && to != null) moveSlides(to); else if (ok && multi) goTo(i); });
};
const ssIdx = () => D.slides.map((s, i) => ssel.has(s.id) ? i : -1).filter(i => i >= 0);
const moveSlides = to => { const k = new Set(ssel), c = S().id, a = D.slides.slice(0, to).filter(s => !k.has(s.id)), b = D.slides.slice(to).filter(s => !k.has(s.id)), sl = [...a, ...D.slides.filter(s => k.has(s.id)), ...b]; if (sl.every((s, i) => s === D.slides[i])) return; commit({ ...D, slides: sl }); cur = sl.findIndex(s => s.id === c); shown = null; drawStage(); drawStrip(true); showThumb(); };

/* ---------- Glisser générique : une mise à jour par image, Échap annule ---------- */
const drag = (e, move, up) => {
  let ev = e, raf = 0; const x0 = e.clientX, y0 = e.clientY; dragging = true;
  const run = () => { raf = 0; move(ev.clientX - x0, ev.clientY - y0, ev); }, mv = x => { ev = x; if (!raf) raf = requestAnimationFrame(run); };
  const end = ok => { if (raf) { cancelAnimationFrame(raf); if (ok) run(); } dragging = false; removeEventListener('pointermove', mv); removeEventListener('pointerup', u); removeEventListener('pointercancel', c); removeEventListener('keydown', k, true); up(ok, ev); }, u = x => { ev = x; end(true); }, c = () => end(false), k = x => { if (x.key === 'Escape') { x.preventDefault(); x.stopPropagation(); end(false); } };
  addEventListener('pointermove', mv); addEventListener('pointerup', u); addEventListener('pointercancel', c); addEventListener('keydown', k, true);
};

/* ---------- Sélection et poignées (calque non mis à l'échelle) ---------- */
const rad = a => (a || 0) * Math.PI / 180, rot = (x, y, a) => { const c = Math.cos(a), s = Math.sin(a); return [x * c - y * s, x * s + y * c]; };
const aabb = b => { if (!b.rot) return { x: b.x, y: b.y, w: b.w, h: b.h }; const a = rad(b.rot), W = Math.abs(b.w * Math.cos(a)) + Math.abs(b.h * Math.sin(a)), Hh = Math.abs(b.w * Math.sin(a)) + Math.abs(b.h * Math.cos(a)); return { x: b.x + (b.w - W) / 2, y: b.y + (b.h - Hh) / 2, w: W, h: Hh }; };
const union = bs => { const x = Math.min(...bs.map(b => b.x)), y = Math.min(...bs.map(b => b.y)); return { x, y, w: Math.max(...bs.map(b => b.x + b.w)) - x, h: Math.max(...bs.map(b => b.y + b.h)) - y }; };
const HS = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const drawSel = bs => {
  if (!ui) return; const os = selO(), B = bs || os.map(o => ({ ...bx(o), t: o.type, lk: o.lk, o })), o = os.length === 1 ? os[0] : null;
  const fr = (b, c, h = '') => `<div class="${c}" style="left:${r1(b.x * Z)}px;top:${r1(b.y * Z)}px;width:${r1(b.w * Z)}px;height:${r1(b.h * Z)}px;${b.rot ? `transform:rotate(${b.rot}deg)` : ''}">${h}</div>`, hs = (l, r) => l.map(k => `<i class="di-h ${k}" data-h="${k}"></i>`).join('') + (r ? '<i class="di-h rot" data-h="rot" title="Pivoter"></i>' : '');
  let h = ''; const g = os.length > 1;
  if (o?.type === 'line' && !o.lk) { const [a, b] = ends(o, B[0]); h = [a, b].map((p, i) => `<i class="di-h pt" data-h="p${i}" style="left:${r1(p[0] * Z)}px;top:${r1(p[1] * Z)}px"></i>`).join(''); }
  else if (o) { h = fr(B[0], 'di-f' + (ed ? ' ed' : '') + (o.lk ? ' lk' : ''), o.lk ? '' : hs(o.type === 'table' ? ['e', 's', 'se', 'w'] : HS, o.type !== 'table')); if (o.type === 'table' && !o.lk) { let x = B[0].x; const ck = colK(o, B[0]); h += o.cols.slice(0, -1).map((w, i) => `<i class="di-cl" data-cl="${i}" style="left:${r1((x += w * ck) * Z)}px;top:${r1(B[0].y * Z)}px;height:${r1(B[0].h * Z)}px"></i>`).join(''); } if (crop) h += fr(B[0], 'di-cr'); }
  else if (g) h = B.map(b => fr(b, 'di-f thin')).join('') + (os.some(x => x.lk) ? '' : fr(union(B.map(aabb)), 'di-f', hs(HS, true)));
  ui.sel.innerHTML = h; ui.sel.style.transform = '';
  host.querySelectorAll('td.sel').forEach(e => e.classList.remove('sel')); if (tsel && o?.type === 'table') live.get(o.id).e.querySelectorAll('td').forEach(td => { const r = +td.dataset.r, c = +td.dataset.c; if (r >= tsel.r0 && r <= tsel.r1 && c >= tsel.c0 && c <= tsel.c1) td.classList.add('sel'); });
};
const ends = (o, b) => { const a = [b.x + (o.fh ? b.w : 0), b.y + (o.fv ? b.h : 0)], z = [b.x + (o.fh ? 0 : b.w), b.y + (o.fv ? 0 : b.h)]; return [a, z]; };
const select = (ids, o = {}) => { if (ed && !ids.includes(ed.id)) edOff(); if (crop && ids[0] !== crop) crop = null; sel = ids; if (!o.keep) tsel = null; fmtC = null; drawSel(); stat(); paneSoon(); T.refresh(); };
const grp = id => { const o = byId(id); return o?.g ? S().objs.filter(x => x.g === o.g).map(x => x.id) : [id]; };
let crop = null;
/* Repères magnétiques : bords et centres des autres objets et de la diapo */
const guides = skip => { const X = [0, D.w / 2, D.w, D.w * .05625, D.w * .94375], Y = [0, D.h / 2, D.h]; for (const o of S().objs) if (!skip.has(o.id)) { const b = aabb(bx(o)); X.push(b.x, b.x + b.w / 2, b.x + b.w); Y.push(b.y, b.y + b.h / 2, b.y + b.h); } return { X, Y }; };
const snapV = (vals, list) => { const tol = 6 / Z; let d = 0, m = tol, at = null; for (const v of vals) for (const g of list) if (Math.abs(g - v) < m) { m = Math.abs(g - v); d = g - v; at = g; } return [d, at]; };
const lines = (x, y) => { ui.g.innerHTML = (x != null ? `<i style="left:${r1(x * Z)}px;top:0;bottom:0;width:1px"></i>` : '') + (y != null ? `<i style="top:${r1(y * Z)}px;left:0;right:0;height:1px"></i>` : ''); };
const GR = 20, toGrid = v => Math.round(v / GR) * GR;
const pt = e => { const r = ui.w.getBoundingClientRect(); return [(e.clientX - r.left) / Z, (e.clientY - r.top) / Z]; };
const moveDrag = (e, click) => {
  const ids = sel.filter(id => !byId(id).lk), B = ids.map(id => ({ ...bx(byId(id)) })), els = ids.map(id => live.get(id).e), U = B.length && union(B.map(aabb)), G = guides(new Set(ids)); let on = false, dx = 0, dy = 0;
  drag(e, (px, py, ev) => {
    if (!on && Math.abs(px) + Math.abs(py) < 4) return; if (!B.length) return; on = true; dx = px / Z; dy = py / Z; if (ev.shiftKey) Math.abs(dx) > Math.abs(dy) ? dy = 0 : dx = 0; let gx = null, gy = null;
    if (pref.grid && !ev.altKey) { dx = toGrid(U.x + dx) - U.x; dy = toGrid(U.y + dy) - U.y; } else if (pref.magnet && !ev.altKey) { const [a, x] = snapV([U.x + dx, U.x + dx + U.w / 2, U.x + dx + U.w], G.X), [b, y] = snapV([U.y + dy, U.y + dy + U.h / 2, U.y + dy + U.h], G.Y); dx += a; dy += b; gx = x; gy = y; }
    els.forEach((x, i) => { x.style.left = B[i].x + dx + 'px'; x.style.top = B[i].y + dy + 'px'; }); ui.sel.style.transform = `translate(${dx * Z}px,${dy * Z}px)`; lines(gx, gy);
  }, (ok, ev) => {
    ui.g.textContent = ''; if (!on) return ok && click?.(ev); if (!ok) { els.forEach((x, i) => { x.style.left = B[i].x + 'px'; x.style.top = B[i].y + 'px'; }); return drawSel(); }
    const m = new Map(ids.map((id, i) => [id, B[i]])), mv = o => { const b = m.get(o.id); return { ...o, x: r1(b.x + dx), y: r1(b.y + dy), w: b.w, h: b.h }; };
    if (ev.ctrlKey && !crop) { const ng = {}, c = ids.map(id => { const o = byId(id); return { ...mv(o), id: T.uid(), ph: undefined, g: o.g && (ng[o.g] ||= T.uid()) }; }).map((o, i) => bake(byId(ids[i]), o)); els.forEach((x, i) => { x.style.left = B[i].x + 'px'; x.style.top = B[i].y + 'px'; }); return addObjs(c); }
    setObjs(ids, mv);
  });
};
/* Fige le style hérité de la disposition dans un objet détaché (copie, dégroupage de la disposition) */
const bake = (src, o, L = L0()) => { const p = phOf(src, L); if (!p || !isTx(o)) return { ...o, ph: undefined }; const st = styleOf(src, L); return { ...o, ph: undefined, an: st.an, fit: st.fit, p: (o.p || []).map(q => { const l = lvOf(st.lv, q), { bu, ml, in: i, ls, sb, sa, al, ...rs } = l; return { al, ls, sb, sa, ...(bu ? { bu, ml, in: i } : ml ? { ml, in: i } : {}), ...q, r: q.r.map(r => ({ ...clean(rs), ...r })) }; }) }; };
const clean = o => { for (const k in o) if (o[k] === undefined) delete o[k]; return o; };
const sizeDrag = (e, h) => {
  const os = selO(), B = os.map(o => ({ ...bx(o) })), U = os.length > 1 ? { ...union(B.map(aabb)), rot: 0 } : B[0], a = rad(U.rot), hx = /e/.test(h) ? 1 : /w/.test(h) ? -1 : 0, hy = /s/.test(h) ? 1 : /n/.test(h) ? -1 : 0, C = [U.x + U.w / 2, U.y + U.h / 2], G = guides(new Set(sel)), o = os[0], table = os.length === 1 && o.type === 'table', cr0 = crop && (cropOf(o, B[0], L0()) || [0, 0, 0, 0]);
  if (h === 'rot') { const r = ui.w.getBoundingClientRect(), ang = v => Math.atan2(v.clientY - r.top - C[1] * Z, v.clientX - r.left - C[0] * Z) * 180 / Math.PI, a0 = ang(e); let N = B;
    return drag(e, (x, y, ev) => { let d = ang(ev) - a0; if (os.length === 1) { d += U.rot || 0; d = ev.shiftKey ? Math.round(d / 15) * 15 : [0, 45, 90, 135, 180, -45, -90, -135, -180, 270, 360].find(k => Math.abs(k - d) < 3) ?? d; d -= U.rot || 0; } else if (ev.shiftKey) d = Math.round(d / 15) * 15; N = turn(B, C, d); N.forEach((b, i) => { const l = live.get(sel[i]).e; place(l, b); l.style.transform = `rotate(${b.rot}deg)`; }); drawSel(N); }, ok => ok && N !== B ? putBoxes(N) : drawStage(true)); }
  let N = null, cr = cr0;
  drag(e, (px, py, ev) => {
    let [dx, dy] = [px / Z, py / Z], gx = null, gy = null;
    if (!a && !ev.altKey) { const ex = hx > 0 ? U.x + U.w : U.x, ey = hy > 0 ? U.y + U.h : U.y; if (pref.grid) { if (hx) dx = toGrid(ex + dx) - ex; if (hy) dy = toGrid(ey + dy) - ey; } else if (pref.magnet) { if (hx) { const [q, x] = snapV([ex + dx], G.X); dx += q; gx = x; } if (hy) { const [q, y] = snapV([ey + dy], G.Y); dy += q; gy = y; } } }
    const [lx, ly] = rot(dx, dy, -a), sym = ev.ctrlKey ? 2 : 1; let w = Math.max(6, U.w + hx * lx * sym), hh = Math.max(6, U.h + hy * ly * sym);
    if (!crop && !table && hx && hy && ((o.type === 'image') !== ev.shiftKey || os.length > 1 && !ev.shiftKey)) { const k = Math.max(w / U.w, hh / U.h); w = U.w * k; hh = U.h * k; gx = gy = null; }
    if (crop) { const s = (n, d) => Math.max(n, d); if (hx) w = Math.min(w, U.w + (hx > 0 ? cr0[2] : cr0[0]) / (1 - cr0[0] - cr0[2]) * U.w); if (hy) hh = Math.min(hh, U.h + (hy > 0 ? cr0[3] : cr0[1]) / (1 - cr0[1] - cr0[3]) * U.h); const kw = (U.w - w) / U.w * (1 - cr0[0] - cr0[2]), kh = (U.h - hh) / U.h * (1 - cr0[1] - cr0[3]); cr = [...cr0]; if (hx) cr[hx > 0 ? 2 : 0] = s(0, cr0[hx > 0 ? 2 : 0] + kw); if (hy) cr[hy > 0 ? 3 : 1] = s(0, cr0[hy > 0 ? 3 : 1] + kh); }
    const [ox, oy] = ev.ctrlKey ? [0, 0] : rot(hx * (w - U.w) / 2, hy * (hh - U.h) / 2, a), nu = { x: C[0] + ox - w / 2, y: C[1] + oy - hh / 2, w, h: hh, rot: U.rot };
    N = os.length > 1 ? B.map(b => ({ ...b, x: nu.x + (b.x - U.x) * w / U.w, y: nu.y + (b.y - U.y) * hh / U.h, w: b.w * w / U.w, h: b.h * hh / U.h })) : [nu];
    os.forEach((q, i) => { const l = live.get(q.id), t = resized(q, N[i], B[i]); if (crop) t.cr = cr; const n = mkEl(objHtml(t, cxOf(S(), { ed: true }))); n.classList.add('ob'); l.e.replaceWith(n); l.e = n; l.o = null; }); drawSel(N); lines(gx, gy);
  }, ok => { ui.g.textContent = ''; if (ok && N) putBoxes(N, B, crop && { cr: cr.map(v => Math.round(v * 1e4) / 1e4) }); else drawStage(true); });
};
const resized = (o, n, b) => { const q = { ...o, x: r1(n.x), y: r1(n.y), w: r1(n.w), h: r1(n.h) }; if (n.rot != null) q.rot = r1(n.rot) || undefined; if (o.type === 'table') { const kx = n.w / b.w, ky = n.h / b.h; q.cols = o.cols.map(v => r1(v * kx)); q.rows = o.rows.map(v => r1(v * ky)); } if (o.type === 'text' && !o.ph && !o.vt && !o.fill && b && Math.abs(n.h - b.h) > 1 && (o.fit || 'grow') === 'grow') q.fit = 'none'; if (o.cg) q.cg = o.cg; return q; };
const putBoxes = (N, B, x) => { const ids = [...sel]; live.forEach(l => { if (ids.includes(l.o?.id ?? '') || !l.o) l.o = null; }); setSlide(s => ({ ...s, objs: s.objs.map(o => { const i = ids.indexOf(o.id); return i < 0 ? o : { ...resized(o, N[i], B?.[i] || N[i]), ...x }; }) })); };
const turn = (B, C, d) => B.map(b => { const [x, y] = rot(b.x + b.w / 2 - C[0], b.y + b.h / 2 - C[1], rad(d)); let r = ((b.rot || 0) + d) % 360; if (r < 0) r += 360; return { ...b, x: C[0] + x - b.w / 2, y: C[1] + y - b.h / 2, rot: r }; });
const ptDrag = (e, k) => { const o = one(), P = ends(o, bx(o)), G = guides(new Set(sel)); let n = null; const f = 1 - k;
  drag(e, (x, y, ev) => { let q = [P[k][0] + x / Z, P[k][1] + y / Z], gx = null, gy = null; if (ev.shiftKey) { const dx = q[0] - P[f][0], dy = q[1] - P[f][1], a = Math.round(Math.atan2(dy, dx) / (Math.PI / 12)) * Math.PI / 12, d = Math.hypot(dx, dy); q = [P[f][0] + d * Math.cos(a), P[f][1] + d * Math.sin(a)]; } else if (pref.magnet && !ev.altKey) { const [a, u] = snapV([q[0]], G.X), [b, v] = snapV([q[1]], G.Y); q = [q[0] + a, q[1] + b]; gx = u; gy = v; } const R = k ? [P[0], q] : [q, P[1]]; n = lineBox(R[0], R[1]); const l = live.get(o.id), t = { ...o, ...n }, m = mkEl(objHtml(t, cxOf(S(), { ed: true }))); m.classList.add('ob'); l.e.replaceWith(m); l.e = m; l.o = null; ui.sel.innerHTML = R.map((p, i) => `<i class="di-h pt" data-h="p${i}" style="left:${p[0] * Z}px;top:${p[1] * Z}px"></i>`).join(''); lines(gx, gy); }, ok => { ui.g.textContent = ''; ok && n ? setObjs([o.id], q => ({ ...q, ...n })) : drawStage(true); }); };
const lineBox = (a, b) => ({ x: r1(Math.min(a[0], b[0])), y: r1(Math.min(a[1], b[1])), w: r1(Math.abs(a[0] - b[0])), h: r1(Math.abs(a[1] - b[1])), fh: b[0] < a[0] || undefined, fv: b[1] < a[1] || undefined, rot: undefined });
const colDrag = (e, i) => { const o = one(), ck = colK(o, bx(o)), c = o.cols.map(w => w * ck); let n = null; drag(e, x => { const d = clamp(x / Z, 24 - c[i], c[i + 1] - 24); n = c.map((w, k) => r1(k === i ? w + d : k === i + 1 ? w - d : w)); const cg = live.get(o.id).e.querySelectorAll('col'); n.forEach((w, k) => cg[k].style.width = w + 'px'); }, ok => ok && n ? setObjs([o.id], q => ({ ...q, cols: n })) : drawStage(true)); };

/* ---------- Souris sur le plan de travail ---------- */
let place1 = null; /* outil d'insertion actif : {draw(box|null)} */
const stageDown = e => {
  if (e.button === 1) return; const t = e.target;
  if (ed && ed.host.contains(t)) { if (e.button === 0 && ed.cell) cellDrag(e, true); return; }
  if (t === ui.c && (e.offsetX > ui.c.clientWidth || e.offsetY > ui.c.clientHeight)) return; /* barres de défilement */
  const h = t.dataset?.h, ins = t.closest('[data-ins]');
  if (e.button === 0 && h) { e.preventDefault(); if (ed) edOff(); return h[0] === 'p' ? ptDrag(e, +h[1]) : sizeDrag(e, h); } if (e.button === 0 && t.dataset.cl) { e.preventDefault(); if (ed) edOff(); return colDrag(e, +t.dataset.cl); }
  if (place1 && e.button === 0) { e.preventDefault(); return drawNew(e); }
  if (ins && e.button === 0) { e.preventDefault(); select([ins.closest('.o').dataset.id]); return { table: () => T.menu(ins, [{ label: '3 x 3', run: () => insTable(3, 3) }, { label: '4 x 4', run: () => insTable(4, 4) }, { label: '5 x 3', run: () => insTable(5, 3) }, { label: '6 x 5', run: () => insTable(6, 5) }]), chart: insChart, image: insImage }[ins.dataset.ins](); }
  const x = t.closest('.ob'), id = x?.dataset.id;
  if (!id) { if (e.button === 2) { select([]); return; } e.preventDefault(); ui.c.focus({ preventScroll: true }); if (!e.shiftKey) select([]); return e.pointerType === 'touch' ? 0 : band(e); }
  const o = byId(id), g = grp(id), was = sel.includes(id), td = t.closest('td');
  if (e.button === 2) { if (!was) select(g); return; }
  if (e.ctrlKey || e.shiftKey) { e.preventDefault(); ui.c.focus({ preventScroll: true }); if (!(e.ctrlKey && was)) { const add = !was; if (add) select([...new Set([...sel, ...g])]); else if (e.shiftKey) { select(sel.filter(i => !g.includes(i))); return; } } return moveDrag(e, () => e.ctrlKey && was && select(sel.filter(i => !g.includes(i)))); }
  if (brush) { e.preventDefault(); select([id]); return brushTo(); }
  if (td && was && sel.length === 1 && !o.lk) { e.preventDefault(); return cellDrag(e); }
  e.preventDefault(); if (!was) select(g); else if (tsel) { tsel = null; drawSel(); } ui.c.focus({ preventScroll: true });
  moveDrag(e, ev => { if (sel.length > 1) return select(g); if (o.lk || !byId(id)) return; const p = phOf(o, L0()); if (p?.kind === 'pic' && blank(o)) return insImage(); if (o.type === 'text' || (was && o.type === 'shape')) edOn(id, null, ev); });
};
const band = e => { const [x0, y0] = pt(e); let b = null; drag(e, (x, y) => { if (!b && Math.abs(x) + Math.abs(y) < 5) return; b = { x: Math.min(x0, x0 + x / Z), y: Math.min(y0, y0 + y / Z), w: Math.abs(x) / Z, h: Math.abs(y) / Z }; ui.g.innerHTML = `<b style="left:${b.x * Z}px;top:${b.y * Z}px;width:${b.w * Z}px;height:${b.h * Z}px"></b>`; }, () => { ui.g.textContent = ''; if (b) select([...new Set(S().objs.filter(o => { const q = aabb(bx(o)); return q.x >= b.x && q.y >= b.y && q.x + q.w <= b.x + b.w && q.y + q.h <= b.y + b.h; }).flatMap(o => grp(o.id)))]); }); };
/* Dessine un nouvel objet : glisser pour la taille, cliquer pour la taille par défaut */
const drawNew = e => { const [x0, y0] = pt(e), T0 = place1; let b = null, q = null; endPlace(); drag(e, (x, y, ev) => { if (!b && Math.abs(x) + Math.abs(y) < 5) return; let w = x / Z, h = y / Z; if (ev.shiftKey && !T0.line) { const m = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w || 1) * m; h = Math.sign(h || 1) * m; } if (ev.shiftKey && T0.line) Math.abs(w) > Math.abs(h) * 2 ? h = 0 : Math.abs(h) > Math.abs(w) * 2 ? w = 0 : 0; q = [[x0, y0], [x0 + w, y0 + h]]; b = lineBox(...q); ui.g.innerHTML = T0.line ? `<svg style="position:absolute;overflow:visible"><path d="M${x0 * Z} ${y0 * Z}L${q[1][0] * Z} ${q[1][1] * Z}" stroke="#B83C22"/></svg>` : `<b style="left:${b.x * Z}px;top:${b.y * Z}px;width:${b.w * Z}px;height:${b.h * Z}px"></b>`; }, ok => { ui.g.textContent = ''; if (ok) T0.make(b, [x0, y0]); }); };
const startPlace = p => { edOff(); place1 = p; ui.c.classList.add('put'); if (!pref.hint) { pref.hint = 1; T.toast('Cliquez ou tracez un cadre sur la diapo.'); } }, endPlace = () => { place1 = null; ui?.c.classList.remove('put'); };

/* ---------- Saisie de texte : le DOM ne sert que pendant la frappe, le modèle fait foi ---------- */
const readP = h => {
  const out = [];
  for (const n of h.childNodes) {
    if (n.nodeType === 3 && !n.data.trim()) continue; const base = n.dataset?.r ? JSON.parse(n.dataset.r) : {}, p = n.dataset?.p ? JSON.parse(n.dataset.p) : {}, r = []; let br = false;
    const walk = (x, f) => { if (x.nodeType === 3) { const t = x.data.replace(/\u200B/g, ''); if (t) { r.push({ ...f, t }); br = false; } } else if (x.nodeName === 'BR') { r.push({ ...f, t: '\n' }); br = true; } else { const g = x.dataset?.r && x !== n ? JSON.parse(x.dataset.r) : f; x.childNodes.forEach(c => walk(c, g)); } };
    walk(n, base); if (br) r.pop(); out.push(norm({ ...p, r }, base));
  }
  return out.length ? out : [{ r: [] }];
};
const same = (a, b) => { const k = Object.keys(a).filter(x => x !== 't'), j = Object.keys(b).filter(x => x !== 't'); return k.length === j.length && k.every(x => a[x] === b[x]); };
const norm = (p, e) => { const r = []; for (const x of p.r) { if (!x.t) continue; const l = r[r.length - 1]; if (l && same(l, x)) l.t += x.t; else r.push({ ...x }); } const q = { ...p, r }; delete q.e; const f = e || p.e || (p.r[0] && (({ t, ...o }) => o)(p.r[0])); if (!r.length && f && Object.keys(f).length) q.e = f; return q; };
const plen = p => p.r.reduce((a, r) => a + r.t.length, 0);
const slice = (p, a, b = 1e9) => { const out = []; let n = 0; for (const r of p.r) { const s = Math.max(a, n), e = Math.min(b, n + r.t.length); if (e > s) out.push({ ...r, t: r.t.slice(s - n, e - n) }); n += r.t.length; } return out; };
const fmtAt = (p, o) => { let n = 0; for (const r of p.r) { n += r.t.length; if (n >= o) { const { t, ...f } = r; return f; } } return p.e || {}; };
/* Opérations pures sur une liste de paragraphes ; positions {p,o} */
const cut = (P, a, b) => { const m = norm({ ...P[a.p], r: [...slice(P[a.p], 0, a.o), ...slice(P[b.p], b.o)] }, fmtAt(P[a.p], a.o || 1)); return [...P.slice(0, a.p), m, ...P.slice(b.p + 1)]; };
const paste = (P, a, Q) => { const p = P[a.p], f = fmtAt(p, a.o), q = Q.map(x => ({ ...x, r: x.r.map(r => ({ ...f, ...r })) })), h = slice(p, 0, a.o), t = slice(p, a.o), z = q.length - 1; if (!z) return [[...P.slice(0, a.p), norm({ ...p, r: [...h, ...q[0].r, ...t] }), ...P.slice(a.p + 1)], { p: a.p, o: a.o + plen(q[0]) }]; const pr = ({ r, e, ...o }) => o; return [[...P.slice(0, a.p), norm({ ...p, r: [...h, ...q[0].r] }, f), ...q.slice(1, -1).map(x => norm({ ...pr(p), ...x }, f)), norm({ ...pr(p), ...pr(q[z]), r: [...q[z].r, ...t] }, f), ...P.slice(a.p + 1)], { p: a.p + z, o: plen(q[z]) }]; };
const setR = (P, a, b, f) => P.map((p, i) => { if (i < a.p || i > b.p) return p; const s = i === a.p ? a.o : 0, e = i === b.p ? b.o : 1e9, ap = r => clean({ ...r, ...(typeof f === 'function' ? f(r, p) : f) }); if (!p.r.length) return { ...p, e: ap(p.e || {}) }; return norm({ ...p, r: [...slice(p, 0, s), ...slice(p, s, e).map(ap), ...slice(p, e)] }); });
const setPa = (P, a, b, f) => P.map((p, i) => i < a || i > b ? p : clean({ ...p, ...(typeof f === 'function' ? f(p) : f) }));
const domPos = (h, n, o) => {
  if (n === h) { const c = h.childNodes[o]; return c ? { p: o, o: 0 } : { p: h.childNodes.length - 1, o: 1e9 }; }
  let P = n.nodeType === 1 ? n : n.parentNode; while (P && P.parentNode !== h) P = P.parentNode; if (!P) return null; let c = 0, done = false;
  const walk = x => { if (done) return; if (x === n) { if (x.nodeType === 3) c += x.data.slice(0, o).replace(/\u200B/g, '').length; else for (let i = 0; i < o; i++) walk1(x.childNodes[i]); done = true; return; } if (x.nodeType === 3) c += x.data.replace(/\u200B/g, '').length; else if (x.nodeName === 'BR') c++; else x.childNodes.forEach(walk); };
  const walk1 = x => { if (x.nodeType === 3) c += x.data.replace(/\u200B/g, '').length; else if (x.nodeName === 'BR') c++; else x.childNodes.forEach(walk1); };
  walk(P); return { p: [...h.childNodes].indexOf(P), o: c };
};
const edSel = () => { if (!ed) return null; const s = getSelection(); if (!s.rangeCount || !ed.host.contains(s.anchorNode)) return ed.last || null; const r = s.getRangeAt(0), a = domPos(ed.host, r.startContainer, r.startOffset), b = r.collapsed ? a : domPos(ed.host, r.endContainer, r.endOffset); if (!a || !b) return null; return ed.last = { a, b, c: r.collapsed }; };
const domAt = (h, { p, o }) => { const P = h.childNodes[clamp(p, 0, h.childNodes.length - 1)]; let n = o, res = null; const walk = x => { if (res) return; if (x.nodeType === 3) { const l = x.data.replace(/\u200B/g, '').length; if (n <= l) { res = [x, n + (x.data.length - l && n === l ? x.data.length - l : 0)]; return; } n -= l; } else if (x.nodeName === 'BR') { if (n <= 0) { res = [x.parentNode, [...x.parentNode.childNodes].indexOf(x)]; return; } n--; } else x.childNodes.forEach(walk); }; walk(P); return res || [P, P.childNodes.length]; };
const putSel = (h, a, b = a) => { h.focus({ preventScroll: true }); const s = getSelection(), [n, o] = domAt(h, a), [m, q] = domAt(h, b); s.setBaseAndExtent(n, o, m, q); };
const edParas = o => ed.cell ? o.cells[ed.cell.r][ed.cell.c].p : o.p;
const edPut = (o, p) => ed.cell ? { ...o, cells: o.cells.map((r, i) => i === ed.cell.r ? r.map((c, k) => k === ed.cell.c ? { ...c, p } : c) : r) } : { ...o, p };
/* at : événement souris (caret sous le pointeur), 'all', 'end' ou {a,b} */
const edOn = (id, cell, at) => {
  if (ed) edOff(); let o = byId(id); if (!o || o.lk || !(isTx(o) || o.type === 'table')) return; if (sel[0] !== id || sel.length > 1) { sel = [id]; } tsel = null; const l = live.get(id); if (!l) return;
  const lv = cell ? cellLv(o, cell.r, cell.c) : styleOf(o, L0()).lv, P = (cell ? o.cells[cell.r][cell.c].p : o.p) || []; if (l.e.classList.contains('ph')) { const e = mkEl(objHtml({ ...o, p: [{ r: [{ t: '\u200B' }] }] }, cxOf(S(), { ed: true }))); e.classList.add('ob'); l.e.replaceWith(e); l.e = e; }
  const h = cell ? $q(l.e, `td[data-r="${cell.r}"][data-c="${cell.c}"] .tx`) : $q(l.e, '.tx'); if (!h) return; ed = { id, cell, host: h, lv, js: JSON.stringify(P), t: 0 };
  h.innerHTML = parasHtml(P.length ? P : [{ r: [] }], lv, theme(), true); h.contentEditable = 'true'; h.spellcheck = pref.spell !== false; l.e.classList.add('eding'); h.focus({ preventScroll: true });
  if (at === 'all') getSelection().selectAllChildren(h); else if (at?.a) putSel(h, at.a, at.b); else if (at?.clientX != null && caretAt(h, at)) { } else putSel(h, { p: 1e9, o: 1e9 }); fmtC = null; drawSel(); T.refresh();
};
const caretAt = (h, e) => { let n, o; if (document.caretPositionFromPoint) { const c = document.caretPositionFromPoint(e.clientX, e.clientY); n = c?.offsetNode; o = c?.offset; } else { const r = document.caretRangeFromPoint(e.clientX, e.clientY); n = r?.startContainer; o = r?.startOffset; } if (!n || !h.contains(n)) return false; getSelection().collapse(n, o); return true; };
const tyKey = () => 'ty' + ed.id + (ed.cell ? ed.cell.r + '.' + ed.cell.c : '');
/* Écrit la saisie en cours dans le modèle */
const flushEd = () => { if (!ed) return; clearTimeout(ed.t); ed.t = 0; if (!ed.dirty) return; ed.dirty = false; edStore(readP(ed.host), tyKey()); };
const edStore = (P, key) => {
  const js = JSON.stringify(P); if (js === ed.js) return; ed.js = js; const o = byId(ed.id), n = edPut(o, P), e = live.get(ed.id).e; const q = clean({ ...n }); if (!ed.cell) q.k = undefined;
  if (q.type === 'table' || styleOf(q, L0()).fit !== 'none') { const save = ed; fitObj(q, e, L0()); ed = save; } setObjs([ed.id], () => q, { key });
};
/* Applique une opération de modèle pendant la saisie et replace le curseur */
const edOp = (P, a, b = a, key = null) => { ed.host.innerHTML = parasHtml(P, ed.lv, theme(), true); putSel(ed.host, a, b); ed.dirty = false; H.key = null; edStore(P, key); fmtC = null; T.refresh(); };
const edOff = quiet => { if (!ed) return; if (!quiet) flushEd(); else clearTimeout(ed.t); const { id, host: h } = ed; ed = null; fmtC = null; if (h.contains(document.activeElement) || document.activeElement === h) ui?.c.focus({ preventScroll: true }); if (quiet) return; const o = byId(id), l = live.get(id); if (o && l) { const e = mkEl(objHtml(o, cxOf(S(), { ed: true }))); e.classList.add('ob'); l.e.replaceWith(e); l.e = e; l.o = o; if (o.k == null) fitObj(o, e, L0()); } drawSel(); if (o?.type === 'text' && !o.ph && blank(o) && !o.fill && !o.ln) { sel = sel.filter(i => i !== id); D = { ...D, slides: D.slides.map((s, i) => i === cur ? { ...s, objs: s.objs.filter(x => x.id !== id) } : s) }; drawStage(); } };
const edKey = e => {
  const k = e.key, s = () => edSel(), P = () => readP(ed.host);
  if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); if (brush) { brush = null; ui.c.classList.remove('br'); return; } edOff(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) { if (k === 'Enter' && e.ctrlKey) { e.preventDefault(); nextPh(); } return; }
  if (k === 'Tab') { e.preventDefault(); if (ed.cell) return cellTab(e.shiftKey ? -1 : 1); const c = s(); if (!c) return; const p = P(); if (c.c && c.a.o && !e.shiftKey) { const [Q, a] = paste(p, c.a, [{ r: [{ t: '\t' }] }]); return edOp(Q, a); } return edOp(setPa(p, c.a.p, c.b.p, x => ({ l: clamp((x.l || 0) + (e.shiftKey ? -1 : 1), 0, 4) || undefined })), c.a, c.b); }
  if (k === 'Enter') { e.preventDefault(); const c = s(); if (!c) return; let p = P(); if (!c.c) p = cut(p, c.a, c.b); const q = p[c.a.p], bu = q.bu ?? lvOf(ed.lv, q).bu; if (e.shiftKey) { const [Q, a] = paste(p, c.a, [{ r: [{ t: '\n' }] }]); return edOp(Q, a); } if (!plen(q) && bu && (q.l || q.bu)) return edOp(setPa(p, c.a.p, c.a.p, x => x.l ? { l: x.l - 1 || undefined } : { bu: undefined }), c.a); const f = fmtAt(q, c.a.o); const x = { ...q, r: slice(q, c.a.o) }; return edOp([...p.slice(0, c.a.p), norm({ ...q, r: slice(q, 0, c.a.o) }, f), norm(x, f), ...p.slice(c.a.p + 1)], { p: c.a.p + 1, o: 0 }); }
  if (k === 'Backspace' || k === 'Delete') { const c = s(); if (!c) return; const p = P(); if (!c.c) { e.preventDefault(); return edOp(cut(p, c.a, c.b), c.a); } if (k === 'Backspace' && !c.a.o) { e.preventDefault(); const q = p[c.a.p]; if (q.bu ?? lvOf(ed.lv, q).bu) return edOp(setPa(p, c.a.p, c.a.p, { bu: false }), c.a); if (q.l) return edOp(setPa(p, c.a.p, c.a.p, { l: q.l - 1 || undefined }), c.a); if (c.a.p) { const a = { p: c.a.p - 1, o: plen(p[c.a.p - 1]) }; edOp(cut(p, a, c.a), a); } } else if (k === 'Delete' && c.a.o >= plen(p[c.a.p])) { e.preventDefault(); if (c.a.p < p.length - 1) edOp(cut(p, c.a, { p: c.a.p + 1, o: 0 }), c.a); } }
};
const edBefore = e => { if (!ed || e.isComposing) return; const c = edSel(); if (c && !c.c && e.inputType === 'insertText' && e.data) { e.preventDefault(); const p = readP(ed.host), f = fmtAt(p[c.a.p], c.a.o + 1), [Q, a] = paste(cut(p, c.a, c.b), c.a, [{ r: [{ ...f, t: e.data }] }]); edOp(Q, a, a, tyKey()); } else if (/^(insertParagraph|insertLineBreak|format|history)/.test(e.inputType)) e.preventDefault(); };
const edInput = e => {
  if (!ed) return; ed.dirty = true; if (!ed.t) ed.t = setTimeout(flushEd, 600);
  if (e.data === ' ') { const c = edSel(), P = c && c.a.o <= 3 && readP(ed.host), p = P && P[c.a.p], m = p && /^(?:([-*•])|1([.)])|a\))\s$/.exec(slice(p, 0, c.a.o).map(r => r.t).join('')); if (m && !(p.bu ?? lvOf(ed.lv, p).bu)) edOp(setPa(P, c.a.p, c.a.p, x => ({ r: slice(x, c.a.o), e: fmtAt(x, 1), bu: m[1] ? '•' : m[2] ? '1' : 'a' })), { p: c.a.p, o: 0 }); }
};
const nextPh = () => { const id = ed.id, os = S().objs.filter(isTx), i = os.findIndex(o => o.id === id); edOff(); if (os[i + 1]) edOn(os[i + 1].id, null, 'end'); else newSlide(); };

/* ---------- Mise en forme : sélection de texte, cellules, ou objets entiers ---------- */
const inT = (o, r, c) => !tsel || sel.length > 1 || (r >= tsel.r0 && r <= tsel.r1 && c >= tsel.c0 && c <= tsel.c1);
const mapCells = (o, f) => ({ ...o, cells: o.cells.map((row, r) => row.map((c, i) => inT(o, r, i) ? f(c, r, i) : c)) });
const mapTx = (o, f) => isTx(o) ? { ...o, k: undefined, p: f(o.p?.length ? o.p : [{ r: [] }], styleOf(o, L0()).lv) } : o.type === 'table' ? mapCells(o, (c, r, i) => ({ ...c, p: f(c.p, cellLv(o, r, i)) })) : o;
const applyR = f => {
  const fn = lv => typeof f === 'function' ? (r, p) => f({ ...lvOf(lv, p), ...r }) : f;
  if (!ed) return setSel(o => mapTx(o, (P, lv) => setR(P, { p: 0, o: 0 }, { p: P.length - 1, o: 1e9 }, fn(lv))));
  flushEd(); const c = edSel(); if (!c) return; const P = readP(ed.host); if (!c.c) return edOp(setR(P, c.a, c.b, fn(ed.lv)), c.a, c.b);
  const t = pTxt(P[c.a.p]); let a = c.a.o, b = a; while (a && /[\p{L}\p{N}]/u.test(t[a - 1])) a--; while (b < t.length && /[\p{L}\p{N}]/u.test(t[b])) b++;
  if (a < c.a.o && b > c.a.o) return edOp(setR(P, { p: c.a.p, o: a }, { p: c.a.p, o: b }, fn(ed.lv)), c.a);
  if (!t) return edOp(setR(P, c.a, c.a, fn(ed.lv)), c.a);
  /* format en attente : un espace de largeur nulle porte le style jusqu'à la frappe */
  const cur0 = fmtAt(P[c.a.p], c.a.o), nf = clean({ ...cur0, ...(typeof f === 'function' ? f({ ...lvOf(ed.lv, P[c.a.p]), ...cur0 }) : f) }), s = mkEl(parasHtml([{ r: [{ ...nf, t: '\u200B' }] }], ed.lv, theme(), true)).firstChild; putSel(ed.host, c.a); const r = getSelection().getRangeAt(0), n0 = r.startContainer.nodeType === 3 ? r.startContainer.parentNode : r.startContainer, base = parseFloat(getComputedStyle(n0.closest('.p') || ed.host.firstChild).fontSize); s.style.fontSize = (nf.z || lvOf(ed.lv, P[c.a.p]).z) * PT * (byId(ed.id).k || 1) / base + 'em';
  const sp = n0.closest('span[data-r]'); if (sp && ed.host.contains(sp)) { const tail = document.createRange(); tail.setStart(r.startContainer, r.startOffset); tail.setEndAfter(sp.lastChild); const w = sp.cloneNode(false); w.append(tail.extractContents()); sp.after(s); if (w.textContent) s.after(w); } else r.insertNode(s);
  getSelection().collapse(s.firstChild, 1); fmtC = null; T.refresh();
};
const applyP = f => { if (!ed) return setSel(o => mapTx(o, (P, lv) => setPa(P, 0, P.length, p => typeof f === 'function' ? f({ ...lvOf(lv, p), ...clean({ ...p }) }) : f))); flushEd(); const c = edSel(); if (!c) return; const g = p => typeof f === 'function' ? f({ ...lvOf(ed.lv, p), ...clean({ ...p }) }) : f; edOp(setPa(readP(ed.host), c.a.p, c.b.p, g), c.a, c.b); };
const curF = () => {
  if (fmtC) return fmtC; let r = {}, p = {}, lv = DEF;
  if (ed) { const s = getSelection(); let n = s.rangeCount ? s.getRangeAt(0).startContainer : null; if (n && ed.host.contains(n)) { if (n.nodeType === 3) n = n.parentNode; if (n === ed.host) n = n.firstChild; const a = n.closest('[data-r]'), b = n.closest('.p'); if (a) r = JSON.parse(a.dataset.r); if (b?.dataset.p) p = JSON.parse(b.dataset.p); } lv = ed.lv; }
  else { const o = byId(sel[0]); if (o && isTx(o)) { lv = styleOf(o, L0()).lv; p = o.p?.[0] || {}; r = p.r?.[0] || p.e || {}; } else if (o?.type === 'table') { const [i, k] = tsel ? [tsel.r0, tsel.c0] : [0, 0], c = o.cells[i][k]; lv = cellLv(o, i, k); p = c.p[0] || {}; r = p.r?.[0] || p.e || {}; } else return fmtC = {}; }
  const b = lvOf(lv, p), { t, ...f } = r, { r: _, e, ...q } = p; return fmtC = { ...b, ...f, ...clean({ ...q }), al: q.al || b.al || 'l', bu: q.bu ?? b.bu };
};
const canTx = () => !!ed || selO().some(o => isTx(o) || o.type === 'table');
const toggle = k => applyR({ [k]: !curF()[k] });
const bullet = v => { const c = curF().bu; applyP({ bu: (v === '1' ? /^[1aAI]$/.test(c || '') : c && !/^[1aAI]$/.test(c)) ? false : v }); };
const level = d => applyP(p => ({ l: clamp((p.l || 0) + d, 0, 4) || undefined }));
const stepZ = d => applyR(r => { const z = r.z || 18; return { z: d > 0 ? T.fontSizes.find(s => s > z) || z + 8 : [...T.fontSizes].reverse().find(s => s < z) || z }; });
const setZ = v => applyR({ z: v }), clearF = () => applyR(r => ({ b: undefined, i: undefined, u: undefined, s: undefined, f: undefined, z: undefined, c: undefined, h: undefined, v: undefined }));
const setFill = f => setSel(o => o.type === 'table' ? mapCells(o, c => ({ ...c, bg: f && typeof f === 'string' ? f : null })) : { ...o, fill: f || undefined });
const setLn = x => setSel(o => ({ ...o, ln: x === null && o.type !== 'line' ? undefined : clean({ c: 'dk2', w: 2, ...o.ln, ...x }) }));
/* Reproduire la mise en forme */
const brushOn = () => { const o = byId(sel[0]), { al, bu, l, ls, ml, in: _i, sb, sa, ...r } = curF(); brush = { r, al, o: o && { fill: o.fill, ln: o.ln, sh: o.sh, fa: o.fa } }; flushEd(); ui.c.classList.add('br'); T.toast('Cliquez sur l\'objet ou sélectionnez le texte à mettre en forme.'); };
const brushTo = () => { const b = brush; if (!b) return; brush = null; ui.c.classList.remove('br'); const { z, c, b: B, i, u, s, f, h } = b.r, r = { z, c, b: B, i, u, s, f, h }; if (ed) return applyR(r); setSel(o => { const q = mapTx(o, P => setPa(setR(P, { p: 0, o: 0 }, { p: P.length - 1, o: 1e9 }, r), 0, P.length, { al: b.al })); return b.o && (o.type === 'shape' || o.type === 'text') ? clean({ ...q, ...b.o }) : q; }); };
/* ---------- Objets : insertion, ordre, groupes, alignement ---------- */
const at = (w, h) => ({ x: r1((D.w - w) / 2), y: r1((D.h - h) / 2), w: r1(w), h: r1(h) });
const slot = (...kinds) => { const L = L0(), f = o => o && isTx(o) && blank(o) && !o.fill && kinds.includes(phOf(o, L)?.kind), o = one(); return f(o) ? o : S().objs.find(f); };
const put = (o, s) => s ? setSlide(q => ({ ...q, objs: q.objs.map(x => x.id === s.id ? { ...o, ph: s.ph } : x) }), { pick: [o.id] }) : addObjs([o]);
const insText = () => startPlace({ make: (b, [x, y]) => { const o = { id: T.uid(), type: 'text', ...(b && b.w > 30 ? { x: b.x, y: b.y, w: b.w, h: 40 } : { x: r1(x), y: r1(y - 20), w: 320, h: 40 }), p: [{ r: [], e: { z: 20 } }] }; addObjs([o]); edOn(o.id); } });
const insShape = (g, kind) => { const line = g === 'line'; startPlace({ line, make: (b, [x, y]) => { const s = g === 'ellipse' || /^star|heart|donut|plus|diamond/.test(g) ? [160, 160] : [220, 130], o = line ? { id: T.uid(), type: 'line', kind: kind?.k, ...(b || { x: r1(x), y: r1(y), w: 220, h: 0 }), ln: clean({ c: 'dk2', w: 3, e: kind?.e, s: kind?.s }) } : { id: T.uid(), type: 'shape', geom: g, ...(b && b.w > 8 ? b : { x: r1(x - s[0] / 2), y: r1(y - s[1] / 2), w: s[0], h: s[1] }), fh: undefined, fv: undefined, fill: 'a1', p: [{ r: [], al: 'c', e: { c: 'lt1' } }] }; addObjs([clean(o)]); } }); };
const putImage = async (i, o = {}) => { const id = await addImg(i), s = !o.free && slot('pic', 'any'), k = Math.min(1, D.w * .6 / i.w, D.h * .7 / i.h); put({ id: T.uid(), type: 'image', img: id, alt: i.alt || '', ...(s ? {} : o.box || at(i.w * k, i.h * k)) }, s); };
const insImage = async () => { const i = await T.pickImage(); if (i) { if (one()?.type === 'image') { const id = await addImg(i); setSel(o => ({ ...o, img: id, cr: undefined, ...(o.x != null ? { h: r1(o.w * i.h / i.w) } : {}) })); } else await putImage(i); } };
const mkTable = (rows, cols, w, fill) => { const R = rows > 14 ? 24 : rows > 9 ? 32 : 44; return { type: 'table', st: 'medium', z: rows > 14 ? 11 : rows > 9 ? 13 : 16, cols: Array(cols).fill(r1(w / cols)), rows: Array(rows).fill(R), h: rows * R, cells: Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => fill?.(r, c) || { p: [{ r: [] }] })) }; };
const putTable = (rows, cols, fill) => { const s = slot('any'), b = s ? bx(s) : { x: D.w * .1, y: 180, w: D.w * .8 }, t = mkTable(rows, cols, b.w, fill); put({ id: T.uid(), ...t, x: b.x, y: b.y, w: b.w }, s); };
const insTable = (r, c) => { putTable(r, c); edOn(sel[0], { r: 0, c: 0 }); };
const insChart = async () => { const s = slot('any'), sp = await T.chart.edit({ ...T.chart.sample(), title: '', themeId: D.themeId }, { title: 'Nouveau graphique', ok: 'Insérer' }); if (sp) put({ id: T.uid(), type: 'chart', spec: sp, ...(s ? {} : at(D.w * .6, D.h * .56)) }, s); };
const editChart = async () => { const o = selO().find(x => x.spec); if (!o) return; const sp = await T.chart.edit({ ...o.spec, themeId: D.themeId, colors: chartSpec(o, theme()).colors }); if (sp) { if (!o.spec.colors) delete sp.colors; setObjs([o.id], q => ({ ...q, spec: sp })); } };
const ICO = 'star heart user users lightbulb target rocket calendar map-pin phone mail globe shield circle-check triangle-alert clock book-open camera leaf zap award key flag briefcase gift trending-up thumbs-up settings lock house search smile'.split(' ');
const insIcon = async n => { const c = col('a1'), im = await T.svgToPng(`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${window.T_ICONS[n]}</svg>`, 24, 24, 12); putImage({ src: im, w: 288, h: 288, alt: n }, { free: 1, box: at(120, 120) }); };
const order = k => { const g = new Set(sel), a = S().objs, s = a.filter(o => g.has(o.id)), n = a.filter(o => !g.has(o.id)); let r; if (k === 'front') r = [...n, ...s]; else if (k === 'back') r = [...s, ...n]; else { const i = k === 'up' ? a.findIndex((o, j) => !g.has(o.id) && a.slice(0, j).some(x => g.has(x.id))) : a.map(o => o.id).findIndex(id => g.has(id)) - 1, ref = a[i]; if (!ref || i < 0) return; const j = n.indexOf(ref) + (k === 'up' ? 1 : 0); r = [...n.slice(0, j), ...s, ...n.slice(j)]; } setSlide(x => ({ ...x, objs: r })); };
const units = () => { const m = new Map(); for (const o of selO()) if (!o.lk) { const k = o.g && selO().some(x => x.g !== o.g) ? o.g : o.id; (m.get(k) || m.set(k, []).get(k)).push(o); } return [...m.values()].map(a => ({ a, b: union(a.map(o => aabb(bx(o)))) })); };
const shift = (us, f) => { const m = new Map(); us.forEach((u, i) => { const [dx, dy] = f(u.b, i); u.a.forEach(o => m.set(o.id, [dx, dy])); }); setObjs([...m.keys()], o => { const b = bx(o), [dx, dy] = m.get(o.id); return { ...o, x: r1(b.x + dx), y: r1(b.y + dy), w: b.w, h: b.h }; }); };
const alignO = k => { const us = units(); if (!us.length) return; const R = us.length > 1 ? union(us.map(u => u.b)) : { x: 0, y: 0, w: D.w, h: D.h }; shift(us, b => ({ l: [R.x - b.x, 0], c: [R.x + R.w / 2 - b.x - b.w / 2, 0], r: [R.x + R.w - b.x - b.w, 0], t: [0, R.y - b.y], m: [0, R.y + R.h / 2 - b.y - b.h / 2], b: [0, R.y + R.h - b.y - b.h] })[k]); };
const distO = ax => { const us = units(), w = ax === 'x' ? 'w' : 'h'; if (us.length < 3) return T.toast('Sélectionnez au moins trois objets.'); us.sort((a, b) => a.b[ax] - b.b[ax]); const U = union(us.map(u => u.b)), gap = (U[w] - us.reduce((a, u) => a + u.b[w], 0)) / (us.length - 1); let p = U[ax]; const at = us.map(u => { const v = p; p += u.b[w] + gap; return v; }); shift(us, (b, i) => ax === 'x' ? [at[i] - b.x, 0] : [0, at[i] - b.y]); };
const group = () => { if (sel.length < 2) return; const g = T.uid(), k = new Set(sel); setSlide(s => { const a = s.objs.filter(o => k.has(o.id)).map(o => ({ ...o, ...pos4(bx(o)), g })), last = s.objs.reduce((m, o, i) => k.has(o.id) ? i : m, 0); return { ...s, objs: [...s.objs.slice(0, last + 1).filter(o => !k.has(o.id)), ...a, ...s.objs.slice(last + 1)] }; }); };
const pos4 = b => ({ x: b.x, y: b.y, w: b.w, h: b.h }), ungroup = () => setSel(o => ({ ...o, g: undefined }));
const lockO = () => { const v = !selO().every(o => o.lk); setSel(o => ({ ...o, lk: v || undefined })); }, flip = k => setSel(o => ({ ...o, [k]: !o[k] || undefined }));
const rotO = d => { const os = selO().filter(o => o.type !== 'table'); if (!os.length) return; const B = os.map(o => ({ ...pos4(bx(o)), rot: o.rot })), U = union(B.map(aabb)), N = turn(B, [U.x + U.w / 2, U.y + U.h / 2], d), m = new Map(os.map((o, i) => [o.id, N[i]])); setObjs([...m.keys()], o => ({ ...o, ...pos4(m.get(o.id)), rot: m.get(o.id).rot || undefined })); };
const delSel = () => { const k = new Set(sel.filter(i => !byId(i)?.lk)); if (!k.size) return; const L = L0(); setSlide(s => ({ ...s, objs: s.objs.flatMap(o => { if (!k.has(o.id)) return [o]; const p = phOf(o, L); return p && !blank(o) ? [{ id: T.uid(), type: 'text', ph: o.ph, p: [] }] : []; }) })); select([]); };
const fresh = objs => { const g = {}; return objs.map(o => ({ ...o, id: T.uid(), g: o.g && (g[o.g] ||= T.uid()) })); };
const baked = o => ({ ...bake(o, o), ...pos4(bx(o)), k: o.k });
const dupSel = () => { if (!sel.length) return; addObjs(fresh(selO().map(baked)).map(o => ({ ...o, x: o.x + 20, y: o.y + 20 }))); };

/* ---------- Diapos ---------- */
const mkSlide = lay => ({ id: T.uid(), layout: lay, objs: layOf({ layout: lay }).ph.map(p => ({ id: T.uid(), type: 'text', ph: p.k, p: [] })), notes: '' });
const addSlides = (list, i = cur + 1) => { commit({ ...D, slides: [...D.slides.slice(0, i), ...list, ...D.slides.slice(i)] }, { go: i }); ssel = new Set(list.map(s => s.id)); sel = []; drawSel(); drawStrip(); showThumb(); };
const byType = t => (D.layouts?.find(l => l.type === t) || builtin(LAY.find(l => l[2] === t)[0])).id;
const newSlide = lay => { flushEd(); edOff(); const L = L0(); addSlides([mkSlide(lay || (/^(title|secHead|cust)$/.test(L.type) ? byType('obj') : L.id))]); };
const dupSlides = () => { edOff(); const ix = ssIdx(); addSlides(ix.map(i => ({ ...D.slides[i], id: T.uid(), sec: undefined, objs: fresh(D.slides[i].objs) })), ix[ix.length - 1] + 1); };
const delSlides = () => { edOff(); const ix = ssIdx(); let sl = D.slides.filter(s => !ssel.has(s.id)); if (!sl.length) sl = [mkSlide(byType('title'))]; sel = []; commit({ ...D, slides: sl }, { go: Math.min(ix[0], sl.length - 1) }); showThumb(); };
const mapSS = f => commit({ ...D, slides: D.slides.map((s, i) => ssel.has(s.id) ? f(s, i) : s) });
const hideSlides = () => { const v = !S().hidden; mapSS(s => ({ ...s, hidden: v || undefined })); };
const section = async () => { const v = await T.form('Section', [{ id: 'n', label: 'Nom de la section qui commence ici (vide pour la retirer)', value: S().sec || '' }]); if (v) setSlide(s => ({ ...s, sec: v.n.trim() || undefined })); };
const titleOf = s => { const o = s.objs.find(o => o.ph === 'title' && !blank(o)) || s.objs.find(o => isTx(o) && !blank(o)); return o ? tx(o.p).split('\n')[0] : 'Sans titre'; };
/* Change ou réinitialise la disposition : le contenu passe d'un emplacement à l'autre, le surplus devient un objet libre */
const relayout = (s, id, reset) => {
  const A = layOf(s), B = layOf({ layout: id }), free = new Map(B.ph.map(p => [p.k, p])), out = [], rest = [], G = ({ x, y, w, h, rot, ...o }) => o, ok = (o, p) => p && (isTx(o) ? p.kind !== 'pic' && p.kind !== 'title' : o.type === 'image' ? p.kind === 'pic' || p.kind === 'any' : p.kind === 'any');
  const wash = o => !reset || !isTx(o) ? o : { ...o, an: undefined, ins: undefined, fit: undefined, p: (o.p || []).map(({ r, e, bu, l }) => clean({ l, bu, r: r.map(({ t, b, i, u, a, v }) => clean({ t, b, i, u, a, v })) })) };
  const seat = (o, p) => { free.delete(p.k); let q = { ...wash(G(o)), ph: p.k, k: undefined }; if (o.type === 'table') { const k = p.w / o.cols.reduce((a, b) => a + b, 0); q = { ...q, x: p.x, y: p.y, w: p.w, h: o.h, cols: o.cols.map(w => r1(w * k)) }; } out.push(q); };
  for (const o of s.objs) if (o.ph && phOf(o, A)) { if (blank(o) && !o.fill) continue; rest.push(o); }
  const left = []; for (const o of rest) { const p = free.get(o.ph); if (o.ph === 'title' ? p : ok(o, p) && (p.kind === phOf(o, A).kind || A === B)) seat(o, p); else left.push(o); }
  for (const o of left) { const p = o.ph !== 'title' && [...free.values()].sort((a, b) => (b.kind === phOf(o, A).kind) - (a.kind === phOf(o, A).kind) || b.h - a.h).find(p => ok(o, p)); if (p) seat(o, p); else out.push({ ...bake(o, o, A), ...pos4(box(o, A)) }); }
  const mine = new Map(out.map(o => [o.id, o])), objs = s.objs.flatMap(o => { const q = mine.get(o.id); if (q) return [q]; return o.ph && phOf(o, A) ? [] : [o]; });
  return { ...s, layout: id, objs: [...[...free.values()].map(p => ({ id: T.uid(), type: 'text', ph: p.k, p: [] })), ...objs] };
};
const setLayout = (id, reset) => { edOff(); mapSS(s => relayout(s, id || s.layout, reset)); };
const setTheme = id => { const t = T.theme(id); commit({ ...D, themeId: id, theme: undefined }); return t; };
const setBg = f => mapSS(s => ({ ...s, bg: f || undefined }));

/* ---------- Tableaux ---------- */
const cellAt = e => { const td = document.elementFromPoint(e.clientX, e.clientY)?.closest('td'); return td && live.get(sel[0])?.e.contains(td) ? { r: +td.dataset.r, c: +td.dataset.c } : null; };
const cellDrag = (e, inside) => { const a = inside ? ed.cell : cellAt(e), id = sel[0]; let b = a; drag(e, (x, y, ev) => { const c = cellAt(ev); if (!c || !a || (c.r === b.r && c.c === b.c && (inside || c === a))) return; if (c.r === a.r && c.c === a.c && inside && !tsel) return; b = c; if (ed) { edOff(); ui.c.focus({ preventScroll: true }); getSelection().removeAllRanges(); } tsel = { r0: Math.min(a.r, b.r), r1: Math.max(a.r, b.r), c0: Math.min(a.c, b.c), c1: Math.max(a.c, b.c) }; fmtC = null; drawSel(); }, ok => { if (ok && !tsel && !inside && a) edOn(id, a, e); T.refresh(); paneSoon(); }); };
const cellTab = d => { const o = byId(ed.id), n = o.cols.length; let k = ed.cell.r * n + ed.cell.c; do k += d; while (o.cells[Math.floor(k / n)]?.[k % n]?.m); if (k < 0) return; if (k >= o.rows.length * n) { tRow(1); } const id = o.id; edOff(); edOn(id, { r: Math.floor(k / n), c: k % n }, 'all'); };
const tPos = () => ed?.cell ? { r0: ed.cell.r, r1: ed.cell.r, c0: ed.cell.c, c1: ed.cell.c } : tsel || { r0: 0, c0: 0, r1: (one()?.rows.length || 1) - 1, c1: (one()?.cols.length || 1) - 1, all: 1 };
const tEdit = f => { const id = one()?.id; if (!id) return; const p = tPos(); edOff(); if (tsel) tsel = null; setObjs([id], o => { const c = o.cells.map(r => r.map(x => ({ ...x }))), q = f({ ...o, cells: c, rows: [...o.rows], cols: [...o.cols] }, p); return q && { ...q, w: o.x == null ? undefined : r1(q.cols.reduce((a, b) => a + b, 0)), h: q.rows.reduce((a, b) => a + b, 0) }; }); };
/* Efface les fusions avant de changer la structure, puis recalcule les cellules couvertes */
const cover = o => { o.cells.forEach(r => r.forEach(c => delete c.m)); o.cells.forEach((row, r) => row.forEach((c, i) => { if (c.m) return; if (c.cs > 1 || c.rs > 1) { c.cs = Math.min(c.cs || 1, o.cols.length - i); c.rs = Math.min(c.rs || 1, o.rows.length - r); for (let a = 0; a < c.rs; a++) for (let b = 0; b < c.cs; b++) if (a || b) o.cells[r + a][i + b].m = 1; } })); return o; };
const like = c => ({ p: [{ ...(({ r, ...p }) => p)(c.p[0] || {}), r: [], e: fmtAt(c.p[0] || { r: [] }, 1) }], ...(c.bg !== undefined ? { bg: c.bg } : {}), an: c.an });
const tRow = d => tEdit((o, p) => { const at = d > 0 ? p.r1 + 1 : p.r0, src = o.cells[clamp(d > 0 ? p.r1 : p.r0, 0, o.rows.length - 1)]; o.cells.forEach((row, r) => row.forEach(c => { if (c.rs > 1 && r < at && r + c.rs > at) c.rs++; })); o.cells.splice(at, 0, src.map(like)); o.rows.splice(at, 0, o.rows[Math.min(at, o.rows.length - 1)]); return cover(o); });
const tCol = d => tEdit((o, p) => { const at = d > 0 ? p.c1 + 1 : p.c0, W = o.cols.reduce((a, b) => a + b, 0); o.cells.forEach(row => { row.forEach((c, i) => { if (c.cs > 1 && i < at && i + c.cs > at) c.cs++; }); row.splice(at, 0, like(row[d > 0 ? p.c1 : p.c0])); }); o.cols.splice(at, 0, o.cols[d > 0 ? p.c1 : p.c0]); const k = W / o.cols.reduce((a, b) => a + b, 0); o.cols = o.cols.map(w => r1(w * k)); return cover(o); });
const tDel = ax => { const o = one(), p = tPos(); if (p.all || (ax === 'r' ? p.r1 - p.r0 + 1 >= o.rows.length : p.c1 - p.c0 + 1 >= o.cols.length)) { edOff(); return delSel(); } tEdit(q => { if (ax === 'r') { q.cells.splice(p.r0, p.r1 - p.r0 + 1); q.rows.splice(p.r0, p.r1 - p.r0 + 1); } else { q.cells.forEach(r => r.splice(p.c0, p.c1 - p.c0 + 1)); q.cols.splice(p.c0, p.c1 - p.c0 + 1); } return cover(q); }); };
const tMerge = () => tEdit((o, p) => { const a = o.cells[p.r0][p.c0], P = []; for (let r = p.r0; r <= p.r1; r++) for (let c = p.c0; c <= p.c1; c++) { const x = o.cells[r][c]; if (pTxt({ r: x.p.flatMap(q => q.r) })) P.push(...x.p); if (x !== a) { x.p = [{ r: [] }]; x.cs = x.rs = 1; } } a.cs = p.c1 - p.c0 + 1; a.rs = p.r1 - p.r0 + 1; if (P.length) a.p = P; return cover(o); });
const tSplit = () => tEdit((o, p) => { for (let r = p.r0; r <= p.r1; r++) for (let c = p.c0; c <= p.c1; c++) { o.cells[r][c].cs = o.cells[r][c].rs = 1; } return cover(o); });
const cellAn = v => tEdit((o, p) => { for (let r = p.r0; r <= p.r1; r++) for (let c = p.c0; c <= p.c1; c++) o.cells[r][c].an = v; return o; });

/* ---------- Presse-papiers et échanges ---------- */
const fromRows = rows => { rows = rows.filter(r => r.length).slice(0, 40); const n = Math.max(1, ...rows.map(r => r.length)); if (!rows.length) return; if (rows.length > 25) T.toast('Grand tableau : pensez à le répartir sur plusieurs diapos.'); putTable(rows.length, n, (r, c) => { const x = rows[r][c] || {}, v = typeof x === 'object' ? x : { text: x }, tcol = T.hex(v.color), bg = T.hex(v.bg); return clean({ p: [clean({ r: v.text != null && v.text !== '' ? [clean({ t: String(v.text).trim(), b: v.bold && r ? true : undefined, c: tcol && r && tcol !== '000000' && bg ? '#' + tcol : undefined })] : [], al: { center: 'c', right: 'r', end: 'r' }[v.align] || (r && /^-?[\d\s\u202f.,]+\s*[€%$]?$/.test(v.text || '') ? 'r' : undefined) })], bg: bg && r && bg !== 'FFFFFF' ? '#' + bg : undefined }); }); };
const payload = o => o.type === 'table' ? { kind: 'table', rows: o.cells.map((r, i) => r.map((c, k) => { const f = { ...cellLv(o, i, k)[0], ...c.p[0]?.r[0] }, s = cellSt(o, i, k); return clean({ text: tx(c.p), bold: f.b || undefined, color: col(f.c), bg: s.bg && col(s.bg) || undefined, align: { c: 'center', r: 'right' }[c.p[0]?.al] }); })) } : o.type === 'chart' ? { kind: 'chart', spec: chartSpec(o, theme()) } : o.type === 'image' ? { kind: 'image', w: IM.get(o.img).w, h: IM.get(o.img).h } : { kind: 'text', text: tx(o.p) };
const pack = os => { const im = {}, f = o => { for (const i of [o.img, o.fill?.img, o.bg?.img]) if (i && IM.has(i)) im[i] = IM.get(i); o.objs?.forEach(f); }; os.forEach(f); return im; };
const copy = (e, cut1) => {
  const strp = document.activeElement === ui.l || view === 'sort', w = e?.clipboardData; let p, text = '', html = '';
  if (ed) { const c = edSel(); if (!c || c.c) { return; } const P = readP(ed.host), Q = P.slice(c.a.p, c.b.p + 1).map((x, i, a) => ({ ...x, r: slice(x, i ? 0 : c.a.o, i === a.length - 1 ? c.b.o : 1e9) })); text = tx(Q); html = parasHtml(Q, ed.lv, theme()); p = { kind: 'text', text, paras: Q }; e?.preventDefault(); if (cut1) edOp(cut(P, c.a, c.b), c.a); }
  else if (strp) { const sl = D.slides.filter(s => ssel.has(s.id)); text = sl.map(titleOf).join('\n'); p = { kind: 'outline', items: outline(sl), slides: sl.map(s => ({ s, free: { ...s, layout: 'blank', bg: s.bg || layOf(s).bg, objs: s.objs.filter(o => !blank(o)).map(o => ({ ...bake(o, o, layOf(s)), ...pos4(box(o, layOf(s))) })) } })), im: pack(sl) }; if (cut1) delSlides(); }
  else if (sel.length) { const os = selO(); p = payload(os.find(o => !blank(o)) || os[0]); p.objs = os.map(baked); p.im = pack(os); p.from = S().id; text = os.filter(isTx).map(o => tx(o.p)).join('\n') || p.rows?.map(r => r.map(c => c.text).join('\t')).join('\n') || ''; if (p.rows) html = '<table>' + p.rows.map(r => '<tr>' + r.map(c => `<td>${E(c.text)}</td>`).join('') + '</tr>').join('') + '</table>'; if (p.kind === 'image') T.readDataUrl(IM.get(os.find(o => o.type === 'image').img).blob).then(s => p.src = s); if (cut1) delSel(); }
  else return;
  p.uid = T.uid(); T.setClip(p); html = `<div data-trame="${p.uid}">${html || E(text)}</div>`; if (w) { e.preventDefault(); w.setData('text/plain', text || ' '); w.setData('text/html', html); } else T.copy({ text: text || ' ', html });
};
const remap = async im => { const m = {}; for (const [id, i] of Object.entries(im || {})) if (!IM.has(id)) m[id] = await addImg(i); const g = o => { const q = { ...o }; if (m[o.img]) q.img = m[o.img]; for (const k of ['fill', 'bg']) if (m[o[k]?.img]) q[k] = { ...o[k], img: m[o[k].img] }; if (o.objs) q.objs = o.objs.map(g); return q; }; return g; };
const pasteClip = async p => {
  if (p.slides) { const g = await remap(p.im); return addSlides(fresh(p.slides.map(x => g(D.layouts?.some(l => l.id === x.s.layout) || (!D.layouts && LAY.some(l => l[0] === x.s.layout)) ? x.s : x.free))).map(s => ({ ...s, g: undefined, sec: undefined, objs: fresh(s.objs) }))); }
  if (p.objs) { edOff(); const g = await remap(p.im), d = p.from === S().id ? 20 * (p.n = (p.n || 0) + 1) : 0; return addObjs(fresh(p.objs.map(g)).map(o => ({ ...o, x: o.x + d, y: o.y + d }))); }
  if (p.kind === 'text' && (ed || p.paras)) { if (!ed) { const s = slot('any', 'text'); if (s) edOn(s.id); else { const o = { id: T.uid(), type: 'text', ...at(D.w * .6, 60), p: [] }; addObjs([o]); edOn(o.id); } } return pasteP(p.paras || mkP(p.text)); }
  return recv(p);
};
const pasteP = Q => { flushEd(); let P = readP(ed.host); const c = edSel() || { a: { p: 0, o: 0 }, c: true }; if (!c.c) P = cut(P, c.a, c.b); if (!Q.length) return; const [R, a] = paste(P, c.a, ed.cell ? Q.map(({ l, bu, ...q }) => q) : Q); edOp(R, a); };
const onPaste = async e => {
  if (e.target.matches?.('input,textarea') || document.querySelector('.veil,.di-show')) return; if (ui.p.contains(e.target)) { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain').replace(/\s*\n\s*/g, ' ')); return; } e.preventDefault(); const w = e.clipboardData, html = w.getData('text/html'), text = w.getData('text/plain').replace(/\r/g, ''), f = [...w.files].find(f => /^image\//.test(f.type)), id = /data-trame="(\w+)"/.exec(html)?.[1];
  if (T.clip && (T.clip.uid ? T.clip.uid === id : (T.clip.text != null && T.clip.text === text) || (!text.trim() && !f))) return pasteClip(T.clip);
  if (f && !text) { const i = await T.loadImage(f).catch(() => null); if (i) { edOff(); return putImage(i); } }
  const { htmlT, htmlP } = await io(); if (html && !ed && /<table/i.test(html)) { const r = htmlT(html); if (r?.length) return T.clip?.kind === 'table' && T.clip.rows?.length === r.length ? fromRows(T.clip.rows) : fromRows(r); }
  if (!text && !html) return; const P = html ? htmlP(html) : mkP(text); await pasteClip({ kind: 'text', text, paras: P.length ? P : mkP(text) });
};
const doPaste = async () => { if (T.clip) return pasteClip(T.clip); try { for (const i of await navigator.clipboard.read()) { const t = i.types.find(t => /^image\//.test(t)); if (t) return putImage(await T.loadImage(await i.getType(t))); if (i.types.includes('text/html')) return pasteClip({ kind: 'text', paras: (await io()).htmlP(await (await i.getType('text/html')).text()) }); return pasteClip({ kind: 'text', text: await (await i.getType('text/plain')).text() }); } } catch { T.toast('Utilisez Ctrl+V pour coller.'); } };
const outline = sl => sl.flatMap(s => { const L = layOf(s), t = s.objs.find(o => o.ph === 'title'); return [{ level: 1, text: titleOf(s) }, ...s.objs.filter(o => o !== t && isTx(o) && phOf(o, L) && !blank(o)).flatMap(o => o.p.filter(p => pTxt(p).trim()).map(p => ({ level: (p.l || 0) + 2, text: pTxt(p).replace(/\n/g, ' ') })))]; });
const fromOutline = items => { const sl = []; let b = null; const min = Math.min(...items.map(i => i.level || 1)); for (const i of items) { const l = (i.level || 1) - min; if (!l || !b) { const s = mkSlide(byType('obj')); sl.push(s); b = s.objs.find(o => o.ph !== 'title'); if (!l) { s.objs.find(o => o.ph === 'title').p = mkP(i.text); continue; } } if (b.p.length >= 12) { const s = mkSlide(byType('obj')), t = sl[sl.length - 1].objs.find(o => o.ph === 'title').p; s.objs.find(o => o.ph === 'title').p = t; sl.push(s); b = s.objs.find(o => o.ph !== 'title'); } b.p.push(clean({ r: [{ t: i.text }], l: Math.min(4, l - 1) || undefined })); } return sl; };
let touched = false;
const recv = async p => {
  edOff(); const far = !touched && ['table', 'chart', 'image', 'text'].includes(p.kind), only = far && D.slides.length === 1 && S().objs.every(blank);
  if (p.kind === 'outline') { const sl = fromOutline(p.items || []); if (!sl.length) return; if (D.slides.length === 1 && S().objs.every(blank)) { const t = sl.length > 1 && !(sl[0].objs.some(o => o.ph !== 'title' && !blank(o))) ? relayout(sl[0], byType('title')) : sl[0]; return commit({ ...D, slides: [t, ...sl.slice(1)] }, { go: 0 }); } return addSlides(sl); }
  if (far) { const s = mkSlide(byType('obj')); only ? commit({ ...D, slides: [s] }, { go: 0 }) : addSlides([s], D.slides.length); }
  if (p.kind === 'table') fromRows(p.rows || []); else if (p.kind === 'chart') { const s = slot('any'); const { ref, colors, ...sp } = T.clone(p.spec); delete sp.catRef; sp.series.forEach(x => { delete x.ref; delete x.nameRef; }); put({ id: T.uid(), type: 'chart', spec: sp, ...(s ? {} : at(D.w * .6, D.h * .56)) }, s); }
  else if (p.kind === 'image' && p.src) { const i = p.w && p.h ? p : await T.loadImage(p.src); await putImage(i); }
  else if (p.kind === 'text') { const P = mkP((p.text || '').trim()); const s = slot('any', 'text'); if (s) setObjs([s.id], o => ({ ...o, p: P }), { pick: [s.id] }); else addObjs([{ id: T.uid(), type: 'text', ...at(D.w * .6, 60), p: P.map(q => ({ ...q, r: q.r.map(r => ({ ...r, z: 20 })) })) }]); }
};

/* ---------- Volets : format, animations, recherche ---------- */
const CM = 96 / 2.54, FX = [['appear', 'Apparaître'], ['fade', 'Fondu'], ['slide', 'Glisser depuis le bas']], TRS = [['', 'Aucune'], ['fade', 'Fondu'], ['push', 'Pousser'], ['wipe', 'Balayer']];
let paneFn = null, paneT = 0;
const openPane = async (title, k) => { const f = (await io()).panes[k]; if (T.paneTitle === title) return T.pane(null); paneFn = null; T.pane(title, el('div', { class: 'di-pane' }), () => { paneFn = null; }); paneFn = f; f(document.querySelector('.di-pane')); };
const paneSoon = () => { if (paneFn && !paneT) paneT = setTimeout(() => { paneT = 0; const h = document.querySelector('.di-pane'); if (paneFn && h && !h.contains(document.activeElement?.matches('input:not([type=checkbox]),select,textarea') ? document.activeElement : null)) paneFn(h); }, 80); };
const maxFx = () => S().objs.reduce((m, o) => Math.max(m, o.fx?.n || 0), 0);
const setFx = t => { let n = maxFx(); const g = selO(); setSel(o => ({ ...o, fx: t ? { ...o.fx, t, n: o.fx?.n || ++n, w: g.length > 1 && o !== g[0] && o.g ? true : o.fx?.w } : undefined })); };
/* ---------- Vues, zoom, état ---------- */
let plan = null;
const setView = async v => { if (v === 'plan') await io(); if (!ui) return; plan?.save(); edOff(); view = v; ui.r.className = 'di-root v-' + v + (pref.notes ? ' nt' : ''); strip.items.forEach(t => t.e.remove()); strip.items.clear(); strip.pos = []; if (v === 'plan') plan.draw(true); else ui.p.textContent = ''; if (v === 'normal') { app.fit(); drawStage(true); } else shown = null; drawStrip(true); showThumb(); (v === 'normal' ? ui.c : v === 'sort' ? ui.l : ui.p).focus({ preventScroll: true }); T.refresh(); };
const notes = v => { pref.set('notes', v); ui.r.classList.toggle('nt', v); if (fitted) app.fit(); drawStrip(); T.refresh(); };
const saveNotes = T.debounce(() => { if (ui && ui.n.dataset.id && ui.n.value !== null) { const i = D.slides.findIndex(s => s.id === ui.n.dataset.id); if (i >= 0 && (D.slides[i].notes || '') !== ui.n.value) commit({ ...D, slides: D.slides.map((s, k) => k === i ? { ...s, notes: ui.n.value } : s) }, { key: 'nt' + i }); } }, 500);
const stat = () => { if (!D || !ui) return; const s = S(); ui.n.dataset.id = s.id; T.status([{ text: 'Diapo ' + (cur + 1) + ' / ' + D.slides.length, title: 'Trieuse', run: () => setView(view === 'sort' ? 'normal' : 'sort') }, layOf(s).name + (s.hidden ? ' (masquée)' : ''), ...(sel.length > 1 ? [sel.length + ' objets'] : []), { text: 'Notes', title: 'Afficher ou replier les notes', run: () => notes(!pref.notes) }]); };
/* Fichier compagnon : import, export, diaporama, impression */
const io = async () => { await T.load('js/diapo-io.js'); plan = app.io.plan; return app.io; };
const show = (from, o) => { flushEd(); plan?.save(); const b = el('div', { class: 'diapo di-show', tabindex: '-1' }); document.body.append(b); b.focus(); const fs = b.requestFullscreen ? b.requestFullscreen().catch(() => false) : 0; io().then(x => x.show(b, from ? cur : 0, { fs, ...o })).catch(e => { b.remove(); T.toast(e.message, true); }); };
const bgPanel = () => { const run = c => setBg(tok(c)); return el('div', {}, T.paletteEl({ value: typeof S().bg === 'string' ? col(S().bg) : null, none: 'Fond de la disposition', run }), T.menuEl(['-', { label: 'Dégradé du thème', run: () => setBg({ g: ['a1', 'dk2'], a: 45 }) }, { label: 'Image…', icon: 'image', run: async () => { const i = await T.pickImage(); if (i) setBg({ img: await addImg(i) }); } }, { label: 'Appliquer à toutes les diapos', run: () => { const b = S().bg; commit({ ...D, slides: D.slides.map(s => ({ ...s, bg: b })) }); } }], () => T.closePops())); };
const themePanel = () => el('div', { class: 'di-th' }, T.themes.map(t => { const c = t.colors, b = el('button', { type: 'button', title: t.name, 'aria-pressed': String(!D.theme && t.id === D.themeId), style: { background: '#' + c.lt1, color: '#' + c.dk2 }, onclick: () => { T.closePops(); setTheme(t.id); } }, el('b', { text: 'Aa', style: { fontFamily: T.fontCss(t.fonts.head) } }), el('span', {}, ['a1', 'a2', 'a3', 'a4'].map(k => el('i', { style: { background: '#' + c[k] } })))); return el('div', {}, b, el('small', { text: t.name })); }));
const layPanel = run => () => el('div', { class: 'di-lay' }, layList().map(L => { const k = 104 / D.w, bg = fillCss(L.bg, theme()), b = el('button', { type: 'button', title: L.name, onclick: () => { T.closePops(); run(L.id); } }, el('div', { class: 'di-tb', style: { width: '104px', height: D.h * k + 'px' } })); b.firstChild.innerHTML = `<div class="sl" style="width:${D.w}px;height:${D.h}px;background:${bg};transform:scale(${k})">${L.deco.map(o => objHtml(o, { t: theme(), L })).join('')}${L.ph.map(p => { const c = p.lv[0]; return `<div class="o" style="left:${p.x}px;top:${p.y}px;width:${p.w}px;height:${p.h}px;${p.kind === 'pic' ? `background:${col('dk1+50')};opacity:.5` : `border:6px solid ${col(c.c)};opacity:${p.k === 'title' ? .75 : .3}`}"></div>`; }).join('')}</div>`; b.append(el('small', { text: L.name })); return b; }));
const gridPanel = () => { const lab = el('p', { class: 'note', text: 'Tableau' }), g = el('div', { class: 'di-grid' }), on = (r, c) => { lab.textContent = r + ' x ' + c; [...g.children].forEach((b, i) => b.classList.toggle('on', Math.floor(i / 8) < r && i % 8 < c)); }; for (let i = 0; i < 48; i++) { const r = Math.floor(i / 8) + 1, c = i % 8 + 1; g.append(el('button', { type: 'button', 'aria-label': r + ' lignes, ' + c + ' colonnes', onmouseenter: () => on(r, c), onfocus: () => on(r, c), onclick: () => { T.closePops(); insTable(r, c); } })); } return el('div', {}, g, lab); };
const icoPanel = () => { const g = el('div', { class: 'di-ico' }); ICO.filter(n => window.T_ICONS[n]).forEach(n => g.append(el('button', { type: 'button', class: 'c', title: n, 'aria-label': 'Icône ' + n, html: T.icon(n), onclick: () => { T.closePops(); insIcon(n); } }))); return g; };

/* ---------- Ruban, menus ---------- */
const is = (...t) => () => { const o = selO(); return view === 'normal' && o.length > 0 && t.includes(o[0].type); }, noSel = () => !sel.length, noTx = () => !canTx();
const arrange = () => [{ label: 'Premier plan', icon: 'bring-to-front', key: 'Ctrl+Maj+↑', run: () => order('front') }, { label: 'Avancer', run: () => order('up') }, { label: 'Reculer', run: () => order('down') }, { label: 'Arrière-plan', icon: 'send-to-back', key: 'Ctrl+Maj+↓', run: () => order('back') }, '-', ...[['l', 'Aligner à gauche', 'align-start-vertical'], ['c', 'Centrer horizontalement', 'align-center-vertical'], ['r', 'Aligner à droite', 'align-end-vertical'], ['t', 'Aligner en haut', 'align-start-horizontal'], ['m', 'Centrer verticalement', 'align-center-horizontal'], ['b', 'Aligner en bas', 'align-end-horizontal']].map(([k, label, icon]) => ({ label, icon, run: () => alignO(k) })), { label: 'Répartir horizontalement', icon: 'align-horizontal-space-around', run: () => distO('x') }, { label: 'Répartir verticalement', icon: 'align-vertical-space-around', run: () => distO('y') }, '-', { label: 'Grouper', icon: 'group', key: 'Ctrl+G', disabled: sel.length < 2, run: group }, { label: 'Dégrouper', icon: 'ungroup', key: 'Ctrl+Maj+G', disabled: !selO().some(o => o.g), run: ungroup }, { label: selO().every(o => o.lk) ? 'Déverrouiller' : 'Verrouiller', icon: 'lock', run: lockO }, '-', { label: 'Pivoter de 90°', icon: 'rotate-cw', run: () => rotO(90) }, { label: 'Retourner horizontalement', icon: 'flip-horizontal-2', run: () => flip('fh') }, { label: 'Retourner verticalement', icon: 'flip-vertical-2', run: () => flip('fv') }];
const arrCtl = { t: 'menu', icon: 'layers', tip: 'Organiser les objets', items: arrange, disabled: noSel }, paneCtl = { icon: 'panel-right', tip: 'Volet Format', key: 'Ctrl+Maj+F', run: () => openPane('Format', 'format'), active: () => T.paneTitle === 'Format' };
const fxItems = () => [...[['', 'Aucune'], ...FX].map(([k, label]) => ({ label, checked: (one()?.fx?.t || '') === k, run: () => setFx(k) })), '-', { label: 'Volet Animations…', run: () => openPane('Animations', 'fx') }];
const lnCtls = when => ({ label: 'Contour', controls: [{ t: 'color', icon: 'pencil', tip: 'Couleur du contour', none: when === 'line' ? undefined : 'Sans contour', value: () => col(one()?.ln?.c), run: c => c ? setLn({ c: tok(c) }) : setLn(null) }, { t: 'menu', icon: 'minus', tip: 'Épaisseur et style du trait', items: () => [...[.75, 1, 1.5, 2, 3, 4.5, 6, 10].map(w => ({ label: String(w).replace('.', ',') + ' px', checked: one()?.ln?.w === w, run: () => setLn({ w }) })), '-', ...[['', 'Continu'], ['dash', 'Tirets'], ['dot', 'Points'], ['ld', 'Tirets longs'], ['dd', 'Tirets et points']].map(([d, label]) => ({ label, checked: (one()?.ln?.d || '') === d, run: () => setLn({ d: d || undefined }) })), ...(when === 'line' ? ['-', { label: 'Flèche à la fin', checked: one()?.ln.e, run: () => setLn({ e: !one().ln.e || undefined }) }, { label: 'Flèche au début', checked: one()?.ln.s, run: () => setLn({ s: !one().ln.s || undefined }) }, '-', ...[['', 'Droit'], ['elbow', 'Coudé'], ['curve', 'Courbe']].map(([k, label]) => ({ label, checked: (one()?.kind || '') === k, run: () => setSel(o => ({ ...o, kind: k || undefined })) }))] : [])] }] });
const common = { label: 'Organiser', controls: [arrCtl, { t: 'menu', icon: 'sparkles', tip: 'Animation d\'entrée', items: fxItems }, paneCtl, { icon: 'trash-2', tip: 'Supprimer', key: 'Suppr', run: delSel }] };
const fontList = () => [{ value: undefined, label: theme().fonts.body + ' (thème)' }, { value: '+h', label: theme().fonts.head + ' (titres)' }, ...T.fonts.map(f => ({ value: f.name, label: f.name, style: 'font-family:' + f.css }))];
const cutB = () => { copy(null, true); }, newLab = n => ({ label: n, run: () => newSlide(n) });
const app = {
  id: 'diapo', root: null, zoom: 1, formats: [{ ext: 'pptx', label: 'Présentation PowerPoint', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }, { ext: 'png', label: 'Image de la diapo courante', mime: 'image/png' }],
  ribbon: [
    { id: 'accueil', label: 'Accueil', groups: [
      { label: 'Presse-papiers', controls: [{ icon: 'clipboard-paste', tip: 'Coller', key: 'Ctrl+V', run: doPaste }, { icon: 'scissors', tip: 'Couper', key: 'Ctrl+X', run: cutB }, { icon: 'copy', tip: 'Copier', key: 'Ctrl+C', run: () => copy() }, { icon: 'paintbrush', tip: 'Reproduire la mise en forme', run: brushOn, active: () => !!brush, disabled: () => !ed && noSel() }] },
      { label: 'Police', controls: [{ t: 'select', tip: 'Police', width: 104, options: fontList, value: () => curF().f === '+b' ? undefined : curF().f, run: v => applyR({ f: v }), disabled: () => !canTx() }, { t: 'num', tip: 'Taille', width: 50, min: 4, max: 400, options: () => T.fontSizes, value: () => curF().z, run: setZ }, { icon: 'bold', tip: 'Gras', key: 'Ctrl+B', run: () => toggle('b'), active: () => curF().b, disabled: noTx }, { icon: 'italic', tip: 'Italique', key: 'Ctrl+I', run: () => toggle('i'), active: () => curF().i, disabled: noTx }, { icon: 'underline', tip: 'Souligné', key: 'Ctrl+U', run: () => toggle('u'), active: () => curF().u, disabled: noTx }, { icon: 'strikethrough', tip: 'Barré', run: () => toggle('s'), active: () => curF().s, disabled: noTx }, { t: 'color', icon: 'baseline', tip: 'Couleur du texte', none: 'Automatique', value: () => col(curF().c), disabled: noTx, run: c => applyR({ c: tok(c) || undefined }) }, { t: 'color', icon: 'highlighter', tip: 'Surlignage', none: 'Aucun', value: () => col(curF().h), disabled: noTx, run: c => applyR({ h: tok(c) || undefined }) }, { t: 'menu', icon: 'a-large-small', tip: 'Autres effets', disabled: noTx, items: () => [{ label: 'Agrandir', key: 'Ctrl+Maj+>', run: () => stepZ(1) }, { label: 'Réduire', key: 'Ctrl+<', run: () => stepZ(-1) }, { label: 'Exposant', checked: curF().v === 'super', run: () => applyR({ v: curF().v === 'super' ? undefined : 'super' }) }, { label: 'Indice', checked: curF().v === 'sub', run: () => applyR({ v: curF().v === 'sub' ? undefined : 'sub' }) }, { label: 'Majuscules', run: () => caseT(s => s.toUpperCase()) }, { label: 'Minuscules', run: () => caseT(s => s.toLowerCase()) }, '-', { label: 'Effacer la mise en forme', run: clearF }] }] },
      { label: 'Alignement', controls: [...[['l', 'align-left', 'Aligner à gauche', 'Ctrl+Maj+L'], ['c', 'align-center', 'Centrer', 'Ctrl+E'], ['r', 'align-right', 'Aligner à droite', 'Ctrl+R']].map(([k, icon, tip, key]) => ({ icon, tip, key, run: () => applyP({ al: k }), active: () => curF().al === k, disabled: noTx })), { t: 'menu', icon: 'between-vertical-start', tip: 'Interligne et position verticale', disabled: noTx, items: () => [...[.9, 1, 1.15, 1.5, 2].map(v => ({ label: 'Interligne ' + String(v).replace('.', ','), checked: curF().ls === v, run: () => applyP({ ls: v }) })), '-', { label: 'Justifier', checked: curF().al === 'j', run: () => applyP({ al: 'j' }) }, '-', ...[['t', 'Texte en haut'], ['m', 'Texte au milieu'], ['b', 'Texte en bas']].map(([k, label]) => ({ label, run: () => one()?.type === 'table' ? cellAn(k) : setSel(o => isTx(o) ? { ...o, an: k } : o) }))] }, { t: 'split', icon: 'list', tip: 'Puces', disabled: noTx, run: () => bullet('•'), active: () => { const b = curF().bu; return b && !/^[1aAI]$/.test(b); }, items: () => ['•', '-', '■', '○', '✓', '→'].map(b => ({ label: b, checked: curF().bu === b, run: () => applyP({ bu: b }) })).concat({ label: 'Aucune', run: () => applyP({ bu: false }) }) }, { t: 'split', icon: 'list-ordered', tip: 'Numéros', disabled: noTx, run: () => bullet('1'), active: () => /^[1aAI]$/.test(curF().bu || ''), items: () => [['1', '1. 2. 3.'], ['a', 'a) b) c)'], ['A', 'A. B. C.'], ['I', 'I. II. III.']].map(([b, label]) => ({ label, checked: curF().bu === b, run: () => applyP({ bu: b }) })) }, { icon: 'indent-decrease', tip: 'Diminuer le niveau', key: 'Maj+Tab', run: () => level(-1), disabled: noTx }, { icon: 'indent-increase', tip: 'Augmenter le niveau', key: 'Tab', run: () => level(1), disabled: noTx }] },
      { label: 'Diapositive', controls: [{ icon: 'plus', label: 'Diapo', text: true, tip: 'Nouvelle diapo', key: 'Ctrl+M', run: () => newSlide() }, { t: 'panel', icon: 'layout-template', tip: 'Nouvelle diapo ou autre disposition', render: () => { const mode = { v: 0 }, h = el('div', {}), p = el('div', { class: 'row di-w' }, [['Nouvelle diapo', 0], ['Changer cette diapo', 1]].map(([t, v]) => el('button', { type: 'button', class: 'c', text: t, 'aria-pressed': String(!v), onclick: e => { mode.v = v; [...p.children].forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget))); } })), el('button', { type: 'button', class: 'c', text: 'Réinitialiser', onclick: () => { T.closePops(); setLayout(null, true); } })); h.append(p, layPanel(id => mode.v ? setLayout(id) : newSlide(id))()); return h; } }, arrCtl] }] },
    { id: 'insertion', label: 'Insertion', groups: [
      { label: 'Objets', controls: [{ icon: 'type', label: 'Texte', text: true, tip: 'Zone de texte', run: insText }, { icon: 'image', label: 'Image', text: true, run: insImage }, { t: 'panel', icon: 'shapes', label: 'Formes', text: true, render: () => T.shapesEl(g => insShape(g)) }, { t: 'menu', icon: 'arrow-right', tip: 'Lignes et flèches', items: () => [['Trait', {}], ['Flèche', { e: true }], ['Double flèche', { e: true, s: true }], ['Connecteur coudé', { k: 'elbow', e: true }], ['Courbe', { k: 'curve', e: true }]].map(([label, k]) => ({ label, run: () => insShape('line', k) })) }] },
      { label: 'Contenu', controls: [{ t: 'panel', icon: 'table-2', label: 'Tableau', text: true, render: gridPanel }, { icon: 'chart-column', label: 'Graphique', text: true, run: insChart }, { t: 'panel', icon: 'smile', tip: 'Icônes', render: icoPanel }] },
      { label: 'Texte', controls: [{ icon: 'link', tip: 'Lien', run: async () => (await io()).link(), disabled: () => !canTx() }, { icon: 'panel-bottom', label: 'Pied de page', text: true, tip: 'Pied de page, date et numéro', run: async () => (await io()).footer() }] },
      { label: 'Envoyer', controls: [{ t: 'menu', icon: 'send', label: 'Envoyer', text: true, items: () => { const o = one(), t = o?.type; return [{ label: 'Plan vers Texte', run: () => T.sendTo('texte', { kind: 'outline', items: outline(D.slides) }) }, ...(t === 'table' ? [{ label: 'Tableau vers Calcul', run: () => T.sendTo('calcul', payload(o)) }] : []), ...(o ? [{ label: (({ table: 'Tableau', chart: 'Graphique', image: 'Image' })[t] || 'Texte') + ' vers Texte', run: async () => { const p = payload(o); if (t === 'image') p.src = await T.readDataUrl(IM.get(o.img).blob); T.sendTo('texte', p); } }] : []), ...(t === 'chart' ? [{ label: 'Graphique vers Calcul', run: () => T.sendTo('calcul', payload(o)) }] : [])]; } }] }] },
    { id: 'theme', label: 'Thème', groups: [
      { label: 'Thème', controls: [{ t: 'panel', icon: 'palette', label: 'Thèmes', text: true, render: themePanel }, { t: 'menu', icon: 'layout-template', label: 'Décor', text: true, items: () => DECOR.map((n, i) => ({ label: n, checked: !D.layouts && (D.decor | 0) === i, run: async () => (await io()).setDecor(i) })) }, { t: 'panel', icon: 'paint-bucket', label: 'Arrière-plan', text: true, render: bgPanel }, { t: 'menu', icon: 'ratio', label: 'Format', text: true, tip: 'Format des diapos', items: () => [{ label: 'Large (16:9)', checked: Math.abs(D.w / D.h - 16 / 9) < .02, run: async () => (await io()).setSize(16 / 9) }, { label: 'Standard (4:3)', checked: Math.abs(D.w / D.h - 4 / 3) < .02, run: async () => (await io()).setSize(4 / 3) }] }] }] },
    { id: 'diaporama', label: 'Diaporama', groups: [
      { label: 'Projeter', controls: [{ icon: 'play', label: 'Début', text: true, tip: 'Projeter depuis le début', key: 'F5', run: () => show(false) }, { icon: 'projector', label: 'Ici', text: true, tip: 'Projeter depuis cette diapo', key: 'Maj+F5', run: () => show(true) }, { icon: 'monitor', label: 'Présentateur', text: true, tip: 'Mode présentateur avec notes et chrono', run: () => show(true, { pres: true }) }] },
      { label: 'Effets', controls: [{ t: 'select', tip: 'Transition', width: 92, options: () => TRS.map(([value, label]) => ({ value, label: value ? label : 'Sans transition' })), value: () => S()?.tr?.t || '', run: v => mapSS(x => ({ ...x, tr: v || x.tr?.adv ? clean({ ...x.tr, t: v }) : undefined })) }, { t: 'menu', icon: 'sparkles', label: 'Entrée', text: true, tip: 'Animation d\'entrée de l\'objet', items: fxItems, disabled: noSel }, { icon: 'wand-sparkles', tip: 'Volet Animations', run: () => openPane('Animations', 'fx'), active: () => T.paneTitle === 'Animations' }] },
      { label: 'Diapo', controls: [{ icon: 'eye-off', tip: 'Masquer la diapo au diaporama', run: hideSlides, active: () => S()?.hidden }, { icon: 'copy', tip: 'Dupliquer la diapo', run: dupSlides }, { icon: 'flag', tip: 'Commencer une section ici', run: section, active: () => S()?.sec }, { icon: 'trash-2', tip: 'Supprimer la diapo', run: delSlides }] }] },
    { id: 'forme', label: 'Forme', when: is('text', 'shape'), groups: [
      { label: 'Remplissage', controls: [{ t: 'color', icon: 'paint-bucket', tip: 'Remplissage', none: 'Aucun', value: () => { const f = one()?.fill; return col(typeof f === 'string' ? f : f?.g?.[0]); }, run: c => setFill(tok(c)) }, { t: 'menu', icon: 'droplet', label: 'Dégradé', text: true, items: () => [['a1', 'dk2'], ['a1', 'a5'], ['a1', 'a1+60'], ['a2', 'a1'], ['a4', 'a2'], ['dk2', 'a2']].map((g, i) => ({ label: 'Dégradé ' + (i + 1), html: `<i class="di-gr" style="background:linear-gradient(90deg,${g.map(c => col(c)).join()})"></i>`, run: () => setFill({ g, a: 90 }) })) }] }, lnCtls('shape'),
      { label: 'Forme', controls: [{ t: 'panel', icon: 'shapes', tip: 'Changer de forme', render: () => T.shapesEl(g => g !== 'line' && setSel(o => isTx(o) ? { ...o, type: 'shape', geom: g, cg: undefined, av: undefined, an: o.an || styleOf(o, L0()).an, ...pos4(bx(o)) } : o)) }, { icon: 'square', tip: 'Ombre', run: () => setSel(o => ({ ...o, sh: !o.sh || undefined })), active: () => one()?.sh }] }, common] },
    { id: 'trait', label: 'Trait', when: is('line'), groups: [lnCtls('line'), common] },
    { id: 'image', label: 'Image', when: is('image'), groups: [{ label: 'Image', controls: [{ icon: 'crop', label: 'Rogner', text: true, run: () => { const o = one(); if (!o) return; crop = crop ? null : o.id; if (crop && o.x == null) setObjs([o.id], q => ({ ...q, cr: cropOf(q, bx(q), L0()) || undefined, ...pos4(bx(q)) })); drawSel(); T.refresh(); }, active: () => !!crop }, { t: 'menu', icon: 'scaling', label: 'Cadre', text: true, items: () => [['', 'Rectangle'], ['roundRect', 'Coins arrondis'], ['ellipse', 'Ovale']].map(([g, label]) => ({ label, checked: (one()?.geom || '') === g, run: () => setSel(o => ({ ...o, geom: g || undefined })) })).concat('-', { label: 'Remplir la diapo', run: () => { const m = IM.get(one().img), k = (m.w / m.h) / (D.w / D.h), q = Math.abs(1 - Math.min(k, 1 / k)) / 2; setSel(o => ({ ...o, x: 0, y: 0, w: D.w, h: D.h, rot: undefined, cr: k > 1 ? [q, 0, q, 0] : [0, q, 0, q] })); } }, { label: 'Taille d\'origine', run: () => setSel(o => { const m = IM.get(o.img), k = Math.min(1, D.w / m.w, D.h / m.h); return { ...o, ...at(m.w * k, m.h * k), cr: undefined }; }) }) }, { icon: 'replace', tip: 'Remplacer l\'image', run: insImage }] }, lnCtls('image'), common] },
    { id: 'tableau', label: 'Tableau', when: is('table'), groups: [{ label: 'Lignes et colonnes', controls: [{ t: 'menu', icon: 'plus', label: 'Ajouter', text: true, items: () => [{ label: 'Ligne au-dessus', run: () => tRow(-1) }, { label: 'Ligne en dessous', run: () => tRow(1) }, { label: 'Colonne à gauche', run: () => tCol(-1) }, { label: 'Colonne à droite', run: () => tCol(1) }] }, { t: 'menu', icon: 'minus', label: 'Retirer', text: true, items: () => [{ label: 'Lignes', run: () => tDel('r') }, { label: 'Colonnes', run: () => tDel('c') }, { label: 'Tableau entier', run: delSel }] }, { icon: 'table-cells-merge', tip: 'Fusionner les cellules sélectionnées', run: tMerge, disabled: () => !tsel }, { icon: 'table-cells-split', tip: 'Annuler la fusion', run: tSplit }] },
      { label: 'Style', controls: [{ t: 'menu', icon: 'table-2', label: 'Style', text: true, items: () => [...TST.map(([k, label]) => ({ label, checked: (one()?.st || 'medium') === k, run: () => setSel(o => ({ ...o, st: k, cells: o.cells.map(r => r.map(({ bg, ...c }) => c)) })) })), '-', { label: 'Ligne d\'en-tête', checked: one()?.hdr !== false, run: () => setSel(o => ({ ...o, hdr: o.hdr === false })) }, { label: 'Lignes alternées', checked: one()?.band !== false, run: () => setSel(o => ({ ...o, band: o.band === false })) }, '-', ...['a1', 'a2', 'a3', 'a4', 'a5', 'a6'].map((k, i) => ({ label: 'Couleur ' + (i + 1), html: `<i class="di-gr" style="background:${col(k)}"></i>`, run: () => setSel(o => ({ ...o, tk: k })) }))] }, { t: 'color', icon: 'paint-bucket', tip: 'Remplissage des cellules', none: 'Aucun', value: () => { const o = one(); return o?.type === 'table' && tsel ? col(o.cells[tsel.r0][tsel.c0].bg) : null; }, run: c => { const w = ed?.cell; if (w) { edOff(); tsel = { r0: w.r, r1: w.r, c0: w.c, c1: w.c }; } setFill(tok(c)); } }] }, common] },
    { id: 'graphique', label: 'Graphique', when: is('chart'), groups: [{ label: 'Graphique', controls: [{ icon: 'pencil', label: 'Données', text: true, tip: 'Modifier les données et le type', run: editChart }, { t: 'menu', icon: 'chart-column', label: 'Type', text: true, items: () => T.chart.types.map(t => ({ label: t.name, icon: t.icon, run: () => setSel(o => o.spec ? { ...o, spec: { ...o.spec, type: t.id } } : o) })) }] }, common] },
    { id: 'affichage', label: 'Affichage', groups: [
      { label: 'Vues', controls: [['normal', 'Normal', 'presentation'], ['sort', 'Trieuse', 'layout-grid'], ['plan', 'Plan', 'layout-list']].map(([v, label, icon]) => ({ icon, label, text: true, run: () => setView(v), active: () => view === v })) },
      { label: 'Afficher', controls: [{ icon: 'notebook-text', label: 'Notes', text: true, tip: 'Notes de l\'orateur', run: () => notes(!pref.notes), active: () => pref.notes }, { icon: 'grid3-x3', tip: 'Grille (aligne les objets)', run: () => { pref.set('grid', !pref.grid); ui.o.classList.toggle('grid', pref.grid); T.refresh(); }, active: () => pref.grid }, { icon: 'magnet', tip: 'Repères magnétiques', run: () => { pref.set('magnet', !pref.magnet); T.refresh(); }, active: () => pref.magnet }, { icon: 'maximize', tip: 'Ajuster à la fenêtre', run: () => { app.fit(); T.refresh(); } }] },
      { label: 'Volets', controls: [paneCtl, { icon: 'search', label: 'Rechercher', text: true, tip: 'Rechercher et remplacer', key: 'Ctrl+F', run: () => openPane('Rechercher', 'find'), active: () => T.paneTitle === 'Rechercher' }, { icon: 'info', tip: 'Statistiques', run: async () => (await io()).stats() }] }] },
  ],
  shortcuts: [
    { keys: 'F5', label: 'Diaporama depuis le début', run: () => show(false) }, { keys: 'Maj+F5', label: 'Diaporama depuis cette diapo', run: () => show(true) }, { keys: 'Ctrl+M', label: 'Nouvelle diapo', run: () => newSlide() }, { keys: 'Ctrl+D', label: 'Dupliquer', run: () => sel.length ? (edOff(), dupSel()) : dupSlides() },
    ...[['Ctrl+B', 'Gras', 'b'], ['Ctrl+I', 'Italique', 'i'], ['Ctrl+U', 'Souligné', 'u']].map(([keys, label, k]) => ({ keys, label, run: () => canTx() && toggle(k) })), ...[['Ctrl+Maj+L', 'Aligner à gauche', 'l'], ['Ctrl+E', 'Centrer', 'c'], ['Ctrl+R', 'Aligner à droite', 'r'], ['Ctrl+J', 'Justifier', 'j']].map(([keys, label, al]) => ({ keys, label, run: () => canTx() && applyP({ al }) })),
    { keys: 'Ctrl+Maj+>', label: 'Agrandir le texte', run: () => stepZ(1) }, { keys: 'Ctrl+<', label: 'Réduire le texte', run: () => stepZ(-1) }, { keys: 'Ctrl+G', label: 'Grouper', run: group }, { keys: 'Ctrl+Maj+G', label: 'Dégrouper', run: ungroup }, { keys: 'Ctrl+Maj+ArrowUp', label: 'Premier plan', run: () => order('front') }, { keys: 'Ctrl+Maj+ArrowDown', label: 'Arrière-plan', run: () => order('back') }, { keys: 'Ctrl+F', label: 'Rechercher et remplacer', run: () => openPane('Rechercher', 'find') }, { keys: 'Ctrl+H', label: 'Remplacer', run: () => T.paneTitle !== 'Rechercher' && openPane('Rechercher', 'find') }, { keys: 'Ctrl+Maj+F', label: 'Volet Format', run: () => openPane('Format', 'format') },
    { keys: 'Ctrl+Entrée', label: 'Zone de texte suivante' }, { keys: 'Tab', label: 'Objet suivant, ou niveau de puce' }, { keys: 'Flèches', label: 'Déplacer (Ctrl : au pixel)' }, { keys: 'Alt', label: 'Glisser sans repères' }, { keys: 'Ctrl+glisser', label: 'Copier un objet' }, { keys: 'P', label: 'Diaporama : mode présentateur' }, { keys: 'B / W', label: 'Diaporama : écran noir / blanc' }, { keys: 'L / D / E', label: 'Diaporama : laser, stylo, effacer' }],
  setZoom(z) { fitted = false; Z = app.zoom = clamp(z, .1, 4); ensureStage(); drawSel(); },
  fit() { if (!ui || !D) return; const w = ui.c.clientWidth - (T.m ? 16 : 36), h = ui.c.clientHeight - (T.m ? 24 : 40); Z = app.zoom = clamp(Math.min(w / D.w, h / D.h), .1, 4); fitted = true; ensureStage(); drawSel(); },
  resize() { if (!ui || !D) return; if (fitted) app.fit(); drawStrip(); }, focus() { (view === 'normal' ? ed ? ed.host : ui?.c : ui?.l)?.focus({ preventScroll: true }); },
  undo() { travel(H.u, H.r); }, redo() { travel(H.r, H.u); }, canUndo: () => H.u.length > 0 || !!ed?.dirty, canRedo: () => H.r.length > 0, themeId: () => D?.themeId || 'trame',
  mount, unmount, load, serialize: () => { flushEd(); plan?.save(); const used = usedImgs(D), imgs = {}; for (const id of used) { const i = IM.get(id); if (i) imgs[id] = { blob: i.blob, w: i.w, h: i.h }; } return { ...D, imgs }; },
  exportAs: async ext => { await ready; flushEd(); return (await io()).exportAs(ext); }, importFile: async f => (await io()).importFile(f), receive: async p => { await ready; return recv(p); }, print: async () => { await ready; flushEd(); (await io()).print(); },
  fileItems: () => [{ label: 'Statistiques', icon: 'info', run: async () => (await io()).stats() }], newDoc: tpl => ({ v: 1, w: 1280, h: 720, themeId: 'trame', decor: 0, slides: [{ id: T.uid(), layout: 'title', notes: '', objs: ['title', 'b1'].map(ph => ({ id: T.uid(), type: 'text', ph, p: [] })) }], ...(tpl ? { tpl } : {}) })
};
const caseT = f => { if (ed) { const c = edSel(), P = readP(ed.host); if (c && !c.c) edOp(P.map((p, i) => i < c.a.p || i > c.b.p ? p : { ...p, r: [...slice(p, 0, i === c.a.p ? c.a.o : 0), ...slice(p, i === c.a.p ? c.a.o : 0, i === c.b.p ? c.b.o : 1e9).map(r => ({ ...r, t: f(r.t) })), ...slice(p, i === c.b.p ? c.b.o : 1e9)] }), c.a, c.b); } else setSel(o => mapTx(o, P => P.map(p => ({ ...p, r: p.r.map(r => ({ ...r, t: f(r.t) })) })))); };
const ctxMenu = e => {
  if (e.target.closest('input,textarea') || (ed && ed.host.contains(e.target) && e.shiftKey)) return; e.preventDefault(); const at0 = { x: e.clientX, y: e.clientY }, clip = [{ label: 'Couper', icon: 'scissors', key: 'Ctrl+X', run: cutB }, { label: 'Copier', icon: 'copy', key: 'Ctrl+C', run: () => copy() }, { label: 'Coller', icon: 'clipboard-paste', key: 'Ctrl+V', run: doPaste }, '-'];
  if (e.target.closest('.di-l')) return T.menu(at0, [...clip, { label: 'Nouvelle diapo', icon: 'plus', key: 'Ctrl+M', run: () => newSlide() }, { label: 'Dupliquer', key: 'Ctrl+D', run: dupSlides }, { label: 'Supprimer', icon: 'trash-2', key: 'Suppr', run: delSlides }, '-', { label: S().hidden ? 'Réafficher au diaporama' : 'Masquer au diaporama', icon: 'eye-off', run: hideSlides }, { label: 'Section…', icon: 'flag', run: section }, { label: 'Réinitialiser la disposition', run: () => setLayout(null, true) }]);
  if (!e.target.closest('.di-c')) return; const o = one();
  if (ed || sel.length) return T.menu(at0, [...clip, ...(ed ? [{ label: 'Lien…', icon: 'link', run: async () => (await io()).link() }] : [{ label: 'Dupliquer', key: 'Ctrl+D', run: dupSel }, { label: 'Supprimer', icon: 'trash-2', key: 'Suppr', run: delSel }]), '-', ...(o?.type === 'table' ? [{ label: 'Lignes et colonnes', items: [{ label: 'Ligne au-dessus', run: () => tRow(-1) }, { label: 'Ligne en dessous', run: () => tRow(1) }, { label: 'Colonne à gauche', run: () => tCol(-1) }, { label: 'Colonne à droite', run: () => tCol(1) }, '-', { label: 'Retirer la ligne', run: () => tDel('r') }, { label: 'Retirer la colonne', run: () => tDel('c') }] }] : []), ...(o?.type === 'chart' ? [{ label: 'Modifier les données…', icon: 'pencil', run: editChart }] : []), { label: 'Organiser', icon: 'layers', items: arrange() }, { label: 'Animation d\'entrée', icon: 'sparkles', items: fxItems() }, { label: 'Volet Format', icon: 'panel-right', run: () => T.paneTitle !== 'Format' && openPane('Format', 'format') }]);
  T.menu(at0, [clip[2], '-', { label: 'Arrière-plan', items: ['lt1', 'lt2', 'dk2', 'a1'].map(c => ({ label: { lt1: 'Clair', lt2: 'Teinté', dk2: 'Sombre', a1: 'Accent' }[c], html: `<i class="di-gr" style="background:${col(c)}"></i>`, run: () => setBg(c) })).concat({ label: 'De la disposition', run: () => setBg(null) }) }, { label: 'Tout sélectionner', key: 'Ctrl+A', run: () => select(S().objs.map(x => x.id)) }, { label: 'Pied de page…', run: async () => (await io()).footer() }, { label: 'Transition', items: TRS.map(([k, label]) => ({ label, checked: (S().tr?.t || '') === k, run: () => mapSS(s => ({ ...s, tr: k ? { ...s.tr, t: k } : undefined })) })) }]);
};
const onKey = e => {
  if (e.defaultPrevented || document.querySelector('.veil,.di-show')) return; touched = true; if (ed && ed.host.contains(e.target)) return edKey(e); if (view === 'plan' && ui.p.contains(e.target)) return plan.key(e); if (!ui.r.contains(e.target) && e.target !== document.body) return; if (e.target.matches('textarea,input')) return;
  const k = e.key, C = e.ctrlKey || e.metaKey, eat = f => { e.preventDefault(); f(); }, strp = document.activeElement === ui.l || view === 'sort', A = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k];
  if (C && k.toLowerCase() === 'a') return eat(() => { if (strp) { ssel = new Set(D.slides.map(s => s.id)); drawStrip(); } else select(S().objs.map(o => o.id)); });
  if (k === 'PageDown') return eat(() => goTo(cur + 1)); if (k === 'PageUp') return eat(() => goTo(cur - 1)); if (k === 'Home' && (strp || !sel.length)) return eat(() => goTo(0)); if (k === 'End' && (strp || !sel.length)) return eat(() => goTo(D.slides.length - 1));
  if (strp || !sel.length) { if (A && !C) return eat(() => { const n = view === 'sort' ? geom().n : 1, d = A[0] || A[1] * n, t = cur + d; if (e.shiftKey) { const a = anchor; goTo(t, { range: 1 }); anchor = a; } else goTo(t); }); if (strp && (k === 'Delete' || k === 'Backspace')) return eat(delSlides); if (strp && k === 'Enter') return eat(() => view === 'sort' ? setView('normal') : newSlide()); }
  if (view !== 'normal') return;
  if (k === 'Tab') return eat(() => { const a = S().objs; if (!a.length) return; const i = a.findIndex(o => o.id === sel[0]); select([a[(i + (e.shiftKey ? -1 : 1) + a.length) % a.length].id]); }); if (k === 'Escape') return eat(() => { if (brush) { brush = null; ui.c.classList.remove('br'); } else if (place1) endPlace(); else if (crop) { crop = null; drawSel(); T.refresh(); } else select([]); });
  if (!sel.length) return; if (k === 'Delete' || k === 'Backspace') return eat(delSel); const o = one();
  if (A && !e.altKey) return eat(() => { const d = C ? 1 : e.shiftKey ? 40 : 8; setObjs(sel, x => x.lk ? x : { ...x, ...pos4(bx(x)), x: r1(bx(x).x + A[0] * d), y: r1(bx(x).y + A[1] * d) }, { key: 'mv' + sel }); });
  if ((k === 'Enter' || k === 'F2') && o) return eat(() => o.type === 'table' ? edOn(o.id, tsel ? { r: tsel.r0, c: tsel.c0 } : { r: 0, c: 0 }, 'end') : o.type === 'chart' ? editChart() : edOn(o.id, null, 'all')); if (!C && !e.altKey && k.length === 1 && o && !o.lk) { if (isTx(o)) edOn(o.id, null, 'all'); else if (o.type === 'table' && tsel) edOn(o.id, { r: tsel.r0, c: tsel.c0 }, 'all'); }
};
function mount(root) {
  if (!document.getElementById('di-css')) document.head.append(el('style', { id: 'di-css', text: SLCSS })); const g = el('div', { class: 'di-g' }), s = el('div', { class: 'di-sel' });
  ui = { l: el('div', { class: 'di-l', tabindex: '0', 'aria-label': 'Diapos' }), lc: el('div', { class: 'di-lc' }), c: el('div', { class: 'di-c', tabindex: '-1', 'aria-label': 'Diapo' }), w: el('div', { class: 'di-wr' }), n: el('textarea', { class: 'di-n', placeholder: 'Notes de l\'orateur', 'aria-label': 'Notes de l\'orateur' }), o: el('div', { class: 'di-o' + (pref.grid ? ' grid' : '') }, s, g), g, sel: s, p: el('div', { class: 'di-p', tabindex: '-1' }), r: el('div', { class: 'di-root v-normal' }) }; if (pref.notes == null) pref.notes = innerHeight > 620 && !T.m; ui.r.classList.toggle('nt', pref.notes);
  host = el('div', { class: 'di-s' }); view = 'normal'; ui.l.append(ui.lc); ui.w.append(host, ui.o); ui.c.append(ui.w); ui.r.append(ui.l, el('div', { class: 'di-m' }, ui.c, ui.n), ui.p); root.append(ui.r);
  const on = (t, n, f, o) => { t.addEventListener(n, f, o); off.push(() => t.removeEventListener(n, f, o)); };
  on(ui.l, 'pointerdown', stripDown); on(ui.l, 'dblclick', e => view === 'sort' && e.target.closest('.di-t') && setView('normal')); let sr = 0; on(ui.l, 'scroll', () => { if (!sr) sr = requestAnimationFrame(() => { sr = 0; drawStrip(); }); }, { passive: true });
  on(ui.c, 'pointerdown', stageDown); on(ui.c, 'dblclick', e => { const x = e.target.closest('.ob'), o = x && byId(x.dataset.id); if (!o || ed) return; if (o.type === 'chart') editChart(); else if (o.type === 'image') { crop = o.id; select([o.id]); } else if (isTx(o)) edOn(o.id, null, e); }); on(ui.c, 'mouseup', () => brush && ed && setTimeout(() => { const c = edSel(); if (c && !c.c) brushTo(); }, 0));
  on(ui.c, 'wheel', e => { if (e.ctrlKey) { e.preventDefault(); app.setZoom(Z * (e.deltaY < 0 ? 1.1 : 1 / 1.1)); T.refresh(); } else if (ui.c.scrollHeight <= ui.c.clientHeight + 2 && !ed) { wh += e.deltaY; if (Math.abs(wh) > 90) { goTo(cur + Math.sign(wh)); wh = 0; } } }, { passive: false }); let wh = 0;
  on(ui.c, 'keydown', e => ed || 0); on(ui.c, 'beforeinput', edBefore); on(ui.c, 'input', edInput); on(ui.n, 'input', saveNotes); on(ui.n, 'blur', () => { saveNotes(); }); on(ui.p, 'input', e => { plan.dirty = e.target.closest('.di-pl'); plan?.sync(); }); on(ui.p, 'focusout', () => plan?.save());
  on(ui.r, 'contextmenu', ctxMenu); on(document, 'keydown', onKey); on(document, 'pointerdown', () => { touched = true; }, true); on(document, 'copy', e => { if (!skipClip(e)) copy(e); }); on(document, 'cut', e => { if (!skipClip(e)) copy(e, true); }); on(document, 'paste', onPaste); on(document, 'selectionchange', () => { if (ed) { fmtC = null; T.refresh(); } }); const rz = T.debounce(() => app.resize(), 120); on(window, 'resize', rz); off.push(rz.cancel);
}
const skipClip = e => e.target.matches?.('input,textarea') || document.querySelector('.veil,.di-show') || ui.p.contains(e.target) || !(ui.r.contains(document.activeElement) || document.activeElement === document.body);
function load(d) {
  const { imgs = {}, tpl, ...x } = d; for (const id in imgs) { const i = imgs[id], blob = i.blob || toBlob(i.src); IM.set(id, { blob, w: i.w, h: i.h, url: URL.createObjectURL(blob) }); }
  D = { v: 1, w: 1280, h: 720, themeId: 'trame', decor: 0, ...x }; H.u = []; H.r = []; H.key = null; cur = 0; anchor = 0; sel = []; ssel = new Set([S().id]); layCache = {}; stamp++; shown = null; touched = false; if (ui) { app.fit(); drawStage(true); drawStrip(true); ui.l.scrollTop = 0; }
  ready = tpl ? io().then(m => { if (!D) return; load(m.template(tpl)); T.changed(); }) : Promise.resolve();
}
let ready = Promise.resolve();
function unmount() { edOff(true); saveNotes.cancel(); if (plan) { plan.sync.cancel(); plan.dirty = null; } clearTimeout(strip.q); clearTimeout(paneT); paneT = 0; paneFn = null; off.forEach(f => f()); off = []; IM.forEach(i => URL.revokeObjectURL(i.url)); IM = new Map(); D = null; ui = host = null; live = new Map(); shown = null; strip.items.clear(); strip.pos = []; strip.sl = null; H.u = []; H.r = []; sel = []; tsel = crop = brush = place1 = null; layCache = {}; document.querySelectorAll('.di-show,.di-print').forEach(e => e.remove()); }
/* Accès pour js/diapo-io.js */
app.x = {
  get D() { return D; }, set D(v) { D = v; layCache = {}; }, get IM() { return IM; }, get cur() { return cur; }, set cur(v) { cur = v; }, get sel() { return sel; }, set sel(v) { sel = v; }, get ed() { return ed; }, get view() { return view; }, get ui() { return ui; }, get tsel() { return tsel; }, get ssel() { return ssel; }, set ssel(v) { ssel = v; },
  FX, TRS, LAY, DEF, DASH, SLCSS, PT, pref, S, L0, one, selO, commit, setSlide, setObjs, setSel, mapSS, select, goTo, setView, notes, byId, bx, pos4, resized, theme, col, tok, layOf, builtin, box, bake, cropOf, styleOf, lvOf, phOf, isTx, blank, pTxt, tx, mkP, footOf, today, slideHtml, objHtml, cxOf, cellSt, cellLv, chartSpec, chartOpts, fillCss, rrPath, cgPath, linePath, fitIn, clean, norm, slice, fmtAt, cut, paste, edOn, edOff, addImg, addSlides, mkSlide, mkTable, relayout, byType, titleOf, setFx, setLn, applyP, editChart, edSel, putSel, readP, edOp, applyR, curF, ends, r1, clamp, toBlob
};
T.register(app);
}
