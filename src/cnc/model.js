// A kész darab (modell) esztergán: a STEP testből vett fél metszet zárt kontúrjai [sugár, Z], a program nullpontjához állítva.
// Ebből lesz a tervezőasztal kontúrja (valódi ívekkel), és ehhez hasonlítja a program azt, ami a megmunkálás után megmaradt.
import { cleanMesh } from './feat3d.js';
const hyp = Math.hypot, r4 = v => Math.round(v * 1e4) / 1e4, N = v => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e5;
export function cleanModel(m) {
  if (m && m.mill) return cleanMesh(m); if (!m || typeof m !== 'object' || !Array.isArray(m.loops)) return null; const loops = m.loops.slice(0, 60).filter(Array.isArray).map(L => L.slice(0, 8000).filter(p => Array.isArray(p) && N(p[0]) && N(p[1])).map(p => [Math.max(0, r4(p[0])), r4(p[1])])).filter(L => L.length > 2);
  return loops.length ? { name: String(m.name || '').slice(0, 120), loops, round: !!m.round, ang: N(m.ang) ? m.ang : 0 } : null;
}
export const makeModel = (loops, o = {}) => cleanModel({ loops: loops.map(L => L.map(p => [p[0], p[1]])), ...o });
export function modelBox(m) { const P = m.loops.flat(); return { R: Math.max(...P.map(p => p[0])), r: Math.min(...P.map(p => p[0])), z0: Math.min(...P.map(p => p[1])), z1: Math.max(...P.map(p => p[1])) }; }

