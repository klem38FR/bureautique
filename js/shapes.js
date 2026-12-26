/* Bureautique - formes partagées. id = géométrie prédéfinie OOXML (a:prstGeom prst). path(w,h) -> attribut d d'un <path>. open = trait seul. */
{
const poly = pts => (w, h) => 'M' + pts.map(([x, y]) => `${+(x * w).toFixed(2)} ${+(y * h).toFixed(2)}`).join('L') + 'Z';
const star = (n, r) => { const p = []; for (let i = 0; i < n * 2; i++) { const a = -Math.PI / 2 + i * Math.PI / n, k = i % 2 ? r : 1; p.push([.5 + .5 * k * Math.cos(a), .5 + .5 * k * Math.sin(a)]); } return poly(p); };
const reg = (n, o = -Math.PI / 2) => poly(Array.from({ length: n }, (_, i) => [.5 + .5 * Math.cos(o + i * 2 * Math.PI / n), .5 + .5 * Math.sin(o + i * 2 * Math.PI / n)]));
const rr = (w, h, r) => `M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`;
const S = [
  ['line', 'Trait', 'Lignes', (w, h) => `M0 0L${w} ${h}`, 1],
  ['rect', 'Rectangle', 'Rectangles', (w, h) => `M0 0H${w}V${h}H0Z`],
  ['roundRect', 'Rectangle arrondi', 'Rectangles', (w, h) => rr(w, h, Math.min(w, h) * .16667)],
  ['snip1Rect', 'Coin coupé', 'Rectangles', (w, h) => { const s = Math.min(w, h) * .16667; return `M0 0H${w - s}L${w} ${s}V${h}H0Z`; }],
  ['ellipse', 'Ellipse', 'Formes', (w, h) => `M0 ${h / 2}A${w / 2} ${h / 2} 0 1 1 ${w} ${h / 2}A${w / 2} ${h / 2} 0 1 1 0 ${h / 2}Z`],
  ['triangle', 'Triangle', 'Formes', poly([[.5, 0], [1, 1], [0, 1]])],
  ['rtTriangle', 'Triangle rectangle', 'Formes', poly([[0, 0], [1, 1], [0, 1]])],
  ['diamond', 'Losange', 'Formes', poly([[.5, 0], [1, .5], [.5, 1], [0, .5]])],
  ['parallelogram', 'Parallélogramme', 'Formes', (w, h) => { const s = Math.min(w, h) * .25; return `M${s} 0H${w}L${w - s} ${h}H0Z`; }],
  ['trapezoid', 'Trapèze', 'Formes', (w, h) => { const s = Math.min(w, h) * .25; return `M${s} 0H${w - s}L${w} ${h}H0Z`; }],
  ['pentagon', 'Pentagone', 'Formes', poly([[.5, 0], [1, .382], [.809, 1], [.191, 1], [0, .382]])],
  ['hexagon', 'Hexagone', 'Formes', (w, h) => { const s = Math.min(w, h) * .25; return `M${s} 0H${w - s}L${w} ${h / 2}L${w - s} ${h}H${s}L0 ${h / 2}Z`; }],
  ['octagon', 'Octogone', 'Formes', (w, h) => { const s = Math.min(w, h) * .29289; return `M${s} 0H${w - s}L${w} ${s}V${h - s}L${w - s} ${h}H${s}L0 ${h - s}V${s}Z`; }],
  ['donut', 'Anneau', 'Formes', (w, h) => { const t = Math.min(w, h) * .25, a = w / 2 - t, b = h / 2 - t; return `M0 ${h / 2}A${w / 2} ${h / 2} 0 1 1 ${w} ${h / 2}A${w / 2} ${h / 2} 0 1 1 0 ${h / 2}ZM${t} ${h / 2}A${a} ${b} 0 1 0 ${w - t} ${h / 2}A${a} ${b} 0 1 0 ${t} ${h / 2}Z`; }],
  ['plus', 'Croix', 'Formes', (w, h) => { const s = Math.min(w, h) * .25; return `M${s} 0H${w - s}V${s}H${w}V${h - s}H${w - s}V${h}H${s}V${h - s}H0V${s}H${s}Z`; }],
  ['heart', 'Coeur', 'Formes', (w, h) => `M${w / 2} ${h / 4}C${w * .708} ${-h / 3} ${w * 1.52} ${h / 4} ${w / 2} ${h}C${-w * .52} ${h / 4} ${w * .292} ${-h / 3} ${w / 2} ${h / 4}Z`],
  ['cloud', 'Nuage', 'Formes', (w, h) => `M${w * .22} ${h * .92}C${-w * .04} ${h * .95} ${-w * .04} ${h * .5} ${w * .12} ${h * .48}C${w * .08} ${h * .14} ${w * .32} ${h * .08} ${w * .4} ${h * .2}C${w * .5} ${-h * .06} ${w * .78} ${-h * .02} ${w * .78} ${h * .24}C${w * .98} ${h * .22} ${w * 1.02} ${h * .5} ${w * .92} ${h * .58}C${w * 1.02} ${h * .8} ${w * .9} ${h * .98} ${w * .74} ${h * .92}C${w * .62} ${h * 1.03} ${w * .36} ${h * 1.03} ${w * .22} ${h * .92}Z`],
  ['star5', 'Étoile à 5 branches', 'Étoiles', star(5, .382)], ['star6', 'Étoile à 6 branches', 'Étoiles', star(6, .577)], ['star8', 'Étoile à 8 branches', 'Étoiles', star(8, .75)],
  ['rightArrow', 'Flèche droite', 'Flèches', (w, h) => { const t = Math.min(w, h) * .5; return `M0 ${h * .25}H${w - t}V0L${w} ${h / 2}L${w - t} ${h}V${h * .75}H0Z`; }],
  ['leftArrow', 'Flèche gauche', 'Flèches', (w, h) => { const t = Math.min(w, h) * .5; return `M${w} ${h * .25}H${t}V0L0 ${h / 2}L${t} ${h}V${h * .75}H${w}Z`; }],
  ['upArrow', 'Flèche haut', 'Flèches', (w, h) => { const t = Math.min(w, h) * .5; return `M${w * .25} ${h}V${t}H0L${w / 2} 0L${w} ${t}H${w * .75}V${h}Z`; }],
  ['downArrow', 'Flèche bas', 'Flèches', (w, h) => { const t = Math.min(w, h) * .5; return `M${w * .25} 0V${h - t}H0L${w / 2} ${h}L${w} ${h - t}H${w * .75}V0Z`; }],
  ['leftRightArrow', 'Double flèche', 'Flèches', (w, h) => { const t = Math.min(w / 2, Math.min(w, h) * .5); return `M0 ${h / 2}L${t} 0V${h * .25}H${w - t}V0L${w} ${h / 2}L${w - t} ${h}V${h * .75}H${t}V${h}Z`; }],
  ['homePlate', 'Étiquette', 'Flèches', (w, h) => { const t = Math.min(w, h) * .5; return `M0 0H${w - t}L${w} ${h / 2}L${w - t} ${h}H0Z`; }],
  ['chevron', 'Chevron', 'Flèches', (w, h) => { const t = Math.min(w, h) * .5; return `M0 0H${w - t}L${w} ${h / 2}L${w - t} ${h}H0L${t} ${h / 2}Z`; }],
  ['wedgeRectCallout', 'Bulle rectangulaire', 'Bulles', (w, h) => `M0 0H${w}V${h}H${w * .41667}L${w * .29167} ${h * 1.125}L${w * .16667} ${h}H0Z`],
  ['wedgeEllipseCallout', 'Bulle ronde', 'Bulles', (w, h) => `M${w * .2} ${h * .9}L${w * .29} ${h * 1.125}L${w * .39} ${h * .985}A${w / 2} ${h / 2} 0 1 0 ${w * .2} ${h * .9}Z`],
  ['flowChartTerminator', 'Début / fin', 'Organigramme', (w, h) => rr(w, h, Math.min(w, h) / 2)],
  ['flowChartInputOutput', 'Données', 'Organigramme', poly([[.2, 0], [1, 0], [.8, 1], [0, 1]])],
  ['flowChartDocument', 'Document', 'Organigramme', (w, h) => `M0 0H${w}V${h * .8}C${w / 2} ${h * .8} ${w / 2} ${h * 1.13} 0 ${h * .93}Z`],
  ['can', 'Cylindre', 'Organigramme', (w, h) => { const r = Math.min(w, h) * .125; return `M0 ${r}A${w / 2} ${r} 0 0 1 ${w} ${r}V${h - r}A${w / 2} ${r} 0 0 1 0 ${h - r}ZM0 ${r}A${w / 2} ${r} 0 0 0 ${w} ${r}`; }],
].map(([id, name, cat, path, open]) => ({ id, name, cat, path, open: !!open }));
T.shapes = S;
T.shape = id => S.find(s => s.id === id) || S[1];
/* SVG autonome d'une forme */
T.shapeSvg = (id, w, h, { fill = '#3046C8', stroke = 'none', sw = 1.5, dash } = {}) => { const s = T.shape(id); return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" overflow="visible"><path d="${s.path(w, h)}" fill="${s.open || !fill ? 'none' : fill}" fill-rule="evenodd" stroke="${stroke || 'none'}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ''}/></svg>`; };
/* Sélecteur commun (contenu de popover) */
T.shapesEl = run => { const box = T.el('div', { class: 'pal', style: { width: '300px' } }); for (const c of [...new Set(S.map(s => s.cat))]) { const g = T.el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(8,1fr)', gap: '2px' } }); S.filter(s => s.cat === c).forEach(s => g.append(T.el('button', { type: 'button', class: 'c icon', title: s.name, 'aria-label': s.name, html: T.shapeSvg(s.id, 20, 16, { fill: 'none', stroke: 'currentColor' }), onclick: () => { T.closePops(); run(s.id); } }))); box.append(T.el('h4', { text: c }), g); } return box; };
}
