// Skicc a beállítólaphoz: a kész darab metszete a nyersdarabon, kézzel feltett méretekkel és feliratokkal.
// Egy méret: { t: 'd' átmérő | 'z' hossz | 'x' sugárirányú távolság | 'n' felirat nyíllal, a, b: [x, z], at: a méretvonal helye, txt: kézzel írt szöveg, raw: nyers méret }
// x az előjeles sugár (a másik oldal negatív), így a méret a darabhoz van kötve, nem a képernyőhöz. A rajz egysége a papíron mm.
import { blankFromOutline, blankLoops } from '../cnc/blank.js';
import { finishContour } from '../cnc/finish.js';
import { refKey } from './tooling.js';
import { cleanEngrave } from '../cnc/engrave.js';

import { cleanView, millLayout, millSvg, snapMill, circleAt, millMain, busy } from './millsketch.js';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), hyp = Math.hypot, num = v => String(+(Math.round(v * 100) / 100).toFixed(2));
const clone = x => JSON.parse(JSON.stringify(x));
export const MODCOL = '#1f6fd6';   // a kész darab (modell) vonala
export const SIZES = { k: 75, n: 100, g: 130, x: 160 };
// vonalak: w vastagság mm-ben (c kontúr, r nyersdarab, d méretek), col színek (h sraffozás), fs betűméret; ST az éppen rajzolt lapé
export const STYLE = { w: { c: .5, r: .25, d: .22 }, col: { c: '#111111', r: '#a4511a', d: '#111111', h: '#7d8790' }, fs: 3.4 }; let ST = STYLE;
export const useStyle = o => { ST = o.lw ? { w: o.lw, col: o.col, fs: o.fs } : o; };
const cleanStyle = q => { const w = {}, col = {}; for (const k in STYLE.w) { const v = q.w && q.w[k]; w[k] = N1(v) ? Math.max(.1, Math.min(2, v)) : STYLE.w[k]; } for (const k in STYLE.col) { const v = q.col && q.col[k]; col[k] = /^#[0-9a-f]{6}$/i.test(v) ? v : STYLE.col[k]; } return { w, col, fs: N1(q.fs) ? Math.max(2, Math.min(7, q.fs)) : STYLE.fs }; };
// a tárolt vagy idegen projektfájlból jövő adatból csak az marad, ami valóban rajzolható
const N1 = v => typeof v === 'number' && Number.isFinite(v), N2 = v => Array.isArray(v) && v.length === 2 && v.every(N1);
// marón: 'c' kör vagy ív ({ a: középpont, r, n: darabszám, rad: sugárként írva }); m: marós méret, o: Ø jellel
const cleanItems = l => (Array.isArray(l) ? l : []).filter(i => i && N2(i.a) && (i.t === 'n' ? N2(i.at) : i.t === 'c' ? N2(i.at) && N1(i.r) && i.r > 0 : N1(i.at) && (i.t === 'd' || (/^[zx]$/.test(i.t) && N2(i.b))))).slice(0, 200)
    .map(i => ({ t: i.t, a: i.a, ...(i.t === 'z' || i.t === 'x' ? { b: i.b, ...(i.m ? { m: 1 } : {}), ...(i.o ? { o: 1 } : {}) } : {}), ...(i.t === 'c' ? { r: i.r, ...(i.n > 1 ? { n: Math.round(i.n) || 1 } : {}), ...(i.rad ? { rad: 1 } : {}) } : {}), at: i.at, ...(i.txt ? { txt: String(i.txt).slice(0, 80) } : {}), ...(i.raw ? { raw: 1 } : {}) }));
export function cleanSheet(q) {
  q = q && typeof q === 'object' ? q : {}; const items = cleanItems(q.items);
  const grav = cleanEngrave(q.grav); return { items, ...(grav ? { grav } : {}), ...(Array.isArray(q.mill) ? { mill: q.mill.map(v => cleanView(v, cleanItems)).filter(Boolean).slice(0, 12) } : {}), size: SIZES[q.size] ? q.size : 'n', page: q.page === 'p' ? 'p' : 'l', view: /^[vf]$/.test(q.view) ? q.view : 't', raw: q.raw !== false, mdl: !!q.mdl, ...cleanStyle(q), diff: q.diff !== false, pic: !!q.pic, note: String(q.note || '').slice(0, 500), mat: typeof q.mat === 'string' ? q.mat.replace(/\s+/g, ' ').slice(0, 60) : '', hide: (Array.isArray(q.hide) ? q.hide : []).filter(v => typeof v === 'string' && v.length < 40).slice(0, 300) };
}
export const sheetOf = app => { const S = app.activeSides(), d = S.map(s => app.docs[s]).find(q => q.sheet) || app.docs[S[0]]; return cleanSheet(d.sheet || app.settings.sheetStyle); };   // új lap a legutóbbi vonalakkal indul
// a beállítólap a programhoz tartozik: a munkamenet, a mentett fájl helye és a projektfájl is őrzi
export const sheetMixin = {
  sheetFor(ref) { const k = refKey(ref); return (k && (this.settings.sheets || {})[k]) || null; },
  keepSheet(d) { const k = refKey(d.ref), S = this.settings; if (!k || !d.sheet) return; const m = { ...(S.sheets || {}) }; delete m[k]; m[k] = d.sheet; const K = Object.keys(m); while (K.length > 300) delete m[K.shift()]; S.sheets = m; },
  setSheet(o) { const S = this.activeSides(), d = S.map(s => this.docs[s]).find(q => q.sheet) || S.map(s => this.docs[s]).find(q => q.loaded); if (!d) return; d.sheet = cleanSheet(o); { const { w, col, fs } = d.sheet; this.settings.sheetStyle = { w, col, fs }; } this.keepSheet(d); this.saveSettings(); this.saveSessionSoon(); },
};

// függőlegesen (Z felfelé) vagy fekve rajzolva, ahogy a gép alapnézete
const isV = app => (app.homeView ? app.homeView() === 'v' : app.latheNamed() !== 'h');

// a rajzolható darab: raw és fin hurkok [sugár, Z, …], vagy ha nincs nyersdarab, akkor a kész kontúr vonalai
export function sketchModel(app) {
  if (app.isMill() || !app.timeline) return null; const mo = app.modelOf ? app.modelOf() : null, mod = mo && mo.loops || null; if (app._skm && app._skm.tl === app.timeline && app._skm.mod === mod && app._skm.v === isV(app)) return app._skm;
  const st = app.stock(), sides = app.activeSides(), m = { tl: app.timeline, v: isV(app), dual: sides.length > 1, raw: [], fin: [], lines: [], corners: [], mod };
  if (st) m.raw = st.loops ? st.loops.map(o => o.map(p => [p[0], p[1]])) : [[[st.Ri || 0, st.z0], [st.R, st.z0], [st.R, st.z1], [st.Ri || 0, st.z1]]];
  if (st && app.stockSim) { const b = blankFromOutline(app.stockSim.surface.outline(app.timeline.total + 1)); if (b.loops.length) { m.fin = blankLoops(b); m.corners.push(...arcsOf(b)); } }
  const own = app.blankDef && app.blankDef().b; if (st && st.loops && own && own.loops) m.corners.push(...arcsOf(own));
  if (!m.fin.length) {
    const ch = sides.filter(s => app.timeline.ch[s]), f = finishContour(ch.map(s => ({ side: s, trace: app.timeline.ch[s].res.trace })), app.insertOf());
    for (const s of ch) { let L = f[s] || []; if (!L.length) L = app.timeline.ch[s].res.trace.flatMap(e => e.segs.filter(q => q.type === 'feed').map(q => [[q.from.r, q.from.z], [q.to.r, q.to.z]])); for (const l of L) m.lines.push({ s, p: l }); }
  }
  const ext = l => { let R = 0, z0 = Infinity, z1 = -Infinity; for (const o of l) for (const [r, z] of o) { R = Math.max(R, Math.abs(r)); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } return R > 0 && z1 > z0 ? { R, z0, z1 } : null; }, own2 = [...m.fin, ...m.lines.map(q => q.p)], E = ext([...m.raw, ...own2]);
  if (!E) return null; Object.assign(m, E, { own: ext(own2), modE: mod && ext(mod) }); return (app._skm = m);
}
// a lekerekítések: sugár, középpont és az ív közepe [r, z]
const arcsOf = b => b.loops.flatMap(P => P.map((p, i) => {
  if (!(p.r > 0)) return null; const n = P.length, q = o => [o.d / 2 + (b.off || 0), o.z + (b.dz || 0)], A = q(P[(i + n - 1) % n]), X = q(p), B = q(P[(i + 1) % n]), u = [A[0] - X[0], A[1] - X[1]], v = [B[0] - X[0], B[1] - X[1]], a = hyp(...u), c = hyp(...v); if (!(a > 1e-6 && c > 1e-6)) return null;
  const w = [u[0] / a + v[0] / c, u[1] / a + v[1] / c], l = hyp(...w), h = Math.sin(Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / a / c))) / 2); if (l < 1e-6 || h < 1e-6) return null; const e = p.r / h;
  return { r: p.r, c: [X[0] + w[0] / l * e, X[1] + w[1] / l * e], p: [X[0] + w[0] / l * (e - p.r), X[1] + w[1] / l * (e - p.r)], h: p.r * Math.cos(Math.asin(h)) };
}).filter(Boolean));
// látszik-e a nyersdarab; ha rajta kívül nincs mit rajzolni, akkor mindig
const rawOn = (m, o) => m.raw.length > 0 && (o.raw !== false || !m.own);
// papír: szélesség, magasság és leképezés; fél darabnál (view: 'f') csak a tengely egyik oldala, kétszer akkora helyen
export function layout(m, o) {
  const E0 = rawOn(m, o) || !m.own ? m : m.own, E = o.mdl && m.modE ? { R: Math.max(E0.R, m.modE.R), z0: Math.min(E0.z0, m.modE.z0), z1: Math.max(E0.z1, m.modE.z1) } : E0, { R, z0, z1 } = E, half = o.view === 'f', D = half ? R : 2 * R, xm = half ? R / 2 : 0, W = o.page === 'p' ? 190 : m.dual ? 185 : 229, H = SIZES[o.size] || SIZES.n, w = m.v ? D : z1 - z0, h = m.v ? z1 - z0 : D, k = Math.min((W - 56) / w, (H - (m.v ? 40 : 32)) / h), zm = (z0 + z1) / 2;
  return { W, H, k, R, xa: -R, xb: R, z0, z1, half, to: (x, z) => (m.v ? [W / 2 + (x - xm) * k, H / 2 - (z - zm) * k] : [W / 2 + (z - zm) * k, H / 2 - (x - xm) * k]), from: (a, b) => (m.v ? [xm + (a - W / 2) / k, zm - (b - H / 2) / k] : [xm + (H / 2 - b) / k, zm + (a - W / 2) / k]) };
}
// más nagyításnál a méretvonalak papíron mért távolsága maradjon a darabtól
export function relay(items, A, B) {
  const f = A.k / B.k, out = (v, a0, a1, b0, b1) => (v > a1 ? b1 + (v - a1) * f : v < a0 ? b0 + (v - a0) * f : v);
  return items.map(q => (q.t === 'n' || q.t === 'c' ? { ...q, at: [q.a[0] + (q.at[0] - q.a[0]) * f, q.a[1] + (q.at[1] - q.a[1]) * f] } : { ...q, at: q.t === 'z' ? out(q.at, A.xa, A.xb, B.xa, B.xb) : out(q.at, A.z0, A.z1, B.z0, B.z1) }));
}
// két átellenes pont közti sugárirányú méret átmérő
const thru = q => q.t === 'x' && !q.m && q.a[0] * q.b[0] < 0 && Math.abs(q.a[0] + q.b[0]) < .01;
// fél darabnál minden méret a látható oldalra kerül
function fold(L, q) {
  if (!L.half) return q; const A = Math.abs, p = v => [A(v[0]), v[1]]; if (q.t === 'd') return { ...q, a: p(q.a) }; if (thru(q)) return { ...q, t: 'd', a: p(q.a), txt: q.txt || autoText(q) };
  if (q.t === 'n') return { ...q, a: p(q.a), at: q.a[0] < 0 ? [A(q.at[0]), q.at[1]] : q.at }; return { ...q, a: p(q.a), b: p(q.b), ...(q.t === 'z' && q.at < -14 / L.k ? { at: A(q.at) } : {}) };
}
// a darab külső képe (félnézet): a legnagyobb sugár minden Z-nél, és a látható élek
function outside(loops) {
  const Z = [...new Set(loops.flat().map(p => Math.round(p[1] * 1e4) / 1e4))].sort((a, b) => a - b), E = loops.flatMap(P => P.map((p, i) => { const q = P[(i + 1) % P.length]; return p[1] < q[1] ? [p, q] : [q, p]; })).filter(([p, q]) => q[1] - p[1] > 1e-6), S = [];
  for (let i = 0; i + 1 < Z.length; i++) { const zm = (Z[i] + Z[i + 1]) / 2; let b = null, m = 0; for (const [p, q] of E) { if (p[1] > zm || q[1] < zm) continue; const r = z => p[0] + (q[0] - p[0]) * (z - p[1]) / (q[1] - p[1]); if (r(zm) > m) { m = r(zm); b = r; } } S.push([Z[i], Z[i + 1], b ? Math.max(0, b(Z[i])) : 0, b ? Math.max(0, b(Z[i + 1])) : 0]); }
  const line = [[0, Z[0]]], edges = []; S.forEach(([z, y, a, b], i) => { line.push([a, z], [b, y]); const q = S[i - 1]; if (q && (Math.abs(q[3] - a) > .01 || Math.abs(Math.atan2(q[3] - q[2], q[1] - q[0]) - Math.atan2(b - a, y - z)) > .3)) edges.push([Math.max(q[3], a), z]); }); line.push([0, Z[Z.length - 1]]); return { line, edges };
}
export const autoText = q => (q.t === 'd' ? 'Ø' + num(2 * Math.abs(q.a[0])) : q.t === 'c' ? (q.n > 1 ? q.n + ' × ' : '') + (q.rad ? 'R' + num(q.r) : 'Ø' + num(2 * q.r)) : q.t === 'z' ? (q.o ? 'Ø' : '') + num(Math.abs(q.a[1] - q.b[1])) : q.t === 'x' ? (thru(q) || q.o ? 'Ø' : '') + num(Math.abs(q.a[0] - q.b[0])) : '');
const f2 = n => n.toFixed(2), pt = p => f2(p[0]) + ' ' + f2(p[1]);
const head = (p, u) => `M${pt(p)}L${pt([p[0] - u[0] * 2.6 - u[1] * .55, p[1] - u[1] * 2.6 + u[0] * .55])}L${pt([p[0] - u[0] * 2.6 + u[1] * .55, p[1] - u[1] * 2.6 - u[0] * .55])}Z`;
function text(p, s, ang, anchor = 'middle') { return `<text transform="translate(${pt(p)}) rotate(${f2(ang)})" text-anchor="${anchor}">${esc(s)}</text>`; }
// méretvonal nyilakkal; kis távolságnál kívülről mutató nyilak és a szöveg a vonal végén
function dimLine(p, q, s) {
  const l = hyp(q[0] - p[0], q[1] - p[1]) || 1e-6; let u = [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; if (u[0] < -1e-6 || (Math.abs(u[0]) < 1e-6 && u[1] > 0)) { [p, q] = [q, p]; u = [-u[0], -u[1]]; }
  const tw = s.length * ST.fs * .56, ang = Math.atan2(u[1], u[0]) * 180 / Math.PI, n = [u[1], -u[0]], up = c => [c[0] + n[0] * 1, c[1] + n[1] * 1], neg = [-u[0], -u[1]];
  if (l > Math.max(8, tw + 1)) return `<path class="a" d="${head(p, neg)}${head(q, u)}"/><path class="l" d="M${pt(p)}L${pt(q)}"/>${text(up([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]), s, ang)}`;
  const e = [q[0] + u[0] * (6 + tw), q[1] + u[1] * (6 + tw)], b = [p[0] - u[0] * 6, p[1] - u[1] * 6];
  return `<path class="a" d="${head(p, u)}${head(q, neg)}"/><path class="l" d="M${pt(b)}L${pt(e)}"/>${text(up([q[0] + u[0] * (5 + tw / 2), q[1] + u[1] * (5 + tw / 2)]), s, ang)}`;
}
// fél darab átmérője: egy nyíl a felületnél, a vonal túlnyúlik a tengelyen
function halfDim(p, c, s) {
  const l = hyp(c[0] - p[0], c[1] - p[1]) || 1e-6, u = [(c[0] - p[0]) / l, (c[1] - p[1]) / l], tw = s.length * ST.fs * .56, e = [c[0] + u[0] * 5, c[1] + u[1] * 5], f = u[0] < -1e-6 || (Math.abs(u[0]) < 1e-6 && u[1] > 0) ? -1 : 1, d = [u[0] * f, u[1] * f], up = q => [q[0] + d[1], q[1] - d[0]], ang = Math.atan2(d[1], d[0]) * 180 / Math.PI, out = l < tw + 5, b = out ? [p[0] - u[0] * (tw + 6), p[1] - u[1] * (tw + 6)] : p, t = out ? [p[0] - u[0] * (4 + tw / 2), p[1] - u[1] * (4 + tw / 2)] : [(p[0] + c[0]) / 2, (p[1] + c[1]) / 2];
  return `<path class="a" d="${head(p, out ? u : [-u[0], -u[1]])}"/><path class="l" d="M${pt(b)}L${pt(e)}"/>${text(up(t), s, ang)}`;
}
export function itemSvg(L, q, i, on) {
  q = fold(L, q); const FS = ST.fs, s = q.txt || autoText(q) || '…', ext = (p, e) => { const l = hyp(e[0] - p[0], e[1] - p[1]); if (l < .6) return ''; const u = [(e[0] - p[0]) / l, (e[1] - p[1]) / l]; return `M${pt([p[0] + u[0] * .8, p[1] + u[1] * .8])}L${pt([e[0] + u[0] * 1.6, e[1] + u[1] * 1.6])}`; };
  let g = '';
  if (q.t === 'n' || q.t === 'c') {
    const e = L.to(...q.at), c0 = L.to(...q.a), cl = hyp(e[0] - c0[0], e[1] - c0[1]) || 1, p = q.t === 'c' ? [c0[0] + (e[0] - c0[0]) / cl * q.r * L.k, c0[1] + (e[1] - c0[1]) / cl * q.r * L.k] : c0, l = hyp(p[0] - e[0], p[1] - e[1]) || 1, u = [(p[0] - e[0]) / l, (p[1] - e[1]) / l], r = e[0] >= p[0] ? 1 : -1, W = Math.max(5, Math.max(...s.split('\n').map(x => x.length)) * FS * .56), T = s.split('\n');
    g = `<path class="a" d="${l > 3 ? head(p, u) : ''}"/><path class="l" d="M${pt(p)}L${pt(e)}h${f2(r * W)}"/>${T.map((x, j) => text([e[0], e[1] - 1 - (T.length - 1 - j) * FS * 1.2], x, 0, r > 0 ? 'start' : 'end')).join('')}`;
  } else {
    const [A, B] = q.t === 'd' ? [[Math.abs(q.a[0]), q.a[1]], [-Math.abs(q.a[0]), q.a[1]]] : [q.a, q.b], [P, Q] = q.t === 'z' ? [[q.at, A[1]], [q.at, B[1]]] : [[A[0], q.at], [B[0], q.at]], p = L.to(...P), e = L.to(...Q), k = Math.abs(p[0] - e[0]) > Math.abs(p[1] - e[1]) ? 1 : 0, c = Math.max(k ? 5.5 : 6, Math.min((k ? L.H : L.W) - 3, p[k])); p[k] = e[k] = c;
    if (L.half && q.t === 'd') { const z = L.to(0, q.at); z[k] = c; g = `<path class="e" d="${ext(L.to(...A), p)}"/>${halfDim(p, z, s)}`; } else g = `<path class="e" d="${ext(L.to(...A), p)}${ext(L.to(...B), e)}"/>${dimLine(p, e, s)}`;
  }
  const c = q.raw ? ST.col.r : ST.col.d; return `<g class="sk-i${on ? ' on' : ''}" data-i="${i}" fill="${c}" stroke="${c}">${g.replace(/<path class="l" (d="[^"]*")\/>/, '<path class="h" $1/>$&')}</g>`;
}
// teljes rajz; ed: { sel, extra } a szerkesztőhöz
export function sketchSvg(app, o, ed = {}) {
  const m = sketchModel(app); if (!m) return ''; ST = o.col ? o : STYLE; const L = layout(m, o), id = ed.id || 'p', RAW = ST.col.r, INK = ST.col.c, wc = ST.w.c, wr = ST.w.r, rw = rawOn(m, o), sg = L.half || o.view === 'v' ? [1] : [1, -1], view = o.view === 'v';
  const D = (loops, sg) => loops.map(P => 'M' + P.map(p => pt(L.to(sg * p[0], p[1]))).join('L') + 'Z').join(''), both = l => sg.map(g => D(l, g)).join('');
  // a megmunkált felület vastag vonal, a nyersen maradt vékony barna
  const edge = want => m.fin.map(P => P.map((p, i) => { const q = P[(i + 1) % P.length]; return !(rw && !p[2]) !== want || (p[0] < 1e-6 && q[0] < 1e-6) ? '' : sg.map(s => `M${pt(L.to(s * p[0], p[1]))}L${pt(L.to(s * q[0], q[1]))}`).join(''); }).join('')).join('');
  const zc = 6 / L.k, ax = `M${pt(L.to(0, L.z0 - zc))}L${pt(L.to(0, L.z1 + zc))}`, one = m.dual ? 0 : 1;
  const lines = m.lines.map(({ s, p }) => (L.half ? [1] : one ? [1, -1] : [s === 'L' ? -1 : 1]).map(g => 'M' + p.map(q => pt(L.to(g * q[0], q[1]))).join('L')).join('')).join('');
  const O = l => { const q = outside(l), T = (r, z) => pt(L.to(-r, z)); return { d: 'M' + q.line.map(p => T(...p)).join('L'), e: q.edges.map(p => `M${T(0, p[1])}L${T(...p)}`).join('') }; }, vr = view && rw ? O(m.raw) : null, vf = view && m.fin.length ? O(m.fin) : null;
  const lab = m.dual && !m.v && !L.half ? [[4, L.H - 3, 'Bal revolver', 'start'], [4, 5, 'Jobb revolver', 'start']] : [], vb = ed.vb || [0, 0, L.W, L.H];
  return `<svg xmlns="http://www.w3.org/2000/svg" class="sk" viewBox="${vb.map(f2).join(' ')}" font-family="Arial, Helvetica, sans-serif" font-size="${ST.fs}">
    <defs><pattern id="sk-h-${id}" width="2.2" height="2.2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="2.2" height="2.2" fill="#eef1f4"/><path d="M0 0V2.2" stroke="${ST.col.h}" stroke-width=".28"/></pattern></defs>
    <style>.sk text{stroke:#fff;stroke-width:1;stroke-linejoin:round;paint-order:stroke}.sk .l,.sk .e{fill:none;stroke-width:${f2(ST.w.d)}}.sk .e{stroke-width:${f2(ST.w.d * .7)}}.sk .a{stroke:none}.sk .h{fill:none;stroke:transparent;stroke-width:4}</style>
    <rect x="-999" y="-999" width="2999" height="2999" fill="#fff"/>
    ${rw ? `<path d="${both(m.raw)}" fill="${o.diff && m.fin.length ? '#fbdcc0' : m.fin.length ? 'none' : `url(#sk-h-${id})`}" fill-rule="evenodd" stroke="${RAW}" stroke-width="${wr}" stroke-dasharray="1.6 1"/>` : ''}
    ${vr ? `<path d="${vr.d}" fill="${o.diff && vf ? '#fbdcc0' : '#fff'}" stroke="${RAW}" stroke-width="${wr}" ${vf ? 'stroke-dasharray="1.6 1"' : ''}/>` : ''}
    ${vf ? `<path d="${vf.d}" fill="#fff" stroke="${INK}" stroke-width="${wc}" stroke-linejoin="round"/><path d="${vf.e}" fill="none" stroke="${INK}" stroke-width="${f2(wc * .6)}"/>` : ''}
    ${m.fin.length ? `<path d="${both(m.fin)}" fill="url(#sk-h-${id})" fill-rule="evenodd"/><path d="${edge(false)}" fill="none" stroke="${RAW}" stroke-width="${f2(wr * 1.2)}"/><path d="${edge(true)}" fill="none" stroke="${INK}" stroke-width="${wc}" stroke-linecap="round"/>` : ''}
    ${lines ? `<path d="${lines}" fill="none" stroke="${INK}" stroke-width="${f2(wc * .8)}"/>` : ''}
    ${o.mdl && m.mod ? `<path d="${both(m.mod)}${view ? O(m.mod).d : ''}" fill="none" stroke="${MODCOL}" stroke-width="${f2(Math.max(.25, wc * .6))}" stroke-linejoin="round"/>` : ''}
    <path d="${ax}" fill="none" stroke="#555" stroke-width=".2" stroke-dasharray="5 1 1 1"/>
    ${lab.map(([x, y, s, a]) => `<text x="${x}" y="${y}" text-anchor="${a}" fill="#555" font-weight="bold">${s}</text>`).join('')}
    ${o.items.map((q, i) => (q.raw && !rw ? '' : itemSvg(L, q, i, ed.sel === i))).join('')}${ed.draft ? `<g opacity=".55">${itemSvg(L, ed.draft, -1)}</g>` : ''}${ed.extra || ''}</svg>`;
}

// ---- a kattintás a legközelebbi sarokra, majd élre ugrik ----
// ax: 0 = átmérőhöz, 1 = hosszhoz keres, ilyenkor az a szakasz nyer, amelyen ez a méret állandó
export function snap(m, x, z, tol, ax = -1) {
  const S = [], add = (loops, raw) => { for (const P of loops) P.forEach((p, i) => { const q = P[(i + 1) % P.length]; for (const s of m.half ? [1] : [1, -1]) S.push([s * p[0], p[1], s * q[0], q[1], raw, P, i]); }); }; add(m.fin, 0); add(m.raw, 1); if (m.modOn) add(m.mod, 0);
  for (const { s, p } of m.lines) for (let i = 0; i + 1 < p.length; i++) for (const g of m.half ? [1] : m.dual ? [s === 'L' ? -1 : 1] : [1, -1]) S.push([g * p[i][0], p[i][1], g * p[i + 1][0], p[i + 1][1], 0, p, i]);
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
  if (q.t === 'c') { const c = L.to(...q.a), T = items.filter(o => o !== q && Array.isArray(o.at)).map(o => L.to(...o.at)), w = autoText(q).length * ST.fs * .56; let best = null; for (const r of [10, 16, 22, 28, 36]) for (const a of [-45, -135, 45, 135, -70, -110, 70, 110]) { const p = [c[0] + (q.r * L.k + r) * Math.cos(a * Math.PI / 180), c[1] + (q.r * L.k + r) * Math.sin(a * Math.PI / 180)], g = Math.abs(a) > 90 ? -1 : 1, e = p[0] + g * w, x0 = Math.min(p[0], e), x1 = Math.max(p[0], e); if (x0 < 2 || x1 > L.W - 2 || p[1] < 12 || p[1] > L.H - 3 || T.some(t => Math.abs(t[1] - p[1]) < ST.fs * 1.7 && Math.abs(t[0] - p[0]) < w * 2.2)) continue; const n = busy(m, L, x0 - 1, p[1] - ST.fs - 1, x1 + 1, p[1] + 1); if (!best || n < best.n) best = { n, p }; if (!n) break; } if (best) return L.from(...best.p); return L.from(c[0] + 8, c[1] - 8); }
  if (q.t === 'x' && q.m) { const u = Math.max(6.5, ST.fs * 1.9), N = items.filter(o => o !== q && o.t === 'x' && typeof o.at === 'number').map(o => o.at), g = (q.a[1] + q.b[1]) / 2 > (L.z0 + L.z1) / 2 ? 1 : -1; for (const s of [g, -g]) for (let i = 1; i < 9; i++) { const at = (s > 0 ? L.z1 : L.z0) + s * (i * u + (m.markX ? 6 : 0)) / L.k, p = L.to(0, at)[0]; if (p > 5 && p < L.W - 3 && !N.some(a => Math.abs(a - at) < u / L.k * .8)) return at; } return L.z1 + u / L.k; }
  if (q.t === 'x') return (q.a[1] + q.b[1]) / 2; const near = items.filter(o => o !== q && o.t === q.t && typeof o.at === 'number').map(o => o.at), d = q.t === 'd', gap = Math.max(6.5, ST.fs * 1.9), step = gap / L.k;
  const pref = d ? (q.raw || q.a[1] < (L.z0 + L.z1) / 2 ? -1 : 1) : q.m ? (q.raw || (q.a[0] + q.b[0]) / 2 < (L.xa + L.xb) / 2 ? -1 : 1) : q.a[0] < 0 && !L.half ? -1 : 1, on = at => { const p = d ? L.to(0, at) : L.to(at, 0); return p[0] >= 6 && p[0] <= L.W - 3 && p[1] >= 5.5 && p[1] <= L.H - 3; };
  for (const s of [pref, -pref]) for (let i = 0; i < 12; i++) { const at = (d ? (s > 0 ? L.z1 : L.z0) : s > 0 ? L.xb : L.xa) + s * ((m.markZ ? 6 / L.k : 0) + step + i * step); if (on(at) && !near.some(a => Math.abs(a - at) < step * .8)) return at; }
  return (d ? (pref > 0 ? L.z1 : L.z0) : pref > 0 ? L.xb : L.xa) + pref * step;
}

const HINT = { d: 'Kattints egy pontra vagy vonalra: az átmérője kerül ki.', z: ['Kattints az első pontra vagy élre.', 'Most a másikra: csak a Z irányú (hossz) távolság számít.'], x: ['Kattints az első pontra vagy élre.', 'Most a másikra: csak a sugárirányú távolság számít.'], r: 'Kattints egy lekerekítésre.', n: 'Kattints oda, ahova a nyíl mutasson, aztán írd be a szöveget.' };
const MHINT = { d: 'Kattints egy furat vagy kör vonalára.', r: 'Kattints egy ívre.', z: ['Kattints az első pontra, vonalra vagy furatközépre.', 'Most a másikra: csak a vízszintes távolság számít.'], x: ['Kattints az első pontra, vonalra vagy furatközépre.', 'Most a másikra: csak a függőleges távolság számít.'] };
const TOOLS = [['', 'Mozgatás'], ['d', 'Átmérő'], ['h', 'Vízszintes'], ['v', 'Függőleges'], ['r', 'Rádiusz'], ['n', 'Felirat']], WIDTHS = [.13, .18, .25, .35, .5, .7, 1], hu = v => String(v).replace('.', ',');

// a szerkesztő a beállítólap ablakában; save(o) minden változás után
// V: marós rajz egy nézete { m, o, all, name }
export function bindSketch(app, root, save, warn = '', V = null) {
  const m = V ? V.m : sketchModel(app), o = clone(V ? V.o : sheetOf(app)), mil = !!V, wk = mil ? 'lw' : 'w', lay = () => (mil ? millLayout(m, o) : layout(m, o)), plan = !mil || m.flat3; if (!m) return null;
  root.innerHTML = `<div class="sk-bar">${TOOLS.filter(t => plan || !t[0] || t[0] === 'n').map(([k, n]) => `<button type="button" data-t="${k}">${n}</button>`).join('')}<span class="sk-gap"></span>${plan ? '<button type="button" data-a="main">Fő méretek</button>' : ''}<button type="button" data-a="undo">Visszavonás</button><button type="button" data-a="clear">Összes törlése</button></div>
    <div class="sk-paper"><div class="sk-svg"></div><div class="sk-hint"></div>${warn ? `<div class="sk-hint">${esc(warn)}</div>` : ''}</div>
    <div class="sk-sel"></div>
    <div class="sk-bar sk-opt">${mil ? '<label>Szélesség <select data-o="w"><option value="h">fél lap</option><option value="f">egész lap</option></select></label>' : ''}<label>${mil ? 'Magasság' : 'Skicc'} <select data-o="size"><option value="k">kicsi</option><option value="n">közepes</option><option value="g">nagy</option><option value="x">egész lap</option></select></label>${mil ? '' : '<label>Ábrázolás <select data-o="view"><option value="t">teljes metszet</option><option value="v">félnézet, félmetszet</option><option value="f">csak a fél darab, nagyobban</option></select></label>'}<label>Lap <select data-o="page"><option value="l">fekvő</option><option value="p">álló</option></select></label>${plan ? '<label><input type="checkbox" data-o="raw"> Nyersdarab</label>' : ''}${m.mod ? '<label title="A betöltött STEP modell vonala kékkel"><input type="checkbox" data-o="mdl"> Kész darab (modell)</label>' : ''}${mil ? `${plan ? '<label><input type="checkbox" data-o="zero"> Nullpont</label>' : ''}<label><input type="checkbox" data-o="shade"> Árnyékolva</label>` : '<label><input type="checkbox" data-o="diff"> Leválasztott anyag színezve</label>'}<label><input type="checkbox" data-o="pic"> Szerszámpálya képe is</label><button type="button" data-a="style" aria-expanded="false">Vonalak és betűk</button></div><div class="sk-style" hidden></div>`;
  const $ = s => root.querySelector(s), box = $('.sk-svg'), H = []; let tool = '', drop = -1, dropF = false, sel = -1, first = null, hov = null, vb = null, L = lay();
  const kind = t => (t === 'h' ? (m.v ? 'x' : 'z') : t === 'v' ? (m.v ? 'z' : 'x') : t), M = () => ({ ...m, raw: rawOn(m, o) ? m.raw : [], modOn: !!(o.mdl && m.mod), half: L.half });   // vízszintes és függőleges a lapon, a gép állása szerint
  const full = () => { const w = !mil && box.clientWidth && box.clientWidth < 600 ? Math.min(L.W, Math.max(120, (m.v ? (L.half ? 1 : 2) * L.R : L.z1 - L.z0) * L.k + 62)) : L.W; return [(L.W - w) / 2, 0, w, L.H]; }, push = () => { H.push(clone(o.items)); if (H.length > 100) H.shift(); }, done = () => { save(clone(o)); draw(); };
  const svg = () => box.firstElementChild, scale = () => { const r = svg().getBoundingClientRect(); return (vb || full())[2] / (r.width || 1); };
  const at = e => { const r = svg().getBoundingClientRect(), v = vb || full(), k = scale(); return [v[0] + (e.clientX - r.left) * k, v[1] + (e.clientY - r.top) * k]; };
  function draw() {
    if (mil) box.style.maxWidth = `calc(${window.innerWidth < 700 ? 90 : 62}vh * ${f2(L.W / L.H)})`;
    const mark = q => { const p = L.to(...q.p), s = 1.6 * Math.min(1, (vb || full())[2] / L.W * 1.4); return `<g fill="none" stroke="#0a66c2" stroke-width=".35"><circle cx="${f2(p[0])}" cy="${f2(p[1])}" r="${f2(s)}"/>${q.k === 'sarok' || q.k === 'közép' ? `<path d="M${pt([p[0] - s, p[1]])}h${f2(2 * s)}M${pt([p[0], p[1] - s])}v${f2(2 * s)}"/>` : ''}</g>`; };
    box.innerHTML = (mil ? (a, b, c) => millSvg(a, m, b, { ...c, all: V.all(), name: V.name }) : sketchSvg)(app, o, { id: 'e', sel, vb: vb || full(), draft: first && hov && drop < 0 ? (q => ({ ...q, at: lane(m, L, o.items, q) }))({ t: kind(tool), ...(mil ? { m: 1 } : {}), a: first.p, b: hov.p }) : null, extra: (first ? mark(first) : '') + (hov && tool ? mark(hov) : '') });
    root.querySelectorAll('[data-t]').forEach(b => { b.classList.toggle('on', b.dataset.t === tool); b.setAttribute('aria-pressed', b.dataset.t === tool); }); $('[data-a=undo]').disabled = !H.length; $('[data-a=clear]').disabled = !o.items.length;
    const h = drop >= 0 ? 'Vidd a méretet a helyére, és kattints. Esc: elveti.' : (mil && MHINT[kind(tool)]) || HINT[kind(tool)]; $('.sk-hint').textContent = h ? (Array.isArray(h) ? h[first ? 1 : 0] : h) + (hov && !first ? (mil ? '  ' + [1, 0].map(i => (m.ax[i] ? m.ax[i][0] + num(m.ax[i][1] * hov.p[i]) : '')).join(' ') : `  Ø${num(2 * Math.abs(hov.p[0]))} Z${num(hov.p[1])}`) : '') : !plan && !o.items.length ? 'Ezen a nézeten felirat tehető a rajzra. Méretezni a merőleges nézeteken és a metszeteken lehet.' : o.items.length ? 'A méretek húzhatók. Kattints egyre, ha át akarod írni vagy törölni.' : 'Válassz egy méretet fent, vagy kezdd a Fő méretek gombbal.';
  }
  function panel(focus) {
    const q = o.items[sel], P = $('.sk-sel'); if (!q) { P.innerHTML = ''; return; } const au = autoText(q);
    P.innerHTML = `<label>${q.t === 'n' ? 'Szöveg' : 'Méret'} <input type="text" maxlength="80" value="${esc(q.txt || '')}" placeholder="${esc(au || 'írd ide')}"></label>${au ? `<small>Üresen hagyva a mért érték: ${esc(au)}</small>` : ''}<label class="sk-ck"><input type="checkbox" ${q.raw ? 'checked' : ''}> nyers méret (barna)</label>${q.m ? `<label class="sk-ck"><input type="checkbox" data-dia ${q.o ? 'checked' : ''}> Ø jellel</label>` : ''}${q.t === 'c' ? `<label class="sk-ck"><input type="checkbox" data-rad ${q.rad ? 'checked' : ''}> sugárként</label>` : ''}<button type="button" data-x="del">Törlés</button>`;
    const i = P.querySelector('input[type=text]'), was = q.txt || ''; let saved = false; i.oninput = () => { if (!saved) { push(); saved = true; } q.txt = i.value; if (!q.txt.trim()) delete q.txt; save(clone(o)); draw(); };
    i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); i.blur(); } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); i.value = was; i.oninput(); i.blur(); } };
    for (const [s, k] of [['data-dia', 'o'], ['data-rad', 'rad']]) { const c = P.querySelector(`[${s}]`); if (c) c.onchange = () => { push(); if (c.checked) q[k] = 1; else delete q[k]; done(); panel(); }; } P.querySelector('input[type=checkbox]').onchange = e => { push(); if (e.target.checked) q.raw = 1; else delete q.raw; done(); }; P.querySelector('[data-x]').onclick = del; if (focus) { i.focus(); i.select(); }
  }
  const pick = (i, f) => { sel = i; draw(); panel(f); }, del = () => { if (sel < 0) return; push(); o.items.splice(sel, 1); sel = -1; panel(); done(); };
  const undo = () => { if (!H.length) return; o.items = H.pop(); sel = -1; drop = -1; first = null; panel(); done(); }, setTool = t => { tool = tool === t ? '' : t; drop = -1; first = null; hov = null; if (tool) { sel = -1; panel(); } draw(); };
  const add = (q, f, touch) => { push(); if (q.at == null) q.at = lane(m, L, o.items, q); if (!q.raw) delete q.raw; o.items.push(q); first = null; sel = o.items.length - 1; hov = null; if (!touch) { drop = sel; dropF = f; } done(); panel(touch && f); };   // egérrel a méret a mutatót követi a következő kattintásig
  const axis = () => { const t = kind(tool); return t === 'd' || t === 'x' ? 0 : t === 'z' ? 1 : -1; };
  function place(p, tol, touch) {
    const [x, z] = L.from(...p), t = kind(tool); if (mil && (tool === 'd' || tool === 'r')) { const c = circleAt(m, x, z, tol * 1.4, true); if (!c || !c.r) return void ($('.sk-hint').textContent = 'Itt nem találok kört vagy ívet. Kattints közvetlenül a vonalára.'); const q = { t: 'c', a: c.c, r: c.r, ...(tool === 'r' ? { rad: 1 } : {}) }; q.at = lane(m, L, o.items, q); return add(q, false, touch); }
    const s = mil ? snapMill(m, x, z, tol, axis(), true) : snap(M(), x, z, tol, axis());
    if (tool === 'd') return Math.abs(s.p[0]) < 1e-3 ? void ($('.sk-hint').textContent = 'Ez a tengelyen van, itt nincs átmérő.') : add({ t: 'd', a: s.p, raw: s.raw }, false, touch);
    if (t === 'z' || t === 'x') { if (!first) { first = s; return draw(); } const i = t === 'z' ? 1 : 0; if (Math.abs(first.p[i] - s.p[i]) < 1e-3) return void ($('.sk-hint').textContent = `A két pont között ${tool === 'h' ? 'vízszintesen' : 'függőlegesen'} nincs távolság, válassz másikat.`); return add({ t, ...(mil ? { m: 1 } : {}), a: first.p, b: s.p, raw: t === 'z' || mil ? first.raw && s.raw : 0 }, false, touch); }
    const out = q => { const c = L.to(...q), d = c[0] < L.W / 2 ? -1 : 1, e = c[1] < L.H / 2 ? -1 : 1; return L.from(Math.max(16, Math.min(L.W - 16, c[0] + d * 11)), Math.max(6, Math.min(L.H - 4, c[1] + e * 10))); };
    if (tool === 'r') { const a = arcAt(m, x, z, tol * 1.6); return a ? add({ t: 'n', a: a.p, at: out(a.p), txt: 'R' + num(a.r > 1 && Math.abs(a.r - Math.round(a.r * 10) / 10) < .04 ? Math.round(a.r * 10) / 10 : a.r) }, false, touch) : add({ t: 'n', a: s.p, at: out(s.p), txt: 'R' }, true, touch); }
    if (tool === 'n') add({ t: 'n', a: s.p, at: out(s.p) }, true, touch);
  }
  // egér, ujj: kattintás = lerakás vagy kijelölés, húzás = méret mozgatása vagy a nagyított lap tolása, görgő és két ujj = nagyítás
  const ptr = new Map(); let g = null, pin = null; const zoom = (c, f) => { const v = vb || full(), w = Math.max(L.W / 12, Math.min(full()[2], v[2] * f)), k = w / v[2]; vb = w > full()[2] * .995 ? null : [c[0] - (c[0] - v[0]) * k, c[1] - (c[1] - v[1]) * k, w, v[3] * k]; draw(); };
  box.addEventListener('wheel', e => { e.preventDefault(); zoom(at(e), Math.exp(e.deltaY * .0015)); }, { passive: false });
  box.onpointerdown = e => { ptr.set(e.pointerId, [e.clientX, e.clientY]); try { box.setPointerCapture(e.pointerId); } catch { /* */ } if (ptr.size === 2) { const [a, b] = [...ptr.values()]; pin = hyp(a[0] - b[0], a[1] - b[1]); g = null; return; } const t = e.target.closest('.sk-i'); g = { i: t ? +t.dataset.i : -1, x: e.clientX, y: e.clientY, p: at(e), v: vb, mv: false, touch: e.pointerType === 'touch' }; };
  box.onpointermove = e => {
    if (ptr.has(e.pointerId)) ptr.set(e.pointerId, [e.clientX, e.clientY]);
    if (pin && ptr.size === 2) { const [a, b] = [...ptr.values()], d = hyp(a[0] - b[0], a[1] - b[1]); zoom(at({ clientX: (a[0] + b[0]) / 2, clientY: (a[1] + b[1]) / 2 }), pin / (d || 1)); pin = d; return; }
    if (drop >= 0 && ptr.size < 2 && e.pointerType !== 'touch') { const q = o.items[drop], w = L.from(...at(e)); if (q) q.at = q.t === 'n' || q.t === 'c' ? w : w[q.t === 'z' ? 0 : 1]; return draw(); }
    if (!g) { if (!tool || e.pointerType === 'touch') return; const [x, z] = L.from(...at(e)); hov = mil && (tool === 'r' || tool === 'd') ? (c => (c ? { p: c.p, k: 'él' } : null))(circleAt(m, x, z, 12 * scale() / L.k)) : mil ? snapMill(m, x, z, 9 * scale() / L.k, axis()) : tool === 'r' ? (() => { const a = arcAt(m, x, z, 16 * scale() / L.k); return a ? { p: a.p, k: 'él' } : null; })() : snap(M(), x, z, 9 * scale() / L.k, axis()); return draw(); }
    if (!g.mv && hyp(e.clientX - g.x, e.clientY - g.y) < (g.touch ? 9 : 4)) return;
    if (!g.mv) { g.mv = true; if (g.i >= 0) { push(); o.items[g.i] = fold(L, o.items[g.i]); g.from = clone(o.items[g.i].at); g.w = L.from(...g.p); sel = g.i; panel(); } }
    if (g.i >= 0) { const q = o.items[g.i], w = L.from(...at(e)), d = [w[0] - g.w[0], w[1] - g.w[1]]; q.at = q.t === 'n' || q.t === 'c' ? [g.from[0] + d[0], g.from[1] + d[1]] : g.from + d[q.t === 'z' ? 0 : 1]; draw(); }
    else if (g.v) { const k = scale(); vb = [g.v[0] - (e.clientX - g.x) * k, g.v[1] - (e.clientY - g.y) * k, g.v[2], g.v[3]]; draw(); }
  };
  box.onpointerup = box.onpointercancel = e => { ptr.delete(e.pointerId); if (pin) { if (!ptr.size) pin = null; return; } const q = g; g = null; if (!q || e.type === 'pointercancel') return draw(); if (drop >= 0) { drop = -1; save(clone(o)); draw(); return panel(dropF); } if (q.mv) { if (q.i >= 0) save(clone(o)); return; } if (tool) place(q.p, (q.touch ? 20 : 10) * scale() / L.k, q.touch); else pick(q.i); };
  box.onpointerleave = () => { if (hov && !g) { hov = null; draw(); } }; box.ondblclick = e => { const t = e.target.closest('.sk-i'); if (t && !tool) pick(+t.dataset.i, true); };
  root.querySelectorAll('[data-t]').forEach(b => { b.onclick = () => setTool(b.dataset.t); });
  $('[data-a=undo]').onclick = undo; $('[data-a=clear]').onclick = () => { push(); o.items = []; sel = -1; panel(); done(); };
  if (plan) $('[data-a=main]').onclick = () => { const N = mil ? millMain(m, o.items, (q, l) => lane(m, L, l, q)) : mainDims(M(), L, o.items); if (!N.length) return void ($('.sk-hint').textContent = 'A fő méretek már rajta vannak.'); push(); o.items.push(...N); sel = -1; panel(); done(); };
  root.querySelectorAll('[data-o]').forEach(x => { const k = x.dataset.o, c = x.type === 'checkbox'; if (c) x.checked = !!o[k]; else x.value = o[k]; x.onchange = () => { o[k] = c ? x.checked : x.value; first = null; drop = -1; const L0 = L; L = lay(); if (Math.abs(L.k / L0.k - 1) > 1e-6) { o.items = relay(o.items, L0, L); H.length = 0; } vb = null; done(); }; });
  // vonalvastagság, szín, betűméret
  const sty = $('.sk-style'), fill = () => {
    const W = (k, n) => `<label>${n} <select data-w="${k}">${[...new Set([...WIDTHS, o[wk][k]])].sort((a, b) => a - b).map(v => `<option value="${v}" ${v === o[wk][k] ? 'selected' : ''}>${hu(v)} mm</option>`).join('')}</select><input type="color" data-c="${k}" value="${o.col[k]}" aria-label="${n} színe"></label>`;
    sty.innerHTML = W('c', 'Kontúr') + W('r', 'Nyersdarab') + W('d', 'Méretek') + `<label>Sraffozás <input type="color" data-c="h" value="${o.col.h}"></label><label>Betűméret <select data-f>${[2.5, 3, 3.4, 4, 5, 6].map(v => `<option value="${v}" ${v === o.fs ? 'selected' : ''}>${hu(v)} mm</option>`).join('')}</select></label><button type="button" data-r>Alapértékek</button>`;
    sty.querySelectorAll('[data-w]').forEach(x => { x.onchange = () => { o[wk] = { ...o[wk], [x.dataset.w]: +x.value }; done(); }; }); sty.querySelectorAll('[data-c]').forEach(x => { x.oninput = () => { o.col = { ...o.col, [x.dataset.c]: x.value }; draw(); }; x.onchange = () => done(); });
    sty.querySelector('[data-f]').onchange = e => { o.fs = +e.target.value; done(); }; sty.querySelector('[data-r]').onclick = () => { { const { w, ...q } = clone(STYLE); Object.assign(o, q, { [wk]: w }); } fill(); done(); };
  }; fill(); $('[data-a=style]').onclick = e => { sty.hidden = !sty.hidden; e.currentTarget.classList.toggle('on', !sty.hidden); e.currentTarget.setAttribute('aria-expanded', String(!sty.hidden)); };
  draw();
  return { note: t => { o.note = t; save(clone(o)); }, get note0() { return o.note; }, key: e => { const inp = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && e.target.type !== 'checkbox'; if (inp) return false; if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { undo(); return true; } if (e.key === 'Delete' || e.key === 'Backspace') { del(); return true; } if (e.key === 'Escape' && drop >= 0) { undo(); return true; } if (e.key === 'Escape' && (tool || sel >= 0)) { if (tool) setTool(''); else pick(-1); return true; } return false; } };
}
