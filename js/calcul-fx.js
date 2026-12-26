/* Bureautique Calcul - moteur sans DOM : références, analyseur, compilation en fermetures, graphe implicite, recalcul, formats, modèle de feuille.
   Une formule est un « gabarit » partagé : ses références relatives sont des décalages, donc 50 000 formules recopiées = un seul objet.
   Les cellules sont rangées par blocs de 256 lignes d'une colonne : k = {v:[valeurs], s:Uint16Array|null (styles), f:[gabarits]|null, d:état de calcul, j:copie sérialisée}. */
{
const MR = 1048576, MC = 16384;
const FRE = { '#NAME?': '#NOM?', '#VALUE!': '#VALEUR!', '#NUM!': '#NOMBRE!', '#NULL!': '#NUL!', '#SPILL!': '#PROPAGATION!', '#CALC!': '#CALCUL!' }, E = {};
const FRI = Object.fromEntries(Object.entries(FRE).map(([a, b]) => [b, a]));
class Err { constructor(e) { this.err = e; } toString() { return FRE[this.err] || this.err; } }
for (const [k, e] of Object.entries({ DIV: '#DIV/0!', NA: '#N/A', REF: '#REF!', NAME: '#NAME?', VALUE: '#VALUE!', NUM: '#NUM!', NULL: '#NULL!', SPILL: '#SPILL!', CALC: '#CALC!', CYCLE: '#CYCLE!' })) E[k] = new Err(e);
const errOf = s => Object.values(E).find(e => e.err === s || FRE[e.err] === s) || E.VALUE;
class Rng { constructor(sh, r1, c1, r2, c2) { this.sh = sh; this.r1 = r1; this.c1 = c1; this.r2 = r2; this.c2 = c2; } get h() { return this.r2 - this.r1 + 1; } get w() { return this.c2 - this.c1 + 1; } }
class Arr { constructor(h, w, a) { this.h = h; this.w = w; this.a = a; } }

/* ---------- Adresses ---------- */
const colName = c => { let s = ''; for (c++; c > 0; c = (c - 1) / 26 | 0) s = String.fromCharCode(65 + (c - 1) % 26) + s; return s; };
const colNum = s => { let n = 0; for (const x of s.toUpperCase()) n = n * 26 + x.charCodeAt(0) - 64; return n - 1; };
const addr = (r, c, R, C) => (C ? '$' : '') + colName(c) + (R ? '$' : '') + (r + 1);
const rgText = (g, abs) => { const d = abs ? '$' : ''; return g.r1 === 0 && g.r2 === MR - 1 ? d + colName(g.c1) + ':' + d + colName(g.c2) : g.c1 === 0 && g.c2 === MC - 1 ? d + (g.r1 + 1) + ':' + d + (g.r2 + 1) : addr(g.r1, g.c1, abs, abs) + (g.r1 === g.r2 && g.c1 === g.c2 ? '' : ':' + addr(g.r2, g.c2, abs, abs)); };
const quote = n => /^[A-Za-z_À-ÿ][\wÀ-ÿ.]*$/.test(n) && !/^[A-Za-z]{1,3}\d+$/.test(n) && !/^[RLC]\d*$/i.test(n) ? n : "'" + n.replace(/'/g, "''") + "'";
/* 'A1', 'B2:C9', 'C:C', '3:4', 'Feuil!A1' -> {sh,r1,c1,r2,c2} ou null */
const parseRg = (s, book, sh) => {
  s = String(s).trim().replace(/\$/g, ''); const x = s.lastIndexOf('!');
  if (x > 0) { const n = s.slice(0, x).replace(/^'|'$/g, '').replace(/''/g, "'").toLowerCase(); sh = book.sheets.find(q => q.name.toLowerCase() === n); if (!sh) return null; s = s.slice(x + 1); }
  let m = s.match(/^([A-Z]{1,3})(\d{1,7})(?::([A-Z]{1,3})(\d{1,7}))?$/i), g;
  if (m) { const r = m[2] - 1, c = colNum(m[1]), q = m[4] ? m[4] - 1 : r, d = m[3] ? colNum(m[3]) : c; g = { r1: Math.min(r, q), c1: Math.min(c, d), r2: Math.max(r, q), c2: Math.max(c, d) }; }
  else if (m = s.match(/^([A-Z]{1,3}):([A-Z]{1,3})$/i)) g = { r1: 0, c1: Math.min(colNum(m[1]), colNum(m[2])), r2: MR - 1, c2: Math.max(colNum(m[1]), colNum(m[2])) };
  else if (m = s.match(/^(\d{1,7}):(\d{1,7})$/)) g = { r1: Math.min(m[1], m[2]) - 1, c1: 0, r2: Math.max(m[1], m[2]) - 1, c2: MC - 1 };
  if (!g || g.r1 < 0 || g.r2 >= MR || g.c2 >= MC) return null; g.sh = sh; return g;
};

/* ---------- Dates (numéros de série Excel) ---------- */
const DAY = 864e5, EPO = Date.UTC(1899, 11, 30);
const ymd = (y, m, d) => { if (y >= 0 && y < 1900) y += 1900; const n = Math.round((Date.UTC(y, m - 1, d) - EPO) / DAY); return n < 61 ? n - 1 : n; };
const dt = n => new Date(EPO + ((n = Math.floor(n + 1e-9)) < 60 ? n + 1 : n) * DAY);
const today = () => { const d = new Date(); return ymd(d.getFullYear(), d.getMonth() + 1, d.getDate()); };
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'], MOI = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'], JOU = JOURS.map(j => j.slice(0, 3) + '.');
const plain = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/* ---------- Formats de nombre (syntaxe Excel anglaise en interne) ---------- */
const COL = { black: '#000000', noir: '#000000', red: '#C00000', rouge: '#C00000', blue: '#0000FF', bleu: '#0000FF', green: '#00802B', vert: '#00802B', yellow: '#B58900', jaune: '#B58900', magenta: '#B000B0', cyan: '#008B9A', white: '#FFFFFF', blanc: '#FFFFFF' };
const fcache = new Map(); let fmtColor = null;
const tokens = s => {
  const o = { t: [], cond: null, color: null, date: false, text: false }; let i = 0, m;
  const lit = v => { const l = o.t[o.t.length - 1]; if (l && l.k === 'l') l.v += v; else o.t.push({ k: 'l', v }); };
  while (i < s.length) {
    const r = s.slice(i), ch = s[i];
    if (ch === '"') { const e = s.indexOf('"', i + 1); lit(s.slice(i + 1, e < 0 ? s.length : e)); i = e < 0 ? s.length : e + 1; }
    else if (ch === '\\') { lit(s[i + 1] || ''); i += 2; } else if (ch === '_') { lit('\u00a0'); i += 2; } else if (ch === '*') i += 2;
    else if (m = r.match(/^\[([^\]]*)\]/)) {
      i += m[0].length; const q = m[1], l = q.toLowerCase(), c = q.match(/^(<=|>=|<>|<|>|=)(-?[\d.]+)$/);
      if (c) o.cond = [c[1], +c[2]]; else if (COL[l]) o.color = COL[l]; else if (/^(h+|m+|s+)$/.test(l)) { o.t.push({ k: 'e', v: l }); o.date = true; } else if (q[0] === '$') { const y = q.slice(1).split('-')[0]; if (y) lit(y); }
    }
    else if (m = r.match(/^general/i)) { o.t.push({ k: 'g' }); i += 7; }
    else if (m = r.match(/^(am\/pm|a\/p)/i)) { o.t.push({ k: 'd', v: 'ap' }); o.date = o.ap = true; i += m[0].length; }
    else if (m = r.match(/^(y+|m+|d+|h+|s+)/i)) { o.t.push({ k: 'd', v: m[0].toLowerCase() }); o.date = true; i += m[0].length; }
    else if (o.date && (m = r.match(/^\.(0+)/))) { o.t.push({ k: 'd', v: 'f' + m[1].length }); i += m[0].length; }
    else if (/[0#?]/.test(ch)) { o.t.push({ k: '0', v: ch }); i++; } else if (ch === '.' || ch === ',') { o.t.push({ k: ch }); i++; }
    else if (ch === '%') { o.pct = (o.pct || 0) + 1; lit('%'); i++; } else if (m = r.match(/^E[+-]/i)) { o.t.push({ k: 'E', v: m[0] }); i += 2; }
    else if (ch === '/' && !o.date && /[?#0\d]/.test(s[i + 1] || '')) { o.t.push({ k: '/' }); i++; } else if (ch === '@') { o.t.push({ k: '@' }); o.text = true; i++; } else { lit(ch); i++; }
  }
  if (o.date) { /* m après h ou avant s = minutes */ let p = null; o.t.forEach((t, j) => { if (t.k === 'd' && /^m{1,2}$/.test(t.v)) { const n = o.t.slice(j + 1).find(x => x.k === 'd'); if ((p && p[0] === 'h') || (n && n.v[0] === 's')) t.v = t.v.replace(/m/g, 'n'); } if (t.k !== 'l' && t.v) p = t.v; }); }
  else {
    const first = o.t.findIndex(t => t.k === '0'), dot = o.t.findIndex(t => t.k === '.'); let last = -1; o.t.forEach((t, j) => { if (t.k === '0' && (dot < 0 || j < dot)) last = j; });
    o.scale = 0; o.group = false; o.t = o.t.filter((t, j) => { if (t.k !== ',') return true; if (j > first && first >= 0 && j < last) o.group = true; else if (j > last && first >= 0) o.scale++; return false; });
  }
  return o;
};
const compileFmt = nf => {
  let c = fcache.get(nf); if (c) return c; const p = []; let b = '', q = 0;
  for (let i = 0; i < nf.length; i++) { const x = nf[i]; if (x === '\\') { b += x + (nf[++i] || ''); continue; } if (x === '"') q ^= 1; if (x === ';' && !q) { p.push(b); b = ''; } else b += x; }
  p.push(b); c = p.map(tokens); if (fcache.size > 400) fcache.clear(); fcache.set(nf, c); return c;
};
/* nombre -> texte français, 15 chiffres significatifs */
const nstr = n => {
  if (Number.isInteger(n) && Math.abs(n) < 1e15) return String(n); const a = Math.abs(n); let s = a !== 0 && (a >= 1e15 || a < 1e-9) ? n.toExponential() : String(+n.toPrecision(15));
  if (/e/.test(s)) { const [m, x] = s.split('e'); s = +(+m).toPrecision(15) + 'E' + (x[0] === '-' ? '-' : '+') + x.replace(/^[+-]/, '').padStart(2, '0'); } return s.replace('.', ',');
};
const general = n => { const a = Math.abs(n); if (Number.isInteger(n) && a < 1e11) return String(n); if (a !== 0 && (a >= 1e11 || a < 1e-4)) { const [m, x] = n.toExponential(5).split('e'); return String(+m).replace('.', ',') + 'E' + x[0] + x.slice(1).padStart(2, '0'); } const d = Math.max(0, 9 - Math.floor(Math.log10(Math.max(a, 1)))); return String(+n.toFixed(d)).replace('.', ','); };
const fraction = (t, sl, a) => {
  const pre = t.slice(0, sl); let k = sl; while (k > 0 && t[k - 1].k === '0') k--;
  const nd = t.slice(sl + 1).filter(x => x.k === '0').length, whole = pre.slice(0, k).some(x => x.k === '0'), fix = t[sl + 1]?.k === 'l' && parseInt(t[sl + 1].v), max = Math.min(999, 10 ** (nd || 1) - 1); let ip = whole ? Math.floor(a) : 0, x = a - ip, bn = 0, bd = 1, be = 9;
  if (fix) { bn = Math.round(x * fix); bd = fix; } else for (let d = 1; d <= max; d++) { const n = Math.round(x * d), e = Math.abs(x - n / d); if (e < be - 1e-12) { be = e; bn = n; bd = d; } }
  if (bn === bd && whole) { ip++; bn = 0; } if (!whole) return bn + '/' + bd; return bn ? (ip ? ip + ' ' : '') + bn + '/' + bd : String(ip);
};
const digits = (o, a) => {
  if (o.pct) a *= 100 ** o.pct; if (o.scale) a /= 1000 ** o.scale; const t = o.t, ex = t.findIndex(x => x.k === 'E'), sl = t.findIndex(x => x.k === '/'); if (sl > 0) return fraction(t, sl, a);
  let dot = t.findIndex(x => x.k === '.'), exp = 0; const end = ex >= 0 ? ex : t.length; if (dot > end) dot = -1;
  const ii = t.slice(0, dot >= 0 ? dot : end), dd = dot >= 0 ? t.slice(dot + 1, end) : [], cnt0 = l => l.reduce((n, x) => n + (x.k === '0' ? 1 : 0), 0), nd = cnt0(dd), ni = cnt0(ii);
  if (ex >= 0 && a) { exp = Math.floor(Math.log10(a)); if (ni > 1) exp = Math.floor(exp / ni) * ni; a /= 10 ** exp; const w = Math.max(1, ni); if (+a.toFixed(nd) >= 10 ** w) { a /= 10 ** w; exp += w; } }
  const [ip, dp = ''] = (a >= 1e21 ? BigInt(Math.round(a)).toString() : (a * (1 + 4e-16)).toFixed(nd)).split('.'); let left = ip === '0' ? '' : ip, out = '', cnt = 0, seen = 0;
  const put = c => { if (o.group && cnt && cnt % 3 === 0) out = '\u00a0' + out; out = c + out; cnt++; }, blank = v => { if (v === '0') put('0'); else if (v === '?') { out = '\u2007' + out; cnt++; } };
  for (let i = ii.length - 1; i >= 0; i--) { const x = ii[i]; if (x.k === 'l') { out = x.v + out; continue; } if (x.k !== '0') continue; if (++seen === ni) { if (!left) blank(x.v); while (left) { put(left.slice(-1)); left = left.slice(0, -1); } } else if (left) { put(left.slice(-1)); left = left.slice(0, -1); } else blank(x.v); }
  if (dot >= 0) { let k = 0, keep = nd; const ph = dd.filter(x => x.k === '0'); while (keep > 0 && ph[keep - 1].v !== '0' && dp[keep - 1] === '0') keep--; out += ','; for (const x of dd) { if (x.k === 'l') out += x.v; else if (x.k === '0') { out += k < keep ? dp[k] : x.v === '?' ? '\u2007' : ''; k++; } } }
  if (ex >= 0) { const r = t.slice(ex + 1); out += 'E' + (exp < 0 ? '-' : t[ex].v[1] === '+' ? '+' : '') + String(Math.abs(exp)).padStart(cnt0(r), '0') + r.filter(x => x.k === 'l').map(x => x.v).join(''); }
  return out;
};
const dateText = (o, n) => {
  let day = Math.floor(n), ms = Math.round((n - day) * DAY); if (!o.t.some(t => t.k === 'd' && t.v[0] === 'f')) ms = Math.round(ms / 1000) * 1000; if (ms >= DAY) { ms -= DAY; day++; }
  const d = dt(day), H = Math.floor(ms / 36e5), M = Math.floor(ms / 6e4) % 60, s = Math.floor(ms / 1000) % 60, p = x => String(x).padStart(2, '0'), h = o.ap ? H % 12 || 12 : H; let r = '';
  for (const { k, v } of o.t) {
    if (k === 'l') r += v; else if (k === '0' || k === '.') r += v || '.'; else if (k === 'e') { const tot = day * 24 + H; r += String(v[0] === 'h' ? tot : v[0] === 'm' ? tot * 60 + M : (tot * 60 + M) * 60 + s).padStart(v.length, '0'); }
    else if (k === 'd') switch (v) {
      case 'yy': case 'y': r += p(d.getUTCFullYear() % 100); break; case 'yyy': case 'yyyy': r += d.getUTCFullYear(); break; case 'm': r += d.getUTCMonth() + 1; break; case 'mm': r += p(d.getUTCMonth() + 1); break; case 'mmm': r += MOI[d.getUTCMonth()]; break; case 'mmmm': r += MOIS[d.getUTCMonth()]; break; case 'mmmmm': r += MOIS[d.getUTCMonth()][0].toUpperCase(); break;
      case 'd': r += d.getUTCDate(); break; case 'dd': r += p(d.getUTCDate()); break; case 'ddd': r += JOU[d.getUTCDay()]; break; case 'dddd': r += JOURS[d.getUTCDay()]; break; case 'h': r += h; break; case 'hh': r += p(h); break; case 'n': r += M; break; case 'nn': r += p(M); break; case 's': r += s; break; case 'ss': r += p(s); break; case 'ap': r += H < 12 ? 'AM' : 'PM'; break;
      default: if (v[0] === 'f') r += ',' + String(ms % 1000).padStart(3, '0').slice(0, +v.slice(1));
    }
  }
  return r;
};
/* fmt(valeur, format) -> texte ; la couleur demandée par le format est ensuite dans fx.fmtColor() */
const TST = { '<': (a, b) => a < b, '>': (a, b) => a > b, '<=': (a, b) => a <= b, '>=': (a, b) => a >= b, '=': (a, b) => a === b, '<>': (a, b) => a !== b };
const fmt = (v, nf) => {
  fmtColor = null; if (v === undefined || v === null) return ''; if (typeof v === 'boolean') return v ? 'VRAI' : 'FAUX'; if (v instanceof Err) return v.toString();
  const gen = !nf || nf === 'General' || nf === '@';
  if (typeof v === 'string') { if (gen) return v; const c = compileFmt(nf), o = c[3] || (c.length === 1 && c[0].text ? c[0] : null); if (!o) return v; fmtColor = o.color; return o.t.map(t => t.k === '@' ? v : t.k === 'l' ? t.v : '').join(''); }
  if (gen) return general(v);
  const c = compileFmt(nf); let o, neg = v < 0; const x = Math.abs(v);
  if (c[0].cond) { o = c.find((q, i) => i < 3 && (q.cond ? TST[q.cond[0]](v, q.cond[1]) : true)) || c[0]; neg = neg && !(o.cond && o.cond[0][0] === '<'); }
  else if (v < 0 && c.length > 1 && !c[1].text) { o = c[1]; neg = false; } else if (v === 0 && c.length > 2 && !c[2].text) o = c[2]; else o = c[0];
  fmtColor = o.color; if (o.date) return v < 0 || v > 2958466 ? '########' : dateText(o, v); if (o.text) return general(v);
  if (!o.t.some(t => t.k === '0')) return (neg && o.t.length ? '-' : '') + o.t.map(t => t.k === 'g' ? general(x) : t.v || '').join('');
  const s = digits(o, x); return (neg && /[1-9]/.test(s) ? '-' : '') + s;
};
const isDateFmt = nf => !!nf && nf !== 'General' && compileFmt(nf)[0].date;
/* Format affiché et saisi à la française : jj/mm/aaaa, # ##0,00 */
const swapFmt = (nf, f) => nf.replace(/"[^"]*"|\\.|\[[^\]]*\]|[^"\\[]+/g, m => /^["\\[]/.test(m) ? m : f(m));
const toLocal = nf => swapFmt(nf || 'General', m => m.replace(/d/g, 'j').replace(/y/g, 'a').replace(/[.,]/g, x => x === '.' ? ',' : ' ').replace(/general/ig, 'Standard'));
const fromLocal = nf => {
  if (!nf || /^standard$/i.test(nf)) return 'General'; const q = nf.replace(/"[^"]*"|\[[^\]]*\]|\\./g, ''); if (/#,##0|\.[0#]/.test(q) || (/[yd]/i.test(q) && !/[ja]/i.test(q) && !/standard/i.test(q))) return nf;
  return swapFmt(nf, m => m.replace(/standard/ig, '\u0002').replace(/([#0?])[ \u00a0\u202f](?=[#0?])/g, '$1\u0001').replace(/,/g, '.').replace(/\u0001/g, ',').replace(/j/gi, 'd').replace(/a(?!m|\/p)/gi, 'y').replace(/\u0002/g, 'General'));
};

/* ---------- Saisie française -> valeur ---------- */
const NUMRE = /^[+-]?(\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d+)?(?:[,.](\d*))?(?:e([+-]?\d+))?$/i;
const toNum = s => { const m = NUMRE.exec(s); if (!m || (m[1] === undefined && !m[2])) return NaN; return parseFloat(s.replace(/[ \u00a0\u202f]/g, '').replace(',', '.')); };
const mkDate = (y, m, d) => { if (y < 30) y += 2000; else if (y < 100) y += 1900; if (m < 1 || m > 12 || d < 1 || y < 1900 || y > 9999) return null; const x = new Date(Date.UTC(y, m - 1, d)); return x.getUTCDate() === d ? ymd(y, m, d) : null; };
const moisNo = s => { const p = plain(s).replace('.', ''); return p.length < 3 ? 0 : p === 'juil' ? 7 : MOIS.findIndex(m => plain(m).startsWith(p)) + 1; };
/* parseInput('12,5 %') -> {v, nf?} ; v est un texte si rien d'autre n'est reconnu */
const parseInput = t => {
  if (t === '') return { v: undefined }; if (t.charCodeAt(0) === 39) return { v: t.slice(1), q: true }; const s = t.trim(), l = s.length; if (!l || l > 40 || /^0\d+$/.test(s)) return { v: t };
  let n = toNum(s); if (n === n) return { v: n, nf: /[ \u00a0\u202f]/.test(s) ? (/[,.]\d/.test(s) ? '#,##0.00' : '#,##0') : /e/i.test(s) ? '0.00E+00' : undefined };
  const u = s.toUpperCase(); if (u === 'VRAI' || u === 'TRUE') return { v: true }; if (u === 'FAUX' || u === 'FALSE') return { v: false }; if (s[0] === '#') { const e = FRI[u] || u; return Object.values(E).some(x => x.err === e) ? { v: errOf(e) } : { v: t }; }
  let m; if (m = s.match(/^(.*\d)\s*%$/)) { n = toNum(m[1].trim()); if (n === n) return { v: +(n / 100).toPrecision(15), nf: /[,.]\d/.test(s) ? '0.00%' : '0%' }; }
  if (m = s.match(/^(-?)\s*(?:€\s*(.+)|(.+?)\s*(?:€|EUR))$/i)) { n = toNum((m[2] || m[3]).trim()); if (n === n) return { v: m[1] ? -n : n, nf: '#,##0.00 "€"' }; }
  if (!/^\d/.test(s) && !/^[a-zéûô]{3,9}\.?[ -]\d{2,4}$/i.test(s)) return { v: t };
  let d = null, nf;
  if (m = s.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}|\d{2}))?(?=$| )/)) { if (m[3] || !s.includes('.')) { d = mkDate(m[3] ? +m[3] : new Date().getFullYear(), +m[2], +m[1]); nf = 'dd/mm/yyyy'; } }
  else if (m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?=$|[ T])/)) { d = mkDate(+m[1], +m[2], +m[3]); nf = 'dd/mm/yyyy'; }
  else if (m = s.match(/^(\d{1,2})(?:er)?[ -]([a-zéûô]{3,9}\.?)(?:[ -](\d{4}|\d{2}))?$/i)) { const k = moisNo(m[2]); if (k) { d = mkDate(m[3] ? +m[3] : new Date().getFullYear(), k, +m[1]); nf = m[3] ? 'd mmmm yyyy' : 'd mmm'; } }
  else if (m = s.match(/^([a-zéûô]{3,9}\.?)[ -](\d{4}|\d{2})$/i)) { const k = moisNo(m[1]); if (k) { d = mkDate(+m[2], k, 1); nf = 'mmm yy'; } }
  const rest = d !== null ? s.slice(m[0].length).trim().replace(/^T/, '') : s;
  if (rest) { m = rest.match(/^(\d{1,4})(?::|h)(\d{2})?(?::(\d{2})(?:[,.](\d+))?)?$/i); if (!m || (d !== null && m[1] > 23) || m[2] > 59 || m[3] > 59 || (!m[2] && !/h/i.test(rest))) return { v: t }; const f = (+m[1] * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) + (m[4] ? +('0.' + m[4]) : 0)) / 86400; return d !== null ? { v: d + f, nf: 'dd/mm/yyyy hh:mm' } : { v: f, nf: m[1] > 23 ? '[h]:mm' : m[3] ? 'hh:mm:ss' : 'hh:mm' }; }
  return d === null ? { v: t } : { v: d, nf };
};

/* ---------- Conversions de types ---------- */
const N = v => { if (typeof v === 'number') return v; if (v === undefined || v === null) return 0; if (typeof v === 'boolean') return +v; if (v instanceof Err) throw v; const p = parseInput(v); if (typeof p.v !== 'number') throw E.VALUE; return p.v; };
const S = v => { if (typeof v === 'string') return v; if (v === undefined || v === null) return ''; if (typeof v === 'number') return nstr(v); if (v instanceof Err) throw v; return v ? 'VRAI' : 'FAUX'; };
const Bo = v => { if (typeof v === 'boolean') return v; if (v === undefined || v === null) return false; if (typeof v === 'number') return v !== 0; if (v instanceof Err) throw v; const u = v.toUpperCase(); if (u === 'VRAI' || u === 'TRUE') return true; if (u === 'FAUX' || u === 'FALSE') return false; throw E.VALUE; };
const D = (v, d) => v === undefined ? d : N(v), I = (v, d) => Math.trunc(D(v, d));
const coll = new Intl.Collator('fr', { sensitivity: 'accent' }), rank = v => typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2, blankAs = o => typeof o === 'string' ? '' : typeof o === 'boolean' ? false : 0;
const cmp = (a, b) => { if (a instanceof Err) throw a; if (b instanceof Err) throw b; if (a === undefined) a = blankAs(b); if (b === undefined) b = blankAs(a); const x = rank(a), y = rank(b); if (x !== y) return x - y; return x === 1 ? (a === b ? 0 : coll.compare(a, b)) : a < b ? -1 : a > b ? 1 : 0; };
const norm = v => typeof v === 'string' ? v.toLowerCase() : v;

/* ---------- Analyseur ---------- */
const FN = {}, FR = {}; /* FN[anglais] = {en,fr,cat,args,desc,p,f,min,max} ; FR[français] = anglais */
const syn = m => { const e = new Error(m); e.syn = true; return e; };
const ID = /[A-Za-z_À-ÿ\\][\wÀ-ÿ.\\]*/y, CELL = /(\$?)([A-Za-z]{1,3})(\$?)(\d{1,7})(?![\wÀ-ÿ.(![])/y, COLS = /(\$?)([A-Za-z]{1,3}):(\$?)([A-Za-z]{1,3})(?![\wÀ-ÿ.(![])/y, ROWS = /(\$?)(\d{1,7}):(\$?)(\d{1,7})(?![\wÀ-ÿ.(])/y, SHQ = /'((?:[^']|'')+)'!/y, SHN = /([\wÀ-ÿ.]+)!/y;
const ERRS = /#(?:DIV\/0!|N\/A|REF!|NAME\?|NOM\?|VALUE!|VALEUR!|NUM!|NOMBRE!|NULL!|NUL!|SPILL!|PROPAGATION!|CALC!|CALCUL!|CYCLE!)/y, NFR = /\d+(?:[.,]\d+)?(?:[eE][+-]?\d+)?|[.,]\d+/y, NEN = /\d+(?:\.\d*)?(?:[eE][+-]?\d+)?|\.\d+/y, NAR = /-?\d+(?:,\d+)?/y, NAE = /-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/y, BOOL = /VRAI|TRUE|FAUX|FALSE/iy;
const PREC = { '=': 1, '<': 1, '>': 1, '<=': 1, '>=': 1, '<>': 1, '&': 2, '+': 3, '-': 3, '*': 4, '/': 4, '^': 5 };
/* Références structurées (Tableau[Colonne]) : converties en plages A1 */
const struct = (name, inner, at) => {
  const x = at.sh?.b?.sheets.flatMap(s => s.tables.map(t => ({ s, t }))).find(q => q.t.name.toLowerCase() === name.toLowerCase()); if (!x) throw syn('Tableau introuvable : ' + name);
  const g = x.t.rg, parts = inner[0] === '[' ? inner.match(/\[[^\]]*\]/g).map(p => p.slice(1, -1)) : [inner], cs = []; let r1 = g.r1 + 1, r2 = g.r2, row = false;
  for (let q of parts) {
    if (q[0] === '@') { row = true; q = q.slice(1).replace(/^\[|\]$/g, ''); } if (!q || /^#(data|donn)/i.test(q)) continue;
    if (/^#(all|tout)/i.test(q)) { r1 = g.r1; r2 = g.r2; } else if (/^#(headers|en-t)/i.test(q)) r2 = r1 = g.r1; else if (/^#(totals|totaux)/i.test(q)) r1 = r2 = g.r2; else if (/^#(this|cette)/i.test(q)) row = true;
    else { let c = g.c1; while (c <= g.c2 && fmt(peek(x.s, g.r1, c)).toLowerCase() !== q.replace(/'(.)/g, '$1').toLowerCase()) c++; if (c > g.c2) throw syn('Colonne introuvable : ' + q); cs.push(c); }
  }
  const c1 = cs.length ? Math.min(...cs) : g.c1, c2 = cs.length ? Math.max(...cs) : g.c2, sh = x.s === at.sh ? null : x.s;
  if (row) return c1 === c2 ? { t: 'r', sh, r: 0, R: false, c: c1, C: true } : { t: 'g', sh, r1: 0, r2: 0, R1: false, R2: false, c1, c2, C1: true, C2: true };
  return { t: 'g', sh, r1, r2, c1, c2, R1: true, R2: true, C1: true, C2: true };
};
/* parse('SOMME(A1;2)', {sh,r,c}, {fr:true}) -> arbre ; les coordonnées relatives sont des décalages par rapport à (r,c) */
const parse = (src, at, { fr = false } = {}) => {
  let i = 0; const hr = at.r, hc = at.c, book = at.sh?.b;
  const ws = () => { while (i < src.length && /\s/.test(src[i])) i++; }, take = re => { re.lastIndex = i; const m = re.exec(src); if (m) i = re.lastIndex; return m; };
  const mk = (d1, col, d2, row) => { const r = row - 1, c = colNum(col); if (r < 0 || r >= MR || c >= MC) throw syn('Référence hors de la feuille'); return { r: d2 ? r : r - hr, c: d1 ? c : c - hc, R: !!d2, C: !!d1 }; };
  const ref = sh => {
    let m; if (m = take(COLS)) return { t: 'g', sh, r1: 0, R1: true, r2: MR - 1, R2: true, c1: m[1] ? colNum(m[2]) : colNum(m[2]) - hc, C1: !!m[1], c2: m[3] ? colNum(m[4]) : colNum(m[4]) - hc, C2: !!m[3] };
    if (m = take(ROWS)) return { t: 'g', sh, c1: 0, C1: true, c2: MC - 1, C2: true, r1: m[1] ? m[2] - 1 : m[2] - 1 - hr, R1: !!m[1], r2: m[3] ? m[4] - 1 : m[4] - 1 - hr, R2: !!m[3] };
    const k0 = i; if (!(m = take(CELL))) return null; if (!m[1] && !m[3] && (colNum(m[2]) >= MC || +m[4] > MR || m[4] === '0')) { i = k0; return null; } const a = mk(m[1], m[2], m[3], m[4]), k = i;
    if (src[i] === ':') { i++; m = take(CELL); if (m) { const b = mk(m[1], m[2], m[3], m[4]); return { t: 'g', sh, r1: a.r, c1: a.c, R1: a.R, C1: a.C, r2: b.r, c2: b.c, R2: b.R, C2: b.C }; } i = k; }
    if (src[i] === '#') { i++; return { t: '#', sh, ...a }; } return { t: 'r', sh, ...a };
  };
  const str = () => { let s = ''; for (i++; ; i++) { if (i >= src.length) throw syn('Il manque un guillemet'); if (src[i] === '"') { if (src[i + 1] === '"') i++; else { i++; return s; } } s += src[i]; } };
  const matrix = () => { i++; const rows = [[]]; let m; for (;;) { ws(); let v; if (src[i] === '"') v = str(); else if (m = take(fr ? NAR : NAE)) v = +m[0].replace(',', '.'); else if (m = take(BOOL)) v = /^[VT]/i.test(m[0]); else throw syn('Constante matricielle invalide'); rows[rows.length - 1].push(v); ws(); const s = src[i++]; if (s === '}') return { t: 'a', rows }; if (s === ';') rows.push([]); else if (!s || !(fr ? '.\\' : ',').includes(s)) throw syn('Constante matricielle invalide'); } };
  const prim = () => {
    ws(); const ch = src[i]; if (ch === undefined) throw syn('Formule incomplète'); let m;
    if (ch === '(') { i++; const a = expr(1); ws(); if (src[i] !== ')') throw syn('Il manque une parenthèse fermante'); i++; return { t: 'p', a }; }
    if (ch === '"') return { t: 's', v: str() }; if (ch === '{') return matrix(); if (ch === '@') { i++; return prim(); }
    if (ch === '#') { if (m = take(ERRS)) return { t: 'e', v: errOf(m[0]) }; throw syn('Caractère inattendu : #'); }
    if (m = take(SHQ) || take(SHN)) { const n = m[1].replace(/''/g, "'").toLowerCase(), sh = book?.sheets.find(s => s.name.toLowerCase() === n); if (!sh) throw syn('Feuille introuvable : ' + m[1]); if (take(ERRS)) return { t: 'e', v: E.REF }; const r = ref(sh); if (r) return r; const q = take(ID); if (q) return { t: 'm', n: q[0] }; throw syn('Référence attendue après ' + m[0]); }
    if (m = ref(null)) return m; if (m = take(fr ? NFR : NEN)) return { t: 'n', v: +m[0].replace(',', '.') };
    if (m = take(ID)) {
      const id = m[0], u = id.toUpperCase().replace(/^_XLFN\.(_XLWS\.)?/, '');
      if (src[i] === '[') { const k = i; let d = 0; do { if (src[i] === '[') d++; if (src[i] === ']') d--; i++; } while (d && i < src.length); return struct(id, src.slice(k + 1, i - 1), at); }
      const k = i; ws(); if (src[i] === '(') {
        i++; const n = (fr && FR[u]) || (FN[u] ? u : FR[u]) || u, a = []; ws(); if (src[i] === ')') i++; else for (;;) { ws(); a.push(src[i] === ';' || src[i] === ')' || src[i] === ',' ? { t: 'x' } : expr(1)); ws(); const s = src[i++]; if (s === ')') break; if (s !== ';' && s !== ',') throw syn(s ? 'Caractère inattendu : ' + s : 'Il manque une parenthèse fermante'); }
        if (n === 'ANCHORARRAY' && a[0]?.t === 'r') return { ...a[0], t: '#' }; if (n === 'SINGLE' && a.length === 1) return a[0]; return n === 'TRUE' || n === 'FALSE' ? { t: 'b', v: n === 'TRUE' } : { t: 'f', n, a };
      }
      i = k; if (u === 'VRAI' || u === 'TRUE') return { t: 'b', v: true }; if (u === 'FAUX' || u === 'FALSE') return { t: 'b', v: false }; return { t: 'm', n: id };
    }
    throw syn('Caractère inattendu : ' + ch);
  };
  const post = a => { for (;;) { ws(); if (src[i] === '%') { i++; a = { t: '%', a }; } else if (src[i] === ':' && 'fr#gmp'.includes(a.t)) { i++; a = { t: ':', a, b: prim() }; } else return a; } };
  const un = () => { ws(); const c = src[i]; if (c === '-' || c === '+') { i++; return { t: 'u', o: c, a: un() }; } return post(prim()); };
  const op = () => { ws(); const t = src.substr(i, 2); if (t === '<=' || t === '>=' || t === '<>') return t; return PREC[src[i]] ? src[i] : null; };
  const expr = min => { let a = un(); for (;;) { const o = op(); if (!o || PREC[o] < min) return a; i += o.length; a = { t: 'o', o, a, b: expr(PREC[o] + 1) }; } };
  if (src[0] === '=') i = 1; const a = expr(1); ws(); if (i < src.length) throw syn(src[i] === ')' ? 'Parenthèse fermante en trop' : 'Caractère inattendu : ' + src[i]); return a;
};

/* ---------- Écriture d'un arbre : m = 'fr' | 'en' | 'xl' (préfixes _xlfn) | 'k' (clé de gabarit) ---------- */
const XLFN = new Set('CONCAT TEXTJOIN IFS SWITCH MAXIFS MINIFS XLOOKUP XMATCH UNIQUE SORTBY SEQUENCE VSTACK HSTACK TAKE DROP TEXTBEFORE TEXTAFTER TEXTSPLIT STDEV.S STDEV.P VAR.S VAR.P RANK.EQ RANK.AVG PERCENTILE.INC PERCENTILE.EXC QUARTILE.INC QUARTILE.EXC MODE.SNGL DAYS ISOWEEKNUM IFNA XOR NUMBERVALUE FORMULATEXT ISFORMULA SHEET SHEETS CEILING.MATH FLOOR.MATH NORM.DIST NORM.S.DIST NORM.INV NORM.S.INV UNICHAR UNICODE ARABIC BASE DECIMAL COVARIANCE.P'.split(' '));
const print = (a, m, hr, hc) => {
  const fr = m === 'fr', K = m === 'k', p = x => print(x, m, hr, hc), sh = s => !s ? '' : K ? '#' + s.id + '!' : quote(s.name) + '!';
  const cell = (r, c, R, C) => { if (K) return (R ? 'R' : 'r') + r + (C ? 'C' : 'c') + c; if (!R) r += hr; if (!C) c += hc; return r < 0 || c < 0 || r >= MR || c >= MC ? '#REF!' : addr(r, c, R, C); };
  if (a.sh?.dead && !K) return '#REF!';
  switch (a.t) {
    case 'n': return fr ? nstr(a.v) : String(a.v).replace('e', 'E'); case 's': return '"' + a.v.replace(/"/g, '""') + '"'; case 'b': return fr ? (a.v ? 'VRAI' : 'FAUX') : a.v ? 'TRUE' : 'FALSE'; case 'e': return fr ? a.v.toString() : a.v.err;
    case 'r': return sh(a.sh) + cell(a.r, a.c, a.R, a.C); case '#': { const x = sh(a.sh) + cell(a.r, a.c, a.R, a.C); return m === 'xl' ? '_xlfn.ANCHORARRAY(' + x + ')' : x + '#'; }
    case 'g': {
      if (!K && a.R1 && a.R2 && a.r1 === 0 && a.r2 === MR - 1) { const x = a.C1 ? a.c1 : a.c1 + hc, y = a.C2 ? a.c2 : a.c2 + hc; return x < 0 || y < 0 || x >= MC || y >= MC ? '#REF!' : sh(a.sh) + (a.C1 ? '$' : '') + colName(x) + ':' + (a.C2 ? '$' : '') + colName(y); }
      if (!K && a.C1 && a.C2 && a.c1 === 0 && a.c2 === MC - 1) { const x = a.R1 ? a.r1 : a.r1 + hr, y = a.R2 ? a.r2 : a.r2 + hr; return x < 0 || y < 0 || x >= MR || y >= MR ? '#REF!' : sh(a.sh) + (a.R1 ? '$' : '') + (x + 1) + ':' + (a.R2 ? '$' : '') + (y + 1); }
      const x = cell(a.r1, a.c1, a.R1, a.C1), y = cell(a.r2, a.c2, a.R2, a.C2); return x === '#REF!' || y === '#REF!' ? '#REF!' : sh(a.sh) + x + ':' + y;
    }
    case 'm': return K ? a.n.toLowerCase() : a.n; case 'p': return '(' + p(a.a) + ')'; case 'u': return a.o + p(a.a); case '%': return p(a.a) + '%'; case ':': return p(a.a) + ':' + p(a.b); case 'x': return ''; case 'o': return p(a.a) + a.o + p(a.b);
    case 'a': return '{' + a.rows.map(r => r.map(v => p({ t: typeof v === 'number' ? 'n' : typeof v === 'string' ? 's' : 'b', v })).join(fr ? '.' : ',')).join(';') + '}';
    case 'f': { const d = FN[a.n], n = fr && d ? d.fr : m === 'xl' ? (a.n === 'FILTER' || a.n === 'SORT' ? '_xlfn._xlws.' + a.n : XLFN.has(a.n) ? '_xlfn.' + a.n : a.n) : a.n; return n + '(' + a.a.map(p).join(fr ? ';' : ',') + ')'; }
  }
};

/* ---------- Gabarits (formules partagées) ---------- */
const tpls = new Map(); let tplCount = 0;
const mkTpl = ast => {
  const key = print(ast, 'k'); let t = tpls.get(key); if (t) return t; t = { id: ++tplCount, ast, key, ev: null, refs: [], names: [], vol: false, sub: false };
  const w = a => {
    if (a.t === 'r' || a.t === '#') t.refs.push({ sh: a.sh, r1: a.r, r2: a.r, c1: a.c, c2: a.c, R1: a.R, R2: a.R, C1: a.C, C2: a.C }); else if (a.t === 'g') t.refs.push(a); else if (a.t === 'm') t.names.push(a.n);
    else if (a.t === 'f') { if (/^(TODAY|NOW|RAND|RANDBETWEEN|OFFSET|INDIRECT)$/.test(a.n)) t.vol = true; if (a.n === 'SUBTOTAL') t.sub = true; a.a.forEach(w); return; }
    if (a.a) w(a.a); if (a.b) w(a.b);
  };
  w(ast); tpls.set(key, t); return t;
};
/* Formule illisible ou inconnue, gardée telle quelle avec sa valeur en cache */
const rawTpl = s => { const k = 'raw:' + s; let t = tpls.get(k); if (!t) tpls.set(k, t = { id: ++tplCount, ast: { t: 'x' }, key: k, raw: s, refs: [], names: [], vol: false, sub: false }); return t; };
const formula = (text, at, o) => mkTpl(parse(text, at, o));
const unknown = a => a.t === 'f' ? !FN[a.n] || a.a.some(unknown) : !!((a.a && unknown(a.a)) || (a.b && unknown(a.b)));
const safe = (s, at) => { try { const a = parse(s, at); return unknown(a) ? rawTpl(s.replace(/^=/, '')) : mkTpl(a); } catch (e) { if (!e.syn) throw e; return rawTpl(s.replace(/^=/, '')); } };
const ftext = (t, r, c, m = 'fr') => '=' + (t.raw || print(t.ast, m, r, c));

/* ---------- Évaluation ---------- */
let cS = null, cR = 0, cC = 0, depth = 0, gen = 0, busy = 0, cyc = null; const PEND = { pend: 1 }, LIM = 120, need = [];
const peek = (sh, r, c) => { const k = sh.ch.get(c * 4096 + (r >> 8)); return k ? k.v[r & 255] : undefined; };
const demand = (sh, r, c, k, i) => { if (k.d[i] === 2) { cyc ||= { sh, r, c }; throw E.CYCLE; } if (depth < LIM) evalCell(sh, r, c, k, i); else { need.push([sh, r, c]); throw PEND; } };
const get = (sh, r, c) => { const k = sh.ch.get(c * 4096 + (r >> 8)); if (k === undefined) return undefined; const i = r & 255; if (k.d !== null && k.d[i] !== 0) demand(sh, r, c, k, i); return k.v[i]; };
/* Parcourt les blocs existants d'une plage : f(bloc, première ligne du bloc, i min, i max, colonne) */
const blocks = (x, f) => { const sh = x.sh, r2 = Math.min(x.r2, sh.maxR), c2 = Math.min(x.c2, sh.maxC), b1 = x.r1 >> 8, b2 = r2 >> 8; for (let c = x.c1; c <= c2; c++) for (let b = b1; b <= b2; b++) { const k = sh.ch.get(c * 4096 + b); if (k) f(k, b << 8, b === b1 ? x.r1 & 255 : 0, b === b2 ? r2 & 255 : 255, c); } };
/* Calcule d'abord toutes les cellules en attente d'une plage, pour la lire ensuite sans contrôle. */
const prep = x => {
  if (!busy) return; let wait = false;
  blocks(x, (k, r0, lo, hi, c) => { for (let i = lo; i <= hi && k.d !== null; i++) if (k.d[i] !== 0) { if (k.d[i] === 2 || depth < LIM) demand(x.sh, r0 + i, c, k, i); else { need.push([x.sh, r0 + i, c]); wait = true; } } });
  if (wait) throw PEND;
};
/* each(valeur|plage|matrice, f(v,ligne,colonne)) : colonne par colonne, sans les cellules vides pour une plage */
const each = (x, f) => {
  if (x instanceof Rng) { prep(x); blocks(x, (k, r0, lo, hi, c) => { const v = k.v; for (let i = lo; i <= hi; i++) { const q = v[i]; if (q !== undefined) f(q, r0 + i, c); } }); }
  else if (x instanceof Arr) { for (let i = 0; i < x.a.length; i++) f(x.a[i], i / x.w | 0, i % x.w); } else f(x, 0, 0);
};
const toArr = x => {
  if (x instanceof Arr) return x; if (!(x instanceof Rng)) return new Arr(1, 1, [x]);
  const H = x.r2 < MR - 1 ? x.h : Math.max(1, x.sh.maxR - x.r1 + 1), W = x.c2 < MC - 1 ? x.w : Math.max(1, x.sh.maxC - x.c1 + 1); if (H * W > 4e6) throw E.VALUE;
  const a = new Array(H * W).fill(undefined); each(x, (v, r, c) => { a[(r - x.r1) * W + c - x.c1] = v; }); return new Arr(H, W, a);
};
const one = v => v instanceof Rng ? (v.r1 === v.r2 && v.c1 === v.c2 ? get(v.sh, v.r1, v.c1) : toArr(v)) : v instanceof Arr && v.a.length === 1 ? v.a[0] : v;
const sc = v => { v = one(v); return v instanceof Arr ? v.a[0] : v; };
const guard = f => { try { return f(); } catch (e) { if (e instanceof Err) return e; throw e; } };
/* Diffusion d'une fonction scalaire sur des matrices ; mask[i] = false : argument laissé tel quel */
const lift = (f, args, mask) => {
  let h = 1, w = 1, any = false; args = args.map((a, i) => { if (mask && !mask[i]) return a; a = one(a); if (a instanceof Arr) { any = true; h = Math.max(h, a.h); w = Math.max(w, a.w); } return a; }); if (!any) return f(...args);
  const out = new Array(h * w), L = args.map((a, i) => a instanceof Arr && !(mask && !mask[i]));
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) out[r * w + c] = guard(() => { const v = f(...args.map((a, i) => { if (!L[i]) return a; const y = a.h === 1 ? 0 : r, x = a.w === 1 ? 0 : c; if (y >= a.h || x >= a.w) throw E.NA; return a.a[y * a.w + x]; })); return typeof v === 'object' ? sc(v) : v; });
  return new Arr(h, w, out);
};
const pow = (a, b) => { const x = N(a), y = N(b); if (x === 0 && y === 0) throw E.NUM; if (x === 0 && y < 0) throw E.DIV; const v = x ** y; if (v !== v) throw E.NUM; return v; };
const OPS = {
  '+': (a, b) => N(a) + N(b), '-': (a, b) => N(a) - N(b), '*': (a, b) => N(a) * N(b), '/': (a, b) => { const x = N(a), y = N(b); if (y === 0) throw E.DIV; return x / y; }, '^': pow, '&': (a, b) => S(a) + S(b),
  '=': (a, b) => cmp(a, b) === 0, '<>': (a, b) => cmp(a, b) !== 0, '<': (a, b) => cmp(a, b) < 0, '>': (a, b) => cmp(a, b) > 0, '<=': (a, b) => cmp(a, b) <= 0, '>=': (a, b) => cmp(a, b) >= 0,
};
const isAbs = a => { switch (a.t) { case 'r': return a.R && a.C; case 'g': return a.R1 && a.R2 && a.C1 && a.C2; case 'm': case '#': case ':': return false; case 'f': return !/^(TODAY|NOW|RAND|RANDBETWEEN|OFFSET|INDIRECT|ROW|COLUMN|SUBTOTAL)$/.test(a.n) && a.a.every(isAbs); default: return (!a.a || isAbs(a.a)) && (!a.b || isAbs(a.b)); } };
/* comp(arbre) -> fermeture qui renvoie une valeur ; sa propriété .rg, si elle existe, renvoie une plage (argument passé par référence). */
const comp = a => {
  switch (a.t) {
    case 'n': case 's': case 'b': { const v = a.v; return () => v; } case 'x': return () => undefined; case 'e': { const v = a.v; return () => { throw v; }; }
    case 'p': return comp(a.a); case 'a': { const v = new Arr(a.rows.length, a.rows[0].length, a.rows.flat()); return () => v; }
    case 'r': { const { sh, r, c, R, C } = a, chk = (s, y, x) => { if (y < 0 || x < 0 || y >= MR || x >= MC || s.dead) throw E.REF; }, f = () => { const s = sh || cS, y = R ? r : cR + r, x = C ? c : cC + c; chk(s, y, x); return get(s, y, x); }; f.rg = () => { const s = sh || cS, y = R ? r : cR + r, x = C ? c : cC + c; chk(s, y, x); return new Rng(s, y, x, y, x); }; return f; }
    case 'g': { const { sh, r1, c1, r2, c2, R1, C1, R2, C2 } = a, f = () => { const s = sh || cS; let p = R1 ? r1 : cR + r1, q = R2 ? r2 : cR + r2, c = C1 ? c1 : cC + c1, d = C2 ? c2 : cC + c2; if (p > q) [p, q] = [q, p]; if (c > d) [c, d] = [d, c]; if (p < 0 || c < 0 || q >= MR || d >= MC || s.dead) throw E.REF; return new Rng(s, p, c, q, d); }; f.rg = f; return f; }
    case '#': { const g = comp({ ...a, t: 'r' }).rg, f = () => { const x = g(); get(x.sh, x.r1, x.c1); const p = x.sh.sp.get(x.r1 * MC + x.c1); return p ? new Rng(x.sh, x.r1, x.c1, x.r1 + p[0] - 1, x.c1 + p[1] - 1) : x; }; f.rg = f; return f; }
    case 'm': { const n = a.n, f = () => { const d = findName(cS.b, n, cS); if (!d) throw E.NAME; const e = d.t.ev ||= comp(d.t.ast); return (e.rg || e)(); }, g = () => { const v = f(); return v instanceof Rng && v.r1 === v.r2 && v.c1 === v.c2 ? get(v.sh, v.r1, v.c1) : v; }; g.rg = f; return g; }
    case ':': { const x = comp(a.a), y = comp(a.b), f = () => { const p = (x.rg || x)(), q = (y.rg || y)(); if (!(p instanceof Rng && q instanceof Rng) || p.sh !== q.sh) throw E.REF; return new Rng(p.sh, Math.min(p.r1, q.r1), Math.min(p.c1, q.c1), Math.max(p.r2, q.r2), Math.max(p.c2, q.c2)); }; f.rg = f; return f; }
    case 'u': { const x = comp(a.a); if (a.o === '+') return x; const f = v => -N(v); return () => { const v = x(); return typeof v === 'number' ? -v : lift(f, [v]); }; } case '%': { const x = comp(a.a), f = v => N(v) / 100; return () => lift(f, [x()]); }
    case 'o': {
      const x = comp(a.a), y = comp(a.b), f = OPS[a.o], go = (p, q) => typeof p !== 'object' && typeof q !== 'object' ? f(p, q) : lift(f, [p, q]); /* cas numériques directs pour les opérations courantes */
      if (a.o === '+') return () => { const p = x(), q = y(); return typeof p === 'number' && typeof q === 'number' ? p + q : go(p, q); }; if (a.o === '-') return () => { const p = x(), q = y(); return typeof p === 'number' && typeof q === 'number' ? p - q : go(p, q); };
      if (a.o === '*') return () => { const p = x(), q = y(); return typeof p === 'number' && typeof q === 'number' ? p * q : go(p, q); }; return () => go(x(), y());
    }
    case 'f': {
      const d = FN[a.n]; if (!d) return () => { throw E.NAME; }; const n = a.a.length, A = a.a.map(comp), p = d.p; if (n < d.min || n > d.max) return () => { throw E.VALUE; };
      if (p === 'z') { const f = () => d.f(...A); f.rg = f; return f; }
      const raw = A.map((x, i) => p[Math.min(i, p.length - 1)] === 'r'), R = A.map((x, i) => raw[i] && x.rg ? x.rg : x), mask = raw.map(x => !x), anyS = mask.includes(true); let f;
      if (!anyS) f = () => { const v = new Array(n); for (let i = 0; i < n; i++) v[i] = R[i](); return d.f(...v); };
      else f = () => { const v = new Array(n); let l = false; for (let i = 0; i < n; i++) { v[i] = R[i](); if (mask[i] && (v[i] instanceof Rng || v[i] instanceof Arr)) l = true; } return l ? lift(d.f, v, mask) : d.f(...v); };
      if (raw.includes(true) && isAbs(a)) { /* agrégat sur références absolues : une seule évaluation par recalcul */ const g = f, m = {}; f = () => { if (busy && m.g === gen && m.s === cS) { if (m.v instanceof Err) throw m.v; return m.v; } const v = guard(g); m.g = gen; m.s = cS; m.v = v; if (v instanceof Err) throw v; return v; }; }
      f.rg = f; return f;
    }
  }
};
const findName = (b, n, sh) => { n = n.toLowerCase(); return b.names.find(x => x.n.toLowerCase() === n && x.sh === sh) || b.names.find(x => x.n.toLowerCase() === n && !x.sh); };
/* Évalue un gabarit dans le contexte d'une cellule, hors graphe (règles, validations, assistant). */
const evalAt = (t, sh, r, c) => { const s = [cS, cR, cC]; cS = sh; cR = r; cC = c; try { return guard(() => one((t.ev ||= comp(t.ast))())); } finally { [cS, cR, cC] = s; } };
/* k.n = cellules du bloc encore en attente ; à zéro le bloc redevient lisible sans contrôle */
const done = (k, i) => { k.d[i] = 0; if (--k.n <= 0) k.d = null; };
const evalCell = (sh, r, c, k, i) => {
  const t = k.f && k.f[i]; if (!t || t.raw) { done(k, i); return; }
  const pS = cS, pR = cR, pC = cC; cS = sh; cR = r; cC = c; depth++; k.d[i] = 2; let v;
  try { v = one((t.ev ||= comp(t.ast))()); if (v === undefined) v = 0; else if (typeof v === 'number' && !isFinite(v)) v = E.NUM; }
  catch (e) { if (e instanceof Err) v = e; else { k.d[i] = 1; if (e instanceof RangeError) v = E.CALC; else throw e; } } finally { cS = pS; cR = pR; cC = pC; depth--; }
  done(k, i); if (v instanceof Arr || (sh.sp.size && sh.sp.has(r * MC + c))) v = spill(sh, r, c, v); k.v[i] = v; k.j = null;
};

/* ---------- Tableaux dynamiques : sh.sp = ancre -> [hauteur, largeur, bloqué] ---------- */
let runs = null, spills = 0;
const spill = (sh, r, c, v) => {
  const key = r * MC + c, old = sh.sp.get(key), A = v instanceof Arr, h = A ? v.h : 1, w = A ? v.w : 1, own = (y, x) => old && !old[2] && y < r + old[0] && x < c + old[1]; let ok = r + h <= MR && c + w <= MC;
  if (ok) out: for (let y = r; y < r + h; y++) for (let x = c; x < c + w; x++) { if (y === r && x === c) continue; const q = sh.ch.get(x * 4096 + (y >> 8)), j = y & 255; if (q && ((q.v[j] !== undefined && !own(y, x)) || (q.f && q.f[j]))) { ok = false; break out; } }
  const H = Math.max(ok ? h : 1, old ? old[0] : 1), W = Math.max(ok ? w : 1, old ? old[1] : 1); let chg = false;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { if (!x && !y) continue; const inN = ok && y < h && x < w, inO = old && !old[2] && y < old[0] && x < old[1]; if (!inN && !inO) continue; const n = inN ? v.a[y * w + x] ?? 0 : undefined, q = chunk(sh, r + y, c + x), j = (r + y) & 255; if (q.v[j] !== n) { q.v[j] = n; q.j = null; chg = true; } if (inN) grow(sh, r + y, c + x); }
  if (h * w > 1) sh.sp.set(key, [ok ? h : 1, ok ? w : 1, !ok]); else sh.sp.delete(key);
  if (chg && runs && spills++ < 500) { gen++; for (let x = 0; x < W; x++) hit(sh.b, sh, c + x, r, r + H - 1, key); }
  return ok ? (A ? v.a[0] ?? 0 : v) : E.SPILL;
};

/* ---------- Graphe implicite et recalcul ----------
   Pour chaque gabarit on connaît l'encadrement de ses cellules hôtes. « Qui dépend de X ? » se résout en inversant ses références : aucune arête n'est stockée. */
const reg = (sh, t, r, c) => { let b = sh.tp.get(t); if (!b) { b = { t, sh, r1: r, r2: r, c1: c, c2: c }; sh.tp.set(t, b); sh.b.dep = null; } else { if (r < b.r1) b.r1 = r; if (r > b.r2) b.r2 = r; if (c < b.c1) b.c1 = c; if (c > b.c2) b.c2 = c; } };
const rereg = sh => { sh.tp = new Map(); sh.b.dep = null; for (const [q, k] of sh.ch) if (k.f) { const c = q >> 12, b = (q & 4095) << 8; for (let i = 0; i < 256; i++) if (k.f[i]) reg(sh, k.f[i], b + i, c); } sh.stale = false; };
const allRefs = (b, t, sh, lvl = 0) => { let o = t.refs; if (lvl < 5) for (const n of t.names) { const d = findName(b, n, sh); if (d) o = o.concat(allRefs(b, d.t, sh, lvl + 1)); } return o; };
const deps = b => {
  if (b.dep) return b.dep; const m = b.dep = new Map(); b.vol = [];
  for (const sh of b.sheets) for (const x of sh.tp.values()) { if (x.t.vol || x.t.names.some(n => findName(b, n, sh)?.t.vol)) b.vol.push(x); for (const f of allRefs(b, x.t, sh)) { const s = f.sh || sh; let l = m.get(s); if (!l) m.set(s, l = []); l.push({ x, f, abs: f.R1 && f.R2 && f.C1 && f.C2, g: 0 }); } }
  return m;
};
let marked = [];
/* Marque les cellules hôtes de t (ou toute formule si t est absent) et empile les plages verticales nouvellement marquées */
const markRun = (sh, c, r1, r2, t, skip) => {
  for (let b = r1 >> 8; b <= r2 >> 8; b++) {
    const k = sh.ch.get(c * 4096 + b); if (!k || !k.f) continue; const lo = b === r1 >> 8 ? r1 & 255 : 0, hi = b === r2 >> 8 ? r2 & 255 : 255; let s = -1;
    for (let i = lo; i <= hi + 1; i++) { const f = i <= hi && k.f[i]; if (f && (!t || f === t) && !(k.d && k.d[i]) && ((b << 8) + i) * MC + c !== skip) { if (!k.d) { k.d = new Uint8Array(256); k.n = 0; marked.push(k); } k.d[i] = 1; k.n++; if (s < 0) s = i; } else if (s >= 0) { runs.push([sh, c, (b << 8) + s, (b << 8) + i - 1]); s = -1; } }
  }
};
/* Intervalle des hôtes h (dans [x1,x2]) dont la référence [a,b] (A,B : absolue ?) coupe [lo,hi] */
const span = (a, b, A, B, lo, hi, x1, x2) => {
  if (A && B) return Math.min(a, b) <= hi && Math.max(a, b) >= lo ? [x1, x2] : null; if (!A && !B) return [Math.max(x1, lo - Math.max(a, b)), Math.min(x2, hi - Math.min(a, b))];
  const f = A ? a : b, d = A ? b : a; if (f < lo) return [Math.max(x1, lo - d), x2]; if (f > hi) return [x1, Math.min(x2, hi - d)]; return [x1, x2];
};
const hit = (b, sh, c, r1, r2, skip = -1) => {
  const l = deps(b).get(sh); if (!l) return;
  for (const e of l) {
    const f = e.f, x = e.x; if (e.abs) { if (e.g === gen || f.c1 > c || f.c2 < c || f.r1 > r2 || f.r2 < r1) continue; e.g = gen; for (let y = x.c1; y <= x.c2; y++) markRun(x.sh, y, x.r1, x.r2, x.t, skip); continue; }
    const H = span(f.c1, f.c2, f.C1, f.C2, c, c, x.c1, x.c2); if (!H || H[0] > H[1]) continue; const V = span(f.r1, f.r2, f.R1, f.R2, r1, r2, x.r1, x.r2); if (!V || V[0] > V[1]) continue; if (!f.R1 && !f.R2) { for (let y = H[0]; y <= H[1]; y++) markRun(x.sh, y, V[0], V[1], x.t, skip); continue; }
    /* bornes absolues : l'intervalle déjà marqué pour cette colonne n'est pas reparcouru */
    if (e.g !== gen) { e.g = gen; e.m = new Map(); } for (let y = H[0]; y <= H[1]; y++) { const o = e.m.get(y); let [a, b] = V; if (o) { if (a >= o[0] && b <= o[1]) continue; if (a <= o[1] + 1 && b >= o[0] - 1) { if (a < o[0]) markRun(x.sh, y, a, o[0] - 1, x.t, skip); if (b > o[1]) markRun(x.sh, y, o[1] + 1, b, x.t, skip); e.m.set(y, [Math.min(a, o[0]), Math.max(b, o[1])]); continue; } } markRun(x.sh, y, a, b, x.t, skip); e.m.set(y, [a, b]); }
  }
};
/* Évalue une cellule ; les chaînes de dépendance trop longues passent par une pile explicite */
const solve = (sh, r, c) => { const st = [[sh, r, c]]; while (st.length) { const [s, y, x] = st[st.length - 1], k = s.ch.get(x * 4096 + (y >> 8)), i = y & 255; if (!k || !k.d || k.d[i] === 0) { st.pop(); continue; } try { evalCell(s, y, x, k, i); st.pop(); } catch (e) { if (e !== PEND) throw e; k.d[i] = 2; for (const n of need) st.push(n); need.length = 0; } } };
const dropSpill = (b, sh, key, p) => { const r = key / MC | 0, c = key % MC; sh.sp.delete(key); if (p[2]) return; for (let y = 0; y < p[0]; y++) for (let x = 0; x < p[1]; x++) if (x || y) { const q = chunk(sh, r + y, c + x), j = (r + y) & 255; if (q.f && q.f[j]) continue; if (!sh.user?.has((r + y) * MC + c + x)) { q.v[j] = undefined; q.j = null; } } for (let x = 0; x < p[1]; x++) hit(b, sh, c + x, r, r + p[0] - 1); };
/* calc(classeur, [[feuille,colonne,l1,l2]…] | 'all', {sub, undo}) */
const calc = (b, chg, o = {}) => {
  for (const s of b.sheets) if (s.stale) rereg(s); gen++; runs = []; marked = []; cyc = null; spills = 0; lk.clear(); lastSum.sh = null; deps(b); busy++; depth = 0; need.length = 0;
  try {
    if (chg === 'all') { for (const s of b.sheets) for (const x of s.tp.values()) for (let c = x.c1; c <= x.c2; c++) markRun(s, c, x.r1, x.r2, x.t); }
    else {
      if (!o.undo) for (const [sh, c, r1, r2] of chg) if (sh.sp.size) for (const [key, p] of [...sh.sp]) { const r = key / MC | 0, k = key % MC; if (c < k || c >= k + p[1] || r2 < r || r1 >= r + p[0]) continue; /* saisie dans une zone propagée : elle bloque la propagation */ sh.user = new Set(); for (const [s, x, a, z] of chg) if (s === sh) for (let y = Math.max(a, r); y <= Math.min(z, r + p[0]); y++) sh.user.add(y * MC + x); dropSpill(b, sh, key, p); sh.user = null; markRun(sh, k, r, r); }
      for (const [sh, c, r1, r2] of chg) { markRun(sh, c, r1, r2); hit(b, sh, c, r1, r2); }
    }
    for (const s of b.sheets) for (const [key, p] of s.sp) if (p[2] || o.undo) markRun(s, key % MC, key / MC | 0, key / MC | 0);
    for (const x of b.vol) for (let c = x.c1; c <= x.c2; c++) markRun(x.sh, c, x.r1, x.r2, x.t); if (o.sub) for (const s of b.sheets) for (const x of s.tp.values()) if (x.t.sub) for (let c = x.c1; c <= x.c2; c++) markRun(s, c, x.r1, x.r2, x.t);
    let h = 0; for (let q = 0; q < runs.length; q++) { for (; h < runs.length; h++) hit(b, ...runs[h]); const [sh, c, r1, r2] = runs[q]; for (let r = r1; r <= r2; r++) { const k = sh.ch.get(c * 4096 + (r >> 8)); if (k?.d && k.d[r & 255]) solve(sh, r, c); } }
  } finally { busy--; for (const k of marked) k.d = null; b.cycle = cyc; marked = []; runs = null; lk.clear(); lastSum.sh = null; b.n = (b.n || 0) + 1; }
};

/* ---------- Index de recherche (valables le temps d'un calcul, créés dès la 3e recherche dans la même plage) ---------- */
const lk = new Map();
const rkey = x => x.sh.id + ',' + x.r1 + ',' + x.c1 + ',' + x.r2 + ',' + x.c2;
/* Même fonction à critères, mêmes plages, mêmes critères : un seul calcul */
const cached = (id, a, f) => { if (!busy) return f(); let q = id; for (const x of a) { if (x instanceof Arr) return f(); q += '|' + (x instanceof Rng ? rkey(x) : typeof x + x); } const e = lk.get(q); if (e) return e.v; const v = f(); lk.set(q, { v }); return v; };
const index = x => { if (!busy || !(x instanceof Rng)) return null; const q = rkey(x); let e = lk.get(q); if (!e) lk.set(q, e = { n: 0, m: null }); if (++e.n < 3) return null; if (!e.m) { const m = e.m = new Map(), h = x.h; each(x, (v, r, c) => { v = norm(v); const o = (c - x.c1) * h + r - x.r1, l = m.get(v); if (l) l.push(o); else m.set(v, [o]); }); } return e.m; };
const wild = s => /[*?~]/.test(s), wre = s => new RegExp('^' + s.replace(/~([*?~])|([*?])|[.+^${}()|[\]\\/]/g, (m, e, w) => e ? '\\' + e : w ? (w === '*' ? '[^]*' : '[^]') : '\\' + m) + '$', 'i');
/* Position (0…) d'une valeur dans une ligne ou une colonne ; mode 0 exact, 1 inférieur ou égal, -1 supérieur ou égal */
const find = (x, v, mode, wc = true, back = false) => {
  if (v instanceof Err) throw v; if (v === undefined) v = 0; let len, at; if (x instanceof Rng) { if (x.h > 1 && x.w > 1) throw E.NA; prep(x); if (x.w === 1) { len = Math.min(x.h, Math.max(0, x.sh.maxR - x.r1 + 1)); at = i => peek(x.sh, x.r1 + i, x.c1); } else { len = Math.min(x.w, Math.max(0, x.sh.maxC - x.c1 + 1)); at = i => peek(x.sh, x.r1, x.c1 + i); } } else { const a = toArr(x).a; len = a.length; at = i => a[i]; }
  if (mode === 0) {
    if (wc && typeof v === 'string' && wild(v)) { const re = wre(v); for (let i = 0; i < len; i++) { const q = at(i); if (typeof q === 'string' && re.test(q)) return i; } return -1; } const n = norm(v); if (back) { for (let i = len - 1; i >= 0; i--) if (norm(at(i)) === n) return i; return -1; }
    const ix = index(x); if (ix) { const l = ix.get(n); return l ? l[0] : -1; } for (let i = 0; i < len; i++) if (norm(at(i)) === n) return i; return -1;
  }
  const rv = rank(v), bad = q => q === undefined || q instanceof Err || rank(q) !== rv; let b = -1;
  if (mode === 1) { let lo = 0, hi = len - 1; while (lo <= hi) { const m = (lo + hi) >> 1; let k = m; while (k > lo && bad(at(k))) k--; if (bad(at(k))) { lo = m + 1; continue; } if (cmp(at(k), v) <= 0) { b = k; lo = m + 1; } else hi = k - 1; } return b; }
  for (let i = 0; i < len; i++) { const q = at(i); if (bad(q)) continue; if (cmp(q, v) >= 0) b = i; else break; } return b;
};
/* Critère de NB.SI, SOMME.SI, filtres… -> {ok(v), eq?} */
const crit = c => {
  if (c instanceof Err) return { ok: v => v === c, eq: c }; if (c === undefined) c = 0; if (typeof c !== 'string') return { ok: v => v === c, eq: c };
  const m = c.match(/^(<=|>=|<>|=|<|>)?([^]*)$/), op = m[1] || '=', s = m[2], p = s === '' ? undefined : parseInput(s).v, num = typeof p === 'number';
  if (op === '=' || op === '<>') { let f, eq; if (s === '') f = m[1] ? v => v === undefined : v => v === undefined || v === ''; else if (num || typeof p === 'boolean') { f = v => v === p || (typeof v === 'string' && toNum(v) === p); eq = p; } else if (wild(s)) { const r = wre(s); f = v => typeof v === 'string' && r.test(v); } else { const l = s.toLowerCase(); f = v => typeof v === 'string' ? v.toLowerCase() === l : v instanceof Err && v.toString().toLowerCase() === l; eq = l; } return op === '=' ? { ok: f, eq } : { ok: v => !f(v) }; }
  const t = TST[op]; return num ? { ok: v => typeof v === 'number' && t(v, p) } : { ok: v => typeof v === 'string' && t(coll.compare(v, s), 0) };
};
/* Appelle f(décalage ligne, décalage colonne) pour chaque position satisfaisant toutes les paires plage/critère */
const ifs = (a, f) => {
  const P = []; for (let i = 0; i < a.length; i += 2) { const x = a[i]; if (!(x instanceof Rng) && !(x instanceof Arr)) throw E.VALUE; if (x instanceof Rng) prep(x); P.push([x, crit(sc(a[i + 1])), x instanceof Rng ? (r, c) => peek(x.sh, x.r1 + r, x.c1 + c) : (r, c) => x.a[r * x.w + c]]); }
  const h = P[0][0].h, w = P[0][0].w; for (const p of P) if (p[0].h !== h || p[0].w !== w) throw E.VALUE; const test = (r, c, no) => { for (const p of P) if (p !== no && !p[1].ok(p[2](r, c))) return; f(r, c); };
  for (const p of P) if (p[1].eq !== undefined) { const ix = index(p[0]); if (!ix) continue; let l = ix.get(p[1].eq) || []; if (typeof p[1].eq === 'number') { const t = ix.get(String(p[1].eq)); if (t) l = l.concat(t); } for (const o of l) test(o % h, o / h | 0, p); return; }
  let H = 0, W = 0; for (const [x] of P) { H = Math.max(H, x instanceof Rng ? Math.min(x.h, x.sh.maxR - x.r1 + 1) : x.h); W = Math.max(W, x instanceof Rng ? Math.min(x.w, x.sh.maxC - x.c1 + 1) : x.w); } for (let c = 0; c < W; c++) for (let r = 0; r < H; r++) test(r, c);
};
const at = (x, r, c) => x instanceof Rng ? get(x.sh, x.r1 + r, x.c1 + c) : x instanceof Arr ? x.a[r * x.w + c] : x;

/* ---------- Bibliothèque de fonctions ----------
   def(anglais, français, catégorie, passage, arguments, description, f). passage : une lettre par argument (la dernière se répète),
   s = scalaire diffusé sur les matrices, r = plage ou matrice telle quelle ; 'z' = arguments évalués par la fonction elle-même. */
const def = (en, fr, cat, p, args, desc, f) => { const a = args ? args.split(';') : []; FN[en] = { en, fr, cat, p, args, desc, f, min: a.filter(x => x[0] !== '[' && x !== '…').length, max: /…/.test(args) ? 254 : a.length }; FR[fr] = en; };
const many = v => v instanceof Rng || v instanceof Arr;
const nums = a => { const o = []; for (const x of a) { if (many(x)) each(x, v => { if (typeof v === 'number') o.push(v); else if (v instanceof Err) throw v; }); else if (x !== undefined) o.push(N(x)); } return o; };
const lastSum = { sh: null };
const add = (t, v) => { if (typeof v === 'number') return t + v; if (v instanceof Err) throw v; return t; };
const sumR = x => { /* mémorise la dernière plage : SOMME(A$1:A2) recopiée vers le bas reste linéaire */
  const L = lastSum; let t = 0, a = x.r1; prep(x); const col = busy && x.c1 === x.c2; if (col && L.sh === x.sh && L.g === gen && L.r1 === x.r1 && L.c === x.c1 && L.r2 <= x.r2) { t = L.t; a = L.r2 + 1; }
  if (a <= x.r2) blocks(a === x.r1 ? x : new Rng(x.sh, a, x.c1, x.r2, x.c2), (k, r0, lo, hi) => { const v = k.v; for (let i = lo; i <= hi; i++) { const q = v[i]; if (typeof q === 'number') t += q; else if (q instanceof Err) throw q; } }); if (col) Object.assign(L, { sh: x.sh, g: gen, r1: x.r1, r2: x.r2, c: x.c1, t }); return t;
};
const sum = a => { let t = 0; for (const x of a) if (x instanceof Rng) t += sumR(x); else if (x instanceof Arr) each(x, v => { t = add(t, v); }); else t += N(x); return t; };
const tot = l => { let t = 0; for (const v of l) t += v; return t; }, prod = l => l.reduce((x, y) => x * y, 1), avg = a => { const l = nums(a); if (!l.length) throw E.DIV; return tot(l) / l.length; }, vmax = l => { let m = -Infinity; for (const v of l) if (v > m) m = v; return m; }, vmin = l => { let m = Infinity; for (const v of l) if (v < m) m = v; return m; }, fin = v => isFinite(v) ? v : 0;
const asc = l => Float64Array.from(l).sort(), rnd = (x, d) => { const s = Math.sign(x); x = Math.abs(x); if (d > 15 || x > 1e15) return s * x; const k = 10 ** Math.abs(d), y = d >= 0 ? x * k : x / k, r = Math.round(y * (1 + 4.6e-16)); return s * (d >= 0 ? r / k : r * k); };
const dev = (a, s) => { const l = nums(a), n = l.length; if (n - s < 1) throw E.DIV; const m = tot(l) / n; return l.reduce((x, y) => x + (y - m) ** 2, 0) / (n - s); };
const pctAt = (l, i) => { const k = Math.floor(i); return l[k] + (i - k) * ((l[k + 1] ?? l[k]) - l[k]); }, pctl = (l, p) => { l = asc(l); if (!l.length || p < 0 || p > 1) throw E.NUM; return pctAt(l, p * (l.length - 1)); }, pexc = (l, p) => { l = asc(l); const i = p * (l.length + 1) - 1; if (!l.length || i < 0 || i > l.length - 1) throw E.NUM; return pctAt(l, i); };
const pairs = (a, b) => { a = toArr(a); b = toArr(b); if (a.a.length !== b.a.length) throw E.NA; const x = [], y = []; a.a.forEach((v, i) => { const w = b.a[i]; if (v instanceof Err) throw v; if (w instanceof Err) throw w; if (typeof v === 'number' && typeof w === 'number') { x.push(v); y.push(w); } }); if (!x.length) throw E.DIV; const n = x.length, mx = tot(x) / n, my = tot(y) / n; let xy = 0, xx = 0, yy = 0; x.forEach((v, i) => { xy += (v - mx) * (y[i] - my); xx += (v - mx) ** 2; yy += (y[i] - my) ** 2; }); return { n, mx, my, xy, xx, yy }; };
const M1 = (en, fr, a, d, f) => def(en, fr, 'M', 's', a, d, x => { const v = f(N(x)); if (v !== v) throw E.NUM; return v; });
const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; }, fact = n => { let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; }, comb = (n, k) => { if (n < 0 || k < 0 || k > n) throw E.NUM; let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return Math.round(r); };
def('SUM', 'SOMME', 'M', 'r', 'nombre1;[nombre2];…', 'Additionne les nombres d\'une ou plusieurs plages.', (...a) => sum(a));
def('PRODUCT', 'PRODUIT', 'M', 'r', 'nombre1;[nombre2];…', 'Multiplie les nombres.', (...a) => prod(nums(a)));
def('SUMPRODUCT', 'SOMMEPROD', 'M', 'r', 'matrice1;[matrice2];…', 'Somme des produits des éléments correspondants.', (...a) => { const m = a.map(toArr), n = m[0].a.length; if (m.some(x => x.h !== m[0].h || x.w !== m[0].w)) throw E.VALUE; let t = 0; for (let i = 0; i < n; i++) { let p = 1; for (const x of m) { const v = x.a[i]; if (v instanceof Err) throw v; p *= typeof v === 'number' ? v : 0; } t += p; } return t; });
const like = (y, x) => { if (y === undefined) return x; if (y instanceof Rng) { if (x instanceof Rng) y = new Rng(y.sh, y.r1, y.c1, Math.min(MR - 1, y.r1 + x.h - 1), Math.min(MC - 1, y.c1 + x.w - 1)); prep(y); } return y; };
def('SUMIF', 'SOMME.SI', 'M', 'rsr', 'plage;critère;[somme_plage]', 'Additionne les cellules qui répondent à un critère.', (x, c, y) => { y = like(y, x); return cached('sumif', [x, c, y], () => { let t = 0; ifs([x, c], (r, k) => { t = add(t, at(y, r, k)); }); return t; }); });
/* Fonctions à critères multiples ; les critères peuvent être des matrices */
const manyIf = (en, fr, cat, args, desc, end) => { const cnt = !end; def(en, fr, cat, 'r', args, desc, (...a) => { const y = cnt ? null : a.shift(); if (a.length % 2) throw E.VALUE; if (y instanceof Rng) prep(y); return lift((...cr) => { const l = [], q = a.slice(); let n = 0; cr.forEach((c, i) => { q[i * 2 + 1] = c; }); return cached(en, y ? [y, ...q] : q, () => { ifs(q, cnt ? () => { n++; } : (r, k) => { const v = at(y, r, k); if (typeof v === 'number') l.push(v); else if (v instanceof Err) throw v; }); return cnt ? n : end(l); }); }, a.filter((_, i) => i % 2)); }); };
const CR = 'plage_critère1;critère1;…', YC = 'plage_résultat;' + CR; manyIf('SUMIFS', 'SOMME.SI.ENS', 'M', YC, 'Additionne les cellules qui répondent à plusieurs critères.', tot);
def('SUMSQ', 'SOMME.CARRES', 'M', 'r', 'nombre1;[nombre2];…', 'Somme des carrés.', (...a) => nums(a).reduce((x, y) => x + y * y, 0));
const cntA = a => { let n = 0; a.forEach(x => each(x, v => { if (v !== undefined) n++; })); return n; };
const AGG = [null, avg, a => nums(a).length, cntA, a => fin(vmax(nums(a))), a => fin(vmin(nums(a))), a => prod(nums(a)), a => Math.sqrt(dev(a, 1)), a => Math.sqrt(dev(a, 0)), sum, a => dev(a, 1), a => dev(a, 0)];
def('SUBTOTAL', 'SOUS.TOTAL', 'M', 'sr', 'no_fonction;plage1;…', 'Total des lignes visibles : 9 = somme, 1 = moyenne, 2 = nombre, 3 = nbval, 4 = max, 5 = min. Ignore les lignes filtrées.', (n, ...a) => { n = N(n); const all = n > 100, f = AGG[all ? n - 100 : n]; if (!f) throw E.VALUE; const o = []; for (const x of a) { if (!(x instanceof Rng)) throw E.VALUE; each(x, (v, r, c) => { if (x.sh.ry.fil?.has(r) || (all && x.sh.ry.hid.has(r)) || getF(x.sh, r, c)?.sub) return; o.push(v); }); } return f([new Arr(o.length, 1, o)]); });
M1('ABS', 'ABS', 'nombre', 'Valeur absolue.', Math.abs); M1('SIGN', 'SIGNE', 'nombre', 'Signe : 1, 0 ou -1.', Math.sign);
def('ROUND', 'ARRONDI', 'M', 's', 'nombre;[décimales]', 'Arrondit au nombre de décimales voulu.', (x, d) => rnd(N(x), I(d, 0)));
const trunc = f => (x, d) => { x = N(x); const k = 10 ** I(d, 0); return Math.sign(x) * f(+(Math.abs(x) * k).toPrecision(15)) / k; };
def('ROUNDUP', 'ARRONDI.SUP', 'M', 's', 'nombre;[décimales]', 'Arrondit en s\'éloignant de zéro.', trunc(Math.ceil)); def('ROUNDDOWN', 'ARRONDI.INF', 'M', 's', 'nombre;[décimales]', 'Arrondit en se rapprochant de zéro.', trunc(Math.floor)); def('TRUNC', 'TRONQUE', 'M', 's', 'nombre;[décimales]', 'Supprime les décimales.', trunc(Math.floor));
const mult = (f, d) => (x, m) => { m = D(m, d); return m ? +(f(+(N(x) / m).toPrecision(15)) * m).toPrecision(15) : 0; };
def('MROUND', 'ARRONDI.AU.MULTIPLE', 'M', 's', 'nombre;multiple', 'Arrondit au multiple le plus proche.', (x, m) => { if (N(x) * N(m) < 0) throw E.NUM; return mult(Math.round)(x, m); }); M1('INT', 'ENT', 'nombre', 'Entier immédiatement inférieur.', Math.floor);
for (const [en, fr, f, t] of [['CEILING', 'PLAFOND', Math.ceil, 'supérieur'], ['FLOOR', 'PLANCHER', Math.floor, 'inférieur']]) { def(en, fr, 'M', 's', 'nombre;précision', 'Arrondit au multiple ' + t + '.', mult(f)); def(en + '.MATH', fr + '.MATH', 'M', 's', 'nombre;[précision]', 'Arrondit au multiple ' + t + '.', (x, m) => mult(f, 1)(x, m === undefined ? m : Math.abs(N(m)))); }
M1('EVEN', 'PAIR', 'nombre', 'Entier pair supérieur.', x => Math.sign(x) * Math.ceil(Math.abs(x) / 2) * 2); M1('ODD', 'IMPAIR', 'nombre', 'Entier impair supérieur.', x => (x < 0 ? -1 : 1) * (Math.ceil((Math.abs(x) + 1) / 2) * 2 - 1));
def('MOD', 'MOD', 'M', 's', 'nombre;diviseur', 'Reste de la division.', (a, b) => { a = N(a); b = N(b); if (!b) throw E.DIV; return a - b * Math.floor(a / b); }); def('QUOTIENT', 'QUOTIENT', 'M', 's', 'numérateur;dénominateur', 'Partie entière de la division.', (a, b) => { b = N(b); if (!b) throw E.DIV; return Math.trunc(N(a) / b); });
def('GCD', 'PGCD', 'M', 'r', 'nombre1;…', 'Plus grand commun diviseur.', (...a) => nums(a).map(Math.trunc).reduce(gcd, 0)); def('LCM', 'PPCM', 'M', 'r', 'nombre1;…', 'Plus petit commun multiple.', (...a) => nums(a).map(Math.trunc).reduce((x, y) => x && y ? x / gcd(x, y) * y : 0, 1));
M1('SQRT', 'RACINE', 'nombre', 'Racine carrée.', Math.sqrt); def('POWER', 'PUISSANCE', 'M', 's', 'nombre;puissance', 'Élève un nombre à une puissance.', pow); M1('EXP', 'EXP', 'nombre', 'Exponentielle.', Math.exp);
const ln = x => { if (x <= 0) throw E.NUM; return Math.log(x); }, lg = x => { ln(x); return Math.log10(x); }; M1('LN', 'LN', 'nombre', 'Logarithme népérien.', ln); M1('LOG10', 'LOG10', 'nombre', 'Logarithme décimal.', lg); def('LOG', 'LOG', 'M', 's', 'nombre;[base]', 'Logarithme dans la base voulue (10 par défaut).', (x, b) => b === undefined ? lg(N(x)) : ln(N(x)) / ln(N(b)));
M1('FACT', 'FACT', 'nombre', 'Factorielle.', x => { if (x < 0 || x > 170) throw E.NUM; return fact(Math.trunc(x)); }); def('COMBIN', 'COMBIN', 'M', 's', 'nombre;taille', 'Nombre de combinaisons.', (n, k) => comb(I(n), I(k))); def('PERMUT', 'PERMUTATION', 'M', 's', 'nombre;taille', 'Nombre de permutations.', (n, k) => comb(I(n), I(k)) * fact(I(k)));
def('PI', 'PI', 'M', 's', '', 'Nombre pi.', () => Math.PI); def('RAND', 'ALEA', 'M', 's', '', 'Nombre aléatoire entre 0 et 1.', () => Math.random()); def('RANDBETWEEN', 'ALEA.ENTRE.BORNES', 'M', 's', 'min;max', 'Entier aléatoire entre deux bornes.', (a, b) => { a = Math.ceil(N(a)); return a + Math.floor(Math.random() * (Math.floor(N(b)) - a + 1)); });
for (const [en, d] of [['SIN', 'Sinus'], ['COS', 'Cosinus'], ['TAN', 'Tangente'], ['ASIN', 'Arc sinus'], ['ACOS', 'Arc cosinus'], ['ATAN', 'Arc tangente'], ['SINH', 'Sinus hyperbolique'], ['COSH', 'Cosinus hyperbolique'], ['TANH', 'Tangente hyperbolique']]) M1(en, en, 'angle', d + ' (radians).', Math[en.toLowerCase()]);
def('ATAN2', 'ATAN2', 'M', 's', 'x;y', 'Arc tangente des coordonnées x et y.', (x, y) => { x = N(x); y = N(y); if (!x && !y) throw E.DIV; return Math.atan2(y, x); }); M1('DEGREES', 'DEGRES', 'angle', 'Radians en degrés.', x => x * 180 / Math.PI); M1('RADIANS', 'RADIANS', 'angle', 'Degrés en radians.', x => x * Math.PI / 180);
const ROM = [['M', 1000], ['CM', 900], ['D', 500], ['CD', 400], ['C', 100], ['XC', 90], ['L', 50], ['XL', 40], ['X', 10], ['IX', 9], ['V', 5], ['IV', 4], ['I', 1]];
def('ROMAN', 'ROMAIN', 'M', 's', 'nombre', 'Nombre en chiffres romains.', n => { n = I(n); if (n < 0 || n > 3999) throw E.VALUE; let s = ''; for (const [r, v] of ROM) while (n >= v) { s += r; n -= v; } return s; }); def('ARABIC', 'CHIFFRE.ARABE', 'M', 's', 'texte', 'Chiffres romains en nombre.', t => { let s = S(t).toUpperCase().trim(), n = 0; for (const [r, v] of ROM) while (s.startsWith(r)) { n += v; s = s.slice(r.length); } if (s) throw E.VALUE; return n; });
def('BASE', 'BASE', 'M', 's', 'nombre;base;[longueur]', 'Écrit un nombre dans une base de 2 à 36.', (n, b, l) => { b = I(b); if (b < 2 || b > 36) throw E.NUM; return I(n).toString(b).toUpperCase().padStart(I(l, 0), '0'); }); def('DECIMAL', 'DECIMAL', 'M', 's', 'texte;base', 'Convertit un texte écrit dans une base en nombre.', (t, b) => { const v = parseInt(S(t), I(b)); if (v !== v) throw E.NUM; return v; });
def('MMULT', 'PRODUITMAT', 'M', 'r', 'matrice1;matrice2', 'Produit de deux matrices.', (a, b) => { a = toArr(a); b = toArr(b); if (a.w !== b.h) throw E.VALUE; const o = []; for (let r = 0; r < a.h; r++) for (let c = 0; c < b.w; c++) { let t = 0; for (let k = 0; k < a.w; k++) t += N(a.a[r * a.w + k]) * N(b.a[k * b.w + c]); o.push(t); } return new Arr(a.h, b.w, o); });
def('SEQUENCE', 'SEQUENCE', 'M', 's', 'lignes;[colonnes];[début];[pas]', 'Suite de nombres dans plusieurs cellules.', (h, w, s, p) => { h = I(h); w = I(w, 1); s = D(s, 1); p = D(p, 1); if (h < 1 || w < 1 || h * w > 1e6) throw E.CALC; return new Arr(h, w, Array.from({ length: h * w }, (_, i) => s + i * p)); });
/* Statistiques */
const S1 = (en, fr, a, d, f) => def(en, fr, 'S', 'r', a, d, f), N1 = 'nombre1;[nombre2];…';
S1('AVERAGE', 'MOYENNE', N1, 'Moyenne des nombres.', (...a) => avg(a)); S1('AVERAGEA', 'AVERAGEA', 'valeur1;…', 'Moyenne, texte compté zéro.', (...a) => { let t = 0, n = 0; a.forEach(x => each(x, v => { if (v instanceof Err) throw v; if (v !== undefined) { n++; t += typeof v === 'string' ? 0 : +v; } })); if (!n) throw E.DIV; return t / n; });
def('AVERAGEIF', 'MOYENNE.SI', 'S', 'rsr', 'plage;critère;[plage_moyenne]', 'Moyenne des cellules qui répondent à un critère.', (x, c, y) => { y = like(y, x); return cached('avgif', [x, c, y], () => { let t = 0, n = 0; ifs([x, c], (r, k) => { const v = at(y, r, k); if (typeof v === 'number') { t += v; n++; } }); if (!n) throw E.DIV; return t / n; }); });
manyIf('AVERAGEIFS', 'MOYENNE.SI.ENS', 'S', YC, 'Moyenne selon plusieurs critères.', l => { if (!l.length) throw E.DIV; return tot(l) / l.length; }); manyIf('MINIFS', 'MIN.SI.ENS', 'S', YC, 'Minimum selon plusieurs critères.', l => fin(vmin(l))); manyIf('MAXIFS', 'MAX.SI.ENS', 'S', YC, 'Maximum selon plusieurs critères.', l => fin(vmax(l))); manyIf('COUNTIFS', 'NB.SI.ENS', 'S', CR, 'Compte selon plusieurs critères.');
S1('COUNT', 'NB', 'valeur1;[valeur2];…', 'Compte les nombres.', (...a) => { let n = 0; a.forEach(x => { if (many(x)) each(x, v => { if (typeof v === 'number') n++; }); else if (x !== undefined && !(guard(() => N(x)) instanceof Err)) n++; }); return n; });
S1('COUNTA', 'NBVAL', 'valeur1;[valeur2];…', 'Compte les cellules non vides.', (...a) => cntA(a)); S1('COUNTBLANK', 'NB.VIDE', 'plage', 'Compte les cellules vides.', x => { let n = x.h * x.w; each(x, v => { if (v !== undefined && v !== '') n--; }); return n; });
def('COUNTIF', 'NB.SI', 'S', 'rs', 'plage;critère', 'Compte les cellules qui répondent à un critère, par exemple ">10" ou "a*".', (x, c) => cached('countif', [x, c], () => { let n = 0; const k = crit(c); if (x instanceof Rng && k.ok(undefined)) { let seen = 0; each(x, v => { seen++; if (k.ok(v)) n++; }); return n + x.h * x.w - seen; } ifs([x, c], () => { n++; }); return n; }));
S1('MIN', 'MIN', N1, 'Plus petit nombre.', (...a) => fin(vmin(nums(a)))); S1('MAX', 'MAX', N1, 'Plus grand nombre.', (...a) => fin(vmax(nums(a)))); S1('MEDIAN', 'MEDIANE', N1, 'Valeur du milieu.', (...a) => pctl(nums(a), .5));
const mode = (...a) => { const m = new Map(); let b, n = 1; for (const v of nums(a)) m.set(v, (m.get(v) || 0) + 1); for (const [v, k] of m) if (k > n) { n = k; b = v; } if (b === undefined) throw E.NA; return b; }; S1('MODE', 'MODE', N1, 'Valeur la plus fréquente.', mode); S1('MODE.SNGL', 'MODE.SIMPLE', N1, 'Valeur la plus fréquente.', mode);
const S2 = (en, fr, a, d, f) => def(en, fr, 'S', 'rs', a, d, (x, k) => { const v = f(nums([x]), N(k)); if (v === undefined) throw E.NUM; return v; });
S2('LARGE', 'GRANDE.VALEUR', 'plage;k', 'k-ième plus grande valeur.', (l, k) => asc(l)[l.length - Math.ceil(k)]); S2('SMALL', 'PETITE.VALEUR', 'plage;k', 'k-ième plus petite valeur.', (l, k) => asc(l)[Math.ceil(k) - 1]);
const rang = m => (n, x, o) => { n = N(n); const up = o !== undefined && N(o) !== 0; let b = 0, q = 0; each(x, v => { if (typeof v !== 'number') return; if (v === n) q++; else if (up ? v < n : v > n) b++; }); if (!q) throw E.NA; return b + (m ? (q + 1) / 2 : 1); };
for (const [e, f, m, d] of [['RANK', 'RANG', 0, 'Rang d\'un nombre dans une liste (0 = décroissant).'], ['RANK.EQ', 'EQUATION.RANG', 0, 'Rang d\'un nombre dans une liste.'], ['RANK.AVG', 'MOYENNE.RANG', 1, 'Rang moyen en cas d\'égalité.']]) def(e, f, 'S', 'srs', 'nombre;plage;[ordre]', d, rang(m));
for (const [e, f, k] of [['PERCENTILE', 'CENTILE', 0], ['PERCENTILE.INC', 'CENTILE.INCLURE', 0], ['PERCENTILE.EXC', 'CENTILE.EXCLURE', 1]]) S2(e, f, 'plage;k', 'Centile d\'une plage, k entre 0 et 1' + (k ? ' exclus.' : '.'), k ? pexc : pctl);
for (const [e, f, k] of [['QUARTILE', 'QUARTILE', 0], ['QUARTILE.INC', 'QUARTILE.INCLURE', 0], ['QUARTILE.EXC', 'QUARTILE.EXCLURE', 1]]) S2(e, f, 'plage;quart', 'Quartile d\'une plage (' + (k ? '1 à 3, bornes exclues' : '0 à 4') + ').', (l, q) => (k ? pexc : pctl)(l, Math.trunc(q) / 4));
def('PERCENTRANK', 'RANG.POURCENTAGE', 'S', 'rss', 'plage;x;[précision]', 'Rang en pourcentage d\'une valeur.', (x, v, s) => { const l = asc(nums([x])); v = N(v); if (!l.length || v < l[0] || v > l[l.length - 1]) throw E.NA; let i = l.findIndex(q => q >= v); if (l[i] !== v) i = i - 1 + (v - l[i - 1]) / (l[i] - l[i - 1]); const k = 10 ** I(s, 3); return Math.floor(i / (l.length - 1) * k + 1e-9) / k; });
const ECH = 'd\'un échantillon', POP = 'd\'une population'; for (const [e, f, s] of [['STDEV', 'ECARTYPE', 1], ['STDEV.S', 'ECARTYPE.STANDARD', 1], ['STDEVP', 'ECARTYPEP', 0], ['STDEV.P', 'ECARTYPE.PEARSON', 0]]) S1(e, f, N1, 'Écart type ' + (s ? ECH : POP) + '.', (...a) => Math.sqrt(dev(a, s))); for (const [e, f, s] of [['VAR', 'VAR', 1], ['VAR.S', 'VAR.S', 1], ['VARP', 'VAR.P', 0], ['VAR.P', 'VAR.P.N', 0]]) S1(e, f, N1, 'Variance ' + (s ? ECH : POP) + '.', (...a) => dev(a, s));
S1('AVEDEV', 'ECART.MOYEN', N1, 'Écart moyen à la moyenne.', (...a) => { const l = nums(a), m = avg(a); return tot(l.map(y => Math.abs(y - m))) / l.length; }); S1('GEOMEAN', 'MOYENNE.GEOMETRIQUE', N1, 'Moyenne géométrique.', (...a) => { const l = nums(a); return Math.exp(tot(l.map(ln)) / l.length); }); S1('HARMEAN', 'MOYENNE.HARMONIQUE', N1, 'Moyenne harmonique.', (...a) => { const l = nums(a); return l.length / tot(l.map(y => 1 / y)); }); S2('TRIMMEAN', 'MOYENNE.REDUITE', 'plage;pourcentage', 'Moyenne sans les valeurs extrêmes.', (l, p) => { l = asc(l); const k = Math.floor(l.length * p / 2); return tot(l.slice(k, l.length - k)) / (l.length - 2 * k); });
const reg2 = f => (y, x) => { const p = pairs(x, y); if (!p.xx) throw E.DIV; return f(p); }, XY = 'y_connus;x_connus';
S1('CORREL', 'COEFFICIENT.CORRELATION', 'plage1;plage2', 'Coefficient de corrélation.', reg2(p => { if (!p.yy) throw E.DIV; return p.xy / Math.sqrt(p.xx * p.yy); })); S1('COVARIANCE.P', 'COVARIANCE.PEARSON', 'plage1;plage2', 'Covariance d\'une population.', reg2(p => p.xy / p.n)); S1('RSQ', 'COEFFICIENT.DETERMINATION', XY, 'Coefficient de détermination.', reg2(p => p.xy ** 2 / (p.xx * p.yy))); S1('SLOPE', 'PENTE', XY, 'Pente de la droite de régression.', reg2(p => p.xy / p.xx)); S1('INTERCEPT', 'ORDONNEE.ORIGINE', XY, 'Ordonnée à l\'origine de la régression.', reg2(p => p.my - p.xy / p.xx * p.mx)); def('FORECAST', 'PREVISION', 'S', 'srr', 'x;' + XY, 'Prévision par régression linéaire.', (v, y, x) => reg2(p => p.my + p.xy / p.xx * (N(v) - p.mx))(y, x));
const cdf = z => { const a = Math.abs(z), poly = l => l.reduce((s, c) => s * a + c, 0); let v = 0; if (a < 37) { const e = Math.exp(-a * a / 2); v = a < 7.07106781186547 ? e * poly([.0352624965998911, .700383064443688, 6.37396220353165, 33.912866078383, 112.079291497871, 221.213596169931, 220.206867912376]) / poly([.0883883476483184, 1.75566716318264, 16.064177579207, 86.7807322029461, 296.564248779674, 637.333633378831, 793.826512519948, 440.413735824752]) : e / (a + 1 / (a + 2 / (a + 3 / (a + 4 / (a + .65))))) / 2.506628274631; } return z > 0 ? 1 - v : v; }, pdf = z => Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);
const inv = p => { if (p <= 0 || p >= 1) throw E.NUM; let lo = -9, hi = 9; for (let i = 0; i < 70; i++) { const m = (lo + hi) / 2; cdf(m) < p ? lo = m : hi = m; } return (lo + hi) / 2; };
def('NORM.DIST', 'LOI.NORMALE.N', 'S', 's', 'x;moyenne;écart_type;cumulative', 'Loi normale.', (x, m, s, c) => { s = N(s); if (s <= 0) throw E.NUM; const z = (N(x) - N(m)) / s; return Bo(c) ? cdf(z) : pdf(z) / s; }); def('NORM.S.DIST', 'LOI.NORMALE.STANDARD.N', 'S', 's', 'z;cumulative', 'Loi normale centrée réduite.', (z, c) => Bo(c) ? cdf(N(z)) : pdf(N(z))); def('NORM.INV', 'LOI.NORMALE.INVERSE.N', 'S', 's', 'probabilité;moyenne;écart_type', 'Inverse de la loi normale.', (p, m, s) => N(m) + N(s) * inv(N(p))); def('NORM.S.INV', 'LOI.NORMALE.STANDARD.INVERSE.N', 'S', 's', 'probabilité', 'Inverse de la loi normale centrée réduite.', p => inv(N(p))); def('STANDARDIZE', 'CENTREE.REDUITE', 'S', 's', 'x;moyenne;écart_type', 'Valeur centrée réduite.', (x, m, s) => (N(x) - N(m)) / N(s));
S1('FREQUENCY', 'FREQUENCE', 'données;intervalles', 'Effectifs par intervalle (matrice verticale).', (d, b) => { const e = nums([b]).sort((x, y) => x - y), o = new Array(e.length + 1).fill(0); for (const v of nums([d])) { const i = e.findIndex(q => v <= q); o[i < 0 ? e.length : i]++; } return new Arr(o.length, 1, o); });
/* Logique */
const by = f => (f.rg || f)();
def('IF', 'SI', 'L', 'z', 'condition;valeur_si_vrai;[valeur_si_faux]', 'Choisit entre deux valeurs selon une condition.', (c, a, b) => { const x = one(c()); if (x instanceof Arr) return lift((q, y, n) => Bo(q) ? y : n, [x, a(), b ? b() : false]); const v = Bo(x) ? by(a) : b ? by(b) : false; return v === undefined ? 0 : v; });
def('IFS', 'SI.CONDITIONS', 'L', 'z', 'condition1;valeur1;…', 'Renvoie la valeur de la première condition vraie.', (...a) => { for (let i = 0; i + 1 < a.length; i += 2) if (Bo(sc(a[i]()))) return by(a[i + 1]); throw E.NA; });
const tryv = t => (a, b) => { const v = guard(() => one(a())); if (v instanceof Arr) { if (!v.a.some(x => x instanceof Err && t(x))) return v; return lift((x, y) => x instanceof Err && t(x) ? y : x, [v, b()]); } if (!(v instanceof Err)) return v; if (!t(v)) throw v; return b() ?? 0; };
def('IFERROR', 'SIERREUR', 'L', 'z', 'valeur;valeur_si_erreur', 'Remplace une erreur par une autre valeur.', tryv(() => true)); def('IFNA', 'SI.NON.DISP', 'L', 'z', 'valeur;valeur_si_na', 'Remplace #N/A par une autre valeur.', tryv(e => e === E.NA));
def('SWITCH', 'SI.MULTIPLE', 'L', 'z', 'expression;valeur1;résultat1;…', 'Compare une expression à une liste de valeurs.', (x, ...a) => { const v = sc(x()); let i = 0; for (; i + 1 < a.length; i += 2) if (cmp(v, sc(a[i]())) === 0) return by(a[i + 1]); if (i < a.length) return a[i](); throw E.NA; });
const bools = a => { const o = []; for (const x of a) if (many(x)) each(x, v => { if (v instanceof Err) throw v; if (typeof v === 'boolean' || typeof v === 'number') o.push(!!v); }); else o.push(Bo(x)); if (!o.length) throw E.VALUE; return o; };
def('AND', 'ET', 'L', 'r', 'condition1;[condition2];…', 'Vrai si toutes les conditions sont vraies.', (...a) => bools(a).every(x => x)); def('OR', 'OU', 'L', 'r', 'condition1;[condition2];…', 'Vrai si au moins une condition est vraie.', (...a) => bools(a).some(x => x)); def('XOR', 'OUX', 'L', 'r', 'condition1;…', 'Vrai si un nombre impair de conditions est vrai.', (...a) => bools(a).filter(x => x).length % 2 === 1); def('NOT', 'NON', 'L', 's', 'condition', 'Inverse une condition.', x => !Bo(x)); def('TRUE', 'VRAI', 'L', 's', '', 'Valeur vrai.', () => true); def('FALSE', 'FAUX', 'L', 's', '', 'Valeur faux.', () => false);
/* Recherche */
const R1 = (en, fr, p, a, d, f) => def(en, fr, 'R', p, a, d, f), grid = x => many(x) ? x : new Arr(1, 1, [x]);
const sub = (x, r1, c1, h, w) => x instanceof Rng ? new Rng(x.sh, x.r1 + r1, x.c1 + c1, x.r1 + r1 + h - 1, x.c1 + c1 + w - 1) : new Arr(h, w, Array.from({ length: h * w }, (_, i) => x.a[(r1 + (i / w | 0)) * x.w + c1 + i % w]));
const near = m => m === undefined || Bo(m) ? 1 : 0, NA = i => { if (i < 0) throw E.NA; return i; };
R1('VLOOKUP', 'RECHERCHEV', 'srss', 'valeur;table;no_colonne;[valeur_proche]', 'Cherche dans la première colonne et renvoie une autre colonne. FAUX = correspondance exacte.', (v, t, c, m) => { t = grid(t); c = I(c); if (c < 1) throw E.VALUE; if (c > t.w) throw E.REF; return at(t, NA(find(sub(t, 0, 0, t.h, 1), v, near(m))), c - 1); });
R1('HLOOKUP', 'RECHERCHEH', 'srss', 'valeur;table;no_ligne;[valeur_proche]', 'Cherche dans la première ligne et renvoie une autre ligne.', (v, t, r, m) => { t = grid(t); r = I(r); if (r < 1) throw E.VALUE; if (r > t.h) throw E.REF; return at(t, r - 1, NA(find(sub(t, 0, 0, 1, t.w), v, near(m)))); });
const xfind = (v, x, m, s) => { m = I(m, 0); if (m === 0 || m === 2) return find(x, v, 0, m === 2, I(s, 1) === -1); const a = toArr(x).a; let b = -1; a.forEach((q, i) => { if (q === undefined || rank(q) !== rank(v)) return; const d = cmp(q, v); if (d === 0 ? b < 0 || cmp(a[b], v) !== 0 : (m < 0 ? d < 0 : d > 0) && (b < 0 || (m < 0 ? cmp(q, a[b]) > 0 : cmp(q, a[b]) < 0))) b = i; }); return b; };
R1('XLOOKUP', 'RECHERCHEX', 'srrrss', 'valeur;plage_recherche;plage_résultat;[si_absent];[mode];[sens]', 'Cherche une valeur et renvoie l\'élément correspondant d\'une autre plage.', (v, x, y, n, m, s) => { x = grid(x); y = grid(y); const i = xfind(v, x, m, s); if (i < 0) { if (n === undefined) throw E.NA; return sc(n); } return x.h > 1 || (x.w === 1 && y.h === 1) ? sub(y, i, 0, 1, y.w) : sub(y, 0, i, y.h, 1); });
R1('LOOKUP', 'RECHERCHE', 'srr', 'valeur;plage_recherche;[plage_résultat]', 'Cherche dans une liste triée.', (v, x, y) => { x = grid(x); const wide = x.w > x.h; if (!y) { y = wide ? sub(x, x.h - 1, 0, 1, x.w) : sub(x, 0, x.w - 1, x.h, 1); x = wide ? sub(x, 0, 0, 1, x.w) : sub(x, 0, 0, x.h, 1); } const i = NA(find(x, v, 1)); return y.h === 1 ? at(y, 0, i) : at(y, i, 0); });
R1('INDEX', 'INDEX', 'rss', 'plage;no_ligne;[no_colonne]', 'Valeur à une position donnée d\'une plage.', (x, r, c) => { x = grid(x); r = I(r, 0); if (c === undefined && x.h === 1) { c = r; r = 1; } else c = I(c, x.w === 1 ? 1 : 0); if (r < 0 || c < 0) throw E.VALUE; if (r > x.h || c > x.w) throw E.REF; return sub(x, r ? r - 1 : 0, c ? c - 1 : 0, r ? 1 : x.h, c ? 1 : x.w); });
R1('MATCH', 'EQUIV', 'srs', 'valeur;plage;[type]', 'Position d\'une valeur (0 = exact, 1 = inférieur, -1 = supérieur).', (v, x, m) => NA(find(grid(x), v, Math.sign(I(m, 1)))) + 1); R1('XMATCH', 'EQUIVX', 'srss', 'valeur;plage;[mode];[sens]', 'Position d\'une valeur, exacte par défaut.', (v, x, m, s) => NA(xfind(v, grid(x), m, s)) + 1);
R1('OFFSET', 'DECALER', 'rssss', 'référence;lignes;colonnes;[hauteur];[largeur]', 'Plage décalée par rapport à une référence.', (x, r, c, h, w) => { if (!(x instanceof Rng)) throw E.VALUE; const a = x.r1 + I(r, 0), b = x.c1 + I(c, 0), H = I(h, x.h), W = I(w, x.w); if (a < 0 || b < 0 || H < 1 || W < 1 || a + H > MR || b + W > MC) throw E.REF; return new Rng(x.sh, a, b, a + H - 1, b + W - 1); });
R1('INDIRECT', 'INDIRECT', 's', 'texte;[a1]', 'Référence décrite par un texte.', t => { const s = S(t), g = parseRg(s, cS.b, cS); if (g) return new Rng(g.sh, g.r1, g.c1, g.r2, g.c2); const d = findName(cS.b, s, cS); if (!d) throw E.REF; return by(d.t.ev ||= comp(d.t.ast)); });
R1('CHOOSE', 'CHOISIR', 'z', 'index;valeur1;[valeur2];…', 'Choisit une valeur selon son numéro.', (i, ...a) => { i = I(sc(i())); if (i < 1 || i > a.length) throw E.VALUE; return by(a[i - 1]); });
R1('ROW', 'LIGNE', 'r', '[référence]', 'Numéro de ligne.', x => x === undefined ? cR + 1 : x.r1 === x.r2 ? x.r1 + 1 : new Arr(x.h, 1, Array.from({ length: x.h }, (_, i) => x.r1 + i + 1))); R1('COLUMN', 'COLONNE', 'r', '[référence]', 'Numéro de colonne.', x => x === undefined ? cC + 1 : x.c1 === x.c2 ? x.c1 + 1 : new Arr(1, x.w, Array.from({ length: x.w }, (_, i) => x.c1 + i + 1))); R1('ROWS', 'LIGNES', 'r', 'plage', 'Nombre de lignes.', x => grid(x).h); R1('COLUMNS', 'COLONNES', 'r', 'plage', 'Nombre de colonnes.', x => grid(x).w);
R1('ADDRESS', 'ADRESSE', 's', 'ligne;colonne;[abs];[a1];[feuille]', 'Adresse d\'une cellule sous forme de texte.', (r, c, a, _, s) => { a = I(a, 1); return (s ? quote(S(s)) + '!' : '') + addr(I(r) - 1, I(c) - 1, a === 1 || a === 2, a === 1 || a === 3); }); R1('HYPERLINK', 'LIEN_HYPERTEXTE', 's', 'adresse;[texte]', 'Lien cliquable.', (u, t) => t === undefined ? S(u) : t);
R1('TRANSPOSE', 'TRANSPOSE', 'r', 'plage', 'Échange lignes et colonnes.', x => { x = toArr(x); return new Arr(x.w, x.h, x.a.map((_, i) => x.a[(i % x.h) * x.w + (i / x.h | 0)])); }); R1('FORMULATEXT', 'FORMULETEXTE', 'r', 'référence', 'Formule d\'une cellule sous forme de texte.', x => { const t = x instanceof Rng && getF(x.sh, x.r1, x.c1); if (!t) throw E.NA; return ftext(t, x.r1, x.c1); });
const rowsOf = x => { x = toArr(x); return Array.from({ length: x.h }, (_, r) => x.a.slice(r * x.w, (r + 1) * x.w)); }, ofRows = l => { if (!l.length) throw E.CALC; const w = Math.max(...l.map(r => r.length)); return new Arr(l.length, w, l.flatMap(r => r.length < w ? r.concat(new Array(w - r.length).fill(E.NA)) : r)); }, flip = l => l[0].map((_, c) => l.map(r => r[c]));
const cmpS = (a, b) => a === b ? 0 : a === undefined ? 1 : b === undefined ? -1 : a instanceof Err ? 1 : b instanceof Err ? -1 : cmp(a, b);
R1('UNIQUE', 'UNIQUE', 'rss', 'plage;[par_colonne];[une_seule_fois]', 'Valeurs sans doublon.', (x, bc, o) => { let l = rowsOf(x); if (Bo(bc)) l = flip(l); const m = new Map(); for (const r of l) { const k = r.map(v => typeof v + fmt(v).toLowerCase()).join('\u0001'), e = m.get(k); if (e) e.n++; else m.set(k, { r, n: 1 }); } l = [...m.values()].filter(e => !Bo(o) || e.n === 1).map(e => e.r); if (!l.length) throw E.CALC; return ofRows(Bo(bc) ? flip(l) : l); });
R1('FILTER', 'FILTRE', 'r', 'plage;condition;[si_vide]', 'Lignes d\'une plage qui répondent à une condition.', (x, c, n) => { let l = rowsOf(x); c = toArr(c); const col = c.h === 1 && c.w > 1 && c.w === l[0].length; if (col) l = flip(l); if (c.a.length !== l.length) throw E.VALUE; l = l.filter((_, i) => Bo(c.a[i])); if (!l.length) { if (n === undefined) throw E.CALC; return n; } return ofRows(col ? flip(l) : l); });
R1('SORT', 'TRIER', 'rsss', 'plage;[no_colonne];[ordre];[par_colonne]', 'Trie une plage (ordre 1 ou -1).', (x, k, o, bc) => { let l = rowsOf(x); k = I(k, 1) - 1; o = I(o, 1); if (Bo(bc)) l = flip(l); if (k < 0 || k >= l[0].length) throw E.VALUE; l = l.sort((a, b) => o * cmpS(a[k], b[k])); return ofRows(Bo(bc) ? flip(l) : l); }); R1('SORTBY', 'TRIERPAR', 'r', 'plage;par1;[ordre1];…', 'Trie une plage selon une ou plusieurs autres.', (x, ...a) => { const l = rowsOf(x), K = []; for (let i = 0; i < a.length; i += 2) K.push([toArr(a[i]).a, I(a[i + 1] === undefined ? 1 : sc(a[i + 1]))]); return ofRows(l.map((r, i) => i).sort((p, q) => { for (const [k, o] of K) { const d = cmpS(k[p], k[q]); if (d) return o * d; } return p - q; }).map(i => l[i])); });
R1('VSTACK', 'ASSEMB.V', 'r', 'matrice1;…', 'Empile des matrices verticalement.', (...a) => ofRows(a.flatMap(rowsOf))); R1('HSTACK', 'ASSEMB.H', 'r', 'matrice1;…', 'Assemble des matrices côte à côte.', (...a) => { const m = a.map(rowsOf), h = Math.max(...m.map(x => x.length)); return ofRows(Array.from({ length: h }, (_, i) => m.flatMap(x => x[i] || x[0].map(() => E.NA)))); });
const slice2 = drop => (x, r, c) => { const t = (l, n) => { if (n === undefined) return l; n = I(n); return drop === n < 0 ? l.slice(0, n) : l.slice(n); }; return ofRows(t(rowsOf(x), r).map(q => t(q, c))); }; R1('TAKE', 'PRENDRE', 'rss', 'matrice;lignes;[colonnes]', 'Premières (ou dernières si négatif) lignes et colonnes.', slice2(false)); R1('DROP', 'EXCLURE', 'rss', 'matrice;lignes;[colonnes]', 'Retire des lignes ou colonnes du début ou de la fin.', slice2(true));
/* Texte */
const T1 = (en, fr, a, d, f) => def(en, fr, 'T', 's', a, d, f), len = (n, d) => { n = I(n, d); if (n < 0) throw E.VALUE; return n; }, flat = a => a.flatMap(x => many(x) ? toArr(x).a : [x]), joinT = l => { let s = ''; for (const v of l) { s += S(v); if (s.length > 32767) throw E.VALUE; } return s; };
def('CONCAT', 'CONCAT', 'T', 'r', 'texte1;[texte2];…', 'Assemble des textes ou des plages.', (...a) => joinT(flat(a))); T1('CONCATENATE', 'CONCATENER', 'texte1;[texte2];…', 'Assemble des textes.', (...a) => joinT(a)); def('TEXTJOIN', 'JOINDRE.TEXTE', 'T', 'ssr', 'séparateur;ignorer_vides;texte1;…', 'Assemble des textes avec un séparateur.', (d, i, ...a) => { let l = flat(a).map(S); if (Bo(i)) l = l.filter(x => x !== ''); return l.join(S(d)); });
T1('LEFT', 'GAUCHE', 'texte;[nombre]', 'Premiers caractères.', (t, n) => S(t).slice(0, len(n, 1))); T1('RIGHT', 'DROITE', 'texte;[nombre]', 'Derniers caractères.', (t, n) => { n = len(n, 1); return n ? S(t).slice(-n) : ''; }); T1('MID', 'STXT', 'texte;début;nombre', 'Extrait des caractères au milieu d\'un texte.', (t, a, n) => { a = I(a); if (a < 1) throw E.VALUE; return S(t).substr(a - 1, len(n)); }); T1('LEN', 'NBCAR', 'texte', 'Nombre de caractères.', t => S(t).length);
T1('FIND', 'TROUVE', 'cherché;texte;[début]', 'Position d\'un texte (respecte la casse).', (a, t, s) => { const i = S(t).indexOf(S(a), I(s, 1) - 1); if (i < 0) throw E.VALUE; return i + 1; }); T1('SEARCH', 'CHERCHE', 'cherché;texte;[début]', 'Position d\'un texte (ignore la casse, accepte * et ?).', (a, t, s) => { a = S(a); const k = I(s, 1) - 1, x = S(t); let i; if (wild(a)) { i = x.slice(k).search(new RegExp(wre(a).source.slice(1, -1).replace(/\[\^\]\*/g, '[^]*?'), 'i')); if (i >= 0) i += k; } else i = x.toLowerCase().indexOf(a.toLowerCase(), k); if (i < 0) throw E.VALUE; return i + 1; });
T1('SUBSTITUTE', 'SUBSTITUE', 'texte;ancien;nouveau;[no]', 'Remplace un texte par un autre.', (t, a, b, n) => { t = S(t); a = S(a); b = S(b); if (!a) return t; if (n === undefined) return t.split(a).join(b); let i = -1; for (let k = I(n); k > 0; k--) { i = t.indexOf(a, i + 1); if (i < 0) return t; } return t.slice(0, i) + b + t.slice(i + a.length); }); T1('REPLACE', 'REMPLACER', 'texte;début;nombre;nouveau', 'Remplace des caractères selon leur position.', (t, a, n, b) => { t = S(t); a = I(a); if (a < 1) throw E.VALUE; return t.slice(0, a - 1) + S(b) + t.slice(a - 1 + len(n)); });
T1('UPPER', 'MAJUSCULE', 'texte', 'Met en majuscules.', t => S(t).toUpperCase()); T1('LOWER', 'MINUSCULE', 'texte', 'Met en minuscules.', t => S(t).toLowerCase()); T1('PROPER', 'NOMPROPRE', 'texte', 'Met une majuscule à chaque mot.', t => S(t).toLowerCase().replace(/(^|[^a-zà-ÿœ])([a-zà-ÿœ])/g, (m, a, b) => a + b.toUpperCase())); T1('TRIM', 'SUPPRESPACE', 'texte', 'Supprime les espaces inutiles.', t => S(t).replace(/ +/g, ' ').replace(/^ | $/g, '')); T1('CLEAN', 'EPURAGE', 'texte', 'Supprime les caractères de contrôle.', t => S(t).replace(/[\u0000-\u001f]/g, '')); T1('REPT', 'REPT', 'texte;fois', 'Répète un texte.', (t, n) => { t = S(t); n = len(n); if (t.length * n > 32767) throw E.VALUE; return t.repeat(n); });
T1('TEXT', 'TEXTE', 'valeur;format', 'Met en forme un nombre, par exemple "# ##0,00" ou "jj/mm/aaaa".', (v, f) => { if (typeof v === 'string') { const p = parseInput(v).v; if (typeof p === 'number') v = p; } if (v === undefined) v = 0; if (v instanceof Err) throw v; return fmt(v, fromLocal(S(f))); }); T1('VALUE', 'CNUM', 'texte', 'Convertit un texte en nombre.', t => { if (t === '') throw E.VALUE; return N(t); });
T1('NUMBERVALUE', 'VALEURNOMBRE', 'texte;[décimale];[milliers]', 'Convertit un texte en nombre avec des séparateurs choisis.', (t, d, g) => { let s = S(t).replace(/\s/g, ''); s = s.split(g === undefined ? '\u00a0' : S(g)).join('').replace(d === undefined ? ',' : S(d), '.'); const p = (s.match(/%/g) || []).length, v = Number(s.replace(/%/g, '') || 0); if (v !== v) throw E.VALUE; return v / 100 ** p; });
const dec0 = d => d > 0 ? '.' + '0'.repeat(d) : ''; T1('FIXED', 'CTXT', 'nombre;[décimales];[sans_séparateur]', 'Nombre arrondi sous forme de texte.', (n, d, s) => { d = I(d, 2); return fmt(rnd(N(n), d), (Bo(s) ? '0' : '#,##0') + dec0(d)); }); T1('DOLLAR', 'DEVISE', 'nombre;[décimales]', 'Montant en euros sous forme de texte.', (n, d) => { d = I(d, 2); return fmt(rnd(N(n), d), '#,##0' + dec0(d) + ' "€"'); });
const W1252 = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ', car1 = t => { t = S(t); if (!t) throw E.VALUE; return t; }; T1('CHAR', 'CAR', 'nombre', 'Caractère correspondant à un code.', n => { n = I(n); if (n < 1 || n > 255) throw E.VALUE; return n < 128 || n > 159 ? String.fromCharCode(n) : W1252[n - 128]; }); T1('CODE', 'CODE', 'texte', 'Code du premier caractère.', t => { const i = W1252.indexOf(car1(t)[0]); return i >= 0 ? i + 128 : t.charCodeAt(0); }); T1('UNICHAR', 'UNICAR', 'nombre', 'Caractère Unicode.', n => { n = I(n); if (n < 1 || n > 0x10ffff) throw E.VALUE; return String.fromCodePoint(n); }); T1('UNICODE', 'UNICODE', 'texte', 'Numéro Unicode du premier caractère.', t => car1(t).codePointAt(0));
T1('EXACT', 'EXACT', 'texte1;texte2', 'Compare deux textes en respectant la casse.', (a, b) => S(a) === S(b)); T1('T', 'T', 'valeur', 'Renvoie le texte, sinon vide.', v => { if (v instanceof Err) throw v; return typeof v === 'string' ? v : ''; });
const cutT = k => (t, d, n) => { t = S(t); d = S(d); const p = t.split(d); n = I(n, 1); const i = n > 0 ? n : p.length + n; if (!n || i < 1 || i >= p.length) throw E.NA; return k ? p.slice(i).join(d) : p.slice(0, i).join(d); }; T1('TEXTBEFORE', 'TEXTE.AVANT', 'texte;séparateur;[occurrence]', 'Texte situé avant un séparateur.', cutT(0)); T1('TEXTAFTER', 'TEXTE.APRES', 'texte;séparateur;[occurrence]', 'Texte situé après un séparateur.', cutT(1)); T1('TEXTSPLIT', 'FRACTIONNER.TEXTE', 'texte;sép_colonnes;[sép_lignes]', 'Découpe un texte dans plusieurs cellules.', (t, c, r) => ofRows((r === undefined ? [S(t)] : S(t).split(S(r))).map(l => c === undefined || c === '' ? [l] : l.split(S(c)))));
/* Dates */
const D1 = (en, fr, a, d, f) => def(en, fr, 'D', 's', a, d, f), dn = v => { v = N(v); if (v < 0 || v > 2958466) throw E.NUM; return v; }, yy = n => dt(n).getUTCFullYear(), addM = (n, m, end) => { const d = dt(dn(n)), y = d.getUTCFullYear(), k = d.getUTCMonth() + Math.trunc(m), l = new Date(Date.UTC(y, k + 1, 0)).getUTCDate(), x = new Date(Date.UTC(y, k, end ? l : Math.min(d.getUTCDate(), l))); return ymd(x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate()); };
D1('TODAY', 'AUJOURDHUI', '', 'Date du jour.', today); D1('NOW', 'MAINTENANT', '', 'Date et heure actuelles.', () => { const d = new Date(); return today() + (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()) / 86400; }); D1('DATE', 'DATE', 'année;mois;jour', 'Construit une date.', (y, m, d) => { const n = ymd(I(y), I(m), I(d)); if (n < 0 || n > 2958466) throw E.NUM; return n; }); D1('TIME', 'TEMPS', 'heure;minute;seconde', 'Construit une heure.', (h, m, s) => (N(h) * 3600 + N(m) * 60 + N(s)) / 86400 % 1);
D1('YEAR', 'ANNEE', 'date', 'Année d\'une date.', d => yy(dn(d))); D1('MONTH', 'MOIS', 'date', 'Mois d\'une date (1 à 12).', d => dt(dn(d)).getUTCMonth() + 1); D1('DAY', 'JOUR', 'date', 'Jour du mois.', d => dt(dn(d)).getUTCDate()); const secs = v => Math.round((dn(v) % 1) * 86400) % 86400; D1('HOUR', 'HEURE', 'heure', 'Heure (0 à 23).', d => secs(d) / 3600 | 0); D1('MINUTE', 'MINUTE', 'heure', 'Minutes (0 à 59).', d => (secs(d) / 60 | 0) % 60); D1('SECOND', 'SECONDE', 'heure', 'Secondes (0 à 59).', d => secs(d) % 60);
const iso = n => { n = Math.floor(n); const th = n - (dt(n).getUTCDay() + 6) % 7 + 3; return Math.floor((th - ymd(yy(th), 1, 1)) / 7) + 1; };
D1('WEEKDAY', 'JOURSEM', 'date;[type]', 'Jour de la semaine (type 2 : lundi = 1).', (d, t) => { const j = dt(dn(d)).getUTCDay(); t = I(t, 1); if (t === 1) return j + 1; if (t === 2) return (j + 6) % 7 + 1; if (t === 3) return (j + 6) % 7; if (t > 10 && t < 18) return (j - t + 17) % 7 + 1; throw E.NUM; }); D1('WEEKNUM', 'NO.SEMAINE', 'date;[type]', 'Numéro de semaine (type 21 : norme ISO).', (d, t) => { d = Math.floor(dn(d)); t = I(t, 1); if (t === 21) return iso(d); const a = ymd(yy(d), 1, 1), s = (dt(a).getUTCDay() + (t === 2 || t === 11 ? 6 : 0)) % 7; return Math.floor((d - a + s) / 7) + 1; }); D1('ISOWEEKNUM', 'NO.SEMAINE.ISO', 'date', 'Numéro de semaine ISO.', d => iso(dn(d)));
D1('EDATE', 'MOIS.DECALER', 'date;mois', 'Date décalée d\'un nombre de mois.', (d, m) => addM(d, N(m))); D1('EOMONTH', 'FIN.MOIS', 'date;mois', 'Dernier jour du mois, décalé.', (d, m) => addM(d, N(m), true)); D1('DAYS', 'JOURS', 'date_fin;date_début', 'Nombre de jours entre deux dates.', (a, b) => Math.floor(N(a)) - Math.floor(N(b)));
D1('DATEDIF', 'DATEDIF', 'date_début;date_fin;unité', 'Écart entre deux dates : "y" années, "m" mois, "d" jours, "ym", "md", "yd".', (a, b, u) => { a = Math.floor(dn(a)); b = Math.floor(dn(b)); if (a > b) throw E.NUM; const x = dt(a), y = dt(b), m = (yy(b) - yy(a)) * 12 + y.getUTCMonth() - x.getUTCMonth() - (y.getUTCDate() < x.getUTCDate() ? 1 : 0); switch (S(u).toLowerCase()) { case 'y': case 'a': return Math.floor(m / 12); case 'm': return m; case 'd': case 'j': return b - a; case 'ym': return m % 12; case 'md': return b - addM(a, m); case 'yd': return b - addM(a, Math.floor(m / 12) * 12); } throw E.NUM; });
const d360 = (a, b, e) => { const x = dt(a), y = dt(b); let p = x.getUTCDate(), q = y.getUTCDate(); if (p === 31) p = 30; if (q === 31 && (e || p === 30)) q = 30; return (yy(b) - yy(a)) * 360 + (y.getUTCMonth() - x.getUTCMonth()) * 30 + q - p; }; D1('DAYS360', 'JOURS360', 'date_début;date_fin;[européen]', 'Écart sur une année de 360 jours.', (a, b, e) => d360(dn(a), dn(b), Bo(e)));
const hol = x => { const s = new Set(); if (x !== undefined) each(x, v => { if (typeof v === 'number') s.add(Math.floor(v)); }); return s; }, open = (d, s) => { const j = dt(d).getUTCDay(); return j > 0 && j < 6 && !s.has(d); };
def('NETWORKDAYS', 'NB.JOURS.OUVRES', 'D', 'ssr', 'date_début;date_fin;[jours_fériés]', 'Nombre de jours ouvrés, bornes comprises.', (a, b, h) => { a = Math.floor(dn(a)); b = Math.floor(dn(b)); const s = hol(h), g = a > b ? -1 : 1; if (g < 0) [a, b] = [b, a]; if (b - a > 1e6) throw E.NUM; let n = 0; for (let d = a; d <= b; d++) if (open(d, s)) n++; return n * g; }); def('WORKDAY', 'SERIE.JOUR.OUVRE', 'D', 'ssr', 'date_début;jours;[jours_fériés]', 'Date après un nombre de jours ouvrés.', (a, n, h) => { a = Math.floor(dn(a)); n = I(n); if (Math.abs(n) > 1e6) throw E.NUM; const s = hol(h), g = Math.sign(n); for (let k = Math.abs(n); k > 0;) { a += g; if (open(a, s)) k--; } return a; });
const dval = f => t => { const p = parseInput(S(t)); if (typeof p.v !== 'number' || !isDateFmt(p.nf)) throw E.VALUE; return f(p.v); }; D1('DATEVALUE', 'DATEVAL', 'texte', 'Convertit un texte en date.', dval(Math.floor)); D1('TIMEVALUE', 'TEMPSVAL', 'texte', 'Convertit un texte en heure.', dval(v => v % 1));
D1('YEARFRAC', 'FRACTION.ANNEE', 'date_début;date_fin;[base]', 'Fraction d\'année entre deux dates.', (a, b, t) => { a = dn(a); b = dn(b); if (a > b) [a, b] = [b, a]; t = I(t, 0); if (t === 0 || t === 4) return d360(a, b, t === 4) / 360; if (t === 2) return (b - a) / 360; if (t === 3) return (b - a) / 365; return (b - a) / ((ymd(yy(b) + 1, 1, 1) - ymd(yy(a), 1, 1)) / (yy(b) - yy(a) + 1)); });
/* Finance */
const F1 = (en, fr, a, d, f) => def(en, fr, 'F', 's', a, d, (...x) => { const v = f(...x); if (!isFinite(v)) throw E.NUM; return v; }), VT = ';[vc];[type]';
const pmt = (r, n, p, f, t) => r === 0 ? -(p + f) / n : -(p * (1 + r) ** n + f) * r / ((1 + r * t) * ((1 + r) ** n - 1)), fvl = (r, n, m, p, t) => r === 0 ? -(p + m * n) : -(p * (1 + r) ** n + m * (1 + r * t) * ((1 + r) ** n - 1) / r), ipmt = (r, k, n, p, f, t) => { const m = pmt(r, n, p, f, t); if (k < 1 || k > n) throw E.NUM; if (k === 1) return t ? 0 : -p * r; const v = fvl(r, k - 1, m, p, t) * r; return t ? v / (1 + r) : v; };
F1('PMT', 'VPM', 'taux;npm;va' + VT, 'Mensualité d\'un emprunt à taux constant.', (r, n, p, f, t) => pmt(N(r), N(n), N(p), D(f, 0), D(t, 0))); F1('PV', 'VA', 'taux;npm;vpm' + VT, 'Valeur actuelle.', (r, n, m, f, t) => { r = N(r); n = N(n); m = N(m); f = D(f, 0); t = D(t, 0); return r === 0 ? -(f + m * n) : -(f + m * (1 + r * t) * ((1 + r) ** n - 1) / r) / (1 + r) ** n; }); F1('FV', 'VC', 'taux;npm;vpm;[va];[type]', 'Valeur capitalisée (future).', (r, n, m, p, t) => fvl(N(r), N(n), N(m), D(p, 0), D(t, 0)));
F1('NPER', 'NPM', 'taux;vpm;va' + VT, 'Nombre de paiements.', (r, m, p, f, t) => { r = N(r); m = N(m); p = N(p); f = D(f, 0); t = D(t, 0); if (r === 0) return -(p + f) / m; const k = m * (1 + r * t) / r; return Math.log((k - f) / (k + p)) / Math.log(1 + r); });
/* Racine : Newton, puis dichotomie */
const root = (f, g) => { let x = g, y = f(x); for (let i = 0; i < 60; i++) { const h = 1e-6 * Math.max(1, Math.abs(x)), d = (f(x + h) - y) / h; if (!d || !isFinite(d)) break; const n = x - y / d; if (!isFinite(n) || n <= -1) break; if (Math.abs(n - x) < 1e-12) return n; x = n; y = f(x); } let a = -.999999, b = 1, fa = f(a), fb = f(b); for (let i = 0; i < 60 && fa * fb > 0; i++) { b *= 1.6; fb = f(b); } if (!(fa * fb <= 0)) throw E.NUM; for (let i = 0; i < 200; i++) { const m = (a + b) / 2, v = f(m); if (fa * v <= 0) b = m; else { a = m; fa = v; } } return (a + b) / 2; };
F1('RATE', 'TAUX', 'npm;vpm;va;[vc];[type];[estimation]', 'Taux d\'intérêt par période.', (n, m, p, f, t, g) => { n = N(n); m = N(m); p = N(p); f = D(f, 0); t = D(t, 0); return root(r => Math.abs(r) < 1e-10 ? p + m * n + f : p * (1 + r) ** n + m * (1 + r * t) * ((1 + r) ** n - 1) / r + f, D(g, .1)); });
F1('IPMT', 'INTPER', 'taux;période;npm;va' + VT, 'Part d\'intérêts d\'un paiement.', (r, k, n, p, f, t) => ipmt(N(r), N(k), N(n), N(p), D(f, 0), D(t, 0))); F1('PPMT', 'PRINCPER', 'taux;période;npm;va' + VT, 'Part de capital d\'un paiement.', (r, k, n, p, f, t) => pmt(N(r), N(n), N(p), D(f, 0), D(t, 0)) - ipmt(N(r), N(k), N(n), N(p), D(f, 0), D(t, 0)));
const cumul = g => (r, n, p, a, b, t) => { let s = 0; r = N(r); n = N(n); p = N(p); t = N(t); const m = pmt(r, n, p, 0, t); for (let k = I(a); k <= I(b); k++) { const i = ipmt(r, k, n, p, 0, t); s += g ? i : m - i; } return s; }; F1('CUMIPMT', 'CUMUL.INTER', 'taux;npm;va;début;fin;type', 'Intérêts cumulés entre deux périodes.', cumul(1)); F1('CUMPRINC', 'CUMUL.PRINCPER', 'taux;npm;va;début;fin;type', 'Capital remboursé entre deux périodes.', cumul(0));
def('NPV', 'VAN', 'F', 'sr', 'taux;valeur1;[valeur2];…', 'Valeur actuelle nette.', (r, ...a) => { r = N(r); return nums(a).reduce((s, v, i) => s + v / (1 + r) ** (i + 1), 0); }); def('IRR', 'TRI', 'F', 'rs', 'valeurs;[estimation]', 'Taux de rentabilité interne.', (x, g) => { const l = nums([x]); if (!l.some(v => v > 0) || !l.some(v => v < 0)) throw E.NUM; return root(r => l.reduce((s, v, i) => s + v / (1 + r) ** i, 0), D(g, .1)); });
def('MIRR', 'TRIM', 'F', 'rss', 'valeurs;taux_emprunt;taux_placement', 'Taux de rentabilité interne modifié.', (x, a, b) => { const l = nums([x]), n = l.length; a = N(a); b = N(b); const p = l.reduce((s, v, i) => s + (v > 0 ? v * (1 + b) ** (n - 1 - i) : 0), 0), q = l.reduce((s, v, i) => s + (v < 0 ? v / (1 + a) ** i : 0), 0); if (!p || !q) throw E.DIV; return (-p / q) ** (1 / (n - 1)) - 1; });
const xn = (v, d) => { v = toArr(v).a.map(N); d = toArr(d).a.map(N); if (v.length !== d.length) throw E.NUM; return r => v.reduce((s, x, i) => s + x / (1 + r) ** ((d[i] - d[0]) / 365), 0); }; def('XNPV', 'VAN.PAIEMENTS', 'F', 'srr', 'taux;valeurs;dates', 'Valeur actuelle nette avec dates.', (r, v, d) => xn(v, d)(N(r))); def('XIRR', 'TRI.PAIEMENTS', 'F', 'rrs', 'valeurs;dates;[estimation]', 'Taux de rentabilité interne avec dates.', (v, d, g) => root(xn(v, d), D(g, .1)));
F1('SLN', 'AMORLIN', 'coût;valeur_résiduelle;durée', 'Amortissement linéaire.', (c, s, n) => (N(c) - N(s)) / N(n)); F1('EFFECT', 'TAUX.EFFECTIF', 'taux_nominal;périodes', 'Taux annuel effectif.', (r, n) => (1 + N(r) / I(n)) ** I(n) - 1); F1('NOMINAL', 'TAUX.NOMINAL', 'taux_effectif;périodes', 'Taux annuel nominal.', (r, n) => ((1 + N(r)) ** (1 / I(n)) - 1) * I(n));
/* Information */
const I1 = (en, fr, d, f) => def(en, fr, 'I', 'z', 'valeur', d, x => { const v = guard(() => one(x())); return v instanceof Arr ? new Arr(v.h, v.w, v.a.map(f)) : f(v); });
I1('ISBLANK', 'ESTVIDE', 'Vrai si la cellule est vide.', v => v === undefined); I1('ISNUMBER', 'ESTNUM', 'Vrai si c\'est un nombre.', v => typeof v === 'number'); I1('ISTEXT', 'ESTTEXTE', 'Vrai si c\'est un texte.', v => typeof v === 'string'); I1('ISNONTEXT', 'ESTNONTEXTE', 'Vrai si ce n\'est pas un texte.', v => typeof v !== 'string'); I1('ISLOGICAL', 'ESTLOGIQUE', 'Vrai si c\'est VRAI ou FAUX.', v => typeof v === 'boolean'); I1('ISERROR', 'ESTERREUR', 'Vrai si c\'est une erreur.', v => v instanceof Err); I1('ISERR', 'ESTERR', 'Vrai si c\'est une erreur autre que #N/A.', v => v instanceof Err && v !== E.NA); I1('ISNA', 'ESTNA', 'Vrai si c\'est #N/A.', v => v === E.NA);
I1('TYPE', 'TYPE', 'Type : 1 nombre, 2 texte, 4 logique, 16 erreur.', v => typeof v === 'string' ? 2 : typeof v === 'boolean' ? 4 : v instanceof Err ? 16 : 1); def('ISEVEN', 'EST.PAIR', 'I', 's', 'nombre', 'Vrai si le nombre est pair.', v => Math.trunc(Math.abs(N(v))) % 2 === 0); def('ISODD', 'EST.IMPAIR', 'I', 's', 'nombre', 'Vrai si le nombre est impair.', v => Math.trunc(Math.abs(N(v))) % 2 === 1); def('ISFORMULA', 'ESTFORMULE', 'I', 'r', 'référence', 'Vrai si la cellule contient une formule.', x => x instanceof Rng && !!getF(x.sh, x.r1, x.c1));
def('NA', 'NA', 'I', 's', '', 'Renvoie l\'erreur #N/A.', () => { throw E.NA; }); def('N', 'N', 'I', 's', 'valeur', 'Convertit en nombre (texte = 0).', v => typeof v === 'string' ? 0 : N(v)); def('SHEET', 'FEUILLE', 'I', 'r', '[référence]', 'Numéro de la feuille.', x => cS.b.sheets.indexOf(x instanceof Rng ? x.sh : cS) + 1); def('SHEETS', 'FEUILLES', 'I', 's', '', 'Nombre de feuilles.', () => cS.b.sheets.length);
const CATS = { M: 'Maths', S: 'Statistiques', L: 'Logique', R: 'Recherche', T: 'Texte', D: 'Date et heure', F: 'Finance', I: 'Information' };

/* ---------- Axes : positions en pixels des lignes et des colonnes ---------- */
class Axis {
  constructor(def, max) { this.def = def; this.max = max; this.sz = new Map(); this.hid = new Set(); this.fil = null; this.st = new Map(); this.auto = new Set(); this.K = null; } /* auto : tailles calculées, donc ajustables sans perdre un choix de l'utilisateur */
  size(i) { return this.hid.has(i) || (this.fil !== null && this.fil.has(i)) ? 0 : this.sz.get(i) ?? this.def; }
  build() { if (this.K) return; const s = new Set(this.sz.keys()); for (const i of this.hid) s.add(i); if (this.fil) for (const i of this.fil) s.add(i); const k = Float64Array.from(s).sort(), p = new Float64Array(k.length); let y = 0, l = -1; for (let j = 0; j < k.length; j++) { y += (k[j] - l - 1) * this.def; p[j] = y; y += this.size(k[j]); l = k[j]; } this.K = k; this.P = p; }
  bs(a, x) { let lo = 0, hi = a.length - 1, b = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (a[m] <= x) { b = m; lo = m + 1; } else hi = m - 1; } return b; }
  pos(i) { this.build(); const j = this.bs(this.K, i); if (j < 0) return i * this.def; const k = this.K[j]; return k === i ? this.P[j] : this.P[j] + this.size(k) + (i - k - 1) * this.def; }
  at(y) { this.build(); if (y < 0) return 0; const j = this.bs(this.P, y); let i; if (j < 0) i = Math.floor(y / this.def); else { const e = this.P[j] + this.size(this.K[j]); i = y < e ? this.K[j] : this.K[j] + 1 + Math.floor((y - e) / this.def); } return Math.min(i, this.max - 1); }
  next(i, d) { let j = i + d; while (j >= 0 && j < this.max && !this.size(j)) j += d; return j < 0 || j >= this.max ? i : j; }
}

/* ---------- Classeur, feuilles, écriture ---------- */
let ids = 0;
const newBook = () => { tpls.clear(); return { sheets: [], active: 0, names: [], styles: [{}], sk: new Map([['{}', 0]]), dep: null, vol: [], tx: null, un: [], re: [] }; };
const newSheet = (b, name) => ({ b, id: ++ids, name, dead: false, ch: new Map(), maxR: -1, maxC: -1, tp: new Map(), sp: new Map(), stale: false, rx: new Axis(64, MC), ry: new Axis(20, MR), mg: [], cf: [], dv: [], cm: new Map(), ln: new Map(), obj: [], tables: [], filter: null, fr: 0, fc: 0, color: null, hidden: false, nogrid: false, print: {}, prot: null, pivot: null, view: { x: 0, y: 0, sel: [{ r1: 0, c1: 0, r2: 0, c2: 0 }], ar: 0, ac: 0 } });
const freeName = (b, base = 'Feuil') => { for (let i = 1; ; i++) { const n = base + i; if (!b.sheets.some(s => s.name.toLowerCase() === n.toLowerCase())) return n; } };
const mkChunk = () => ({ v: new Array(256), s: null, f: null, d: null, n: 0, j: null }), clone = k => ({ v: k.v.slice(), s: k.s && k.s.slice(), f: k.f && k.f.slice(), d: null, n: 0, j: null });
const chunk = (sh, r, c) => { const q = c * 4096 + (r >> 8); let k = sh.ch.get(q); if (!k) sh.ch.set(q, k = mkChunk()); return k; };
const grow = (sh, r, c) => { if (r > sh.maxR) sh.maxR = r; if (c > sh.maxC) sh.maxC = c; };
/* Bloc modifiable : la première écriture d'une transaction garde l'ancien bloc et travaille sur une copie (annulation par différences). */
const txm = (b, sh) => { let m = b.tx.ch.get(sh); if (!m) b.tx.ch.set(sh, m = new Map()); return m; };
const wr = (sh, r, c) => { const q = c * 4096 + (r >> 8); let k = sh.ch.get(q); if (sh.b.tx) { const m = txm(sh.b, sh); if (!m.has(q)) { m.set(q, k); k = k ? clone(k) : mkChunk(); sh.ch.set(q, k); } } else if (!k) sh.ch.set(q, k = mkChunk()); k.j = null; return k; };
const setV = (sh, r, c, v) => { const k = wr(sh, r, c), i = r & 255; k.v[i] = v; if (k.f) k.f[i] = undefined; if (v !== undefined) grow(sh, r, c); };
const setF = (sh, r, c, t, v) => { const k = wr(sh, r, c), i = r & 255; (k.f ||= new Array(256))[i] = t; k.v[i] = v; if (!sh.stale) reg(sh, t, r, c); grow(sh, r, c); };
const setS = (sh, r, c, s) => { const e = sh.ch.get(c * 4096 + (r >> 8)); if ((e?.s ? e.s[r & 255] : 0) === s) return; const k = wr(sh, r, c); (k.s ||= new Uint16Array(256))[r & 255] = s; grow(sh, r, c); };
const getF = (sh, r, c) => sh.ch.get(c * 4096 + (r >> 8))?.f?.[r & 255], own = (sh, r, c) => sh.ch.get(c * 4096 + (r >> 8))?.s?.[r & 255] || 0, sid = (sh, r, c) => own(sh, r, c) || sh.ry.st.get(r) || sh.rx.st.get(c) || 0, style = (sh, r, c) => sh.b.styles[sid(sh, r, c)];
/* Numéro d'un style {fn,sz,b,i,u,st,co,bg,ha,va,wr,ind,rot,nf,bt,bb,bl,br} ; {def:1} force le style par défaut par-dessus celui d'une ligne ou colonne */
const intern = (b, st) => { const o = {}; for (const k of Object.keys(st).sort()) if (st[k]) o[k] = st[k]; const key = JSON.stringify(o); let i = b.sk.get(key); if (i === undefined) { i = b.styles.length; if (i > 65000) return 0; b.styles.push(o); b.sk.set(key, i); } return i; };
/* meta(classeur, objet, propriété, nouvelle valeur) : pour tout ce qui n'est pas une cellule ; ne jamais modifier l'ancienne valeur en place. */
const meta = (b, o, k, v) => { if (b.tx) b.tx.meta.push({ o, k, v: o[k] }); o[k] = v; if (o instanceof Axis) o.K = null; if (o === b) b.dep = null; };
const spOf = b => b.sheets.filter(s => s.sp.size).map(s => [s, new Map(s.sp)]);
const begin = b => { if (b.tx) { b.tx.n++; return b.tx; } return b.tx = { n: 0, ch: new Map(), meta: [], sp: spOf(b), act: b.sheets[b.active], sel: null }; };
/* Plages verticales réellement modifiées entre deux versions des blocs */
const changes = tx => { const o = []; for (const [sh, m] of tx.ch) for (const q of [...m.keys()].sort((a, b) => a - b)) { const a = m.get(q), b = sh.ch.get(q), c = q >> 12, r0 = (q & 4095) << 8; for (let i = 0; i < 256; i++) if ((a ? a.v[i] : undefined) !== (b ? b.v[i] : undefined) || (a?.f ? a.f[i] : undefined) !== (b?.f ? b.f[i] : undefined)) { const l = o[o.length - 1], r = r0 + i; if (l && l[0] === sh && l[1] === c && l[3] === r - 1) l[3] = r; else o.push([sh, c, r, r]); } } return o; };
const LIMIT = 1.2e6; /* cellules conservées pour l'annulation */
const commit = (b, o = {}) => {
  const tx = b.tx; if (!tx) return null; if (tx.n) { tx.n--; Object.assign(tx.o ||= {}, o); return null; } b.tx = null; tx.o = o = { ...tx.o, ...o }; calc(b, o.all ? 'all' : changes(tx), o); if (!tx.ch.size && !tx.meta.length) return null;
  let n = 1; for (const m of tx.ch.values()) n += m.size; tx.cost = n * 256; b.re = []; b.un.push(tx); let s = b.un.reduce((x, t) => x + t.cost, 0); while (b.un.length > 1 && (b.un.length > 100 || s > LIMIT)) s -= b.un.shift().cost; return tx;
};
const swap = (b, tx) => {
  for (let i = tx.meta.length - 1; i >= 0; i--) { const m = tx.meta[i], v = m.o[m.k]; m.o[m.k] = m.v; m.v = v; if (m.o instanceof Axis) m.o.K = null; } tx.meta.reverse(); const f = [];
  for (const [sh, m] of tx.ch) { for (const [q, o] of m) { const k = sh.ch.get(q); if (o) { o.j = null; o.d = null; sh.ch.set(q, o); } else sh.ch.delete(q); m.set(q, k); if (o?.f) f.push([sh, q >> 12, (q & 4095) << 8, ((q & 4095) << 8) + 255]); } sh.stale = true; bounds(sh); }
  const now = spOf(b); for (const s of b.sheets) s.sp = new Map(); for (const [s, m] of tx.sp) s.sp = m; tx.sp = now; b.dep = null; const i = b.sheets.indexOf(tx.act); b.active = i >= 0 ? i : Math.min(b.active, b.sheets.length - 1);
  calc(b, tx.o.all ? 'all' : changes(tx).concat(f), { ...tx.o, undo: true });
};
const undo = b => { const tx = b.un.pop(); if (!tx) return null; swap(b, tx); b.re.push(tx); return tx; }, redo = b => { const tx = b.re.pop(); if (!tx) return null; swap(b, tx); b.un.push(tx); return tx; };
/* Encadrement des cellules occupées (valeurs seules, ou aussi les styles) */
const extent = (sh, st) => { let r = -1, c = -1; for (const [q, k] of sh.ch) { const x = q >> 12, b = (q & 4095) << 8; if (x <= c && b + 255 <= r) continue; let i = 255; while (i >= 0 && k.v[i] === undefined && !(st && k.s && k.s[i])) i--; if (i >= 0) { if (b + i > r) r = b + i; if (x > c) c = x; } } return { r, c }; }, used = sh => extent(sh, false), bounds = sh => { const e = extent(sh, true); sh.maxR = e.r; sh.maxC = e.c; };
/* Écrit une saisie de l'utilisateur ; lève une erreur .syn si la formule est mal formée */
const isF = s => s.length > 1 && (s[0] === '=' || (/^[+-][^\d\s,.+-]/.test(s) && /[\d()]/.test(s)));
const input = (sh, r, c, text) => {
  const s = style(sh, r, c); if (isF(text)) { const t = formula(text[0] === '+' ? text.slice(1) : text, { sh, r, c }, { fr: true }); setF(sh, r, c, t, undefined); if (!s.nf) { const nf = guessFmt(t, sh, r, c); if (nf) setS(sh, r, c, intern(sh.b, { ...s, nf })); } return; }
  if (s.nf === '@' && text !== '') return setV(sh, r, c, text[0] === "'" ? text.slice(1) : text); const p = parseInput(text); setV(sh, r, c, p.v);
  if (p.nf && (!s.nf || (isDateFmt(p.nf) && !isDateFmt(s.nf)) || (/%/.test(p.nf) && !/%/.test(s.nf)))) setS(sh, r, c, intern(sh.b, { ...s, nf: p.nf }));
};
/* Format proposé pour une nouvelle formule : dates, taux, ou format des cellules sources */
const guessFmt = (t, sh, r, c) => {
  const f = t.ast, of = x => { const nf = x && !x.sh?.dead && style(x.sh || sh, x.R1 ? x.r1 : r + x.r1, x.C1 ? x.c1 : c + x.c1)?.nf; return nf && nf !== '@' ? nf : undefined; }, n = f.t === 'f' && f.n;
  if (n) { if (/^(TODAY|DATE|EDATE|EOMONTH|WORKDAY|DATEVALUE)$/.test(n)) return 'dd/mm/yyyy'; if (n === 'NOW') return 'dd/mm/yyyy hh:mm'; if (/^(TIME|TIMEVALUE)$/.test(n)) return 'hh:mm'; if (/^(PMT|PV|FV|IPMT|PPMT|NPV)$/.test(n)) return '#,##0.00 "€"'; if (/^(IRR|RATE|XIRR|MIRR|EFFECT|NOMINAL)$/.test(n)) return '0.00%'; if (/^(IF|IFERROR|SUMIF|SUMIFS|INDEX|XLOOKUP)$/.test(n)) return of(t.refs[/^(INDEX|SUMIFS)$/.test(n) ? 0 : t.refs.length - 1]); return /^(SUM|AVERAGE|MIN|MAX|MEDIAN|ROUND|SUBTOTAL|LARGE|SMALL)$/.test(n) ? of(t.refs[0]) : undefined; }
  if (f.t === 'r') return of(t.refs[0]); if (f.t !== 'o' || !'+-*'.includes(f.o)) return; const a = of(t.refs[0]), b = of(t.refs[1]); if (isDateFmt(a)) return f.o === '-' && isDateFmt(b) ? undefined : a; return /%/.test(a || '') && f.o === '*' ? b : a || (/%/.test(b || '') ? undefined : b);
};
/* Texte à modifier (F2 et barre de formule) */
const editText = (sh, r, c) => {
  const t = getF(sh, r, c), v = peek(sh, r, c); if (t) return ftext(t, r, c); if (v === undefined) return '';
  if (typeof v === 'number') { const nf = style(sh, r, c).nf; if (nf && v >= 0 && isDateFmt(nf)) return v >= 1 ? fmt(v, v % 1 ? 'dd/mm/yyyy hh:mm:ss' : 'dd/mm/yyyy') : fmt(v, 'hh:mm:ss'); if (nf && /%/.test(nf)) return nstr(+(v * 100).toPrecision(14)) + '%'; return nstr(v); }
  if (typeof v === 'string') { const p = parseInput(v); return p.q || isF(v) || typeof p.v !== 'string' ? "'" + v : v; } return fmt(v);
};
const show = (sh, r, c) => fmt(peek(sh, r, c), style(sh, r, c).nf);

/* ---------- Déplacement de références ----------
   map(feuille,r1,c1,r2,c2) renvoie null (inchangé), 'x' (détruit) ou [feuille,r1,c1,r2,c2]. Hôte : (hs,hr,hc) avant, (ns,nr,nc) après. */
const retarget = (t, hs, hr, hc, ns, nr, nc, map, memo) => {
  if (t.raw || !t.refs.length) return t; let same = hs === ns && hr === nr && hc === nc;
  const out = t.refs.map(f => { const a = f.R1 ? f.r1 : hr + f.r1, b = f.R2 ? f.r2 : hr + f.r2, c = f.C1 ? f.c1 : hc + f.c1, d = f.C2 ? f.c2 : hc + f.c2, m = map ? map(f.sh || hs, Math.min(a, b), Math.min(c, d), Math.max(a, b), Math.max(c, d)) : null; if (m) same = false; return m || [f.sh || hs, a, c, b, d]; }); if (same) return t;
  const key = t.id + '|' + hs.id + '|' + ns.id + '|' + out.map((m, i) => { const f = t.refs[i]; return m === 'x' ? 'x' : m[0].id + ',' + (f.R1 ? m[1] : m[1] - nr) + ',' + (f.C1 ? m[2] : m[2] - nc) + ',' + (f.R2 ? m[3] : m[3] - nr) + ',' + (f.C2 ? m[4] : m[4] - nc); }).join('|'); if (memo?.has(key)) return memo.get(key);
  let i = 0; const w = a => {
    if (a.t === 'r' || a.t === '#' || a.t === 'g') { const m = out[i++]; if (m === 'x') return { t: 'e', v: E.REF }; const sh = m[0] === ns && !(a.sh && a.sh === ns) ? null : m[0], o = { ...a, sh }; if (a.t === 'g') { o.r1 = a.R1 ? m[1] : m[1] - nr; o.c1 = a.C1 ? m[2] : m[2] - nc; o.r2 = a.R2 ? m[3] : m[3] - nr; o.c2 = a.C2 ? m[4] : m[4] - nc; } else { o.r = a.R ? m[1] : m[1] - nr; o.c = a.C ? m[2] : m[2] - nc; } return o; }
    if (a.t === 'f') return { ...a, a: a.a.map(w) }; const o = { ...a }; if (a.a) o.a = w(a.a); if (a.b) o.b = w(a.b); return o;
  };
  const n = mkTpl(w(t.ast)); memo?.set(key, n); return n;
};
const eachF = (sh, f) => { for (const [q, k] of [...sh.ch]) if (k.f) { const c = q >> 12, b = (q & 4095) << 8, F = k.f, V = k.v; for (let i = 0; i < 256; i++) if (F[i]) f(F[i], b + i, c, V[i]); } };
/* Applique map aux formules, plages et objets du classeur (hôtes immobiles). but : feuille dont les formules sont déjà traitées */
const remapAll = (b, map, but) => {
  const memo = new Map(), box = (s, g) => { const m = map(s, g.r1, g.c1, g.r2, g.c2); return m === null ? g : m === 'x' || m[0] !== s ? null : { ...g, r1: m[1], c1: m[2], r2: m[3], c2: m[4] }; }, list = (s, k, f) => { const n = s[k].map(f).filter(Boolean); if (n.length !== s[k].length || n.some((x, i) => x !== s[k][i])) meta(b, s, k, n); };
  const f = g => { if (!g) return g; const m = map(g.sh, g.r1, g.c1, g.r2, g.c2); return m === null ? g : m === 'x' ? null : { sh: m[0], r1: m[1], c1: m[2], r2: m[3], c2: m[4] }; };
  for (const s of b.sheets) {
    if (s !== but) eachF(s, (t, r, c, v) => { const n = retarget(t, s, r, c, s, r, c, map, memo); if (n !== t) setF(s, r, c, n, v); });
    list(s, 'mg', g => { const n = box(s, g); return n && (n.r1 !== n.r2 || n.c1 !== n.c2) ? n : null; }); for (const k of ['cf', 'dv']) list(s, k, x => { const rg = x.rg.map(g => box(s, g)).filter(Boolean); return rg.length === x.rg.length && rg.every((g, i) => g === x.rg[i]) ? x : rg.length ? { ...x, rg } : null; }); list(s, 'tables', x => { const g = box(s, x.rg); return !g ? null : g === x.rg ? x : { ...x, rg: g }; });
    list(s, 'obj', o => { const m = map(s, o.r, o.c, o.r, o.c); let n = m && m !== 'x' && m[0] === s ? { ...o, r: m[1], c: m[2] } : o; if (o.refs) { const q = { cat: f(o.refs.cat), ser: o.refs.ser.map(x => ({ v: f(x.v), n: f(x.n) })) }; if (q.cat !== o.refs.cat || q.ser.some((x, i) => x.v !== o.refs.ser[i].v || x.n !== o.refs.ser[i].n)) n = { ...n, refs: q }; } return n; });
    if (s.filter) { const g = box(s, s.filter.rg); if (g !== s.filter.rg) meta(b, s, 'filter', g && { ...s.filter, rg: g }); } if (s.print.area) { const g = box(s, s.print.area); if (g !== s.print.area) meta(b, s, 'print', { ...s.print, area: g }); }
    for (const k of ['cm', 'ln']) if (s[k].size) { let ch = false; const n = new Map(); for (const [q, v] of s[k]) { const r = q / MC | 0, c = q % MC, m = map(s, r, c, r, c); if (m) ch = true; if (m === null) n.set(q, v); else if (m !== 'x' && m[0] === s) n.set(m[1] * MC + m[2], v); } if (ch) meta(b, s, k, n); }
  }
  const s0 = b.sheets[0], nm = b.names.map(x => { const h = x.sh || s0, t = retarget(x.t, h, 0, 0, h, 0, 0, map, memo); return t === x.t ? x : { ...x, t }; }); if (nm.some((x, i) => x !== b.names[i])) meta(b, b, 'names', nm);
};
/* Insère (n>0) ou supprime (n<0) des lignes (ax='r') ou colonnes (ax='c') à partir de p ; lo..hi limite à une bande (décalage de cellules) */
const shift = (sh, ax, p, n, lo = 0, hi = ax === 'r' ? MC - 1 : MR - 1) => {
  const b = sh.b, R = ax === 'r', full = lo === 0 && hi === (R ? MC : MR) - 1, max = R ? MR : MC, d = -n, gone = q => n < 0 && q >= p && q < p + d, fwd = q => q >= p ? q + n : q;
  const map = (s, r1, c1, r2, c2) => {
    if (s !== sh) return null; let a = R ? r1 : c1, z = R ? r2 : c2; if (!full && ((R ? c1 : r1) < lo || (R ? c2 : r2) > hi)) return null; if (z < p || (a === 0 && z === max - 1)) return null;
    if (n > 0) { a = fwd(a); z = Math.min(max - 1, z + n); if (a >= max) return 'x'; } else { if (a >= p && z < p + d) return 'x'; a = gone(a) ? p : fwd(a); z = gone(z) ? p - 1 : fwd(z); } return R ? [s, a, c1, z, c2] : [s, r1, a, r2, z];
  };
  begin(b); const m = txm(b, sh), old = sh.ch, nc = new Map(), take = q => { if (!m.has(q)) m.set(q, old.get(q)); }, put = (r, c) => { const q = c * 4096 + (r >> 8); let k = nc.get(q); if (!k) { take(q); nc.set(q, k = mkChunk()); } return k; };
  if (!R && full) { for (const [q, k] of old) { const c = q >> 12; if (c < p) { nc.set(q, k); continue; } take(q); const x = fwd(c); if (gone(c) || x >= MC) continue; const t = x * 4096 + (q & 4095); take(t); nc.set(t, clone(k)); } }
  else {
    const hits = q => { const c = q >> 12, r0 = (q & 4095) << 8; return R ? c >= lo && c <= hi && r0 + 255 >= p : c >= p && r0 <= hi && r0 + 255 >= lo; };
    for (const [q, k] of old) if (!hits(q)) nc.set(q, k); else {
      take(q); const c = q >> 12, r0 = (q & 4095) << 8; for (let i = 0; i < 256; i++) { const v = k.v[i], s = k.s ? k.s[i] : 0, f = k.f ? k.f[i] : undefined; if (v === undefined && !s && !f) continue; let r = r0 + i, x = c; if (R) { if (gone(r)) continue; r = fwd(r); } else if (r >= lo && r <= hi) { if (gone(x)) continue; x = fwd(x); } if (r >= MR || x >= MC) continue; const y = r & 255, t = put(r, x); if (v !== undefined) t.v[y] = v; if (s) (t.s ||= new Uint16Array(256))[y] = s; if (f) (t.f ||= new Array(256))[y] = f; }
    }
  }
  sh.ch = nc; bounds(sh); sh.stale = true; const back = q => n > 0 ? (q >= p + n ? q - n : q) : q >= p ? q + d : q, memo = new Map();
  eachF(sh, (t, r, c, v) => { const x = R ? c : r, mv = x >= lo && x <= hi, y = retarget(t, sh, R && mv ? back(r) : r, !R && mv ? back(c) : c, sh, r, c, map, memo); if (y !== t) setF(sh, r, c, y, v); });
  remapAll(b, map, sh);
  if (full) {
    const A = R ? sh.ry : sh.rx, mv = M => { const o = new Map(); for (const [k, v] of M) if (!gone(k)) o.set(fwd(k), v); return o; }, ms = X => { const o = new Set(); for (const k of X) if (!gone(k)) o.add(fwd(k)); return o; }, sz = mv(A.sz), st = mv(A.st); if (n > 0 && p > 0) for (let i = p; i < p + Math.min(n, 1000); i++) { if (A.sz.has(p - 1) && !R) sz.set(i, A.sz.get(p - 1)); if (A.st.has(p - 1)) st.set(i, A.st.get(p - 1)); }
    meta(b, A, 'sz', sz); meta(b, A, 'st', st); if (A.hid.size) meta(b, A, 'hid', ms(A.hid)); if (A.auto.size) meta(b, A, 'auto', ms(A.auto)); if (A.fil) meta(b, A, 'fil', ms(A.fil)); const fz = R ? 'fr' : 'fc'; if (sh[fz] > p) meta(b, sh, fz, n > 0 ? sh[fz] + n : Math.max(p, sh[fz] - d));
    const lim = R ? sh.maxC : sh.maxR; if (n > 0 && p > 0 && lim < 5000) for (let i = 0; i <= lim; i++) { const s = R ? own(sh, p - 1, i) : own(sh, i, p - 1); if (s) for (let k = p; k < p + Math.min(n, 500); k++) R ? setS(sh, k, i, s) : setS(sh, i, k, s); }
  }
  commit(b, { sub: true });
};
/* Déplace un bloc (couper-coller, glisser) : les formules du bloc gardent leurs cibles, celles qui le visaient suivent. */
const move = (sh, g, ds, dr, dc) => {
  const b = sh.b, h = g.r2 - g.r1, w = g.c2 - g.c1, cells = [], dy = dr - g.r1, dx = dc - g.c1, map = (s, r1, c1, r2, c2) => s === sh && r1 >= g.r1 && r2 <= g.r2 && c1 >= g.c1 && c2 <= g.c2 ? [ds, r1 + dy, c1 + dx, r2 + dy, c2 + dx] : s === ds && r1 >= dr && r2 <= dr + h && c1 >= dc && c2 <= dc + w ? 'x' : null;
  const clear = (s, r1, c1, r2, c2, f) => { r2 = Math.min(r2, s.maxR); c2 = Math.min(c2, s.maxC); for (let c = c1; c <= c2; c++) for (let r = r1; r <= r2; r++) { const v = peek(s, r, c), t = getF(s, r, c), q = own(s, r, c); if (v === undefined && !t && !q) continue; f?.(r, c, v, t, q); if (v !== undefined || t) setV(s, r, c, undefined); setS(s, r, c, 0); } };
  begin(b); clear(sh, g.r1, g.c1, g.r2, g.c2, (...a) => cells.push(a)); clear(ds, dr, dc, dr + h, dc + w); remapAll(b, map); const memo = new Map();
  for (const [r, c, v, f, s] of cells) { const y = r + dy, x = c + dx; if (y >= MR || x >= MC) continue; if (f) setF(ds, y, x, retarget(f, sh, r, c, ds, y, x, map, memo), v); else if (v !== undefined) setV(ds, y, x, v); setS(ds, y, x, s); }
  for (const k of ['cm', 'ln']) if (sh !== ds && sh[k].size) { const a = new Map(sh[k]), z = new Map(ds[k]); for (const [q, v] of sh[k]) { const r = q / MC | 0, c = q % MC; if (r >= g.r1 && r <= g.r2 && c >= g.c1 && c <= g.c2) { a.delete(q); z.set((r + dy) * MC + c + dx, v); } } if (a.size !== sh[k].size) { meta(b, sh, k, a); meta(b, ds, k, z); } }
  commit(b);
};
/* Tri de lignes : keys = [[colonne, sens 1|-1]] ; les vides restent à la fin */
const sortRows = (sh, g, keys) => {
  const n = Math.min(g.r2, sh.maxR) - g.r1 + 1, C2 = Math.min(g.c2, sh.maxC); if (n < 2) return; /* chaque clé devient un rang entier : les textes ne sont comparés qu'une fois par valeur distincte */
  const K = keys.map(([c, d]) => { const a = new Array(n), m = new Map(); for (let i = 0; i < n; i++) { let v = peek(sh, g.r1 + i, c); if (v === '') v = undefined; a[i] = v; m.set(v, 0); } let k = 0, last; const u = [...m.keys()].filter(v => v !== undefined).sort((p, q) => typeof p === 'number' && typeof q === 'number' ? p - q : cmpS(p, q)); for (const v of u) { if (k && !(typeof v === 'string' && typeof last === 'string' && cmpS(v, last) === 0)) k++; else if (!k) k = 1; m.set(v, k); last = v; } const o = new Float64Array(n); for (let i = 0; i < n; i++) o[i] = a[i] === undefined ? Infinity : d * m.get(a[i]); return o; });
  const o = Array.from({ length: n }, (_, i) => i).sort((p, q) => { for (const a of K) { const x = a[p], y = a[q]; if (x !== y) return x < y ? -1 : 1; } return p - q; });
  begin(sh.b); for (let c = g.c1; c <= C2; c++) { const V = new Array(n), F = new Array(n), Z = new Uint16Array(n); for (let i = 0; i < n; i++) { const r = g.r1 + i, k = sh.ch.get(c * 4096 + (r >> 8)), j = r & 255; if (k) { V[i] = k.v[j]; if (k.f) F[i] = k.f[j]; if (k.s) Z[i] = k.s[j]; } } for (let i = 0; i < n; i++) { const s = o[i]; if (s === i) continue; const r = g.r1 + i; if (F[s]) { if (F[s] !== F[i] || V[s] !== V[i]) setF(sh, r, c, F[s], V[s]); } else if (V[s] !== V[i] || F[i]) setV(sh, r, c, V[s]); if (Z[s] !== Z[i]) setS(sh, r, c, Z[s]); } } commit(sh.b);
};

/* ---------- Séries de la poignée de recopie ---------- */
const LISTS = [JOURS.slice(1).concat(JOURS[0]), ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'], JOU.slice(1).concat(JOU[0]), MOIS, MOI, ['janv', 'févr', 'mars', 'avr', 'mai', 'juin', 'juil', 'août', 'sept', 'oct', 'nov', 'déc'], ['jan', 'fév', 'mar', 'avr', 'mai', 'jun', 'jul', 'aoû', 'sep', 'oct', 'nov', 'déc'], ['T1', 'T2', 'T3', 'T4']];
/* series(valeurs, dates?, force) -> f(i), i = position (i >= n : suite ; i < 0 : avant) ; null si simple copie */
const series = (v, isD, force) => {
  const n = v.length; if (!n || v.some(x => x === undefined || typeof x === 'boolean' || x instanceof Err)) return null;
  if (v.every(x => typeof x === 'number')) {
    if (n === 1) return isD ? i => v[0] + (v[0] < 1 ? i / 24 : i) : force ? i => v[0] + i : null; const d = v[1] - v[0], even = v.every((x, i) => !i || Math.abs(x - v[i - 1] - d) < 1e-9);
    if (isD && v.every(Number.isInteger)) { const m = x => yy(x) * 12 + dt(x).getUTCMonth(), k = m(v[1]) - m(v[0]), end = v.every(x => addM(x, 0, true) === x); if (k > 0 && v.every((x, i) => addM(v[0], k * i, end) === x)) return i => addM(v[0], k * i, end); }
    if (even) return i => +(v[0] + d * i).toPrecision(15); const mx = (n - 1) / 2, my = tot(v) / n; let a = 0, b = 0; v.forEach((y, x) => { a += (x - mx) * (y - my); b += (x - mx) ** 2; }); return i => +(my + a / b * (i - mx)).toPrecision(12);
  }
  if (!v.every(x => typeof x === 'string')) return null;
  for (const L of LISTS) { const ix = v.map(x => L.findIndex(y => y.toLowerCase() === x.trim().toLowerCase())); if (ix.some(x => x < 0)) continue; const l = L.length, s = n > 1 ? (ix[1] - ix[0] + l) % l || 1 : 1, u = v[0].length > 1 && v[0] === v[0].toUpperCase() && !/\d/.test(v[0]), c = v[0][0] !== v[0][0].toLowerCase(); return i => { const w = L[((ix[0] + s * i) % l + l) % l]; return u ? w.toUpperCase() : c ? w[0].toUpperCase() + w.slice(1) : w; }; }
  const m = v.map(x => x.match(/^(.*?)(\d+)(\D*)$/)); if (!m.every(x => x && x[1] === m[0][1] && x[3] === m[0][3])) return null; const a = +m[0][2], s = n > 1 ? m[1][2] - a : 1, z = /^0/.test(m[0][2]) ? m[0][2].length : 0; return i => m[0][1] + String(Math.abs(a + s * i)).padStart(z, '0') + m[0][3];
};

/* ---------- Sérialisation (IndexedDB) : blocs en JSON mémorisés, pour une copie automatique peu coûteuse ---------- */
const dec = s => { const a = JSON.parse(s), v = new Array(256); for (let i = 0; i < a.length; i++) { const x = a[i]; if (x !== null) v[i] = typeof x === 'object' ? errOf(x.err) : x; } return v; };
const SKEYS = ['name', 'color', 'hidden', 'nogrid', 'fr', 'fc', 'mg', 'cf', 'dv', 'tables', 'filter', 'print', 'prot', 'pivot', 'view'];
const pack = b => {
  const tl = [], ti = new Map(), ro = g => g && { ...g, sh: g.sh.id }, filled = v => { for (let i = 0; i < 256; i++) if (v[i] !== undefined) return true; return false; };
  const sheets = b.sheets.map(sh => {
    const o = { id: sh.id, cm: [...sh.cm], ln: [...sh.ln], sp: [...sh.sp], ch: [] }; for (const k of SKEYS) o[k] = sh[k]; for (const a of ['rx', 'ry']) o[a] = { sz: [...sh[a].sz], hid: [...sh[a].hid], fil: sh[a].fil && Uint32Array.from(sh[a].fil), st: [...sh[a].st], auto: [...sh[a].auto] }; o.obj = sh.obj.map(x => x.refs ? { ...x, refs: { cat: ro(x.refs.cat), ser: x.refs.ser.map(s => ({ v: ro(s.v), n: ro(s.n) })) } } : x);
    for (const [q, k] of sh.ch) { if (!k.j) k.j = filled(k.v) ? JSON.stringify(k.v) : '[]'; let f = null; if (k.f) { const c = q >> 12, r0 = (q & 4095) << 8; for (let i = 0; i < 256; i++) { const t = k.f[i]; if (!t) continue; let n = ti.get(t); if (n === undefined) { n = tl.length; ti.set(t, n); tl.push([ftext(t, r0 + i, c, 'en'), sh.id, r0 + i, c]); } (f ||= new Uint32Array(256))[i] = n + 1; } } if (f || k.s || k.j !== '[]') o.ch.push([q, k.j, k.s, f]); } return o;
  });
  return { v: 1, sheets, styles: b.styles, tpl: tl, active: b.active, names: b.names.map(n => ({ n: n.n, sh: n.sh ? n.sh.id : 0, f: ftext(n.t, 0, 0, 'en') })), csv: b.csv };
};
const unpack = d => {
  const b = newBook(), M = new Map(), un = g => g && M.has(g.sh) ? { ...g, sh: M.get(g.sh) } : null; b.styles = d.styles.slice(); b.sk = new Map(b.styles.map((s, i) => [JSON.stringify(s), i])); b.csv = d.csv;
  for (const o of d.sheets) { const sh = newSheet(b, o.name); M.set(o.id, sh); b.sheets.push(sh); for (const k of SKEYS) if (o[k] !== undefined) sh[k] = o[k]; sh.cm = new Map(o.cm); sh.ln = new Map(o.ln); sh.sp = new Map(o.sp); for (const a of ['rx', 'ry']) { const x = sh[a], y = o[a]; x.sz = new Map(y.sz); x.hid = new Set(y.hid); x.fil = y.fil && new Set(y.fil); x.st = new Map(y.st); x.auto = new Set(y.auto); } }
  b.names = d.names.map(n => ({ n: n.n, sh: M.get(n.sh) || null, t: safe(n.f, { sh: M.get(n.sh) || b.sheets[0], r: 0, c: 0 }) })); const tp = d.tpl.map(([s, id, r, c]) => safe(s, { sh: M.get(id), r, c }));
  d.sheets.forEach((o, n) => { const sh = b.sheets[n]; sh.obj = o.obj.map(x => x.refs ? { ...x, refs: { cat: un(x.refs.cat), ser: x.refs.ser.map(s => ({ v: un(s.v), n: un(s.n) })) } } : x); for (const [q, j, s, f] of o.ch) { const k = { v: dec(j), s: s || null, f: null, d: null, n: 0, j }; if (f) { k.f = new Array(256); for (let i = 0; i < 256; i++) if (f[i]) k.f[i] = tp[f[i] - 1]; } sh.ch.set(q, k); } bounds(sh); rereg(sh); });
  b.active = Math.min(d.active || 0, b.sheets.length - 1); if (b.sheets[b.active].hidden) b.active = Math.max(0, b.sheets.findIndex(s => !s.hidden)); return b;
};

/* Références d'une formule en cours de saisie, pour les couleurs : [{a,b,g}] */
const refsIn = (s, sh) => { const o = [], re = /"(?:[^"]|"")*"|((?:'(?:[^']|'')+'|[\wÀ-ÿ.]+)!)?(\$?[A-Za-z]{1,3}\$?\d{1,7}(?::\$?[A-Za-z]{1,3}\$?\d{1,7})?|\$?[A-Za-z]{1,3}:\$?[A-Za-z]{1,3})(?![\wÀ-ÿ.(!])/g; let m; while (m = re.exec(s)) { if (m[0][0] === '"') continue; const p = s[m.index - 1]; if (p && /[\wÀ-ÿ.]/.test(p)) continue; const g = parseRg(m[0], sh.b, sh); if (g) o.push({ a: m.index, b: m.index + m[0].length, g }); } return o; };

T.fx = { MR, MC, Err, E, Rng, Arr, Axis, errOf, colName, colNum, addr, rgText, quote, parseRg, ymd, dt, today, fmt, fmtColor: () => fmtColor, isDateFmt, toLocal, fromLocal, nstr, parseInput, toNum, plain, FN, FR, CATS, parse, print, formula, safe, ftext, evalAt, calc, crit, cmp: cmpS, newBook, newSheet, freeName, mkChunk, chunk, grow, bounds, used, peek, getF, own, sid, style, intern, setV, setF, setS, meta, begin, commit, undo, redo, isF, input, editText, show, shift, move, sortRows, retarget, remapAll, series, pack, unpack, refsIn, findName, rereg, tplCount: () => tpls.size };
}
