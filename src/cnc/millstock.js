// Marós anyagleválasztás pontos alakokkal: a darab (forgástest vagy téglatest) mínusz a szerszámok nyomai, bármilyen döntésben.
// Egy nyom csonkakúpokból (a szerszám profilja) és hasábokból (egyenes marás) áll, a munkadarab koordinátáiban. Fúrásnál egy nyom egy furat;
// teljes körinterpolációnál a nyom maga is forgástest a kör tengelye körül (letörés fokos vagy alakos maróval, furatmarás).
import { planLoops } from './blank.js';
import { Field } from './relief.js';
const RAD = Math.PI / 180, add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(a[0], a[1], a[2]), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// alakos maró profilja szövegből: "4x0 4x2 10x5" (átmérő x magasság). A 0 magasság a bemérési pont, vagyis a program Z-je; ami alatta van, mínusz
export function parseProfile(s) {
  const P = []; for (const m of String(s || '').matchAll(/(\d+(?:[.,]\d+)?)\s*[x×]\s*([-−]?\d+(?:[.,]\d+)?)/gi)) P.push([+m[2].replace(',', '.').replace('−', '-'), +m[1].replace(',', '.') / 2]);
  return P.length > 1 && P.every((p, i) => !i || p[0] >= P[i - 1][0] - 1e-9) ? P : null;
}
// szerszám csúcsprofil: [magasság a csúcstól, sugár] pontok a teljes átmérőig
export function toolProfile(ti) {
  const R = ti.dia / 2, sh = ti.shape || 'flat', p = parseFloat(ti.param), out = [];
  if (sh === 'form') { const P = parseProfile(ti.param), z = P && P[0][0]; if (P) return z ? P.map(q => [q[0] - z, q[1]]) : P; }
  if (sh === 'ball') { for (let k = 0; k <= 8; k++) { const t = k / 8 * Math.PI / 2; out.push([R - R * Math.cos(t), R * Math.sin(t)]); } }
  else if (sh === 'corner' && p > 0) { const rc = Math.min(p, R); out.push([0, R - rc]); for (let k = 1; k <= 6; k++) { const t = k / 6 * Math.PI / 2; out.push([rc - rc * Math.cos(t), R - rc + rc * Math.sin(t)]); } }
  else if (sh === 'drill' || sh === 'chamfer') {
    const ang = (p > 0 && p < 180 ? p : (sh === 'drill' ? 118 : 90)) * RAD, r0 = sh === 'chamfer' && ti.tipDia > 0 ? Math.min(R, ti.tipDia / 2) : 0;
    out.push([0, r0]); out.push([(R - r0) / Math.tan(ang / 2), R]);
  } else out.push([0, R]);
  return out;
}
// a legalsó pont magassága a bemérési ponthoz képest: 0, ha a csúcs van bemérve, mínusz, ha a csúcs lejjebb van
export const toolBase = ti => { const P = (ti.shape === 'form' && parseProfile(ti.param)) || null; return P ? P[0][0] : 0; };
// ha a szerszámtáblában nincs átmérő: a program megjegyzéséből, pl. (FURO D8.5), (MENETFURO M8), (LETORO D16 90)
export { guessMillTool } from './toolnames.js';

// a szerszám sugara h magasan
const radAt = (prof, h) => { for (let i = 0; i + 1 < prof.length; i++) if (h >= prof[i][0] && h < prof[i + 1][0]) return prof[i][1] + (prof[i + 1][1] - prof[i][1]) * (h - prof[i][0]) / (prof[i + 1][0] - prof[i][0]); return prof[prof.length - 1][1]; };
// alámetszett szerszám: valahol a szár felé haladva vékonyodik (T-maró, visszahúzva sorjázó), ezért felfelé is vág
export const undercut = prof => prof.some((q, i) => i && q[1] < prof[i - 1][1] - 1e-6);

// a profil domború részei [első, utolsó pont]: a lépcsős fúró hegye és válla külön test, egyetlen burokkal kúpnak látszana
export function convexRuns(prof) {
  const out = []; let a = 0;
  for (let i = 1; i + 1 < prof.length; i++) { const p = prof[i - 1], q = prof[i], r = prof[i + 1]; if (i > a && (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]) > 1e-9) { out.push([a, i]); a = i; } }
  out.push([a, prof.length - 1]); return out;
}

