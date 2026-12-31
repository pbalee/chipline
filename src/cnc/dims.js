// Méretek a tervezőasztalon: mérés, elhelyezés, a rajz követése, és a szám átírására a rajz igazítása.
// { k: 'l', d: 'd' | 'x' | 'y', a, b, m }  távolság két pont között (ferdén, vízszintesen, függőlegesen); f: 1 az első pont mozdul
// { k: 'r', d: 'dia' | 'r', c, r, sp, m }  átmérő vagy sugár; sp: az ív kezdőszöge és elfordulása
// { k: 'a', s, u, m }                      két egyenes szöge; s, u a szakaszok végpontjai, a szögtartományt a szám helye adja
// m: a szám helye a felezőponttól, a középponttól vagy a csúcstól; n: kiegészítő szöveg a szám után
// A méret nem hivatkozik sorszámra: a rajz azon pontjához tartozik, amelyiken áll.
import * as G from './geom2d.js';
const hyp = Math.hypot, D = 180 / Math.PI, TAU = 2 * Math.PI, EPS = 1e-5, dist = (a, b) => hyp(a[0] - b[0], a[1] - b[1]), add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k], sub = (a, b) => [a[0] - b[0], a[1] - b[1]], dot = (a, b) => a[0] * b[0] + a[1] * b[1], crs = (a, b) => a[0] * b[1] - a[1] * b[0], norm = a => ((a % TAU) + TAU) % TAU, unit = v => { const l = hyp(...v); return l < 1e-12 ? null : [v[0] / l, v[1] / l]; }, N = v => typeof v === 'number' && Number.isFinite(v), pt = p => Array.isArray(p) && N(p[0]) && N(p[1]);
export const fmt = v => String(+(+v).toFixed(3) + 0).replace('.', ',');
export function cleanDims(L) { return (Array.isArray(L) ? L : []).slice(0, 2000).flatMap(d => { if (!d || !pt(d.m)) return []; const n = { ...(typeof d.n === 'string' && d.n ? { n: d.n.slice(0, 60) } : {}), ...(d.i ? { i: 1 } : {}) }, P = p => [p[0], p[1]]; if (d.k === 'l' && pt(d.a) && pt(d.b) && /^[dxy]$/.test(d.d)) return [{ k: 'l', d: d.d, a: P(d.a), b: P(d.b), m: P(d.m), ...(d.f ? { f: 1 } : {}), ...(d.o && d.d === 'y' ? { o: 1 } : {}), ...n }]; if (d.k === 'r' && pt(d.c) && d.r > 0 && N(d.r)) return [{ k: 'r', d: d.d === 'r' ? 'r' : 'dia', c: P(d.c), r: d.r, ...(pt(d.sp) ? { sp: P(d.sp) } : {}), m: P(d.m), ...n }]; if (d.k === 'a' && [d.s, d.u].every(s => Array.isArray(s) && pt(s[0]) && pt(s[1]))) return [{ k: 'a', s: d.s.map(P), u: d.u.map(P), m: P(d.m), ...(d.f ? { f: 1 } : {}), ...n }]; return []; }); }

