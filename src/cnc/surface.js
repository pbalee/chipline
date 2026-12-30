// A megmaradt anyag sima körvonala a nyersdarab-számítás rácsából (stock.js).
// A rács csak azt mondja meg, melyik cella maradt meg; a felület pontos helyét a lapkák pályája adja: a cellahatárok pontjai a hozzájuk
// tartozó pályadarabra (finish.js: surfaceSegs) vagy a nyersdarab saját felületére kerülnek. Ami egyikhez sem tartozik, azt simítja.
import { surfaceSegs } from './finish.js';
const hyp = Math.hypot;

export function buildSurface(sim, chs, shape) {
  const { st, nr, nz, hr, hz, T: RT } = sim, h = Math.max(hr, hz), W = nr + 1, V = W * (nz + 1), REACH = 1.7 * h;
  // felületdarabok: a, b végpont (r, z) és az anyagtól kifelé mutató normális; elöl a nyersdarab négy oldala
  // az utolsó szám: 1 = nyers felület
  const N = -Infinity, S = st.loops ? st.loops.flatMap(P => P.map((a, i) => { const b = P[(i + 1) % P.length], l = hyp(b[0] - a[0], b[1] - a[1]) || 1; return [a[0], a[1], b[0], b[1], (b[1] - a[1]) / l, (a[0] - b[0]) / l, N, N, a[2] ? 0 : 1]; }))
    : [[st.R, st.z0, st.R, st.z1, 1, 0, N, N, 1], [st.Ri, st.z1, st.Ri, st.z0, -1, 0, N, N, 1], [st.Ri, st.z1, st.R, st.z1, 0, 1, N, N, 1], [st.R, st.z0, st.Ri, st.z0, 0, -1, N, N, 1]];
  const NB = S.length;   // eddig a nyersdarab felületei, innentől a most megmunkáltak
  for (const q of surfaceSegs(chs, shape)) if (Math.max(q[0], q[2]) > st.Ri - h && Math.min(q[0], q[2]) < st.R + h && Math.max(q[1], q[3]) > st.z0 - h && Math.min(q[1], q[3]) < st.z1 + h) S.push(q);
  // rekeszek a gyors kereséshez
  const B = Math.max(4 * h, (st.z1 - st.z0) / 400), bw = Math.ceil((st.R - st.Ri) / B) + 3, bh = Math.ceil((st.z1 - st.z0) / B) + 3, bins = new Map();
  const bi = r => Math.max(0, Math.min(bw - 1, Math.floor((r - st.Ri) / B) + 1)), bj = z => Math.max(0, Math.min(bh - 1, Math.floor((z - st.z0) / B) + 1));
  S.forEach((q, id) => {
    const L = hyp(q[2] - q[0], q[3] - q[1]), n = Math.max(1, Math.ceil(L / B)); let was = -1;
    for (let k = 0; k <= n; k++) { const r = q[0] + (q[2] - q[0]) * k / n, z = q[1] + (q[3] - q[1]) * k / n;
      for (let i = bi(r - REACH); i <= bi(r + REACH); i++) for (let j = bj(z - REACH); j <= bj(z + REACH); j++) { const c = j * bw + i; if (c === was) continue; was = c; let l = bins.get(c); if (!l) bins.set(c, l = []); if (l[l.length - 1] !== id) l.push(id); } }
  });
  // egy cellahatár közepe -> a felület pontja; az anyaghoz legközelebbi (legbelső) szóba jövő felület számít
  const memo = new Map();
  const snap = (key, r, z, er, ez, T) => {
    let g = memo.get(key);
    if (!g) {
      g = [];
      for (const s of bins.get(bj(z) * bw + bi(r)) || []) {
        const q = S[s], [r0, z0, r1, z1, ur, uz, t0, t1] = q; if (ur * er + uz * ez < -0.2) continue;
        const dr = r1 - r0, dz = z1 - z0, l2 = dr * dr + dz * dz; if (l2 < 1e-14) continue;
        const u = ((r - r0) * dr + (z - z0) * dz) / l2, c = Math.max(0, Math.min(1, u)), over = Math.abs(u - c) * Math.sqrt(l2), pr = r0 + dr * c, pz = z0 + dz * c;
        const off = (pr - r) * ur + (pz - z) * uz; if (off < (t0 === N && st.loops ? -0.95 : -0.4) * h || off > REACH || over > 0.7 * h) continue;
        g.push([pr, pz, s, t0 === t1 ? t0 : t0 + (t1 - t0) * c, Math.max(off, 0) + 2 * over]);
      }
      g.sort((a, b) => a[4] - b[4]); g.push([r, z, -1, N]); memo.set(key, g);
    }
    for (const c of g) if (c[3] <= T) return c;      // csak ami az adott pillanatig elkészült
    return g[g.length - 1];
  };

  // az anyag határa az adott pillanatban: zárt hurkok, az anyag a haladási irány bal oldalán (r jobbra, z felfelé)
  const next = new Int32Array(V * 2).fill(-1);
  const trace = T => {
    const used = [];
    const put = (a, b) => { const k = next[a * 2] < 0 ? a * 2 : a * 2 + 1; next[k] = b; used.push(k); };
    for (let j = 0; j < nz; j++) for (let i = 0, c = j * nr; i < nr; i++, c++) {
      if (!(RT[c] > T)) continue;
      const v = j * W + i;
      if (j === 0 || !(RT[c - nr] > T)) put(v, v + 1);
      if (i === nr - 1 || !(RT[c + 1] > T)) put(v + 1, v + 1 + W);
      if (j === nz - 1 || !(RT[c + nr] > T)) put(v + 1 + W, v + W);
      if (i === 0 || !(RT[c - 1] > T)) put(v + W, v);
    }
    const loops = [];
    for (const k0 of used) {
      if (next[k0] < 0) continue;
      const P = []; let a = k0 >> 1, k = k0; const start = a;
      for (;;) {
        const b = next[k]; next[k] = -1;
        const i = a % W, j = (a - i) / W, d = b - a;
        // a határszakasz közepe és kifelé mutató iránya
        const g = d === 1 ? snap(a * 4, st.Ri + (i + 0.5) * hr, st.z0 + j * hz, 0, -1, T) : d === W ? snap(a * 4 + 1, st.Ri + i * hr, st.z0 + (j + 0.5) * hz, 1, 0, T) : d === -1 ? snap(a * 4 + 2, st.Ri + (i - 0.5) * hr, st.z0 + j * hz, 0, 1, T) : snap(a * 4 + 3, st.Ri + i * hr, st.z0 + (j - 0.5) * hz, -1, 0, T);
        P.push(g); if (b === start) break;
        // átlósan érintkező celláknál a bal kanyar: a hurkok nem érnek össze
        const k1 = b * 2, k2 = k1 + 1; if (next[k1] < 0 && next[k2] < 0) break;
        const left = d === 1 ? W : d === W ? -1 : d === -1 ? -W : 1;
        k = next[k1] >= 0 && (next[k2] < 0 || next[k1] - b === left) ? k1 : k2; a = b;
      }
      if (P.length > 3) loops.push(P);
    }
    return loops;
  };

  const cross = (p, q) => {   // két felületdarab egyenesének metszéspontja, ha nem közel párhuzamosak
    const a = S[p], b = S[q], x = a[2] - a[0], y = a[3] - a[1], u = b[2] - b[0], v = b[3] - b[1], D = x * v - y * u; if (Math.abs(D) < 0.3 * hyp(x, y) * hyp(u, v)) return null;
    const t = ((b[0] - a[0]) * v - (b[1] - a[1]) * u) / D; return [a[0] + x * t, a[1] + y * t];
  };
  // a felülethez nem köthető rész: a lépcsők közepén átmenő egyenesek
  const smooth = (P, tol, out) => {
    const rec = (a, b) => { let m = 0, w = -1; const dx = P[b][0] - P[a][0], dy = P[b][1] - P[a][1], l = hyp(dx, dy); for (let i = a + 1; i < b; i++) { const e = l > 1e-9 ? Math.abs((P[i][0] - P[a][0]) * dy - (P[i][1] - P[a][1]) * dx) / l : hyp(P[i][0] - P[a][0], P[i][1] - P[a][1]); if (e > m) { m = e; w = i; } } if (m > tol) { rec(a, w); out.push([P[w][0], P[w][1]]); rec(w, b); } };
    out.push([P[0][0], P[0][1]]); if (P.length > 1) { rec(0, P.length - 1); out.push([P[P.length - 1][0], P[P.length - 1][1]]); }
  };
  const tidy = P => {
    let s = 0; while (s < P.length && P[s][2] === P[(s + P.length - 1) % P.length][2]) s++;
    const R = [], n = P.length;   // egy felülethez tartozó egymás utáni pontok
    for (let i = 0; i < n; i++) { const g = P[(s + i) % n], l = R[R.length - 1]; if (l && l.id === g[2]) l.p.push(g); else R.push({ id: g[2], p: [g] }); }
    const near = (x, g) => hyp(x[0] - g[0], x[1] - g[1]) < 3 * h;
    R.forEach((q, i) => { const w = R[(i + 1) % R.length], x = q.id >= 0 && w.id >= 0 && q.id !== w.id ? cross(q.id, w.id) : null; if (x && near(x, q.p[q.p.length - 1]) && near(x, w.p[0])) q.x1 = w.x0 = x; });
    const o = [], push = (p, f, w) => { const l = o[o.length - 1]; if (!l || hyp(l[0] - p[0], l[1] - p[1]) > 1e-4) o.push([p[0], p[1], f, w]); else { l[2] = f; l[3] = w; } };   // f: az innen induló szakasz nyers; w: ez a program munkálta meg
    let was = 0; for (const q of R) if (q.id >= 0) { was = q.id >= NB ? 1 : 0; break; }
    for (const q of R) {
      if (q.id >= 0) { const a = q.p[0], b = q.p[q.p.length - 1], f = S[q.id][8] ? 1 : 0; was = q.id >= NB ? 1 : 0; push(q.x0 || a, f, was); push(q.x1 || b, f, was); }
      else { const t = []; smooth(q.p, 0.75 * h, t); t.forEach(p => push(p, 0, was)); }
    }
    if (o.length > 1 && hyp(o[0][0] - o[o.length - 1][0], o[0][1] - o[o.length - 1][1]) < 1e-4) o.pop();
    return o;
  };
  let lt = null, last = null;
  return { outline(T) { if (lt !== T) { lt = T; last = trace(T).map(tidy).filter(o => o.length > 2); } return last; } };
}
