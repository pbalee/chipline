// Domborzat: magasságkép fényképből vagy STL testből, belőle soronként haladó marópálya; és a sűrű pályák anyagleválasztása magasságmezővel.
import { toolProfile } from './millstock.js';
const hyp = Math.hypot, r3 = v => Math.round(v * 1000) / 1000 + 0;

// a szerszám alsó pontja fölött milyen magasan éri el a d sugarat
export function rise(prof) {
  return d => { if (d <= prof[0][1]) return 0; for (let i = 1; i < prof.length; i++) { const [h0, a] = prof[i - 1], [h1, b] = prof[i]; if (b >= d && b > a) return h0 + (h1 - h0) * Math.max(0, d - a) / (b - a); } return Infinity; };
}
export const reach = (prof, h) => { let r = prof[0][1]; for (let i = 1; i < prof.length; i++) { const [h0, a] = prof[i - 1], [h1, b] = prof[i]; if (h0 > h) break; r = Math.max(r, h1 > h && h1 > h0 ? a + (b - a) * (h - h0) / (h1 - h0) : b); } return r; };

// ---- magasságmező: a sűrű, függőleges tengelyű pálya nyoma egy rácson ----
// R: [{ t0, t1, p: [[x, y, z], …], k }] időrendben, P: szerszámprofilok, box: a darab doboza
export class Field {
  constructor(R, P, box) {
    this.R = R; this.P = P; this.top = box[5]; let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; const lo = P.map(() => Infinity); for (const s of R) for (const p of s.p) if (p[2] < lo[s.k]) lo[s.k] = p[2];
    this.r = P.map((q, i) => Math.max(.02, reach(q, Math.max(0, this.top - lo[i])))); for (const s of R) for (const p of s.p) { if (p[2] >= this.top) continue; const r = this.r[s.k]; x0 = Math.min(x0, p[0] - r); x1 = Math.max(x1, p[0] + r); y0 = Math.min(y0, p[1] - r); y1 = Math.max(y1, p[1] + r); }
    x0 = Math.max(x0, box[0]); x1 = Math.min(x1, box[1]); y0 = Math.max(y0, box[2]); y1 = Math.min(y1, box[3]); this.ok = x1 > x0 && y1 > y0; if (!this.ok) return;
    const c = this.c = Math.max(Math.max(x1 - x0, y1 - y0) / 1000, Math.min(...this.r) / 14, .008); this.x0 = x0 - 2 * c; this.y0 = y0 - 2 * c; this.nx = Math.ceil((x1 - x0) / c) + 4; this.ny = Math.ceil((y1 - y0) / c) + 4; this.lo = Math.min(...lo);
    this.T = P.map((q, i) => { const f = rise(q), n = 512, r = this.r[i]; return Float32Array.from({ length: n + 2 }, (_, j) => Math.min(1e6, f(Math.sqrt(Math.min(n, j) / n) * r))); });   // sugárnégyzet szerint
    this.H = new Float32Array(this.nx * this.ny).fill(this.top); this.i = 0; this.u = 0; this.snaps = []; this.rev = 0; this.full = this.R.length;
  }
  stamp(x, y, z, k) {
    if (z >= this.top) return; const { c, nx, ny, H } = this, r = this.r[k], T = this.T[k], q = (x - this.x0) / c - .5, w = (y - this.y0) / c - .5, m = r / c, a = Math.max(0, Math.ceil(q - m)), b = Math.min(nx - 1, Math.floor(q + m)), d = Math.max(0, Math.ceil(w - m)), e = Math.min(ny - 1, Math.floor(w + m)), f = 512 / (m * m);
    for (let j = d; j <= e; j++) { const v = (j - w) * (j - w), o = j * nx; for (let i = a; i <= b; i++) { const s = ((i - q) * (i - q) + v) * f; if (s > 512) continue; const n = s | 0, h = z + T[n] + (T[n + 1] - T[n]) * (s - n); if (h < H[o + i]) H[o + i] = h; } }
  }
  run(s, u0, u1) { const p = s.p, n = p.length - 1; for (let i = 0; i < n; i++) { const a = Math.max(0, u0 * n - i), b = Math.min(1, u1 * n - i); if (b < a || b <= 0 || a >= 1) continue; const A = p[i], B = p[i + 1], l = hyp(B[0] - A[0], B[1] - A[1]), m = Math.max(1, Math.ceil(l / this.c)); for (let j = a > 0 ? Math.floor(a * m + 1e-9) + 1 : 0; j <= b * m + 1e-9; j++) { const t = j / m; this.stamp(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t, s.k); } } }
  // a mező a T pillanatban: előre haladva csak az újat számolja, visszafelé a legközelebbi mentett állapotból
  at(T) {
    const R = this.R; let n = this.i; const back = n > 0 && (R[n - 1].t1 > T || this.u > 0 && R[n] && R[n].t0 + (R[n].t1 - R[n].t0) * this.u > T);
    if (back) { let s = null; for (const q of this.snaps) if (q.i === 0 || R[q.i - 1].t1 <= T) s = q; if (s) this.H.set(s.H); else this.H.fill(this.top); this.i = s ? s.i : 0; this.u = 0; this.rev++; }
    const every = Math.max(2000, Math.ceil(R.length / 5)); while (this.i < R.length && R[this.i].t0 <= T) { const s = R[this.i], u = s.t1 <= T || s.t1 <= s.t0 ? 1 : (T - s.t0) / (s.t1 - s.t0); if (u > this.u) { this.run(s, this.u, u); this.rev++; } if (u < 1) { this.u = u; break; } this.u = 0; this.i++; if (this.i % every === 0 && !this.snaps.some(q => q.i === this.i)) this.snaps.push({ i: this.i, H: this.H.slice() }); }
    return this;
  }
  removed(p, g = 0) { const i = Math.floor((p[0] - this.x0) / this.c), j = Math.floor((p[1] - this.y0) / this.c); return i >= 0 && j >= 0 && i < this.nx && j < this.ny && p[2] > this.H[j * this.nx + i] - g; }
}