// ---- mihez tartozik egy pont ----
const verts = s => s.q || s.p, lineSeg = S => !G.arcOf(...S), infinite = (A, B) => { const q = G.angle(A, B); return q && q.at; };
export function attach(list, P) {
  const out = []; list.forEach((s, i) => {
    if (s.k === 'pt' || s.k === 'text') { if (dist([s.x, s.y], P) < EPS) out.push({ i, k: 'c', w: 0 }); return; }
    if (s.k === 'xl') { const w = s.a / D, t = [Math.cos(w), Math.sin(w)], d = sub(P, [s.x, s.y]); if (Math.abs(crs(t, d)) < EPS) out.push({ i, k: 'xl', t: dot(t, d), w: 6 }); return; }
    if (s.k !== 'path') return; if (G.isCircle(s)) { const c = G.circleOf(s), d = dist([c.x, c.y], P); if (d < EPS) out.push({ i, k: 'c', w: 0 }); else if (Math.abs(d - c.r) < EPS) out.push({ i, k: 'o', t: Math.atan2(P[1] - c.y, P[0] - c.x), w: 3 }); return; }
    const V = verts(s); let on = false; V.forEach((p, j) => { if (dist(p, P) < EPS) { out.push({ i, k: 'v', j, w: 0 }); on = true; } }); if (on) return; const S = G.segsOf(s), n = S.length;
    S.forEach((g, j) => { const A = G.arcOf(...g); if (A && dist([A.x, A.y], P) < EPS) out.push({ i, k: 'ac', j, w: 1 }); if (!s.q && (s.c || (j && j < n - 1)) && n > 2) { const a = S[(j + n - 1) % n], b = S[(j + 1) % n]; if (lineSeg(a) && lineSeg(b)) { const X = infinite(a, b); if (X && dist(X, P) < EPS) out.push({ i, k: 'virt', j, w: 2 }); } } const q = G.nearest(g, P); if (q.d < EPS) out.push({ i, k: 'on', j, t: q.t, w: 4 }); });
  }); return out.sort((a, b) => a.w - b.w);
}
function place(s, a) {
  if (a.k === 'c') { if (s.k === 'path') { const c = G.circleOf(s); return [c.x, c.y]; } return [s.x, s.y]; } if (a.k === 'xl') { const w = s.a / D; return [s.x + Math.cos(w) * a.t, s.y + Math.sin(w) * a.t]; } if (a.k === 'o') { const c = G.circleOf(s); return [c.x + c.r * Math.cos(a.t), c.y + c.r * Math.sin(a.t)]; } if (a.k === 'v') { const p = verts(s)[a.j]; return [p[0], p[1]]; }
  const S = G.segsOf(s), n = S.length, g = S[a.j]; if (!g) return null; if (a.k === 'on') return G.pointAt(g, a.t); if (a.k === 'ac') { const A = G.arcOf(...g); return A && [A.x, A.y]; } return infinite(S[(a.j + n - 1) % n], S[(a.j + 1) % n]) || null;
}
const alike = (s, o) => s && o && s.k === o.k && (s.k !== 'path' || (s.p.length === o.p.length || (s.q && o.q && s.q.length === o.q.length)) && G.isCircle(s) === G.isCircle(o));
// az ívek és körök: középpont, sugár, tartomány
const arcs = s => (s.k !== 'path' || s.q ? [] : G.isCircle(s) ? [{ j: -1, ...G.circleOf(s) }] : G.segsOf(s).flatMap((g, j) => { const A = G.arcOf(...g); return A ? [{ j, x: A.x, y: A.y, r: A.r, sp: [A.a, A.w] }] : []; }));
function findArc(list, d) { let b = null; list.forEach((s, i) => { for (const a of arcs(s)) if (hyp(a.x - d.c[0], a.y - d.c[1]) < EPS && Math.abs(a.r - d.r) < EPS && !!a.sp === !!d.sp) { const e = a.sp ? Math.abs(Math.sin((a.sp[0] - d.sp[0]) / 2)) : 0; if (!b || e < b.e) b = { i, ...a, e }; } }); return b; }
function findSeg(list, S) { for (let i = 0; i < list.length; i++) { const s = list[i]; if (s.k === 'xl') { const p = G.xlSeg(s); if (S.every(z => G.nearest(p, z).d < EPS)) return { i, j: -1, S: p }; continue; } if (s.k !== 'path' || s.q || G.isCircle(s)) continue; const Q = G.segsOf(s); for (let j = 0; j < Q.length; j++) if (lineSeg(Q[j]) && (dist(Q[j][0], S[0]) < EPS && dist(Q[j][1], S[1]) < EPS || dist(Q[j][1], S[0]) < EPS && dist(Q[j][0], S[1]) < EPS)) return { i, j, S: Q[j] }; } return null; }
const pts2 = S => [[S[0][0], S[0][1]], [S[1][0], S[1][1]]];

