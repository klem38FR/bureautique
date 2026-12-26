/* Bureautique - graphiques partagés : rendu SVG à l'écran, XML natif Office à l'export, éditeur commun.
   spec = {type:'col'|'bar'|'stack'|'line'|'area'|'pie'|'donut'|'scatter', title, cats:[...], series:[{name,values:[...],color?,ref?,nameRef?}], catRef?, legend:true, labels:false, xTitle, yTitle, themeId, colors?:['#..']} */
{
const TYPES = [['col', 'Histogramme', 'chart-column'], ['stack', 'Histogramme empilé', 'chart-column-stacked'], ['bar', 'Barres', 'chart-bar'], ['line', 'Courbes', 'chart-line'], ['area', 'Aires', 'chart-area'], ['pie', 'Secteurs', 'chart-pie'], ['donut', 'Anneau', 'circle-dashed'], ['scatter', 'Nuage de points', 'chart-scatter']].map(([id, name, icon]) => ({ id, name, icon }));
const num = v => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : 0; };
const fmt = v => { const a = Math.abs(v); return a >= 1e9 ? +(v / 1e9).toFixed(1) + ' Md' : a >= 1e6 ? +(v / 1e6).toFixed(1) + ' M' : new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(v); };
const colors = s => { const c = T.theme(s.themeId).colors; return s.colors?.length ? s.colors : [c.a1, c.a2, c.a3, c.a4, c.a5, c.a6].map(x => '#' + x); };
const ser = (s, i) => '#' + (T.hex(s.series[i]?.color) || T.hex(colors(s)[i % colors(s).length]));
const pt = (s, i) => { const p = colors(s), c = p[i % p.length]; return i < p.length ? '#' + T.hex(c) : T.mix(c, '#FFFFFF', Math.min(.7, .3 * Math.floor(i / p.length))); };
const ticks = (lo, hi, n = 5) => { if (lo === hi) { hi = lo + 1; } const raw = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(raw)), st = [1, 2, 2.5, 5, 10].find(k => k * p >= raw) * p, a = Math.floor(lo / st) * st, out = []; for (let v = a, k = 0; k < 40; k++, v = a + k * st) { out.push(+v.toPrecision(12)); if (v >= hi - 1e-9) break; } return out; };

