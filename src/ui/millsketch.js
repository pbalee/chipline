// Mart darab rajza a beállítólapra: választható nézetek és metszetek, mindegyik külön, kézzel méretezhető rajz.
// A rajz a test képéből készül (élek, metszett felület), a kattintás az élekre ugrik; a mért helyet egyre nagyobb nagyítású kis képekből pontosítja.
// A pontok [függőleges, vízszintes] sorrendűek, mint az esztergás skiccen [x, z], így a méretvonalak közösek (sketch.js).
import { primsAt, toLocal, toWorld } from '../cnc/millstock.js';
import { solidImage, solidLite } from './solid.js';
import { ringSegs, thinTo } from './revolve.js';
import { useStyle, itemSvg, bindSketch, sheetOf, SIZES, MODCOL } from './sketch.js';
import { meshOf, edgesOf } from '../cnc/feat3d.js';
const RAD = Math.PI / 180, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], hyp = Math.hypot, f2 = n => n.toFixed(2), r3 = v => Math.round(v * 1000) / 1000 + 0, esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = v => String(+(Math.round(v * 100) / 100).toFixed(2)), hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));

export const VIEWS = { top: ['Felülnézet', 0, 0], bottom: ['Alulnézet', 0, -180], front: ['Elölnézet', 0, -90], back: ['Hátulnézet', 180, -90], side: ['Jobb oldalnézet', -90, -90], left: ['Bal oldalnézet', 90, -90], iso: ['3D nézet', -35, -62], isoFL: ['3D nézet balról', 35, -62] };
export const SECS = { y: ['X irányban (XZ sík)', 'Y'], x: ['Y irányban (YZ sík)', 'X'], z: ['Vízszintes (XY sík)', 'Z'], a: ['Ferdén, a közepén át', 'szög'] };
const FROM = { y: ['front', 'back'], x: ['side', 'left'], z: ['top', 'bottom'] };
const fin = v => typeof v === 'number' && Number.isFinite(v);
// egy rajz: { v: nézet } vagy { s: metszet iránya, p: helye (null: középen), f: a másik oldalról nézve }, w: 'h' fél / 'f' egész lapszélesség
export const cleanView = (q, items) => (q && (VIEWS[q.v] || SECS[q.s]) ? { ...(SECS[q.s] ? { s: q.s, p: fin(q.p) ? q.p : null, ...(q.f ? { f: 1 } : {}) } : { v: q.v }), w: q.w === 'f' ? 'f' : 'h', size: SIZES[q.size] ? q.size : 'n', raw: q.raw !== false, mdl: !!q.mdl, shade: !!q.shade, zero: q.zero !== false, items: items(q.items) } : null);
export const defaultViews = () => [{ v: 'top', w: 'h', size: 'n', raw: true, zero: true, items: [] }, { s: 'y', p: null, w: 'h', size: 'n', raw: true, zero: true, items: [] }];
export const viewsOf = o => o.mill || defaultViews();

// a nézet sorai: jobbra, fel, a néző felé (mint millview.js rot)
export function rows(q) {
  let yaw, pitch; if (q.s === 'a') { yaw = -(q.p || 0) + (q.f ? 180 : 0); pitch = -90; } else [, yaw, pitch] = VIEWS[q.s ? FROM[q.s][q.f ? 1 : 0] : q.v];
  const n = v => Math.round(v * 1e12) / 1e12 + 0, c = Math.cos(yaw * RAD), s = Math.sin(yaw * RAD), d = Math.cos(pitch * RAD), e = Math.sin(pitch * RAD); return [[c, -s, 0], [s * d, c * d, -e], [s * e, c * e, d]].map(r => r.map(n));
}
const boxOf = b => b.wbox || b.box, mid = b => { const B = boxOf(b); return [(B[0] + B[1]) / 2, (B[2] + B[3]) / 2, (B[4] + B[5]) / 2]; }, corners = b => { const B = boxOf(b); return [0, 1, 2, 3, 4, 5, 6, 7].map(i => [B[i & 1], B[2 + (i >> 1 & 1)], B[4 + (i >> 2)]]); };
export const secRange = (q, b) => { const B = boxOf(b), i = 'xyz'.indexOf(q.s); return i < 0 ? [-180, 180] : [B[2 * i], B[2 * i + 1]]; };
export const secPos = (q, b) => { if (q.s === 'a') return q.p || 0; const [a, z] = secRange(q, b); return fin(q.p) ? Math.max(a, Math.min(z, q.p)) : r3((a + z) / 2); };
const planePt = (q, b) => { const m = mid(b), i = 'xyz'.indexOf(q.s); if (i >= 0) m[i] = secPos(q, b); return m; };
export const letters = V => { let n = 0; return V.map(q => (q.s ? String.fromCharCode(65 + n++ % 26) : '')); };
export const viewName = (q, L) => (q.s ? `${L}–${L} metszet` : VIEWS[q.v][0]);

