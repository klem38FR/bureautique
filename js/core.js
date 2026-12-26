/* Bureautique - noyau : utilitaires, thèmes, stockage, menus, dialogues, fichiers. */
'use strict';
const T = window.T = { apps: {}, clip: null };

/* ---------- DOM ---------- */
T.esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
T.icon = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${window.T_ICONS[n] || ''}</svg>`;
/* el('div',{class,html,text,style,onclick,...}, ...enfants) */
T.el = (tag, a = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const k in a) {
    const v = a[k];
    if (v == null || v === false) continue;
    if (k === 'html') e.innerHTML = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k in e && typeof v !== 'string' && k !== 'style') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter(k => k != null && k !== false));
  return e;
};
T.uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
T.debounce = (f, ms) => { let t; const g = (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; g.cancel = () => clearTimeout(t); return g; };
T.clone = o => JSON.parse(JSON.stringify(o));
T.isMac = /Mac|iP(hone|ad)/.test(navigator.platform);
T.keyLabel = k => !k ? '' : T.isMac ? k.replace('Ctrl', '⌘').replace('Maj', '⇧').replace('Alt', '⌥').replace(/\+/g, '') : k;
const listeners = {};
T.on = (n, f) => (listeners[n] ||= []).push(f);
T.emit = (n, d) => (listeners[n] || []).forEach(f => f(d));
/* Affichage : T.m = téléphone (barre d'outils en bas, menus en feuilles), T.tc = écran tactile (cibles agrandies). Classes « m » et « tc » sur <html>. */
{
  const mqM = matchMedia('(max-width:700px)'), mqT = matchMedia('(pointer:coarse)'), H = document.documentElement.classList;
  const media = () => { const was = T.m; T.m = mqM.matches; T.tc = mqT.matches; H.toggle('m', T.m); H.toggle('tc', T.tc); if (was !== undefined) T.emit('media'); };
  media(); for (const q of [mqM, mqT]) q.addEventListener('change', media);
  /* Clavier virtuel : quand il recouvre la page sans la réduire (iPhone), on réduit nous-mêmes la hauteur. */
  const vv = window.visualViewport, fit = () => { const k = T.tc && vv.scale < 1.05 && innerHeight - vv.height > 80; document.documentElement.style.setProperty('--vh', k ? vv.height + 'px' : '100%'); if (k) scrollTo(0, 0); };
  vv?.addEventListener('resize', fit);
}

/* ---------- Couleurs, thèmes et polices partagés ---------- */
T.themes = [
  ['trame', 'Bureautique', '17211E', 'FFFFFF', '17302B', 'EEF2F0', '3046C8', '08746B', 'C2442A', 'E2A72E', '7A4FB5', '4C93C4', 'Calibri', 'Calibri'],
  ['encre', 'Encre', '1B1B1F', 'FFFFFF', '23294A', 'F1F2F7', '23294A', '6C7BC4', 'D0587E', 'F0B44C', '4FA3A0', '8B8FA3', 'Georgia', 'Calibri'],
  ['atelier', 'Atelier', '26211D', 'FFFFFF', '5B2333', 'F6F1EC', '8C2F45', 'D98E4A', '4B6858', '2F5D7C', 'B9A44C', '94706A', 'Trebuchet MS', 'Trebuchet MS'],
  ['littoral', 'Littoral', '10262E', 'FFFFFF', '0E4A5E', 'EAF5F7', '0F7C99', 'F2784B', '3FB6A8', 'F5C04A', '2B4F81', '8AA6AE', 'Corbel', 'Corbel'],
  ['verger', 'Verger', '1E2A17', 'FFFFFF', '35521F', 'F2F6EA', '4F7D2A', 'C8553D', 'E3B23C', '2F6F73', '93A84B', '7B5E43', 'Candara', 'Candara'],
  ['nuit', 'Nuit', 'F4F5FA', '161A2B', 'C9D0F0', '232942', '7C9BFF', 'FF8D7A', '5FD6B9', 'FFD166', 'C79BFF', '7FD3F7', 'Segoe UI', 'Segoe UI'],
  ['presse', 'Presse', '141414', 'FFFFFF', '3A3A3A', 'F3F3F1', 'B3202A', '333333', '7C7C7C', 'C79A3B', '3D6480', 'A9A9A4', 'Georgia', 'Cambria'],
  ['classique', 'Classique', '000000', 'FFFFFF', '1F3557', 'E9EDF3', '2E5FA3', 'D9762B', '8A8F98', 'E0B12F', '4D9AD4', '5E9C4B', 'Arial', 'Arial'],
].map(([id, name, dk1, lt1, dk2, lt2, a1, a2, a3, a4, a5, a6, head, body]) => ({ id, name, colors: { dk1, lt1, dk2, lt2, a1, a2, a3, a4, a5, a6 }, fonts: { head, body } }));
T.theme = id => T.themes.find(t => t.id === id) || T.themes[0];
/* Couleurs manipulées en '#RRGGBB' dans l'interface ; hex(c) donne 'RRGGBB' pour l'OOXML. */
T.hex = c => {
  if (!c) return null;
  c = String(c).trim();
  let m = c.match(/^#?([0-9a-f]{6})$/i); if (m) return m[1].toUpperCase();
  m = c.match(/^#?([0-9a-f])([0-9a-f])([0-9a-f])$/i); if (m) return (m[1] + m[1] + m[2] + m[2] + m[3] + m[3]).toUpperCase();
  m = c.match(/^rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?/); if (m) return m[4] === '0' ? null : [1, 2, 3].map(i => (+m[i]).toString(16).padStart(2, '0')).join('').toUpperCase();
  return null;
};
T.mix = (a, b, t) => { const p = h => [0, 2, 4].map(i => parseInt(T.hex(h).substr(i, 2), 16)), x = p(a), y = p(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('').toUpperCase(); };
T.isDark = c => { const h = T.hex(c) || 'FFFFFF', [r, g, b] = [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16)); return r * .299 + g * .587 + b * .114 < 140; };
T.palette = theme => {
  const c = theme.colors, base = [c.lt1, c.dk1, c.lt2, c.dk2, c.a1, c.a2, c.a3, c.a4, c.a5, c.a6].map(h => '#' + h);
  const sh = h => T.isDark(h) && T.hex(h) < '404040' ? [.5, .35, .25, .15, .05].map(t => T.mix(h, '#FFFFFF', t)) : [T.mix(h, '#FFFFFF', .8), T.mix(h, '#FFFFFF', .6), T.mix(h, '#FFFFFF', .4), T.mix(h, '#000000', .25), T.mix(h, '#000000', .5)];
  const cols = base.map((h, i) => [h, ...(T.hex(h) > 'EEEEEE' ? [.05, .15, .25, .35, .5].map(t => T.mix(h, '#000000', t)) : sh(h))]);
  return [0, 1, 2, 3, 4, 5].map(r => cols.map(k => k[r]));
};
T.stdColors = ['#C00000', '#FF0000', '#FFC000', '#FFFF00', '#92D050', '#00B050', '#00B0F0', '#0070C0', '#002060', '#7030A0'];
/* name = nom écrit dans les fichiers Office ; css = rendu à l'écran avec équivalent métrique libre. */
T.fonts = [
  ['Arial', 'Arial,"Liberation Sans",sans-serif'], ['Calibri', 'Calibri,Carlito,sans-serif'], ['Cambria', 'Cambria,Caladea,serif'], ['Candara', 'Candara,sans-serif'],
  ['Comic Sans MS', '"Comic Sans MS",cursive'], ['Consolas', 'Consolas,monospace'], ['Constantia', 'Constantia,serif'], ['Corbel', 'Corbel,sans-serif'], ['Courier New', '"Courier New","Liberation Mono",monospace'],
  ['Franklin Gothic Medium', '"Franklin Gothic Medium",sans-serif'], ['Georgia', 'Georgia,serif'], ['Impact', 'Impact,sans-serif'], ['Palatino Linotype', '"Palatino Linotype",serif'], ['Segoe UI', '"Segoe UI",sans-serif'],
  ['Tahoma', 'Tahoma,sans-serif'], ['Times New Roman', '"Times New Roman","Liberation Serif",serif'], ['Trebuchet MS', '"Trebuchet MS",sans-serif'], ['Verdana', 'Verdana,"DejaVu Sans",sans-serif'],
].map(([name, css]) => ({ name, css }));
T.fontCss = n => (T.fonts.find(f => f.name === n) || { css: `"${String(n).replace(/["\\;{}<>]/g, '')}",sans-serif` }).css;
/* Retrouve le nom Office depuis une valeur CSS font-family calculée. */
T.fontName = css => { const f = String(css || '').split(',')[0].replace(/["']/g, '').trim(); return (T.fonts.find(x => x.css.split(',').some(p => p.replace(/"/g, '').trim() === f)) || { name: f }).name; };
T.fontSizes = [8, 9, 10, 10.5, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 44, 48, 54, 60, 72, 96];

