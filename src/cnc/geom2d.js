// Síkgeometria a tervezőasztalhoz: metszés, levágás, meghosszabbítás, lekerekítés, letörés, eltolás, mérés.
// Az alakzatok azonosak a gravírozáséival (engrave.js): { k: 'path', p: [[x, y, domborulat], …], c: zárt }, { k: 'text', … }, és { k: 'pt', x, y } pont,
// { k: 'xl', x, y, a } végtelen segédegyenes. g: 1 segédvonal (nem kerül megmunkálásra).
import { arcOf, segsOf, circle, move, bounds, flat, rebuild } from './engrave.js';
import { meet, offsetEls, isClosed } from './offset.js';
const hyp = Math.hypot, TAU = 2 * Math.PI, sub = (a, b) => [a[0] - b[0], a[1] - b[1]], dot = (a, b) => a[0] * b[0] + a[1] * b[1], crs = (a, b) => a[0] * b[1] - a[1] * b[0], dist = (a, b) => hyp(a[0] - b[0], a[1] - b[1]), norm = a => ((a % TAU) + TAU) % TAU, EPS = 1e-6;
export const isCircle = s => s.k === 'path' && !!s.c && s.p.length === 2 && s.p.every(p => Math.abs(Math.abs(p[2] || 0) - 1) < 1e-6) && Math.sign(s.p[0][2]) === Math.sign(s.p[1][2]);
export const circleOf = s => ({ x: (s.p[0][0] + s.p[1][0]) / 2, y: (s.p[0][1] + s.p[1][1]) / 2, r: dist(s.p[0], s.p[1]) / 2 });
const pnt = (p, b) => (Math.abs(b || 0) > 1e-9 ? [p[0], p[1], b] : [p[0], p[1]]), FAR = 1e5;
export const xlSeg = s => { const a = s.a * Math.PI / 180, c = Math.cos(a) * FAR, d = Math.sin(a) * FAR; return [[s.x - c, s.y - d], [s.x + c, s.y + d]]; };