// ---- STL ----
export function parseStl(buf) {
  const D = new DataView(buf), n = buf.byteLength >= 84 ? D.getUint32(80, true) : 0; let V;
  if (n > 0 && buf.byteLength >= 84 + n * 50 && buf.byteLength < 84 + n * 50 + 1000) { V = new Float32Array(n * 9); for (let i = 0; i < n; i++) for (let j = 0; j < 9; j++) V[i * 9 + j] = D.getFloat32(84 + i * 50 + 12 + j * 4, true); }
  else { const t = new TextDecoder().decode(buf), L = []; if (!/^\s*solid/i.test(t)) throw new Error('Ez nem STL fájl.'); for (const m of t.matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)) L.push(+m[1], +m[2], +m[3]); V = Float32Array.from(L.slice(0, Math.floor(L.length / 9) * 9)); }
  if (!V.length || V.some(v => !Number.isFinite(v))) throw new Error('Ebben az STL fájlban nincs használható test.'); const B = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity]; for (let i = 0; i < V.length; i++) { const k = i % 3; if (V[i] < B[2 * k]) B[2 * k] = V[i]; if (V[i] > B[2 * k + 1]) B[2 * k + 1] = V[i]; } return { V, B };
}
// felülnézeti magasságkép: 0 (alul vagy üres) … 1 (legfelül), sorok fentről lefelé, mint egy képnél
export function stlMap({ V, B }, max = 900) {
  const W = B[1] - B[0], Hh = B[3] - B[2], dz = B[5] - B[4]; if (!(W > 0 && Hh > 0 && dz > 0)) throw new Error('Az STL test felülnézetben lapos vagy üres.'); const k = max / Math.max(W, Hh), w = Math.max(2, Math.round(W * k)), h = Math.max(2, Math.round(Hh * k)), g = new Float32Array(w * h), kx = w / W, ky = h / Hh;
  for (let i = 0; i < V.length; i += 9) {
    const X = [0, 3, 6].map(j => (V[i + j] - B[0]) * kx - .5), Y = [1, 4, 7].map(j => (B[3] - V[i + j]) * ky - .5), Z = [2, 5, 8].map(j => (V[i + j] - B[4]) / dz), D = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]); if (Math.abs(D) < 1e-9) continue;
    const a = Math.max(0, Math.ceil(Math.min(...X) - 1e-6)), b = Math.min(w - 1, Math.floor(Math.max(...X) + 1e-6)), c = Math.max(0, Math.ceil(Math.min(...Y) - 1e-6)), d = Math.min(h - 1, Math.floor(Math.max(...Y) + 1e-6));
    for (let y = c; y <= d; y++) for (let x = a; x <= b; x++) { const u = ((x - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (y - Y[0])) / D, v = ((X[1] - X[0]) * (y - Y[0]) - (x - X[0]) * (Y[1] - Y[0])) / D; if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue; const z = Z[0] + u * (Z[1] - Z[0]) + v * (Z[2] - Z[0]), o = y * w + x; if (z > g[o]) g[o] = z; }
  } return { g, w, h, W, H: Hh, dz };
}

