/* Bureautique - châssis : barre, outils, accueil, enregistrement, échanges. Un seul outil en mémoire à la fois. */
{
const $ = id => document.getElementById(id), META = {
  texte: { name: 'Texte', icon: 'file-text', ext: 'docx', desc: 'Lettres, rapports et comptes rendus.', accept: '.docx,.html,.htm,.txt,.md', neuf: 'Document vierge' },
  calcul: { name: 'Calcul', icon: 'table-2', ext: 'xlsx', desc: 'Budgets, listes, formules et graphiques.', accept: '.xlsx,.csv,.tsv', neuf: 'Classeur vierge' },
  diapo: { name: 'Diapo', icon: 'presentation', ext: 'pptx', desc: 'Présentations, images et projection.', accept: '.pptx', neuf: 'Présentation vierge' },
  pdf: { name: 'PDF', icon: 'file-type', ext: 'pdf', desc: 'Lire, annoter, remplir et assembler.', accept: '.pdf', neuf: 'PDF vierge' },
};
/* Modèles listés ici pour que l'accueil s'affiche sans charger les outils ; chaque id est traité par app.newDoc(id). */
const TPL = {
  texte: [['lettre', 'Lettre'], ['rapport', 'Rapport'], ['cr', 'Compte rendu de réunion'], ['cv', 'CV'], ['facture', 'Facture']],
  calcul: [['budget', 'Budget mensuel'], ['suivi', 'Suivi de dépenses'], ['devis', 'Devis'], ['planning', 'Planning'], ['notes', 'Relevé de notes']],
  diapo: [['projet', 'Point de projet'], ['cours', 'Cours'], ['pitch', 'Pitch'], ['bilan', 'Bilan chiffré'], ['photos', 'Album photo']],
  pdf: [['fusion', 'Fusionner des PDF'], ['scan', 'Numériser un document', 'Numérisation'], ['images', 'Images en PDF'], ['extraire', 'Extraire des pages'], ['remplir', 'Remplir un formulaire'], ['signer', 'Signer un document']],
};
const S = T.shell = { app: null, doc: null, tab: null, dirty: false, META, TPL };
const A = () => T.apps[S.app];
T.libs = id => Promise.all(['js/charts.js', 'js/shapes.js', 'css/' + id + '.css', 'js/' + id + '.js'].map(T.load));
T.register = a => { T.apps[a.id] = a; };

/* ----- Chargement / déchargement d'un outil ----- */
const start = async (id, doc) => {
  await leave();
  document.documentElement.dataset.app = id;
  try { await T.libs(id); } catch (e) { T.toast(e.message, true); return home(); }
  S.app = id; S.doc = doc; S.tab = null; S.dirty = false;
  $('home').hidden = true; $('home').textContent = '';
  const a = A(), root = T.el('div', { class: 'app ' + id });
  $('stage').replaceChildren(root); a.root = root; a.mount(root); buildBar();
  try { a.load(doc.data); } catch (e) { console.error(e); T.toast("Ce document n'a pas pu être ouvert.", true); S.dirty = false; return home(); }
  doc.data = null; /* une seule copie en mémoire : celle de l'outil */
  T.refresh(); if (T.m && id === 'texte') a.fit?.(); if (!T.tc) a.focus?.(); hist(); try { localStorage.trameLast = doc.id; } catch { }
};
const leave = async () => { if (!S.app) return; await flush(); T.closePops(); T.pane(null); const a = A(); a.unmount?.(); a.root = null; $('stage').textContent = $('tools').textContent = $('status').textContent = ''; S.app = null; S.doc = null; };
T.newDoc = async (id, tpl) => { await leave(); document.documentElement.dataset.app = id; await T.libs(id).catch(() => { }); if (!T.apps[id]) return T.toast('Outil introuvable : ' + id, true); const m = TPL[id].find(x => x[0] === tpl) || [], t = m[2] || m[1]; await start(id, { id: T.uid(), app: id, name: t || 'Sans titre', data: T.apps[id].newDoc(tpl || null) }); };
T.openDoc = async id => { const d = await T.store.get(id); if (!d) { T.toast('Ce document est introuvable.', true); return home(); } await start(d.app, d); };
T.openFile = async file => {
  if (!file) return; if (/^image\//.test(file.type)) return T.scan([file]); const ext = (file.name.split('.').pop() || '').toLowerCase(), id = Object.keys(META).find(k => META[k].accept.split(',').includes('.' + ext));
  if (!id) return T.toast('Format non pris en charge : .' + ext + '. Formats lus : docx, html, txt, md, xlsx, csv, tsv, pptx, pdf.', true);
  T.toast('Ouverture de ' + file.name + '…'); await new Promise(r => requestAnimationFrame(() => setTimeout(r))); const wait = $('toasts').lastChild;
  try { await T.libs(id); const data = await T.apps[id].importFile(file, ext); await start(id, { id: T.uid(), app: id, name: file.name.replace(/\.[^.]+$/, ''), data }); S.dirty = true; save(); wait.remove(); }
  catch (e) { console.error(e); wait.remove(); T.toast("Ce fichier n'a pas pu être lu. Il est peut-être endommagé ou protégé par un mot de passe.", true); }
};
/* Numérisation : photo ou image -> page redressée. Sans document PDF ouvert, un nouveau est créé pour recevoir les pages. */
T.scan = async files => { try { await T.load('js/scan.js'); } catch (e) { return T.toast(e.message, true); } await T.scanner.open({ files, done: async pages => { if (S.app !== 'pdf') await T.newDoc('pdf', null); if (!S.dirty && S.doc.name === 'Sans titre') { S.doc.name = 'Numérisation'; $('docname').value = 'Numérisation'; document.title = 'Numérisation - Bureautique'; } await A().addScans(pages); } }); };
T.pickOpen = async id => T.openFile(await T.pickFile(id ? META[id].accept : Object.values(META).map(m => m.accept).join()));

/* ----- Copie de travail automatique (navigateur) ----- */
const flush = async () => { save.cancel(); if (!S.dirty || !S.app) return; S.dirty = false; const d = S.doc; try { await T.store.put({ id: d.id, app: d.app, name: d.name, updated: Date.now(), data: A().serialize() }); state(T.store.volatile ? 'Copie auto. indisponible' : 'Copie auto. à jour'); } catch (e) { console.error(e); state('Copie auto. impossible'); } };
const save = T.debounce(() => (window.requestIdleCallback || setTimeout)(flush), 2500);
/* À appeler après chaque modification du document. */
T.changed = () => { if (!S.app) return; if (!S.dirty) { S.dirty = true; state('Modifié'); } S.doc.saved = false; save(); T.refresh(); };
const state = t => { const e = $('st'); if (e) e.textContent = t; };
document.addEventListener('visibilitychange', () => document.hidden && flush());
addEventListener('beforeunload', e => { if (S.dirty) { flush(); e.preventDefault(); e.returnValue = ''; } });

/* ----- Enregistrer un fichier ----- */
T.exportDoc = async (ext, as) => {
  const a = A(), d = S.doc, f = a.formats.find(x => x.ext === ext) || a.formats[0], name = T.safeName(d.name) + '.' + f.ext; let h = !as && d.handles?.[f.ext];
  try {
    if (!h && window.showSaveFilePicker) { try { h = await showSaveFilePicker({ suggestedName: name, types: [{ description: f.label, accept: { [f.mime]: ['.' + f.ext] } }] }); } catch (e) { if (e.name === 'AbortError') return; h = null; } }
    state('Enregistrement…'); await T.pause();
    const blob = await a.exportAs(f.ext);
    if (!blob) return state('');
    if (h) { const w = await h.createWritable(); await w.write(blob); await w.close(); (d.handles ||= {})[f.ext] = h; if (h.name && d.name === 'Sans titre') { d.name = h.name.replace(/\.[^.]+$/, ''); $('docname').value = d.name; } } else T.download(new Blob([blob], { type: f.mime }), name);
    d.saved = true; state('Enregistré en .' + f.ext); T.toast((h?.name || name) + (h ? ' enregistré' : ' envoyé dans les téléchargements'), false, T.tc && T.canShareFiles ? { label: 'Partager', run: () => sendFile(blob, name, f.mime) } : null); flush();
  } catch (e) { console.error(e); state(''); T.toast("L'enregistrement en ." + f.ext + ' a échoué : ' + e.message, true); }
};

/* ----- Partager vers une autre application ----- */
const sendFile = async (blob, name, mime, again) => {
  const r = await T.shareFile(blob, name, mime); if (r === 'ok' || r === 'annule') return; const ko = blob.size > 1e6 ? (blob.size / 1048576).toFixed(1).replace('.', ',') + ' Mo' : Math.ceil(blob.size / 1024) + ' Ko';
  if (r === 'attente' && !again) return T.dialog({ title: 'Fichier prêt', width: 360, body: T.el('p', { text: name + ' (' + ko + ')' }), actions: [{ label: 'Annuler' }, { label: 'Partager', primary: true, run: () => { sendFile(blob, name, mime, true); } }] });
  T.dialog({ title: 'Envoi direct impossible', width: 380, body: T.el('p', { text: "Ce navigateur n'accepte pas d'envoyer un fichier ." + name.split('.').pop() + " à une autre application. Téléchargez-le, puis joignez-le depuis votre messagerie (trombone > Fichiers > Téléchargements)." }), actions: [{ label: 'Annuler' }, { label: 'Télécharger', primary: true, run: () => T.download(new Blob([blob], { type: mime }), name) }] });
};
T.shareDoc = async ext => {
  const a = A(), f = a.formats.find(x => x.ext === ext) || a.formats[0], name = T.safeName(S.doc.name) + '.' + f.ext;
  try { state('Préparation…'); await T.pause(); const blob = await a.exportAs(f.ext); state(''); if (blob) await sendFile(blob, name, f.mime); flush(); }
  catch (e) { console.error(e); state(''); T.toast('Le partage a échoué : ' + e.message, true); }
};
const mayShare = () => T.canShareFiles || T.tc;

/* ----- Barre et outils ----- */
const fileMenu = b => { const a = A(); T.menu(b, [
  { label: 'Accueil et documents récents', icon: 'house', run: home },
  { label: 'Nouveau', icon: 'file-plus', items: [{ label: META[S.app].neuf, key: 'Alt+N', run: () => T.newDoc(S.app) }, '-', ...TPL[S.app].filter(x => x[0] !== 'scan').map(([id, n]) => ({ label: n, run: () => T.newDoc(S.app, id) })), '-', ...Object.keys(META).filter(k => k !== S.app).map(k => ({ label: META[k].neuf, icon: META[k].icon, run: () => T.newDoc(k) }))] },
  { label: 'Ouvrir…', icon: 'folder-open', key: 'Ctrl+O', run: () => T.pickOpen() }, '-',
  { label: 'Enregistrer en .' + a.formats[0].ext, icon: 'save', key: 'Ctrl+S', run: () => T.exportDoc() },
  { label: 'Enregistrer sous…', icon: 'download', items: a.formats.map(f => ({ label: f.label + ' (.' + f.ext + ')', run: () => T.exportDoc(f.ext, true) })) },
  mayShare() && { label: 'Partager…', icon: 'share-2', items: a.formats.map(f => ({ label: f.label + ' (.' + f.ext + ')', run: () => T.shareDoc(f.ext) })) },
  a.print && { label: 'Imprimer ou créer un PDF…', icon: 'printer', key: 'Ctrl+P', run: () => a.print() }, '-',
  ...(a.fileItems?.() || []),
  { label: 'Numériser un document…', icon: 'scan-line', run: () => T.scan() },
  T.tc || T.m ? { label: 'Chercher une commande…', icon: 'search', run: tell } : { label: 'Raccourcis clavier', icon: 'keyboard', key: 'F1', run: keys }], { title: 'Fichier' }); };
const buildBar = () => {
  const b = T.el('button', { type: 'button', id: 'file', 'aria-label': 'Fichier', html: T.icon('menu') + '<span>Fichier</span>', onclick: () => fileMenu(b) }), tabs = T.el('div', { class: 'tabs', role: 'tablist' });
  $('nav').replaceChildren(...T.m ? [tabs] : []); sig = '';
  $('bar').replaceChildren(b, ...T.m ? [] : [tabs],
    T.el('input', { id: 'docname', 'aria-label': 'Nom du document', value: S.doc.name, spellcheck: 'false', onchange: e => { S.doc.name = e.target.value.trim() || 'Sans titre'; e.target.value = S.doc.name; document.title = S.doc.name + ' - Bureautique'; S.dirty = true; save(); }, onkeydown: e => { if (e.key === 'Enter') { e.target.blur(); A().focus?.(); } } }),
    T.el('button', { type: 'button', id: 'undo', title: 'Annuler (Ctrl+Z)', 'aria-label': 'Annuler', html: T.icon('undo-2'), onmousedown: e => e.preventDefault(), onclick: () => A().undo() }),
    T.el('button', { type: 'button', id: 'redo', title: 'Rétablir (Ctrl+Y)', 'aria-label': 'Rétablir', html: T.icon('redo-2'), onmousedown: e => e.preventDefault(), onclick: () => A().redo() }),
    ...T.tc || T.m ? [] : [T.el('button', { type: 'button', title: 'Chercher une commande (Ctrl+K)', 'aria-label': 'Chercher une commande', html: T.icon('search'), onclick: tell })],
    ...T.tc ? [T.el('button', { type: 'button', id: 'share', title: 'Partager', 'aria-label': 'Partager', html: T.icon('share-2'), onclick: () => T.shareDoc() })] : [],
    T.el('button', { type: 'button', id: 'save', title: 'Enregistrer (Ctrl+S)', 'aria-label': 'Enregistrer en .' + A().formats[0].ext, html: T.icon('save') + (T.m ? '' : '.' + A().formats[0].ext), onclick: () => T.exportDoc() }));
  document.title = S.doc.name + ' - Bureautique';
  if (!$('status').firstChild) $('status').replaceChildren(T.el('div', { class: 'items' }), T.el('span', { id: 'st' }), T.el('button', { type: 'button', class: 'zb', 'aria-label': 'Zoom arrière', text: '-', onclick: () => zoom(-1) }), T.el('button', { type: 'button', id: 'zv', title: 'Zoom', onclick: e => T.menu(e.currentTarget, [50, 75, 90, 100, 125, 150, 200].map(z => ({ label: z + ' %', checked: Math.round(A().zoom * 100) === z, run: () => { A().setZoom(z / 100); T.refresh(); } })).concat(A().fit ? [{ label: 'Ajuster', run: () => { A().fit(); T.refresh(); } }] : [])) }), T.el('button', { type: 'button', class: 'zb', 'aria-label': 'Zoom avant', text: '+', onclick: () => zoom(1) }));
};
const zoom = d => { const l = [.25, .33, .5, .67, .75, .9, 1, 1.1, 1.25, 1.5, 1.75, 2, 3], z = A().zoom; A().setZoom(d > 0 ? l.find(x => x > z + .01) || 3 : [...l].reverse().find(x => x < z - .01) || .25); T.refresh(); };
/* Contrôles : {t:'btn'|'menu'|'split'|'select'|'num'|'color'|'panel', icon, label, text:true, tip, key, run, active, disabled, value, options, items, width, none, render, min, max, unit} */
let live = [];
const ctl = c => {
  const tip = (c.tip || c.label || '') + (c.key ? ' (' + T.keyLabel(c.key) + ')' : ''), inner = (c.icon ? T.icon(c.icon) : '') + (c.text || !c.icon ? `<span>${T.esc(c.label)}</span>` : ''), car = T.icon('chevron-down', 'car');
  const btn = (html, f, cls = '') => T.el('button', { type: 'button', class: 'c ' + cls, title: tip, 'aria-label': tip, 'data-l': String(c.label || c.tip || '').split(' : ')[0], html, onmousedown: e => e.preventDefault(), onclick: e => { const b = e.currentTarget; if (T.m && !c.t && b.closest('.sheet')) T.closePops(); f(b); } });
  const up = f => live.push(f), std = b => up(() => { if (c.active) b.setAttribute('aria-pressed', String(!!c.active())); if (c.disabled) b.disabled = !!c.disabled(); });
  if (c.t === 'menu') { const b = btn(inner + car, b => T.menu(b, c.items())); std(b); return b; }
  if (c.t === 'panel') { const b = btn(inner + car, b => T.popover(b, c.render(() => T.closePops()))); std(b); return b; }
  if (c.t === 'split') { const b = btn(inner, () => c.run()), m = btn(car, b => T.menu(b, c.items())); std(b); return T.el('span', { class: 'split' }, b, m); }
  if (c.t === 'color') { const b = btn(inner + car, b => T.popover(b, T.paletteEl({ value: c.value?.(), none: c.none, run: v => c.run(v) })), 'colr'); up(() => b.style.setProperty('--v', c.value?.() || 'transparent')); std(b); return b; }
  if (c.t === 'select') {
    const s = T.el('span'), b = T.el('button', { type: 'button', class: 'sel', title: tip, 'aria-label': tip, 'data-l': c.label || c.tip, style: { width: (c.width || 90) + 'px' }, onmousedown: e => e.preventDefault(), onclick: () => { const v = c.value(); T.menu(b, c.options().map(o => typeof o === 'object' ? { ...o, checked: o.value === v, run: () => c.run(o.value) } : { label: String(o), checked: o === v, run: () => c.run(o) })); requestAnimationFrame(() => document.querySelector('.pop .on')?.scrollIntoView({ block: 'nearest' })); } }, s);
    b.insertAdjacentHTML('beforeend', T.icon('chevron-down', 'car')); up(() => { const v = c.value(), o = c.options().find(o => (typeof o === 'object' ? o.value : o) === v); const t = o ? String(typeof o === 'object' ? o.label : o) : v == null ? '' : String(v); if (s.textContent !== t) s.textContent = t; if (c.disabled) b.disabled = !!c.disabled(); }); return b;
  }
  if (c.t === 'num') {
    const go = v => { v = parseFloat(String(v).replace(',', '.')); if (isFinite(v)) c.run(Math.min(c.max ?? 1e9, Math.max(c.min ?? -1e9, v))); };
    const i = T.el('input', { 'aria-label': tip, inputmode: 'decimal', onfocus: e => e.target.select(), onkeydown: e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); go(i.value); A().focus?.(); } else if (e.key === 'Escape') { T.refresh(); A().focus?.(); } else if (/^Arrow(Up|Down)$/.test(e.key)) { e.preventDefault(); const v = (parseFloat(i.value.replace(',', '.')) || 0) + (e.key === 'ArrowUp' ? 1 : -1) * (c.step || 1); i.value = v; } }, onchange: () => { if (document.activeElement !== i) go(i.value); } });
    const w = T.el('span', { class: 'sel', title: tip, 'data-l': c.label || c.tip, style: { width: (c.width || 54) + 'px' } }, i); if (c.options) w.append(T.el('button', { type: 'button', 'aria-label': tip + ' : liste', html: T.icon('chevron-down', 'car'), onmousedown: e => e.preventDefault(), onclick: () => T.menu(w, c.options().map(o => ({ label: String(o).replace('.', ',') + (c.unit || ''), checked: o === c.value(), run: () => c.run(o) }))) }));
    up(() => { if (document.activeElement !== i) { const v = c.value(); i.value = v == null ? '' : String(Math.round(v * 100) / 100).replace('.', ',') + (c.unit || ''); } }); return w;
  }
  const b = btn(inner, () => c.run()); std(b); return b;
};
/* app.ribbon = [{id,label,when?:()=>bool,groups:[{label,when?,controls:[...]}]}] */
let sig = '', shownTab = '';
const tabsOf = () => A().ribbon.filter(t => !t.when || t.when());
const drawTools = () => {
  live = []; const bar = $('tools'), tab = tabsOf().find(t => t.id === S.tab), late = g => T.m && /^(Presse-papiers|Navigation|Zoom|Outils)$/.test(g.label) ? 1 : 0, shown = tab.groups.filter(g => !g.when || g.when()).sort((a, b) => late(a) - late(b)) /* téléphone : les outils propres au document d'abord */, g = shown.map(g => T.el('div', { class: 'grp', 'data-l': g.label }, g.controls.map(ctl)));
  if (T.m) { /* téléphone : ligne défilante au doigt, et bouton « Tout » qui ouvre tous les outils de l'onglet, avec leur nom */
    const x = shownTab === S.app + S.tab ? bar.firstChild?.scrollLeft || 0 : 0, row = T.el('div', { class: 'trow' }, g), n = live.length; shownTab = S.app + S.tab;
    const b = T.el('button', { type: 'button', class: 'c more', title: 'Tous les outils', 'aria-label': 'Tous les outils', html: T.icon('layout-grid'), onmousedown: e => e.preventDefault(), onclick: () => { live.length = n; T.popover(b, T.el('div', { class: 'all' }, shown.map(g => T.el('div', { class: 'grp', 'data-l': g.label }, g.controls.map(ctl)))), { title: tab.label, onclose: () => { live.length = Math.min(live.length, n); } }); for (const f of live) f(); } });
    bar.replaceChildren(row, b); row.scrollLeft = x; return;
  }
  bar.replaceChildren(...g); const W = bar.clientWidth - 44; let w = 0, cut = g.length;
  if (bar.scrollWidth > bar.clientWidth) { const ws = g.map(x => x.offsetWidth); for (let i = 0; i < g.length; i++) { w += ws[i]; if (w > W) { cut = i; break; } } const rest = g.slice(cut); rest.forEach(x => x.remove()); const b = T.el('button', { type: 'button', class: 'c more', title: "Plus d'outils", 'aria-label': "Plus d'outils", html: T.icon('ellipsis'), onmousedown: e => e.preventDefault(), onclick: () => T.popover(b, T.el('div', {}, rest)) }); bar.append(b); }
};
let raf = 0;
/* Rafraîchit l'état des boutons (regroupé par image). À appeler aussi quand la sélection change. */
T.refresh = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); };
const draw = () => {
  const a = A(); if (!a || !a.root) return; const tabs = tabsOf();
  if (!tabs.some(t => t.id === S.tab)) S.tab = tabs[0].id;
  const k = S.app + S.doc.id + S.tab + tabs.map(t => t.id) + tabs.find(t => t.id === S.tab).groups.map(g => !g.when || g.when() ? 1 : 0) + innerWidth + T.m;
  if (k !== sig) { sig = k; const tb = document.querySelector('#suite .tabs'); tb.replaceChildren(...tabs.map(t => T.el('button', { type: 'button', role: 'tab', 'aria-selected': String(t.id === S.tab), text: t.label, onmousedown: e => e.preventDefault(), onclick: () => T.tab(t.id) }))); if (T.m) { const on = tb.querySelector('[aria-selected=true]'); tb.scrollLeft = on.offsetLeft - (tb.clientWidth - on.offsetWidth) / 2; } drawTools(); }
  for (const f of live) f();
  $('undo').disabled = !a.canUndo(); $('redo').disabled = !a.canRedo(); const z = Math.round(a.zoom * 100) + ' %'; if ($('zv').textContent !== z) $('zv').textContent = z;
};
T.tab = id => { S.tab = id; T.closePops(); T.refresh(); };
addEventListener('resize', T.debounce(() => T.refresh(), 150));
T.on('media', () => { if (!S.app) { if (!$('home').hidden) home(); return; } T.closePops(); buildBar(); A().resize?.(); T.refresh(); });
/* Barre d'état : tableau de textes ou {text,title,run} */
T.status = items => { const h = $('status').querySelector('.items'); if (!h) return; const k = items.map(i => i.text ?? i).join('|'); if (h.dataset.k === k) return; h.dataset.k = k; h.replaceChildren(...items.map(i => i.run ? T.el('button', { type: 'button', text: i.text, title: i.title, 'data-go': i.go ? '' : null, onclick: i.run }) : T.el('span', { text: i.text ?? i }))); };
/* Volet latéral commun : T.pane('Titre', élément, onclose) ; T.pane(null) ferme. T.paneTitle = titre ouvert ou null. */
let paneClose; T.paneTitle = null;
T.pane = (title, body, onclose) => { const p = $('pane'), was = T.paneTitle; const f = paneClose; paneClose = null; T.paneTitle = title || null; if (was) f?.(); p.replaceChildren(); p.hidden = !title; if (title) { paneClose = onclose; p.append(T.el('header', {}, T.el('span', { text: title }), T.el('button', { type: 'button', class: 'x', 'aria-label': 'Fermer le volet', html: T.icon('x'), onclick: () => { T.pane(null); A()?.focus?.(); } })), T.el('div', { class: 'body' }, body)); } if (!!was !== !!title && S.app) A().resize?.(); T.refresh(); };

