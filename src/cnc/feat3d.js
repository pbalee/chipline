// A kész darab teste marón: tömör tárolás, furatok és függőleges falak kontúrja kattintásra, és a megmunkált darab összehasonlítása vele.
// A test a step3d.js alakjában van ({ P, T: [{ v, f, a, n, N }], n, lo, hi }), már a program nullpontjához beforgatva, a Z felfelé.
import { prep, faceAxis, faceOf, rings, tidy } from './step3d.js';
import { pathOf } from './model.js';
import { circle } from './engrave.js';
import { probe, inBase, toLocal } from './millstock.js';
const hyp = Math.hypot, r3 = v => Math.round(v * 1e3) / 1e3 + 0, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// ---- tárolás: pontok Float32, sorszámok és lapok Uint32, base64 szövegként ----
const b64 = a => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
const un = (t, K) => { const s = atob(t), u = new Uint8Array(s.length - s.length % 4); for (let i = 0; i < u.length; i++) u[i] = s.charCodeAt(i); return new K(u.buffer); };
// F: frame() a step3d.js-ből
export function packMesh(S, F, name) {
  const box = [[1e9, 1e9, 1e9], [-1e9, -1e9, -1e9]], id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const L = S.map(s => { const p = new Float32Array(s.P.length * 3), i = new Uint32Array(s.T.length * 3), f = new Uint32Array(s.T.length); s.P.forEach((q, k) => F.to(q).forEach((v, a) => { p[3 * k + a] = v; box[0][a] = Math.min(box[0][a], v); box[1][a] = Math.max(box[1][a], v); })); s.T.forEach((t, k) => { i.set(t.v, 3 * k); f[k] = t.f; }); return { n: s.n, p: b64(p), i: b64(i), f: b64(f) }; });
  return { mill: 1, id, name: String(name || '').slice(0, 120), box: box.map(b => b.map(r3)), S: L };
}
export function cleanMesh(m) {
  if (!m || !m.mill || typeof m.id !== 'string' || !/^\w{1,40}$/.test(m.id) || !Array.isArray(m.box) || m.box.length !== 2 || !m.box.every(b => Array.isArray(b) && b.length === 3 && b.every(Number.isFinite))) return null; const o = { mill: 1, id: m.id, name: String(m.name || '').slice(0, 120), box: m.box };
  if (Array.isArray(m.S) && m.S.length && m.S.length < 200 && m.S.every(s => s && s.n > 0 && ['p', 'i', 'f'].every(k => typeof s[k] === 'string' && s[k].length < 6e7))) o.S = m.S.map(s => ({ n: s.n, p: s.p, i: s.i, f: s.f })); return o;
}
export const meshRef = m => (m && m.mill ? { mill: 1, id: m.id, name: m.name, box: m.box } : m), meshSize = m => (m && m.S || []).reduce((n, s) => n + s.p.length + s.i.length + s.f.length, 0);
const open = new WeakMap();
export function meshOf(m) {
  if (!m || !m.S) return null; let o = open.get(m); if (o !== undefined) return o; o = null;
  try {
    const S = m.S.map(s => {
      const p = un(s.p, Float32Array), i = un(s.i, Uint32Array), f = un(s.f, Uint32Array), P = Array.from({ length: p.length / 3 | 0 }, (_, k) => [p[3 * k], p[3 * k + 1], p[3 * k + 2]]), T = [], lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], vn = new Map(); for (const q of P) q.forEach((v, a) => { if (!Number.isFinite(v)) throw new Error('hibás'); lo[a] = Math.min(lo[a], v); hi[a] = Math.max(hi[a], v); });
      for (let k = 0; k < f.length; k++) { const v = [i[3 * k], i[3 * k + 1], i[3 * k + 2]]; if (v.some(x => !(x < P.length)) || !(f[k] < s.n)) throw new Error('hibás'); const [A, B, C] = v.map(x => P[x]), u = B.map((x, a) => x - A[a]), w = C.map((x, a) => x - A[a]), g = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = hyp(...g); if (!(l > 1e-12)) continue; T.push({ v, f: f[k], a: l / 2, n: g.map(x => x / l), N: null }); }
      // a lapon belül simított normálisok
      for (const t of T) for (const v of t.v) { const key = v * s.n + t.f; let q = vn.get(key); if (!q) vn.set(key, q = [0, 0, 0]); q[0] += t.n[0] * t.a; q[1] += t.n[1] * t.a; q[2] += t.n[2] * t.a; } for (const q of vn.values()) { const l = hyp(...q) || 1; q[0] /= l; q[1] /= l; q[2] /= l; } for (const t of T) t.N = t.v.map(v => vn.get(v * s.n + t.f)); return { name: '', P, T, n: s.n, lo, hi };
    }); if (S.every(s => s.T.length > 3)) o = { S, mem: null, E: null };
  } catch { o = null; }
  open.set(m, o); return o;
}
const memOf = M => (M.mem ||= prep(M.S));
// a lapok közös élei: { a, b: végpontok, f, g: a két lap }
export function edgesOf(M) {
  if (M.E) return M.E; const out = []; let b = 0; for (const s of M.S) { const E = new Map(), n = s.P.length; for (const t of s.T) for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) { const x = Math.min(t.v[i], t.v[j]), y = Math.max(t.v[i], t.v[j]), k = x * n + y, e = E.get(k); if (e === undefined) E.set(k, t.f); else if (e >= 0 && e !== t.f) { out.push({ a: s.P[x], b: s.P[y], f: b + e, g: b + t.f }); E.set(k, -1); } } b += s.n; } return (M.E = out);
}

