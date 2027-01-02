// Döntött asztal: hol van az A tengely forgáspontja a munkadarab nullpontjához képest?
// Ha a program nem árulja el, a darab alakjából is megkereshető: minden döntött furatnál a program Z0-ja a darab felületén van.
import { inBase, toLocal, toolProfile } from './millstock.js';
import { millSegPoint } from './mill.js';
const RAD = Math.PI / 180, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// van-e a programban döntve (A-val) megmunkált rész
export const tilted = res => !!res && res.kinType === 'mill' && res.trace.some(e => e.segs.some(s => (s.type === 'feed' || s.type === 'arc') && Math.abs(s.from.a - (res.offOf(res.refWcs).a || 0)) > 0.5));

// döntésenként és nullpontonként az első fúró mozgás: { a, m: gépi hely, z: a felület várt helye a program Z-jében }
function plunges(res) {
  const o = [], seen = new Set(), a0 = res.offOf(res.refWcs).a || 0;
  for (const e of res.trace) for (const s of e.segs) {
    if (s.type !== 'feed' || Math.abs(s.from.a - a0) < 0.5 || Math.abs(s.from.a - s.to.a) + Math.abs(s.from.c - s.to.c) > 1e-6) continue;
    if (s.to.z > s.from.z - 0.5 || Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y) > 0.01) continue;
    const f = res.offOf(s.wcs ?? e.wcs), k = [s.from.a, f.x, f.y, f.z, (s.from.x - f.x).toFixed(1), (s.from.y - f.y).toFixed(1)].join(); if (seen.has(k)) continue; seen.add(k);
    const z = Math.max(s.to.z - f.z, Math.min(s.from.z - f.z, 0)); o.push({ e, a: s.from.a, m: millSegPoint(s, 0), z: f.z + z }); if (o.length >= 12) return o;
  }
  return o;
}
// ott, ahol a furat tengelye a darabba lép: mennyivel van a várt hely fölött vagy alatt (null: nem éri a darabot, vagy eleve benne indul)
function miss(base, toPart, q, R) {
  const at = d => toLocal(base, toPart({ ...q.m, z: q.z + d })); if (inBase(base, at(R)) || inBase(base, at(R + 25)) || inBase(base, at(R + 60)) || inBase(base, at(R + 120))) return null;
  for (let d = R; d >= -R; d -= 1) if (inBase(base, at(d))) { let a = d, b = d + 1; for (let i = 0; i < 6; i++) { const m = (a + b) / 2; if (inBase(base, at(m))) a = m; else b = m; } return inBase(base, at(a - 4)) ? a : null; }
  return null;
}
// A kész darab testében a d irányú furatok tengelyei a (rá merőleges) e, f síkban: a hengeres fal háromszögei a normálisuk mentén r sugárra a tengelyre mutatnak
function bores(M, d, e, f, r, near, max) {
  const W = []; for (const s of M.S) for (const t of s.T) { if (Math.abs(dot(t.n, d)) > .02) continue; const V = t.v.map(i => [dot(s.P[i], e), dot(s.P[i], f)]), n = [dot(t.n, e), dot(t.n, f)], c = [0, 1].map(k => (V[0][k] + V[1][k] + V[2][k]) / 3 + n[k] * r); if (Math.abs((c[0] - near[0]) * near[2] + (c[1] - near[1]) * near[3]) < max) W.push({ c, V, a: t.a, used: false, n }); }
  const out = [];   // sűrűsödések: a legnagyobb felületű tengelytől kezdve
  const cell = .5, G = new Map(), key = (i, j) => i + ',' + j; for (const w of W) { const k = key(Math.floor(w.c[0] / cell), Math.floor(w.c[1] / cell)); G.set(k, (G.get(k) || 0) + w.a); }
  for (const [k] of [...G].sort((a, b) => b[1] - a[1]).slice(0, 12)) {
    const [i, j] = k.split(',').map(Number), c0 = [(i + .5) * cell, (j + .5) * cell]; if (out.some(o => Math.hypot(o[0] - c0[0], o[1] - c0[1]) < 1.5)) continue; const L = W.filter(w => Math.hypot(w.c[0] - c0[0], w.c[1] - c0[1]) < .8); if (L.length < 6) continue;
    const bins = new Set(L.map(w => Math.floor((Math.atan2(w.n[1], w.n[0]) + Math.PI) / (Math.PI / 6)))); if (bins.size < 4) continue;   // legalább a kör harmada, különben csak lekerekítés
    const P = L.flatMap(w => w.V); let x = c0[0], y = c0[1], R = r; for (let it = 0; it < 60; it++) { let gx = 0, gy = 0, gr = 0; for (const p of P) { const h = Math.hypot(p[0] - x, p[1] - y) || 1, q = h - R; gx += q * (p[0] - x) / h; gy += q * (p[1] - y) / h; gr += q; } x += 2 * gx / P.length; y += 2 * gy / P.length; R += gr / P.length; }
    const rms = Math.sqrt(P.reduce((s, p) => s + (Math.hypot(p[0] - x, p[1] - y) - R) ** 2, 0) / P.length); if (rms < .15 && Math.abs(R - r) < Math.max(.3, r * .02)) out.push([x, y]);
  }
  return out;
}
/** A kész darab furataiból: a döntött fúrás tengelye a modell furatába esik. Két különböző döntésből az A tengely Y helye is kijön. toolOf(e) -> { dia, shape, param } */
export function findPivotModel(res, base, M, toolOf, kin = {}) {
  const P = plunges(res), n = new Set(P.map(q => q.a)).size, all = []; if (!P.length || !M) return { fits: [], n };
  for (const aSign of [1, -1]) {
    const at = (q, y, z, h = 0) => res.toPartWith({ ...kin, aSign, pivotAbs: false, pivotY: y, pivotZ: z })({ ...q.m, z: q.z + h }), E = [];
    for (const q of P) {
      const ti = toolOf(q.e); if (!ti || !(ti.dia > 0)) continue; const a = at(q, 0, 0), d = at(q, 0, 0, 100).map((v, i) => (v - a[i]) / 100), jy = at(q, 1, 0).map((v, i) => v - a[i]), jz = at(q, 0, 1).map((v, i) => v - a[i]);
      // e: amerre a forgáspont helye eltolja a furatot, f: erre merőleges, ott már eleve egyeznie kell
      const pz = jz.map((v, i) => v - dot(jz, d) * d[i]), l = Math.hypot(...pz); if (l < .05) continue; const e = pz.map(v => v / l), f = [d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]];
      const radii = [...new Set(toolProfile(ti).map(p => Math.round(p[1] * 1e3) / 1e3))].filter(r => r > 1), C = []; for (const r of radii) for (const c of bores(M, d, e, f, r, [0, dot(a, f), 0, 1], 1.5)) if (!C.some(o => Math.hypot(o[0] - c[0], o[1] - c[1]) < .05)) C.push(c);
      if (C.length) E.push({ q, y: dot(jy, e), z: dot(jz, e), c: C.map(c => c[0] - dot(a, e)) });
    }
    const A = new Set(E.map(o => o.q.a)), cand = [];
    if (A.size > 1) { for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) { const p = E[i], q = E[j], D = p.y * q.z - p.z * q.y; if (p.q.a === q.q.a || Math.abs(D) < .05) continue; for (const u of p.c) for (const v of q.c) cand.push([(u * q.z - p.z * v) / D, (p.y * v - u * q.y) / D]); } }
    else if (E.length) for (const u of E[0].c) cand.push([0, u / E[0].z]);
    for (const [y, z] of cand) {
      if (Math.abs(y) > 3 || Math.abs(z) > 900 || all.some(o => o.aSign === aSign && Math.abs(o.y - y) < .1 && Math.abs(o.z - z) < .1)) continue;
      const err = E.reduce((s, o) => s + Math.min(...o.c.map(c => Math.abs(o.y * y + o.z * z - c))), 0) / E.length, f = res.toPartWith({ ...kin, aSign, pivotAbs: false, pivotY: y, pivotZ: z }); if (err > .5) continue;
      let deep = 0; if (base) for (const q of P) { const m = miss(base, f, q, 25); deep = m === null ? Infinity : Math.max(deep, Math.abs(m)); } if (deep > 14) continue; all.push({ aSign, y, z, err, holes: E.length, tilts: A.size });
    }
  }
  // csak az marad, ami a legtöbb furatot megmagyarázza; n: ennyi különböző döntés igazolja
  const most = Math.max(0, ...all.map(o => o.holes)), fits = all.filter(o => o.holes === most).sort((a, b) => Math.abs(a.y) - Math.abs(b.y)); return { fits, n: fits.length ? fits[0].tilts : n, model: true };
}
/** -> { fits: [{ aSign, y, z, err }], n: hány különböző döntés } a legjobb elöl; y, z a munkadarab nullpontjához képest */
export function findPivot(res, base, kin = {}) {
  const P = plunges(res), n = new Set(P.map(q => q.a)).size, y = 0; if (!P.length || !base) return { fits: [], n };
  const err = (aSign, z, R) => { const f = res.toPartWith({ ...kin, aSign, pivotAbs: false, pivotY: y, pivotZ: z }); let s = 0; for (const q of P) { const e = miss(base, f, q, R); if (e === null) return Infinity; s += Math.abs(e); } return s / P.length; };
  const all = [];
  for (const aSign of [1, -1]) { let run = []; const end = () => { if (run.length) all.push(run.reduce((a, b) => (b.err < a.err ? b : a))); run = []; }; for (let z = -900; z <= 900; z += 3) { const e = err(aSign, z, 25); if (e < 14) run.push({ aSign, y, z, err: e }); else end(); } end(); }
  for (const f of all) for (const h of [1, .25]) { const c = f.z; for (let k = -4; k <= 4; k++) { const z = c + k * h, e = err(f.aSign, z, 25); if (e < f.err) { f.err = e; f.z = z; } } }
  return { fits: all.sort((a, b) => a.err - b.err), n };
}
// a mostani beállítással hány döntött furat éri el a darabot
export function pivotHits(res, base) { const P = plunges(res); const bad = P.filter(q => miss(base, res.toPart, q, 40) === null); return { n: P.length, ok: P.length - bad.length, e: bad.length ? bad[0].e : null }; }
