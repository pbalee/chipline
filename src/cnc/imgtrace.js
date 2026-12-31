// Kétszínű képből gravírozható vonal: a sötét foltok körvonala vagy a vonalak közepe, egyenesekre és körívekre egyszerűsítve. Saját számítás, külső könyvtár nélkül.
const hyp = Math.hypot;
// szürke kép (0 fekete … 255 fehér), enyhén simítva, hogy a szemcse ne adjon apró szigeteket
export function grayOf(d, w, h) {
  const g = new Float32Array(w * h); for (let i = 0; i < w * h; i++) { const a = d[i * 4 + 3] / 255; g[i] = 255 * (1 - a) + a * (.299 * d[i * 4] + .587 * d[i * 4 + 1] + .114 * d[i * 4 + 2]); }
  const t = new Float32Array(w * h), o = new Float32Array(w * h), c = (v, m) => (v < 0 ? 0 : v > m ? m : v); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) t[y * w + x] = (g[y * w + c(x - 1, w - 1)] + 2 * g[y * w + x] + g[y * w + c(x + 1, w - 1)]) / 4;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[y * w + x] = (t[c(y - 1, h - 1) * w + x] + 2 * t[y * w + x] + t[c(y + 1, h - 1) * w + x]) / 4; return o;
}
// a két szín közti határ a kép árnyalataiból (Otsu)
export function threshold(g) {
  const H = new Array(256).fill(0); for (const v of g) H[Math.max(0, Math.min(255, Math.round(v)))]++; let sum = 0, n = g.length; H.forEach((c, i) => { sum += c * i; }); let wb = 0, sb = 0, best = -1, a = 128, b = 128;
  for (let i = 0; i < 256; i++) { wb += H[i]; if (!wb || wb === n) continue; sb += i * H[i]; const m = sb / wb - (sum - sb) / (n - wb), v = wb * (n - wb) * m * m; if (v > best * (1 + 1e-9)) { best = v; a = b = i; } else if (v >= best * (1 - 1e-9)) b = i; } return Math.max(5, Math.min(250, (a + b) / 2 + .5));
}
// a sötét foltok körvonala képponton belüli pontossággal; zárt pontsorok képpont-koordinátákban (a kép széle világosnak számít)
export function contours(g, w, h, th, neg = false) {
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : neg ? g[y * w + x] - (th) : th - g[y * w + x]), W = w + 1, next = new Map(), pos = new Map();   // pozitív: a folton belül
  // élazonosító: 2·(cella) vízszintes, +1 függőleges rácsél
  const eid = (x, y, v) => ((y + 1) * (W + 1) + x + 1) * 2 + v, pt = (x, y, v, a, b) => { const id = eid(x, y, v); if (!pos.has(id)) { const t = a / (a - b); pos.set(id, v ? [x + .5, y + .5 + t] : [x + .5 + t, y + .5]); } return id; };
  for (let y = -1; y < h; y++) for (let x = -1; x < w; x++) {
    const a = at(x, y), b = at(x + 1, y), c = at(x + 1, y + 1), d = at(x, y + 1), k = (a > 0 ? 1 : 0) | (b > 0 ? 2 : 0) | (c > 0 ? 4 : 0) | (d > 0 ? 8 : 0); if (!k || k === 15) continue;
    const T = () => pt(x, y, 0, a, b), R = () => pt(x + 1, y, 1, b, c), B = () => pt(x, y + 1, 0, d, c), L = () => pt(x, y, 1, a, d), go = (p, q) => { if (next.has(p)) next.get(p).push(q); else next.set(p, [q]); };
    // a folt mindig a haladás bal oldalán (képernyőn), így minden él egyszer indul
    switch (k) { case 1: go(L(), T()); break; case 2: go(T(), R()); break; case 3: go(L(), R()); break; case 4: go(R(), B()); break; case 6: go(T(), B()); break; case 7: go(L(), B()); break; case 8: go(B(), L()); break; case 9: go(B(), T()); break; case 11: go(B(), R()); break; case 12: go(R(), L()); break; case 13: go(R(), T()); break; case 14: go(T(), L()); break;
      case 5: if (a + b + c + d > 0) { go(L(), B()); go(R(), T()); } else { go(L(), T()); go(R(), B()); } break; default: if (a + b + c + d > 0) { go(T(), L()); go(B(), R()); } else { go(T(), R()); go(B(), L()); } }
  }
  const out = []; for (const [s] of next) { let c = s; const P = []; while (next.get(c) && next.get(c).length) { P.push(pos.get(c)); c = next.get(c).pop(); } if (P.length > 2) out.push({ c: true, p: P }); } return out;
}
// a sötét vonalak közepe: vékonyítás egy képpontra (Zhang–Suen), aztán a vonalak végigkövetése csomóponttól csomópontig
export function centerlines(g, w, h, th, neg = false, prune = false) {
  const M = new Uint8Array((w + 2) * (h + 2)), W = w + 2; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) M[(y + 1) * W + x + 1] = (g[y * w + x] < th) !== neg ? 1 : 0; const O = [-W, -W + 1, 1, W + 1, W, W - 1, -1, -W - 1];
  let L = []; for (let i = 0; i < M.length; i++) if (M[i]) L.push(i); const area = L.length; for (let ch = true; ch;) { ch = false; for (const s of [0, 1]) { const del = []; for (const i of L) { const n = O.map(o => M[i + o]), b = n.reduce((a, v) => a + v, 0); if (b < 2 || b > 6) continue; let a = 0; for (let j = 0; j < 8; j++) if (!n[j] && n[(j + 1) % 8]) a++; if (a !== 1) continue; if (s ? n[0] * n[2] * n[6] || n[0] * n[4] * n[6] : n[0] * n[2] * n[4] || n[2] * n[4] * n[6]) continue; del.push(i); } if (del.length) { ch = true; for (const i of del) M[i] = 0; L = L.filter(i => M[i]); } } }
  // lépcsőfok: a sarokpont fölösleges, ha a két szomszédja átlósan összeér
  for (const i of L) { const n = O.map(o => M[i + o]); for (const j of [0, 2, 4, 6]) if (M[i] && n[j] && n[(j + 2) % 8] && !n[(j + 4) % 8] && !n[(j + 5) % 8] && !n[(j + 6) % 8]) M[i] = 0; } L = L.filter(i => M[i]);
  const nb = i => O.map(o => i + o).filter(j => M[j]), node = i => nb(i).length !== 2, xy = i => [i % W - .5, Math.floor(i / W) - .5], used = new Set(), ek = (a, b) => (a < b ? a + ',' + b : b + ',' + a), out = [];
  const walk = (a, b) => { const P = [a, b]; used.add(ek(a, b)); while (!node(P.at(-1)) && P.at(-1) !== a) { const c = P.at(-1), n = nb(c).find(j => j !== P.at(-2) && !used.has(ek(c, j))); if (n == null) break; used.add(ek(c, n)); P.push(n); } return P; };
  for (const i of L) if (node(i)) for (const j of nb(i)) if (!used.has(ek(i, j))) { const P = walk(i, j); out.push({ c: P.length > 3 && P[0] === P.at(-1), p: P.map(xy), e: [node(P[0]) && nb(P[0]).length < 2, node(P.at(-1)) && nb(P.at(-1)).length < 2] }); }
  for (const i of L) if (!node(i)) for (const j of nb(i)) if (!used.has(ek(i, j))) { const P = walk(i, j); out.push({ c: P[0] === P.at(-1), p: P.map(xy), e: [false, false] }); }
  // apró tüskék (a vékonyítás mellékterméke) elhagyása, a lépcsők simítása
  const spur = prune ? Math.max(6, area / Math.max(1, L.length) * .75) : 6; return out.filter(s => s.c || s.p.length > spur || !(s.e[0] !== s.e[1])).map(s => { let p = s.c ? s.p.slice(0, -1) : s.p; for (let k = 0; k < 3; k++) p = p.map((q, i) => { const n = p.length, a = p[s.c ? (i + n - 1) % n : i - 1], b = p[s.c ? (i + 1) % n : i + 1]; return a && b ? [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4] : q; }); return { c: s.c, p }; });
}