const segsOf = b => {
  if (b.type === 'rev' && (!b.segs || !b.lite && solidLite())) b.segs = ringSegs(thinTo(b.loops, .005, (b.lite = solidLite()) ? 60 : 200).map(P => P.map(p => [p[0], p[1], p[2] ? 0 : 1])));
  if (b.type === 'ext' && !b.segs) { const K = 1e4; b.segs = ringSegs(thinTo(b.poly.map(P => P.map(p => [p[0] + K, p[1], 1])), .005, 200)); for (let i = 0; i < b.segs.length; i += 9) { b.segs[i] -= K; b.segs[i + 2] -= K; } }
  return b.segs;
};
// a képből: 0 háttér, 1 felület, 2 él, 3 metszet vonalkája
function classify(d, n) { const M = new Uint8Array(n); for (let i = 0; i < n; i++) { const a = d[i * 4 + 3], l = d[i * 4]; M[i] = a < 90 ? 0 : l < 90 ? 2 : l < 205 ? 3 : 1; } return M; }
let tmp = null;
function shot(m, x0, z1, k, w, h, o = {}) {   // x0, z1: a kép bal felső sarka [vízszintes, függőleges]; k: képpont / mm
  if (m.prims.field) m.prims.field.at(1e12); const u = o.line || 1, im = solidImage(m.base, segsOf(m.base), m.prims, { M: m.M, b: [0, 0, 0], k: k / u, ox: -x0 * k / u, oy: z1 * k / u, w: w / u, h: h / u, scale: u, depth: m.depth, cut: m.cut, edges: !o.noEdge, plan: !o.noEdge, hs: 1.8, sync: true, colM: o.colM || [255, 255, 255], colR: o.colR || [255, 255, 255], colN: o.colN || [255, 255, 255] });
  if (!im) return null; tmp ||= document.createElement('canvas'); tmp.width = w; tmp.height = h; const c = tmp.getContext('2d', { willReadFrequently: true }); c.clearRect(0, 0, w, h); c.drawImage(im, 0, 0, w, h, 0, 0, w, h); return c.getImageData(0, 0, w, h);
}

// a nézet adatai; null, ha nincs nyersdarab
export function millModel(app, q) {
  const sim = app.isMill() && !app.isMT() && app.timeline && app.millSolid(); if (!sim) return null;
  const key = JSON.stringify([q.v, q.s, q.p, q.f]), C = app._mvm && app._mvm.sim === sim ? app._mvm : (app._mvm = { sim, m: new Map(), prims: primsAt(sim, app.timeline.total + 1).list }); if (C.m.has(key)) return withModel(app, C.m.get(key), q);
  const b = sim.base, W = rows(q), pt = planePt(q, b), V = corners(b), pr = p => [dot(W[1], p), dot(W[0], p)];   // [függőleges, vízszintes]
  const m = { mill: 1, v: false, dual: false, base: b, prims: C.prims, W, M: W.map(r => toLocal(b, r)), pr, depth: Math.max(...V.map(p => dot(W[2], p))) + 10, cut: q.s ? [[toLocal(b, W[2]), dot(W[2], pt)]] : [], flat3: !/^iso/.test(q.v || ''), corners: [], lines: [], img: new Map(), zero: pr([0, 0, 0]), pt };
  const P = V.map(pr); Object.assign(m, { xa: Math.min(...P.map(p => p[0])), xb: Math.max(...P.map(p => p[0])), z0: Math.min(...P.map(p => p[1])), z1: Math.max(...P.map(p => p[1])) }); m.R = Math.max(Math.abs(m.xa), Math.abs(m.xb));
  m.raw = m.flat3 ? outline(m) : []; m.circ = circles(app, m, sim); m.ax = [0, 1].map(i => { const w = W[1 - i], j = w.findIndex(v => Math.abs(v) > .9999); return j < 0 ? null : ['XYZ'[j], Math.sign(w[j])]; });   // melyik tengely: [függőleges, vízszintes]
  if (C.m.size > 40) C.m.clear(); C.m.set(key, m); return withModel(app, m, q);
}
// a kész darab (modell) vonalai a nézetben: nézeten a test élei, metszeten a metszet
function withModel(app, m, q) {
  const M = app.modelOf ? meshOf(app.modelOf()) : null; if (m._mo === M) return m; m._mo = M; m.mod = null; if (!M) return m; const out = [], had = new Set(), N = m.W[2], add = (a, b) => { const p = m.pr(a).map(r3), e = m.pr(b).map(r3); if (hyp(p[0] - e[0], p[1] - e[1]) < .002) return; const k = [p, e].map(String).sort().join('|'); if (!had.has(k)) { had.add(k); out.push([p, e]); } };
  if (q.s) { const h = dot(N, m.pt); for (const s of M.S) { const D = s.P.map(p => dot(N, p) - h || 1e-9); for (const t of s.T) { const c = []; for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) { const a = t.v[i], b = t.v[j], u = D[a], v = D[b]; if (u > 0 === v > 0) continue; const f = u / (u - v); c.push(s.P[a].map((w, n) => w + (s.P[b][n] - w) * f)); } if (c.length === 2) add(c[0], c[1]); } } }
  else { const E = edgesOf(M); if (E.length < 40000) for (const e of E) add(e.a, e.b); }
  if (out.length) { m.mod = out; const P = out.flat(); m.modE = [Math.min(...P.map(p => p[0])), Math.max(...P.map(p => p[0])), Math.min(...P.map(p => p[1])), Math.max(...P.map(p => p[1]))]; } return m;
}
// a nyersdarab körvonala a nézetben
function outline(m) {
  const b = m.base, N = m.M[2], up = Math.abs(N[2]) > .999, L = p => m.pr(toWorld(b, p));
  if (up && b.type === 'ext') return b.poly.map(P => P.map(p => L([p[0], p[1], 0])));
  if (up && b.type === 'rev') { const R = b.loops.flat().map(p => p[0]), r = Math.max(...R), i = Math.min(...R), ring = r => Array.from({ length: 96 }, (_, k) => L([b.c[0] + r * Math.cos(k * Math.PI / 48), b.c[1] + r * Math.sin(k * Math.PI / 48), 0])); return [ring(r), ...(i > .01 ? [ring(i)] : [])]; }
  if (b.type === 'rev' && Math.abs(N[2]) < .001) { const t = [-N[1], N[0]]; return b.loops.flatMap(P => [1, -1].map(g => P.map(p => L([b.c[0] + g * p[0] * t[0], b.c[1] + g * p[0] * t[1], p[1]])))); }
  return [[[m.xa, m.z0], [m.xb, m.z0], [m.xb, m.z1], [m.xa, m.z1]]];
}
// a nézet irányába eső tengelyű körök: furatok, körmarások, ívek { c: [függőleges, vízszintes], r }
function circles(app, m, sim) {
  if (!m.flat3) return []; const b = m.base, out = new Map(), par = d => Math.abs(dot(d, m.M[2])) > .99999, add = (p, r) => { if (!(r > .01)) return; const c = m.pr(toWorld(b, p)).map(r3), k = c.map(v => v.toFixed(2)) + '|' + r.toFixed(2); if (!out.has(k) && out.size < 6000) out.set(k, { c, r: r3(r) }); };
  for (const s of m.prims) if (!s.box && !s.wedge && par(s.d)) for (const r of [s.r0, s.r1, s.i0, s.i1]) add(s.a, r);
  if (Math.abs(m.M[2][2]) > .99999) { if (b.type === 'rev') for (const p of b.loops.flat()) add([b.c[0], b.c[1], 0], p[0]); if (b.hole) add([b.hole.x, b.hole.y, 0], b.hole.r); if (b.type === 'ext') for (const P of b.poly) for (const q of arcsIn(P)) add([...q.c, 0], q.r); }
  const ch = app.timeline.ch.L; if (ch) for (const e of ch.res.trace) for (const s of e.segs) if (s.arc && s.arc.h === 'z' && (s.type === 'arc' || s.type === 'feed')) { const t = app.toolInfo(e), R = t && t.dia / 2, x = ch.res.toolAxis(s.from).d; if (!(R > 0) || !x) continue; const c = ch.res.toPart({ ...s.from, [s.arc.u]: s.arc.cu, [s.arc.v]: s.arc.cv }, s.wcs, s.sub), o = ch.res.toPart(s.from, s.wcs, s.sub), rad = s.arc.rad ?? hyp(...c.map((v, i) => v - o[i])), u = ch.res.toPart({ ...s.from, [s.arc.u]: s.arc.cu, [s.arc.v]: s.arc.cv, z: s.from.z + 1 }, s.wcs, s.sub).map((v, i) => v - c[i]); if (Math.abs(dot(u, m.W[2])) < .9999) continue; const l = toLocal(b, c); add(l, rad + R); add(l, Math.abs(rad - R)); }
  return [...out.values()];
}
// a sokszögre bontott ívek visszakeresése: egyenlő szögben forduló rövid szakaszok
function arcsIn(P) {
  const n = P.length, out = [], c3 = (a, b, c) => { const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1])); if (Math.abs(d) < 1e-9) return null; const A = a[0] ** 2 + a[1] ** 2, B = b[0] ** 2 + b[1] ** 2, D = c[0] ** 2 + c[1] ** 2, x = (A * (b[1] - c[1]) + B * (c[1] - a[1]) + D * (a[1] - b[1])) / d, y = (A * (c[0] - b[0]) + B * (a[0] - c[0]) + D * (b[0] - a[0])) / d; return { c: [x, y], r: hyp(a[0] - x, a[1] - y) }; };
  for (let i = 0; i < n; i++) { const a = c3(P[i], P[(i + 1) % n], P[(i + 2) % n]), b = c3(P[(i + 1) % n], P[(i + 2) % n], P[(i + 3) % n]); if (a && b && Math.abs(a.r - b.r) < .02 * a.r + .005 && hyp(a.c[0] - b.c[0], a.c[1] - b.c[1]) < .02 * a.r + .005) out.push({ c: a.c, r: Math.round(a.r * 100) / 100 }); } return out;
}

