// STEP testből nyersdarab: a háromszögekre bontott testek forgástengelyének megkeresése, és a tengelyen átmenő fél metszet kontúrja.
// Bemenet: az occt-import-js testei ({ name, attributes: { position, normal }, index, brep_faces }), kimenet a blank.js kontúrjai: [sugár, Z, 1].
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
const perp = d => unit(cross(d, Math.abs(d[0]) < .8 ? [1, 0, 0] : [0, 1, 0]));

// a testek pontjai összevonva (a szomszédos lapok közös élei így azonos csúcsokra esnek), háromszögek lapszámmal
export function solids(meshes) {
  return meshes.map((m, k) => {
    const p = m.attributes.position.array, nr = m.attributes.normal && m.attributes.normal.array, ix = m.index.array, at = new Map(), P = [], id = new Int32Array(p.length / 3), lo = [1e99, 1e99, 1e99], hi = [-1e99, -1e99, -1e99];
    for (let i = 0; i < id.length; i++) { const q = [p[3 * i], p[3 * i + 1], p[3 * i + 2]], s = q.map(v => Math.round(v * 1e4)).join(); let j = at.get(s); if (j === undefined) { at.set(s, j = P.length); P.push(q); for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], q[a]); hi[a] = Math.max(hi[a], q[a]); } } id[i] = j; }
    const T = [], F = (m.brep_faces || []).length ? m.brep_faces : [{ first: 0, last: ix.length / 3 - 1 }];
    F.forEach((f, n) => { for (let t = f.first; t <= f.last; t++) { const c = [ix[3 * t], ix[3 * t + 1], ix[3 * t + 2]], v = c.map(i => id[i]); if (v[0] === v[1] || v[1] === v[2] || v[0] === v[2]) continue; const [a, b, d] = v.map(i => P[i]), g = cross(b.map((x, i) => x - a[i]), d.map((x, i) => x - a[i])), l = Math.hypot(...g); if (l) T.push({ v, f: n, a: l / 2, n: g.map(x => x / l), N: nr ? c.map(i => [nr[3 * i], nr[3 * i + 1], nr[3 * i + 2]]) : null }); } });
    return { name: m.name && !/^Open CASCADE/.test(m.name) ? m.name : `${k + 1}. test`, P, T, n: F.length, lo, hi };
  }).filter(s => s.T.length > 3);
}
export const bounds = S => ({ lo: [0, 1, 2].map(i => Math.min(...S.map(s => s.lo[i]))), hi: [0, 1, 2].map(i => Math.max(...S.map(s => s.hi[i]))) });