// ---- egyélű szerszám (J szerszám, hátrasüllyesztő) ----
// álló főorsóval, oldalra tolva megy át a furaton, alul kiáll középre, és forogva dolgozik visszafelé. A profil mögé írva: "J" vagy "J13.5@180"
// (a furat, amin átfér, és hogy az él merre áll). Állva egy oldalra eső test, forogva a megrajzolt forgástest.
export function parseSingle(s) { const m = /(?:^|\s)J(\d+(?:[.,]\d+)?)?(?:@(\d+))?\s*$/i.exec(String(s || '')); return m ? { d: m[1] ? +m[1].replace(',', '.') : 0, dir: m[2] != null ? +m[2] : null } : null; }
export const singleText = q => (q ? ` J${q.d > 0 ? q.d : ''}${q.dir != null ? '@' + q.dir : ''}` : '');
// az álló test h magasan: a középpontja c távolságra az él felé, a sugara r. A fej és a nyak egyoldalas, a nyak fölötti váll már a tengely körül kerek
export function singleBody(prof, one) {
  let hs = Infinity, fell = false;
  for (let i = 1; i < prof.length; i++) { if (prof[i][1] < prof[i - 1][1] - 1e-6) fell = true; else if (fell && prof[i][1] > prof[i - 1][1] + 1e-6) { hs = prof[i - 1][0]; break; } }
  const R = Math.max(...prof.filter((q, i) => q[0] < hs - 1e-9 || !i || q[0] <= hs + 1e-9 && q[1] <= prof[i - 1][1] + 1e-9).map(q => q[1])), back = R - (one.d > 0 ? Math.min(one.d, 2 * R) : R);   // a fej sugara, a váll nem számít bele
  return { hs, at: (r, h) => { if (h > hs + 1e-9) return { c: 0, r }; const lo = Math.max(-r, Math.min(back, r)); return { c: (r + lo) / 2, r: (r - lo) / 2 }; } };
}
// merre áll az él, amíg a főorsó áll: beálláskor arra tolják középre, ahol az él van, kiálláskor visszafelé. Szakasz -> irány (gépi x, y, z)
export function sideDirs(res) {
  if (res._side) return res._side; const M = res._side = new Map(); let G = [], tool = null, last = null, prevRun = false;
  const kind = s => { const x = res.toolAxis(s.from).d, w = [s.to.x - s.from.x, s.to.y - s.from.y, s.to.z - s.from.z], a = dot(w, x), v = add(w, x, -a), l = len(v); return l > 1e-4 ? (Math.abs(a) < 1e-4 ? mul(v, 1 / l) : 'z') : Math.abs(a) > 1e-4 ? (a < 0 ? 'le' : 'fel') : null; };
  const flush = next => {
    if (!G.length) return; const K = G.map(kind); let out = null, inn = null, cut = -1;
    if (prevRun) { const i = K.findIndex(k => k); if (i >= 0 && Array.isArray(K[i])) out = mul(K[i], -1); cut = K.indexOf('fel'); }
    if (next) { let i = K.length - 1; while (i >= 0 && !Array.isArray(K[i]) && K[i] !== 'fel') i--; if (i >= 0 && Array.isArray(K[i]) && K.slice(0, i).lastIndexOf('le') > K.slice(0, i).lastIndexOf('fel') && K.slice(0, i).includes('le')) inn = K[i]; }
    G.forEach((s, i) => { const v = (i <= cut ? out || last || inn : inn || out || last); if (v) M.set(s, v); }); last = inn || out || last; G = [];
  };
  for (const e of res.trace) { if (e.tool !== tool) { flush(false); tool = e.tool; last = null; prevRun = false; } if (!e.segs.length) continue; if (e.run) { flush(true); prevRun = true; } else G.push(...e.segs); } flush(false); return M;
}
// az él iránya a szakasznál: a megadott szög, különben a programból, végül X+
export function sideDir(res, s, one, m) { if (one.dir == null) { const v = s && sideDirs(res).get(s); if (v) return v; } const x = res.toolAxis(m), a = (one.dir || 0) * RAD; return add(mul(x.u, Math.cos(a)), x.v, Math.sin(a)); }