// ---- szakasz (egyenes vagy ív) ----
const prim = ([p, q]) => { const g = arcOf(p, q); if (g) return { c: [g.x, g.y], r: g.r }; const l = dist(p, q) || 1; return { p: [p[0], p[1]], t: [(q[0] - p[0]) / l, (q[1] - p[1]) / l] }; };
// a pont helye a szakaszon: 0 a kezdő-, 1 a végpont; kívül kisebb vagy nagyobb
export function paramOf([p, q], z) { const g = arcOf(p, q); if (!g) { const d = sub(q, p), l = dot(d, d); return l ? dot(sub(z, p), d) / l : 0; } const s = Math.sign(g.w), W = Math.abs(g.w), t = norm((Math.atan2(z[1] - g.y, z[0] - g.x) - g.a) * s); return (t > W + (TAU - W) / 2 ? t - TAU : t) / W; }
export function pointAt([p, q], t) { const g = arcOf(p, q); if (!g) return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; const a = g.a + g.w * t; return [g.x + g.r * Math.cos(a), g.y + g.r * Math.sin(a)]; }
// érintő irány a t helyen
export function dirAt([p, q], t) { const g = arcOf(p, q); if (!g) { const l = dist(p, q) || 1; return [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; } const a = g.a + g.w * t, s = Math.sign(g.w); return [-Math.sin(a) * s, Math.cos(a) * s]; }
// a szakasz t0 és t1 közti darabja
export function part([p, q], t0, t1) { const b = p[2] ? Math.tan(Math.atan(p[2]) * (t1 - t0)) : 0; return [pnt(t0 <= 0 && t0 > -EPS ? p : pointAt([p, q], t0), b), t1 >= 1 && t1 < 1 + EPS ? [q[0], q[1]] : pointAt([p, q], t1)]; }
export function nearest(S, z) { const g = arcOf(...S); let t; if (!g) t = Math.max(0, Math.min(1, paramOf(S, z))); else { t = paramOf(S, z); if (t < 0 || t > 1) t = dist(z, S[0]) < dist(z, S[1]) ? 0 : 1; } const at = pointAt(S, t); return { t, at, d: dist(at, z) }; }
// két szakasz metszéspontjai: [{ at, a, b }], a és b a helye a két szakaszon; free: a meghosszabbításukon is
export function cross(A, B, free = false) { const out = [], e = (S, t) => { const l = arcOf(...S); return 1e-6 / Math.max(1e-6, l ? Math.abs(l.w) * l.r : dist(...S)); }; for (const z of meet(prim(A), prim(B))) { const a = paramOf(A, z), b = paramOf(B, z); if (free || a >= -e(A) - 1e-9 && a <= 1 + e(A) + 1e-9 && b >= -e(B) - 1e-9 && b <= 1 + e(B) + 1e-9) if (!out.some(o => dist(o.at, z) < 1e-7)) out.push({ at: z, a, b }); } return out; }

export const segList = s => (s.k === 'path' ? segsOf(s) : s.k === 'xl' ? [xlSeg(s)] : []);
// a legközelebbi alakzat szakasza a ponthoz, max távolságon belül
export function pick(list, z, max, ok = () => true) { let b = null; list.forEach((s, i) => { if (!ok(s, i)) return; if (s.k === 'pt') { const d = dist([s.x, s.y], z); if (d < max && (!b || d < b.d - max * .3)) b = { i, seg: -1, t: 0, d, at: [s.x, s.y] }; return; } segList(s).forEach((S, j) => { const n = nearest(S, z); if (n.d < max && (!b || n.d < b.d - 1e-9)) b = { i, seg: j, t: n.t, d: n.d, at: n.at }; }); }); return b; }

// ---- levágás, meghosszabbítás, kettévágás ----
// a görbe szakaszai darabokra vágva a [szakasz + hely] értékek között (u0 < u1; zárt vonalnál u1 lehet a végén túl)
export function piece(s, u0, u1) { const G = segsOf(s), n = G.length, P = []; let u = u0; while (u < u1 - 1e-9) { const i = Math.floor(u + 1e-9), e = Math.min(u1, i + 1), t0 = Math.max(0, u - i), t1 = e - i, [a, b] = part(G[i % n], t0, t1); if (dist(a, b) > EPS) { P.push(a); u = e; if (u >= u1 - 1e-9) P.push(b); } else { u = e; if (u >= u1 - 1e-9 && P.length) P.push(b); } } return P.length > 1 ? { ...rest(s), k: 'path', c: false, p: P } : null; }
const rest = s => { const o = {}; for (const k of ['g', 'op', 'fx']) if (s[k]) o[k] = s[k]; return o; };
// az i. alakzat vágási helyei a többi (és önmaga) vonalaival
export function cuts(list, i) { const s = list[i], G = segsOf(s), n = G.length, U = []; G.forEach((A, j) => { list.forEach((o, k) => { if (o.k === 'text' || o.k === 'pt') return; segList(o).forEach((B, m) => { if (k === i && (m === j || (m === (j + 1) % n && (s.c || j + 1 < n)) || (j === (m + 1) % n && (s.c || m + 1 < n))) && n > 2) return; if (k === i && n <= 2) return; for (const c of cross(A, B)) U.push(j + Math.max(0, Math.min(1, c.a))); }); }); }); U.sort((a, b) => a - b); return U.filter((u, j) => !j || u - U[j - 1] > 1e-6); }
// a kattintott darab törlése a két szomszédos metszés között -> az i. alakzat helyére kerülő alakzatok (üres: egészében törlendő)
export function trim(list, i, seg, t) {
  const s = list[i], n = segsOf(s).length, U = cuts(list, i), u = seg + t; if (!U.length) return []; if (s.c) { if (U.length < 2) return [s]; const a = [...U].reverse().find(v => v <= u) ?? U.at(-1) - n, b = U.find(v => v > u) ?? U[0] + n; const r = piece(s, b, a + n); return r ? [r] : []; }
  const a = [...U].reverse().find(v => v <= u && v > 1e-6), b = U.find(v => v > u && v < n - 1e-6); return [a != null ? piece(s, 0, a) : null, b != null ? piece(s, b, n) : null].filter(Boolean);
}
// nyitott vonal végének meghosszabbítása a legközelebbi vonalig; end: 0 eleje, 1 vége
export function extend(list, i, end) {
  const s = list[i]; if (s.k !== 'path' || s.c) return null; const G = segsOf(s), S = end ? G.at(-1) : G[0], g = arcOf(...S); let best = null; list.forEach((o, k) => { if (o.k === 'text' || o.k === 'pt') return; segList(o).forEach((B, m) => { if (k === i && m === (end ? G.length - 1 : 0)) return; for (const c of cross(S, B, true)) { if (c.b < -1e-9 || c.b > 1 + 1e-9) continue; let v = end ? c.a - 1 : -c.a; if (g) { const f = TAU / Math.abs(g.w); if (v < 1e-7) v += f; if (v > f - 1 + 1e-9) continue; } if (v > 1e-7 && (best == null || v < best)) best = v; } }); }); if (best == null) return null;
  const p = s.p.map(q => [...q]), n = p.length; if (end) { const [a, b] = part(S, 0, 1 + best); p[n - 2] = [p[n - 2][0], p[n - 2][1], ...(a[2] ? [a[2]] : [])]; p[n - 1] = [b[0], b[1]]; } else { const [a] = part(S, -best, 1); p[0] = a; } const o = { ...s, p }; delete o.q; return o;
}
export function split(s, seg, t) { const n = segsOf(s).length, u = seg + t; if (s.c) { const r = piece(s, u, u + n); return r ? [r] : [s]; } const o = [piece(s, 0, u), piece(s, u, n)].filter(Boolean); return o.length ? o : [s]; }
export const explode = s => (s.k !== 'path' ? [s] : segsOf(s).map(([a, b]) => ({ ...rest(s), k: 'path', c: false, p: [pnt(a, a[2]), [b[0], b[1]]] })));

// ---- lekerekítés és letörés két szakasz között ----
// A, B: szakaszok, za, zb: a megmaradó oldal egy-egy pontja -> { a: érintési pont A-n, b: B-n, bulge, c }
export function filletOf(A, B, r, za, zb) {
  const P = prim(A), Q = prim(B), off = (e, k) => (e.t ? { p: [e.p[0] - e.t[1] * k, e.p[1] + e.t[0] * k], t: e.t } : e.r + k > 1e-9 ? { c: e.c, r: e.r + k } : null), foot = (e, c) => { if (e.t) { const k = dot(sub(c, e.p), e.t); return [e.p[0] + e.t[0] * k, e.p[1] + e.t[1] * k]; } const w = sub(c, e.c), l = hyp(...w) || 1; return [e.c[0] + w[0] / l * e.r, e.c[1] + w[1] / l * e.r]; };
  let best = null; const X = meet(P, Q); for (const i of [r, -r]) for (const j of [r, -r]) { const a = off(P, i), b = off(Q, j); if (!a || !b) continue; for (const c of meet(a, b)) { const u = foot(P, c), v = foot(Q, c); if (dist(u, v) < 1e-7) continue; const ta = paramOf(A, u), tb = paramOf(B, v); const x = X.length ? X.reduce((m, q) => (dist(q, c) < dist(m, c) ? q : m)) : null; if (x) { if (!side(A, x, u, za) || !side(B, x, v, zb)) continue; } const out = Math.max(0, -ta, ta - 1) + Math.max(0, -tb, tb - 1), d = dist(u, za) + dist(v, zb) + out * 1e3; if (!best || d < best.d) best = { d, a: u, b: v, c }; } } if (!best) return null;
  const w = sub(best.a, best.c), z = sub(best.b, best.c), ang = Math.atan2(crs(w, z), dot(w, z)); return { a: best.a, b: best.b, c: best.c, bulge: Math.tan(ang / 4) };
}
// a metszésponttól nézve ugyanarra van-e a két pont a szakasz mentén
const side = (S, x, u, z) => { const g = arcOf(...S), a = paramOf(S, x), d = v => { let t = paramOf(S, v) - a; if (g) { const f = TAU / Math.abs(g.w); if (t > f / 2) t -= f; if (t < -f / 2) t += f; } return t; }; return d(u) * d(z) > 0; };
export function chamferOf(A, B, d, za, zb, d2 = d) { if (arcOf(...A) || arcOf(...B)) return null; const x = meet(prim(A), prim(B))[0]; if (!x) return null; const go = (S, z, k) => { const t = dirAt(S, 0), s = Math.sign(dot(sub(z, x), t)) || 1; return [x[0] + t[0] * s * k, x[1] + t[1] * s * k]; }; return { a: go(A, za, d), b: go(B, zb, d2), bulge: 0 }; }
// egy vonal sarkának (v. pont) lekerekítése vagy letörése
export function corner(s, v, kind, r, r2) {
  const G = segsOf(s), n = s.p.length; if (!s.c && (v <= 0 || v >= n - 1)) return null; const A = G[(v + G.length - 1) % G.length], B = G[v], za = pointAt(A, .5), zb = pointAt(B, .5), f = kind === 'fil' ? filletOf(A, B, r, za, zb) : chamferOf(A, B, r, za, zb, r2); if (!f) return null; const ta = paramOf(A, f.a), tb = paramOf(B, f.b); if (ta < -1e-7 || ta > 1 + 1e-7 || tb < -1e-7 || tb > 1 + 1e-7) return null;
  const p = s.p.map(q => [...q]), pa = part(A, 0, ta)[0], pb = part(B, tb, 1)[0], i = (v + n - 1) % n; p[i] = pnt(p[i], pa[2]); p.splice(v, 1, pnt(f.a, f.bulge), pnt(f.b, pb[2])); const o = clean({ ...s, p }); delete o.q; return o;
}
// két külön vonal végeinek összekötése lekerekítéssel vagy letöréssel; h: { i, seg, at } a két kattintás
export function cornerTwo(list, h1, h2, kind, r, r2) {
  const s = list[h1.i], o = list[h2.i]; if (s.k !== 'path' || o.k !== 'path') return null; const A = segsOf(s)[h1.seg], B = segsOf(o)[h2.seg];
  if (h1.i === h2.i) { const n = s.p.length, m = segsOf(s).length, [a, b] = [Math.min(h1.seg, h2.seg), Math.max(h1.seg, h2.seg)]; if (b - a === 1) { const q = corner(s, b, kind, r, r2); return q && { set: [[h1.i, q]] }; } if (s.c && a === 0 && b === m - 1) { const q = corner(s, 0, kind, r, r2); return q && { set: [[h1.i, q]] }; } if (m > 1 || n > 2) return null; return null; }
  const f = r > 0 ? (kind === 'fil' ? filletOf(A, B, r, h1.at, h2.at) : chamferOf(A, B, r, h1.at, h2.at, r2)) : (x => x && { a: x, b: x, bulge: 0 })(meet(prim(A), prim(B)).sort((p, q) => dist(p, h1.at) - dist(q, h1.at))[0]); if (!f || s.c || o.c) return null;
  // mindkét vonal a kattintott oldaláig marad meg
  const keep = (z, seg, at, to) => { const S = segsOf(z)[seg], n = segsOf(z).length, ta = paramOf(S, at), tt = paramOf(S, to), fwd = tt > ta; if (fwd) { const L = seg ? piece(z, 0, seg) : null, [a, b] = part(S, 0, tt); return joinP(L ? L.p : [], [a, b]); } const R = seg + 1 < n ? piece(z, seg + 1, n) : null, [a, b] = part(S, tt, 1), P = joinP([a, b], R ? R.p : []); return revP(P); };
  const P = keep(s, h1.seg, h1.at, f.a), Q = revP(keep(o, h2.seg, h2.at, f.b)); if (P.length < 2 || Q.length < 2) return null; P[P.length - 1] = pnt(P.at(-1), f.bulge); return { set: [[h1.i, clean({ ...rest(s), k: 'path', c: false, p: [...P, ...Q] })]], del: [h2.i] };
}
const joinP = (a, b) => (!a.length ? b : !b.length ? a : [...a.slice(0, -1), ...b]), revP = P => P.map((_, i) => { const j = P.length - 1 - i; return pnt(P[j], j ? -(P[j - 1][2] || 0) : 0); });
export const reverse = s => ({ ...s, p: s.c ? revP([...s.p, s.p[0]]).slice(0, -1) : revP(s.p), ...(s.q ? { q: [...s.q].reverse() } : {}) });
function clean(s) { const p = s.p.filter((q, i) => { const n = s.p[(i + 1) % s.p.length]; return !s.c && i === s.p.length - 1 || dist(q, n) > 1e-7; }); return p.length > 1 ? { ...s, p } : s; }
// két vonal metszéspontjáig levágva vagy meghosszabbítva, egy sarokban összekötve
export const meetTwo = (list, h1, h2) => cornerTwo(list, h1, h2, 'fil', 0);

// ---- párhuzamos eltolás ----
export function offset(s, d) {   // d > 0: a haladás bal oldalára
  if (s.k === 'xl') { const a = s.a * Math.PI / 180; return { ...s, x: s.x - Math.sin(a) * d, y: s.y + Math.cos(a) * d }; } if (s.k !== 'path') return null; if (isCircle(s)) { const c = circleOf(s), r = c.r - d * Math.sign(s.p[0][2]); if (!(r > 1e-3)) return null; const o = { ...circle(c.x, c.y, r), ...rest(s) }; return s.p[0][2] < 0 ? reverse(o) : o; }
  const E = segsOf(s).filter(([a, b]) => dist(a, b) > 1e-7).map(([a, b]) => { const g = arcOf(a, b); return { a: [a[0], a[1]], b: [b[0], b[1]], ...(g ? { c: [g.x, g.y], r: g.r, sw: g.w } : {}) }; }); if (s.c && !isClosed(E)) return null; const R = offsetEls(E, d); if (R.error) return null; const p = [], els = []; R.els.forEach((e, i) => { els.push(e); const c = R.caps.find(q => q.after === e.i || q.after === i); if (c) els.push(c); });
  for (const e of els) p.push(pnt(e.a, e.c ? Math.tan(e.sw / 4) : 0)); if (!s.c) p.push([...els.at(-1).b.slice(0, 2)]); return p.length > 1 ? { ...rest(s), k: 'path', c: !!s.c, p } : null;
}
// melyik oldalán van a pont: +1 bal, −1 jobb
export function sideOf(s, z) { let b = null; for (const S of segList(s)) { const n = nearest(S, z); if (!b || n.d < b.d - 1e-9) { const t = dirAt(S, n.t); b = { d: n.d, s: Math.sign(crs(t, sub(z, n.at))) || 1 }; } } return b ? b.s : 1; }

// ---- alakzatok ----
export function arc3(a, b, c) { const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1])); if (Math.abs(d) < 1e-9) return null; const A = dot(a, a), B = dot(b, b), C = dot(c, c), x = (A * (b[1] - c[1]) + B * (c[1] - a[1]) + C * (a[1] - b[1])) / d, y = (A * (c[0] - b[0]) + B * (a[0] - c[0]) + C * (b[0] - a[0])) / d, an = p => Math.atan2(p[1] - y, p[0] - x); let w = norm(an(c) - an(a)); if (norm(an(b) - an(a)) > w) w -= TAU; return arcFrom([x, y], a, w); }
// ív a középpont, a kezdőpont és az elfordulás alapján; fél körnél nagyobb ív két darabból
export function arcFrom(c, a, w) { const r = dist(c, a), a0 = Math.atan2(a[1] - c[1], a[0] - c[0]), n = Math.abs(w) > Math.PI + 1e-9 ? 2 : 1, b = Math.tan(w / n / 4), p = []; for (let i = 0; i <= n; i++) { const t = a0 + w * i / n; p.push(pnt([c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)], i < n ? b : 0)); } p[0] = pnt(a, b); return { k: 'path', c: false, p }; }
export function polygon(c, v, n, flatTo = false) { const r0 = dist(c, v), r = flatTo ? r0 / Math.cos(Math.PI / n) : r0, a0 = Math.atan2(v[1] - c[1], v[0] - c[0]) + (flatTo ? Math.PI / n : 0); return { k: 'path', c: true, p: Array.from({ length: n }, (_, i) => [c[0] + r * Math.cos(a0 + TAU * i / n), c[1] + r * Math.sin(a0 + TAU * i / n)]) }; }
export const slot = (a, b, w) => { const l = dist(a, b); if (l < 1e-9) return circle(a[0], a[1], w / 2); const n = [-(b[1] - a[1]) / l * w / 2, (b[0] - a[0]) / l * w / 2]; return { k: 'path', c: true, p: [[a[0] - n[0], a[1] - n[1]], [b[0] - n[0], b[1] - n[1], 1], [b[0] + n[0], b[1] + n[1]], [a[0] + n[0], a[1] + n[1], 1]] }; };
// bármelyik alakzat hasonlósági leképezése
export function xform(s, M) { if (s.k === 'pt') return { ...s, x: M[0] * s.x + M[2] * s.y + M[4], y: M[1] * s.x + M[3] * s.y + M[5] }; if (s.k === 'xl') { const a = s.a * Math.PI / 180, x = Math.cos(a), y = Math.sin(a); return { ...s, x: M[0] * s.x + M[2] * s.y + M[4], y: M[1] * s.x + M[3] * s.y + M[5], a: Math.atan2(M[1] * x + M[3] * y, M[0] * x + M[2] * y) * 180 / Math.PI }; }
  if (s.k === 'text' && !s.cv) { const det = M[0] * M[3] - M[1] * M[2], a = (s.a || 0) * Math.PI / 180; if (det < 0) { const k = Math.sqrt(-det), q = { ...s, x: M[0] * s.x + M[2] * s.y + M[4], y: M[1] * s.x + M[3] * s.y + M[5], h: s.h * k, a: Math.atan2(-M[1] * Math.cos(a) - M[3] * Math.sin(a), -M[0] * Math.cos(a) - M[2] * Math.sin(a)) * 180 / Math.PI, ...(s.w ? { w: s.w * k } : {}), ...(s.bh ? { bh: s.bh * k } : {}) }; if (s.mi) delete q.mi; else q.mi = 1; return q; } }
  return move(s, M); }