/* ----- Échanges entre outils ----- */
/* payload : {kind:'table',rows:[[{text,v?,bold?,color?,bg?,align?}]]} | {kind:'chart',spec} | {kind:'image',src,w,h} | {kind:'text',text} | {kind:'outline',items:[{level,text}]} */
T.setClip = p => { T.clip = p; };
T.sendTo = async (id, payload) => { const last = (await T.store.list()).find(d => d.app === id), go = async fresh => { fresh ? await T.newDoc(id) : await T.openDoc(last.id); await A().receive(payload); T.toast('Contenu ajouté dans ' + META[id].name); }; if (!last) return go(true); T.dialog({ title: 'Envoyer vers ' + META[id].name, body: T.el('p', { text: 'Où ajouter ce contenu ?' }), actions: [{ label: 'Nouveau document', run: () => { go(true); } }, { label: 'Dans « ' + last.name.slice(0, 30) + ' »', primary: true, run: () => { go(false); } }] }); };

/* ----- Recherche de commande, aide ----- */
const tell = () => {
  if (!S.app) return; const all = []; for (const t of tabsOf()) for (const g of t.groups) if (!g.when || g.when()) for (const c of g.controls) { const w = t.label + ' > ' + (g.label || ''); if ((c.t === 'menu' || c.t === 'split')) c.items().forEach(i => i && i.label && (i.items ? i.items.forEach(j => j.label && all.push([i.label + ' : ' + j.label, w, j.run])) : all.push([(c.t === 'menu' ? (c.label || c.tip) + ' : ' : '') + i.label, w, i.run]))); if (c.run && (!c.t || c.t === 'btn' || c.t === 'split')) all.push([c.tip || c.label, w, c.run]); else if (c.t !== 'menu' && c.t !== 'split') all.push([c.tip || c.label, w, () => T.tab(t.id)]); }
  const n = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), list = T.el('div', { class: 'menu', style: { height: '260px', overflow: 'auto', marginTop: '6px' } }); let close;
  const go = r => { close(); setTimeout(() => { A().focus?.(); r(); }, 0); }, show = q => list.replaceChildren(...all.filter(x => n(q).split(/\s+/).every(w => n(x[0] + ' ' + x[1]).includes(w))).slice(0, 40).map(x => T.el('button', { type: 'button', onclick: () => go(x[2]) }, T.el('span', { text: x[0] }), T.el('kbd', { text: x[1] }))));
  const i = T.el('input', { class: 'in', placeholder: 'Par exemple : gras, tableau, exporter', oninput: () => show(i.value), onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); list.querySelector('button')?.click(); } } });
  close = T.dialog({ title: 'Chercher une commande', body: T.el('div', {}, i, list), actions: [] }); show('');
};
const keys = () => T.dialog({ title: 'Raccourcis clavier', width: 560, body: T.el('div', { style: { columns: '2', columnGap: '24px' } }, [['Ctrl+S', 'Enregistrer'], ['Ctrl+O', 'Ouvrir'], ['Ctrl+P', 'Imprimer'], ['Ctrl+Z', 'Annuler'], ['Ctrl+Y', 'Rétablir'], ['Ctrl+K', 'Chercher une commande'], ['Alt+N', 'Nouveau'], ...(A()?.shortcuts || []).map(s => [s.keys, s.label])].map(([k, l]) => T.el('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '10px', padding: '2px 0', breakInside: 'avoid' } }, T.el('span', { text: l }), T.el('b', { text: T.keyLabel(k) })))) });
/* Raccourcis : app.shortcuts=[{keys:'Ctrl+Maj+L',label,run,global?}] ; ignorés dans les champs du châssis. */
const combo = e => { const k = e.key === ' ' ? 'Espace' : e.key.length === 1 ? e.key.toUpperCase() : e.key; return (e.ctrlKey || e.metaKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey ? 'Maj+' : '') + k; };
document.addEventListener('keydown', e => {
  if (document.querySelector('.veil') || e.defaultPrevented) return; const k = combo(e), eat = f => { e.preventDefault(); f(); };
  if (k === 'Ctrl+O') return eat(() => T.pickOpen());
  if (!S.app) return; const a = A();
  if (k === 'Ctrl+S') return eat(() => T.exportDoc()); if (k === 'Ctrl+K') return eat(tell); if (k === 'F1') return eat(keys); if (k === 'Alt+N') return eat(() => T.newDoc(S.app));
  if (k === 'Ctrl+P' && a.print) return eat(() => a.print());
  if (e.target.closest('#bar,#tools,#nav,#pane,.pop') && e.target.matches('input,textarea,select')) return;
  if (k === 'Ctrl+Z') return eat(() => a.undo()); if (k === 'Ctrl+Y' || k === 'Ctrl+Maj+Z') return eat(() => a.redo());
  const s = (a.shortcuts || []).find(s => s.keys === k && s.run); if (s) eat(s.run);
});
addEventListener('dragover', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault(); });
addEventListener('drop', e => { const f = e.dataTransfer?.files?.[0]; if (!f || e.defaultPrevented) return; e.preventDefault(); if (/^image\//.test(f.type) && S.app && !T.scanner?.on) T.loadImage(f).then(i => A().receive({ kind: 'image', ...i })); else T.openFile(f); });

/* ----- Tactile : pincement et touche Retour ----- */
{
  /* Deux doigts : l'aperçu est agrandi par une transformation, le vrai zoom est appliqué une seule fois, au lâcher, autour du même point. */
  const st = $('stage'); let p = null;
  const mid = e => { const [a, b] = e.touches, r = st.getBoundingClientRect(); return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1, x: (a.clientX + b.clientX) / 2, y: Math.max(r.top + 1, (a.clientY + b.clientY) / 2) }; };
  st.addEventListener('touchstart', e => {
    if (!S.app || e.touches.length !== 2) return; const a = A(), el = a.root.querySelector('.pd-doc,.tx-sizer,.di-wr,.ca-cv'); if (!el || !el.offsetParent) return; a.abort?.();
    const m = mid(e), r = el.getBoundingClientRect(), pg = document.elementFromPoint(m.x, m.y)?.closest('.pd-page,.tx-paper,.di-wr'), q = pg?.getBoundingClientRect(); el.style.transformOrigin = (m.x - r.left) + 'px ' + (m.y - r.top) + 'px';
    p = { ...m, el, z: a.zoom, k: 1, mx: m.x, my: m.y, pg, fx: q && (m.x - q.left) / q.width, fy: q && (m.y - q.top) / q.height };
  }, { passive: true });
  st.addEventListener('touchmove', e => { if (!p || e.touches.length < 2) return; if (e.cancelable) e.preventDefault(); const m = mid(e); p.k = Math.max(.25 / p.z, Math.min(4 / p.z, m.d / p.d)); if (Math.abs(p.k - 1) < .03) p.k = 1; p.mx = m.x; p.my = m.y; p.el.style.transform = `translate(${m.x - p.x}px,${m.y - p.y}px) scale(${p.k})`; }, { passive: false });
  const end = e => {
    if (!p || e.touches.length > 1) return; const q = p; p = null; q.el.style.transform = q.el.style.transformOrigin = ''; if (!S.app || !q.el.isConnected) return; const a = A(); if (q.k !== 1) a.setZoom(q.z * q.k, true);
    if (q.pg?.isConnected) { const r = q.pg.getBoundingClientRect(), s = q.pg.closest('.pd-scroll,.tx-scroll,.di-c'); s.scrollLeft += r.left + q.fx * r.width - q.mx; s.scrollTop += r.top + q.fy * r.height - q.my; } T.refresh();
  };
  st.addEventListener('touchend', end); st.addEventListener('touchcancel', end);
}
/* La touche ou le geste Retour ferme d'abord ce qui est ouvert, puis revient à l'accueil, au lieu de quitter l'application. */
let skip = 0;
const hist = T.hist = () => { try { if (T.tc && !history.state?.doc) history.pushState({ doc: 1 }, ''); } catch { } }, unhist = T.unhist = () => { if (history.state?.doc) { skip++; history.back(); } };
addEventListener('popstate', () => { if (skip) { skip--; if (S.app || T.scanner?.on) hist(); return; } if (!T.tc) return; if (T.scanner?.back() || T.back()) return hist(); if (!S.app) return; if (T.paneTitle) { T.pane(null); return hist(); } home(); });

/* ----- Accueil ----- */
const when = t => { const d = new Date(t), n = new Date(); return d.toDateString() === n.toDateString() ? d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('fr-FR'); };
const home = T.home = async () => {
  await leave(); delete document.documentElement.dataset.app; document.title = 'Bureautique'; $('bar').textContent = $('nav').textContent = ''; const h = $('home'), docs = await T.store.list(); unhist();
  const tpls = (id, b) => T.menu(b, TPL[id].map(([t, n]) => ({ label: n, run: () => t === 'scan' ? T.scan() : T.newDoc(id, t) })), { title: 'Modèles ' + META[id].name });
  h.replaceChildren(T.el('div', { class: 'quick' }, T.el('h1', { text: 'Bureautique' }), T.el('div', {}, T.el('button', { type: 'button', class: 'btn pri', html: T.icon('scan-line') + 'Numériser', onclick: () => T.scan() }), T.el('button', { type: 'button', class: 'btn', html: T.icon('folder-open') + 'Ouvrir un fichier', onclick: () => T.pickOpen() }))),
    T.el('div', { class: 'top' }, Object.entries(META).map(([id, m]) => T.el('div', { 'data-app': id }, T.el('h2', { text: m.name }), T.el('p', { text: m.desc }), T.el('button', { type: 'button', class: 'btn', 'data-new': id, text: 'Nouveau', onclick: () => T.newDoc(id) }), T.el('button', { type: 'button', class: 'btn alt', text: 'Ouvrir', onclick: () => T.pickOpen(id) }), T.el('button', { type: 'button', class: 'btn alt mod', text: 'Modèles', onclick: e => tpls(id, e.currentTarget) })))),
    T.el('div', { class: 'cols' }, Object.keys(META).map(id => T.el('ul', { 'data-app': id }, TPL[id].map(([t, n]) => T.el('li', {}, T.el('button', { type: 'button', text: n, onclick: () => t === 'scan' ? T.scan() : T.newDoc(id, t) })))))),
    T.el('h3', { text: docs.length ? 'Documents récents' : 'Aucun document récent' }), T.el('div', { class: 'recs' }, docs.slice(0, 40).map(d => { const r = T.el('div', { class: 'rec', 'data-app': d.app }, T.el('button', { type: 'button', html: T.icon(META[d.app].icon), onclick: () => T.openDoc(d.id) }, T.el('b', { text: d.name }), T.el('time', { text: when(d.updated) })), T.el('button', { type: 'button', class: 'x', title: 'Supprimer', 'aria-label': 'Supprimer ' + d.name, html: T.icon('trash-2'), onclick: async () => { if (await T.confirm('Supprimer ce document ?', '« ' + d.name + ' » sera retiré de ce navigateur. Les fichiers déjà enregistrés sur le disque ne changent pas.', 'Supprimer')) { await T.store.del(d.id); r.remove(); } } })); return r; }), T.el('p', { class: 'note', text: T.store.volatile ? "Ce navigateur bloque la copie automatique : enregistrez vos fichiers avant de fermer." : 'Une copie de travail reste dans ce navigateur. Enregistrez vos fichiers pour les garder ou les partager.' })));
  h.hidden = false;
};
/* PWA : hors ligne en https, et ouverture d'un fichier par double-clic quand l'application est installée. */
if (/^https?:$/.test(location.protocol) && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.warn(e));
const ready = home();
if (window.launchQueue) launchQueue.setConsumer(async p => { const h = p.files?.[0]; if (!h) return; await ready; const f = await h.getFile(); await T.openFile(f); if (S.doc && S.app) (S.doc.handles ||= {})[A().formats[0].ext] = f.name.toLowerCase().endsWith('.' + A().formats[0].ext) ? h : undefined; });
}