// a rajz változását a méretek követik; amelyiknek eltűnt a gazdája, az is eltűnik
export const signs = d => { const s = sector(d); if (!s) return null; const A = [d.s[1][0] - d.s[0][0], d.s[1][1] - d.s[0][1]], B = [d.u[1][0] - d.u[0][0], d.u[1][1] - d.u[0][1]]; return { sa: dot(A, s.a) < 0 ? -1 : 1, sb: dot(B, s.b) < 0 ? -1 : 1, w: s.w }; };
export function link(list, dims) { return dims.map(d => (d.k === 'l' ? [attach(list, d.a), attach(list, d.b)] : d.k === 'r' ? findArc(list, d) : [findSeg(list, d.s), findSeg(list, d.u)])); }
export function follow(old, dims, neu, L = link(old, dims)) {
  const same = old.length === neu.length, home = p => hyp(...p) < EPS, go = (P, A) => { if (same) for (const a of A) { if (!alike(old[a.i], neu[a.i])) continue; const q = place(neu[a.i], a); if (q && dist(q, P) > 1e-9) return q; } return P; };
  return dims.flatMap((d, n) => {
    const l = L[n]; if (d.k === 'l') { const a = go(d.a, l[0]), b = go(d.b, l[1]); for (const [P, Q, A] of [[d.a, a, l[0]], [d.b, b, l[1]]]) if (A.length && Q === P && !home(P) && !attach(neu, P).length) return []; return [a === d.a && b === d.b ? d : { ...d, a, b }]; }
    if (d.k === 'r') { if (!l) return [d]; if (same && alike(old[l.i], neu[l.i])) { const a = arcs(neu[l.i]).find(z => z.j === l.j); if (a) return [{ ...d, c: [a.x, a.y], r: a.r, ...(a.sp ? { sp: a.sp } : {}) }]; } return findArc(neu, d) ? [d] : []; }
    const o = ['s', 'u'].map((k, m) => { const q = l[m]; if (!q) return d[k]; if (same && alike(old[q.i], neu[q.i])) return pts2(q.j < 0 ? G.xlSeg(neu[q.i]) : G.segsOf(neu[q.i])[q.j]); if (findSeg(neu, d[k])) return d[k]; const mid = [(d[k][0][0] + d[k][1][0]) / 2, (d[k][0][1] + d[k][1][1]) / 2], w = attach(neu, mid).find(a => a.k === 'on' && neu[a.i].k === 'path' && !neu[a.i].q && lineSeg(G.segsOf(neu[a.i])[a.j])); return w ? pts2(G.segsOf(neu[w.i])[w.j]) : null; }); return o[0] && o[1] ? [{ ...d, s: o[0], u: o[1] }] : [];
  });
}