// ---- a darab ----
// st: a blank.js alakja (loops) a Z tengely körül, vagy a gép marós nyersdarabja
export function millBase(blank, ms) {
  if (blank) return { type: 'rev', c: [0, 0], loops: blank.loops, box: [-blank.R, blank.R, -blank.R, blank.R, blank.z0, blank.z1] };
  if (!ms || !ms.shape || ms.shape === 'none') return null;
  if (ms.shape === 'xrod') {
    const R = +ms.d / 2, { cy, cz, x0, x1 } = ms; if (!(R > 0 && x1 > x0)) return null;
    const q = { type: 'rev', perm: 1, c: [cy, cz], loops: [[[0, x0, 0], [R, x0, 0], [R, x1, 0], [0, x1, 0]]], box: [cy - R, cy + R, cz - R, cz + R, x0, x1], wbox: [x0, x1, cy - R, cy + R, cz - R, cz + R] };
    if (+ms.hd > 0 && +ms.hd < +ms.d) q.hole = { x: cy, y: cz, r: +ms.hd / 2 }; return q;
  }
  const H = +ms.h, z1 = +ms.z || 0; if (!(H > 0)) return null; let b = null;
  if (ms.shape === 'plan') { const poly = planLoops(ms), Q = poly.flat(); if (!Q.length) return null; const X = Q.map(p => p[0]), Y = Q.map(p => p[1]), x = [Math.min(...X), Math.max(...X), Math.min(...Y), Math.max(...Y), z1 - H, z1]; return { type: 'ext', c: [(x[0] + x[1]) / 2, (x[2] + x[3]) / 2], poly, box: x }; }
  if (ms.shape === 'box') { const x0 = Math.min(+ms.x0, +ms.x1), x1 = Math.max(+ms.x0, +ms.x1), y0 = Math.min(+ms.y0, +ms.y1), y1 = Math.max(+ms.y0, +ms.y1); if (!(x1 > x0 && y1 > y0)) return null; b = { type: 'box', c: [(x0 + x1) / 2, (y0 + y1) / 2], box: [x0, x1, y0, y1, z1 - H, z1] }; }
  else { const R = +ms.d / 2, cx = +ms.cx || 0, cy = +ms.cy || 0; if (!(R > 0)) return null; b = { type: 'rev', c: [cx, cy], loops: [[[0, z1 - H, 0], [R, z1 - H, 0], [R, z1, 0], [0, z1, 0]]], box: [cx - R, cx + R, cy - R, cy + R, z1 - H, z1] }; }
  if (+ms.hd > 0) b.hole = { x: ms.hx != null && ms.hx !== '' ? +ms.hx : b.c[0], y: ms.hy != null && ms.hy !== '' ? +ms.hy : b.c[1], r: +ms.hd / 2 };
  return b;
}
// X irányban fekvő rúd: a számolás és a rajz a saját rendszerében megy (x = Y, y = Z, z = X), így ugyanaz a Z tengelyű forgástest
export const toLocal = (b, p) => (b.perm ? [p[1], p[2], p[0]] : p), toWorld = (b, p) => (b.perm ? [p[2], p[0], p[1]] : p);
// a pont legalább „d” mélyen van-e a kiinduló darabban
export function inBase(b, p, d = 0) {
  const [x0, x1, y0, y1, z0, z1] = b.box; if (p[2] < z0 + d || p[2] > z1 - d || p[0] < x0 + d || p[0] > x1 - d || p[1] < y0 + d || p[1] > y1 - d) return false;
  if (b.hole && Math.hypot(p[0] - b.hole.x, p[1] - b.hole.y) < b.hole.r + d) return false;
  if (b.type === 'box') return true;
  if (b.type === 'ext') { let c = false, m = Infinity; for (const P of b.poly) for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[j], q = P[i]; if ((q[1] > p[1]) !== (a[1] > p[1]) && p[0] < (a[0] - q[0]) * (p[1] - q[1]) / (a[1] - q[1]) + q[0]) c = !c; if (d) { const dx = q[0] - a[0], dy = q[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); m = Math.min(m, Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1])); } } return c && (!d || m >= d); }
  const r = Math.hypot(p[0] - b.c[0], p[1] - b.c[1]), z = p[2]; let c = false, m = Infinity;
  for (const P of b.loops) for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const a = P[j], q = P[i]; if ((q[1] > z) !== (a[1] > z) && r < (a[0] - q[0]) * (z - q[1]) / (a[1] - q[1]) + q[0]) c = !c;
    if (d && !(a[0] < 1e-6 && q[0] < 1e-6)) { const dx = q[0] - a[0], dy = q[1] - a[1], t = Math.max(0, Math.min(1, ((r - a[0]) * dx + (z - a[1]) * dy) / (dx * dx + dy * dy || 1))); m = Math.min(m, Math.hypot(a[0] + dx * t - r, a[1] + dy * t - z)); }
  }
  return c && (!d || m >= d);
}