// felületminták: pont, normálvektor, terület, lap. A normálisok csak néhány fokra pontosak, ezért a tengely a lapok közös köreiből jön.
function samples(S) {
  const all = S.reduce((n, s) => n + s.T.length, 0), st = Math.max(1, Math.floor(all / 20000)), out = []; let base = 0;
  for (const s of S) { s.T.forEach((t, i) => { if (st > 1 && i % st) return; for (let k = 0; k < 3; k++) out.push({ x: s.P[t.v[k]], n: t.N ? t.N[k] : t.n, a: t.a / 3, f: base + t.f }); }); base += s.n; } return out;
}
// két szomszédos lap közös éle: ha kör (vagy legalább 20°-os ív), a középpontja és a síkja adja a tengelyt
function circles(S) {
  const out = []; let base = 0;
  for (const s of S) {
    const E = new Map(), G = new Map();
    for (const t of s.T) for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) { const a = Math.min(t.v[i], t.v[j]), b = Math.max(t.v[i], t.v[j]), k = a * s.P.length + b, o = E.get(k); if (o) { if (o.f !== t.f) o.g = t.f; } else E.set(k, { a, b, f: t.f, g: -1 }); }
    for (const e of E.values()) if (e.g >= 0) { const k = Math.min(e.f, e.g) + ',' + Math.max(e.f, e.g); if (!G.has(k)) G.set(k, { f: [base + e.f, base + e.g], m: new Map() }); const m = G.get(k).m; for (const [p, q] of [[e.a, e.b], [e.b, e.a]]) { if (!m.has(p)) m.set(p, []); m.get(p).push(q); } }
    for (const { f, m } of G.values()) {
      const seen = new Set();
      for (const st of m.keys()) {
        if (seen.has(st)) continue; const I = [], Q = [st]; seen.add(st); while (Q.length) { const n = Q.pop(); I.push(n); for (const k of m.get(n)) if (!seen.has(k)) { seen.add(k); Q.push(k); } } if (I.length < 4) continue;
        const P = I.map(i => s.P[i]), far = o => P.reduce((a, p) => (o(p) > o(a) ? p : a)), D = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), A = far(p => D(p, P[0])), B = far(p => D(p, A)), C = far(p => Math.min(D(p, A), D(p, B))), ab = B.map((x, i) => x - A[i]), ac = C.map((x, i) => x - A[i]), n = cross(ab, ac), n2 = dot(n, n); if (n2 < 1e-12) continue;
        const w = cross(n, ab).map((x, i) => x * dot(ac, ac) + cross(ac, n)[i] * dot(ab, ab)), c = A.map((x, i) => x + w[i] / (2 * n2)), r = D(c, A), d = unit(n), tol = 1e-3 + r * 2e-5;
        if (r > 1e5 || P.some(p => Math.abs(D(p, c) - r) > tol || Math.abs(dot(d, p.map((x, i) => x - c[i]))) > tol)) continue; const span = D(A, B) / (2 * r); if (span < .17) continue; out.push({ d, p: c, r, f, w: r * Math.min(1, span) });
      }
    }
    base += s.n;
  }
  return out.sort((a, b) => b.w - a.w);
}
const off = (p, ax) => Math.hypot(...cross(p.map((v, i) => v - ax.p[i]), ax.d));
// a tengely köré forgó lapok; s: a nem merőleges felület hányada, ami a tengely körül forog
function score(Q, K, ax) {
  const F = new Map(); for (const q of Q) { const k = dot(q.n, ax.d), r = off(q.x, ax), e = Math.abs(dot(ax.d, cross(q.x.map((v, i) => v - ax.p[i]), q.n))), o = F.get(q.f) || { a: 0, bad: 0, flat: true }; o.a += q.a; if (e > .02 + r * .08) o.bad += q.a; if (Math.abs(k) < .9999) o.flat = false; F.set(q.f, o); }
  for (const c of K) if (Math.abs(dot(c.d, ax.d)) > .9999 && off(c.p, ax) > .01 + c.r * 1e-4) for (const f of c.f) { const o = F.get(f); if (o && !o.flat) o.bad = o.a; }   // külpontos furat, csap
  let on = 0, all = 0; const round = new Set(); for (const [f, o] of F) { if (o.flat) continue; all += o.a; if (o.bad < o.a * .02) { on += o.a; round.add(f); } } return { d: ax.d, p: ax.p, s: all ? on / all : 0, round };
}
const AX = { X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1] };
const near = d => { for (const [n, a] of Object.entries(AX)) if (Math.abs(dot(a, d)) > .999999) return n; return null; };
// a lehetséges forgástengelyek: auto a felismert (vagy null), X, Y, Z a fájl irányai a legjobb helyen
export function axes(S) {
  const Q = samples(S), K = circles(S), B = bounds(S), mid = B.lo.map((v, i) => Math.round((v + B.hi[i]) * 50) / 100), C = [], add = c => { if (!C.some(o => Math.abs(dot(o.d, c.d)) > .9999999 && off(c.p, o) < 2e-3)) C.push(c); }, out = {};
  for (const c of K) { if (C.length > 11) break; const k = near(c.d); add({ d: k ? AX[k] : c.d, p: c.p }); }
  for (const k of ['Z', 'X', 'Y']) add({ d: AX[k], p: mid }); const R = C.map(c => score(Q, K, c)), top = L => L.reduce((a, b) => (b.s > a.s + 1e-6 ? b : a));
  out.mem = { Q, K }; for (const k of Object.keys(AX)) out[k] = top([...R.filter(r => near(r.d) === k)].reverse()); const best = top(R), k = near(best.d), g = best.d.reduce((a, v) => (Math.abs(v) > Math.abs(a) + 1e-9 ? v : a), 0);
  out.auto = best.s > .2 ? { ...best, d: k ? AX[k] : g < 0 ? best.d.map(v => -v) : best.d, k } : null; return out;
}