// ---- mérés és kirajzolás ----
const axis = d => (d.d === 'x' ? [1, 0] : d.d === 'y' ? [0, 1] : unit(sub(d.b, d.a)) || [1, 0]), mid = d => [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2];
// a szögtartomány, amelyikben a szám áll
export function sector(d) { const q = G.angle(d.s, d.u); if (!q || !q.at || q.h < 1e-6) return null; const A = unit(sub(d.s[1], d.s[0])), B = unit(sub(d.u[1], d.u[0])), k = crs(A, B), i = crs(d.m, B) / k, j = crs(A, d.m) / k, a = i < 0 ? [-A[0], -A[1]] : A, b = j < 0 ? [-B[0], -B[1]] : B, w = Math.atan2(crs(a, b), dot(a, b)); return { at: q.at, a, b, w }; }
export function value(d) { if (d.k === 'l') return (d.o ? 2 : 1) * (d.d === 'd' ? dist(d.a, d.b) : Math.abs(d.d === 'x' ? d.b[0] - d.a[0] : d.b[1] - d.a[1])); if (d.k === 'r') return d.d === 'r' ? d.r : 2 * d.r; const s = sector(d); return s ? Math.abs(s.w) * D : 0; }
export const textOf = d => (d.i ? `(${plain(d)})` : plain(d));
const plain = d => (d.k === 'r' ? (d.d === 'r' ? 'R' : 'Ø') : d.o ? 'Ø' : '') + fmt(value(d)) + (d.k === 'a' ? '°' : '') + (d.n ? ' ' + d.n : '');
// középpontja: ehhez képest áll a szám
export const base = d => (d.k === 'l' ? mid(d) : d.k === 'r' ? d.c : (sector(d) || { at: d.s[0] }).at);
// h: a betű magassága a rajz mértékében -> { lines, arcs: [{ c, r, a, w }], tips: [{ at, v }], text, at, a }
export function layout(d, h) {
  const o = { lines: [], arcs: [], tips: [], text: textOf(d), at: null, a: 0 }, tw = o.text.length * h * .62, up = v => { let a = Math.atan2(v[1], v[0]) * D; if (a > 90.01) a -= 180; if (a <= -89.99) a += 180; return a; }, lift = (p, a) => add(p, [-Math.sin(a / D), Math.cos(a / D)], h * .85);
  if (d.k === 'l') { const t = axis(d), P = add(mid(d), d.m), on = p => add(P, t, dot(sub(p, P), t)), A = on(d.a), B = on(d.b), l = dist(A, B), k = dot(sub(B, A), t) < 0 ? -1 : 1, u = [t[0] * k, t[1] * k]; for (const [p, q] of [[d.a, A], [d.b, B]]) { const v = unit(sub(q, p)); if (v && dist(p, q) > h * .3 && !(d.o && Math.abs(p[1]) < EPS)) o.lines.push([add(p, v, Math.min(h * .35, dist(p, q))), add(q, v, h * .6)]); } const s = dot(sub(P, A), u), out = l < h * 3.2; let a = Math.min(0, s - tw / 2), b = Math.max(l, s + tw / 2); if (s > -1e-9 && s < l + 1e-9) { a = 0; b = l; } if (out) { a = Math.min(a, -h * 2); b = Math.max(b, l + h * 2); } o.lines.push([add(A, u, a), add(A, u, b)]); o.tips.push({ at: A, v: out ? u : [-u[0], -u[1]] }, { at: B, v: out ? [-u[0], -u[1]] : u }); o.a = up(t); o.at = lift(P, o.a); return o; }
  if (d.k === 'r') { let v = unit(d.m) || [1, 0]; const L = hyp(...d.m); if (d.sp) { const s = Math.sign(d.sp[1]), W = Math.abs(d.sp[1]), x = norm((Math.atan2(v[1], v[0]) - d.sp[0]) * s); if (x > W) { const w = d.sp[0] + (x - W < TAU - x ? d.sp[1] : 0); v = [Math.cos(w), Math.sin(w)]; } } const T = add(d.c, v, d.r), P = add(d.c, v, L), out = L > d.r, end = out ? L + tw / 2 : d.r, from = d.d === 'dia' ? (out ? -d.r : -d.r) : out ? (d.r > h * 12 ? d.r - h * 3 : 0) : 0; o.lines.push([add(d.c, v, from), add(d.c, v, end)]); o.tips.push({ at: T, v }); if (d.d === 'dia') o.tips.push({ at: add(d.c, v, -d.r), v: [-v[0], -v[1]] }); o.a = up(v); o.at = lift(P, o.a); return o; }
  const s = sector(d); if (!s) return null; const R = Math.max(h, hyp(...d.m)), a = Math.atan2(s.a[1], s.a[0]); for (const [S, v] of [[d.s, s.a], [d.u, s.b]]) { const q = S.map(p => dot(sub(p, s.at), v)).sort((x, y) => x - y); if (q[1] < R - h * .3) o.lines.push([add(s.at, v, Math.max(0, q[1]) + h * .35), add(s.at, v, R + h * .6)]); else if (q[0] > R + h * .3) o.lines.push([add(s.at, v, R - h * .6), add(s.at, v, q[0] - h * .35)]); }
  const e = add(s.at, s.b, R), b = add(s.at, s.a, R), k = Math.sign(s.w), small = Math.abs(s.w) * R < h * 3.2, ex = small ? h * 2 / R : 0; o.arcs.push({ c: s.at, r: R, a: a - k * ex, w: s.w + 2 * k * ex }); const tan = (v, z) => [-v[1] * z, v[0] * z]; o.tips.push({ at: b, v: tan(s.a, small ? k : -k) }, { at: e, v: tan(s.b, small ? -k : k) }); const w = Math.atan2(d.m[1], d.m[0]), P = add(s.at, [Math.cos(w), Math.sin(w)], R); o.a = up([-Math.sin(w), Math.cos(w)]); o.at = lift(P, o.a); return o;
}
// új távolság: hova húzták a számot, abból derül ki, hogy ferde, vízszintes vagy függőleges
export function kindAt(a, b, p) { const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]); if (x1 - x0 < 1e-6) return 'y'; if (y1 - y0 < 1e-6) return 'x'; const ix = p[0] >= x0 && p[0] <= x1, iy = p[1] >= y0 && p[1] <= y1; return ix && !iy ? 'x' : iy && !ix ? 'y' : 'd'; }