// tükrözés az a–b egyenesre
export function mirrorM(a, b) { const l = dist(a, b) || 1, x = (b[0] - a[0]) / l, y = (b[1] - a[1]) / l, c = x * x - y * y, s = 2 * x * y; return [c, s, s, -c, a[0] - c * a[0] - s * a[1], a[1] - s * a[0] + c * a[1]]; }
export function box(list) { const L = list.filter(s => s.k !== 'xl' && s.k !== 'pt'), P = list.filter(s => s.k === 'pt'), b = L.length ? bounds(L) : null, X = [...(b ? [b[0], b[1]] : []), ...P.map(p => p.x)], Y = [...(b ? [b[2], b[3]] : []), ...P.map(p => p.y)]; return X.length ? [Math.min(...X), Math.max(...X), Math.min(...Y), Math.max(...Y)] : null; }

// ---- mérés ----
export const segLen = S => { const g = arcOf(...S); return g ? Math.abs(g.w) * g.r : dist(...S); };
export const length = s => segList(s).reduce((n, S) => n + segLen(S), 0);
export function area(s) { if (s.k !== 'path' || !s.c) return 0; let A = 0; for (const [p, q] of segsOf(s)) { A += crs(p, q) / 2; const g = arcOf(p, q); if (g) A += g.r * g.r * (g.w - Math.sin(g.w)) / 2; } return Math.abs(A); }
// két egyenes szöge fokban (0–90 a hegyes, és a kiegészítője), és a metszéspontjuk
export function angle(A, B) { if (arcOf(...A) || arcOf(...B)) return null; const a = dirAt(A, 0), b = dirAt(B, 0), v = Math.abs(Math.atan2(crs(a, b), dot(a, b))) * 180 / Math.PI, h = Math.min(v, 180 - v); return { h, o: 180 - h, at: meet(prim(A), prim(B))[0] || null }; }