/* ---------- Stockage local (IndexedDB, sinon mémoire) ----------
   meta : liste légère ; data : contenu, lu seulement à l'ouverture ; files : gros binaires immuables (PDF source), écrits une seule fois. */
T.store = (() => {
  const mem = { meta: new Map(), data: new Map(), files: new Map() }; let dbp;
  const open = () => dbp ||= new Promise((ok, no) => {
    const r = indexedDB.open('trame', 2); /* ancien nom de l'application, gardé pour retrouver les documents déjà enregistrés */
    r.onupgradeneeded = () => { const d = r.result; for (const n of [...d.objectStoreNames]) d.deleteObjectStore(n); d.createObjectStore('meta', { keyPath: 'id' }); d.createObjectStore('data'); d.createObjectStore('files'); };
    r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); ok(r.result); }; r.onerror = r.onblocked = () => no(r.error);
  });
  const run = async (mode, f, alt) => {
    try {
      if (T.store.volatile) return alt();
      const db = await open();
      return await new Promise((ok, no) => { const tx = db.transaction(['meta', 'data', 'files'], mode), q = f(n => tx.objectStore(n)); tx.oncomplete = () => ok(q?.result); tx.onerror = tx.onabort = () => no(tx.error || new Error('Stockage plein')); });
    } catch (e) { if (mode === 'readwrite' && dbp && await dbp.catch(() => null)) throw e; T.store.volatile = true; return alt(); }
  };
  return {
    volatile: false,
    /* [{id,app,name,updated}] sans le contenu */
    list: async () => (await run('readonly', s => s('meta').getAll(), () => [...mem.meta.values()])).sort((a, b) => b.updated - a.updated),
    get: async id => { const m = await run('readonly', s => s('meta').get(id), () => mem.meta.get(id)); return m && { ...m, data: await run('readonly', s => s('data').get(id), () => mem.data.get(id)) }; },
    put: ({ data, ...m }) => run('readwrite', s => { s('data').put(data, m.id); return s('meta').put(m); }, () => { mem.meta.set(m.id, m); mem.data.set(m.id, data); }),
    del: id => run('readwrite', s => { s('meta').delete(id); s('data').delete(id); return s('files').delete(IDBKeyRange.bound([id], [id, []])); }, () => { mem.meta.delete(id); mem.data.delete(id); for (const k of [...mem.files.keys()]) if (k.startsWith(id + '/')) mem.files.delete(k); }),
    /* Binaires immuables rattachés à un document : clé [docId, nom]. docId = T.shell.doc.id */
    putFile: (doc, name, blob) => run('readwrite', s => s('files').put(blob, [doc, name]), () => mem.files.set(doc + '/' + name, blob)),
    getFile: (doc, name) => run('readonly', s => s('files').get([doc, name]), () => mem.files.get(doc + '/' + name)),
  };
})();