// ---- mélységkép ----
// q: { g (0…1, világos vagy magas = 1), w, h }, M: kép -> mm leképezés, o: { mode, depth, gamma, neg, smooth, mask, pitch }
// -> { d (mélység mm-ben, mínusz: a képen kívül), nx, ny, x0, y0, c }
export function depthMap(q, M, o) {
  const at = (x, y) => [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]], C = [at(0, 0), at(q.w, 0), at(q.w, q.h), at(0, q.h)], x0 = Math.min(...C.map(p => p[0])), x1 = Math.max(...C.map(p => p[0])), y0 = Math.min(...C.map(p => p[1])), y1 = Math.max(...C.map(p => p[1])), D = M[0] * M[3] - M[1] * M[2], mm = Math.sqrt(Math.abs(D)), c = Math.max(o.pitch / 2, Math.max(x1 - x0, y1 - y0) / 900, .01), nx = Math.max(2, Math.ceil((x1 - x0) / c)), ny = Math.max(2, Math.ceil((y1 - y0) / c));
  // simítás a kért mm-re, de legalább a rács sűrűségére
  let g = q.g; const r = Math.round(Math.max(o.smooth || 0, c / 2) / mm / 1.5); if (r > 0) for (let k = 0; k < 2; k++) g = blur(g, q.w, q.h, r);
  const d = new Float32Array(nx * ny).fill(-1); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const X = x0 + (i + .5) * c - M[4], Y = y0 + (j + .5) * c - M[5], u = (M[3] * X - M[2] * Y) / D, v = (M[0] * Y - M[1] * X) / D; if (u < 0 || v < 0 || u > q.w || v > q.h) continue; if (o.mask && ((u / q.w - .5) ** 2 + (v / q.h - .5) ** 2) > .25) continue;
    const a = Math.min(q.w - 1.001, Math.max(0, u - .5)), b = Math.min(q.h - 1.001, Math.max(0, v - .5)), e = Math.floor(a), f = Math.floor(b), s = a - e, t = b - f, n = f * q.w + e; let z = (g[n] * (1 - s) + g[n + 1] * s) * (1 - t) + (g[n + q.w] * (1 - s) + g[n + q.w + 1] * s) * t; if (o.neg) z = 1 - z; d[j * nx + i] = o.depth * Math.pow(Math.min(1, Math.max(0, 1 - z)), o.gamma || 1);
  } return { d, nx, ny, x0, y0, c };
}
function blur(g, w, h, r) { const n = 2 * r + 1, pass = (s, w, h) => { const o = new Float32Array(w * h); for (let y = 0; y < h; y++) { let a = 0; const at = x => s[y * w + (x < 0 ? 0 : x >= w ? w - 1 : x)]; for (let x = -r; x <= r; x++) a += at(x); for (let x = 0; x < w; x++) { o[y * w + x] = a / n; a += at(x + r + 1) - at(x - r); } } return o; }, tr = (s, w, h) => { const o = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[x * h + y] = s[y * w + x]; return o; }; return tr(pass(tr(pass(g, w, h), w, h), h, w), h, w); }
// a szerszám csúcsa sehol se mehessen a kívánt felület alá: minden pontban a legkisebb megengedett mélység (a képen kívül a darab teteje marad)
export function compensate(m, prof, depth) {
  const { d, nx, ny, c } = m, f = rise(prof), R = reach(prof, depth), n = Math.ceil(R / c), K = []; for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) { const l = hyp(i, j) * c, h = f(l); if (l <= R && h < depth) K.push([i, j, h]); } K.sort((a, b) => a[2] - b[2]); const st = Math.max(1, Math.ceil(K.length / 1200)), Q = K.filter((_, i) => i % st === 0 || i < 40), o = new Float32Array(nx * ny).fill(-1);
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { let b = d[y * nx + x]; if (b < 0) continue; for (const [i, j, h] of Q) { if (h >= b) break; const X = x + i, Y = y + j, v = X < 0 || Y < 0 || X >= nx || Y >= ny ? 0 : Math.max(0, d[Y * nx + X]); if (v + h < b) b = v + h; } o[y * nx + x] = b; } return { ...m, d: o };
}

