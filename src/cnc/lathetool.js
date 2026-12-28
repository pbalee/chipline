// Esztergaszerszám alakja a rajzhoz: lapka és szár a programozott ponthoz (elméleti csúcs) képest, valódi mm-ben.
// Az elméleti csúcs az X és a Z irányú érintő metszéspontja. Csak rajz: a pályát és az anyagleválasztást nem változtatja.
export const SHAPES = {
  C80: { name: 'Rombusz 80°', eps: 80, k: 95, size: 12, re: 0.8 },
  D55: { name: 'Rombusz 55°', eps: 55, k: 93, size: 15, re: 0.8 },
  V35: { name: 'Rombusz 35°', eps: 35, k: 93, size: 16, re: 0.4 },
  T60: { name: 'Háromszög 60°', eps: 60, k: 91, size: 16, re: 0.8 },
  S90: { name: 'Négyzet 90°', eps: 90, k: 75, size: 12, re: 0.8 },
  R: { name: 'Kör', size: 12 },
  G: { name: 'Beszúró', size: 3, re: 0.2, k: 0 },
  F: { name: 'Fúró', size: 20, k: 140 },
  P: { name: 'Alakos, rajzolt', size: 10, draw: true },   // pts: [[sugárirány, tengelyirány, sarokrádiusz], …] a programozott ponttól, a test felé
};
// merre van a lapka teste a csúcstól: sr = sugárirány, sz = tengelyirány
export const POSES = {
  ko: { name: 'Külső, a tokmány felé dolgozik', sr: 1, sz: 1 }, kt: { name: 'Külső, a tokmánytól el', sr: 1, sz: -1 }, kn: { name: 'Külső, középen álló', sr: 1, sz: 0 },
  bo: { name: 'Furat, a tokmány felé dolgozik', sr: -1, sz: 1 }, bt: { name: 'Furat, a tokmánytól el', sr: -1, sz: -1 }, bn: { name: 'Furat, középen álló', sr: -1, sz: 0 },
  hn: { name: 'Homlokfelőli, középen álló', sr: 0, sz: 1 },
};
// középen álló lapkánál hol van a bemérési (programozott) pont a másik irányban; alap: 'c': 'a' = érintő a tokmány (homlokfelőlinél a tengely) felől, 'c' = a csúcssugár közepe, 'b' = érintő a másik oldalon
export const hasZp = f => !!(f && SHAPES[f.shape].eps && f.re > 0 && !(POSES[f.pose].sr && POSES[f.pose].sz));
const shiftOf = f => { if (!hasZp(f) || f.zp === 'c') return [0, 0]; const v = f.zp === 'b' ? -f.re : f.re; return POSES[f.pose].sr ? [0, v] : [v, 0]; };
export const toolNum = t => { const m = /T(\d+)/i.exec(t || ''); if (!m) return null; return m[1].length > 2 ? +m[1].slice(0, -2) : +m[1]; };
// T0405: a 4-es szerszám az 5-ös korrekcióval. A kulcsa 405; ha a korrekció ugyanaz, 0 vagy nincs, akkor csak a szerszám száma
export const toolKey = t => { const m = /T(\d+)/i.exec(t || ''); if (!m) return null; if (m[1].length < 3) return +m[1]; const a = +m[1].slice(0, -2), b = +m[1].slice(-2); return a && b && b !== a ? a * 100 + b : a; };
export const baseKey = n => (n > 99 ? Math.floor(n / 100) : n);
// a külön megadott korrekció alakja, ha nincs ilyen, a szerszámé
export const defAt = (map, n) => (map && (map[n] || (n > 99 && map[baseKey(n)]))) || null;
export const defOf = (map, tool) => defAt(map, toolKey(tool));
const D = Math.PI / 180, dir = g => [Math.cos(g * D), Math.sin(g * D)];
const val = (x, d) => { const v = parseFloat(String(x ?? '').replace(',', '.')); return isFinite(v) && v >= 0 ? v : d; };