// ---- ugráspontok ----
// a z pont közelében: végpont, felező, középpont, negyed, metszés, merőleges és érintő (a from pontból), vonal
export function snaps(list, z, max, o = {}, from = null, skip = -1) {
  let b = null; const W = { end: 0, node: 0, center: .1, cross: .05, mid: .15, quad: .2, perp: .25, tan: .25, near: .8 }, put = (at, t, on = o[t] !== false) => { if (!on) return; const d = dist(at, z); if (d > max) return; const v = d / max * .6 + W[t]; if (!b || v < b.v) b = { at: [at[0], at[1]], t, v }; }, close = [];
  list.forEach((s, i) => {
    if (i === skip) return; if (s.k === 'pt') return put([s.x, s.y], 'node'); if (s.k === 'text') return put([s.x, s.y], 'node'); const G = segList(s); if (s.k === 'path') { if (isCircle(s)) { const c = circleOf(s); put([c.x, c.y], 'center'); for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) put([c.x + u * c.r, c.y + v * c.r], 'quad'); } else { for (const p of s.q || s.p) put(p, 'end'); if (!s.q) for (const S of G) { put(pointAt(S, .5), 'mid'); const g = arcOf(...S); if (g) put([g.x, g.y], 'center'); } } }
    G.forEach((S, j) => { const n = nearest(S, z); if (n.d <= max) { close.push([i, j, S]); put(n.at, 'near'); } if (from && s.k !== 'text') { const g = arcOf(...S); if (!g) { const t = paramOf(S, from), f = pointAt(S, t); if (t >= -1e-9 && t <= 1 + 1e-9 && dist(f, from) > 1e-6) put(f, 'perp'); } else { const w = sub(from, [g.x, g.y]), D = hyp(...w); if (D > 1e-9) { for (const k of [1, -1]) { const f = [g.x + w[0] / D * g.r * k, g.y + w[1] / D * g.r * k], t = paramOf(S, f); if (t >= -1e-9 && t <= 1 + 1e-9 && dist(f, from) > 1e-6) put(f, 'perp'); } if (D > g.r * (1 + 1e-9)) { const a = Math.atan2(w[1], w[0]), h = Math.acos(g.r / D); for (const k of [1, -1]) { const f = [g.x + g.r * Math.cos(a + k * h), g.y + g.r * Math.sin(a + k * h)], t = paramOf(S, f); if (t >= -1e-9 && t <= 1 + 1e-9) put(f, 'tan'); } } } } } });
  });
  if (o.cross !== false && close.length < 60) for (let i = 0; i < close.length; i++) for (let j = i + 1; j < close.length; j++) { if (close[i][0] === close[j][0] && Math.abs(close[i][1] - close[j][1]) === 1) continue; for (const c of cross(close[i][2], close[j][2])) put(c.at, 'cross'); } return b;
}
export { circle, move, flat, segsOf, arcOf, rebuild };
