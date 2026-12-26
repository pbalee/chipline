// Skicc a beállítólaphoz: a kész darab metszete a nyersdarabon, kézzel feltett méretekkel és feliratokkal.
// Egy méret: { t: 'd' átmérő | 'z' hossz | 'x' sugárirányú távolság | 'n' felirat nyíllal, a, b: [x, z], at: a méretvonal helye, txt: kézzel írt szöveg, raw: nyers méret }
// x az előjeles sugár (a másik oldal negatív), így a méret a darabhoz van kötve, nem a képernyőhöz. A rajz egysége a papíron mm.
import { blankFromOutline, blankLoops } from '../cnc/blank.js';
import { finishContour } from '../cnc/finish.js';
import { refKey } from './tooling.js';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), hyp = Math.hypot, num = v => String(+(Math.round(v * 100) / 100).toFixed(2));
const INK = '#111', RAW = '#a4511a', FS = 3.4, clone = x => JSON.parse(JSON.stringify(x));
export const SIZES = { k: 75, n: 100, g: 130 };
// a tárolt vagy idegen projektfájlból jövő adatból csak az marad, ami valóban rajzolható
const N1 = v => typeof v === 'number' && Number.isFinite(v), N2 = v => Array.isArray(v) && v.length === 2 && v.every(N1);
export function cleanSheet(q) {
  q = q && typeof q === 'object' ? q : {}; const items = (Array.isArray(q.items) ? q.items : []).filter(i => i && N2(i.a) && (i.t === 'n' ? N2(i.at) : N1(i.at) && (i.t === 'd' || (/^[zx]$/.test(i.t) && N2(i.b))))).slice(0, 200)
    .map(i => ({ t: i.t, a: i.a, ...(i.t === 'z' || i.t === 'x' ? { b: i.b } : {}), at: i.at, ...(i.txt ? { txt: String(i.txt).slice(0, 80) } : {}), ...(i.raw ? { raw: 1 } : {}) }));
  return { items, size: SIZES[q.size] ? q.size : 'n', page: q.page === 'p' ? 'p' : 'l', diff: q.diff !== false, pic: !!q.pic, note: String(q.note || '').slice(0, 500) };
}
export const sheetOf = app => { const S = app.activeSides(), d = S.map(s => app.docs[s]).find(q => q.sheet) || app.docs[S[0]]; return cleanSheet(d.sheet); };
// a beállítólap a programhoz tartozik: a munkamenet, a mentett fájl helye és a projektfájl is őrzi
export const sheetMixin = {
  sheetFor(ref) { const k = refKey(ref); return (k && (this.settings.sheets || {})[k]) || null; },
  keepSheet(d) { const k = refKey(d.ref), S = this.settings; if (!k || !d.sheet) return; const m = { ...(S.sheets || {}) }; delete m[k]; m[k] = d.sheet; const K = Object.keys(m); while (K.length > 300) delete m[K.shift()]; S.sheets = m; },
  setSheet(o) { const S = this.activeSides(), d = S.map(s => this.docs[s]).find(q => q.sheet) || S.map(s => this.docs[s]).find(q => q.loaded); if (!d) return; d.sheet = cleanSheet(o); this.keepSheet(d); this.saveSettings(); this.saveSessionSoon(); },
};

// függőlegesen (Z felfelé) vagy fekve rajzolva, ahogy a gép alapnézete
const isV = app => (app.homeView ? app.homeView() === 'v' : app.latheNamed() !== 'h');