// ---- papír ----
export const paperW = (o, q) => { const W = o.page === 'p' ? 190 : 277; return q.w === 'f' ? W : (W - 5) / 2; };
export function millLayout(m, o) {
  const B = o.mdl && m.mod ? m.modE : [m.xa, m.xb, m.z0, m.z1], xa = Math.min(m.xa, B[0]), xb = Math.max(m.xb, B[1]), z0 = Math.min(m.z0, B[2]), z1 = Math.max(m.z1, B[3]), W = paperW(o, o), H = SIZES[o.size] || SIZES.n, w = z1 - z0, h = xb - xa, k = Math.min((W - (o.w === 'f' ? 60 : 44)) / w, (H - 36) / h), zm = (z0 + z1) / 2, xm = (xa + xb) / 2, y0 = H / 2 + 1;
  return { W, H, k, R: m.R, xa, xb, z0, z1, half: false, to: (x, z) => [W / 2 + (z - zm) * k, y0 - (x - xm) * k], from: (a, b) => [xm + (y0 - b) / k, zm + (a - W / 2) / k] };
}
// a rajz képe; s: képpont / papír mm
function imgOf(m, L, o) {
  const key = [L.k.toFixed(5), o.shade ? 1 : 0, o.col.c, o.col.h, o.w3.c].join(); if (m.img.has(key)) return m.img.get(key);
  const s = 9, k = L.k * s, pad = 4, w = Math.max(8, Math.ceil((L.z1 - L.z0) * k) + 2 * pad), h = Math.max(8, Math.ceil((L.xb - L.xa) * k) + 2 * pad), x0 = L.z0 - pad / k, z1 = L.xb + pad / k, line = Math.max(1, Math.round(o.w3.c * s / 1.3)) / .8;
  const D = shot(m, x0, z1, k, w, h, { line }); if (!D) return null; const d = D.data, M = classify(d, w * h), ink = hex(o.col.c), ha = hex(o.col.h); let S = null;
  if (o.shade) S = shot(m, x0, z1, k, w, h, { noEdge: true, colM: [206, 212, 218], colR: [214, 186, 158], colN: [206, 212, 218] });
  for (let i = 0; i < w * h; i++) { const j = i * 4, t = M[i], c = t === 2 ? ink : t === 3 ? ha : S && S.data[j + 3] > 90 ? [0, 1, 2].map(e => 110 + S.data[j + e] * .57) : [255, 255, 255]; d[j] = c[0]; d[j + 1] = c[1]; d[j + 2] = c[2]; d[j + 3] = t ? 255 : 0; }
  tmp.width = w; tmp.height = h; tmp.getContext('2d').putImageData(D, 0, 0); const q = { url: tmp.toDataURL('image/png'), M, w, h, k, x0, z1 };
  // a kész test széle a képen: a fő méretekhez
  let a = w, b = -1, c = h, e = -1; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (M[y * w + x]) { if (x < a) a = x; if (x > b) b = x; if (y < c) c = y; if (y > e) e = y; } q.bb = b < 0 ? null : [a, b + 1, c, e + 1];
  for (const g of m.circ) { const n = 60; let ok = 0; for (let i = 0; i < n; i++) if (edgeAt(q, g.c[0] + g.r * Math.sin(i / n * 2 * Math.PI), g.c[1] + g.r * Math.cos(i / n * 2 * Math.PI), Math.ceil(line) + 1)) ok++; (g.see ||= new Map()).set(q, ok / n); }
  if (m.img.size > 3) m.img.delete(m.img.keys().next().value); m.img.set(key, q); return q;
}
// felülnézeti kép a gravír rajzoló alá: { cv, x0, z1, k, m }; col: a vonalak színe
export function topPicture(app, col) {
  const m = millModel(app, { v: 'top' }); if (!m) return null; const w = m.z1 - m.z0, h = m.xb - m.xa, k = Math.min(1600 / w, 1600 / h, 40), I = imgOf(m, { k: k / 9, z0: m.z0, z1: m.z1, xa: m.xa, xb: m.xb }, { col: { c: '#111111', h: '#777777' }, w3: { c: .3 } }); if (!I) return null; m.I = I; m.rawOn = m.raw.length > 0; m.zeroOn = true;
  const cv = document.createElement('canvas'); cv.width = I.w; cv.height = I.h; const c = cv.getContext('2d'), D = c.createImageData(I.w, I.h), r = hex(col); for (let i = 0; i < I.M.length; i++) { const t = I.M[i]; if (t) D.data.set([...r, t === 2 ? 150 : 20], i * 4); } c.putImageData(D, 0, 0); return { cv, x0: I.x0, z1: I.z1, k: I.k, m };
}
const edgeAt = (I, x, z, r) => { const px = Math.floor((z - I.x0) * I.k), py = Math.floor((I.z1 - x) * I.k); for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const a = px + i, b = py + j; if (a >= 0 && b >= 0 && a < I.w && b < I.h && I.M[b * I.w + a] === 2) return true; } return false; };