// ---- pálya soronként ----
// o: { mode: 'tone' (árnyalat) | 'relief' (domborzat), pitch, angle, depth, q (fogás), tol }, prof -> [[x, y, z], …] vonalak, z a felső síktól
export function reliefPaths(m0, o, prof) {
  const m = o.mode === 'relief' ? compensate(m0, prof, o.depth) : m0, { d, nx, ny, x0, y0, c } = m, a = (o.angle || 0) * Math.PI / 180, ux = Math.cos(a), uy = Math.sin(a), cx = x0 + nx * c / 2, cy = y0 + ny * c / 2, L = hyp(nx, ny) * c / 2, out = [], tol = o.tol || .01, sky = .15;
  const at = (x, y) => { const i = (x - x0) / c - .5, j = (y - y0) / c - .5, e = Math.floor(i), f = Math.floor(j), n = Math.round(j) * nx + Math.round(i); if (i < -.5 || j < -.5 || i > nx - .5 || j > ny - .5 || !(d[n] >= 0)) return -1; if (e < 0 || f < 0 || e >= nx - 1 || f >= ny - 1) return d[n]; const q = f * nx + e, V = [d[q], d[q + 1], d[q + nx], d[q + nx + 1]]; if (Math.min(...V) < 0) return d[n]; const s = i - e, t = j - f; return (V[0] * (1 - s) + V[1] * s) * (1 - t) + (V[2] * (1 - s) + V[3] * s) * t; };
  const lev = o.mode === 'relief' && o.q > 0 ? Math.max(1, Math.ceil(o.depth / o.q - 1e-9)) : 1, wide = Math.max(o.pitch, Math.min(3 * o.pitch, reach(prof, o.q > 0 ? Math.min(o.q, o.depth) : 0)));
  for (let k = 1; k <= lev; k++) {
    const last = k === lev, low = last ? Infinity : k * o.q, above = (k - 1) * o.q, pitch = last ? o.pitch : wide, rows = Math.floor(L / pitch); let prev = null, side = 1;
    for (let r = -rows; r <= rows; r++) {
      const bx = cx - uy * r * pitch, by = cy + ux * r * pitch, n = Math.ceil(2 * L / c), runs = []; let run = null;
      for (let i = 0; i <= n; i++) { const s = -L + i * c, v = at(bx + ux * s, by + uy * s), on = v >= 0 && (o.mode === 'tone' ? v > .012 : last ? true : v > above + 1e-4); if (on) { (run ||= []).push([s, o.mode === 'tone' ? -v : -Math.min(v, low)]); } else if (run) { runs.push(run); run = null; } } if (run) runs.push(run);
      // árnyalatnál a rövid fehér rész fölött a szerszám csak kicsit emelkedik ki
      const R = []; for (const q of runs) { const p = R.at(-1); if (o.mode === 'tone' && p && q[0][0] - p.at(-1)[0] < 3) p.push([p.at(-1)[0] + c / 4, sky], [q[0][0] - c / 4, sky], ...q); else R.push(q); }
      const G = R.filter(q => q.length > 1).map(q => thin(q, tol)); if (side < 0) G.reverse().forEach(q => q.reverse());
      for (const q of G) { const P = q.map(([s, z]) => [r3(bx + ux * s), r3(by + uy * s), r3(z)]), p = prev && prev.at(-1); if (o.mode === 'relief' && p && hyp(P[0][0] - p[0], P[0][1] - p[1]) < pitch * 2.5) { const h = Math.max(p[2], P[0][2]); if (h > p[2]) prev.push([p[0], p[1], h]); if (h > P[0][2]) prev.push([P[0][0], P[0][1], h]); prev.push(...P); } else { out.push(P); prev = P; } } if (G.length) side = -side;
    }
  } return out;
}
// Douglas–Peucker: a magasságtól legfeljebb tol eltérés
function thin(P, tol) { const keep = new Uint8Array(P.length); keep[0] = keep[P.length - 1] = 1; const S = [[0, P.length - 1]]; while (S.length) { const [a, b] = S.pop(); let m = tol, k = -1; const l = P[b][0] - P[a][0] || 1e-9; for (let i = a + 1; i < b; i++) { const e = Math.abs(P[a][1] + (P[b][1] - P[a][1]) * (P[i][0] - P[a][0]) / l - P[i][1]); if (e > m) { m = e; k = i; } } if (k > 0) { keep[k] = 1; S.push([a, k], [k, b]); } } return P.filter((_, i) => keep[i]); }
export const profOf = t => toolProfile({ dia: +t.dia || 0, len: 50, shape: t.shape || 'flat', param: t.param, tipDia: +t.tipDia || 0 });
