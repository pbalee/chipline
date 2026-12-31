// Alakos nyersdarab (előgyártmány): a forgástest fél metszete zárt hurkokkal. Egy pont: d (átmérő), z, és ha van: r (sarokrádiusz) vagy c (letörés),
// q: 1 = nem pontosan mért, m: 1 = az innen induló oldal már megmunkált felület. off: az egész alak vastagítása, dz: eltolása.
// A fájl (.alak) olvasható szöveg (JSON), soronként egy ponttal.
const hyp = Math.hypot, num = v => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
export const rnd = (v, p = 1000) => Math.round(v * p) / p;
export const emptyBlank = () => ({ name: '', loops: [[]], off: 0, dz: 0 });

const cleanPt = p => { const o = { d: Math.max(0, rnd(num(p.d))), z: rnd(num(p.z)) }; const r = Math.max(0, rnd(num(p.r))), c = Math.max(0, rnd(num(p.c))); if (r) o.r = r; else if (c) o.c = c; if (p.q) o.q = 1; if (p.m) o.m = 1; return o; };
export function parseBlank(text) {
  let j; try { j = JSON.parse(text); } catch { throw new Error('ez nem alak-fájl'); }
  if (!j || j.format !== 'chipline-alak' || !Array.isArray(j.loops)) throw new Error('ez nem alak-fájl');
  if (j.v > 2) throw new Error('az alak-fájl újabb programmal készült');
  if (j.plan) { const L = j.loops.filter(Array.isArray).map(l => l.slice(0, 5000).map(p => planPt({ ...p }))).filter(l => l.length > 2); if (!L.length) throw new Error('nincs benne alak'); return { kind: 'plan', name: String(j.name || ''), off: num(j.off), z: num(j.z), h: num(j.h), loops: L }; }
  const loops = j.loops.filter(Array.isArray).map(l => l.slice(0, 5000).map(cleanPt)).filter(l => l.length > 2); if (!loops.length) throw new Error('nincs benne alak');
  return { name: String(j.name || ''), loops, off: num(j.off), dz: num(j.dz) };
}
// eltolás Z-ben magukon a pontokon; a régebbi fájlok külön tárolt eltolása (dz) is a pontokba kerül
export const shiftBlank = (b, d = 0) => { const k = num(b.dz) + num(d); return { ...b, dz: 0, loops: k ? b.loops.map(l => l.map(p => ({ ...p, z: rnd(num(p.z) + k) }))) : b.loops }; };
export function blankText(b) {
  if (b.kind === 'plan') return `{\n  "format": "chipline-alak",\n  "v": 2,\n  "plan": 1,\n  "name": ${JSON.stringify(b.name || '')},\n  "off": ${rnd(num(b.off))},\n  "z": ${rnd(num(b.z))},\n  "h": ${rnd(num(b.h))},\n  "loops": [\n${b.loops.filter(l => l.length > 2).map(l => '    [\n' + l.map(p => '      ' + JSON.stringify(planPt(p))).join(',\n') + '\n    ]').join(',\n')}\n  ]\n}\n`;
  const L = b.loops.filter(l => l.length > 2).map(l => '    [\n' + l.map(p => '      ' + JSON.stringify(cleanPt(p))).join(',\n') + '\n    ]').join(',\n');
  return `{\n  "format": "chipline-alak",\n  "v": 1,\n  "name": ${JSON.stringify(b.name || '')},\n  "off": ${rnd(num(b.off))},\n  "dz": ${rnd(num(b.dz))},\n  "loops": [\n${L}\n  ]\n}\n`;
}
// két pont ([hurok, sorszám]) távolsága: z hosszban, r sugárban (valódi mm)
export const pointGap = (b, A, B) => { const p = b.loops[A[0]][A[1]], q = b.loops[B[0]][B[1]]; return { z: rnd(Math.abs(p.z - q.z)), r: rnd(Math.abs(p.d - q.d) / 2) }; };
// új távolság: a B pont mozdul, és vele a mellette lévő, vele egy síkon (hossznál) vagy egy hengeren (sugárnál) fekvő pontok, így az oldalak egyenesek maradnak. null: nem lehet
export function setPointGap(b, A, B, { z, r }) {
  const loops = b.loops.map(l => l.map(p => ({ ...p }))), P = loops[B[0]], p = loops[A[0]][A[1]], q = P[B[1]], n = P.length, k = z !== undefined ? 'z' : 'd', v = k === 'z' ? z : 2 * r; if (!(v >= 0)) return null;
  const s = q[k] < p[k] ? -1 : q[k] > p[k] ? 1 : k === 'z' && p.z >= Math.max(...loops[A[0]].map(o => o.z)) - 1e-9 ? -1 : 1, was = q[k], to = rnd(p[k] + s * v); if (k === 'd' && to < 0) return null;
  for (const e of [-1, 1]) for (let j = 1; j < n; j++) { const o = P[(B[1] + e * j + n * n) % n]; if (o === p || o === q || Math.abs(o[k] - was) > 1e-6) break; o[k] = to; }
  q[k] = to; return { ...b, loops };
}
const area = P => P.reduce((s, a, i) => { const b = P[(i + 1) % P.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;

// a sarkok (lekerekítés, letörés) kibontása; o > 0: vastagítva. Pont: [r, z, megmunkált-e]
function expand(pts, o, sg) {
  let P = pts.map(p => ({ x: num(p.d) / 2, y: num(p.z), r: num(p.r), c: num(p.c), m: p.m ? 1 : 0 })).filter((p, i, A) => { const q = A[(i + 1) % A.length]; return A.length < 2 || hyp(p.x - q.x, p.y - q.y) > 1e-6; });
  if (P.length < 3) return [];
  if (area(P.map(p => [p.x, p.y])) * sg < 0) { const M = P.map(p => p.m); P = P.reverse(); const n = P.length; P.forEach((p, i) => { p.m = M[(2 * n - 2 - i) % n]; }); }   // körüljárás: az anyag bal kézre (az oldal jelzője az új kezdőpontra kerül)
  const n = P.length, e = P.map((a, i) => { const b = P[(i + 1) % n], l = hyp(b.x - a.x, b.y - a.y); return [(b.x - a.x) / l, (b.y - a.y) / l]; });
  if (o) {   // minden oldal kifelé tolva; a tengelyen fekvő oldal marad
    const s = P.map((a, i) => (a.x < 1e-6 && P[(i + 1) % n].x < 1e-6 ? 0 : o));
    P = P.map((p, i) => {
      const a = e[(i + n - 1) % n], b = e[i], sa = s[(i + n - 1) % n], sb = s[i], D = a[0] * b[1] - a[1] * b[0], qa = [p.x + a[1] * sa, p.y - a[0] * sa], qb = [p.x + b[1] * sb, p.y - b[0] * sb];
      let x, y; if (Math.abs(D) < 1e-3) { x = (qa[0] + qb[0]) / 2; y = (qa[1] + qb[1]) / 2; } else { const t = ((qb[0] - qa[0]) * b[1] - (qb[1] - qa[1]) * b[0]) / D; x = qa[0] + a[0] * t; y = qa[1] + a[1] * t; }
      return { ...p, x: Math.max(0, x), y, r: p.r ? Math.max(0, p.r + (D > 0 ? o : -o)) : 0 };
    });
  }
  // egy oldalon két lekerekítés összesen legfeljebb az oldal hossza lehet
  const t = P.map((p, i) => { const a = e[(i + n - 1) % n], b = e[i], th = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1]))); return p.r ? p.r * Math.tan(th / 2) : p.c || 0; }), len = P.map((a, i) => { const b = P[(i + 1) % n]; return hyp(b.x - a.x, b.y - a.y); });
  const f = t.map((v, i) => { let k = 1; for (const j of [(i + n - 1) % n, i]) { const w = t[j] + t[(j + 1) % n]; if (w > len[j] && w > 0) k = Math.min(k, len[j] / w); } return k; });
  const out = [];
  P.forEach((p, i) => {
    const a = e[(i + n - 1) % n], b = e[i], T = t[i] * f[i], prev = P[(i + n - 1) % n].m; if (T < 1e-4) { out.push([p.x, p.y, p.m]); return; }
    const A = [p.x - a[0] * T, p.y - a[1] * T], B = [p.x + b[0] * T, p.y + b[1] * T], mm = prev && p.m ? 1 : 0;
    if (p.r) {
      const D = a[0] * b[1] - a[1] * b[0], R = p.r * f[i], s = D > 0 ? 1 : -1, cx = A[0] - a[1] * R * s, cy = A[1] + a[0] * R * s, a0 = Math.atan2(A[1] - cy, A[0] - cx); let da = Math.atan2(B[1] - cy, B[0] - cx) - a0; da = Math.atan2(Math.sin(da), Math.cos(da));
      const k = Math.max(2, Math.min(90, Math.ceil(Math.abs(da) / Math.min(Math.PI / 24, 2 * Math.acos(Math.max(0.9, 1 - 0.01 / Math.max(R, 0.02)))))));
      for (let j = 0; j < k; j++) out.push([Math.max(0, cx + R * Math.cos(a0 + da * j / k)), cy + R * Math.sin(a0 + da * j / k), mm]);
    } else out.push([A[0], A[1], mm]);
    out.push([B[0], B[1], p.m]);
  });
  return out;
}
// Offset a rajzolt pontokon: a kiválasztott oldalak merőlegesen o mm-rel kifelé (o < 0: befelé) mozdulnak, a lekerekítések sugara és a letörések mérete igazodik.
// l: hurok, vagy null: az egész alak; from, to: az első és az utolsó pont a szakaszon (nélkülük az egész hurok). A tengelyen fekvő oldal marad.
export function offsetBlank(b, o, l = null, from = null, to = null) {
  const raw = b.loops.map(P => P.map(p => [num(p.d) / 2, num(p.z)])), big = { error: 'Ekkora offset itt nem fér el, egy oldal eltűnne vagy megfordulna. Adj meg kisebb távolságot, vagy töröld előbb a rövid oldalt.' }, out = [];
  for (let k = 0; k < b.loops.length; k++) {
    const P = b.loops[k], X = raw[k], n = P.length; if ((l != null && l !== k) || n < 3) { out.push(P); continue; }
    const hole = raw.reduce((c, Q, j) => c + (j !== k && Q.length > 2 && inPoly(Q, (X[0][0] + X[1][0]) / 2, (X[0][1] + X[1][1]) / 2) ? 1 : 0), 0) % 2, w = (area(X) > 0 ? 1 : -1) * (hole ? -1 : 1);
    const inR = i => from == null || (from < to ? i >= from && i < to : i >= from || i < to), E = X.map((p, i) => { const q = X[(i + 1) % n], L = hyp(q[0] - p[0], q[1] - p[1]) || 1; return [(q[0] - p[0]) / L, (q[1] - p[1]) / L]; }), sh = X.map((p, i) => (!inR(i) || (p[0] < 1e-6 && X[(i + 1) % n][0] < 1e-6) ? 0 : o * w));
    const N = [], at = [];   // at[i]: az i. oldal kezdő- és végpontja az új pontok közt
    for (let i = 0; i < n; i++) {
      const j = (i + n - 1) % n, A = E[j], B = E[i], sa = sh[j], sb = sh[i], p = X[i], D = A[0] * B[1] - A[1] * B[0], co = A[0] * B[0] + A[1] * B[1], qa = [p[0] + A[1] * sa, p[1] - A[0] * sa], qb = [p[0] + B[1] * sb, p[1] - B[0] * sb], put = (x, y, q) => N.push({ ...q, d: rnd(2 * Math.max(0, x)), z: rnd(y) }) - 1;
      if (Math.abs(D) < 1e-3) { if (Math.abs(sa - sb) < 1e-9) { const m = put((qa[0] + qb[0]) / 2, (qa[1] + qb[1]) / 2, P[i]); (at[j] ||= {}).b = m; (at[i] ||= {}).a = m; } else { const { r, c, m: mk, ...q } = P[i]; (at[j] ||= {}).b = put(...qa, q); (at[i] ||= {}).a = put(...qb, mk ? { ...q, m: 1 } : q); } continue; }
      const t = ((qb[0] - qa[0]) * B[1] - (qb[1] - qa[1]) * B[0]) / D, q = { ...P[i] };
      if (sa === sb && sa) { const s = Math.sign(D) * sa, h = Math.acos(Math.max(-1, Math.min(1, co))) / 2; if (num(q.r)) { q.r = rnd(Math.max(0, num(q.r) + s)); if (!q.r) delete q.r; } else if (num(q.c)) { q.c = rnd(Math.max(0, num(q.c) + s * (1 / Math.cos(h) - 1) / Math.sin(h))); if (!q.c) delete q.c; } }
      const m = put(qa[0] + A[0] * t, qa[1] + A[1] * t, q); (at[j] ||= {}).b = m; (at[i] ||= {}).a = m;
    }
    for (let i = 0; i < n; i++) { const a = N[at[i].a], c = N[at[i].b]; if ((c.d - a.d) / 2 * E[i][0] + (c.z - a.z) * E[i][1] < 1e-3) return big; }
    out.push(N);
  }
  const r = { ...b, loops: out }, e = blankError(r); return e && !blankError(b) ? big : { b: r };
}
// a számoláshoz és a rajzhoz: hurkok [r, z, megmunkált]; az elsőnél (külső) az anyag belül, a benne lévőknél kívül
const inPoly = (P, x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
export function blankLoops(b) {
  const raw = b.loops.filter(l => l.length > 2).map(l => l.map(p => [num(p.d) / 2, num(p.z)]));
  return b.loops.filter(l => l.length > 2).map((l, i) => { const hole = raw.reduce((k, P, j) => k + (j !== i && inPoly(P, (raw[i][0][0] + raw[i][1][0]) / 2, (raw[i][0][1] + raw[i][1][1]) / 2) ? 1 : 0), 0) % 2; return expand(l, num(b.off), hole ? -1 : 1).map(p => [p[0], p[1] + num(b.dz), p[2]]); }).filter(l => l.length > 2);
}
// hiba szövege, vagy null
export function blankError(b) {
  const L = blankLoops(b); if (!L.length) return 'Legalább három pont kell.';
  const S = L.flatMap((P, l) => P.map((a, i) => [a, P[(i + 1) % P.length], l, i, P.length])), o = (a, b2, c) => (b2[0] - a[0]) * (c[1] - a[1]) - (b2[1] - a[1]) * (c[0] - a[0]);
  if (S.length < 2500) for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) {
    const [a, c, l, k, n] = S[i], [p, q, l2, k2] = S[j]; if (l === l2 && (k2 === k + 1 || (k === 0 && k2 === n - 1))) continue;
    if (Math.max(a[0], c[0]) < Math.min(p[0], q[0]) || Math.max(p[0], q[0]) < Math.min(a[0], c[0]) || Math.max(a[1], c[1]) < Math.min(p[1], q[1]) || Math.max(p[1], q[1]) < Math.min(a[1], c[1])) continue;
    if (o(a, c, p) * o(a, c, q) < -1e-9 && o(p, q, a) * o(p, q, c) < -1e-9) return b.plan ? `${l === l2 ? 'A kontúr keresztezi önmagát' : 'Két kontúr keresztezi egymást'}, X${((a[0] + c[0]) / 2 - PLAN0).toFixed(1)} Y${((a[1] + c[1]) / 2).toFixed(1)} körül.` : `${l === l2 ? 'A kontúr keresztezi önmagát' : 'Két test vonala keresztezi egymást'}, Ø${(a[0] + c[0]).toFixed(1)} Z${((a[1] + c[1]) / 2).toFixed(1)} körül.`;
  }
  if (Math.abs(area(L[0])) < 1e-3) return 'Az alaknak nincs területe.';
  return null;
}
const memo = new WeakMap();
export function blankStock(b) {
  if (!b || b.none) return null; if (memo.has(b)) return memo.get(b);
  let st = null;
  if (!blankError(b)) { const loops = crumbs(blankLoops(b)); let R = 0, Ri = Infinity, z0 = Infinity, z1 = -Infinity; for (const P of loops) for (const [r, z] of P) { R = Math.max(R, r); Ri = Math.min(Ri, r); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } st = { R, Ri: Ri < 1e-6 ? 0 : Ri, z0, z1, loops }; }
  memo.set(b, st); return st;
}
// ---- marón, felülnézetben rajzolt alak: { kind: 'plan', loops: [[{ x, y, r | c, q }]], off, z: felső Z, h: magasság }. Az első kontúron belül rajzolt kontúr lyuk
// A rajzoló és az offset ugyanaz, mint a forgástestnél: az X messze eltolva kerül a sugár helyére, így a tengely szabályai nem szólnak bele
export const PLAN0 = 10000;
const planPt = p => { const { d, z, m, ...o } = cleanPt({ ...p, d: 0, z: 0 }); return { x: rnd(num(p.x)), y: rnd(num(p.y)), ...o }; };
export const planIn = b => ({ name: b.name || '', off: num(b.off), dz: 0, plan: 1, loops: (b.loops || []).map(l => l.map(p => cleanPt({ ...p, d: 2 * (num(p.x) + PLAN0), z: num(p.y) }))) });
export const planOut = (s, z, h) => ({ kind: 'plan', name: s.name || '', off: num(s.off), z: num(z), h: num(h), loops: s.loops.filter(l => l.length > 2).map(l => l.map(p => planPt({ ...p, x: num(p.d) / 2 - PLAN0, y: num(p.z) }))) });
export const planLoops = b => { const q = planIn(b); return blankError(q) ? [] : blankLoops(q).map(P => P.map(p => [p[0] - PLAN0, p[1]])); };
// Átfordítás a második felfogáshoz: a darab tükrözve, a legnagyobb Z-je a megadott helyre kerül
export function flipBlank(b, top = 0) {
  const base = { ...b, off: 0, dz: 0 }, zs = blankLoops({ ...b }).flat().map(p => p[1]), lo = Math.min(...zs);   // a tükrözés után ez lesz felül
  const loops = b.loops.map(l => { const n = l.length; return l.map((_, i) => { const p = l[n - 1 - i], q = l[(2 * n - 2 - i) % n], o = cleanPt({ ...p, z: -(num(p.z) + num(b.dz)) + lo + top }); delete o.m; if (q.m) o.m = 1; return o; }); });
  return { ...base, off: num(b.off), loops };
}
// apró szakaszokra bontott lekerekítések visszaalakítása egy sarokponttá, sugárral, hogy a mentett darab is szerkeszthető legyen
function roundCorners(Q) {
  const dir = (a, b) => { const l = hyp(b.x - a.x, b.y - a.y) || 1; return [(b.x - a.x) / l, (b.y - a.y) / l]; };
  for (let g = 0; g < 200; g++) {
    const n = Q.length, at = i => Q[((i % n) + n) % n]; let best = null;
    for (let i = 0; i < n; i++) {
      if (at(i).r) continue; const p = at(i - 1), a = dir(p, at(i)); let last = a, turn = 0, sg = 0;
      for (let j = i + 1; j < i + Math.min(n - 2, 90); j++) {
        if (at(j).r) break; const e = dir(at(j - 1), at(j)), w = Math.atan2(last[0] * e[1] - last[1] * e[0], last[0] * e[0] + last[1] * e[1]); if (Math.abs(w) > 0.6 || (sg && w * sg < -0.02)) break; if (!sg && Math.abs(w) > 0.02) sg = Math.sign(w); turn += w; last = e;
        if (j - i < 3 || j - i <= (best ? best.j - best.i : 0)) continue;
        const b = dir(at(j), at(j + 1)), D = a[0] * b[1] - a[1] * b[0], th = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1]))); if (Math.abs(D) < 0.09 || Math.abs(turn) > 2.9 || Math.abs(Math.atan2(last[0] * b[1] - last[1] * b[0], last[0] * b[0] + last[1] * b[1])) > 0.3) continue;   // az ív végén is érintőlegesen folytatódik
        const A = at(i), B = at(j), t = ((B.x - A.x) * b[1] - (B.y - A.y) * b[0]) / D, u = ((B.x - A.x) * a[1] - (B.y - A.y) * a[0]) / D; if (t <= 0 || u >= 0 || Math.abs(t + u) > 0.2 + 0.05 * t) continue;
        const T = (t - u) / 2, R = T / Math.tan(th / 2), s = Math.sign(D), X = { x: A.x + a[0] * t, y: A.y + a[1] * t }, cx = X.x - a[0] * T - a[1] * R * s, cy = X.y - a[1] * T + a[0] * R * s;
        const m = at(i).m; let ok = !!m === !!(at(i - 1).m && at(j).m); for (let k = i; ok && k <= j; k++) { if (Math.abs(hyp(at(k).x - cx, at(k).y - cy) - R) > Math.min(0.03, R * 0.015) || (k < j && !at(k).m !== !m)) ok = false; }
        if (ok) best = { i, j, X, R };
      }
    }
    if (!best) return Q;
    const { i, j, X, R } = best, N = [{ ...X, r: Math.abs(R - Math.round(R * 2) / 2) < 0.07 ? Math.round(R * 2) / 2 : Math.round(R * 100) / 100, m: at(j).m }]; for (let k = j + 1; k < i + n; k++) N.push(at(k)); Q = N;
  }
  return Q;
}
// a megmaradt darab körvonalából [r, z, nyers] szerkeszthető alak: a fölösleges pontok nélkül
// a nagy darab mellett 1 mm²-nél kisebb külön hurok: leeső szilánk vagy a rács apró hézaga, nem az alkatrész része
const crumbs = L => { const A = L.map(P => Math.abs(area(P))), m = Math.max(0, ...A); return m > 1000 ? L.filter((_, i) => A[i] >= 1) : L; };
export function blankFromOutline(loops, name = '') {
  const keep = crumbs(loops).map(o => [o, Math.abs(area(o))]).filter(q => q[1] > 0.05).sort((a, b) => b[1] - a[1]).map(q => q[0]);
  return { name, off: 0, dz: 0, loops: keep.map(o => {
    const n = o.length; let s = 0; for (let i = 0; i < n; i++) if (!!o[i][2] !== !!o[(i + n - 1) % n][2]) { s = i; break; }
    const P = [...Array(n + 1)].map((_, i) => o[(s + i) % n]), out = [];
    const rec = (a, b) => { let m = 0, w = -1; const dx = P[b][0] - P[a][0], dy = P[b][1] - P[a][1], l = hyp(dx, dy); for (let i = a + 1; i < b; i++) { const e = l > 1e-6 ? Math.abs((P[i][0] - P[a][0]) * dy - (P[i][1] - P[a][1]) * dx) / l : hyp(P[i][0] - P[a][0], P[i][1] - P[a][1]); if (e > m) { m = e; w = i; } } if (m > 0.005) { rec(a, w); out.push(w); rec(w, b); } };
    for (let i = 0; i < n;) { let j = i + 1; while (j < n && !!P[j][2] === !!P[i][2]) j++; out.push(i); rec(i, j); i = j; }
    return roundCorners(out.map(i => ({ x: P[i][0], y: P[i][1], m: P[i][2] ? 0 : 1 }))).map(p => cleanPt({ d: 2 * p.x, z: p.y, r: p.r, m: p.m }));
  }).filter(l => l.length > 2) };
}
export const ringBlank = (D, d, z0, z1, name = '') => ({ name, off: 0, dz: 0, loops: [[{ d, z: z0 }, { d: D, z: z0 }, { d: D, z: z1 }, { d, z: z1 }].map(cleanPt)] });