// a képpont két, egymással szöget bezáró él találkozása-e; 0…1: milyen tisztán
function cornerness(M, w, h, x, y, ro) {
  const at = (a, b) => a >= 0 && b >= 0 && a < w && b < h && M[b * w + a] === 2, on = (a, b) => at(Math.round(a), Math.round(b)), n = 48, hit = []; for (let i = 0; i < n; i++) hit.push(on(x + ro * Math.cos(i / n * 2 * Math.PI), y + ro * Math.sin(i / n * 2 * Math.PI)));
  if (hit.every(v => v)) return 0; const G = []; let s = hit.findIndex((v, i) => !v && hit[(i + 1) % n]); if (s < 0) return 0; for (let i = 1; i <= n; i++) { const j = (s + i) % n; if (hit[j]) { if (!hit[(j + n - 1) % n]) G.push([i, i]); else G[G.length - 1][1] = i; } }
  const A = G.map(([a, b]) => (s + (a + b) / 2) / n * 2 * Math.PI), sup = A.map(t => { let c = 0; for (let r = 1; r < ro; r++) if (on(x + r * Math.cos(t), y + r * Math.sin(t))) c++; return c / (ro - 1); }); let best = 0;
  for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) { const d = Math.abs(((A[i] - A[j]) / Math.PI * 180 + 540) % 360 - 180); if (d > 35 && d < 148) best = Math.max(best, Math.min(sup[i], sup[j])); } return best;
}
// a (px, py) képponthoz legközelebbi él és sarok a képen
function near(I, px, py, tol, ro) {
  let e = null; const C = [], T = Math.ceil(tol); for (let y = Math.max(0, Math.floor(py - T)); y <= Math.min(I.h - 1, py + T); y++) for (let x = Math.max(0, Math.floor(px - T)); x <= Math.min(I.w - 1, px + T); x++) {
    if (I.M[y * I.w + x] !== 2) continue; const d = hyp(x + .5 - px, y + .5 - py); if (d > tol) continue; if (!e || d < e.d) e = { d, x: x + .5, y: y + .5 }; const c = cornerness(I.M, I.w, I.h, x, y, ro); if (c > .82) C.push({ d, x: x + .5, y: y + .5, c });
  }
  // a sarok képpontjai csoportban állnak: a legközelebbi csoport legtisztább pontjainak közepe
  let c = null; if (C.length) { C.sort((a, b) => a.d - b.d); const G = C.filter(q => hyp(q.x - C[0].x, q.y - C[0].y) < ro * 1.6), t = Math.max(...G.map(q => q.c)) - .001, B = G.filter(q => q.c >= t), x = B.reduce((s, q) => s + q.x, 0) / B.length, y = B.reduce((s, q) => s + q.y, 0) / B.length; c = { x, y, d: hyp(x - px, y - py) }; }
  return { e, c };
}
// pontosítás: a talált hely körül nyolcszoros nagyítású kis képek egymás után
export function refine(m, I, p, corner, ax = -1) {   // ax: 1 vízszintesen, 0 függőlegesen keresi az élt
  let [x, z] = p, k = I.k; const N = 96, K = 8;
  for (let i = 0; i < 4 && k < 900; i++) {
    k *= K; const z0 = z - N / 2 / k, x1 = x + N / 2 / k, D = shot(m, z0, x1, k, N, N); if (!D) break; const J = { M: classify(D.data, N * N), w: N, h: N }, g = ax < 0 ? (q => (corner ? q.c || q.e : q.e))(near(J, N / 2, N / 2, 46, 9)) : line(J, N, ax); if (!g) break; z = z0 + g.x / k; x = x1 - g.y / k;
  }
  return [x, z].map(v => { const a = Math.round(v * 100) / 100; return Math.abs(v - a) < .004 ? a + 0 : r3(v); });
}
function line(J, N, ax) { const h = N / 2; for (let d = 0; d < h; d++) for (const s of [d, -d - 1]) if (J.M[ax ? h * N + h + s : (h + s) * N + h] === 2) return ax ? { x: h + s + .5, y: h } : { x: h, y: h + s + .5 }; return null; }
const seen = (g, I) => (g.see && g.see.get(I)) || 0;