// ---- egyszerűsítés: a lehető leghosszabb egyenesek és ívek, amelyek tol-nál közelebb maradnak a pontokhoz ----
const line = (P, i, j, tol) => { const [a, b] = [P[i], P[j]], dx = b[0] - a[0], dy = b[1] - a[1], l = hyp(dx, dy); if (l < 1e-9) return null; for (let k = i + 1; k < j; k++) { const u = P[k][0] - a[0], v = P[k][1] - a[1], t = (u * dx + v * dy) / l; if (Math.abs(u * dy - v * dx) / l > tol || t < -tol || t > l + tol) return null; } return 0; };
function arc(P, i, j, tol) {   // a két végponton átmenő, a közte lévőkre legjobban illő ív domborulata
  if (line(P, i, j, tol * .6) != null) return 0; const [a, b] = [P[i], P[j]], dx = b[0] - a[0], dy = b[1] - a[1], l = hyp(dx, dy); if (j - i < 4 || l < 1e-6) return null; const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, nx = -dy / l, ny = dx / l; let s = 0, n = 0;
  for (let k = i + 1; k < j; k++) { const u = ((P[k][0] - mx) * dx + (P[k][1] - my) * dy) / l, v = (P[k][0] - mx) * nx + (P[k][1] - my) * ny, wt = Math.abs(v); if (wt > 1e-9) { s += (u * u + v * v - l * l / 4) / (2 * v) * wt * wt; n += wt * wt; } } if (!n) return null; const c = s / n, r = hyp(l / 2, c), cx = mx + nx * c, cy = my + ny * c;
  const m = P[(i + j) >> 1], side = Math.sign((m[0] - mx) * nx + (m[1] - my) * ny) || 1, a0 = Math.atan2(a[1] - cy, a[0] - cx); let w = Math.atan2(b[1] - cy, b[0] - cx) - a0; if (side > 0) { while (w >= 0) w -= 2 * Math.PI; } else while (w <= 0) w += 2 * Math.PI; if (Math.abs(w) > 5.6) return null;
  let last = 0; for (let k = i + 1; k < j; k++) { if (Math.abs(hyp(P[k][0] - cx, P[k][1] - cy) - r) > tol) return null; let t = Math.atan2(P[k][1] - cy, P[k][0] - cx) - a0; while (t * Math.sign(w) < -.3) t += 2 * Math.PI * Math.sign(w); while (Math.abs(t) > Math.abs(w) + .3 && Math.abs(t) > 2 * Math.PI - .3) t -= 2 * Math.PI * Math.sign(w); if (Math.abs(t) < last - .35) return null; last = Math.max(last, Math.abs(t)); }
  return Math.tan(w / 4);
}
export function fit(s, tol) {
  let P = s.p; const n = P.length; if (n < 3) return { k: 'path', c: false, p: P.map(p => [p[0], p[1]]) };
  if (s.c) {   // kör-e az egész
    let cx = 0, cy = 0, A = 0; for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n], q = a[0] * b[1] - b[0] * a[1]; A += q; cx += (a[0] + b[0]) * q; cy += (a[1] + b[1]) * q; } if (Math.abs(A) > 1e-6) { cx /= 3 * A; cy /= 3 * A; const D = P.map(p => hyp(p[0] - cx, p[1] - cy)), r = D.reduce((a, b) => a + b, 0) / n; if (r > 2 * tol && D.every(d => Math.abs(d - r) < tol)) return { k: 'path', c: true, p: [[cx + r, cy, 1], [cx - r, cy, 1]] }; }
    // zárt vonalnál a legélesebb sarokból indul
    const m = Math.max(2, Math.min(8, Math.floor(n / 6))); let bi = 0, bv = -1; for (let i = 0; i < n; i++) { const a = P[(i + n - m) % n], p = P[i], b = P[(i + m) % n], v = Math.abs(Math.atan2((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]), (p[0] - a[0]) * (b[0] - p[0]) + (p[1] - a[1]) * (b[1] - p[1]))); if (v > bv) { bv = v; bi = i; } } P = [...P.slice(bi), ...P.slice(0, bi), P[bi]];
  }
  const N = P.length - 1, out = []; let i = 0;
  while (i < N) {
    const far = f => { let lo = i + 1, st = 2, hi; for (;;) { hi = Math.min(N, i + st); if (f(P, i, hi, tol) == null) { if (hi - i < 5) { if (hi === N) break; st++; if (st > 6) break; continue; } break; } lo = hi; if (hi === N) return lo; st *= 2; } let a = lo, b = hi; while (b - a > 1) { const m = (a + b) >> 1; if (f(P, i, m, tol) != null) a = m; else b = m; } return a; };
    const jl = far(line), ja = far(arc), b = ja > i + 4 && ja - i > (jl - i) * 1.3 + 1 ? arc(P, i, ja, tol) : 0, j = b ? ja : jl; out.push([P[i][0], P[i][1], ...(b ? [b] : [])]); i = j;
  }
  if (!s.c) out.push([P[N][0], P[N][1]]); return { k: 'path', c: s.c, p: out };
}
// kész vonalak képpontban. o: { th, neg, mode: 'edge' | 'mid', tol, min } (tol, min képpontban: ennél kisebb foltok és vonalak kimaradnak)
export function trace(g, w, h, o) {
  const L = (o.mode === 'mid' ? centerlines : contours)(g, w, h, o.th, o.neg), out = []; for (const s of L) { let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity; for (const p of s.p) { a = Math.min(a, p[0]); b = Math.max(b, p[0]); c = Math.min(c, p[1]); d = Math.max(d, p[1]); } if (Math.max(b - a, d - c) < o.min) continue; const q = fit(s, o.tol); if (q.p.length > 1) out.push(q); } return out;
}