// ---- egyszerű nyersdarabok: { kind: 'rod' | 'tube', d, l, z, di }, { kind: 'box' | 'cyl', x0, x1, y0, y1, d, cx, cy, z, h, hd, hx, hy }, { kind: 'xrod', d, di, x0, x1, cy, cz } (X irányban fekvő rúd, osztófejhez), { kind: 'none' }; a rajzolt alaknak nincs kind mezője
export const isDrawn = b => !!b && !b.kind;
// esztergán: a stock.js darabja (stockOf bemenete), vagy null
export function latheDef(b) {
  if (!b || !b.kind) return null; if (b.kind === 'rod' || b.kind === 'tube') return { on: true, d: num(b.d), l: num(b.l), di: b.kind === 'tube' ? num(b.di) : 0, z: num(b.z) };
  return b.kind === 'cyl' && Math.abs(num(b.cx)) + Math.abs(num(b.cy)) < 1e-6 ? { on: true, d: num(b.d), l: num(b.h), di: num(b.hx) || num(b.hy) ? 0 : num(b.hd), z: num(b.z) } : null;
}
// marón: a millBase darabja, vagy null
// kin: a gép A forgáspontja; a fekvő rúd tengelye alapból ezen megy át
export function millDef(b, kin) {
  if (!b || !b.kind || b.kind === 'none') return null; if (b.kind === 'rod' || b.kind === 'tube') return { shape: 'cyl', d: num(b.d), cx: 0, cy: 0, z: num(b.z), h: num(b.l), hd: b.kind === 'tube' ? num(b.di) : 0, hx: 0, hy: 0 };
  if (b.kind === 'xrod') { const x0 = Math.min(num(b.x0), num(b.x1)), x1 = Math.max(num(b.x0), num(b.x1)); return { shape: 'xrod', d: num(b.d), hd: num(b.di), cy: num(b.cy ?? (kin && kin.pivotY)), cz: num(b.cz ?? (kin && kin.pivotZ)), x0, x1, h: x1 - x0 }; }
  return { ...b, shape: b.kind };
}