// ---- töröttvonalból egyenesek és ívek: [[Z, sugár, domborulat], …], a tervezőasztal zárt vonala ----
function circ(a, b, c) { const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1])); if (Math.abs(d) < 1e-9) return null; const A = a[0] ** 2 + a[1] ** 2, B = b[0] ** 2 + b[1] ** 2, C = c[0] ** 2 + c[1] ** 2, x = (A * (b[1] - c[1]) + B * (c[1] - a[1]) + C * (a[1] - b[1])) / d, y = (A * (c[0] - b[0]) + B * (a[0] - c[0]) + C * (b[0] - a[0])) / d; return { x, y, r: hyp(a[0] - x, a[1] - y) }; }
// az i. ponttól a j.-ig egy ív-e: a pontok a körön, egy irányba fordulva, lépésenként legfeljebb 25°
function arcFit(P, i, j, tol) {
  const c = circ(P[i], P[(i + j) >> 1], P[j]); if (!c || c.r > 2e3 || c.r < .05) return null; let w = 0, s = 0, m1 = 0, m2 = 0;
  // a háromszögelés egyenletes lépésekkel osztja az ívet: egy hosszú egyenes és a mellette lévő lekerekítés eleje nem lehet közös, nagy sugarú ív
  for (let k = i; k < j; k++) { const l = hyp(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1]); if (l > m1) { m2 = m1; m1 = l; } else if (l > m2) m2 = l; } if (m1 > 4 * m2 || m1 * m1 / 8 / c.r > .08) return null;
  for (let k = i; k < j; k++) { const a = P[k], b = P[k + 1], u = [a[0] - c.x, a[1] - c.y], v = [b[0] - c.x, b[1] - c.y]; if (Math.abs(hyp(...v) - c.r) > tol) return null; const g = Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]); if (Math.abs(g) > .44 || Math.abs(g) < 1e-5 || (s && Math.sign(g) !== s)) return null; s = Math.sign(g); w += g; }
  return Math.abs(w) < Math.PI * 1.02 ? { w, c } : null;
}
export function pathOf(L, tol = 4e-3) {
  const Q = L.map(p => [p[1], p[0]]).filter((p, i, A) => { const q = A[(i + 1) % A.length]; return hyp(p[0] - q[0], p[1] - q[1]) > 2e-4; }), n = Q.length; if (n < 3) return null;
  // a leghosszabb oldal végétől indul, hogy ív közepén ne legyen vágás
  let st = 0, m = -1; Q.forEach((p, i) => { const q = Q[(i + 1) % n], l = hyp(p[0] - q[0], p[1] - q[1]); if (l > m) { m = l; st = (i + 1) % n; } }); const P = Array.from({ length: n + 1 }, (_, i) => Q[(st + i) % n]), out = [];
  for (let i = 0; i < n;) {
    let j = i, best = null; for (let k = Math.min(n, i + 140); k >= i + 3 && !best; k--) { const f = arcFit(P, i, k, tol); if (f) { best = f; j = k; } }   // a leghosszabb ív, ami még illik rá
    if (best) {   // a sugár kerek értékre, ha a mérés ennyire közel van hozzá; a két végpont marad
      const l = hyp(P[j][0] - P[i][0], P[j][1] - P[i][1]), q = Math.round(best.c.r * 20) / 20, r = Math.abs(q - best.c.r) < Math.max(.01, 3e-4 * best.c.r) && q * 2 > l ? q : 0, a = r ? 2 * Math.asin(l / 2 / r) : 0, w = r && Math.abs(best.w) < 2.9 ? Math.sign(best.w) * a : best.w; out.push([P[i][0], P[i][1], Math.tan(w / 4)]); i = j; } else { out.push([P[i][0], P[i][1]]); i++; }
  }
  const e = v => { const q = Math.round(v * 1e3) / 1e3; return Math.abs(q - v) < 3e-4 ? q : r4(v); };   // a háromszögelés kerekítési zaja ki
  return { k: 'path', c: true, p: out.map(p => [e(p[0]), e(p[1]), ...(p[2] ? [p[2]] : [])]) };
}
// a kontúr sarkai a nyersdarab rajzolójához: { d, z, r? }. Érintő ívnél az éles sarok a sugarával, másnál az ív két vége
export function modelCorners(P) {
  const p = P.p, n = p.length, at = i => p[(i + n) % n], out = [], skip = new Set(), rn = v => Math.round(v * 1e3) / 1e3, dir = (a, b) => { const l = hyp(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  for (let i = 0; i < n; i++) {
    const a = at(i), b = at(i + 1); if (!a[2] || Math.abs(a[2]) > .95 || at(i - 1)[2] || b[2]) continue; const w = 4 * Math.atan(a[2]), l = hyp(b[0] - a[0], b[1] - a[1]), u = dir(at(i - 1), a), v = dir(b, at(i + 2)), cr = u[0] * v[1] - u[1] * v[0], dt = u[0] * v[0] + u[1] * v[1]; if (Math.abs(Math.atan2(cr, dt) - w) > .02) continue;
    const t = l / 2 / Math.cos(w / 2), c = dir(a, b), h = Math.atan2(c[0] * u[1] - c[1] * u[0], c[0] * u[0] + c[1] * u[1]); if (Math.abs(h + w / 2) > .02) continue; out.push({ d: rn(2 * (a[1] + u[1] * t)), z: rn(a[0] + u[0] * t), r: rn(l / 2 / Math.sin(Math.abs(w) / 2)) }); skip.add(i); skip.add((i + 1) % n);
  }
  p.forEach((q, i) => { if (!skip.has(i)) out.push({ d: rn(2 * q[1]), z: rn(q[0]) }); }); return out.filter(q => q.d >= 0);
}
export const modelPaths = m => m.loops.map(L => pathOf(L)).filter(Boolean);

// ---- összehasonlítás ----
const inside = (S, r, z) => { let c = false; for (let i = 0; i < S.length; i += 4) { const a = S[i], b = S[i + 1], e = S[i + 2], d = S[i + 3]; if (b > z !== d > z && r < (e - a) * (z - b) / (d - b) + a) c = !c; } return c; };
const segs = loops => { const o = []; for (const L of loops) L.forEach((p, i) => { const q = L[(i + 1) % L.length]; o.push(p[0], p[1], q[0], q[1]); }); return Float64Array.from(o); };
// left: a megmaradt anyag kontúrjai, raw: a kiinduló darabé. Vissza: a modell kontúrján sűrűn vett pontok [sugár, Z, eltérés, fajta, hossz]
// eltérés: + ennyi anyag maradt rajta, − ennyivel lett kisebb; fajta: 0 jó, 1 anyag maradt, 2 belemarás, 3 a kiinduló darab már itt is kisebb volt, 4 több mint FAR mm anyag van még rajta (általában még nincs megmunkálva)
export const FAR = 1;
export function compare(m, left, raw, tol = .05) {
  const A = segs(left), B = raw ? segs(raw) : null, ON = [A, B].map(S => S && S.filter((_, i) => { const k = i - i % 4; return S[k] > 1e-6 || S[k + 2] > 1e-6; })),   // a forgástengely nem felület
     all = m.loops.reduce((s, L) => s + L.reduce((t, p, i) => { const q = L[(i + 1) % L.length]; return t + hyp(p[0] - q[0], p[1] - q[1]); }, 0), 0), ds = Math.max(.08, all / 2400), runs = [], sum = [0, 0, 0, 0, 0], worst = [null, null, null, null, null]; let hint = 0;
  const near = (S, r, z, h) => { let b = Infinity, at = 0; const one = i => { const x = S[i], y = S[i + 1], u = S[i + 2] - x, v = S[i + 3] - y, l = u * u + v * v, t = l ? Math.max(0, Math.min(1, ((r - x) * u + (z - y) * v) / l)) : 0, d = (x + u * t - r) ** 2 + (y + v * t - z) ** 2; if (d < b) { b = d; at = i; } }; if (h < S.length) one(h);
    for (let i = 0; i < S.length; i += 4) { const y = S[i + 1], w = S[i + 3], g = z < (y < w ? y : w) ? (y < w ? y : w) - z : z > (y > w ? y : w) ? z - (y > w ? y : w) : 0; if (g * g < b) one(i); } return [Math.sqrt(b), at]; };
  for (const L of m.loops) {
    let run = [];
    L.forEach((p, i) => {
      const q = L[(i + 1) % L.length], l = hyp(q[0] - p[0], q[1] - p[1]); if (p[0] < 1e-3 && q[0] < 1e-3) { if (run.length) runs.push(run); run = []; return; } const n = Math.max(1, Math.ceil(l / ds));
      for (let k = 0; k < n; k++) {   // a részek közepén mér, a sarkon így nincs kétértelmű pont
        const u = (k + .5) / n, r = p[0] + (q[0] - p[0]) * u, z = p[1] + (q[1] - p[1]) * u, w = ON[0].length ? near(ON[0], r, z, hint) : [Math.max(r, .01), 0], d = w[0], a = A.length ? inside(A, r, z) : false; hint = w[1]; const e = a ? d : -d;
        let t = Math.abs(e) <= tol ? 0 : a ? (e > Math.max(FAR, tol) ? 4 : 1) : 2; if (t === 2 && B && !inside(B, r, z) && near(ON[1], r, z, 0)[0] > tol) t = 3; const o = [r, z, e, t, l / n]; run.push(o); sum[t] += l / n; if (!worst[t] || Math.abs(e) > Math.abs(worst[t][2])) worst[t] = o;
      }
    });
    if (run.length) runs.push(run);
  }
  const s = sum.reduce((a, b) => a + b, 0) || 1; return { runs, pct: sum.map(v => 100 * v / s), worst, tol };
}