// fél metszet a tengelyen át, adott szögnél: zárt kontúrok [sugár, z, 1]; z a tengely mentén
// exact: a forgásfelületek háromszögeinek átlóin keletkező, húron fekvő pontok nélkül (ívek illesztéséhez)
export function section(S, ax, ang = 0, exact = false) {
  const u0 = perp(ax.d), v0 = cross(ax.d, u0), c = Math.cos(ang + 1.7e-6), s = Math.sin(ang + 1.7e-6), u = u0.map((x, i) => x * c + v0[i] * s), v = v0.map((x, i) => x * c - u0[i] * s), loops = []; let base = 0, open = 0;
  for (const b of S) {
    const Q = b.P.map(p => { const q = p.map((x, i) => x - ax.p[i]), x = dot(q, u), y = dot(q, v); return [x, y, dot(p, ax.d), Math.hypot(x, y)]; }), N = new Map(), E = [], N0 = b.P.length;
    // él és sík metszéspontja; forgásfelület élénél a húr helyett a valódi sugár
    const node = (i, j, round) => { if (i > j) [i, j] = [j, i]; const k = i * N0 + j; let o = N.get(k); if (!o) { const A = Q[i], B = Q[j], t = A[1] / (A[1] - B[1]); N.set(k, o = { x: A[0] + (B[0] - A[0]) * t, z: A[2] + (B[2] - A[2]) * t, r: A[3] + (B[3] - A[3]) * t, round: false, ring: Math.abs(A[2] - B[2]) < 1e-5 && Math.abs(A[3] - B[3]) < 1e-4, e: [] }); } if (round) o.round = true; return o; };
    for (const t of b.T) { const y = t.v.map(i => Q[i][1] >= 0), r = ax.round && ax.round.has(base + t.f), h = []; for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) if (y[i] !== y[j]) h.push(node(t.v[i], t.v[j], r)); if (h.length === 2 && h[0] !== h[1]) E.push(h); }
    base += b.n; const eps = 1e-6, ends = [], link = (p, q) => { p.e.push(q); q.e.push(p); };
    for (const [p, q] of E) { const a = p.x > eps, d = q.x > eps; if (!a && !d) continue; if (a && d) { link(p, q); continue; } const o = a ? p : q, w = a ? q : p, t = o.x === w.x ? 0 : o.x / (o.x - w.x), m = { x: 0, r: 0, z: o.z + (w.z - o.z) * Math.min(1, t), round: true, e: [], end: true }; ends.push(m); link(o, m); }
    const seen = new Set(), walk = n => { const L = []; let p = null; while (n && !seen.has(n)) { seen.add(n); L.push([n.round ? n.r : n.x, n.z, 1, ...(exact && n.round && !n.ring && !n.end ? [1] : [])]); const q = n.e.find(x => x !== p && !seen.has(x)); p = n; n = q; } return { L, last: p }; };
    for (const m of ends) if (!seen.has(m)) { const w = walk(m); if (w.last.end && w.last !== m) loops.push(w.L); else open++; }
    for (const n of N.values()) if (n.e.length && !seen.has(n)) { const w = walk(n); if (w.L.length > 2 && w.last.e.includes(n)) loops.push(w.L); else open++; }
  }
  return { loops: (exact ? loops.map(rings) : loops).map(tidy).filter(l => l.length > 2), open };
}
// a húron fekvő pontok ki, ha a két szomszédos valódi pont között tényleg egy vonalon vannak
export function rings(L) {
  const n = L.length, st = L.findIndex(p => !p[3]); if (st < 0) return L; const P = Array.from({ length: n + 1 }, (_, i) => L[(st + i) % n]), O = []; let i = 0;
  while (i < n) { O.push(P[i].slice(0, 3)); let j = i + 1; while (j < n && P[j][3]) j++; const a = P[i], b = P[j], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), M = P.slice(i + 1, j); if (!(l > 1e-6 && M.every(p => Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / l < .04 && (p[0] - a[0]) * dx + (p[1] - a[1]) * dy > -1e-6))) O.push(...M.map(p => p.slice(0, 3))); i = j; } return O;
}
// egy egyenesre eső fölösleges pontok ki (a síklapok háromszögeléséből jönnek)
export function tidy(L) {
  let P = L.filter((p, i) => { const q = L[(i + L.length - 1) % L.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-4; });
  for (let k = 0; k < 2; k++) { const O = []; P.forEach((p, i) => { const a = O[O.length - 1] || P[P.length - 1], b = i + 1 < P.length ? P[i + 1] : O[0] || P[0], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); if (l > 1e-6 && Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / l < 2e-4 && (p[0] - a[0]) * dx + (p[1] - a[1]) * dy > 0) return; O.push(p); }); P = O; }
  return P;
}
// nem teljesen forgó darabnál az a szög, ahol a metszet a legtöbb anyagot adja (sarkon át, furatok mellett)
const inside = (P, x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i][1] > y !== P[j][1] > y && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
export function amount(loops) { return loops.reduce((s, P, k) => { let m = 0; P.forEach((p, i) => { const q = P[(i + 1) % P.length]; m += (p[0] * q[1] - q[0] * p[1]) * (p[0] + q[0]) / 6; }); const n = loops.filter((o, i) => i !== k && inside(o, P[0][0], P[0][1])).length; return s + Math.abs(m) * (n % 2 ? -1 : 1); }, 0); }
export function fullest(S, ax) {
  const u = perp(ax.d), v = cross(ax.d, u); let m = -1, a0 = 0, n = 0; for (const s of S) { n += s.T.length; for (const p of s.P) { const q = p.map((x, i) => x - ax.p[i]), x = dot(q, u), y = dot(q, v), r = Math.hypot(x, y); if (r > m + 1e-6) { m = r; a0 = Math.atan2(y, x); } } }
  const N = n > 40000 ? 16 : 40; let b = -1, a = a0; for (let i = 0; i < N; i++) { const g = a0 + i * 2 * Math.PI / N, w = amount(section(S, ax, g).loops); if (w > b * 1.0001 + 1e-6) { b = w; a = g; } } return ((a * 180 / Math.PI) % 360 + 360) % 360;
}
// megfordítás és a Z0 helye: true = a homlok, false = a fájl nullpontja, szám = ez a (megfordítás előtti) Z
export function orient(loops, flip, face = true) {
  const o = loops.map(l => l.map(p => [p[0], flip ? -p[1] : p[1], 1])), z = typeof face === 'number' ? (flip ? -face : face) : face && o.length ? Math.max(...o.flat().map(p => p[1])) : 0; return o.map(l => l.map(p => [Math.max(0, p[0]), p[1] - z, 1]));
}
// egy másik kontúron belüli üregek kihagyása (keresztfurat, lyuk a metszet síkjában)
export const cavities = loops => loops.filter((P, k) => { const x = P.reduce((s, p) => s + p[0], 0) / P.length, y = P.reduce((s, p) => s + p[1], 0) / P.length; return loops.some((o, i) => i !== k && amount([o]) > amount([P]) && inside(o, Math.max(x, 1e-3), y)); });
// a kattintáshoz legközelebbi homlokfelület vagy sarok Z-je; tol: ekkora távolságig (mm)
export function nearZ(loops, r, z, tol) {
  let b = null; const put = (d, o) => { if (d < tol && (!b || d < b.d)) b = { d, ...o }; };
  for (const P of loops) P.forEach((p, i) => { const q = P[(i + 1) % P.length]; put(Math.hypot(p[0] - r, p[1] - z), { r: p[0], z: p[1] }); if (Math.abs(p[1] - q[1]) < .002 && Math.abs(p[0] - q[0]) > .3) { const x = Math.max(Math.min(p[0], q[0]), Math.min(Math.max(p[0], q[0]), r)); put(Math.hypot(x - r, p[1] - z) - 1e-6, { r: x, z: p[1] }); } });
  return b;
}

