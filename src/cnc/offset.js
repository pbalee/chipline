// Kontúr offsetje síkban: minden elem a rá merőleges irányban ugyanannyival tolódik el, az ívek sugara változik.
// Elem: { a: [u, v], b: [u, v] } egyenes, vagy { a, b, c: [u, v], r, sw } ív (sw: előjeles szög, u-tól v felé pozitív).
// k > 0: a haladási irány bal oldalára. A külső sarok éles marad; ha ott nem metszik egymást, |k| sugarú ív köti össze őket.
// A belső sarokban eltűnő elem kimarad, a szomszédai érnek össze. Az eredmény minden pontja legalább |k| távolságra van az eredetitől.
const T = 1e-7, TAU = 2 * Math.PI, sub = (p, q) => [p[0] - q[0], p[1] - q[1]], len = p => Math.hypot(p[0], p[1]), dot = (p, q) => p[0] * q[0] + p[1] * q[1], crs = (p, q) => p[0] * q[1] - p[1] * q[0], dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
const unit = p => { const l = len(p) || 1; return [p[0] / l, p[1] / l]; }, left = t => [-t[1], t[0]], ext = (p, n, k) => [p[0] + n[0] * k, p[1] + n[1] * k];
export const isClosed = E => E.length > 0 && dist(E[0].a, E[E.length - 1].b) < 1e-4;
// érintő irány az elem elején (0) vagy végén (1)
export function dirAt(e, end) { if (!e.c) return unit(sub(e.b, e.a)); const p = sub(end ? e.b : e.a, e.c), s = Math.sign(e.sw); return unit([-p[1] * s, p[0] * s]); }
const prim = (e, k) => e.c ? { e, c: e.c, r: e.r - k * Math.sign(e.sw) } : { e, p: ext(e.a, left(dirAt(e)), k), t: dirAt(e) };

// végtelen egyenesek és teljes körök metszéspontjai
export function meet(A, B) {
  if (A.t && B.t) { const D = crs(A.t, B.t); if (Math.abs(D) < 1e-9) return []; return [ext(A.p, A.t, crs(sub(B.p, A.p), B.t) / D)]; }
  if (A.t || B.t) { const L = A.t ? A : B, C = A.t ? B : A, w = sub(C.c, L.p), h = dot(w, L.t), d2 = Math.max(0, dot(w, w) - h * h), q = C.r * C.r - d2; if (q < -1e-6 * (1 + C.r)) return []; const s = Math.sqrt(Math.max(0, q)); return [ext(L.p, L.t, h - s), ext(L.p, L.t, h + s)]; }
  const w = sub(B.c, A.c), D = len(w); if (D < 1e-9) return []; const a = (A.r * A.r - B.r * B.r + D * D) / 2 / D, q = A.r * A.r - a * a; if (q < -1e-6 * (1 + A.r)) return []; const t = [w[0] / D, w[1] / D], m = ext(A.c, t, a), s = Math.sqrt(Math.max(0, q)); return [ext(m, left(t), s), ext(m, left(t), -s)];
}
const best = (L, p) => L.reduce((m, q) => (!m || dist(q, p) < dist(m, p) ? q : m), null);

const segDist = (p, e) => {
  if (!e.c) { const d = sub(e.b, e.a), L = dot(d, d), u = L ? Math.max(0, Math.min(1, dot(sub(p, e.a), d) / L)) : 0; return dist(p, ext(e.a, d, u)); }
  const w = sub(p, e.c), s = Math.sign(e.sw), a0 = Math.atan2(e.a[1] - e.c[1], e.a[0] - e.c[0]); let t = (Math.atan2(w[1], w[0]) - a0) * s; t = ((t % TAU) + TAU) % TAU; return t <= Math.abs(e.sw) + 1e-9 ? Math.abs(len(w) - e.r) : Math.min(dist(p, e.a), dist(p, e.b));
};
export const sample = (e, n = 0) => { const N = n || (e.c ? Math.max(4, Math.ceil(Math.abs(e.sw) / .15)) : 8), P = [], a0 = e.c && Math.atan2(e.a[1] - e.c[1], e.a[0] - e.c[0]); for (let i = 0; i <= N; i++) { const t = i / N; P.push(i === 0 ? e.a : i === N ? e.b : e.c ? [e.c[0] + e.r * Math.cos(a0 + e.sw * t), e.c[1] + e.r * Math.sin(a0 + e.sw * t)] : [e.a[0] + (e.b[0] - e.a[0]) * t, e.a[1] + (e.b[1] - e.a[1]) * t]); } return P; };

export const EDGE = 'A kijelölt szakasz szélső eleme eltűnne. Jelölj ki hosszabb szakaszt, vagy adj meg kisebb távolságot.';
const TOO = 'Ekkora offsetnél a kontúr összeérne vagy eltűnne.';
/** ends: { a: prim | null, b: prim | null }: nyitott kontúrnál a szomszéd elem egyenese / köre, amelyikig az első és az utolsó elem tart
 *  -> { error } | { els: [{ i, a, b, c, r, sw }], caps: [{ after: i, a, b, c, r, sw }], gone: [i], closed } */