const svg = (s, o = {}) => {
  const W = o.w || 480, H = o.h || 290, ink = o.ink || '#3C4744', grid = o.grid || '#DDE2E0', font = o.font || 'Calibri,Carlito,Arial,sans-serif', fs = o.fs || Math.max(10, Math.min(15, W / 40)), E = T.esc, out = [];
  const tx = (x, y, t, a = 'middle', x2 = '') => out.push(`<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${a}" font-size="${fs}" fill="${ink}" ${x2}>${E(t)}</text>`);
  const cut = (t, w) => { t = String(t ?? ''); const n = Math.max(2, Math.floor(w / (fs * .54))); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
  let top = 10, bot = H - 10, L = 12, R = W - 12;
  if (s.title) { out.push(`<text x="${W / 2}" y="${top + fs * 1.15}" text-anchor="middle" font-size="${fs * 1.35}" font-weight="600" fill="${ink}">${E(cut(s.title, W * .8 / 1.35))}</text>`); top += fs * 2.2; }
  const round = s.type === 'pie' || s.type === 'donut', S = (s.series || []).map(x => ({ ...x, values: (x.values || []).map(num) })), cats = s.cats?.length ? s.cats : (S[0]?.values || []).map((_, i) => i + 1), n = Math.max(1, cats.length);
  if (s.legend !== false) {
    const names = round ? cats.map((c, i) => [c, pt(s, i)]) : S.map((x, i) => [x.name, ser(s, i)]), rows = [[]]; let w = 0;
    for (const it of names) { const t = cut(it[0], W * .45), iw = t.length * fs * .55 + fs * 2.2; if (w + iw > W - 24 && w) { rows.push([]); w = 0; } rows[rows.length - 1].push([t, it[1], iw]); w += iw; }
    const show = rows.slice(0, 3); bot -= show.length * fs * 1.5;
    show.forEach((r, k) => { let x = (W - r.reduce((a, b) => a + b[2], 0)) / 2; const y = bot + fs * (1.3 + k * 1.5); for (const [t, c, iw] of r) { out.push(`<rect x="${x}" y="${y - fs * .75}" width="${fs * .8}" height="${fs * .8}" rx="2" fill="${c}"/>`); tx(x + fs * 1.15, y, t, 'start'); x += iw; } });
    bot -= fs * .3;
  }
  if (!S.length || !S[0].values.length) tx(W / 2, H / 2, 'Aucune donnée');
  else if (round) {
    const v = cats.map((_, i) => Math.max(0, S[0].values[i] || 0)), sum = v.reduce((a, b) => a + b, 0) || 1, r = Math.max(5, Math.min((R - L) / 2, (bot - top) / 2) - 4), cx = W / 2, cy = (top + bot) / 2, ri = s.type === 'donut' ? r * .58 : 0; let a = -Math.PI / 2;
    v.forEach((q, i) => { if (!q) return; const d = Math.min(q / sum, .99999) * Math.PI * 2, b = a + d, p = (R, t) => `${(cx + R * Math.cos(t)).toFixed(2)} ${(cy + R * Math.sin(t)).toFixed(2)}`, big = d > Math.PI ? 1 : 0;
      out.push(`<path d="M${p(r, a)}A${r} ${r} 0 ${big} 1 ${p(r, b)}L${ri ? p(ri, b) + `A${ri} ${ri} 0 ${big} 0 ${p(ri, a)}` : `${cx} ${cy}`}Z" fill="${pt(s, i)}" stroke="#fff" stroke-width="1.5"/>`);
      if (s.labels && q / sum > .035) { const m = (a + b) / 2, k = ri ? (r + ri) / 2 : r * .66; out.push(`<text x="${cx + k * Math.cos(m)}" y="${cy + k * Math.sin(m) + fs * .35}" text-anchor="middle" font-size="${fs}" font-weight="600" fill="${T.isDark(pt(s, i)) ? '#fff' : '#17211E'}">${Math.round(q / sum * 100)} %</text>`); } a = b; });
  } else {
    if (s.xTitle) { bot -= fs * 1.4; tx((L + R) / 2, bot + fs * 1.05, s.xTitle); }
    if (s.yTitle) { L += fs * 1.3; out.push(`<text transform="translate(${L - fs * .4} ${(top + bot) / 2}) rotate(-90)" text-anchor="middle" font-size="${fs}" fill="${ink}">${E(s.yTitle)}</text>`); }
    const stack = s.type === 'stack', all = stack ? cats.flatMap((_, i) => [S.reduce((a, x) => a + Math.max(0, x.values[i] || 0), 0), S.reduce((a, x) => a + Math.min(0, x.values[i] || 0), 0)]) : S.flatMap(x => x.values);
    let lo = Math.min(0, ...all), hi = Math.max(0, ...all);
    const tk = ticks(lo, hi); lo = Math.min(lo, tk[0]); hi = tk[tk.length - 1];
    if (s.type === 'bar') {
      const lw = Math.min(W * .3, Math.max(...cats.map(c => String(c).length)) * fs * .55 + 8); L += lw; bot -= fs * 1.6; const X = v => L + (v - lo) / (hi - lo) * (R - 14 - L), bh = (bot - top) / n;
      tk.forEach(t => { out.push(`<path d="M${X(t)} ${top}V${bot}" stroke="${grid}"/>`); tx(X(t), bot + fs * 1.3, fmt(t)); });
      cats.forEach((c, i) => { tx(L - 6, top + bh * (i + .5) + fs * .35, cut(c, lw), 'end'); const h = bh * .72 / S.length; S.forEach((x, k) => { const v = x.values[i] || 0, y = top + bh * i + bh * .14 + h * k; out.push(`<rect x="${Math.min(X(0), X(v))}" y="${y}" width="${Math.abs(X(v) - X(0))}" height="${Math.max(1, h - 1)}" fill="${ser(s, k)}"/>`); if (s.labels) tx(X(Math.max(0, v)) + 4, y + h / 2 + fs * .35, fmt(v), 'start'); }); });
      out.push(`<path d="M${X(0)} ${top}V${bot}" stroke="${ink}" opacity=".6"/>`);
    } else {
      L += Math.max(...tk.map(t => fmt(t).length)) * fs * .55 + 8; bot -= fs * 1.6; top += fs * .5;
      const Y = v => bot - (v - lo) / (hi - lo) * (bot - top), sc = s.type === 'scatter', cw = (R - L) / n;
      tk.forEach(t => { out.push(`<path d="M${L} ${Y(t)}H${R}" stroke="${grid}"/>`); tx(L - 6, Y(t) + fs * .35, fmt(t), 'end'); });
      let X = i => L + cw * (i + .5);
      if (sc) { const xs = cats.map((c, i) => { const v = parseFloat(String(c).replace(',', '.')); return isFinite(v) ? v : i + 1; }), xt = ticks(Math.min(...xs), Math.max(...xs)), a = xt[0], b = xt[xt.length - 1]; X = i => L + 6 + (xs[i] - a) / (b - a) * (R - L - 12); xt.forEach(t => tx(L + 6 + (t - a) / (b - a) * (R - L - 12), bot + fs * 1.3, fmt(t))); }
      else { const every = Math.ceil(n * fs * 2.6 / (R - L)); cats.forEach((c, i) => { if (i % every === 0) tx(X(i), bot + fs * 1.3, cut(c, cw * every)); }); }
      if (s.type === 'col' || stack) { const bw = cw * .7 / (stack ? 1 : S.length), up = cats.map(() => 0), dn = cats.map(() => 0);
        S.forEach((x, k) => cats.forEach((_, i) => { const v = x.values[i] || 0; let a = 0, b = v; if (stack) { const q = v >= 0 ? up : dn; a = q[i]; b = q[i] += v; } const px = L + cw * i + cw * .15 + (stack ? 0 : bw * k); out.push(`<rect x="${px.toFixed(1)}" y="${Math.min(Y(a), Y(b)).toFixed(1)}" width="${Math.max(1, bw - (stack ? 0 : 1)).toFixed(1)}" height="${Math.abs(Y(a) - Y(b)).toFixed(1)}" fill="${ser(s, k)}"/>`); if (s.labels) tx(px + bw / 2, stack ? (Y(a) + Y(b)) / 2 + fs * .35 : Y(Math.max(0, v)) - 4, fmt(v), 'middle', stack && T.isDark(ser(s, k)) ? 'style="fill:#fff"' : ''); }));
      } else S.forEach((x, k) => { const P = cats.map((_, i) => [X(i), Y(x.values[i] || 0)]), c = ser(s, k), d = P.map(p => p.map(q => q.toFixed(1)).join(' ')).join('L');
        if (s.type === 'area') out.push(`<path d="M${P[0][0]} ${Y(0)}L${d}L${P[P.length - 1][0]} ${Y(0)}Z" fill="${c}" opacity=".55"/>`);
        if (!sc) out.push(`<path d="M${d}" fill="none" stroke="${c}" stroke-width="2.4" stroke-linejoin="round"/>`);
        if (s.type !== 'area') P.forEach(p => out.push(`<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${sc ? 4 : 3}" fill="${c}"/>`));
        if (s.labels) P.forEach((p, i) => tx(p[0], p[1] - 7, fmt(x.values[i] || 0))); });
      out.push(`<path d="M${L} ${Y(0)}H${R}" stroke="${ink}" opacity=".6"/>`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${E(font)}" role="img" aria-label="${E(s.title || 'Graphique')}">${o.bg ? `<rect width="${W}" height="${H}" fill="${o.bg}"/>` : ''}${out.join('')}</svg>`;
};

/* Partie chart XML (DrawingML) utilisable dans docx, xlsx et pptx. extRel : r:id d'un classeur incorporé, facultatif.
   Sans ref, les données sont écrites en littéral (c:strLit/c:numLit) ; avec ref (formule Excel), en référence + cache. */
const xml = (s, { extRel } = {}) => {
  const X = T.xesc, S = s.series || [], cats = s.cats?.length ? s.cats : (S[0]?.values || []).map((_, i) => i + 1), round = s.type === 'pie' || s.type === 'donut', sc = s.type === 'scatter';
  const strP = a => `<c:ptCount val="${a.length}"/>` + a.map((v, i) => `<c:pt idx="${i}"><c:v>${X(v)}</c:v></c:pt>`).join(''), numP = a => `<c:formatCode>General</c:formatCode>` + strP(a.map(num));
  const str = (a, r) => r ? `<c:strRef><c:f>${X(r)}</c:f><c:strCache>${strP(a)}</c:strCache></c:strRef>` : `<c:strLit>${strP(a)}</c:strLit>`, nm = (a, r) => r ? `<c:numRef><c:f>${X(r)}</c:f><c:numCache>${numP(a)}</c:numCache></c:numRef>` : `<c:numLit>${numP(a)}</c:numLit>`;
  const fill = c => `<a:solidFill><a:srgbClr val="${T.hex(c)}"/></a:solidFill>`, rich = (t, sz, b) => `<c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${sz}" b="${b}"/></a:pPr><a:r><a:rPr lang="fr-FR" sz="${sz}" b="${b}"/><a:t>${X(t)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/>`;
  const dl = s.labels ? `<c:dLbls>${round ? '<c:numFmt formatCode="0%" sourceLinked="0"/>' : ''}<c:showLegendKey val="0"/><c:showVal val="${round ? 0 : 1}"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="${round ? 1 : 0}"/><c:showBubbleSize val="0"/></c:dLbls>` : '';
  const body = (round ? S.slice(0, 1) : S).map((x, i) => { const c = ser(s, i), vals = cats.map((_, k) => x.values[k] ?? 0), line = s.type === 'line';
    return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx>${x.nameRef ? str([x.name], x.nameRef) : `<c:v>${X(x.name)}</c:v>`}</c:tx>` +
      `<c:spPr>${line ? `<a:ln w="28575" cap="rnd">${fill(c)}<a:round/></a:ln>` : sc ? '<a:ln w="19050"><a:noFill/></a:ln>' : round ? '' : fill(c)}</c:spPr>` + (s.type === 'col' || s.type === 'bar' || s.type === 'stack' ? '<c:invertIfNegative val="0"/>' : '') +
      (line || sc ? `<c:marker><c:symbol val="circle"/><c:size val="6"/><c:spPr>${fill(c)}<a:ln>${fill(c)}</a:ln></c:spPr></c:marker>` : '') + (round ? cats.map((_, k) => `<c:dPt><c:idx val="${k}"/><c:bubble3D val="0"/><c:spPr>${fill(pt(s, k))}<a:ln w="19050">${fill('#FFFFFF')}</a:ln></c:spPr></c:dPt>`).join('') : '') + dl +
      (sc ? `<c:xVal>${nm(cats.map((v, k) => { const q = parseFloat(String(v).replace(',', '.')); return isFinite(q) ? q : k + 1; }), s.catRef)}</c:xVal><c:yVal>${nm(vals, x.ref)}</c:yVal><c:smooth val="0"/>` : `<c:cat>${str(cats, s.catRef)}</c:cat><c:val>${nm(vals, x.ref)}</c:val>${line ? '<c:smooth val="0"/>' : ''}`) + '</c:ser>'; }).join('');
  const ax = '<c:axId val="111111111"/><c:axId val="222222222"/>', k = s.type, plot =
    k === 'pie' ? `<c:pieChart><c:varyColors val="1"/>${body}<c:firstSliceAng val="0"/></c:pieChart>` : k === 'donut' ? `<c:doughnutChart><c:varyColors val="1"/>${body}<c:firstSliceAng val="0"/><c:holeSize val="58"/></c:doughnutChart>` :
    k === 'line' ? `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${body}<c:marker val="1"/>${ax}</c:lineChart>` : k === 'area' ? `<c:areaChart><c:grouping val="standard"/><c:varyColors val="0"/>${body}${ax}</c:areaChart>` :
    sc ? `<c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/>${body}${ax}</c:scatterChart>` : `<c:barChart><c:barDir val="${k === 'bar' ? 'bar' : 'col'}"/><c:grouping val="${k === 'stack' ? 'stacked' : 'clustered'}"/><c:varyColors val="0"/>${body}<c:gapWidth val="60"/>${k === 'stack' ? '<c:overlap val="100"/>' : ''}${ax}</c:barChart>`;
  const ln = '<c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="B8C0BD"/></a:solidFill></a:ln></c:spPr>', gl = '<c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="DDE2E0"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>', hb = k === 'bar', tt = t => t ? `<c:title>${rich(t, 1000, 0)}</c:title>` : '';
  const xa = `<c:scaling><c:orientation val="${hb ? 'maxMin' : 'minMax'}"/></c:scaling><c:delete val="0"/><c:axPos val="${hb ? 'l' : 'b'}"/>${tt(hb ? s.yTitle : s.xTitle)}<c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/>${ln}<c:crossAx val="222222222"/><c:crosses val="autoZero"/>`;
  const axes = round ? '' : (sc ? `<c:valAx><c:axId val="111111111"/>${xa}<c:crossBetween val="midCat"/></c:valAx>` : `<c:catAx><c:axId val="111111111"/>${xa}<c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>`) +
    `<c:valAx><c:axId val="222222222"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${hb ? 'b' : 'l'}"/>${gl}${tt(hb ? s.xTitle : s.yTitle)}<c:numFmt formatCode="#,##0.##" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="111111111"/><c:crosses val="${hb ? 'max' : 'autoZero'}"/><c:crossBetween val="${sc ? 'midCat' : 'between'}"/></c:valAx>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:roundedCorners val="0"/><c:chart>${s.title ? `<c:title>${rich(s.title, 1400, 1)}</c:title>` : ''}<c:autoTitleDeleted val="${s.title ? 0 : 1}"/><c:plotArea><c:layout/>${plot}${axes}</c:plotArea>${s.legend !== false ? '<c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>' : ''}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>${extRel ? `<c:externalData r:id="${extRel}"><c:autoUpdate val="0"/></c:externalData>` : ''}</c:chartSpace>`;
};

/* Lecture d'une partie chart XML -> spec */
const parse = str => {
  const d = T.xml(str), N = 'http://schemas.openxmlformats.org/drawingml/2006/chart', q = (e, n) => [...e.getElementsByTagNameNS(N, n)], one = (e, n) => q(e, n)[0], val = (e, n) => one(e, n)?.getAttribute('val');
  const plot = [['pieChart', 'pie'], ['doughnutChart', 'donut'], ['lineChart', 'line'], ['areaChart', 'area'], ['scatterChart', 'scatter'], ['barChart', 'col'], ['pie3DChart', 'pie'], ['bar3DChart', 'col'], ['line3DChart', 'line'], ['area3DChart', 'area']].map(([n, t]) => [one(d, n), t]).find(x => x[0]);
  if (!plot) return null; let [p, type] = plot; if (type === 'col') type = val(p, 'barDir') === 'bar' ? 'bar' : /tacked/.test(val(p, 'grouping') || '') ? 'stack' : 'col';
  const pts = e => { if (!e) return []; const a = []; q(e, 'pt').forEach(x => a[+x.getAttribute('idx')] = one(x, 'v')?.textContent ?? ''); return Array.from(a, x => x ?? ''); }, f = e => e && one(e, 'f')?.textContent;
  const series = q(p, 'ser').map((s, i) => { const v = one(s, 'val') || one(s, 'yVal'), t = one(s, 'tx'), sp = one(s, 'spPr'), c = type === 'pie' || type === 'donut' ? null : sp?.getElementsByTagName('a:srgbClr')[0]?.getAttribute('val'); return { name: pts(t)[0] ?? one(t || s, 'v')?.textContent ?? 'Série ' + (i + 1), values: pts(v).map(num), ...(c ? { color: '#' + c } : {}), ...(f(v) ? { ref: f(v) } : {}), ...(t && f(t) ? { nameRef: f(t) } : {}) }; });
  const s0 = q(p, 'ser')[0], cat = s0 && (one(s0, 'cat') || one(s0, 'xVal')), ch = one(d, 'chart'), ti = [...(ch?.children || [])].find(e => e.localName === 'title');
  return { type, title: ti ? [...ti.getElementsByTagName('a:t')].map(e => e.textContent).join('') : '', cats: pts(cat), ...(f(cat) ? { catRef: f(cat) } : {}), series, legend: !!one(d, 'legend'), labels: q(p, 'showVal').concat(q(p, 'showPercent')).some(e => e.getAttribute('val') === '1') };
};

const sample = (type = 'col') => ({ type, title: 'Titre du graphique', cats: ['T1', 'T2', 'T3', 'T4'], series: type === 'pie' || type === 'donut' ? [{ name: 'Répartition', values: [42, 27, 19, 12] }] : [{ name: 'Série 1', values: [42, 55, 61, 73] }, { name: 'Série 2', values: [30, 38, 35, 49] }], legend: true, labels: type === 'pie' || type === 'donut', xTitle: '', yTitle: '' });

/* Éditeur commun. opts.dataLocked : données liées à une feuille (non modifiables ici). Renvoie Promise<spec|null> */
const edit = (spec, opts = {}) => new Promise(res => {
  const s = T.clone(spec); let out = null;
  const prev = T.el('div', { style: { background: '#fff', borderRadius: '8px', border: '1px solid var(--line)', overflow: 'hidden' } }), draw = () => { prev.innerHTML = svg(s, { w: 520, h: 290 }); prev.firstChild.style.cssText = 'width:100%;height:auto;display:block'; };
  const types = T.el('div', { class: 'row', style: { flexWrap: 'wrap', marginBottom: '12px' } }), rt = () => { types.replaceChildren(...TYPES.map(t => T.el('button', { type: 'button', class: 'c', title: t.name, 'aria-pressed': String(s.type === t.id), html: T.icon(t.icon) + t.name, onclick: () => { s.type = t.id; rt(); draw(); } }))); };
  const inp = (l, k) => T.el('label', { class: 'f' }, l, T.el('input', { class: 'in', value: s[k] || '', oninput: e => { s[k] = e.target.value; draw(); } })), chk = (l, k, d) => T.el('label', { class: 'f chk' }, T.el('input', { type: 'checkbox', checked: s[k] ?? d, onchange: e => { s[k] = e.target.checked; draw(); } }), l);
  const tb = T.el('table', { class: 'cdata' }), cell = (v, f) => T.el('td', {}, T.el('input', { value: String(v ?? ''), 'data-noenter': '1', oninput: e => { f(e.target.value); draw(); } }));
  const rtab = () => { tb.replaceChildren(T.el('tr', {}, T.el('td'), s.series.map(x => cell(x.name, v => x.name = v))), ...s.cats.map((c, i) => T.el('tr', {}, cell(c, v => s.cats[i] = v), s.series.map(x => cell(x.values[i], v => x.values[i] = num(v)))))); };
  const b = (l, f) => T.el('button', { type: 'button', class: 'c', text: l, onclick: () => { f(); rtab(); draw(); } });
  const data = opts.dataLocked ? T.el('p', { class: 'note', text: 'Les données viennent de la feuille de calcul : modifiez les cellules pour mettre le graphique à jour.' }) : T.el('div', {}, T.el('div', { class: 'scroll', style: { maxHeight: '220px' } }, tb), T.el('div', { class: 'row', style: { flexWrap: 'wrap', marginTop: '6px' } }, b('Ajouter une ligne', () => { s.cats.push('Nouvelle'); s.series.forEach(x => x.values.push(0)); }), b('Retirer une ligne', () => { if (s.cats.length > 1) { s.cats.pop(); s.series.forEach(x => x.values.length = s.cats.length); } }), b('Ajouter une série', () => s.series.push({ name: 'Série ' + (s.series.length + 1), values: s.cats.map(() => 0) })), b('Retirer une série', () => s.series.length > 1 && s.series.pop())));
  rt(); if (!opts.dataLocked) rtab(); draw();
  T.dialog({ title: opts.title || 'Graphique', width: 940, onclose: () => res(out), body: T.el('div', {}, types, T.el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))', gap: '20px' } }, T.el('div', {}, prev, T.el('div', { class: 'row', style: { gap: '18px', marginTop: '10px' } }, chk('Légende', 'legend', true), chk('Étiquettes de données', 'labels', false))), T.el('div', {}, inp('Titre', 'title'), T.el('div', { class: 'g2' }, inp('Titre axe horizontal', 'xTitle'), inp('Titre axe vertical', 'yTitle')), data))), actions: [{ label: 'Annuler' }, { label: opts.ok || 'Appliquer', primary: true, run: () => { out = s; } }] });
});
T.chart = { types: TYPES, svg, xml, parse, sample, edit, num, fmt };
}