/* ---------- Toasts ---------- */
/* act facultatif : {label, run} ajoute un bouton au message */
T.toast = (msg, bad, act) => { const box = document.getElementById('toasts'); while (box.children.length > 1) box.firstChild.remove(); const t = T.el('div', { class: 'toast' + (bad ? ' bad' : ''), role: 'status', text: msg }); if (act) t.append(T.el('button', { type: 'button', text: act.label, onclick: () => { t.remove(); act.run(); } })); box.append(t); setTimeout(() => t.remove(), act ? 9000 : bad ? 6500 : 3200); };

/* ---------- Popovers et menus ---------- */
const pops = [];
T.closePops = (from = 0) => { while (pops.length > from) { const p = pops.pop(); p.el.remove(); p.scrim?.remove(); if (p.under) p.under.hidden = false; p.anchor?.setAttribute?.('aria-expanded', 'false'); p.onclose?.(); } };
/* anchor : Element ou {x,y}. Renvoie une fonction close. Ne vole pas le focus (la sélection du document est conservée). */
T.popover = (anchor, content, { onclose, sub = false, cls = '', title } = {}) => {
  const lvl = sub ? pops.length : 0, same = pops[lvl]?.anchor === anchor && anchor.nodeType;
  T.closePops(lvl);
  if (same) return () => { };
  const el = T.el('div', { class: 'pop ' + cls }, content);
  el.addEventListener('mousedown', e => { if (!e.target.closest('input,textarea,select,[contenteditable]')) e.preventDefault(); });
  if (T.m) { /* téléphone : feuille en bas de l'écran ; un sous-menu remplace la feuille et propose un retour */
    const name = title || (anchor.nodeType ? (anchor.dataset.l || anchor.getAttribute('aria-label') || anchor.textContent).replace(/ \([^)]*\)$/, '') : ''), under = sub ? pops[lvl - 1]?.el : null, scrim = sub ? null : T.el('div', { class: 'scrim', onclick: () => T.closePops() });
    el.classList.add('sheet'); el.prepend(T.el('header', {}, sub ? T.el('button', { type: 'button', class: 'x', 'aria-label': 'Retour', html: T.icon('chevron-left'), onclick: () => T.closePops(lvl) }) : null, T.el('span', { text: name }), T.el('button', { type: 'button', class: 'x', 'aria-label': 'Fermer', html: T.icon('x'), onclick: () => T.closePops() })));
    if (under) under.hidden = true; if (scrim) document.body.append(scrim); document.body.append(el); anchor.setAttribute?.('aria-expanded', 'true');
    const rec = { el, anchor, onclose, scrim, under }; pops.push(rec); return () => { const i = pops.indexOf(rec); if (i >= 0) T.closePops(i); };
  }
  document.body.append(el);
  anchor.setAttribute?.('aria-expanded', 'true');
  const r = anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y };
  const w = el.offsetWidth, h = el.offsetHeight, W = innerWidth, H = innerHeight;
  let x = sub ? r.right + 2 : r.left, y = sub ? r.top - 5 : r.bottom + 3;
  if (x + w > W - 8) x = sub ? r.left - w - 2 : W - w - 8;
  if (y + h > H - 8) y = !sub && r.top - h - 3 > 8 ? r.top - h - 3 : Math.max(8, H - h - 8);
  el.style.left = Math.max(8, x) + 'px'; el.style.top = y + 'px';
  const rec = { el, anchor, onclose }; pops.push(rec);
  return () => { const i = pops.indexOf(rec); if (i >= 0) T.closePops(i); };
};
document.addEventListener('mousedown', e => { if (pops.length && !e.target.closest?.('.scrim') && !pops.some(p => p.el.contains(e.target) || p.anchor.contains?.(e.target))) T.closePops(); }, true);
document.addEventListener('keydown', e => {
  if (!pops.length) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); T.closePops(pops.length - 1); return; }
  const m = pops[pops.length - 1].el.querySelector('.menu');
  if (m && /^Arrow(Up|Down)$/.test(e.key) && !e.target.closest('input')) {
    e.preventDefault(); e.stopPropagation();
    const b = [...m.querySelectorAll('button:not(:disabled)')], i = b.indexOf(document.activeElement);
    b[(i + (e.key === 'ArrowDown' ? 1 : -1) + b.length) % b.length]?.focus();
  }
}, true);
/* Sur téléphone, l'ouverture du clavier change la hauteur : elle ne doit pas fermer la feuille qui contient le champ. */
let lastW = innerWidth; addEventListener('resize', () => { if (innerWidth !== lastW || !T.tc) T.closePops(); lastW = innerWidth; });
/* Ferme ce qui est ouvert au-dessus du document (touche Retour du téléphone). Renvoie false s'il n'y avait rien. */
const dlgs = [];
T.back = () => { if (pops.length) { T.closePops(pops.length - 1); return true; } if (dlgs.length) { dlgs[dlgs.length - 1](); return true; } return false; };
/* items : [{label,icon,key,run,checked,disabled,style,items:[sous-menu]} | '-' | {title}] */
T.menuEl = (items, done) => {
  const m = T.el('div', { class: 'menu', role: 'menu' });
  for (const it of items) {
    if (!it) continue;
    if (it === '-') { m.append(T.el('hr')); continue; }
    if (it.title) { m.append(T.el('h4', { text: it.title })); continue; }
    const b = T.el('button', { role: 'menuitem', type: 'button', class: it.checked ? 'on' : null, disabled: !!it.disabled, title: it.tip });
    if (it.icon) b.innerHTML = T.icon(it.icon); else if (it.html) b.innerHTML = it.html;
    const s = T.el('span', { text: it.label }); if (it.style) s.style.cssText = it.style; b.append(s);
    if (it.key) b.append(T.el('kbd', { text: T.keyLabel(it.key) }));
    if (it.checked && !it.icon) b.insertAdjacentHTML('beforeend', T.icon('check'));
    if (it.items) { b.insertAdjacentHTML('beforeend', T.icon('chevron-right')); b.onclick = () => T.popover(b, T.menuEl(it.items, done), { sub: true }); }
    else b.onclick = () => { done(); it.run?.(); };
    m.append(b);
  }
  return m;
};
T.menu = (anchor, items, o) => { const d = () => T.closePops(); return T.popover(anchor, T.menuEl(items, d), o); };
/* Palette commune. run(couleur '#RRGGBB' ou null si « aucune/automatique ») */
const recentColors = [];
T.paletteEl = ({ value, run, none, theme }) => {
  const box = T.el('div', { class: 'pal' }), pick = (c, keep) => { if (c && !recentColors.includes(c)) { recentColors.unshift(c); recentColors.length = Math.min(recentColors.length, 10); } if (!keep) T.closePops(); run(c); };
  const cur = T.hex(value), grid = a => { const g = T.el('div', { class: 'g' }); a.forEach(c => g.append(T.el('button', { type: 'button', title: c, 'aria-label': 'Couleur ' + c, class: T.hex(c) === cur ? 'on' : null, style: { background: c }, onclick: () => pick(c) }))); return g; };
  if (none) box.append(T.el('button', { type: 'button', html: T.icon('ban') + `<span>${T.esc(none)}</span>`, onclick: () => pick(null) }));
  box.append(T.el('h4', { text: 'Couleurs du thème' }), grid(T.palette(theme || T.currentTheme()).flat()), T.el('h4', { text: 'Couleurs standard' }), grid(T.stdColors));
  if (recentColors.length) box.append(T.el('h4', { text: 'Récentes' }), grid(recentColors));
  box.append(T.el('label', {}, T.el('input', { type: 'color', value: '#' + (cur || '000000'), onchange: e => pick(e.target.value.toUpperCase()) }), 'Autre couleur…'));
  return box;
};
T.currentTheme = () => T.theme(T.apps[T.shell?.app]?.themeId?.());