export const prep = S => ({ Q: samples(S), K: circles(S) });

// ---- beforgatás kattintással: f a lap sorszáma az összes test lapjai között ----
export const faceBase = (S, k) => S.slice(0, k).reduce((n, s) => n + s.n, 0);
const facePts = (S, f) => { let b = 0; for (const s of S) { if (f < b + s.n) { const T = s.T.filter(t => t.f === f - b); return { s, T }; } b += s.n; } return { s: null, T: [] }; };
// a lap fajtája: sík (normálissal), vagy görbe; a pontjai és a területtel súlyozott normálisai
export function faceOf(S, f) {
  const { s, T } = facePts(S, f); if (!T.length) return null; const n = unit(T.reduce((a, t) => a.map((v, i) => v + t.n[i] * t.a), [0, 0, 0])), flat = T.every(t => dot(t.n, n) > 1 - 1e-6), P = [...new Set(T.flatMap(t => t.v))].map(i => s.P[i]);
  return { f, flat, n, P, T, s, c: P[0].map((_, i) => P.reduce((a, p) => a + p[i], 0) / P.length) };
}
const canon = d => { const k = near(d), g = d.reduce((a, v) => (Math.abs(v) > Math.abs(a) + 1e-9 ? v : a), 0); return { k, d: k ? AX[k] : g < 0 ? d.map(v => -v) : d }; };
// a lap forgástengelye (hengernél, kúpnál a saját tengelye, síknál a legnagyobb körének tengelye), a teljes darabra pontozva; null: nincs
export function faceAxis(S, mem, f) {
  const F = faceOf(S, f); if (!F) return null; const N = F.T.flatMap(t => t.v.map((v, k) => ({ x: F.s.P[v], n: t.N ? t.N[k] : t.n, a: t.a / 3 }))), all = N.reduce((a, q) => a + q.a, 0);
  const good = c => { let bad = 0; for (const q of N) if (Math.abs(dot(c.d, cross(q.x.map((v, i) => v - c.p[i]), q.n))) > .02 + off(q.x, c) * .08) bad += q.a; return bad < all * .02; };
  const c = mem.K.filter(q => q.f.includes(f) && (!F.flat || Math.abs(dot(q.d, F.n)) > .9999) && good(q)).sort((a, b) => b.r - a.r)[0]; if (!c) return null; const { k, d } = canon(c.d); return { ...score(mem.Q, mem.K, { d, p: c.p }), k, r: c.r };
}
export const sameAxis = (a, b) => !!a && !!b && Math.abs(dot(a.d, b.d)) > .99999 && off(a.p, b) < .01 && off(b.p, a) < .01;
// a beforgatott rendszer: z a tengely mentén (megfordítva is jobbsodrású), a C nulla az X+ irány. to: pont, dir: irány
export function frame(ax, { flip = false, z = 0, c = 0, x = 0, y = 0 } = {}) {
  const u = perp(ax.d), v = cross(ax.d, u), g = flip ? -1 : 1, C = Math.cos(c), N = Math.sin(c), X = u.map((w, i) => w * C + g * v[i] * N), Y = u.map((w, i) => -w * N + g * v[i] * C), Z = ax.d.map(w => w * g), o = [dot(ax.p, X) + x, dot(ax.p, Y) + y, z];
  return { X, Y, Z, o, to: p => [dot(p, X) - o[0], dot(p, Y) - o[1], dot(p, Z) - o[2]], dir: d => [dot(d, X), dot(d, Y), dot(d, Z)] };
}
// a beforgatott rendszerben mért metszetszög (fok) és a section() szöge (radián) között
export const toSection = (deg, { flip = false, c = 0 } = {}) => (flip ? -1 : 1) * (deg * Math.PI / 180 + c);
export const fromSection = (rad, { flip = false, c = 0 } = {}) => (((flip ? -rad : rad) - c) * 180 / Math.PI % 360 + 720) % 360;
// a kattintott lap homloka: a tengelyre merőleges síknál a sík helye, különben a kattintáshoz legközelebbi sarok
export function faceZ(S, f, hit, F) { const q = faceOf(S, f); if (!q) return null; if (q.flat && Math.abs(dot(q.n, F.Z)) > .99999) return dot(q.P[0], F.Z); const d = p => Math.hypot(...p.map((v, i) => v - hit[i])); return dot(q.P.reduce((a, p) => (d(p) < d(a) ? p : a)), F.Z); }
// merre van a furat, zseb vagy lapolás a tengely körül (radián a beforgatott rendszerben); kind: radial, axial, flat; null: nincs szöge
export function faceAngle(S, mem, f, F) {
  const q = faceOf(S, f); if (!q) return null; const ang = (x, y) => Math.atan2(y, x), c = F.to(q.c);
  if (q.flat) { const n = F.dir(q.n), l = Math.hypot(n[0], n[1]); if (l > .02) return { a: ang(n[0], n[1]), kind: 'flat' }; }
  const a = faceAxis(S, mem, f), d = a && F.dir(a.d), p = a && F.to(a.p), par = d && Math.abs(d[2]) > .9999;
  if (par && Math.hypot(p[0], p[1]) > .02) return { a: ang(p[0], p[1]), kind: 'axial' };
  if (d && !par) { const l = Math.hypot(d[0], d[1]), s = c[0] * d[0] + c[1] * d[1] < 0 ? -1 : 1; return { a: ang(d[0] * s / l, d[1] * s / l), kind: 'radial' }; }
  if (par || Math.hypot(c[0], c[1]) < .05) return null; return { a: ang(c[0], c[1]), kind: 'other' };
}