// ---- nyomok ----
// csonkakúp: a (alsó középpont), d (tengely, a szerszám szára felé), h, r0, r1; i0, i1: a megmaradó mag sugara
function stack(p, d, prof, L, R = 0) {
  const out = [], one = (h0, r0, h1, r1) => {
    if (h1 - h0 < 1e-6) return; if (!R) { if (r0 > 1e-6 || r1 > 1e-6) out.push({ a: add(p, d, h0), d, h: h1 - h0, r0, r1, i0: 0, i1: 0 }); return; }
    // a kör közepén maradó mag ott szűnik meg, ahol a szerszám sugara eléri a pálya sugarát
    if ((r0 - R) * (r1 - R) < -1e-9) { const hm = h0 + (h1 - h0) * (R - r0) / (r1 - r0); one(h0, r0, hm, R); one(hm, R, h1, r1); return; }
    out.push({ a: add(p, d, h0), d, h: h1 - h0, r0: R + r0, r1: R + r1, i0: Math.max(0, R - r0), i1: Math.max(0, R - r1) });
  };
  for (let i = 0; i + 1 < prof.length; i++) one(prof[i][0], prof[i][1], prof[i + 1][0], prof[i + 1][1]);
  const e = prof[prof.length - 1]; one(e[0], e[1], Math.max(L, e[0] + 0.1), e[1]); return out;
}
// alámetszett szerszám tengelyirányú útja: a két véghelyzet és a profil minden szakaszának legnagyobb sugara végigtolva
function plunge(p, q, d, prof, L) {
  const D = dot(sub(q, p), d), a = D < 0 ? q : p, l = Math.abs(D), o = [...stack(p, d, prof, L), ...stack(q, d, prof, L)]; if (l < 1e-6) return o;
  for (let i = 0; i + 1 < prof.length; i++) { const [h0, r0] = prof[i], [h1, r1] = prof[i + 1], r = Math.max(r0, r1), h = r0 > r1 ? h0 : h1; if (r > 1e-6) o.push({ a: add(a, d, h), d, h: l, r0: r, r1: r, i0: 0, i1: 0 }); }
  return o;
}
// hasáb: p–q egyenes marás r sugarú hengerrel, a tengely mentén h magasan
function slab(p, q, d, r, h) {
  const w = sub(q, p), n = cross(d, w), l = len(n); if (l < 1e-9) return null; const n1 = mul(n, 1 / l), n2 = (() => { const m = cross(n1, w), k = len(m); return mul(m, (dot(m, d) < 0 ? -1 : 1) / k); })(), n3 = (() => { const m = cross(d, n1), k = len(m); return mul(m, (dot(m, w) < 0 ? -1 : 1) / k); })();
  const c1 = dot(n1, p), c2 = dot(n2, p), c3 = dot(n3, p); return { box: 1, pq: [p, q], d, r, h, n: [n1, n2, n3], lo: [c1 - r, c2, c3], hi: [c1 + r, c2 + h * dot(n2, d), c3 + dot(n3, w)] };
}
// ék: csonkakúp p–q egyenes mozgása a tengelyére merőlegesen (a két vége kúp, közte ez a ferde oldalú hasáb)
function wedge(c, w, l) { return { wedge: 1, a: c.a, d: c.d, h: c.h, r0: c.r0, r1: c.r1, w, l }; }
// ami a darab dobozán kívül van, az nem kell: a szerszám szárát a darabnál elvágja (kisebb folt a képen, gyorsabb rajz)
function clipTo(B) {
  const span = (a, d, r) => { let t0 = -Infinity, t1 = Infinity; for (let i = 0; i < 3; i++) { const e = r * Math.sqrt(Math.max(0, 1 - d[i] * d[i])) + 0.01, lo = B[2 * i] - e, hi = B[2 * i + 1] + e; if (Math.abs(d[i]) < 1e-9) { if (a[i] < lo || a[i] > hi) return null; continue; } const x = (lo - a[i]) / d[i], y = (hi - a[i]) / d[i]; t0 = Math.max(t0, Math.min(x, y)); t1 = Math.min(t1, Math.max(x, y)); } return t1 > t0 ? [t0, t1] : null; };
  const cone = s => {
    const R = Math.max(s.r0, s.r1), g = span(s.a, s.d, R); if (!s.wedge && !g) return null; let t0 = g ? g[0] : 0, t1 = g ? g[1] : s.h;
    if (s.wedge) { const q = span(add(s.a, s.w, s.l), s.d, R + s.l); const p = span(s.a, s.d, R + s.l); if (!p && !q) return null; t0 = Math.min(p ? p[0] : Infinity, q ? q[0] : Infinity); t1 = Math.max(p ? p[1] : -Infinity, q ? q[1] : -Infinity); }
    t0 = Math.max(0, t0 - 0.05); t1 = Math.min(s.h, t1 + 0.05); if (t1 - t0 < 1e-6) return null; if (t0 <= 0 && t1 >= s.h) return s;
    const f = (a, b, t) => a + (b - a) * t / s.h; return { ...s, a: add(s.a, s.d, t0), h: t1 - t0, r0: f(s.r0, s.r1, t0), r1: f(s.r0, s.r1, t1), i0: f(s.i0 || 0, s.i1 || 0, t0), i1: f(s.i0 || 0, s.i1 || 0, t1) };
  };
  return L => { const o = []; for (const s of L) { const c = s.box ? s : cone(s); if (c) o.push(c); } return o; };
}
const inPrim = (s, p, g = 0) => {
  if (s.box) return s.n.every((n, i) => { const v = dot(n, p); return v >= s.lo[i] - g && v <= s.hi[i] + g; });
  const v = sub(p, s.a), z = dot(v, s.d); if (z < -g || z > s.h + g) return false;
  if (s.wedge) { const t = dot(v, s.w); return t >= -g && t <= s.l + g && Math.abs(dot(v, cross(s.d, s.w))) <= s.r0 + (s.r1 - s.r0) * Math.max(0, Math.min(1, z / s.h)) + g; }
  const r = Math.sqrt(Math.max(0, dot(v, v) - z * z)), u = Math.max(0, Math.min(1, z / s.h)); return r <= s.r0 + (s.r1 - s.r0) * u + g && r >= s.i0 + (s.i1 - s.i0) * u - (s.i0 || s.i1 ? g : 0);
};

/**
 * res: interpretMill eredménye, starts: mondatok kezdőideje, base: millBase, toolOf(e) -> { dia, len, shape, param, tipDia } | null
 * -> { base, items, missing: [{ tool, line }], hits: [{ e, seg, at }] }; items: { t0, t1, until, prims(u) }
 */