/* ---------- Dialogues ---------- */
/* dialog({title, body:Element|string html sûr, actions:[{label,primary,run}], width}) ; run renvoie false pour garder ouvert. */
T.dialog = ({ title, body, actions = [{ label: 'Fermer' }], width, onclose }) => {
  T.closePops();
  const back = document.activeElement, veil = T.el('div', { class: 'veil' });
  const close = () => { if (!veil.isConnected) return; T.closePops(); veil.remove(); dlgs.splice(dlgs.indexOf(close), 1); onclose?.(); back?.focus?.({ preventScroll: true }); };
  const b = T.el('div', { class: 'body' }); typeof body === 'string' ? b.innerHTML = body : b.append(body);
  const d = T.el('div', { class: 'dlg', role: 'dialog', tabindex: '-1', 'aria-modal': 'true', 'aria-label': title },
    T.el('header', {}, T.el('span', { text: title }), T.el('button', { class: 'x', type: 'button', 'aria-label': 'Fermer', html: T.icon('x'), onclick: close })), b,
    actions.length ? T.el('footer', {}, actions.map(a => T.el('button', { type: 'button', class: 'btn' + (a.primary ? ' pri' : ''), text: a.label, onclick: async () => { if (await a.run?.() !== false) close(); } }))) : null);
  if (width) d.style.setProperty('--w', width + 'px');
  veil.append(d);
  veil.addEventListener('mousedown', e => { if (e.target === veil) close(); });
  veil.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') close(); else if (e.key === 'Enter' && e.target.matches('input:not([data-noenter])')) { e.preventDefault(); d.querySelector('.btn.pri')?.click(); }
    else if (e.key === 'Tab') { const f = [...d.querySelectorAll('button,input,select,textarea,[tabindex="0"]')].filter(x => !x.disabled && x.offsetParent); if (!f.length) return; if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); } } });
  document.body.append(veil); dlgs.push(close);
  /* Tactile : pas de clavier imposé, sauf si le dialogue ne demande qu'une chose. */
  if (T.tc && b.querySelectorAll('input:not([type=checkbox]):not([type=file]),textarea,select').length !== 1) d.focus({ preventScroll: true });
  else (b.querySelector('input,textarea,select,button') || d.querySelector('.btn.pri') || d.querySelector('button')).focus(); if (b.querySelector('input')?.select && document.activeElement.type === 'text') document.activeElement.select();
  return close;
};
/* fields : [{id,label,type:'text|number|select|check|textarea|color|url|date',value,options:[{value,label}|str],min,max,step,half}] */
T.fieldsEl = fields => {
  const box = T.el('div', { class: 'g2' }), get = {};
  for (const f of fields) {
    let inp; const id = 'fd-' + f.id;
    if (f.type === 'select') { inp = T.el('select', { class: 'in', id }, f.options.map(o => { const v = o.value ?? o; return T.el('option', { value: String(v), selected: v === f.value, text: o.label ?? o }); })); }
    else if (f.type === 'textarea') inp = T.el('textarea', { class: 'in', id, rows: String(f.rows || 4), placeholder: f.placeholder }), inp.value = f.value ?? '';
    else if (f.type === 'check') { inp = T.el('input', { type: 'checkbox', id }); inp.checked = !!f.value; }
    else { inp = T.el('input', { class: 'in', id, type: f.type || 'text', min: f.min != null ? String(f.min) : null, max: f.max != null ? String(f.max) : null, step: f.step != null ? String(f.step) : null, placeholder: f.placeholder }); inp.value = f.value ?? (f.type === 'color' ? '#000000' : ''); }
    get[f.id] = () => f.type === 'check' ? inp.checked : f.type === 'number' ? (inp.value === '' ? null : +inp.value) : f.type === 'select' ? ((f.options.find(o => String(o.value ?? o) === inp.value) ?? {}).value ?? inp.value) : inp.value;
    const l = T.el('label', { class: 'f' + (f.type === 'check' ? ' chk' : '') }, f.type === 'check' ? [inp, f.label] : [f.label, inp]);
    if (!f.half) l.style.gridColumn = '1/-1';
    box.append(l);
  }
  return { el: box, values: () => Object.fromEntries(Object.entries(get).map(([k, g]) => [k, g()])) };
};
T.form = (title, fields, ok = 'Valider', width) => new Promise(res => { const f = T.fieldsEl(fields); let out = null; T.dialog({ title, body: f.el, width, onclose: () => res(out), actions: [{ label: 'Annuler' }, { label: ok, primary: true, run: () => { out = f.values(); } }] }); });
T.confirm = (title, text, ok = 'Continuer') => new Promise(res => { let r = false; T.dialog({ title, body: T.el('p', { text }), onclose: () => res(r), actions: [{ label: 'Annuler' }, { label: ok, primary: true, run: () => { r = true; } }] }); });