export function offsetEls(E, k, ends = {}) {
  const closed = isClosed(E), n = E.length; if (!n || !k) return { error: 'Nullánál nagyobb távolságot adj meg.' };
  if (n === 1 && E[0].c && closed) { const P = prim(E[0], k); if (P.r < .001) return { error: TOO }; const a = ext(E[0].c, unit(sub(E[0].a, E[0].c)), P.r); return { els: [{ i: 0, a, b: [...a], c: E[0].c, r: P.r, sw: E[0].sw }], caps: [], gone: [], closed }; }
  let A = E.map((e, i) => ({ i, ...prim(e, k) })); const gone = [];
  for (const q of [...A]) if (q.c && q.r < 1e-4) { gone.push(q.i); A = A.filter(x => x !== q); }
  for (let guard = 0; guard <= n; guard++) {
    if (A.length < (closed ? 2 : 1)) return { error: TOO };
    if (!closed && (A[0].i !== 0 || A[A.length - 1].i !== n - 1)) return { error: EDGE };
    const m = A.length, J = [], caps = []; let fail = -1;
    for (let j = 0; j < (closed ? m : m - 1); j++) {
      const P = A[j], Q = A[(j + 1) % m], adj = (P.i + 1) % n === Q.i;
      if (adj) {
        const V = P.e.b, t1 = dirAt(P.e, 1), t2 = dirAt(Q.e, 0), n1 = left(t1), n2 = left(t2), x = crs(t1, t2), co = dot(t1, t2);
        if (Math.abs(x) < 2e-3 && co > 0) { J[j] = [ext(V, n1, k), null]; const e2 = best(meet(P, Q), J[j][0]); if (e2 && dist(e2, J[j][0]) < Math.abs(k) * .05) J[j][0] = e2; continue; }
        const outer = x * k < 0 || co < -.99999, q = co > -.999 ? ext(V, [n1[0] + n2[0], n1[1] + n2[1]], k / (1 + co)) : null, c = q && best(meet(P, Q), q);
        if (c && (!outer || dist(c, V) < 3.1 * Math.abs(k))) { J[j] = [c, null]; continue; }
        if (outer) { const a = ext(V, n1, k), b = ext(V, n2, k); let sw = Math.atan2(crs(sub(a, V), sub(b, V)), dot(sub(a, V), sub(b, V))); if (Math.abs(Math.abs(sw) - Math.PI) < 1e-6) sw = -Math.sign(k) * Math.PI; J[j] = [a, b]; caps.push({ after: P.i, a, b, c: V, r: Math.abs(k), sw }); continue; }
        fail = P.e.c && P.r < (Q.r ?? Infinity) ? j : Q.e.c ? (j + 1) % m : j; break;
      }
      // a köztük lévő elemek eltűntek: a legközelebbi metszéspont
      const mid = []; for (let i = (P.i + 1) % n; i !== Q.i; i = (i + 1) % n) mid.push(...sample(E[i], 4)); const g = [mid.reduce((s, p) => s + p[0], 0) / mid.length, mid.reduce((s, p) => s + p[1], 0) / mid.length], c = best(meet(P, Q), g); if (!c) { fail = j; break; } J[j] = [c, null];
    }
    if (fail >= 0) { gone.push(A[fail].i); A.splice(fail, 1); continue; }
    // új kezdő- és végpontok; a visszafelé fordult elem kimarad
    let bad = null; const els = A.map((P, j) => {
      const jp = J[closed ? (j + m - 1) % m : j - 1], jn = J[j], own = (end, nb) => { const p = ext(end ? P.e.b : P.e.a, left(dirAt(P.e, end)), k), c = nb && best(meet(P, nb), p); return c || p; };
      const a = jp ? jp[1] || jp[0] : own(0, ends.a), b = jn ? jn[0] : own(1, ends.b);
      if (!P.e.c) { const L0 = dist(P.e.a, P.e.b), l = dot(sub(b, a), P.t); if (l < 1e-5 && (!bad || l / L0 < bad.w)) bad = { j, w: l / L0 }; return { i: P.i, a, b }; }
      const s = Math.sign(P.e.sw), a0 = Math.atan2(a[1] - P.c[1], a[0] - P.c[0]), a1 = Math.atan2(b[1] - P.c[1], b[0] - P.c[0]); let sw = (((a1 - a0) * s) % TAU + TAU) % TAU; const o = Math.abs(P.e.sw); if (sw < 1e-7 && o > Math.PI) sw = TAU;
      if (sw - o > Math.PI || sw * P.r < 1e-5) { const w = (sw - o > Math.PI ? sw - TAU : 0) / o; if (!bad || w < bad.w) bad = { j, w }; } return { i: P.i, a, b, c: P.c, r: P.r, sw: sw * s };
    });
    if (bad) { gone.push(A[bad.j].i); A.splice(bad.j, 1); continue; }
    for (const e of [...els, ...caps]) for (const p of sample(e, 0)) for (const o of E) if (segDist(p, o) < Math.abs(k) - .002 - Math.abs(k) * 1e-4) return { error: TOO };
    return { els, caps, gone: gone.sort((x, y) => x - y), closed };
  }
  return { error: TOO };
}
// a legnagyobb távolság, ami ezen az oldalon még elfér (0, ha semmi)
export function maxOffset(E, k, ends) { let lo = 0, hi = Math.abs(k); const s = Math.sign(k); for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (offsetEls(E, s * m, ends).error) hi = m; else lo = m; } return Math.floor(lo * 100) / 100; }
// zárt kontúr körüljárása: > 0, ha a bal oldala a belseje
export function areaOf(E) { let s = 0; for (const e of E) { const P = sample(e, e.c ? 24 : 1); for (let i = 1; i < P.length; i++) s += crs(P[i - 1], P[i]); } return s / 2; }