export const DENSE = 1500;   // ennyi forgácsoló szakasz fölött
export function millRemoval(res, starts, base, toolOf) {
  const L0 = P => (base.perm ? P.map(p => toLocal(base, p)) : P); if (base.perm) { const r0 = res; res = { ...r0, toPart: (...a) => toLocal(base, r0.toPart(...a)) }; }
  const clip = clipTo(base.box), items = [], missing = new Map(), hits = [], keys = new Map(), profs = new Map(), [bx0, bx1, by0, by1, bz0, bz1] = base.box, bc = [(bx0 + bx1) / 2, (by0 + by1) / 2, (bz0 + bz1) / 2], bR = Math.hypot(bx1 - bx0, by1 - by0, bz1 - bz0) / 2;
  if (base.hole) items.push({ t0: -Infinity, t1: -Infinity, until: Infinity, raw: 1, prims: () => [{ a: [base.hole.x, base.hole.y, bz0 - 1], d: [0, 0, 1], h: bz1 - bz0 + 2, r0: base.hole.r, r1: base.hole.r, i0: 0, i1: 0 }] });
  const axisAt = m => { const x = res.toolAxis(m).d, a = res.toPart(m), b = res.toPart({ ...m, x: m.x + x[0] * 100, y: m.y + x[1] * 100, z: m.z + x[2] * 100 }); return mul(sub(b, a), 0.01); };
  const far = (p, q, r) => { const w = sub(q, p), t = Math.max(0, Math.min(1, dot(sub(bc, p), w) / (dot(w, w) || 1))); return len(sub(mix(p, q, t), bc)) > bR + r; };
  const f = v => Math.round(v * 200) / 200, foot = (p, d) => add(p, d, -dot(p, d)).map(f).join(), dk = d => d.map(v => Math.round(v * 1e4)).join();
  // ugyanott, legalább ilyen mélyen járt nyom elnyeli az előzőt (szakaszos fúrás, mélységi fogások)
  // tömör (mag nélküli) kör nyomába eső rá- és elállás is fölösleges
  const discs = [], within = (it, o) => it.pts && it.id === o.id && it.dk === o.dk && it.low >= o.low - 1e-6 && it.pts.every(p => { const w = sub(p, o.C); return len(add(w, o.d, -dot(w, o.d))) <= o.R + 1e-4; });
  let ucN = 0; const push = (key, low, it) => { it.low = low; if (discs.some(o => within(it, o))) return; const o = keys.get(key); if (o && low >= o.low - 1e-6) return; if (o) o.it.until = it.t1; keys.set(key, { low, it }); items.push(it); };
  // egy szakasz nyoma tetszőleges profilú szerszámmal: merőleges mozgásnál pontosan (kúp, ék, kúp), ferdénél egymást átfedő helyzetekkel
  const sweep = (p, q, d, prof, L, R) => {
    const w = sub(q, p), l = len(w), ax = dot(w, d); if (l < 1e-9) return stack(p, d, prof, L);
    if (Math.abs(ax) < 1e-4) { const A = stack(p, d, prof, L), B = stack(q, d, prof, L), n = mul(w, 1 / l); return [...A, ...A.map(c => wedge(c, n, l)), ...B]; }
    const n = Math.max(1, Math.min(72, Math.ceil(l / Math.max(0.25, R * 0.12)))), o = []; for (let k = 0; k <= n; k++) o.push(...stack(mix(p, q, k / n), d, prof, L)); return o;
  };
  // sűrű, függőleges tengelyű pálya (gravírozás, domborzat): sok ezer külön nyom helyett egy magasságmező
  let fld = null; const dense = new Set(); if (!base.perm) {
    const R = [], FP = [], TR = res.trace; for (let i = 0; i < TR.length;) {
      let j = i, n = 0; while (j < TR.length && TR[j].tool === TR[i].tool) { for (const s of TR[j].segs) if (s.type === 'feed' || s.type === 'arc') n += Math.max(1, (s.pp ? s.pp.length : 2) - 1); j++; }
      if (n >= DENSE) for (let ei = i; ei < j; ei++) {
        const e = TR[ei], ti = e.segs.length && toolOf(e); if (!ti || !(ti.dia > 0)) continue; const prof = toolProfile(ti); if (undercut(prof) || (ti.shape === 'form' && parseSingle(ti.param))) continue; let tm = (starts ? starts[ei] : 0) + Math.max(0, (e.dur || 0) - e.segs.reduce((m, q) => m + (q.dur || 0), 0)); const pk = JSON.stringify(prof); let k = FP.findIndex(q => q.pk === pk); if (k < 0) { k = FP.length; prof.pk = pk; FP.push(prof); }
        e.segs.forEach((s, si) => { const t0 = tm, t1 = tm += s.dur || 0; if (s.type !== 'feed' && s.type !== 'arc') return; if (['a', 'b', 'c'].some(q => Math.abs((s.from[q] || 0) - (s.to[q] || 0)) > 1e-4)) return; const d = axisAt(s.from); if (d[2] < .99999) return; const dz = (ti.dz || 0) + toolBase(ti), dA = !si && ti.dz0 !== undefined ? ti.dz0 - (ti.dz || 0) : 0, P = s.cf && s.cf.pp && s.cf.pp.length > 1 ? s.cf.pp : s.pp; dense.add(s); R.push({ t0, t1, k, p: P.map((p, i) => [p[0], p[1], p[2] + dz + (i ? 0 : dA)]) }); });
      } i = j;
    }
    if (R.length) { fld = new Field(R, FP, base.box); if (!fld.ok) { fld = null; dense.clear(); } }
  }
  const gone = (q, t0) => items.some(it => it.t1 <= t0 + 1e-9 && it.prims(1).some(z => inPrim(z, q, 0.6))) || !!fld && fld.at(t0).removed(q, 0.6);
  const still = new Set(), ran = new Set();   // egyélű szerszámok: állva / forogva mozgott
  let orb = null, known = false;   // az indulási hely ismeretlen: az első Z mozgásig csak annak a végét nézi ütközésre
  for (let ei = 0; ei < res.trace.length; ei++) {
    const e = res.trace[ei]; if (!e.segs.length) continue; let tm = (starts ? starts[ei] : 0) + Math.max(0, (e.dur || 0) - e.segs.reduce((m, q) => m + (q.dur || 0), 0));
    e.segs.forEach((s, si) => {
      const t0 = tm, t1 = tm += s.dur || 0, cut = s.type === 'feed' || s.type === 'arc', was = known, zMove = Math.abs(s.to.z - s.from.z) > 1e-6; if (cut || zMove || s.type === 'ref') known = true; if (!cut && s.type !== 'rapid') { orb = null; return; }
      const ti = toolOf(e); if (!ti || !(ti.dia > 0)) { if (cut && e.tool && !missing.has(e.tool)) missing.set(e.tool, e.prog === 0 ? e.line : (e.callLine ?? e.line)); orb = null; return; }
      const pk = [ti.dia, ti.shape, ti.param, ti.tipDia, ti.len].join('|'); if (!profs.has(pk)) { const prof = toolProfile(ti); profs.set(pk, { prof, R: Math.max(...prof.map(q => q[1])), flat: prof.length === 1, uc: undercut(prof), id: profs.size, one: ti.shape === 'form' ? parseSingle(ti.param) : null }); }
      const { prof, R, flat, uc, id, one } = profs.get(pk), z0 = toolBase(ti), L = ti.len - z0, pts0 = L0(s.cf && s.cf.pp && s.cf.pp.length > 1 ? s.cf.pp : s.pp), tilt = Math.abs((s.from.a || 0) - (s.to.a || 0)) + Math.abs((s.from.b || 0) - (s.to.b || 0)) + Math.abs((s.from.c || 0) - (s.to.c || 0)) > 1e-4, d = axisAt(s.from), dz = (ti.dz || 0) + z0, dA = !si && ti.dz0 !== undefined ? ti.dz0 - (ti.dz || 0) : 0, pts = dz || dA ? pts0.map((p, i) => add(p, d, dz + (i ? 0 : dA))) : pts0, A = pts[0], B = pts[pts.length - 1];
      if (one && e.run === false) {   // álló főorsó: nem vág, csak azt nézi, hogy az egyoldalas test elfér-e
        orb = null; still.add(e.tool); if (hits.length > 40 || (!was && !zMove) || !tilt && far(A, B, L + R)) return; const body = singleBody(prof, one), D = s.len || len(sub(B, A)), n = Math.max(1, Math.min(400, Math.ceil(D / 1.5))), hh = [...new Set([0.02, ...prof.flatMap(q => [q[0] - 0.02, q[0] + 0.02]), L * 0.6, L])].filter(h => h > 0 && h <= L);
        for (let k = was ? 0 : n; k <= n; k++) {
          const u = k / n, m = tilt || pts.length > 2 ? res.segPoint(s, u) : null, m1 = m || s.from, x = tilt ? axisAt(m) : d, p = m ? add(res.toPart(m, s.wcs, s.sub), x, dz) : mix(A, B, u); if (far(p, add(p, x, L), R)) continue;
          const g0 = sideDir(res, s, one, m1), v1 = mul(sub(res.toPart({ ...m1, x: m1.x + g0[0] * 100, y: m1.y + g0[1] * 100, z: m1.z + g0[2] * 100 }), res.toPart(m1)), 0.01), v2 = cross(x, v1);
          for (const h of hh) { const b = body.at(radAt(prof, h), h); for (let g = 0; g < 9; g++) {
            const w = g * Math.PI / 4, rr = g < 8 ? b.r * 0.94 : 0, q = add(add(add(p, x, h), v1, b.c + rr * Math.cos(w)), v2, rr * Math.sin(w)); if (!inBase(base, q, 1)) continue;
            if (!gone(q, t0)) { hits.push({ e, seg: si, at: toWorld(base, q), still: 1 }); return; }
          } }
        }
        return;
      }
      if (one) ran.add(e.tool); if (dense.has(s)) { orb = null; return; }
      if (!cut) {   // gyorsjárat: ütközés a még meglévő anyaggal
        orb = null; if (hits.length > 40 || (!was && !zMove)) return; const D = s.len || len(sub(B, A)), n = Math.max(1, Math.min(400, Math.ceil(D / 2))); if (!tilt && far(A, B, L + R)) return;
        for (let k = was ? 0 : n; k <= n; k++) {
          const u = k / n, m = tilt || pts.length > 2 ? res.segPoint(s, u) : null, x = tilt ? axisAt(m) : d, p = m ? add(res.toPart(m, s.wcs, s.sub), x, dz) : mix(A, B, u); if (far(p, add(p, x, L), R)) continue;
          const a1 = Math.abs(x[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], v1 = mul(cross(x, a1), 1 / len(cross(x, a1))), v2 = cross(x, v1);
          for (const h of [0.02, L * 0.25, L * 0.6, L]) for (let g = 0; g < 9; g++) {
            const rr = (uc ? Math.min(radAt(prof, h), prof[prof.length - 1][1]) : radAt(prof, h)) * 0.94, w = g < 8 ? g * Math.PI / 4 : 0, q = add(add(add(p, x, h), v1, g < 8 ? rr * Math.cos(w) : 0), v2, g < 8 ? rr * Math.sin(w) : 0); if (!inBase(base, q, 1)) continue;
            if (!gone(q, t0)) { hits.push({ e, seg: si, at: toWorld(base, q) }); return; }
          }
        }
        return;
      }
      if (tilt) { orb = null; const way = pts.reduce((m, p, i) => m + (i ? len(sub(p, pts[i - 1])) : 0), 0), n = Math.min(400, Math.max(4, pts.length, Math.ceil(way / Math.max(0.2, R * 0.35)))), P = Array.from({ length: n + 1 }, (_, k) => { const m = res.segPoint(s, k / n); const x = axisAt(m); return [add(res.toPart(m, s.wcs, s.sub), x, dz), x]; }); if (!P.every(q => far(q[0], add(q[0], q[1], L), R))) items.push({ t0, t1, until: Infinity, prims: u => P.filter((_, k) => k / n <= u + 1e-9).flatMap(q => stack(q[0], q[1], prof, L)) }); return; }
      if (far(A, B, L + 2 * R + (s.arc ? 2 * s.arc.rad : 0))) { orb = null; return; }
      const w = sub(B, A), ax = dot(w, d), side = len(add(w, d, -ax));
      if (s.type === 'feed' && side < 1e-4) {   // a tengely mentén: fúrás, süllyesztés
        orb = null; const low = Math.min(dot(A, d), dot(B, d)), down = ax < 0;
        if (uc) return void items.push({ t0, t1, until: Infinity, hole: { p: B, d, r: R }, prims: u => plunge(A, mix(A, B, u), d, prof, L) });   // a fej a teljes úton végigsöpör, visszafelé is
        if (!down) return;   // visszahúzásnál nincs új anyag
        push(`a${id}|${dk(d)}|${foot(A, d)}`, low, { t0, t1, until: Infinity, hole: { p: B, d, r: R }, prims: u => stack(mix(A, B, u), d, prof, Math.max(L, -ax * u)) }); return;
      }
      if (flat && pts.length > 2 || flat && s.type === 'feed') {   // hengeres maró: egyenes szakaszonként hasáb és henger
        const n = pts.length - 1; for (let k = 0; k < n; k++) { const p = pts[k], q = pts[k + 1], a = foot(p, d), b = foot(q, d), low = Math.max(dot(p, d), dot(q, d)), ta = t0 + (t1 - t0) * k / n, tb = t0 + (t1 - t0) * (k + 1) / n; push(`l${id}|${dk(d)}|${a < b ? a + b : b + a}`, low, { id, dk: dk(d), pts: [p, q], t0: ta, t1: tb, until: Infinity, prims: u => { const z = mix(p, q, u), v = slab(p, z, d, R, L), c = [...stack(p, d, prof, L), ...stack(z, d, prof, L)]; if (v) c.push(v); return c; } }); }
      } else {   // fokos, alakos, gömbvégű maró: egymást átfedő helyzetek
        const N = pts.length - 1, at = u => { const v = u * N, k = Math.min(N - 1, Math.floor(v)); return mix(pts[k], pts[k + 1], v - k); };
        push(`s${uc ? 'u' + ucN++ : id}|${dk(d)}|${foot(A, d)}|${foot(at(0.5), d)}|${foot(B, d)}`, Math.max(dot(A, d), dot(B, d)), { ...(uc ? {} : { id, dk: dk(d), pts }), t0, t1, until: Infinity, prims: u => { const o = [], m = Math.max(1e-6, u * N); for (let k = 0; k < N && k < m; k++) o.push(...sweep(pts[k], k + 1 <= m ? pts[k + 1] : at(u), d, prof, L, R)); return o; } });
      }
      if (uc) { orb = null; return; }   // a kör közepén állva maradó rész alakja itt a nyomokból adódik
      // teljes kör (egyben vagy több ívből): a nyom a kör tengelye körüli forgástest
      if (s.type === 'arc' && s.arc && s.arc.h === 'z') {
        const C0 = res.toPart({ ...s.from, [s.arc.u]: s.arc.cu, [s.arc.v]: s.arc.cv }, s.wcs, s.sub), C = add(C0, d, dot(sub(A, C0), d)), Ro = len(sub(A, C)), low = Math.min(dot(A, d), dot(B, d)), at = add(C, d, low - dot(C, d));
        const same = orb && orb.pk === pk && len(sub(add(orb.C, d, -dot(orb.C, d)), add(C, d, -dot(C, d)))) < 0.02 && Math.abs(orb.R - Ro) < 0.02 && orb.sw * s.arc.sweep > 0 && Math.abs(orb.end - dot(A, d)) < 0.02;
        orb = same ? { ...orb, sw: orb.sw + s.arc.sweep, low: Math.min(orb.low, low), end: dot(B, d) } : { pk, C, R: Ro, sw: s.arc.sweep, low, end: dot(B, d), i: items.length };
        if (Math.abs(orb.sw) > 2 * Math.PI - 0.03) {
          const own = new Set(items.slice(Math.max(0, orb.i))), coreHas = p => inBase(base, p) && !items.some(it => !own.has(it) && it.t0 < t0 && !(it.pts && it.id === id && it.t1 > t0 - 1e-9) && (it.full ||= it.prims(1)).some(z => inPrim(z, p)));
          let core = Ro > prof[0][1] ? Ro : 0; const a1 = Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], v1 = mul(cross(d, a1), 1 / len(cross(d, a1))), v2 = cross(d, v1);
          // ha a kör alatt már sehol nincs anyag, a közepe kiesik
          if (Ro > prof[0][1]) { let hold = false; for (let k = 0; k < 24 && !hold; k++) { const g = k / 24 * 2 * Math.PI, q = add(add(add(at, d, -0.05), v1, Ro * Math.cos(g)), v2, Ro * Math.sin(g)); hold = inBase(base, q); } if (!hold) core = 0;
            // ha a kör közepén már eddig sem volt anyag (letörés egy furat szélén), nincs mag
            if (core) { let any = false; const top = Math.min(L, bR * 2.2); for (let h = 0.03; h < top && !any; h += Math.max(0.6, top / 24)) { let rh = prof[prof.length - 1][1]; for (let i = 0; i + 1 < prof.length; i++) if (h >= prof[i][0] && h < prof[i + 1][0]) { rh = prof[i][1] + (prof[i + 1][1] - prof[i][1]) * (h - prof[i][0]) / (prof[i + 1][0] - prof[i][0]); break; } const ci = Ro - rh - 0.02; if (ci <= 0) continue; for (let k = 0; k < 17 && !any; k++) { const g = k * Math.PI / 4, q = k < 16 ? ci * (k < 8 ? 1 : 0.5) : 0; any = coreHas(add(add(add(at, d, h), v1, q * Math.cos(g)), v2, q * Math.sin(g))); } } if (!any) core = 0; }
          }
          const lw = orb.low, big = core ? stack(at, d, prof, L, Ro) : stack(at, d, prof.map(q => [q[0], q[1] + Ro]), L);
          for (let k = Math.max(0, orb.i); k < items.length; k++) if (items[k].t0 >= t0 - 1e9 && items[k].t1 <= t1 + 1e-9 && !items[k].orbit) items[k].until = Math.min(items[k].until, t1);
          push(`o${id}|${dk(d)}|${foot(C, d)}|${f(Ro)}`, lw, { t0: t1, t1, until: Infinity, orbit: 1, hole: { p: at, d, r: Ro + R }, prims: () => big });
          if (!core) { const D = { id, dk: dk(d), d, C, R: Ro, low: lw }; for (const it of items) if (!it.orbit && it.until > t1 && within(it, D)) it.until = t1; discs.push(D); }
          orb = { ...orb, sw: 0, i: items.length };
        }
      } else orb = null;
    });
  }
  for (const it of items) { const f = it.prims; it.prims = u => clip(f(u)); it.full = null; }
  return { base, items, field: fld, missing: [...missing].map(([tool, line]) => ({ tool, line })), hits, idle: [...still].filter(t => !ran.has(t)) };
}
// az adott pillanatban érvényes nyomok; kész (nem változó) részeket egyszer számol
export function primsAt(sim, T, max = 60000) {
  const out = []; for (const it of sim.items) { if (it.t0 > T || (it.until <= T && it.until < Infinity)) continue; const u = it.t1 <= T || it.t1 <= it.t0 ? 1 : (T - it.t0) / (it.t1 - it.t0), P = u >= 1 ? (it.full ||= it.prims(1)) : it.prims(u); for (const p of P) out.push(it.raw ? { ...p, raw: 1 } : p); }
  const cut = Math.max(0, out.length - max), list = cut ? out.slice(0, max) : out; if (sim.field) list.field = sim.field.at(T); return { list, cut };
}
// anyag van-e a pontban a T pillanatban (próbákhoz, ütközéshez)
export const solidAt = (sim, w, T = Infinity, p = toLocal(sim.base, w)) => { if (!inBase(sim.base, p)) return false; const L = primsAt(sim, T, Infinity).list; return !L.some(s => inPrim(s, p)) && !(L.field && L.field.removed(p)); };