// ---- vízszintes metszet: zárt vonalak [x, y] pontokkal ----
export function slice(M, z0) {
  const loops = [], z = z0 + 1.3e-6; for (const s of M.S) {
    const N = new Map(), n = s.P.length, Fl = new Map(), curved = t => { let c = Fl.get(t.f); if (!c) Fl.set(t.f, c = { n: t.n, k: false }); return c; }; for (const t of s.T) { const c = curved(t); if (!c.k && dot(c.n, t.n) < 1 - 1e-6) c.k = true; }
    const node = (i, j, k) => { if (i > j) [i, j] = [j, i]; const key = i * n + j; let o = N.get(key); if (!o) { const A = s.P[i], B = s.P[j], t = (z - A[2]) / (B[2] - A[2]); N.set(key, o = { p: [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t], up: hyp(A[0] - B[0], A[1] - B[1]) < 2e-4, in: true, e: [] }); } if (!k) o.in = false; return o; };
    for (const t of s.T) { const y = t.v.map(i => s.P[i][2] >= z), h = []; for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) if (y[i] !== y[j]) h.push(node(t.v[i], t.v[j], Fl.get(t.f).k)); if (h.length === 2 && h[0] !== h[1]) { h[0].e.push(h[1]); h[1].e.push(h[0]); } }
    const seen = new Set(); for (const o of N.values()) { if (seen.has(o) || !o.e.length) continue; const L = []; let p = null, q = o; while (q && !seen.has(q)) { seen.add(q); L.push([q.p[0], q.p[1], 1, ...(q.in && !q.up ? [1] : [])]); const w = q.e.find(x => x !== p && !seen.has(x)); p = q; q = w; } if (L.length > 2 && p.e.includes(o)) { const w = tidy(rings(L)); if (w.length > 2) loops.push(w.map(v => [v[0], v[1]])); } }
  } return loops;
}
const inLoop = (L, x, y) => { let c = false; for (let i = 0, j = L.length - 1; i < L.length; j = i++) if ((L[i][1] > y) !== (L[j][1] > y) && x < (L[j][0] - L[i][0]) * (y - L[i][1]) / (L[j][1] - L[i][1]) + L[i][0]) c = !c; return c; };
const solidXY = (loops, x, y) => loops.reduce((c, L) => c !== inLoop(L, x, y), false);
const toLoop = (L, x, y) => { let m = 1e9; for (let i = 0; i < L.length; i++) { const a = L[i], b = L[(i + 1) % L.length], u = b[0] - a[0], v = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * u + (y - a[1]) * v) / (u * u + v * v || 1))); m = Math.min(m, hyp(a[0] + u * t - x, a[1] + v * t - y)); } return m; };
const snapR = r => { const q = Math.round(r * 20) / 20; return Math.abs(q - r) < Math.max(.01, 3e-4 * r) ? q : r3(r); };
// zárt pontsorból a tervezőasztal vonala: kör, vagy egyenesek és ívek
export function shapeOf(L) {
  if (L.length >= 8) { const n = L.length, [a, b, c] = [L[0], L[n / 3 | 0], L[2 * n / 3 | 0]], d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1])); if (Math.abs(d) > 1e-9) { const q = p => p[0] ** 2 + p[1] ** 2, x = (q(a) * (b[1] - c[1]) + q(b) * (c[1] - a[1]) + q(c) * (a[1] - b[1])) / d, y = (q(a) * (c[0] - b[0]) + q(b) * (a[0] - c[0]) + q(c) * (b[0] - a[0])) / d, r = hyp(a[0] - x, a[1] - y); if (L.every(p => Math.abs(hyp(p[0] - x, p[1] - y) - r) < .006 + r * 1e-4)) return circle(r3(x), r3(y), snapR(r)); } }
  const p = pathOf(L.map(v => [v[1], v[0]])); return p;
}