// ---- ugrás: körközéppont, nullpont, sarok, él, nyers körvonal ----
export function snapMill(m, x, z, tol, ax, exact) {
  const I = m.I; let b = null; const put = (d, o) => { if (d < tol && (!b || d + o.w < b.d + b.w - 1e-9)) b = { d, ...o }; };
  if (I) {
    const n = near(I, (z - I.x0) * I.k, (I.z1 - x) * I.k, tol * I.k, 12), P = q => [I.z1 - q.y / I.k, I.x0 + q.x / I.k];
    if (n.e) put(n.e.d / I.k, { p: P(n.e), raw: 0, w: 0, k: 'él', img: 1 }); if (n.c) put(n.c.d / I.k, { p: P(n.c), raw: 0, w: -tol * .45, k: 'sarok', img: 1 });
    for (const g of m.circ) { if (seen(g, I) < .3) continue; put(hyp(g.c[0] - x, g.c[1] - z), { p: g.c, raw: 0, w: -tol * .5, k: 'közép' }); if (seen(g, I) > .9) for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) put(hyp(g.c[0] + i * g.r - x, g.c[1] + j * g.r - z), { p: [g.c[0] + i * g.r, g.c[1] + j * g.r], raw: 0, w: -tol * .35, k: 'él' }); }
  }
  if (m.zeroOn) put(hyp(m.zero[0] - x, m.zero[1] - z), { p: m.zero, raw: 0, w: -tol * .5, k: 'közép' });
  if (m.rawOn) for (const P of m.raw) P.forEach((p, i) => { const q = P[(i + 1) % P.length], u = q[0] - p[0], v = q[1] - p[1], l = u * u + v * v; if (P.length < 40) put(hyp(p[0] - x, p[1] - z), { p, raw: 1, w: -tol * .3, k: 'sarok' }); if (l < 1e-9) return; const t = Math.max(0, Math.min(1, ((x - p[0]) * u + (z - p[1]) * v) / l)), g = [p[0] + u * t, p[1] + v * t]; put(hyp(g[0] - x, g[1] - z), { p: g, raw: 1, w: tol * .15, k: 'él' }); });
  if (m.modOn) for (const [p, q] of m.mod) { const u = q[0] - p[0], v = q[1] - p[1], l = u * u + v * v, t = Math.max(0, Math.min(1, ((x - p[0]) * u + (z - p[1]) * v) / l)), g = [p[0] + u * t, p[1] + v * t], d = hyp(g[0] - x, g[1] - z); if (d >= tol) continue; put(d, { p: g, raw: 0, w: tol * .1, k: 'él' }); if (l > .25) for (const e of [p, q]) put(hyp(e[0] - x, e[1] - z), { p: e, raw: 0, w: -tol * .3, k: 'sarok' }); }
  if (!b) return { p: [Math.round(x * 10) / 10, Math.round(z * 10) / 10], raw: 0, k: 'szabad' };
  return { p: exact && b.img ? refine(m, I, b.p, b.k === 'sarok', b.k === 'sarok' ? -1 : ax) : b.p.map(r3), raw: b.raw, k: b.k };
}
// hány élképpont esik egy papíron adott téglalapba (feliratok helyéhez)
export const busy = (m, L, x0, y0, x1, y1) => { const I = m.I; if (!I) return 0; const [a, b] = L.to(I.z1, I.x0), k = I.k / L.k; let n = 0; for (let y = Math.max(0, Math.floor((y0 - b) * k)); y < Math.min(I.h, (y1 - b) * k); y += 2) for (let x = Math.max(0, Math.floor((x0 - a) * k)); x < Math.min(I.w, (x1 - a) * k); x += 2) if (I.M[y * I.w + x] === 2) n++; return n; };
// a pont alatti kör vagy ív: előbb a furatokból és ívekből, különben a kép élére illesztve
export function circleAt(m, x, z, tol, exact) {
  const I = m.I; if (!I) return null; let best = null;
  for (const g of m.circ) { const d = Math.abs(hyp(x - g.c[0], z - g.c[1]) - g.r); if (d > tol) continue; const t = Math.atan2(x - g.c[0], z - g.c[1]), a = Math.min(.5, 14 / (g.r * I.k)); let ok = 0; for (let i = -4; i <= 4; i++) if (edgeAt(I, g.c[0] + g.r * Math.sin(t + i / 4 * a), g.c[1] + g.r * Math.cos(t + i / 4 * a), 3)) ok++; const s = d - seen(g, I) * tol * .4 - ok / 9 * tol * .3; if (ok >= 7 && (!best || s < best.s)) best = { s, c: g.c, r: g.r, full: seen(g, I) > .9, p: [g.c[0] + g.r * Math.sin(t), g.c[1] + g.r * Math.cos(t)] }; }
  if (best) return best; const n = near(I, (z - I.x0) * I.k, (I.z1 - x) * I.k, tol * I.k, 12); if (!n.e) return null; if (!exact) return { p: [I.z1 - n.e.y / I.k, I.x0 + n.e.x / I.k], r: 0 };
  // az él mentén mindkét irányba tapogatva három pontosított pont adja a kört
  const at = (a, b) => { for (let r = 0; r < 3; r++) for (const [i, j] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) { const X = Math.floor(a + i), Y = Math.floor(b + j); if (X >= 0 && Y >= 0 && X < I.w && Y < I.h && I.M[Y * I.w + X] === 2) return [X + .5, Y + .5]; } return null; }, S = 9, H = []; for (let i = 0; i < 72; i++) { const t = i / 36 * Math.PI, q = at(n.e.x + S * Math.cos(t), n.e.y + S * Math.sin(t)); if (q) H.push([q, t]); } if (H.length < 2) return null;
  const walk = t0 => { let c = [n.e.x, n.e.y], t = t0, L = [c]; for (let i = 0; i < 9; i++) { let g = null; for (let j = 0; j <= 14 && !g; j++) for (const s of [1, -1]) { const u = t + s * j * .035, q = at(c[0] + S * Math.cos(u), c[1] + S * Math.sin(u)); if (q) { g = [q, Math.atan2(q[1] - c[1], q[0] - c[0])]; break; } } if (!g) break; c = g[0]; t = g[1]; L.push(c); } return L; };
  const A = walk(H[0][1]), B = walk(H[0][1] + Math.PI); if (A.length < 3 || B.length < 3) return null; const P = q => refine(m, I, [I.z1 - q[1] / I.k, I.x0 + q[0] / I.k], false), a = P(A[A.length - 2]), c = P(B[B.length - 2]), b = P([n.e.x, n.e.y]);
  const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1])); if (Math.abs(d) < 1e-6) return null; const u = a[0] ** 2 + a[1] ** 2, v = b[0] ** 2 + b[1] ** 2, w = c[0] ** 2 + c[1] ** 2, o = [(u * (b[1] - c[1]) + v * (c[1] - a[1]) + w * (a[1] - b[1])) / d, (u * (c[0] - b[0]) + v * (a[0] - c[0]) + w * (b[0] - a[0])) / d], r = hyp(a[0] - o[0], a[1] - o[1]); if (!(r < 5e3 / I.k * 4)) return null;
  const chk = P(A[Math.floor(A.length / 2)]); if (Math.abs(hyp(chk[0] - o[0], chk[1] - o[1]) - r) > Math.max(.03, r * .02)) return null; const nice = Math.round(r * 10) / 10; return { c: o.map(r3), r: Math.abs(r - nice) < .06 ? nice : Math.round(r * 100) / 100, p: b };
}
// fő méretek: a kész darab és a nyersdarab befoglaló mérete, és az azonos furatok átmérője
export function millMain(m, items, laneOf) {
  const I = m.I, out = [], same = (a, b) => Math.abs(a - b) < .006, box = B => ({ z: { t: 'z', m: 1, a: [B[3], B[0]], b: [B[3], B[1]] }, x: { t: 'x', m: 1, a: [B[2], B[0]], b: [B[3], B[0]] } });   // B: bal, jobb, alul, felül
  const R = [m.z0, m.z1, m.xa, m.xb]; let F = null;
  if (I && I.bb) { const [a, b, c, d] = I.bb, u = x => I.x0 + x / I.k, v = y => I.z1 - y / I.k, find = (vert, at, back) => { const n = vert ? I.h : I.w; for (let j = 0; j < 2 * n; j++) { const i = Math.floor(n / 2) + (j % 2 ? -(j + 1) / 2 : j / 2); if (i < 0 || i >= n) continue; const X = vert ? at : i, Y = vert ? i : at; if (I.M[Y * I.w + X]) return refine(m, I, [v(Y + .5), u(X + .5)], false, vert ? 1 : 0)[vert ? 1 : 0]; } return back; }; F = [find(1, a, u(a)), find(1, b - 1, u(b)), find(0, d - 1, v(d)), find(0, c, v(c))]; F.forEach((q, i) => { if (Math.abs(q - R[i]) < .012) F[i] = R[i]; }); }
  const N = box(R), G = F && box(F); for (const t of ['z', 'x']) { const i = t === 'z' ? 0 : 2, eq = F && same(F[i + 1] - F[i], R[i + 1] - R[i]); if (G) out.push(G[t]); if (!eq && m.rawOn) out.push({ ...N[t], raw: 1 }); }
  if (I) { const by = new Map(); for (const g of m.circ) if (seen(g, I) > .9) { const k = g.r.toFixed(2); if (!by.has(k)) by.set(k, []); by.get(k).push(g); } for (const L of [...by.values()].slice(0, 12)) { const g = L.reduce((a, b) => (b.c[0] + b.c[1] > a.c[0] + a.c[1] ? b : a)); out.push({ t: 'c', a: g.c, r: g.r, n: L.length }); } }
  const key = q => q.t + (q.t === 'c' ? q.r.toFixed(2) : num(Math.abs(q.a[q.t === 'z' ? 1 : 0] - q.b[q.t === 'z' ? 1 : 0]))), have = new Set(items.map(key)), res = out.filter(q => !have.has(key(q)));
  for (const q of res) q.at = laneOf(q, [...items, ...res]); return res;
}