// gyors változat sok ponthoz: a nyomok rácsba rendezve; a pont a darab saját rendszerében (toLocal)
export function probe(sim, T = Infinity) {
  const { list } = primsAt(sim, T, Infinity), B = sim.base.box, n = Math.max(4, Math.min(40, Math.ceil(Math.cbrt(list.length * 6)))), c = [0, 1, 2].map(i => Math.max(1e-6, (B[2 * i + 1] - B[2 * i]) / n)), G = new Map(), ix = (v, i) => Math.max(0, Math.min(n - 1, Math.floor((v - B[2 * i]) / c[i])));
  for (const s of list) {
    let P, r; if (s.box) { P = [s.pq[0], s.pq[1], add(s.pq[0], s.d, s.h), add(s.pq[1], s.d, s.h)]; r = s.r; } else { P = [s.a, add(s.a, s.d, s.h)]; if (s.wedge) P.push(add(P[0], s.w, s.l), add(P[1], s.w, s.l)); r = Math.max(s.r0, s.r1); }
    const L = [0, 1, 2].map(i => { const e = r * (s.box ? 1 : Math.sqrt(Math.max(0, 1 - s.d[i] * s.d[i]))) + .02, V = P.map(p => p[i]); return [Math.min(...V) - e, Math.max(...V) + e]; }); if (L.some((l, i) => l[1] < B[2 * i] || l[0] > B[2 * i + 1])) continue; const [a, b, d] = L.map((l, i) => [ix(l[0], i), ix(l[1], i)]);
    for (let x = a[0]; x <= a[1]; x++) for (let y = b[0]; y <= b[1]; y++) for (let z = d[0]; z <= d[1]; z++) { const k = (x * n + y) * n + z; let l = G.get(k); if (!l) G.set(k, l = []); l.push(s); }
  }
  return p => { if (!inBase(sim.base, p)) return false; const l = G.get((ix(p[0], 0) * n + ix(p[1], 1)) * n + ix(p[2], 2)); return !(l && l.some(s => inPrim(s, p))) && !(list.field && list.field.removed(p)); };
}