// ---- a szám átírása: a rajz igazodik ----
const NO = 'Ez a méret már nem kapcsolódik a rajzhoz.';
const key = (i, j) => i + ':' + j;
// ami a kiinduló pontokkal együtt mozdul: v irányú egyenes nyúlhat, minden más merev; v: null -> csak ívek és összeérő pontok
function gather(list, seeds, v, skip) {
  const set = new Map(), Q = [], put = (i, j) => { const k = key(i, j); if (!set.has(k)) { set.set(k, [i, j]); Q.push([i, j]); } }; seeds.forEach(s => put(...s)); const all = [], whole = s => s.k !== 'path' || s.q || G.isCircle(s); list.forEach((s, i) => { if (s.k === 'xl') return; if (s.k === 'path' && !G.isCircle(s)) verts(s).forEach((p, j) => all.push([i, s.q ? -1 : j, p])); else all.push([i, -1, s.k === 'path' ? place(s, { k: 'c' }) : [s.x, s.y]]); });
  while (Q.length) { const [i, j] = Q.pop(), s = list[i]; if (!whole(s)) { G.segsOf(s).forEach((g, m) => { const n = s.p.length, a = m, b = (m + 1) % n; if (a !== j && b !== j || skip && skip.i === i && skip.j === m) return; const arc = !lineSeg(g); if (!arc) { if (!v) return; const t = unit(sub(g[1], g[0])); if (!t || Math.abs(crs(t, v)) < 1e-6) return; } put(i, a === j ? b : a); }); } if (s.k === 'xl') continue; const M = s.k === 'path' && !G.isCircle(s) ? (s.q ? s.q : [s.p[j]]) : [s.k === 'path' ? place(s, { k: 'c' }) : [s.x, s.y]]; for (const [a, b, p] of all) if (a !== i && M.some(z => dist(z, p) < EPS)) put(a, b); }
  return set;
}
function shift(list, set, M) { return list.map((s, i) => { if (set.has(key(i, -1))) return [G.xform(s, M)].flat()[0]; if (s.k !== 'path' || s.q || G.isCircle(s) || !s.p.some((_, j) => set.has(key(i, j)))) return s; return { ...s, p: s.p.map((p, j) => (set.has(key(i, j)) ? [M[0] * p[0] + M[2] * p[1] + M[4], M[1] * p[0] + M[3] * p[1] + M[5], ...(p[2] ? [p[2]] : [])] : p)) }; }); }
const nodes = (list, a) => { const s = list[a.i]; if (a.k === 'c' || a.k === 'xl' || a.k === 'o' || s.q) return [[a.i, -1]]; if (a.k === 'v') return [[a.i, a.j]]; return [[a.i, a.j], [a.i, (a.j + 1) % s.p.length]]; };
const seedsOf = (list, A) => { if (!A.length) return []; const w = A[0].w; return A.filter(a => a.w === w && a.k !== 'xl' || a === A[0]).flatMap(a => nodes(list, a)); };
export function drive(list, d, v) {
  if (!(v > 0)) return { error: 'Nullánál nagyobb szám kell.' }; if (Math.abs(v - value(d)) < 1e-9) return { list };
  if (d.k === 'l') {
    let A = attach(list, d.a), B = attach(list, d.b), a = d.a, b = d.b; const home = p => hyp(...p) < EPS; let flip = !!d.f; if (!d.f && (home(b) || !B.length) && A.length) flip = true; else if (d.f && !A.length && B.length) flip = false; if (flip) { [A, B] = [B, A]; [a, b] = [b, a]; } if (!B.length) return { error: NO };
    const t = axis(d), c = dot(sub(b, a), t), k = (Math.sign(c) || 1) * (d.o ? v / 2 : v) - c, S = seedsOf(list, B), fix = new Set(seedsOf(list, A).map(q => key(...q))), bad = q => [...q.keys()].some(z => fix.has(z)); let set = gather(list, S, t); if (bad(set)) { set = gather(list, S, null); if ([...set.values()].some(([i, j]) => j >= 0 && G.segsOf(list[i]).some((g, m, Q) => !lineSeg(g) && (m === j || (m + 1) % list[i].p.length === j)))) set = fix; } if (set === fix || bad(set)) return { error: 'Ez a két pont mereven össze van kötve, így nem méretezhető át. Széttörés után, vagy a sugár átírásával állítható.' };
    return { list: shift(list, set, [1, 0, 0, 1, t[0] * k, t[1] * k]) };
  }
  if (d.k === 'r') {
    const a = findArc(list, d), r = d.d === 'r' ? v : v / 2; if (!a) return { error: NO }; const s = list[a.i], put = q => ({ list: list.map((z, i) => (i === a.i ? { ...q, ...(s.g ? { g: 1 } : {}), ...(s.op ? { op: s.op } : {}), ...(s.fx ? { fx: 1 } : {}) } : z)) }); if (a.j < 0) return put(G.xform(s, [r / a.r, 0, 0, r / a.r, a.x * (1 - r / a.r), a.y * (1 - r / a.r)]));
    const S = G.segsOf(s), n = S.length; if (!s.c && S.every(g => { const q = G.arcOf(...g); return q && hyp(q.x - a.x, q.y - a.y) < EPS; })) return put(G.xform(s, [r / a.r, 0, 0, r / a.r, a.x * (1 - r / a.r), a.y * (1 - r / a.r)]));
    if (s.c && n === 4 && S.filter(g => Math.abs(Math.abs(g[0][2] || 0) - 1) < 1e-6).length === 2) { const c = S.flatMap(g => { const q = G.arcOf(...g); return q ? [[q.x, q.y]] : []; }); if (c.length === 2) { return put(turn(G.slot(c[0], c[1], 2 * r), s)); } }
    if (s.c || (a.j > 0 && a.j < n - 1)) { const q = sharp(s, a.j); if (q) { const z = G.corner(q.s, q.v, 'fil', r); return z ? put(turn(z, s)) : { error: 'Ekkora sugár ide nem fér be.' }; } } return { error: 'Ennek az ívnek a sugara így nem írható át: nem két egyenes között van.' };
  }
  const q = sector(d); if (!q || v >= 180) return { error: 'A szög 0 és 180° közé eshet.' }; let A = findSeg(list, d.s), B = findSeg(list, d.u); if (!A && !B) return { error: NO }; let turnBy = (v / D - Math.abs(q.w)) * Math.sign(q.w); const free = z => z.j < 0 || list[z.i].p.length === 2; if (!B) { [A, B] = [B, A]; turnBy = -turnBy; } else if (!A) A = null; else if (free(A) && !free(B) !== !!d.f) { [A, B] = [B, A]; turnBy = -turnBy; } else if (!free(A) && d.f) { [A, B] = [B, A]; turnBy = -turnBy; } const rot = w => { const c = Math.cos(w), s = Math.sin(w), [x, y] = q.at; return [c, s, -s, c, x - c * x + s * y, y - s * x - c * y]; };
  if (B.j < 0) return { list: shift(list, new Map([[key(B.i, -1), 1]]), rot(turnBy)) };
  // lekerekített sarok: élesen forgat, utána újra lekerekít
  const s = list[B.i], n = G.segsOf(s).length; if (A && A.i === B.i) for (const e of [1, -1]) if (n > 2 && (s.c || (B.j + 2 * e >= 0 && B.j + 2 * e < n)) && (B.j + 2 * e + 2 * n) % n === A.j) { const j = (B.j + e + n) % n, ar = G.arcOf(...G.segsOf(s)[j]), z = ar && sharp(s, j); if (!z) break; const L = list.map((o, i) => (i === B.i ? z.s : o)), f = z.v, m = z.s.p.length, far = ((e > 0 ? f - 1 : f + 1) + m) % m, r = shift(L, spin(L, B.i, far, e > 0 ? (f - 1 + m) % m : f, z.s, A), rot(turnBy)), w = G.corner(r[B.i], f, 'fil', ar.r); if (!w) return { error: 'Ennél a szögnél a lekerekítés már nem fér el.' }; r[B.i] = turn(w, s); return { list: r }; }
  if (n > 1 && [1, -1].some(e => (s.c || (B.j + e >= 0 && B.j + e < n)) && !lineSeg(G.segsOf(s)[(B.j + e + n) % n]))) return { error: 'Ennek az oldalnak a szöge a szomszédos ív miatt nem írható át.' };
  const E = [B.j, (B.j + 1) % s.p.length], far = E.filter(j => dist(s.p[j], q.at) > EPS); const set = far.length === 2 ? new Map(far.map(j => [key(B.i, j), [B.i, j]])) : spin(list, B.i, far[0], B.j, s, A); return { list: shift(list, set, rot(turnBy)) };
}
// a forgatott szakasz túlsó végéhez kapcsolódó rész; ha visszaér a másik szárhoz, csak a végpont mozdul
function spin(list, i, far, seg, s, A) { const set = gatherAll(list, [[i, far]], { i, j: seg }); if (!A) return s.c ? gather(list, [[i, far]], null, { i, j: seg }) : set; const o = list[A.i], stop = A.j >= 0 && o.k === 'path' ? (A.i === i ? s.p.map((_, j) => j).filter(j => j !== far && (j === seg || j === (seg + 1) % s.p.length)) : [A.j, (A.j + 1) % o.p.length]).map(j => key(A.i, j)) : []; return stop.some(k => set.has(k)) || s.c ? gather(list, [[i, far]], null, { i, j: seg }) : set; }
function gatherAll(list, seeds, skip) { const a = gather(list, seeds, [1, 0], skip); let S = a, n = -1; while (S.size !== n) { n = S.size; S = gather(list, [...S.values()], n % 2 ? [0, 1] : [1, 0], skip); const T = gather(list, [...S.values()], n % 2 ? [1, 0] : [0, 1], skip); S = T; } return S; }
// az ív helyett éles sarok: { s, v }
function sharp(s, j) { const S = G.segsOf(s), n = S.length, a = S[(j + n - 1) % n], b = S[(j + 1) % n]; if (!lineSeg(a) || !lineSeg(b)) return null; const X = infinite(a, b); if (!X) return null; const m = s.p.length, k = (j + 1) % m, p = s.p.map(q => [...q]); p[j] = [X[0], X[1]]; p.splice(k, 1); const v = k < j ? j - 1 : j; const o = { ...s, p }; delete o.q; return { s: o, v }; }
// a kezdőpont ugyanott legyen a listában, hogy a többi méret a helyén maradjon
function turn(z, s) { if (!z.c || z.p.length !== s.p.length) return z; let b = 0, bd = Infinity; const n = z.p.length; for (let k = 0; k < n; k++) { const d = z.p.reduce((m, _, i) => m + dist(z.p[(i + k) % n], s.p[i]), 0); if (d < bd - 1e-9) { bd = d; b = k; } } return b ? { ...z, p: z.p.map((_, i) => z.p[(i + b) % n]) } : z; }