const cleanPts = q => (Array.isArray(q) ? q : []).filter(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])).slice(0, 400).map(p => [p[0], p[1], p[2] > 0 ? p[2] : 0]);
// zárt sokszög a sarokrádiuszokkal; ha egy oldalra nem fér ki a két ív, arányosan kisebbek
export function roundPoly(P) {
  P = P.filter((p, i) => { const q = P[(i + 1) % P.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6; }); const n = P.length; if (n < 3) return P.map(p => [p[0], p[1]]);
  const len = P.map((p, i) => { const q = P[(i + 1) % n]; return Math.hypot(q[0] - p[0], q[1] - p[1]); }), u = P.map((p, i) => { const q = P[(i + 1) % n]; return [(q[0] - p[0]) / len[i], (q[1] - p[1]) / len[i]]; });
  const th = P.map((_, i) => { const a = u[(i + n - 1) % n], b = u[i]; return Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]); }), T = P.map((p, i) => (p[2] > 0 && Math.abs(th[i]) > 1e-3 && Math.abs(th[i]) < 3.13 ? p[2] * Math.tan(Math.abs(th[i]) / 2) : 0));
  const f = T.map((_, i) => Math.min(1, ...[(i + n - 1) % n, i].map(j => { const w = T[j] + T[(j + 1) % n]; return w > len[j] ? len[j] / w : 1; }))), out = [];
  P.forEach((p, i) => {
    const t = T[i] * f[i]; if (t < 1e-6) { out.push([p[0], p[1]]); return; } const a = u[(i + n - 1) % n], s = Math.sign(th[i]), R = p[2] * f[i], A = [p[0] - a[0] * t, p[1] - a[1] * t], c = [A[0] - a[1] * R * s, A[1] + a[0] * R * s], a0 = Math.atan2(A[1] - c[1], A[0] - c[0]), m = Math.max(3, Math.ceil(Math.abs(th[i]) / D / 5));
    for (let k = 0; k <= m; k++) out.push([c[0] + R * Math.cos(a0 + th[i] * k / m), c[1] + R * Math.sin(a0 + th[i] * k / m)]);
  }); return out;
}
export const polyArea = P => P.reduce((s, a, i) => { const b = P[(i + 1) % P.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
// miért nem jó a rajzolt alak; null: jó
export function polyError(P) {
  if (P.length < 3) return 'Legalább három pont kell.'; const Q = roundPoly(P), n = Q.length, o = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (!i && j === n - 1) continue; const a = Q[i], b = Q[i + 1], c = Q[j], d = Q[(j + 1) % n]; if (o(a, b, c) * o(a, b, d) < -1e-9 && o(c, d, a) * o(c, d, b) < -1e-9) return 'A körvonal keresztezi önmagát.'; }
  return Math.abs(polyArea(Q)) < 1e-3 ? 'Az alaknak nincs területe.' : null;
}

// a hiányzó adatok alapértékkel
export function fullTool(t) {
  const S = SHAPES[t && t.shape]; if (!S) return null;
  if (t.shape === 'P') {
    const pts = cleanPts(t.pts); if (pts.length < 3) return null; const ext = i => Math.max(...pts.map(p => p[i])) - Math.min(...pts.map(p => p[i]));
    return { shape: 'P', pts, size: Math.max(ext(0), ext(1)), dims: [ext(1), ext(0)], re: 0, pose: ['ko', 'kt', 'bo', 'bt'].includes(t.pose) ? t.pose : 'ko', zp: 'c', k: 0, shank: ['X', 'Z', 'n'].includes(t.shank) ? t.shank : /^b/.test(t.pose || '') ? 'Z' : 'X', sw: val(t.sw, 25), st: parseFloat(String(t.st ?? '').replace(',', '.')) || 0 };
  }
  const size = val(t.size, S.size) || S.size, pose = t.shape === 'F' ? 'hn' : POSES[t.pose] ? t.pose : 'ko';
  let re = t.shape === 'R' ? size / 2 : t.shape === 'F' ? 0 : val(t.re, S.re);
  if (S.eps) re = Math.min(re, size * Math.tan(S.eps / 2 * D) * 0.9); if (t.shape === 'G') re = Math.min(re, size / 2);
  return { shape: t.shape, size, re, pose, zp: ['a', 'b', 'c'].includes(t.zp) ? t.zp : 'c', k: t.shape === 'G' ? Math.max(-90, Math.min(90, parseFloat(String(t.k ?? '').replace(',', '.')) || 0)) : val(t.k, S.k), shank: ['X', 'Z', 'n'].includes(t.shank) ? t.shank : pose[0] === 'k' ? 'X' : 'Z', sw: val(t.sw, t.shape === 'F' ? size : 25), st: parseFloat(String(t.st ?? '').replace(',', '.')) || 0 };
}

// -> { insert: [[dr, dz], …], shank: [[dr, dz], …] | null }
// a csúcssugár és a középpontja a programozott ponthoz képest (G41/G42); null: nincs értelmezhető sugár
export function noseOf(t) {
  const f = fullTool(t); if (!f || f.shape === 'F' || f.shape === 'P') return null;
  const P = POSES[f.pose];
  if (f.shape === 'G' && !(P.sr && P.sz) && f.re < f.size / 2 - 1e-6) return null;      // középen mért beszúró: két sarka van
  const v = shiftOf(f); return { re: f.re, c: [f.re * P.sr + v[0], f.re * P.sz + v[1]] };
}
export function toolShape(t) {
  const f = fullTool(t); if (!f) return null;
  const S = SHAPES[f.shape], P = POSES[f.pose], { re, size } = f; let pts = [], L = size;   // (a, b): sugár- és tengelyirány a test felé
  const C = [P.sr ? re : 0, P.sz ? re : 0];
  const arc = (c, r, g0, g1, n) => Array.from({ length: n + 1 }, (_, i) => { const [x, y] = dir(g0 + (g1 - g0) * i / n); return [c[0] + r * x, c[1] + r * y]; });
  if (f.shape === 'R') pts = arc(C, re, 0, 350, 70);
  else if (f.shape === 'P') pts = roundPoly(f.pts);
  else if (f.shape === 'F') { const h = size / 2 / Math.tan(Math.min(179, Math.max(20, f.k)) / 2 * D); L = h + size; pts = [[0, 0], [size / 2, h], [size / 2, L], [-size / 2, L], [-size / 2, h]]; }
  else if (f.shape === 'G') {
    L = Math.max(size * 3, 8); const w0 = P.sr && !P.sz || !P.sr ? -size / 2 : 0, w1 = w0 + size;
    pts = [[L, w0], ...arc([re, w0 + re], re, 270, 180, 30), ...arc([re, w1 - re], re, 180, 90, 30), [L, w1]];
    // döntés: a penge elfordul, utána megint az elméleti csúcs (az X és Z irányú érintők metszéspontja) kerül a programozott pontra
    if (f.k) { const [c, s] = dir(f.k); pts = pts.map(([a, b]) => [a * c - b * s, a * s + b * c]); const a0 = Math.min(...pts.map(p => p[0])), b0 = P.sr && P.sz ? Math.min(...pts.map(p => p[1])) : 0; pts = pts.map(([a, b]) => [a - a0, b - b0]); }
    if (!P.sr) pts = pts.map(([a, b]) => [b, a]);
  } else {
    const g1 = P.sr && P.sz ? f.k - 90 : (P.sr ? 0 : 90) - S.eps / 2, g2 = g1 + S.eps, bis = dir(g1 + S.eps / 2), v = re / Math.sin(S.eps / 2 * D);
    const V = [C[0] - v * bis[0], C[1] - v * bis[1]], at = (p, g, l) => { const [x, y] = dir(g); return [p[0] + x * l, p[1] + y * l]; };
    const A = at(V, g1, size), B = at(V, g2, size);
    pts = [...(re > 0 ? arc(C, re, g1 - 90, g2 - 270, 28).reverse() : [V]), A, ...(f.shape === 'T60' ? [] : [at(A, g2, size)]), B];
  }
  let shank = null;
  if (f.shank !== 'n' && f.sw > 0) {
    const isG = f.shape === 'G', ext = isG && f.k ? Math.max(...pts.map(p => p[f.shank === 'X' ? 0 : 1])) * 0.6 : 0;
    let along = ext || (isG || f.shape === 'F' ? L * 0.8 : L * 0.35), len = Math.max(90, f.sw * 3), isX = f.shank === 'X';
    const mid = isX ? !P.sz : !P.sr; let c0 = mid ? -f.sw / 2 : f.shape === 'G' ? 0 : L * 0.12;
    if (f.shape === 'P') { const i = isX ? 0 : 1, v = pts.map(p => p[i]), w = pts.map(p => p[1 - i]); along = Math.min(...v) + (Math.max(...v) - Math.min(...v)) * 0.8; c0 = (Math.max(...w) + Math.min(...w) - f.sw) / 2; }
    const r = [[along, c0], [along + len, c0], [along + len, c0 + f.sw], [along, c0 + f.sw]], o = [along, c0 + f.sw / 2], [c, s] = dir(f.st);
    shank = r.map(([u, w]) => [o[0] + (u - o[0]) * c - (w - o[1]) * s, o[1] + (u - o[0]) * s + (w - o[1]) * c]).map(([u, w]) => (isX ? [u, w] : [w, u]));
  }
  const mv = shiftOf(f), turn = q => q.map(([a, b]) => [a * (P.sr || 1), b * (P.sz || 1)]), out = q => turn(q).map(([a, b]) => [a + mv[0], b + mv[1]]);
  // a kész kontúrhoz: a lapka testének iránya a csúcssugártól nézve, és az élek (a beszúró hátsó vége nélkül)
  const ins = out(pts), ax = f.shape === 'P' ? (f.shank === 'Z' ? [0, 1] : [1, 0]) : f.shape === 'G' ? (P.sr ? dir(f.k || 0) : [...dir(f.k || 0)].reverse()) : f.shape === 'R' ? [P.sr ? 1 : 0, P.sz ? 1 : 0] : [0, 1].map(i => pts.reduce((m, p) => m + p[i] / pts.length, 0) - C[i]);
  ins.axis = turn([ax])[0]; if (f.shape === 'G') {
    ins.front = ins.slice(1, -1);
    // teljes sugarú orr: a teljes kör, így a kontúr mindenhol a sugárral van eltolva
    if (Math.abs(2 * re - size) < 0.01) { const a = ins.front[0], b = ins.front[ins.front.length - 1]; ins.front = ins.front.concat(ins.front.map(p => [a[0] + b[0] - p[0], a[1] + b[1] - p[1]])); }
  }
  if (f.shape === 'P') ins.form = true;
  if (f.shape === 'F') ins.drill = true;
  return { insert: ins, shank: shank && out(shank) };
}

// ajánlat a programban lévő megjegyzésből, pl. „35 ROMBUSZ R0.8”, „BESZURO 4MM”, „CSIGAFURO D20”; null, ha nem egyértelmű
export function suggestTool(name) {
  const s = String(name || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/,/g, '.'), t = {};
  const num = re => { const m = re.exec(s); return m ? +m[1] : null; };
  const g = num(/\b(35|55|80)\b(?=[^\d.]*(?:ROMB|FOK))/) ?? num(/ROMB\w*\s*(35|55|80)\b/), r = num(/\bR\s*(\d+(?:\.\d+)?)/), d = num(/\b[DØ]\s*(\d+(?:\.\d+)?)/), mm = num(/(\d+(?:\.\d+)?)\s*MM/);
  // szabványos lapkajel: CNMG 120408 (alak, élhossz, csúcssugár), RCMT 1204, VBMT 160404
  const iso = /(?:^|[^A-Z])([CDEVTSWR])[ABCDEFNOP][GMU][GMTWAXNQRH]\s*-?\s*(?:(\d{2})(?:\d{2}|T\d)(\d{2}|M0)?)?(?![A-Z])/.exec(s);
  if (iso && !/FURO\b|MARO\b/.test(s)) {
    t.shape = { C: 'C80', E: 'C80', W: 'C80', D: 'D55', V: 'V35', T: 'T60', S: 'S90', R: 'R' }[iso[1]]; if (iso[2] && t.shape === 'R') t.size = +iso[2]; else if (iso[3] && iso[3] !== 'M0') t.re = +iso[3] / 10; if (r != null && t.shape !== 'R') t.re = r;
    if (/FURATK|BELSO|FURORUD/.test(s)) t.pose = 'bo'; return t;
  }
  if (/FURO\b|FUROSZAR|CSIGAFUR/.test(s) && !/FURORUD/.test(s)) { t.shape = 'F'; if (d ?? mm) t.size = d ?? mm; return t; }
  if (/BESZUR|LESZUR/.test(s)) { t.shape = 'G'; if (mm) t.size = mm; if (r != null) t.re = r; else if (mm && /RADIUSZ|TELISUGAR/.test(s)) t.re = mm / 2; const k = num(/(\d+)\s*FOK/); if (k && k < 90) t.k = k; }
  else if (/\bKOR\b|KORLAP|KORKES/.test(s) || (!g && r >= 4 && !/HAROMSZOG|NEGYZET/.test(s))) { t.shape = 'R'; if (r || d) t.size = r ? r * 2 : d; }   // R4 fölött csak köralakú lapka lehet
  else if (g) { t.shape = { 35: 'V35', 55: 'D55', 80: 'C80' }[g]; if (r != null) t.re = r; }
  else if (/HAROMSZOG/.test(s)) { t.shape = 'T60'; if (r != null) t.re = r; }
  else if (/NEGYZET/.test(s)) { t.shape = 'S90'; if (r != null) t.re = r; }
  else return null;
  if (/FURATK|BELSO|FURORUD/.test(s)) t.pose = 'bo';
  return t;
}