/* ---------- Fichiers ---------- */
T.download = (data, filename) => {
  const a = T.el('a', { href: URL.createObjectURL(data instanceof Blob ? data : new Blob([data])), download: filename });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20000);
};
/* Envoie un fichier à une autre application par la feuille de partage du système (mail, WhatsApp, Discord, Messenger...).
   Renvoie 'ok', 'annule', 'attente' (le navigateur exige un nouvel appui) ou 'non' (partage ou format refusé). */
T.canShareFiles = (() => { try { return !!navigator.canShare?.({ files: [new File(['%PDF'], 'a.pdf', { type: 'application/pdf' })] }); } catch { return false; } })();
T.shareFile = async (blob, name, mime) => {
  const files = [new File([blob], name, { type: mime })], live = navigator.userActivation?.isActive;
  try { if (!navigator.canShare?.({ files })) return 'non'; await navigator.share({ files, title: name }); return 'ok'; }
  catch (e) { console.warn(e); return e.name === 'AbortError' ? 'annule' : e.name === 'NotAllowedError' && !live ? 'attente' : 'non'; }
};
/* Charge un script ou une feuille de style locale une seule fois (fonctionne en file://). */
const loaded = {};
T.load = src => loaded[src] || (loaded[src] = new Promise((ok, no) => {
  const css = /\.css$/.test(src), e = css ? T.el('link', { rel: 'stylesheet', href: src }) : T.el('script', { src });
  e.onload = () => ok(); e.onerror = () => { delete loaded[src]; e.remove(); no(new Error('Fichier manquant : ' + src)); }; document.head.append(e);
}));
/* JSZip n'est chargé qu'au premier import ou export d'un fichier Office. */
T.zip = async () => { await T.load('vendor/jszip.min.js'); return window.JSZip; };
T.zipBlob = (z, mime) => z.generateAsync({ type: 'blob', mimeType: mime, compression: 'DEFLATE', compressionOptions: { level: 3 } });
/* Rend la main au navigateur pendant un long traitement. */
T.pause = () => new Promise(r => setTimeout(r, 0));
T.safeName = n => (String(n || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim() || 'Sans titre').slice(0, 120);
T.pickFile = (accept, multiple, camera) => new Promise(res => { const i = T.el('input', { type: 'file', accept, style: { display: 'none' } }); i.multiple = !!multiple; if (camera) i.setAttribute('capture', 'environment'); i.onchange = () => { res(multiple ? [...i.files] : i.files[0]); i.remove(); }; i.oncancel = () => { res(multiple ? [] : null); i.remove(); }; document.body.append(i); i.click(); });
T.readDataUrl = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(f); });
/* Image choisie par la personne -> {src:dataURL png/jpeg/gif, w, h} (redimensionnée à 1280 px max, SVG/WebP convertis en PNG) */
T.loadImage = async f => {
  const src = typeof f === 'string' ? f : await T.readDataUrl(f), im = new Image(); im.src = src; await im.decode();
  const w = im.naturalWidth || 600, h = im.naturalHeight || 400, k = Math.min(1, 1280 / Math.max(w, h));
  if (k === 1 && /^data:image\/(png|jpeg|gif)/.test(src)) return { src, w, h };
  const c = T.el('canvas', {}); c.width = Math.round(w * k); c.height = Math.round(h * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
  return { src: c.toDataURL(/^data:image\/jpeg/.test(src) ? 'image/jpeg' : 'image/png', .9), w: c.width, h: c.height };
};
T.pickImage = async () => { const f = await T.pickFile('image/*'); if (!f) return null; try { return await T.loadImage(f); } catch { T.toast("Cette image n'a pas pu être lue.", true); return null; } };
/* SVG (chaîne) -> PNG dataURL */
T.svgToPng = async (svg, w, h, k = 2) => { const im = new Image(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await im.decode(); const c = T.el('canvas', {}); c.width = w * k; c.height = h * k; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); return c.toDataURL('image/png'); };
T.xml = s => new DOMParser().parseFromString(s, 'application/xml');
/* Texte XML : échappe et retire les caractères de contrôle interdits. */
T.xesc = s => T.esc(String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, ''));
T.copy = async ({ text = '', html }) => { try { html && window.ClipboardItem ? await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([text], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' }) })]) : await navigator.clipboard.writeText(text); return true; } catch { return false; } };
/* Nettoyage de HTML externe (collage, import) : liste blanche de balises, d'attributs et de styles. */
T.cleanHtml = html => {
  const doc = new DOMParser().parseFromString(html, 'text/html'), okT = new Set('P DIV SPAN BR B STRONG I EM U S STRIKE DEL SUB SUP H1 H2 H3 H4 H5 H6 UL OL LI A IMG TABLE THEAD TBODY TFOOT TR TD TH COLGROUP COL BLOCKQUOTE PRE CODE HR FONT MARK FIGURE FIGCAPTION'.split(' '));
  const okS = ['font-family', 'font-size', 'font-weight', 'font-style', 'text-decoration', 'text-decoration-line', 'color', 'background-color', 'text-align', 'line-height', 'margin-left', 'text-indent', 'vertical-align', 'width', 'height'];
  const walk = n => { for (const c of [...n.childNodes]) { if (c.nodeType === 8) { c.remove(); continue; } if (c.nodeType !== 1) continue; if (/^(SCRIPT|STYLE|META|LINK|TITLE|IFRAME|OBJECT|EMBED|SVG|MATH|TEMPLATE|NOSCRIPT|FORM|INPUT|BUTTON|SELECT|TEXTAREA)$/i.test(c.nodeName)) { c.remove(); continue; } walk(c); if (!okT.has(c.nodeName)) { c.replaceWith(...c.childNodes); continue; }
    const st = okS.map(p => [p, c.style.getPropertyValue(p)]).filter(([, v]) => v && !/url\(|expression/i.test(v)).map(([p, v]) => p + ':' + v).join(';');
    const keep = { href: c.getAttribute('href'), src: c.getAttribute('src'), colspan: c.getAttribute('colspan'), rowspan: c.getAttribute('rowspan'), alt: c.getAttribute('alt'), color: c.nodeName === 'FONT' && c.getAttribute('color') };
    for (const a of [...c.attributes]) c.removeAttribute(a.name);
    if (st) c.setAttribute('style', st);
    if (keep.href && /^(https?:|mailto:|tel:|#)/i.test(keep.href)) c.setAttribute('href', keep.href);
    if (c.nodeName === 'IMG') { if (/^data:image\/(png|jpe?g|gif|webp);/i.test(keep.src || '')) c.setAttribute('src', keep.src); else { c.remove(); continue; } }
    for (const k of ['colspan', 'rowspan']) if (/^\d{1,3}$/.test(keep[k] || '')) c.setAttribute(k, keep[k]); if (keep.alt) c.setAttribute('alt', keep.alt); if (keep.color) c.setAttribute('color', keep.color); } };
  walk(doc.body); return doc.body.innerHTML;
};