// a rajzolható darab: raw és fin hurkok [sugár, Z, …], vagy ha nincs nyersdarab, akkor a kész kontúr vonalai
export function sketchModel(app) {
  if (app.isMill() || !app.timeline) return null; if (app._skm && app._skm.tl === app.timeline && app._skm.v === isV(app)) return app._skm;
  const st = app.stock(), sides = app.activeSides(), m = { tl: app.timeline, v: isV(app), dual: sides.length > 1, raw: [], fin: [], lines: [], corners: [] };
  if (st) m.raw = st.loops ? st.loops.map(o => o.map(p => [p[0], p[1]])) : [[[st.Ri || 0, st.z0], [st.R, st.z0], [st.R, st.z1], [st.Ri || 0, st.z1]]];
  if (st && app.stockSim) { const b = blankFromOutline(app.stockSim.surface.outline(app.timeline.total + 1)); if (b.loops.length) { m.fin = blankLoops(b); m.corners.push(...arcsOf(b)); } }
  const own = app.blankDef && app.blankDef().b; if (st && st.loops && own && own.loops) m.corners.push(...arcsOf(own));
  if (!m.fin.length) {
    const ch = sides.filter(s => app.timeline.ch[s]), f = finishContour(ch.map(s => ({ side: s, trace: app.timeline.ch[s].res.trace })), app.insertOf());
    for (const s of ch) { let L = f[s] || []; if (!L.length) L = app.timeline.ch[s].res.trace.flatMap(e => e.segs.filter(q => q.type === 'feed').map(q => [[q.from.r, q.from.z], [q.to.r, q.to.z]])); for (const l of L) m.lines.push({ s, p: l }); }
  }
  let R = 0, z0 = Infinity, z1 = -Infinity; for (const o of [...m.raw, ...m.fin, ...m.lines.map(q => q.p)]) for (const [r, z] of o) { R = Math.max(R, Math.abs(r)); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  if (!(R > 0) || !(z1 > z0)) return null; Object.assign(m, { R, z0, z1 }); return (app._skm = m);
}
// a lekerekítések: sugár, középpont és az ív közepe [r, z]
const arcsOf = b => b.loops.flatMap(P => P.map((p, i) => {
  if (!(p.r > 0)) return null; const n = P.length, q = o => [o.d / 2 + (b.off || 0), o.z + (b.dz || 0)], A = q(P[(i + n - 1) % n]), X = q(p), B = q(P[(i + 1) % n]), u = [A[0] - X[0], A[1] - X[1]], v = [B[0] - X[0], B[1] - X[1]], a = hyp(...u), c = hyp(...v); if (!(a > 1e-6 && c > 1e-6)) return null;
  const w = [u[0] / a + v[0] / c, u[1] / a + v[1] / c], l = hyp(...w), h = Math.sin(Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / a / c))) / 2); if (l < 1e-6 || h < 1e-6) return null; const e = p.r / h;
  return { r: p.r, c: [X[0] + w[0] / l * e, X[1] + w[1] / l * e], p: [X[0] + w[0] / l * (e - p.r), X[1] + w[1] / l * (e - p.r)], h: p.r * Math.cos(Math.asin(h)) };
}).filter(Boolean));
// papír: szélesség, magasság és leképezés
export function layout(m, o) {
  const W = o.page === 'p' ? 190 : m.dual ? 185 : 229, H = SIZES[o.size] || SIZES.n, w = m.v ? 2 * m.R : m.z1 - m.z0, h = m.v ? m.z1 - m.z0 : 2 * m.R, k = Math.min((W - 56) / w, (H - (m.v ? 40 : 32)) / h), zm = (m.z0 + m.z1) / 2;
  return { W, H, k, to: (x, z) => (m.v ? [W / 2 + x * k, H / 2 - (z - zm) * k] : [W / 2 + (z - zm) * k, H / 2 - x * k]), from: (a, b) => (m.v ? [(a - W / 2) / k, zm - (b - H / 2) / k] : [(H / 2 - b) / k, zm + (a - W / 2) / k]) };
}
export const autoText = q => (q.t === 'd' ? 'Ø' + num(2 * Math.abs(q.a[0])) : q.t === 'z' ? num(Math.abs(q.a[1] - q.b[1])) : q.t === 'x' ? num(Math.abs(q.a[0] - q.b[0])) : '');
const f2 = n => n.toFixed(2), pt = p => f2(p[0]) + ' ' + f2(p[1]);
const head = (p, u) => `M${pt(p)}L${pt([p[0] - u[0] * 2.6 - u[1] * .55, p[1] - u[1] * 2.6 + u[0] * .55])}L${pt([p[0] - u[0] * 2.6 + u[1] * .55, p[1] - u[1] * 2.6 - u[0] * .55])}Z`;
function text(p, s, ang, anchor = 'middle') { return `<text transform="translate(${pt(p)}) rotate(${f2(ang)})" text-anchor="${anchor}">${esc(s)}</text>`; }
// méretvonal nyilakkal; kis távolságnál kívülről mutató nyilak és a szöveg a vonal végén
function dimLine(p, q, s) {
  const l = hyp(q[0] - p[0], q[1] - p[1]) || 1e-6; let u = [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; if (u[0] < -1e-6 || (Math.abs(u[0]) < 1e-6 && u[1] > 0)) { [p, q] = [q, p]; u = [-u[0], -u[1]]; }
  const tw = s.length * FS * .56, ang = Math.atan2(u[1], u[0]) * 180 / Math.PI, n = [u[1], -u[0]], up = c => [c[0] + n[0] * 1, c[1] + n[1] * 1], neg = [-u[0], -u[1]];
  if (l > Math.max(8, tw + 1)) return `<path class="a" d="${head(p, neg)}${head(q, u)}"/><path class="l" d="M${pt(p)}L${pt(q)}"/>${text(up([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]), s, ang)}`;
  const e = [q[0] + u[0] * (6 + tw), q[1] + u[1] * (6 + tw)], b = [p[0] - u[0] * 6, p[1] - u[1] * 6];
  return `<path class="a" d="${head(p, u)}${head(q, neg)}"/><path class="l" d="M${pt(b)}L${pt(e)}"/>${text(up([q[0] + u[0] * (5 + tw / 2), q[1] + u[1] * (5 + tw / 2)]), s, ang)}`;
}
function itemSvg(L, q, i, on) {
  const s = q.txt || autoText(q) || '…', ext = (p, e) => { const l = hyp(e[0] - p[0], e[1] - p[1]); if (l < .6) return ''; const u = [(e[0] - p[0]) / l, (e[1] - p[1]) / l]; return `M${pt([p[0] + u[0] * .8, p[1] + u[1] * .8])}L${pt([e[0] + u[0] * 1.6, e[1] + u[1] * 1.6])}`; };
  let g = '';
  if (q.t === 'n') {
    const p = L.to(...q.a), e = L.to(...q.at), l = hyp(p[0] - e[0], p[1] - e[1]) || 1, u = [(p[0] - e[0]) / l, (p[1] - e[1]) / l], r = e[0] >= p[0] ? 1 : -1, W = Math.max(5, Math.max(...s.split('\n').map(x => x.length)) * FS * .56), T = s.split('\n');
    g = `<path class="a" d="${l > 3 ? head(p, u) : ''}"/><path class="l" d="M${pt(p)}L${pt(e)}h${f2(r * W)}"/>${T.map((x, j) => text([e[0], e[1] - 1 - (T.length - 1 - j) * FS * 1.2], x, 0, r > 0 ? 'start' : 'end')).join('')}`;
  } else {
    const [A, B] = q.t === 'd' ? [[Math.abs(q.a[0]), q.a[1]], [-Math.abs(q.a[0]), q.a[1]]] : [q.a, q.b], [P, Q] = q.t === 'z' ? [[q.at, A[1]], [q.at, B[1]]] : [[A[0], q.at], [B[0], q.at]], p = L.to(...P), e = L.to(...Q), k = Math.abs(p[0] - e[0]) > Math.abs(p[1] - e[1]) ? 1 : 0, c = Math.max(k ? 5.5 : 6, Math.min((k ? L.H : L.W) - 3, p[k])); p[k] = e[k] = c;
    g = `<path class="e" d="${ext(L.to(...A), p)}${ext(L.to(...B), e)}"/>${dimLine(p, e, s)}`;
  }
  const c = q.raw ? RAW : INK; return `<g class="sk-i${on ? ' on' : ''}" data-i="${i}" fill="${c}" stroke="${c}">${g.replace(/<path class="l" (d="[^"]*")\/>/, '<path class="h" $1/>$&')}</g>`;
}
// teljes rajz; ed: { sel, extra } a szerkesztőhöz
export function sketchSvg(app, o, ed = {}) {
  const m = sketchModel(app); if (!m) return ''; const L = layout(m, o), id = ed.id || 'p';
  const D = (loops, sg) => loops.map(P => 'M' + P.map(p => pt(L.to(sg * p[0], p[1]))).join('L') + 'Z').join(''), both = l => D(l, 1) + D(l, -1);
  // a megmunkált felület vastag vonal, a nyersen maradt vékony barna
  const edge = want => m.fin.map(P => P.map((p, i) => { const q = P[(i + 1) % P.length]; return !!p[2] !== want || (p[0] < 1e-6 && q[0] < 1e-6) ? '' : [1, -1].map(s => `M${pt(L.to(s * p[0], p[1]))}L${pt(L.to(s * q[0], q[1]))}`).join(''); }).join('')).join('');
  const zc = 6 / L.k, ax = `M${pt(L.to(0, m.z0 - zc))}L${pt(L.to(0, m.z1 + zc))}`, one = m.dual ? 0 : 1;
  const lines = m.lines.map(({ s, p }) => (one ? [1, -1] : [s === 'L' ? -1 : 1]).map(g => 'M' + p.map(q => pt(L.to(g * q[0], q[1]))).join('L')).join('')).join('');
  const lab = m.dual && !m.v ? [[4, L.H - 3, 'Bal revolver', 'start'], [4, 5, 'Jobb revolver', 'start']] : [], vb = ed.vb || [0, 0, L.W, L.H];
  return `<svg xmlns="http://www.w3.org/2000/svg" class="sk" viewBox="${vb.map(f2).join(' ')}" font-family="Arial, Helvetica, sans-serif" font-size="${FS}">
    <defs><pattern id="sk-h-${id}" width="2.2" height="2.2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="2.2" height="2.2" fill="#eef1f4"/><path d="M0 0V2.2" stroke="#7d8790" stroke-width=".28"/></pattern></defs>
    <style>.sk text{stroke:none}.sk .l,.sk .e{fill:none;stroke-width:.22}.sk .e{stroke-width:.15}.sk .a{stroke:none}.sk .h{fill:none;stroke:transparent;stroke-width:4}</style>
    <rect x="-999" y="-999" width="2999" height="2999" fill="#fff"/>
    ${m.raw.length ? `<path d="${both(m.raw)}" fill="${o.diff && m.fin.length ? '#fbdcc0' : m.fin.length ? 'none' : `url(#sk-h-${id})`}" fill-rule="evenodd" stroke="${RAW}" stroke-width=".25" stroke-dasharray="1.6 1"/>` : ''}
    ${m.fin.length ? `<path d="${both(m.fin)}" fill="url(#sk-h-${id})" fill-rule="evenodd"/><path d="${edge(false)}" fill="none" stroke="${RAW}" stroke-width=".3"/><path d="${edge(true)}" fill="none" stroke="#111" stroke-width=".5" stroke-linecap="round"/>` : ''}
    ${lines ? `<path d="${lines}" fill="none" stroke="#111" stroke-width=".4"/>` : ''}
    <path d="${ax}" fill="none" stroke="#555" stroke-width=".2" stroke-dasharray="5 1 1 1"/>
    ${lab.map(([x, y, s, a]) => `<text x="${x}" y="${y}" text-anchor="${a}" fill="#555" font-weight="bold">${s}</text>`).join('')}
    ${o.items.map((q, i) => itemSvg(L, q, i, ed.sel === i)).join('')}${ed.extra || ''}</svg>`;
}

// ---- a kattintás a legközelebbi sarokra, majd élre ugrik ----
// ax: 0 = átmérőhöz, 1 = hosszhoz keres, ilyenkor az a szakasz nyer, amelyen ez a méret állandó
export function snap(m, x, z, tol, ax = -1) {
  const S = [], add = (loops, raw) => { for (const P of loops) P.forEach((p, i) => { const q = P[(i + 1) % P.length]; for (const s of [1, -1]) S.push([s * p[0], p[1], s * q[0], q[1], raw, P, i]); }); }; add(m.fin, 0); add(m.raw, 1);
  for (const { s, p } of m.lines) for (let i = 0; i + 1 < p.length; i++) for (const g of m.dual ? [s === 'L' ? -1 : 1] : [1, -1]) S.push([g * p[i][0], p[i][1], g * p[i + 1][0], p[i + 1][1], 0, p, i]);
  let b = null; const put = (d, o) => { if (d < tol && (!b || d + o.w < b.d + b.w - 1e-6)) b = { d, ...o }; };
  for (const [sx, az, bx, bz, raw, P, i] of S) {
    const n = P.length, pv = P[(i + n - 1) % n], nx = P[(i + 1) % n], u = [P[i][0] - pv[0], P[i][1] - pv[1]], v = [nx[0] - P[i][0], nx[1] - P[i][1]], turn = Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]));
    const flat = d => Math.abs(d[ax]) < .002 && Math.abs(d[1 - ax]) > .3, bias = ok => (ax < 0 ? 0 : ok ? -tol * .5 : tol * .3), g1 = bias(ax >= 0 && (flat(u) || flat(v))), g2 = bias(ax >= 0 && flat(v));
    const l1 = hyp(...u), l2 = hyp(...v), corner = turn > .2 || Math.max(l1, l2) > 3 * Math.min(l1, l2);   // sarok, vagy ahol az ív egyenesbe megy át
    put(hyp(sx - x, az - z), { p: [sx, az], raw, w: (corner ? -tol * .45 : 0) + (raw ? tol * .1 : 0) + g1, k: corner ? 'sarok' : 'él' });
    const l = (bx - sx) ** 2 + (bz - az) ** 2; if (l < 1e-9) continue; const t = Math.max(0, Math.min(1, ((x - sx) * (bx - sx) + (z - az) * (bz - az)) / l)), q = [sx + (bx - sx) * t, az + (bz - az) * t]; put(hyp(q[0] - x, q[1] - z), { p: q, raw, w: (raw ? tol * .1 : 0) + g2, k: 'él' });
  }
  if (!b) return { p: [Math.round(x * 10) / 10, Math.round(z * 10) / 10], raw: 0, k: 'szabad' }; const r = v => Math.round(v * 1000) / 1000; return { p: b.p.map(r), raw: b.raw, k: b.k };
}
// a pont alatti ív sugara, ha van
export function arcAt(m, x, z, tol) {
  let best = null; for (const q of m.corners) { const d = Math.max(Math.abs(hyp(Math.abs(x) - q.c[0], z - q.c[1]) - q.r), hyp(Math.abs(x) - q.p[0], z - q.p[1]) - q.h * 1.1); if (d < tol && (!best || d < best.d)) best = { d, r: q.r, p: [Math.sign(x || 1) * Math.round(q.p[0] * 1000) / 1000, Math.round(q.p[1] * 1000) / 1000] }; }
  return best;
}
// fő méretek: a kész és a nyers legnagyobb átmérő és teljes hossz
export function mainDims(m, L, items) {
  const out = [], box = l => { let r = 0, a = Infinity, b = -Infinity, rz = 0; for (const P of l) for (const p of P) { if (p[0] > r + 1e-6) { r = p[0]; rz = p[1]; } a = Math.min(a, p[1]); b = Math.max(b, p[1]); } return { r, rz, a, b }; }, F = m.fin.length ? box(m.fin) : m.lines.length ? box(m.lines.map(q => q.p)) : null, N = m.raw.length ? box(m.raw) : null;
  const same = (a, b) => Math.abs(a - b) < .005;
  if (F) out.push({ t: 'd', a: [F.r, F.rz], raw: N && same(N.r, F.r) ? 1 : 0 }, { t: 'z', a: [F.r, F.b], b: [F.r, F.a], raw: N && same(N.b, F.b) && same(N.a, F.a) ? 1 : 0 }); if (N && (!F || Math.abs(N.r - F.r) > .005)) out.push({ t: 'd', a: [N.r, N.rz], raw: 1 }); if (N && (!F || Math.abs(N.b - N.a - F.b + F.a) > .005)) out.push({ t: 'z', a: [N.r, N.b], b: [N.r, N.a], raw: 1 });
  const have = new Set(items.map(q => q.t + autoText(q))), res = out.filter(q => !have.has(q.t + autoText(q))); for (const q of res) { q.at = lane(m, L, [...items, ...res], q); } return res;
}
// a következő szabad hely a méretvonalnak
export function lane(m, L, items, q) {
  if (q.t === 'x') return (q.a[1] + q.b[1]) / 2; const near = items.filter(o => o !== q && o.t === q.t && typeof o.at === 'number').map(o => o.at), d = q.t === 'd', step = 6.5 / L.k;
  const pref = d ? (q.raw || q.a[1] < (m.z0 + m.z1) / 2 ? -1 : 1) : q.a[0] < 0 ? -1 : 1, on = at => { const p = d ? L.to(0, at) : L.to(at, 0); return p[0] >= 6 && p[0] <= L.W - 3 && p[1] >= 5.5 && p[1] <= L.H - 3; };
  for (const s of [pref, -pref]) for (let i = 0; i < 12; i++) { const at = (d ? (s > 0 ? m.z1 : m.z0) : s * m.R) + s * (6.5 / L.k + i * step); if (on(at) && !near.some(a => Math.abs(a - at) < step * .8)) return at; }
  return (d ? (pref > 0 ? m.z1 : m.z0) : pref * m.R) + pref * step;
}