// a rajz: kép, nyers körvonal, nullpont, metszetek helye, cím, méretek
export function millSvg(app, m, o, ed = {}) {
  useStyle(o); const L = millLayout(m, o), I = imgOf(m, L, { ...o, w3: o.lw || o.w3 }); m.I = I; m.rawOn = o.raw !== false && m.raw.length > 0; m.zeroOn = o.zero !== false && m.flat3; const vb = ed.vb || [0, 0, L.W, L.H], lw = o.lw || o.w3, pt = p => { const q = L.to(...p); return f2(q[0]) + ' ' + f2(q[1]); }, fs = o.fs;
  const A = I && L.to(I.z1, I.x0), im = I ? `<image href="${I.url}" x="${f2(A[0])}" y="${f2(A[1])}" width="${f2(I.w / I.k * L.k)}" height="${f2(I.h / I.k * L.k)}" preserveAspectRatio="none"/>` : `<text x="${f2(L.W / 2)}" y="${f2(L.H / 2)}" text-anchor="middle" fill="#555">A rajzhoz grafikus gyorsítás (WebGL) kell, ez itt nem érhető el.</text>`;
  const raw = m.rawOn ? `<path d="${m.raw.map(P => 'M' + P.map(pt).join('L') + 'Z').join('')}" fill="none" stroke="${o.col.r}" stroke-width="${lw.r}" stroke-dasharray="1.6 1"/>` : '';
  m.modOn = !!(o.mdl && m.mod); const mod = m.modOn ? `<path d="${m.mod.map(q => 'M' + q.map(pt).join('L')).join('')}" fill="none" stroke="${MODCOL}" stroke-width="${f2(Math.max(.2, lw.c * .5))}" stroke-linecap="round"/>` : '';
  let z = ''; if (m.zeroOn) { const p = L.to(...m.zero); if (p[0] > 4 && p[1] > 4 && p[0] < L.W - 4 && p[1] < L.H - 4) z = `<g transform="translate(${f2(p[0])} ${f2(p[1])})" stroke="#111" stroke-width=".22"><circle r="1.7" fill="#fff"/><path d="M0 0V-1.7A1.7 1.7 0 0 1 1.7 0ZM0 0V1.7A1.7 1.7 0 0 1 -1.7 0Z" fill="#111"/><path d="M-3 0H3M0 -3V3" fill="none"/></g>`; }
  // a többi rajz metszősíkja ebben a nézetben
  m.markX = m.markZ = false; const S = !o.s && m.flat3 && ed.all ? ed.all.map((q, i) => [q, letters(ed.all)[i]]).filter(([q]) => q.s).map(([q, l]) => {
    const N = rows(q)[2], P = planePt(q, m.base), n = [dot(m.W[1], N), dot(m.W[0], N)], ln = hyp(...n); if (ln < .99) return ''; if (Math.abs(n[0]) > .7) m.markX = true; else m.markZ = true; const c = m.pr(P), d = [-n[1], n[0]], C = [[m.xa, m.z0], [m.xb, m.z0], [m.xb, m.z1], [m.xa, m.z1]].map(q => (q[0] - c[0]) * d[0] + (q[1] - c[1]) * d[1]), e = 4 / L.k, a = [Math.min(...C) - e, Math.max(...C) + e].map(t => L.to(c[0] + d[0] * t, c[1] + d[1] * t)), w = [-(a[1][0] - a[0][0]), -(a[1][1] - a[0][1])], wl = hyp(...w) || 1;
    return `<g stroke="#111" fill="none"><path d="M${a.map(p => `${f2(p[0])} ${f2(p[1])}`).join('L')}" stroke-width=".22" stroke-dasharray="6 1.2 1 1.2"/>${a.map((p, i) => { const g = i ? 1 : -1, t = [w[0] / wl * g, w[1] / wl * g], v = [n[1], -n[0]], h = [p[0] + v[0] * 5, p[1] + v[1] * 5]; return `<path d="M${f2(p[0])} ${f2(p[1])}l${f2(t[0] * 4)} ${f2(t[1] * 4)}" stroke-width=".55"/><path d="M${f2(h[0])} ${f2(h[1])}L${f2(p[0])} ${f2(p[1])}" stroke-width=".3"/><path d="M${f2(p[0])} ${f2(p[1])}l${f2(v[0] * 2.4 - v[1] * .7)} ${f2(v[1] * 2.4 + v[0] * .7)}l${f2(v[1] * 1.4)} ${f2(-v[0] * 1.4)}Z" fill="#111" stroke="none"/><text x="${f2(h[0] + v[0] * 2 - t[0] * 2)}" y="${f2(h[1] + v[1] * 2 - t[1] * 2 + fs * .36)}" text-anchor="middle" fill="#111" font-weight="bold" font-size="${f2(fs * 1.15)}">${l}</text>`; }).join('')}</g>`;
  }).join('') : '';
  const T = ed.name || '', X = o.s ? (o.s === 'a' ? `${num(secPos(o, m.base))}°` : `${SECS[o.s][1]}${num(secPos(o, m.base))}`) : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" class="sk" viewBox="${vb.map(f2).join(' ')}" font-family="Arial, Helvetica, sans-serif" font-size="${fs}">
    <style>.sk text{stroke:#fff;stroke-width:1;stroke-linejoin:round;paint-order:stroke}.sk .l,.sk .e{fill:none;stroke-width:${f2(lw.d)}}.sk .e{stroke-width:${f2(lw.d * .7)}}.sk .a{stroke:none}.sk .h{fill:none;stroke:transparent;stroke-width:4}</style>
    <rect x="-999" y="-999" width="2999" height="2999" fill="#fff"/>${im}${raw}${mod}${S}${z}
    <text x="2" y="5" fill="#111" font-weight="bold" font-size="4">${esc(T)}${X ? `<tspan font-weight="normal" font-size="3.2" dx="2">${esc(X)}</tspan>` : ''}</text>
    ${o.items.map((q, i) => (q.raw && !m.rawOn ? '' : itemSvg(L, q, i, ed.sel === i))).join('')}${ed.draft ? `<g opacity=".55">${itemSvg(L, ed.draft, -1)}</g>` : ''}${ed.extra || ''}</svg>`;
}
// a rajz a lap közös vonalaival
export const viewOpts = (o, q) => ({ ...q, page: o.page, col: o.col, fs: o.fs, lw: o.w });
export function millSheet(app, o) {
  if (!app.isMill() || app.isMT()) return ''; const V = viewsOf(o), L = letters(V); if (!V.length || !millModel(app, V[0])) return '';
  return `<div class="mv-grid">${V.map((q, i) => `<div class="mv ${q.w}">${millSvg(app, millModel(app, q), viewOpts(o, q), { all: V, name: viewName(q, L[i]) })}</div>`).join('')}</div>`;
}

// ---- szerkesztő: fent a rajzok fülei, alatta a kiválasztott ----
export function bindMill(app, root, save) {
  let o = JSON.parse(JSON.stringify(sheetOf(app))), cur = 0, ed = null, tm = 0; o.mill = viewsOf(o);
  root.innerHTML = '<div class="mv-tabs" role="tablist"></div><div class="mv-sec sk-bar sk-opt"></div><div class="mv-ed"></div>'; const $ = s => root.querySelector(s), put = () => save(JSON.parse(JSON.stringify(o)));
  const add = q => { o.mill.push({ w: 'h', size: 'n', raw: true, zero: true, items: [], ...q }); cur = o.mill.length - 1; put(); draw(); };
  function tabs() {
    const L = letters(o.mill); $('.mv-tabs').innerHTML = o.mill.map((q, i) => `<span class="mv-tab${i === cur ? ' on' : ''}"><button type="button" role="tab" aria-selected="${i === cur}" data-mv="${i}">${esc(viewName(q, L[i]))}</button><button type="button" data-del="${i}" title="Levétel a lapról" aria-label="${esc(viewName(q, L[i]))} levétele a lapról">×</button></span>`).join('') + `<select data-add aria-label="Új rajz a lapra"><option value="">+ Nézet vagy metszet</option><optgroup label="Nézet">${Object.entries(VIEWS).map(([k, v]) => `<option value="v${k}">${v[0]}</option>`).join('')}</optgroup><optgroup label="Metszet">${Object.entries(SECS).map(([k, v]) => `<option value="s${k}">${v[0]}</option>`).join('')}</optgroup></select>`;
    root.querySelectorAll('[data-mv]').forEach(b => { b.onclick = () => { cur = +b.dataset.mv; draw(); }; }); root.querySelectorAll('[data-del]').forEach(b => { b.onclick = () => { const i = +b.dataset.del; o.mill.splice(i, 1); if (cur > i || cur >= o.mill.length) cur = Math.max(0, cur - 1); put(); draw(); }; });
    $('[data-add]').onchange = e => { const v = e.target.value; if (v) add(v[0] === 'v' ? { v: v.slice(1) } : { s: v.slice(1), p: null }); };
  }
  // a metszet helye: szám, csúszka, következő furat, nézés iránya
  function sec() {
    const q = o.mill[cur], S = $('.mv-sec'); S.hidden = !q || !q.s; if (S.hidden) { S.innerHTML = ''; return; } const m = millModel(app, q), [a, b] = secRange(q, m.base), v = secPos(q, m.base), ang = q.s === 'a';
    S.innerHTML = `<label>${ang ? 'Szög' : 'A metszet helye ' + SECS[q.s][1]} <input type="text" inputmode="decimal" data-p value="${num(v)}"></label><input type="range" min="${a}" max="${b}" step="${ang ? 1 : Math.max(.01, Math.round((b - a) / 200 * 100) / 100)}" value="${v}" aria-label="A metszet helye"><button type="button" data-n>Következő furat</button><label><input type="checkbox" data-f ${q.f ? 'checked' : ''}> A másik oldalról nézve</label>`;
    const T = S.querySelector('[data-p]'), Rg = S.querySelector('input[type=range]'), go = (p, wait) => { if (!Number.isFinite(p)) return; q.p = Math.max(a, Math.min(b, r3(p))); T.value = num(q.p); Rg.value = q.p; clearTimeout(tm); tm = setTimeout(() => { put(); body(); }, wait); };
    T.onchange = () => go(parseFloat(T.value.replace(',', '.').replace('−', '-')), 0); Rg.oninput = () => go(+Rg.value, 120); S.querySelector('[data-f]').onchange = e => { if (e.target.checked) q.f = 1; else delete q.f; put(); body(); };
    S.querySelector('[data-n]').onclick = () => { const H = holes(app, m.base, q); if (!H.length) return app.status('Ebben az irányban nincs furat.'); const c = secPos(q, m.base); go(H.find(x => x > c + .02) ?? H[0], 0); };
  }
  function body() {
    const q = o.mill[cur], R = $('.mv-ed'); if (!q) { ed = null; R.innerHTML = '<p class="hint">Nincs rajz a lapon. Fent a <b>+ Nézet vagy metszet</b> listából tehetsz rá egyet.</p>'; return; } const L = letters(o.mill);
    ed = bindSketch(app, R, n => { const { items, w, size, raw, mdl, zero, shade } = n; Object.assign(q, { items, w, size, raw, mdl, zero, shade }); o = { ...o, page: n.page, pic: n.pic, w: n.lw, col: n.col, fs: n.fs }; put(); }, '', { m: millModel(app, q), o: { ...viewOpts(o, q), pic: o.pic }, all: () => o.mill, name: viewName(q, L[cur]) });
  }
  const draw = () => { tabs(); sec(); body(); }; draw(); return { key: e => !!ed && ed.key(e) };
}
// furatok helye a metszet tengelye mentén (ferdénél a szögük a darab közepe körül)
function holes(app, b, q) {
  const H = app.millSolid().items.filter(i => i.hole).map(i => toWorld(b, i.hole.p)), c = mid(b), i = 'xyz'.indexOf(q.s), V = i >= 0 ? H.map(p => r3(p[i])) : H.filter(p => hyp(p[0] - c[0], p[1] - c[1]) > .5).map(p => { let a = Math.atan2(p[1] - c[1], p[0] - c[0]) / RAD; if (a > 90) a -= 180; if (a <= -90) a += 180; return r3(a); });
  return V.sort((x, y) => x - y).filter((v, j, A) => !j || v - A[j - 1] > .02);
}
