// Kész kontúr: a programozott út a lapka alakjával együtt, fogásonként; nem anyagleválasztás, más fogás nem vesz el belőle. Minden előtoló szakasznál a lapka körvonalának az anyag felé eső
// érintőpontja rajzolja a felületet (a lapka alakja és a bemérési pont szerint); csak a fogás saját hurkai (belső sarkok) maradnak ki.
// Síkbeli koordináta: [z, r]. Gyorsjárat, nagyoló és menetvágó ciklus, lapka nélküli szerszám és fúró nem számít.
const EPS = 0.01, TOL = 0.002;
const hyp = Math.hypot;

// a szakasz pontjai: G41/G42-nél az eltolt pálya, ívnél 2 ezred húrhibával
function ptsOf(sg) {
  if (sg.co) return sg.co.map(([r, z]) => [z, r]);
  if (sg.type !== 'arc') return [[sg.from.z, sg.from.r], [sg.to.z, sg.to.r]];
  const st = 2 * Math.acos(Math.max(0.9, 1 - TOL / Math.max(sg.rad, TOL * 2))), n = Math.max(2, Math.min(400, Math.ceil(Math.abs(sg.sweep) / st)));
  const P = Array.from({ length: n + 1 }, (_, i) => { const a = sg.a0 + sg.sweep * i / n; return [sg.c.z + sg.rad * Math.sin(a), sg.c.r + sg.rad * Math.cos(a)]; });
  P[0] = [sg.from.z, sg.from.r]; P[n] = [sg.to.z, sg.to.r]; return P;
}
// a lapka domború burka, óramutatóval ellentétesen, élnormálisokkal
function tool(poly) {
  const p = poly.map(([dr, dz]) => [dz, dr]).sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = A => { const h = []; for (const q of A) { while (h.length > 1 && (h[h.length - 1][0] - h[h.length - 2][0]) * (q[1] - h[h.length - 2][1]) - (h[h.length - 1][1] - h[h.length - 2][1]) * (q[0] - h[h.length - 2][0]) <= 1e-12) h.pop(); h.push(q); } h.pop(); return h; };
  const H = [...half(p), ...half([...p].reverse())], N = H.map((a, i) => { const b = H[(i + 1) % H.length], l = hyp(b[0] - a[0], b[1] - a[1]); return [(b[1] - a[1]) / l, (a[0] - b[0]) / l]; });
  // a test iránya a csúcssugár középpontjától; a penge vége nem érintkezhet, csak az éle
  const F = poly.front ? poly.front.map(([dr, dz]) => [dz, dr]) : H, ax = poly.axis && [poly.axis[1], poly.axis[0]];
  const c = ax || H.reduce((s, q) => [s[0] + q[0] / H.length, s[1] + q[1] / H.length], [0, 0]), l = hyp(...c) || 1;
  if (poly.front) { const f = tool(poly.front); return { ...f, F, body: [c[0] / l, c[1] / l] }; }   // a penge szára nem törli a kontúrt, csak az orra
  // rajzolt, alakos lapka: a teljes körvonal élei a kifelé mutató normálissal (a homorú részek miatt)
  let edges = null, parts = null; if (poly.form) { parts = convexParts(poly.map(([dr, dz]) => [dz, dr])).map(A => tool(A.map(([z, r]) => [r, z]))); const q = poly.map(([dr, dz]) => [dz, dr]), s = Math.sign(q.reduce((m, a, i) => { const b = q[(i + 1) % q.length]; return m + a[0] * b[1] - b[0] * a[1]; }, 0)) || 1; edges = q.map((a, i) => { const b = q[(i + 1) % q.length], l = hyp(b[0] - a[0], b[1] - a[1]); return l > 1e-9 ? [a, b, [(b[1] - a[1]) / l * s, (a[0] - b[0]) / l * s]] : null; }).filter(Boolean); }
  return { edges, parts, H, F, N, off: H.map((q, i) => q[0] * N[i][0] + q[1] * N[i][1]), body: [c[0] / l, c[1] / l], box: [Math.min(...H.map(q => q[0])), Math.max(...H.map(q => q[0])), Math.min(...H.map(q => q[1])), Math.max(...H.map(q => q[1]))] };
}
// homorú sokszög domború darabokra: levágott háromszögek, amiket összevon, ahol lehet (az elhúzott lapka vizsgálatához)
const turnOf = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
function convexParts(q) {
  let P = q.map(p => [...p]), T = [], guard = 0; if (P.reduce((s, a, i) => { const b = P[(i + 1) % P.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) < 0) P.reverse();
  while (P.length > 3 && guard++ < 2000) {
    const n = P.length; let hit = -1, flat = -1;
    for (let i = 0; i < n && hit < 0; i++) { const a = P[(i + n - 1) % n], b = P[i], c = P[(i + 1) % n], o = turnOf(a, b, c); if (Math.abs(o) < 1e-10) { flat = i; break; } if (o < 0) continue; if (!P.some(p => p !== a && p !== b && p !== c && turnOf(a, b, p) > 1e-12 && turnOf(b, c, p) > 1e-12 && turnOf(c, a, p) > 1e-12)) hit = i; }
    if (flat >= 0) { P.splice(flat, 1); continue; } if (hit < 0) break; T.push([P[(hit + n - 1) % n], P[hit], P[(hit + 1) % n]]); P.splice(hit, 1);
  }
  if (P.length === 3) T.push(P);
  const convex = A => A.every((a, i) => turnOf(a, A[(i + 1) % A.length], A[(i + 2) % A.length]) > -1e-10);
  for (let again = true; again;) {
    again = false;
    for (let i = 0; i < T.length && !again; i++) for (let j = i + 1; j < T.length && !again; j++) for (let u = 0; u < T[i].length && !again; u++) {
      const A = T[i], B = T[j], a = A[u], b = A[(u + 1) % A.length], v = B.findIndex((p, k) => p === b && B[(k + 1) % B.length] === a); if (v < 0) continue;
      const M = [...A.slice(u + 1), ...A.slice(0, u + 1), ...Array.from({ length: B.length - 2 }, (_, k) => B[(v + 2 + k) % B.length])]; if (convex(M)) { T[i] = M; T.splice(j, 1); again = true; }
    }
  } return T;
}
const support = (t, n) => { let b = 0, v = -Infinity; t.F.forEach((q, i) => { const d = q[0] * n[0] + q[1] * n[1]; if (d > v + 1e-9) { v = d; b = i; } }); return b; };

/**
 * chs: [{ side, trace }], shape(side, e) -> lapka körvonala [[dr, dz], …] | null
 * -> { L: [[[r, z], …], …], R: […], missing: [szerszámok lapka nélkül] }
 */
export function finishContour(chs, shape) { return passes(chs, shape, false); }
// a nyersdarab rajzához: minden előtolásos mozgás felülete (nagyolás, fúró és lapka nélküli szerszám is), anyagtól kifelé mutató normálissal és azzal, mikor ér oda a szerszám: [r0, z0, r1, z1, nr, nz, t0, t1]
export function surfaceSegs(chs, shape) { return passes(chs, shape, true); }
const POINT = { F: [[0, 0]], N: [], body: [0, 0], box: [0, 0, 0, 0], point: true };
function passes(chs, shape, all) {
  const tools = new Map(), sweeps = [], raw = [], missing = new Set(); let ch = 0;
  // a lapka álló helyzetben a két normális között ezt az ívet hagyja
  const corner = (side, X, t, n0, n1, tm) => {
    if (t.edges) return;   // az alakos lapka a saját élét hagyja ott, lásd lent
    const a0 = Math.atan2(n0[1], n0[0]); let da = Math.atan2(n1[1], n1[0]) - a0; da = Math.atan2(Math.sin(da), Math.cos(da));
    const m = Math.max(1, Math.ceil(Math.abs(da) / (Math.PI / 60))); if (Math.abs(da) > 2.9) return;
    let p = null;
    for (let i = 0; i <= m; i++) {
      const w = [Math.cos(a0 + da * i / m), Math.sin(a0 + da * i / m)], h = t.F[support(t, w)], c = [X[0] + h[0], X[1] + h[1]], l = p ? hyp(c[0] - p[0], c[1] - p[1]) : 0;
      if (l > 1e-9) { const e = [(c[1] - p[1]) / l, (p[0] - c[0]) / l], f = e[0] * w[0] + e[1] * w[1] < 0 ? -1 : 1; raw.push({ side, ch, a: p, b: c, n: [e[0] * f, e[1] * f], t0: tm, t1: tm }); }
      p = c;
    }
  };
  for (const { side, trace, t0: starts } of chs) {
    let chain = [], clock = 0;
    const flush = () => {
      // az anyag oldala: a lapka testével ellentétes normális; irányfordulóig a pálya végig ugyanazon az oldalán van, ezt a hosszabb rész dönti el
      for (let i = 0; i < chain.length;) {
        let j = i, v = 0;
        do { const q = chain[j], k = -(q.n[0] * q.t.body[0] + q.n[1] * q.t.body[1]); if (Math.abs(k) > 0.34) v += k * hyp(q.b[0] - q.a[0], q.b[1] - q.a[1]); j++; } while (j < chain.length && chain[j].d[0] * chain[j - 1].d[0] + chain[j].d[1] * chain[j - 1].d[1] > -0.985);
        for (; i < j; i++) chain[i].s = Math.sign(v);
      }
      let last = null;
      chain.forEach((q, i) => {   // ahol az alakos lapka megfordul vagy megáll, ott az egész élét otthagyja
        const x = chain[i + 1]; if (!q.t.edges || x && x.t === q.t && x.d[0] * q.d[0] + x.d[1] * q.d[1] > .98) return;
        for (const [a, b, n] of q.t.edges) if (n[0] * q.t.body[0] + n[1] * q.t.body[1] < 0.2) raw.push({ side, ch, a: [q.b[0] + a[0], q.b[1] + a[1]], b: [q.b[0] + b[0], q.b[1] + b[1]], n, t0: q.t1, t1: q.t1 });
      });
      for (const q of chain) {
        const ss = q.s ? [q.s] : [1, -1];        // magában álló beszúrásnál mindkét fal
        for (const s of ss) {
          const n = [q.n[0] * s, q.n[1] * s], v = q.t.F[support(q.t, n)];
          if (last && last.s === s && last.t === q.t && hyp(last.b[0] - q.a[0], last.b[1] - q.a[1]) < 1e-6) {
            // irányváltásnál a lapka csúcsa a sarokban áll: a két érintőpont közötti ív a lapkáé
            corner(side, q.a, q.t, last.n, n, q.t0);
          }
          raw.push({ side, ch, a: [q.a[0] + v[0], q.a[1] + v[1]], b: [q.b[0] + v[0], q.b[1] + v[1]], n, t0: q.t0, t1: q.t1 });
          last = ss.length === 1 ? { ...q, s, n } : null;
        }
        if (ss.length === 2 && q.d[0] * q.t.body[0] + q.d[1] * q.t.body[1] < -0.3) { corner(side, q.b, q.t, q.n, q.d, q.t1); corner(side, q.b, q.t, q.d, [-q.n[0], -q.n[1]], q.t1); }   // a beszúrás feneke
      }
      chain = []; ch++;
    };
    for (let ei = 0; ei < trace.length; ei++) {
      const e = trace[ei], begin = starts ? starts[ei] : clock; clock += e.dur || 0; if (!e.segs.length) continue;
      if (e.rough && !all) { flush(); continue; }                  // nagyolás, menetvágás
      const poly = shape(side, e); let t = null;
      if (poly && poly.drill && !all) { flush(); continue; }
      if (poly) { if (!tools.has(poly)) tools.set(poly, tool(poly)); t = tools.get(poly); } else if (all) t = POINT;
      let tm = begin + Math.max(0, (e.dur || 0) - e.segs.reduce((m, q) => m + (q.dur || 0), 0));
      for (const sg of e.segs) {
        const ta = tm, dur = sg.dur || 0; tm += dur;
        if (sg.type === 'rapid' || sg.type === 'ref') { flush(); continue; }
        if (!t) { flush(); if (e.tool) missing.add(e.tool); continue; }
        if (chain.length && chain[chain.length - 1].t !== t) flush();
        const P = ptsOf(sg);
        for (let i = 0; i + 1 < P.length; i++) {
          const a = P[i], b = P[i + 1], l = hyp(b[0] - a[0], b[1] - a[1]); if (l < 1e-7) continue;
          const d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
          chain.push({ a, b, d, n: [-d[1], d[0]], t, t0: ta + dur * i / (P.length - 1), t1: ta + dur * (i + 1) / (P.length - 1) });
          if (!t.point) for (const k of t.parts || [t]) sweeps.push({ ch, a, b, t: k, x0: Math.min(a[0], b[0]) + k.box[0], x1: Math.max(a[0], b[0]) + k.box[1], y0: Math.min(a[1], b[1]) + k.box[2], y1: Math.max(a[1], b[1]) + k.box[3] });
        }
      }
    }
    flush();
  }
  const seg = q => [q.a[1], q.a[0], q.b[1], q.b[0], -q.n[1], -q.n[0], q.t0, q.t1];
  if (all && (!sweeps.length || raw.length > 60000)) return raw.map(seg);
  // rács a gyors kereséshez
  if (!raw.length) return { L: [], R: [], missing: [...missing] };
  const X0 = sweeps.reduce((m, s) => Math.min(m, s.x0), Infinity), X1 = sweeps.reduce((m, s) => Math.max(m, s.x1), -Infinity), Y0 = sweeps.reduce((m, s) => Math.min(m, s.y0), Infinity), Y1 = sweeps.reduce((m, s) => Math.max(m, s.y1), -Infinity);
  const G = 90, gx = (X1 - X0) / G || 1, gy = (Y1 - Y0) / G || 1, cell = Array.from({ length: G * G }, () => []), ix = (v, o, g) => Math.max(0, Math.min(G - 1, Math.floor((v - o) / g)));
  for (const s of sweeps) for (let i = ix(s.x0, X0, gx); i <= ix(s.x1, X0, gx); i++) for (let j = ix(s.y0, Y0, gy); j <= ix(s.y1, Y0, gy); j++) cell[i * G + j].push(s);
  // a pont a szakasz mentén elhúzott lapkán belül van-e: a pont relatív útja metszi-e a domború sokszöget
  const inside = (x, y, s) => {
    if (x < s.x0 || x > s.x1 || y < s.y0 || y > s.y1) return false;
    const px = x - s.a[0], py = y - s.a[1], dx = s.a[0] - s.b[0], dy = s.a[1] - s.b[1], { N, off } = s.t; let lo = 0, hi = 1;
    for (let i = 0; i < N.length; i++) { const k = N[i][0] * dx + N[i][1] * dy, c = off[i] - 1e-4 - (N[i][0] * px + N[i][1] * py); if (Math.abs(k) < 1e-12) { if (c < 0) return false; } else if (k > 0) hi = Math.min(hi, c / k); else lo = Math.max(lo, c / k); if (lo > hi) return false; }
    return true;
  };
  const gone = (q, u) => { const x = q.a[0] + (q.b[0] - q.a[0]) * u + q.n[0] * EPS, y = q.a[1] + (q.b[1] - q.a[1]) * u + q.n[1] * EPS; for (const s of cell[ix(x, X0, gx) * G + ix(y, Y0, gy)]) if (s.ch === q.ch && inside(x, y, s)) return true; return false; };
  const out = { L: [], R: [], missing: [...missing] }, list = [];
  const add = (side, a, b, q, u, v) => { if (all) { list.push(seg({ a, b, n: q.n, t0: q.t0 + (q.t1 - q.t0) * u, t1: q.t0 + (q.t1 - q.t0) * v })); return; } const A = out[side], l = A[A.length - 1], e = l && l[l.length - 1]; if (e && hyp(e[1] - a[0], e[0] - a[1]) < 0.06) l.push([b[1], b[0]]); else A.push([[a[1], a[0]], [b[1], b[0]]]); };
  for (const q of raw) {
    const L = hyp(q.b[0] - q.a[0], q.b[1] - q.a[1]), n = Math.max(1, Math.min(400, Math.ceil(L / 0.4))), at = u => [q.a[0] + (q.b[0] - q.a[0]) * u, q.a[1] + (q.b[1] - q.a[1]) * u];
    let on = !gone(q, 0), s = 0;
    const edge = (u, v) => { const g = gone(q, u); for (let i = 0; i < 12; i++) { const m = (u + v) / 2; if (gone(q, m) === g) u = m; else v = m; } return (u + v) / 2; };
    for (let i = 1; i <= n; i++) { const u = i / n, k = !gone(q, u); if (k !== on) { const c = edge((i - 1) / n, u); if (on) { if (c > s + 1e-9) add(q.side, at(s), at(c), q, s, c); } else s = c; on = k; } }
    if (on && s < 1) add(q.side, at(s), at(1), q, s, 1);
  }
  return all ? list : out;
}
