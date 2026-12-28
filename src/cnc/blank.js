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
  if (j.v > 1) throw new Error('az alak-fájl újabb programmal készült');
  const loops = j.loops.filter(Array.isArray).map(l => l.slice(0, 5000).map(cleanPt)).filter(l => l.length > 2); if (!loops.length) throw new Error('nincs benne alak');
  return { name: String(j.name || ''), loops, off: num(j.off), dz: num(j.dz) };
}
export function blankText(b) {
  const L = b.loops.filter(l => l.length > 2).map(l => '    [\n' + l.map(p => '      ' + JSON.stringify(cleanPt(p))).join(',\n') + '\n    ]').join(',\n');
  return `{\n  "format": "chipline-alak",\n  "v": 1,\n  "name": ${JSON.stringify(b.name || '')},\n  "off": ${rnd(num(b.off))},\n  "dz": ${rnd(num(b.dz))},\n  "loops": [\n${L}\n  ]\n}\n`;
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
    if (o(a, c, p) * o(a, c, q) < -1e-9 && o(p, q, a) * o(p, q, c) < -1e-9) return `${l === l2 ? 'A kontúr keresztezi önmagát' : 'Két test vonala keresztezi egymást'}, Ø${(a[0] + c[0]).toFixed(1)} Z${((a[1] + c[1]) / 2).toFixed(1)} körül.`;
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