// ---- mire kattintott: furat vagy függőleges fal ----
const zOf = F => { const Z = F.P.map(p => p[2]); return [Math.min(...Z), Math.max(...Z)]; }, upright = F => F.T.every(t => Math.abs(t.n[2]) < .012);
function bore(M, f) {
  const F = faceOf(M.S, f); if (!F || F.flat || !upright(F)) return null; const a = faceAxis(M.S, memOf(M), f); if (!a || Math.abs(a.d[2]) < .9999) return null; const [x, y] = a.p, t = F.T[0], q = F.s.P[t.v[0]], r = hyp(q[0] - x, q[1] - y); if (t.n[0] * (q[0] - x) + t.n[1] * (q[1] - y) > 0) return null;   // csap
  const bins = new Uint8Array(24); let [lo, hi] = zOf(F), cone = 0; const N = M.S.reduce((n, s) => n + s.n, 0), all = []; for (let g = 0; g < N; g++) { const G = g === f ? F : faceOf(M.S, g); if (!G || G.flat) continue; if (!G.P.every(p => hyp(p[0] - x, p[1] - y) < r + 4)) continue; all.push([g, G]); }
  for (const [g, G] of all) { if (!upright(G) || Math.abs(hyp(G.P[0][0] - x, G.P[0][1] - y) - r) > .02) continue; const [l, h] = zOf(G); if (l > hi + .01 || h < lo - .01) continue; lo = Math.min(lo, l); hi = Math.max(hi, h); for (const t of G.T) { const A = t.v.map(v => Math.atan2(G.s.P[v][1] - y, G.s.P[v][0] - x)), c = Math.cos(A[0]) + Math.cos(A[1]) + Math.cos(A[2]), s = Math.sin(A[0]) + Math.sin(A[1]) + Math.sin(A[2]), m = Math.atan2(s, c); for (let k = 0; k <= 8; k++) for (const e of A) { const d = Math.atan2(Math.sin(e - m), Math.cos(e - m)); bins[Math.floor(((m + d * k / 8.01) / (2 * Math.PI) + 2) * 24) % 24] = 1; } } }
  if (bins.reduce((a, b) => a + b, 0) < 22) return null;
  // a száj letörése és a fenék kúpja ugyanazon a tengelyen
  let top = hi, tip = false; for (const [g, G] of all) { if (upright(G)) continue; const ax = faceAxis(M.S, memOf(M), g); if (!ax || Math.abs(ax.d[2]) < .9999 || hyp(ax.p[0] - x, ax.p[1] - y) > .02) continue; const [l, h] = zOf(G); if (Math.abs(l - hi) < .02) top = Math.max(top, h); if (Math.abs(h - lo) < .02 && G.P.some(p => hyp(p[0] - x, p[1] - y) < r * .2)) tip = true; if (Math.abs(h - lo) < .02) cone = 1; }
  const S = slice(M, lo - .15), floor = solidXY(S, x, y), step = !floor && !cone && [0, 1, 2, 3].some(k => solidXY(S, x + r * .93 * Math.cos(k * 1.57 + .3), y + r * .93 * Math.sin(k * 1.57 + .3)));
  return { k: 'hole', f, x: r3(x), y: r3(y), dia: r3(2 * snapR(r)), top: r3(top), bot: r3(lo), tip, through: !floor && !step && !tip, step };
}
const bores = new WeakMap();
// az összes függőleges furat, egyszer számolva
export function allHoles(M) { let L = bores.get(M); if (L) return L; L = []; const N = M.S.reduce((n, s) => n + s.n, 0); for (let f = 0; f < N; f++) { if (L.some(h => h.fs.has(f))) continue; const h = bore(M, f); if (!h) continue; const o = L.find(q => hyp(q.x - h.x, q.y - h.y) < .01 && Math.abs(q.dia - h.dia) < .01 && Math.abs(q.bot - h.bot) < .01); if (o) o.fs.add(f); else L.push({ ...h, fs: new Set([f]) }); } bores.set(M, L); return L; }
export const sameHole = (a, b) => Math.abs(a.dia - b.dia) < .02 && Math.abs(a.top - b.top) < .02 && Math.abs(a.bot - b.bot) < .02 && a.through === b.through;
function wall(M, f, p) {
  const F = faceOf(M.S, f), [lo, hi] = zOf(F), L = slice(M, (lo + hi) / 2); if (!L.length) return null; const q = L.map(l => [toLoop(l, p[0], p[1]), l]).sort((a, b) => a[0] - b[0])[0]; if (q[0] > .5) return null; const s = shapeOf(q[1]); if (!s) return null;
  let t = F.T[0], best = 1e9; for (const w of F.T) { const c = [0, 1].map(a => (F.s.P[w.v[0]][a] + F.s.P[w.v[1]][a] + F.s.P[w.v[2]][a]) / 3), d = hyp(c[0] - p[0], c[1] - p[1]); if (d < best) { best = d; t = w; } } const l = hyp(t.n[0], t.n[1]) || 1, pr = [p[0] + t.n[0] / l * .08, p[1] + t.n[1] / l * .08];
  // a felső él letörése vagy lekerekítése fölött kezdődjön
  let up = hi; for (const e of edgesOf(M)) { const g = e.f === f ? e.g : e.g === f ? e.f : -1; if (g < 0 || Math.abs(e.a[2] - hi) > .01 || Math.abs(e.b[2] - hi) > .01) continue; const G = faceOf(M.S, g), [a, b] = zOf(G); if (Math.abs(a - hi) < .01 && b - hi < 5 && !upright(G)) up = Math.max(up, b); }
  const inner = inLoop(q[1], ...pr); const fs = new Set([f]), N = M.S.reduce((n, s) => n + s.n, 0); for (let g = 0; g < N; g++) { const G = faceOf(M.S, g); if (G && upright(G) && G.P.every(v => toLoop(q[1], v[0], v[1]) < .03)) fs.add(g); } return { k: 'wall', f, fs, s, side: inner ? 'in' : 'out', top: r3(up), bot: r3(lo) };
}
// p: a kattintott pont. Vízszintes lapon a legközelebbi él fala számít. Vissza: { k: 'hole' | 'wall', … } vagy { no: miért nem }
export function pickAt(M, f, p) {
  let F = faceOf(M.S, f); if (!F) return { no: 'Itt nincs felület.' };
  if (!upright(F)) { const from = f; for (let hop = 0, near = false; hop < 2; hop++) { let b = null; for (const e of edgesOf(M)) { const g = e.f === f ? e.g : e.g === f ? e.f : -1; if (g < 0 || g === from || (!hop && !near && !upright(faceOf(M.S, g)))) continue; const u = e.b.map((v, i) => v - e.a[i]), l = dot(u, u) || 1, t = Math.max(0, Math.min(1, dot(p.map((v, i) => v - e.a[i]), u) / l)), q = e.a.map((v, i) => v + u[i] * t), d = hyp(...q.map((v, i) => v - p[i])); if (!b || d < b.d) b = { d, g, q }; } if (!b && !near && !hop) { near = true; hop--; continue; } if (!b) break; f = b.g; p = b.q; F = faceOf(M.S, f); if (upright(F)) break; } if (!upright(F)) return { no: 'Ennek a felületnek nincs függőleges fala. Kattints egy furat vagy zseb falára, vagy a darab oldalára.' }; }
  const h = allHoles(M).find(q => q.fs.has(f)); if (h) return h; const w = wall(M, f, p); return w || { no: 'Ennek a falnak a kontúrja nem zárt, ezt nem tudom felvenni.' };
}
export const keyOf = q => (q.k === 'hole' ? `h${q.x},${q.y},${q.dia},${q.bot}` : `w${q.side}${q.bot}${JSON.stringify(q.s.p.map(p => p.map(r3)).sort())}`);

