// Döntött asztal: hol van az A tengely forgáspontja a munkadarab nullpontjához képest?
// Ha a program nem árulja el, a darab alakjából is megkereshető: minden döntött furatnál a program Z0-ja a darab felületén van.
import { inBase, toLocal } from './millstock.js';
import { millSegPoint } from './mill.js';
const RAD = Math.PI / 180;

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