const HINT = { d: 'Kattints egy pontra vagy vonalra: az átmérője kerül ki.', z: ['Kattints a hossz egyik végére.', 'Most a másik végére kattints.'], x: ['Kattints az első felületre, például a nyersdarab szélére.', 'Most a másik felületre: a kettő közti sugárirányú távolság kerül ki.'], r: 'Kattints egy lekerekítésre.', n: 'Kattints oda, ahova a nyíl mutasson, aztán írd be a szöveget.' };
const TOOLS = [['', 'Mozgatás'], ['d', 'Átmérő'], ['z', 'Hossz'], ['x', 'Ráhagyás, fal'], ['r', 'Rádiusz'], ['n', 'Felirat']];

// a szerkesztő a beállítólap ablakában; save(o) minden változás után
export function bindSketch(app, root, save, warn = '') {
  const m = sketchModel(app), o = clone(sheetOf(app)); if (!m) return null;
  root.innerHTML = `<div class="sk-bar">${TOOLS.map(([k, n]) => `<button type="button" data-t="${k}">${n}</button>`).join('')}<span class="sk-gap"></span><button type="button" data-a="main">Fő méretek</button><button type="button" data-a="undo">Visszavonás</button><button type="button" data-a="clear">Összes törlése</button></div>
    <div class="sk-paper"><div class="sk-svg"></div><div class="sk-hint"></div>${warn ? `<div class="sk-hint">${esc(warn)}</div>` : ''}</div>
    <div class="sk-sel"></div>
    <div class="sk-bar sk-opt"><label>Skicc <select data-o="size"><option value="k">kicsi</option><option value="n">közepes</option><option value="g">nagy</option></select></label><label>Lap <select data-o="page"><option value="l">fekvő</option><option value="p">álló</option></select></label><label><input type="checkbox" data-o="diff"> Leválasztott anyag színezve</label><label><input type="checkbox" data-o="pic"> Szerszámpálya képe is</label></div>`;
  const $ = s => root.querySelector(s), box = $('.sk-svg'), H = []; let tool = '', sel = -1, first = null, hov = null, vb = null, L = layout(m, o);
  const full = () => { const w = box.clientWidth && box.clientWidth < 600 ? Math.min(L.W, Math.max(120, (m.v ? 2 * m.R : m.z1 - m.z0) * L.k + 62)) : L.W; return [(L.W - w) / 2, 0, w, L.H]; }, push = () => { H.push(clone(o.items)); if (H.length > 100) H.shift(); }, done = () => { save(clone(o)); draw(); };
  const svg = () => box.firstElementChild, scale = () => { const r = svg().getBoundingClientRect(); return (vb || full())[2] / (r.width || 1); };
  const at = e => { const r = svg().getBoundingClientRect(), v = vb || full(), k = scale(); return [v[0] + (e.clientX - r.left) * k, v[1] + (e.clientY - r.top) * k]; };
  function draw() {
    const mark = q => { const p = L.to(...q.p), s = 1.6 * Math.min(1, (vb || full())[2] / L.W * 1.4); return `<g fill="none" stroke="#0a66c2" stroke-width=".35"><circle cx="${f2(p[0])}" cy="${f2(p[1])}" r="${f2(s)}"/>${q.k === 'sarok' ? `<path d="M${pt([p[0] - s, p[1]])}h${f2(2 * s)}M${pt([p[0], p[1] - s])}v${f2(2 * s)}"/>` : ''}</g>`; };
    box.innerHTML = sketchSvg(app, o, { id: 'e', sel, vb: vb || full(), extra: (first ? mark(first) : '') + (hov && tool ? mark(hov) : '') });
    root.querySelectorAll('[data-t]').forEach(b => { b.classList.toggle('on', b.dataset.t === tool); b.setAttribute('aria-pressed', b.dataset.t === tool); }); $('[data-a=undo]').disabled = !H.length; $('[data-a=clear]').disabled = !o.items.length;
    const h = HINT[tool]; $('.sk-hint').textContent = h ? (Array.isArray(h) ? h[first ? 1 : 0] : h) + (hov && !first ? `  Ø${num(2 * Math.abs(hov.p[0]))} Z${num(hov.p[1])}` : '') : o.items.length ? 'A méretek húzhatók. Kattints egyre, ha át akarod írni vagy törölni.' : 'Válassz egy méretet fent, vagy kezdd a Fő méretek gombbal.';
  }
  function panel(focus) {
    const q = o.items[sel], P = $('.sk-sel'); if (!q) { P.innerHTML = ''; return; } const au = autoText(q);
    P.innerHTML = `<label>${q.t === 'n' ? 'Szöveg' : 'Méret'} <input type="text" maxlength="80" value="${esc(q.txt || '')}" placeholder="${esc(au || 'írd ide')}"></label>${au ? `<small>Üresen hagyva a mért érték: ${esc(au)}</small>` : ''}<label class="sk-ck"><input type="checkbox" ${q.raw ? 'checked' : ''}> nyers méret (barna)</label><button type="button" data-x="del">Törlés</button>`;
    const i = P.querySelector('input[type=text]'), was = q.txt || ''; let saved = false; i.oninput = () => { if (!saved) { push(); saved = true; } q.txt = i.value; if (!q.txt.trim()) delete q.txt; save(clone(o)); draw(); };
    i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); i.blur(); } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); i.value = was; i.oninput(); i.blur(); } };
    P.querySelector('input[type=checkbox]').onchange = e => { push(); if (e.target.checked) q.raw = 1; else delete q.raw; done(); }; P.querySelector('[data-x]').onclick = del; if (focus) { i.focus(); i.select(); }
  }
  const pick = (i, f) => { sel = i; draw(); panel(f); }, del = () => { if (sel < 0) return; push(); o.items.splice(sel, 1); sel = -1; panel(); done(); };
  const undo = () => { if (!H.length) return; o.items = H.pop(); sel = -1; first = null; panel(); done(); }, setTool = t => { tool = tool === t ? '' : t; first = null; hov = null; if (tool) { sel = -1; panel(); } draw(); };
  const add = (q, f) => { push(); if (q.at == null) q.at = lane(m, L, o.items, q); if (!q.raw) delete q.raw; o.items.push(q); first = null; sel = o.items.length - 1; done(); panel(f); };
  const axis = () => (tool === 'd' || tool === 'x' ? 0 : tool === 'z' ? 1 : -1);
  function place(p, tol) {
    const [x, z] = L.from(...p), s = snap(m, x, z, tol, axis());
    if (tool === 'd') return Math.abs(s.p[0]) < 1e-3 ? void ($('.sk-hint').textContent = 'Ez a tengelyen van, itt nincs átmérő.') : add({ t: 'd', a: s.p, raw: s.raw });
    if (tool === 'z' || tool === 'x') { if (!first) { first = s; return draw(); } const i = tool === 'z' ? 1 : 0; if (Math.abs(first.p[i] - s.p[i]) < 1e-3) return void ($('.sk-hint').textContent = 'A két pont között itt nincs távolság, válassz másikat.'); return add({ t: tool, a: first.p, b: s.p, raw: tool === 'z' ? first.raw && s.raw : 0 }); }
    const out = q => { const c = L.to(...q), d = c[0] < L.W / 2 ? -1 : 1, e = c[1] < L.H / 2 ? -1 : 1; return L.from(Math.max(16, Math.min(L.W - 16, c[0] + d * 11)), Math.max(6, Math.min(L.H - 4, c[1] + e * 10))); };
    if (tool === 'r') { const a = arcAt(m, x, z, tol * 1.6); return a ? add({ t: 'n', a: a.p, at: out(a.p), txt: 'R' + num(a.r > 1 && Math.abs(a.r - Math.round(a.r * 10) / 10) < .04 ? Math.round(a.r * 10) / 10 : a.r) }) : add({ t: 'n', a: s.p, at: out(s.p), txt: 'R' }, true); }
    if (tool === 'n') add({ t: 'n', a: s.p, at: out(s.p) }, true);
  }
  // egér, ujj: kattintás = lerakás vagy kijelölés, húzás = méret mozgatása vagy a nagyított lap tolása, görgő és két ujj = nagyítás
  const ptr = new Map(); let g = null, pin = null; const zoom = (c, f) => { const v = vb || full(), w = Math.max(L.W / 12, Math.min(full()[2], v[2] * f)), k = w / v[2]; vb = w > full()[2] * .995 ? null : [c[0] - (c[0] - v[0]) * k, c[1] - (c[1] - v[1]) * k, w, v[3] * k]; draw(); };
  box.addEventListener('wheel', e => { e.preventDefault(); zoom(at(e), Math.exp(e.deltaY * .0015)); }, { passive: false });
  box.onpointerdown = e => { ptr.set(e.pointerId, [e.clientX, e.clientY]); try { box.setPointerCapture(e.pointerId); } catch { /* */ } if (ptr.size === 2) { const [a, b] = [...ptr.values()]; pin = hyp(a[0] - b[0], a[1] - b[1]); g = null; return; } const t = e.target.closest('.sk-i'); g = { i: t ? +t.dataset.i : -1, x: e.clientX, y: e.clientY, p: at(e), v: vb, mv: false, touch: e.pointerType === 'touch' }; };
  box.onpointermove = e => {
    if (ptr.has(e.pointerId)) ptr.set(e.pointerId, [e.clientX, e.clientY]);
    if (pin && ptr.size === 2) { const [a, b] = [...ptr.values()], d = hyp(a[0] - b[0], a[1] - b[1]); zoom(at({ clientX: (a[0] + b[0]) / 2, clientY: (a[1] + b[1]) / 2 }), pin / (d || 1)); pin = d; return; }
    if (!g) { if (!tool || e.pointerType === 'touch') return; const [x, z] = L.from(...at(e)); hov = tool === 'r' ? (() => { const a = arcAt(m, x, z, 16 * scale() / L.k); return a ? { p: a.p, k: 'él' } : null; })() : snap(m, x, z, 9 * scale() / L.k, axis()); return draw(); }
    if (!g.mv && hyp(e.clientX - g.x, e.clientY - g.y) < (g.touch ? 9 : 4)) return;
    if (!g.mv) { g.mv = true; if (g.i >= 0) { push(); g.from = clone(o.items[g.i].at); g.w = L.from(...g.p); sel = g.i; panel(); } }
    if (g.i >= 0) { const q = o.items[g.i], w = L.from(...at(e)), d = [w[0] - g.w[0], w[1] - g.w[1]]; q.at = q.t === 'n' ? [g.from[0] + d[0], g.from[1] + d[1]] : g.from + d[q.t === 'z' ? 0 : 1]; draw(); }
    else if (g.v) { const k = scale(); vb = [g.v[0] - (e.clientX - g.x) * k, g.v[1] - (e.clientY - g.y) * k, g.v[2], g.v[3]]; draw(); }
  };
  box.onpointerup = box.onpointercancel = e => { ptr.delete(e.pointerId); if (pin) { if (!ptr.size) pin = null; return; } const q = g; g = null; if (!q || e.type === 'pointercancel') return draw(); if (q.mv) { if (q.i >= 0) save(clone(o)); return; } if (tool) place(q.p, (q.touch ? 20 : 10) * scale() / L.k); else pick(q.i); };
  box.onpointerleave = () => { if (hov && !g) { hov = null; draw(); } }; box.ondblclick = e => { const t = e.target.closest('.sk-i'); if (t && !tool) pick(+t.dataset.i, true); };
  root.querySelectorAll('[data-t]').forEach(b => { b.onclick = () => setTool(b.dataset.t); });
  $('[data-a=undo]').onclick = undo; $('[data-a=clear]').onclick = () => { push(); o.items = []; sel = -1; panel(); done(); };
  $('[data-a=main]').onclick = () => { const N = mainDims(m, L, o.items); if (!N.length) return void ($('.sk-hint').textContent = 'A fő méretek már rajta vannak.'); push(); o.items.push(...N); sel = -1; panel(); done(); };
  root.querySelectorAll('[data-o]').forEach(x => { const k = x.dataset.o, c = x.type === 'checkbox'; if (c) x.checked = !!o[k]; else x.value = o[k]; x.onchange = () => { o[k] = c ? x.checked : x.value; L = layout(m, o); vb = null; done(); }; });
  draw();
  return { note: t => { o.note = t; save(clone(o)); }, get note0() { return o.note; }, key: e => { const inp = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && e.target.type !== 'checkbox'; if (inp) return false; if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { undo(); return true; } if (e.key === 'Delete' || e.key === 'Backspace') { del(); return true; } if (e.key === 'Escape' && (tool || sel >= 0)) { if (tool) setTool(''); else pick(-1); return true; } return false; } };
}