// ---- összehasonlítás: a felület apró háromszögekre bontva, mindegyik közepén megméri az eltérést ----
const STEPS = [.02, .05, .1, .2, .35, .6, 1, 1.5];
// vissza: { S: a kirajzolható test (a lap sorszáma az eltérés fajtája), D: eltérés háromszögenként, pct, worst }; tick(arány): haladás, hamisra leáll
export async function compareMill(M, sim, T, tol, tick) {
  const box = M.S.reduce((b, s) => [b[0].map((v, i) => Math.min(v, s.lo[i])), b[1].map((v, i) => Math.max(v, s.hi[i]))], [[1e9, 1e9, 1e9], [-1e9, -1e9, -1e9]]), area = M.S.reduce((n, s) => n + s.T.reduce((m, t) => m + t.a, 0), 0), L = Math.max(Math.sqrt(area / 9000), hyp(...box[1].map((v, i) => v - box[0][i])) / 260), at = probe(sim, T), mat = p => at(toLocal(sim.base, p)), raw = p => inBase(sim.base, toLocal(sim.base, p));
  const P = [], tri = [], D = [], sum = [0, 0, 0, 0, 0], worst = [null, null, null, null, null], tot = M.S.reduce((n, s) => n + s.T.length, 0); let done = 0, last = performance.now();
  const far = (q, n, s) => { let a = tol; for (const b of STEPS) { if (b <= a) continue; const on = mat(q.map((v, i) => v + n[i] * b * s)); if (s > 0 ? !on : on) { let l = a, h = b; for (let k = 0; k < 7; k++) { const m = (l + h) / 2, w = mat(q.map((v, i) => v + n[i] * m * s)); if (s > 0 ? w : !w) l = m; else h = m; } return (l + h) / 2; } a = b; } return a; };
  // belemarásnál a legközelebbi megmaradt anyag számít, bármelyik irányban: egy él mellett a lap merőlegese mélyebbet mutatna
  const DIR = []; for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) if (x || y || z) { const l = hyp(x, y, z); DIR.push([x / l, y / l, z / l]); } const lost = (q, d) => { for (const v of DIR) { if (!mat(q.map((w, i) => w + v[i] * d * .98))) continue; let l = 0, h = d; for (let k = 0; k < 7; k++) { const m = (l + h) / 2; if (mat(q.map((w, i) => w + v[i] * m))) h = m; else l = m; } d = h; } return d; };
  for (const s of M.S) for (const t of s.T) {
    const Q = [t.v.map((v, k) => ({ p: s.P[v], n: t.N ? t.N[k] : t.n }))]; while (Q.length) {
      const q = Q.pop(), e = [0, 1, 2].map(i => hyp(...q[i].p.map((v, a) => v - q[(i + 1) % 3].p[a]))), m = e[0] >= e[1] && e[0] >= e[2] ? 0 : e[1] >= e[2] ? 1 : 2;
      if (e[m] > L * 1.6) { const a = q[m], b = q[(m + 1) % 3], c = q[(m + 2) % 3], n = a.n.map((v, i) => v + b.n[i]), l = hyp(...n) || 1, x = { p: a.p.map((v, i) => (v + b.p[i]) / 2), n: n.map(v => v / l) }; Q.push([a, x, c], [x, b, c]); continue; }
      const c = [0, 1, 2].map(a => (q[0].p[a] + q[1].p[a] + q[2].p[a]) / 3), n = t.n, o = (d, k = 1) => c.map((v, i) => v + n[i] * d * k); let k = 0, d = 0;
      if (mat(o(tol))) { d = far(c, n, 1); k = d > Math.max(1.02, tol) ? 4 : 1; } else if (!mat(o(-tol))) { d = -Math.max(tol, lost(c, far(c, n, -1))); k = raw(o(-tol)) ? 2 : 3; }
      const A = hyp((q[1].p[1] - q[0].p[1]) * (q[2].p[2] - q[0].p[2]) - (q[1].p[2] - q[0].p[2]) * (q[2].p[1] - q[0].p[1]), (q[1].p[2] - q[0].p[2]) * (q[2].p[0] - q[0].p[0]) - (q[1].p[0] - q[0].p[0]) * (q[2].p[2] - q[0].p[2]), (q[1].p[0] - q[0].p[0]) * (q[2].p[1] - q[0].p[1]) - (q[1].p[1] - q[0].p[1]) * (q[2].p[0] - q[0].p[0])) / 2;
      sum[k] += A; if (!worst[k] || k !== 4 && Math.abs(d) > Math.abs(worst[k].d)) worst[k] = { d, p: c, n }; const b = P.length; for (const w of q) P.push(w.p); tri.push({ v: [b, b + 1, b + 2], f: k, a: A, n, N: q.map(w => w.n) }); D.push(d);
    }
    done++; if (performance.now() - last > 24) { if (tick && tick(done / tot) === false) return null; await new Promise(r => setTimeout(r)); last = performance.now(); }
  }
  const w = sum.reduce((a, b) => a + b, 0) || 1; return { S: [{ name: '', P, T: tri, n: 5, lo: box[0], hi: box[1] }], D, pct: sum.map(v => 100 * v / w), worst, tol };
}
