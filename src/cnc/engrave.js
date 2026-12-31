// Gravírozás: vonalas rajz (egyenesek, ívek, szöveg), DXF beolvasás, és belőle marópálya.
// Alakzat: { k: 'path', p: [[x, y, b], …], c: zárt-e } vagy { k: 'text', s, x, y, h, a }. b: a pontból induló szakasz domborulata (a negyed szög tangense,
// + az óramutatóval ellentétes ív), mint a DXF-ben; így a körívek a programban is ívek maradnak.
import { fit } from './imgtrace.js';
const D2R = Math.PI / 180, hyp = Math.hypot, r4 = v => Math.round(v * 1e4) / 1e4 + 0;

// ---- ívek ----
export function arcOf(p, q) {   // középpont, sugár, kezdő- és elfordulási szög; egyenesnél null
  const b = p[2] || 0, dx = q[0] - p[0], dy = q[1] - p[1], l = hyp(dx, dy); if (Math.abs(b) < 1e-6 || l < 1e-9) return null;
  const w = 4 * Math.atan(b), h = l * (1 - b * b) / (4 * b), x = (p[0] + q[0]) / 2 - dy / l * h, y = (p[1] + q[1]) / 2 + dx / l * h; return { x, y, r: hyp(p[0] - x, p[1] - y), a: Math.atan2(p[1] - y, p[0] - x), w };
}
export const segsOf = s => { const n = s.p.length; return Array.from({ length: s.c ? n : n - 1 }, (_, i) => [s.p[i], s.p[(i + 1) % n]]); };
// a szakasz pontjai rajzoláshoz (a kezdőpont nélkül)
export function flat(p, q, tol = .02) { const g = arcOf(p, q); if (!g) return [[q[0], q[1]]]; const n = Math.max(2, Math.ceil(Math.abs(g.w) / Math.max(.05, 2 * Math.acos(Math.max(-1, 1 - tol / g.r)) || .05))); return Array.from({ length: n }, (_, i) => (i === n - 1 ? [q[0], q[1]] : [g.x + g.r * Math.cos(g.a + g.w * (i + 1) / n), g.y + g.r * Math.sin(g.a + g.w * (i + 1) / n)])); }
export const circle = (x, y, r) => ({ k: 'path', c: true, p: [[x + r, y, 1], [x - r, y, 1]] });
// sima görbe a megadott pontokon át (centripetális Catmull–Rom), egyenesekre és ívekre illesztve
export function splinePath(q, c) {
  const n = q.length; if (n < 3) return q.map(p => [p[0], p[1]]); const at = i => (c ? q[(i + n) % n] : i < 0 ? [2 * q[0][0] - q[1][0], 2 * q[0][1] - q[1][1]] : i >= n ? [2 * q[n - 1][0] - q[n - 2][0], 2 * q[n - 1][1] - q[n - 2][1]] : q[i]), P = [[q[0][0], q[0][1]]];
  for (let i = 0; i < (c ? n : n - 1); i++) {
    const [a, b, d, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)], k = (u, v) => Math.max(1e-6, Math.sqrt(hyp(u[0] - v[0], u[1] - v[1]))), t1 = k(a, b), t2 = t1 + k(b, d), t3 = t2 + k(d, e), m = Math.max(8, Math.min(60, Math.ceil(hyp(d[0] - b[0], d[1] - b[1]) / .15))), mix = (u, v, x, y, t) => [0, 1].map(j => (u[j] * (y - t) + v[j] * (t - x)) / (y - x));
    for (let j = 1; j <= m; j++) { const t = t1 + (t2 - t1) * j / m, A = mix(a, b, 0, t1, t), B = mix(b, d, t1, t2, t), D = mix(d, e, t2, t3, t); P.push(mix(mix(A, B, 0, t2, t), mix(B, D, t1, t3, t), t1, t2, t)); }
  }
  if (c) P.pop(); return fit({ c: !!c, p: P }, .006).p;
}
// kézzel húzott vonal pontjai: remegés nélkül, annyi ponttal, amennyi tol eltérésen belül elég
export function smoothPoints(P, tol, c) {
  let p = P.filter((q, i) => !i || hyp(q[0] - P[i - 1][0], q[1] - P[i - 1][1]) > tol * .2); for (let k = 0; k < 3; k++) p = p.map((q, i) => { const a = p[i - 1], b = p[i + 1]; return a && b ? [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4] : q; }); if (p.length < 3) return p;
  const keep = new Set([0, p.length - 1]), S = [[0, p.length - 1]]; while (S.length) { const [a, b] = S.pop(), l = hyp(p[b][0] - p[a][0], p[b][1] - p[a][1]); let m = tol, k = -1; for (let i = a + 1; i < b; i++) { const d = l < 1e-9 ? hyp(p[i][0] - p[a][0], p[i][1] - p[a][1]) : Math.abs((p[b][0] - p[a][0]) * (p[a][1] - p[i][1]) - (p[a][0] - p[i][0]) * (p[b][1] - p[a][1])) / l; if (d > m) { m = d; k = i; } } if (k > 0) { keep.add(k); S.push([a, k], [k, b]); } }
  const o = p.filter((_, i) => keep.has(i)).map(q => [r4(q[0]), r4(q[1])]); if (c && o.length > 3) o.pop(); return o;
}
// a görbe pontjai változtak: q a megadott pontok, p a belőlük számolt vonal
export const rebuild = s => { if (s.q) s.p = splinePath(s.q, s.c); return s; };
export const arcPath = (x, y, r, a, w) => { if (Math.abs(w) > 359.99) return circle(x, y, r); const n = Math.abs(w) > 180 ? 2 : 1, b = Math.tan(w * D2R / n / 4); return { k: 'path', c: false, p: Array.from({ length: n + 1 }, (_, i) => { const t = (a + w * i / n) * D2R; return [x + r * Math.cos(t), y + r * Math.sin(t), i < n ? b : 0]; }) }; };
// hasonlósági leképezés: M = [a, b, c, d, e, f] (x' = a·x + c·y + e, y' = b·x + d·y + f)
export const about = (x, y, k, deg = 0) => { const c = Math.cos(deg * D2R) * k, s = Math.sin(deg * D2R) * k; return [c, s, -s, c, x - c * x + s * y, y - s * x - c * y]; };
const ap = (M, p) => [M[0] * p[0] + M[2] * p[1] + M[4], M[1] * p[0] + M[3] * p[1] + M[5]];
export function move(s, M) {
  const det = M[0] * M[3] - M[1] * M[2]; if (s.k === 'text' && det > 0) { const [x, y] = ap(M, [s.x, s.y]); return { ...s, x, y, ...(s.cv ? { cv: move({ k: 'path', ...s.cv }, M), of: (s.of || 0) * Math.sqrt(det), st: (s.st || 0) * Math.sqrt(det) } : {}), h: s.h * Math.sqrt(det), ...(s.w ? { w: s.w * Math.sqrt(det) } : {}), ...(s.bh ? { bh: s.bh * Math.sqrt(det) } : {}), a: r4((s.a || 0) + (s.cv ? 0 : Math.atan2(M[1], M[0]) / D2R)) }; }
  return s.k === 'text' ? textPaths(s).map(q => move(q, M)) : { ...s, ...(s.q ? { q: s.q.map(p => ap(M, p)) } : {}), p: s.p.map(p => { const q = ap(M, p); return p[2] ? [...q, det < 0 ? -p[2] : p[2]] : q; }) };
}
export function bounds(list) {
  let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity; const put = (x, y) => { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y); };
  for (const s of toPaths(list)) { put(s.p[0][0], s.p[0][1]); for (const [p, q] of segsOf(s)) { put(q[0], q[1]); const g = arcOf(p, q); if (g) for (let k = 0; k < 4; k++) { const t = k * Math.PI / 2, u = (((g.w > 0 ? t - g.a : g.a - t) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); if (u <= Math.abs(g.w)) put(g.x + g.r * Math.cos(t), g.y + g.r * Math.sin(t)); } } }
  return a <= b ? [a, b, c, d] : null;
}

// ---- egyvonalas betűk: 6 egység magas nagybetű. c / a: negyed ív balra / jobbra, C / A: félkör, *szám: domborulat ----
const G = {
  A: '0,0 2,6 4,0;.667,2 3.333,2', B: '0,0 0,6 2.5,6A 2.5,3.2 0,3.2;2.5,3.2A 2.5,0 0,0', C: '4,4c 2,6c 0,4 0,2c 2,0c 4,2', D: '0,0 0,6 2,6a 4,4 4,2a 2,0 0,0', E: '4,0 0,0 0,6 4,6;0,3 3,3', F: '0,0 0,6 4,6;0,3 3,3', G: '4,4c 2,6c 0,4 0,2c 2,0c 4,2 4,3 2.5,3', H: '0,0 0,6;4,6 4,0;0,3 4,3', I: '0,0 0,6', J: '0,1.5c 1.5,0c 3,1.5 3,6', K: '0,0 0,6;4,6 0,2;1.333,3.333 4,0', L: '0,6 0,0 3.5,0', M: '0,0 0,6 2.5,2 5,6 5,0', N: '0,0 0,6 4,0 4,6', O: '2,6c 0,4 0,2c 2,0c 4,2 4,4c 2,6', P: '0,0 0,6 2.5,6A 2.5,3 0,3', Q: '2,6c 0,4 0,2c 2,0c 4,2 4,4c 2,6;2.5,1.5 4,0', R: '0,0 0,6 2.5,6A 2.5,3 0,3;2,3 4,0', S: '4,4.5c 2.5,6 1.5,6C 1.5,3 2.5,3A 2.5,0 1.5,0a 0,1.5', T: '0,6 4,6;2,6 2,0', U: '0,6 0,2c 2,0c 4,2 4,6', V: '0,6 2,0 4,6', W: '0,6 1.5,0 3,5 4.5,0 6,6', X: '0,0 4,6;0,6 4,0', Y: '0,6 2,3 4,6;2,3 2,0', Z: '0,6 4,6 0,0 4,0',
  0: '1.5,6c 0,4.5 0,1.5c 1.5,0c 3,1.5 3,4.5c 1.5,6', 1: '0,4.5 1.5,6 1.5,0', 2: '0,4.5a 1.5,6a 3,4.5*-.15 2.4,3 0,0 3,0', 3: '0,4.5a 1.5,6A 1.5,3A 1.5,0a 0,1.5', 4: '2.5,0 2.5,6 0,1.8 3.5,1.8', 5: '3,6 0,6 0,3.4 1.3,3.4A 1.3,0 0,0', 6: '2.6,6*.22 0,1.5C 3,1.5C 0,1.5', 7: '0,6 3,6 1,0', 8: '1.5,3.2A 1.5,6A 1.5,3.2C 1.5,0C 1.5,3.2', 9: '.4,0*.22 3,4.5C 0,4.5C 3,4.5',
  // kisbetűk: csak a méretezett rajzokon (lc), a gravírozás nagybetűs
  a: '1.6,4c 0,2.4 0,1.6c 1.6,0c 3.2,1.6 3.2,2.4c 1.6,4;3.2,4 3.2,0', b: '0,6 0,0;1.6,4c 0,2.4 0,1.6c 1.6,0c 3.2,1.6 3.2,2.4c 1.6,4', c: '2.9,3.4*.3 1.6,4c 0,2.4 0,1.6c 1.6,0*.3 2.9,.6', d: '1.6,4c 0,2.4 0,1.6c 1.6,0c 3.2,1.6 3.2,2.4c 1.6,4;3.2,6 3.2,0', e: '0,2.1 3.2,2.1 3.2,2.4c 1.6,4c 0,2.4 0,1.6c 1.6,0*.3 2.9,.6', f: '2.2,6c .8,4.6 .8,0;0,4 2.2,4', g: '1.6,4c 0,2.4 0,1.6c 1.6,0c 3.2,1.6 3.2,2.4c 1.6,4;3.2,4 3.2,-.4a 1.6,-2*-.3 .3,-1.4', h: '0,6 0,0;0,2.4a 1.6,4a 3.2,2.4 3.2,0', i: '0,0 0,4;0,5.4 0,5.8', ı: '0,0 0,4', j: '1.1,4 1.1,-.9a 0,-2;1.1,5.4 1.1,5.8', k: '0,6 0,0;2.8,4 0,1.4;1,2.33 3,0', l: '0,6 0,0', m: '0,4 0,0;0,2.6a 1.4,4a 2.8,2.6 2.8,0;2.8,2.6a 4.2,4a 5.6,2.6 5.6,0', n: '0,4 0,0;0,2.4a 1.6,4a 3.2,2.4 3.2,0', o: '1.6,4c 0,2.4 0,1.6c 1.6,0c 3.2,1.6 3.2,2.4c 1.6,4', p: '0,4 0,-2;1.6,4c 0,2.4 0,1.6c 1.6,0c 3.2,1.6 3.2,2.4c 1.6,4', q: '1.6,4c 0,2.4 0,1.6c 1.6,0c 3.2,1.6 3.2,2.4c 1.6,4;3.2,4 3.2,-2', r: '0,4 0,0;0,2.4a 1.6,4*-.15 2.2,3.9', s: '2.6,3.4*.3 1.5,4 1,4C 1,2 1.6,2A 1.6,0 1.1,0*-.3 0,.6', t: '.8,5.6 .8,1.4c 2.2,0;0,4 2.2,4', u: '0,4 0,1.6c 1.6,0c 3.2,1.6;3.2,4 3.2,0', v: '0,4 1.6,0 3.2,4', w: '0,4 1.2,0 2.4,3.4 3.6,0 4.8,4', x: '0,0 3,4;0,4 3,0', y: '0,4 1.6,0;3.2,4 .8,-2', z: '0,4 3,4 0,0 3,0',
  '±': '0,3.6 3,3.6;1.5,2.1 1.5,5.1;0,.8 3,.8', '-': '0,3 2.5,3', '–': '0,3 3.5,3', '+': '0,3 3,3;1.5,1.5 1.5,4.5', '.': '0,0 0,.4', ',': '.3,.4 0,-.8', ':': '0,1 0,1.4;0,3.6 0,4', ';': '.3,1.4 0,.2;.3,3.6 .3,4', '/': '0,0 3,6', '\\': '0,6 3,0', '(': '1.2,-.6*-.33 1.2,6.6', ')': '0,-.6*.33 0,6.6', '[': '1.2,-.6 0,-.6 0,6.6 1.2,6.6', ']': '0,-.6 1.2,-.6 1.2,6.6 0,6.6', '=': '0,2 3,2;0,4 3,4', _: '0,0 3.5,0', '!': '0,0 0,.4;0,1.8 0,6', '?': '0,4.5a 1.5,6a 3,4.5*-.3 1.5,2.6 1.5,1.8;1.5,0 1.5,.4', '°': '1.4,5.3C 0,5.3C 1.4,5.3', Ø: '2,6c 0,4 0,2c 2,0c 4,2 4,4c 2,6;0,-.4 4,6.4', '×': '0,1.5 3,4.5;0,4.5 3,1.5', '*': '1.5,2.5 1.5,5.5;.2,3.25 2.8,4.75;.2,4.75 2.8,3.25', '#': '.8,0 1.6,6;2.4,0 3.2,6;0,2 3.8,2;.2,4 4,4', "'": '0,5 0,6.4', '"': '0,5 0,6.4;1,5 1,6.4', '%': '0,0 4,6;1.4,5.3C 0,5.3C 1.4,5.3;4,.7C 2.6,.7C 4,.7', '&': '4,0 .6,4.2*-.7 2.4,5*-.6 1.8,3.4 .6,2.6C 1.6,0*.3 4,2',
};
const ACC = { Á: 'A1', É: 'E1', Í: 'I1', Ó: 'O1', Ö: 'O2', Ő: 'O3', Ú: 'U1', Ü: 'U2', Ű: 'U3', Ä: 'A2', á: 'a1', é: 'e1', í: 'ı1', ó: 'o1', ö: 'o2', ő: 'o3', ú: 'u1', ü: 'u2', ű: 'u3', ä: 'a2' }, B = { c: Math.SQRT2 - 1, a: 1 - Math.SQRT2, C: 1, A: -1 }, done = new Map();
function glyph(ch) {
  if (done.has(ch)) return done.get(ch); const m = ACC[ch], src = G[m ? m[0] : ch]; if (!src) return null;
  const P = src.split(';').map(l => l.split(' ').map(t => { const q = /^(-?[\d.]+),(-?[\d.]+)([caCA])?(?:\*(-?[\d.]+))?$/.exec(t); return [+q[1], +q[2], q[3] ? B[q[3]] : q[4] ? +q[4] : 0]; })); const w = Math.max(...P.flatMap(q => q.flatMap((p, i) => [p[0], ...(q[i + 1] ? flat(p, q[i + 1]).map(v => v[0]) : [])]))), x = w / 2;
  const dy = m && /[a-zı]/.test(m[0]) ? -1.8 : 0; if (m) for (const d of { 1: [[-.2, .5]], 2: [[-.8, -.8], [.8, .8]], 3: [[-.9, -.3], [.3, .9]] }[m[1]]) P.push(m[1] === '2' ? [[x + d[0], 7.1 + dy, 0], [x + d[0], 7.5 + dy, 0]] : [[x + d[0], 6.8 + dy, 0], [x + d[1], 8 + dy, 0]]);
  const g = { P, w }; done.set(ch, g); return g;
}
export const badChars = s => [...new Set([...String(s).toUpperCase()].filter(c => !/\s/.test(c) && !glyph(c)))].join('');
// t: { s, x, y, h (nagybetű magassága), a (szög), f (betűtípus, üresen a beépített egyvonalas), b, i (félkövér, dőlt), al ('l' | 'c' | 'r'), ls (sortáv a betűmagasság szorosában), sp (betűköz, ugyanúgy) }
// az x, y az első sor alapvonala, az igazítás szerinti ponton. A betűtípus körvonalát a felület adja: fontLine(szöveg, t) -> { P: vonalak egységnyi nagybetűvel, w: szélesség }
let fontLine = null; export const setFontLine = f => { fontLine = f; };
export const LS = 1.6;
// w, bh: a szövegdoboz szélessége és magassága mm-ben (elhagyva: a szöveghez igazodik), va: függőleges helye benne ('m' középen, 'b' lent)
// m: körvonal helyett 'fill' (körvonal és kitöltés) vagy 'mid' (a vonalak közepe), fp: a kitöltés sorköze mm-ben
function oneLine(line, t) {
  if (t.f) return fontLine ? fontLine(line, t) : { P: [], w: 0 }; const P = [], sp = 1.4 + (t.sp || 0) * 6; let x = 0; for (const ch of t.lc ? line : line.toUpperCase()) { const g = glyph(ch); if (!g) { x += /\s/.test(ch) ? 3 + (t.sp || 0) * 6 : 0; continue; } for (const q of g.P) { const shut = q.length > 2 && hyp(q[0][0] - q.at(-1)[0], q[0][1] - q.at(-1)[1]) < 1e-6; P.push({ c: shut, p: (shut ? q.slice(0, -1) : q).map(([u, v, b]) => [(x + u) / 6, v / 6, ...(b ? [b] : [])]) }); } x += g.w + sp; } return { P, w: Math.max(0, x - sp) / 6 };
}
// a doboz szélességére tördelt sorok; a doboznál szélesebb szó betűhatáron törik
let lineW = null; export const setLineWidth = f => { lineW = f; };
export function wrap(t) {
  const L = String(t.s).split('\n'); if (!(t.w > 0)) return L; const max = t.w / t.h + 1e-6, W = s => (t.f && lineW ? lineW(s, t) : oneLine(s, t).w), out = [];
  for (const line of L) { let cur = ''; for (const word of line.split(/ +/)) { if (!word) continue; const next = cur ? cur + ' ' + word : word; if (W(next) <= max) { cur = next; continue; } if (cur) out.push(cur); cur = word; while (cur.length > 1 && W(cur) > max) { let n = cur.length - 1; while (n > 1 && W(cur.slice(0, n)) > max) n--; out.push(cur.slice(0, n)); cur = cur.slice(n); } } out.push(cur); } return out;
}
const TOP = 1.15, LOW = .25, alignOf = t => (t.al === 'c' ? .5 : t.al === 'r' ? 1 : 0), local = t => { const a = (t.a || 0) * D2R, c = Math.cos(a) * t.h, s = Math.sin(a) * t.h; const m = t.mi ? -1 : 1; return (u, v) => [t.x + m * u * c - v * s, t.y + m * u * s + v * c]; }, tall = (t, n) => TOP + LOW + (n - 1) * (t.ls || LS), drop = (t, n) => (t.bh > 0 ? (t.bh / t.h - tall(t, n)) * (t.va === 'm' ? .5 : t.va === 'b' ? 1 : 0) : 0);
export function textPaths(t) {
  if (t.cv) return curveText(t);
  const L = wrap(t), at = local(t), k = alignOf(t), d = drop(t, L.length), out = []; L.forEach((line, n) => { const { P, w } = oneLine(line, t), v0 = -n * (t.ls || LS) - d, add = q => out.push({ k: 'path', c: q.c, p: q.p.map(([u, v, b]) => [...at(u - w * k, v + v0), ...(b ? [t.mi ? -b : b] : [])]) }); for (const q of P) add(q); if (t.m === 'fill' && t.f && P.length) for (const q of hatch(P, Math.max(.02, t.fp || .2) / t.h)) add(q); }); return out;
}
// kitöltés vízszintes sorokkal a zárt körvonalakon belül; az egymás alatti sorok, ahol lehet, egy vonallá fűzve
function hatch(P, pitch) {
  const E = []; let lo = Infinity, hi = -Infinity; for (const q of P) if (q.c) for (const [a, b] of segsOf(q)) { let o = a; for (const f of flat(a, b, .004)) { if (o[1] !== f[1]) E.push([o, f]); lo = Math.min(lo, f[1]); hi = Math.max(hi, f[1]); o = f; } }
  const n = Math.max(1, Math.floor((hi - lo) / pitch)), st = (hi - lo) / n, rows = Array.from({ length: n }, () => []); if (!E.length || n > 5000) return []; for (const [a, b] of E) { const y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]); for (let r = Math.max(0, Math.ceil((y0 - lo) / st - .5)); r < n; r++) { const y = lo + (r + .5) * st; if (y >= y1) break; if (y >= y0) rows[r].push(a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1])); } }
  const out = []; let open = []; rows.forEach((X, r) => { X.sort((a, b) => a - b); const y = lo + (r + .5) * st, next = [], used = new Set(); for (let i = 0; i + 1 < X.length; i += 2) { const [a, b] = [X[i], X[i + 1]]; if (b - a < 1e-4) continue; let g = null; for (const q of open) { if (used.has(q)) continue; const e = q.p.at(-1), near = q.dir > 0 ? b : a; if (Math.abs(near - e[0]) < 2 * st) { g = q; break; } } if (g) { used.add(g); if (g.dir > 0) g.p.push([b, y], [a, y]); else g.p.push([a, y], [b, y]); g.dir = -g.dir; } else { g = { c: false, dir: 1, p: [[a, y], [b, y]] }; out.push(g); used.add(g); } next.push(g); } open = next; }); return out;
}
// a szövegdoboz négy sarka (bal alsó, jobb alsó, jobb felső, bal felső), a szöggel együtt; full: a szöveg nem fér a dobozba
export function textBox(t) { if (t.cv) { const P = curveText({ ...t, cg: 0 }), b = bounds(P) || [t.cv.p[0][0], t.cv.p[0][0] + 1, t.cv.p[0][1], t.cv.p[0][1] + 1], Q = [[b[0], b[2]], [b[1], b[2]], [b[1], b[3]], [b[0], b[3]]]; Q.full = P.full; return Q; } const L = wrap(t), W = Math.max(.3, ...L.map(l => (t.f && lineW ? lineW(l, t) : oneLine(l, t).w))), w = t.w > 0 ? t.w / t.h : W, k = alignOf(t), at = local(t), H = tall(t, L.length), lo = TOP - (t.bh > 0 ? t.bh / t.h : H), Q = [at(-w * k, lo), at(w * (1 - k), lo), at(w * (1 - k), TOP), at(-w * k, TOP)]; if (t.mi) Q.splice(0, 4, Q[1], Q[0], Q[3], Q[2]); Q.full = t.bh > 0 && H > t.bh / t.h + .02 || t.w > 0 && W > w + .02; return Q; }
// a doboz bal felső sarka a helyén marad, miközben a mérete, a betűje vagy az igazítása változik
export function reshape(t, ch) { if (t.cv) return { ...t, ...ch }; const A = textBox(t)[3], n = { ...t, ...ch }; for (const k in n) if (n[k] === undefined) delete n[k]; const B = textBox(n)[3]; n.x += A[0] - B[0]; n.y += A[1] - B[1]; return n; }
// a legnagyobb betű, amivel a szöveg még a dobozba fér
export function fitText(t) { if (t.cv || !(t.w > 0 && t.bh > 0)) return t; let a = .1, b = t.bh; for (let i = 0; i < 22; i++) { const m = (a + b) / 2; if (textBox({ ...t, h: m }).full || wrap({ ...t, h: m }).length > String(t.s).split(/\s+/).length + String(t.s).split('\n').length) b = m; else a = m; } return reshape(t, { h: Math.floor(a * 100) / 100 }); }
// ---- szöveg görbén ----
// cv: { p, c, q? } a görbe, rv: fordított irányban, of: távolság a görbétől, st: eltolás a görbe mentén, bend: a betűk hajlanak, nem csak fordulnak, cg: a görbe is gravírozódik
// a görbe eltolt mása: hely és irány az ívhossz függvényében; a végein túl egyenesen megy tovább
function track(cv, rv, off) {
  let P = [[cv.p[0][0], cv.p[0][1]]]; for (const [a, b] of segsOf(cv)) P.push(...flat(a, b, .004)); if (rv) P = P.reverse(); P = P.filter((q, i) => !i || hyp(q[0] - P[i - 1][0], q[1] - P[i - 1][1]) > 1e-6); const n = P.length, dir = P.slice(1).map((q, i) => { const l = hyp(q[0] - P[i][0], q[1] - P[i][1]); return [(q[0] - P[i][0]) / l, (q[1] - P[i][1]) / l]; });
  const Q = P.map((q, i) => { const a = dir[i - 1] || (cv.c ? dir[n - 2] : dir[0]), b = dir[i] || (cv.c ? dir[0] : dir[n - 2]); let x = -(a[1] + b[1]), y = a[0] + b[0]; const l = hyp(x, y) || 1; x /= l; y /= l; const k = Math.max(.35, x * -a[1] + y * a[0]); return [q[0] + x * off / k, q[1] + y * off / k]; }), at = [0]; for (let i = 1; i < n; i++) at.push(at[i - 1] + hyp(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1])); const L = at[n - 1];
  // zárt görbén a kezdőhely ott van, ahol a vonal a leginkább balról jobbra halad
  let top = 0, best = -Infinity; if (cv.c) for (let i = 0; i + 1 < n; i++) { const v = dir[i][0] + (at[i + 1] - at[i]) / L * .01; if (v > best) { best = v; top = (at[i] + at[i + 1]) / 2; } }
  return { L, top, at: s => { if (cv.c) s = ((s % L) + L) % L; let a = 0, b = n - 2; while (a < b) { const m = (a + b + 1) >> 1; if (at[m] <= s) a = m; else b = m - 1; } const l = at[a + 1] - at[a] || 1e-9, t = (s - at[a]) / l; return [Q[a][0] + (Q[a + 1][0] - Q[a][0]) * t, Q[a][1] + (Q[a + 1][1] - Q[a][1]) * t]; } };
}
const memo = new Map(); export const clearText = () => memo.clear();
function curveText(t) {
  const key = JSON.stringify(t); if (memo.has(key)) return memo.get(key); const out = [], h = t.h; let full = false; const W = l => (t.f && lineW ? lineW(l, t) : oneLine(l, t).w), body = l => { const { P, w } = oneLine(l, t); return { w, P: t.m === 'fill' && t.f && P.length ? [...P, ...hatch(P, Math.max(.02, t.fp || .2) / h)] : P }; };
  String(t.s).split('\n').forEach((line, n) => {
    const C = track(t.cv, t.rv, (t.of || 0) - n * (t.ls || LS) * h), w = W(line) * h, k = alignOf(t), s0 = (t.cv.c ? C.top : C.L * k) - w * k + (t.st || 0); if (w > C.L + .01) full = true; if (!line.trim()) return;
    if (t.bend) for (const q of body(line).P) { const p = [], put = (u, v) => { const s = s0 + u * h, a = C.at(s), e = .02 * h, b = C.at(s - e), d = C.at(s + e), l = hyp(d[0] - b[0], d[1] - b[1]) || 1; p.push([a[0] - (d[1] - b[1]) / l * v * h, a[1] + (d[0] - b[0]) / l * v * h]); }; put(q.p[0][0], q.p[0][1]); for (const [a, b] of segsOf(q)) { let o = a; for (const f of flat(a, b, .002)) { const m = Math.max(1, Math.ceil(hyp(f[0] - o[0], f[1] - o[1]) / .06)); for (let i = 1; i <= m; i++) put(o[0] + (f[0] - o[0]) * i / m, o[1] + (f[1] - o[1]) * i / m); o = f; } } if (q.c) p.pop(); out.push(fit({ c: q.c, p }, Math.max(.003, Math.min(.01, h * .002)))); }
    else { let pre = ''; for (const ch of line) { pre += ch; if (!ch.trim()) continue; const g = body(ch), u = W(pre) - g.w, a = C.at(s0 + u * h), b = C.at(s0 + (u + g.w) * h), m = C.at(s0 + (u + g.w / 2) * h); let x = b[0] - a[0], y = b[1] - a[1], l = hyp(x, y); if (l < 1e-6) { const e = C.at(s0 + (u + g.w / 2) * h + .01), d = C.at(s0 + (u + g.w / 2) * h - .01); x = e[0] - d[0]; y = e[1] - d[1]; l = hyp(x, y) || 1; } x /= l; y /= l; for (const q of g.P) out.push({ k: 'path', c: q.c, p: q.p.map(([i, v, bb]) => { const e = (i - g.w / 2) * h, d = v * h; return [m[0] + e * x - d * y, m[1] + e * y + d * x, ...(bb ? [bb] : [])]; }) }); } }
  });
  if (t.cg) out.push({ k: 'path', c: !!t.cv.c, p: t.cv.p.map(p => [...p]) }); out.full = full; if (memo.size > 60) memo.delete(memo.keys().next().value); memo.set(key, out); return out;
}
// egyenes szövegből köríves: up a kör tetején, különben az alján; akkora körrel, hogy a szöveg nagyjából a harmadát foglalja el
export function onArc(t, up) { const b = bounds([t]) || [t.x, t.x, t.y, t.y], w = Math.max(b[1] - b[0], t.h * 2), r = r4(Math.max(t.h * 1.5, w / 2.2)), x = (b[0] + b[1]) / 2, y = (b[2] + b[3]) / 2, n = { ...t, al: 'c', a: 0, cv: circle(x, up ? y - r : y + r, r) }; for (const k of ['w', 'bh', 'va', 'st', 'of', 'rv']) delete n[k]; if (up) n.rv = 1; return n; }
export function onCurve(t, cv) { const c = structuredClone({ k: 'path', c: !!cv.c, p: cv.p, ...(cv.q ? { q: cv.q } : {}) }), n = { ...t, a: 0, cv: c }; for (const k of ['w', 'bh', 'va', 'st', 'of', 'rv']) delete n[k]; let A = 0; const P = [c.p[0]]; for (const [a, b] of segsOf(c)) P.push(...flat(a, b, .1)); if (c.c) { P.forEach((p, i) => { const q = P[(i + 1) % P.length]; A += p[0] * q[1] - q[0] * p[1]; }); if (A > 0) n.rv = 1; n.al = 'c'; } else if (P.at(-1)[0] < P[0][0] - 1e-6) n.rv = 1; return n; }
export function offCurve(t) { const b = bounds([{ ...t, cg: 0 }]) || [t.x, t.x, t.y, t.y], n = { ...t }; for (const k of ['cv', 'rv', 'of', 'st', 'bend', 'cg']) delete n[k]; n.x = (b[0] + b[1]) / 2; n.y = (b[2] + b[3]) / 2 - t.h / 2; n.al = 'c'; return n; }

export const toPaths = list => list.flatMap(s => (s.k === 'text' ? textPaths(s) : [s])).filter(s => s.p.length > 1);

// ---- DXF ----
const UNIT = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000, 8: 2.54e-5, 9: .0254, 10: 914.4, 13: .001, 14: 100 };
export function decodeDxf(buf) { const u = new Uint8Array(buf), h = String.fromCharCode(...u.slice(0, 22)); if (h.startsWith('AutoCAD Binary DXF')) throw new Error('Ez bináris DXF. Mentsd el szöveges (ASCII) DXF-ként.'); if (/^AC10\d\d/.test(h)) throw new Error('Ez DWG fájl. Mentsd el DXF-ként a rajzprogramból, azt meg tudom nyitni.'); try { return new TextDecoder('utf-8', { fatal: true }).decode(u); } catch { return new TextDecoder('windows-1250').decode(u); } }
export function parseDxf(text) {
  const L = String(text).split(/\r\n|\r|\n/), T = []; for (let i = 0; i + 1 < L.length; i += 2) { const c = parseInt(L[i], 10); if (Number.isNaN(c)) throw new Error('Ez nem szabályos DXF fájl.'); T.push([c, L[i + 1].trim()]); } if (!T.some(t => t[0] === 2 && t[1] === 'ENTITIES')) throw new Error('Ebben a fájlban nincs DXF rajz.');
  const own = T.some(t => t[0] === 999 && t[1] === 'ChipLine mm'); let unit = 1, noUnit = !own; const off = new Set(), blocks = new Map(), skip = {}, ents = [];
  // rekordok: típus és a hozzá tartozó kódok
  const recs = []; for (const [c, v] of T) if (c === 0) recs.push({ t: v, g: [] }); else if (recs.length) recs[recs.length - 1].g.push([c, v]);
  const one = (r, c, d = 0) => { const q = r.g.find(x => x[0] === c); return q ? parseFloat(q[1]) || 0 : d; }, str = (r, c) => { const q = r.g.find(x => x[0] === c); return q ? q[1] : ''; };
  let sec = '', blk = null, poly = null;
  for (const r of recs) {
    if (r.t === 'SECTION') { sec = str(r, 2); if (sec === 'HEADER') { const i = r.g.findIndex(g => g[0] === 9 && g[1] === '$INSUNITS'), u = i >= 0 && UNIT[+r.g[i + 1][1]]; if (u) { unit = u; noUnit = false; } } continue; }
    if (r.t === 'ENDSEC') { sec = ''; continue; } if (r.t === 'LAYER' && sec === 'TABLES') { if (one(r, 62, 7) < 0 || one(r, 70) & 1) off.add(str(r, 2)); continue; }
    if (sec === 'BLOCKS') { if (r.t === 'BLOCK') { blk = { x: one(r, 10), y: one(r, 20), e: [] }; blocks.set(str(r, 2), blk); continue; } if (r.t === 'ENDBLK') { blk = null; continue; } }
    const out = sec === 'ENTITIES' ? ents : sec === 'BLOCKS' && blk ? blk.e : null; if (!out) continue;
    if (r.t === 'POLYLINE') { poly = { ...r, v: [] }; out.push(poly); } else if (r.t === 'VERTEX') { if (poly && !(one(r, 70) & 16)) poly.v.push([one(r, 10), one(r, 20), one(r, 42)]); } else if (r.t === 'SEQEND') poly = null; else out.push(r);
  }
  if (own) off.add('MERET');   // a saját rajz méretvonalai nem a darab vonalai
  const list = [], pts = [];
  const conv = (E, M, depth, lay) => { for (const r of E) {
    const ly = str(r, 8), on = ly === '0' && lay ? lay : ly; if (off.has(on) || one(r, 60) === 1 || one(r, 67) === 1) continue;
    const N = one(r, 230, 1) < 0 ? [M[0] * -1, M[1] * -1, M[2], M[3], M[4], M[5]] : M, put = s => { for (const q of [move(s, N)].flat()) if (q.k === 'text' || q.p.length > 1) list.push(q); }, P = (a, b) => [one(r, a), one(r, b)];
    // egyenlőtlen nagyítású blokkban az ívek is pontokra bomlanak
    const even = Math.abs(hyp(M[0], M[1]) - hyp(M[2], M[3])) < 1e-6 * hyp(M[0], M[1]) && Math.abs(M[0] * M[2] + M[1] * M[3]) < 1e-6 * hyp(M[0], M[1]) ** 2, path = (p, c) => { const s = { k: 'path', c, p }; if (even || !p.some(q => q[2])) return put(s); const o = [[p[0][0], p[0][1]]]; for (const [a, b] of segsOf(s)) o.push(...flat(a, b, .005)); if (c) o.pop(); put({ k: 'path', c, p: o }); };
    if (r.t === 'LINE') path([P(10, 20), P(11, 21)], false);
    else if (r.t === 'CIRCLE') path(circle(one(r, 10), one(r, 20), one(r, 40)).p, true);
    else if (r.t === 'ARC') { const a = one(r, 50); let w = one(r, 51) - a; while (w <= 0) w += 360; const q = arcPath(one(r, 10), one(r, 20), one(r, 40), a, w); path(q.p, q.c); }
    else if (r.t === 'LWPOLYLINE') { const p = []; for (const [c, v] of r.g) if (c === 10) p.push([parseFloat(v), 0, 0]); else if (c === 20 && p.length) p[p.length - 1][1] = parseFloat(v); else if (c === 42 && p.length) p[p.length - 1][2] = parseFloat(v); if (p.length > 1) path(p, !!(one(r, 70) & 1)); }
    else if (r.t === 'POLYLINE') { if (one(r, 70) & 80) skip[r.t] = (skip[r.t] || 0) + 1; else if (r.v.length > 1) path(r.v, !!(one(r, 70) & 1)); }
    else if (r.t === 'ELLIPSE') { const [cx, cy] = P(10, 20), [ux, uy] = P(11, 21), k = one(r, 40, 1), a = one(r, 41), b0 = one(r, 42, 2 * Math.PI), f = one(r, 230, 1) < 0 ? -1 : 1; let w = b0 - a; while (w <= 1e-9) w += 2 * Math.PI; const full = w > 2 * Math.PI - 1e-6, n = Math.max(12, Math.min(240, Math.ceil(w * Math.sqrt(hyp(ux, uy) * unit / .02) / 2))), o = []; for (let i = 0; i < n + (full ? 0 : 1); i++) { const t = a + w * i / n; o.push([cx + ux * Math.cos(t) - uy * k * f * Math.sin(t), cy + uy * Math.cos(t) + ux * k * f * Math.sin(t)]); } for (const q of [move({ k: 'path', c: full, p: o }, M)].flat()) list.push(q); }
    else if (r.t === 'SPLINE') { const p = spline(r, unit); if (p && p.length > 1) { const c = hyp(p[0][0] - p.at(-1)[0], p[0][1] - p.at(-1)[1]) < 1e-6 && p.length > 3; if (c) p.pop(); for (const q of [move({ k: 'path', c, p }, M)].flat()) list.push(q); } }
    else if (r.t === 'TEXT' || r.t === 'MTEXT') { const s = (r.t === 'TEXT' ? str(r, 1) : r.g.filter(g => g[0] === 3 || g[0] === 1).map(g => g[1]).join('')).replace(/\\P/g, '\n').replace(/\\[A-Za-z][^;\\{}]*;/g, '').replace(/[{}]/g, '').replace(/%%c/gi, 'Ø').replace(/%%d/gi, '°').replace(/\\U\+([0-9A-F]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).trim(), h = one(r, 40, 2.5); if (s) { const top = r.t === 'MTEXT' && one(r, 71, 1) <= 3; put({ k: 'text', s, x: one(r, 10), y: one(r, 20) - (top ? h : 0), h, a: one(r, 50) }); } }
    else if (r.t === 'INSERT') { const b = blocks.get(str(r, 2)); if (!b || depth > 6) continue; const sx = one(r, 41, 1) || 1, sy = one(r, 42, 1) || 1, a = one(r, 50) * D2R, c = Math.cos(a), s = Math.sin(a), nc = Math.max(1, one(r, 70, 1)), nr = Math.max(1, one(r, 71, 1)); for (let i = 0; i < Math.min(100, nc); i++) for (let j = 0; j < Math.min(100, nr); j++) { const u = i * one(r, 44), v = j * one(r, 45), Q = [c * sx, s * sx, -s * sy, c * sy, one(r, 10) + c * u - s * v, one(r, 20) + s * u + c * v]; Q[4] -= Q[0] * b.x + Q[2] * b.y; Q[5] -= Q[1] * b.x + Q[3] * b.y; const R = [N[0] * Q[0] + N[2] * Q[1], N[1] * Q[0] + N[3] * Q[1], N[0] * Q[2] + N[2] * Q[3], N[1] * Q[2] + N[3] * Q[3], N[0] * Q[4] + N[2] * Q[5] + N[4], N[1] * Q[4] + N[3] * Q[5] + N[5]]; conv(b.e, R, depth + 1, on); } }
    else if (r.t === 'POINT') { const [a, b] = P(10, 20); pts.push([N[0] * a + N[2] * b + N[4], N[1] * a + N[3] * b + N[5]]); }
    else if (!/^(VIEWPORT|ATTDEF|ATTRIB|ACAD_PROXY_ENTITY)$/.test(r.t)) skip[r.t] = (skip[r.t] || 0) + 1;
    if (list.length > 40000) throw new Error('Ez a rajz túl nagy (több mint 40 000 elem). Kapcsold ki a fölösleges rétegeit, és úgy mentsd el.');
  } };
  conv(ents, [unit, 0, 0, unit, 0, 0], 0, ''); return { list: join(list), pts, noUnit, unit, skip };
}
function spline(r, unit) {
  const deg = parseInt((r.g.find(g => g[0] === 71) || [0, 3])[1], 10), all = c => r.g.filter(g => g[0] === c).map(g => parseFloat(g[1])), K = all(40), X = all(10), Y = all(20), W = all(41), n = X.length; if (n < 2 || K.length < n + deg + 1) { const fx = all(11), fy = all(21); return fx.length > 1 ? fx.map((x, i) => [x, fy[i]]) : null; }
  const at = t => { let k = deg; while (k < n - 1 && t >= K[k + 1]) k++; const d = []; for (let j = 0; j <= deg; j++) { const i = k - deg + j, w = W[i] ?? 1; d.push([X[i] * w, Y[i] * w, w]); } for (let q = 1; q <= deg; q++) for (let j = deg; j >= q; j--) { const i = k - deg + j, m = K[i + deg - q + 1] - K[i], a = m ? (t - K[i]) / m : 0; d[j] = d[j].map((v, e) => d[j - 1][e] * (1 - a) + v * a); } return [d[deg][0] / d[deg][2], d[deg][1] / d[deg][2]]; };
  // addig feleződik, amíg a húr közepe 0,01 mm-nél közelebb van a görbéhez
  const out = [at(K[deg])], cut = (a, A, b, B, lv) => { const m = (a + b) / 2, M = at(m), q = at(a + (b - a) * .27), dist = p => { const l = hyp(B[0] - A[0], B[1] - A[1]); return l < 1e-12 ? hyp(p[0] - A[0], p[1] - A[1]) : Math.abs((B[0] - A[0]) * (A[1] - p[1]) - (A[0] - p[0]) * (B[1] - A[1])) / l; }; if (lv < 10 && (lv < 1 || Math.max(dist(M), dist(q)) * unit > .01)) { cut(a, A, m, M, lv + 1); cut(m, M, b, B, lv + 1); } else out.push(B); };
  for (let k = deg; k < n; k++) if (K[k + 1] - K[k] > 1e-12) { const e = k === n - 1 ? K[k + 1] : K[k + 1]; cut(K[k], at(K[k]), e, at(e), 0); } return out;
}

// ---- összefűzés, sorrend, pálya ----
const rev = s => { const n = s.p.length, p = []; for (let i = n - 1; i >= 0; i--) { const b = s.c ? s.p[(i + n - 1) % n][2] : i ? s.p[i - 1][2] : 0; p.push([s.p[i][0], s.p[i][1], ...(b ? [-b] : [])]); } return { ...s, p }; };
// egymáshoz érő végű vonalak egy vonallá
export function join(list, tol = .01) {
  const T = list.filter(s => s.k === 'text'), S = list.filter(s => s.k !== 'text').map(s => { const p = s.p.filter((q, i) => !i || hyp(q[0] - s.p[i - 1][0], q[1] - s.p[i - 1][1]) > 1e-6); return { ...s, p }; }).filter(s => s.p.length > 1), done = S.filter(s => s.c), open = S.filter(s => !s.c), used = new Set(), grid = new Map(), key = (x, y) => Math.round(x / tol / 2) + '|' + Math.round(y / tol / 2);
  open.forEach((s, i) => { for (const e of [0, 1]) { const p = e ? s.p.at(-1) : s.p[0], k = key(p[0], p[1]); if (!grid.has(k)) grid.set(k, []); grid.get(k).push([i, e, p]); } });
  const next = (p, i0) => { const a = Math.round(p[0] / tol / 2), b = Math.round(p[1] / tol / 2); let hit = null, n = 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of grid.get((a + i) + '|' + (b + j)) || []) if (hyp(q[2][0] - p[0], q[2][1] - p[1]) <= tol) { n++; if (!used.has(q[0]) && q[0] !== i0) hit = q; } return n > 2 ? null : hit; };   // elágazásnál nem fűz tovább
  open.forEach((s, i) => { if (used.has(i)) return; used.add(i); let q = { ...s, p: s.p.map(v => [...v]) }; for (const turn of [0, 1]) { for (let g; (g = next(q.p.at(-1), i));) { used.add(g[0]); const o = g[1] ? rev(open[g[0]]) : open[g[0]], l = q.p.at(-1), h = o.p[0]; q.p[q.p.length - 1] = [l[0], l[1], ...(h[2] ? [h[2]] : [])]; q.p.push(...o.p.slice(1).map(v => [...v])); } if (hyp(q.p[0][0] - q.p.at(-1)[0], q.p[0][1] - q.p.at(-1)[1]) <= tol && (q.p.length > 3 || q.p.length === 3 && q.p.some(v => v[2]))) { q.p.pop(); q.c = true; break; } if (!turn) q = rev(q); else q = rev(q); } done.push(q); });
  return [...done, ...T];
}
export function order(list, from = [0, 0]) {
  const L = [...list], out = []; let at = from; while (L.length) { let b = null; (L.length > 2500 ? L.slice(0, 2500) : L).forEach((s, i) => { const ends = s.c ? s.p.map((p, j) => [p, j]) : [[s.p[0], 0], [s.p.at(-1), -1]]; for (const [p, j] of ends) { const d = (p[0] - at[0]) ** 2 + (p[1] - at[1]) ** 2; if (!b || d < b.d - 1e-9) b = { d, i, j }; } }); let s = L.splice(b.i, 1)[0]; if (s.c) s = { ...s, p: [...s.p.slice(b.j), ...s.p.slice(0, b.j)] }; else if (b.j < 0) s = rev(s); out.push(s); const e = s.c ? s.p[0] : s.p.at(-1); at = [e[0], e[1]]; } return out;
}
export const cutWidth = (t, d) => { if (!t) return null; const R = +t.dia || 0, tip = +t.tipDia || 0, a = parseFloat(t.param); if (t.shape === 'chamfer' || t.shape === 'drill') return Math.min(R || Infinity, tip + 2 * d * Math.tan((a > 0 && a < 180 ? a : t.shape === 'drill' ? 118 : 90) / 2 * D2R)); if (t.shape === 'ball') return d < R / 2 ? 2 * Math.sqrt(d * (R - d)) : R; return R || null; };
export const DEF = { t: 1, s: 8000, f: 400, fz: 100, d: .2, q: 0, z: 0, up: 2, safe: 50, w: 'G54', cool: true, full: true };
export function check(list, o, rel = false) {
  if (!rel && !toPaths(list).length) return 'Még nincs mit gravírozni: rajzolj vonalat, írj szöveget vagy nyiss meg egy DXF-et.'; for (const [k, n] of [['t', 'a szerszám száma'], ['s', 'a fordulat'], ['f', 'az előtolás'], ['fz', 'a Z előtolás'], ['d', 'a mélység'], ['up', 'az átállási magasság']]) if (!(o[k] > 0)) return `Hiányzik vagy nem jó ${n}.`; if (!(o.safe > o.up)) return 'A biztonsági magasság legyen nagyobb az átállási magasságnál.'; return '';
}
// a program sorai (Fanuc, Mazak EIA). o: DEF mezői; name: megjegyzés, ebből ismeri fel később a cseréhez
export const NAME = 'GRAVIROZAS';
// rel: domborzat vagy árnyalat vonalai, [[x, y, z], …], z a felső Z-től; ezek mennek előbb
export function engraveCode(list, o, name = NAME, rel = []) {
  const P = order(join(toPaths(list))), n = v => { const s = String(r3(v)); return s.includes('.') ? s.replace(/^(-?)0\./, '$1.') : s + '.'; }, out = [`(${name})`], k = Math.max(1, Math.ceil(o.d / (o.q > 0 ? o.q : o.d) - 1e-9)), Z = Array.from({ length: k }, (_, i) => o.z - (i === k - 1 ? o.d : (i + 1) * o.q)); let len = 0, any = false;
  const start = a => { if (any) out.push(`G0X${n(a[0])}Y${n(a[1])}`); else { if (o.full) out.push(`T${o.t}M6`, `G90${o.w}G17G40`, `G0X${n(a[0])}Y${n(a[1])}S${o.s}M3`, `G43Z${n(o.z + o.safe)}H${o.t}`, ...(o.cool ? ['M8'] : [])); else out.push(`G90G0X${n(a[0])}Y${n(a[1])}`); out.push(`Z${n(o.z + o.up)}`); any = true; } };
  for (const p of rel) {
    start(p[0]); let [lx, ly, lz] = [r3(p[0][0]), r3(p[0][1]), r3(p[0][2])], f = o.fz; out.push(`G1Z${n(o.z + lz)}F${n(f)}`);
    for (let i = 1; i < p.length; i++) { const X = r3(p[i][0]), Y = r3(p[i][1]), Zz = r3(p[i][2]), up = X === lx && Y === ly, g = up && Zz < lz ? o.fz : o.f; if (up && Zz === lz) continue; len += Math.hypot(X - lx, Y - ly, Zz - lz); out.push(`${X !== lx ? 'X' + n(X) : ''}${Y !== ly ? 'Y' + n(Y) : ''}${Zz !== lz ? 'Z' + n(o.z + Zz) : ''}${g !== f ? 'F' + n(g) : ''}`); f = g; lx = X; ly = Y; lz = Zz; }
    out.push(`G0Z${n(o.z + o.up)}`);
  }
  P.forEach(s => {
    start(s.p[0]); let q = s; Z.forEach((z, j) => {
      out.push(`G1Z${n(z)}F${n(o.fz)}`); let first = true, lx = r3(q.p[0][0]), ly = r3(q.p[0][1]), g = 'G1';
      for (const [u, v] of segsOf(q)) {
        const A = arcOf(u, v), X = r3(v[0]), Y = r3(v[1]); if (X === lx && Y === ly) continue; len += A ? Math.abs(A.w) * A.r : hyp(v[0] - u[0], v[1] - u[1]);
        // egészen kicsi vagy majdnem egyenes ív egyenesként megy ki, mert a kerekített középpontja már hibát adna
        const c = A && Math.abs(A.w) * A.r > .03 && A.r < 5000 && A.r > .01 ? (A.w > 0 ? 'G3' : 'G2') : 'G1', w = []; if (c !== g) w.push(c); if (c !== 'G1' || X !== lx) w.push('X' + n(X)); if (c !== 'G1' || Y !== ly) w.push('Y' + n(Y)); if (c !== 'G1') w.push('I' + n(A.x - lx), 'J' + n(A.y - ly)); g = c; if (first) { w.push('F' + n(o.f)); first = false; } out.push(w.join('')); lx = X; ly = Y;
      }
      if (!s.c && j < Z.length - 1) q = rev(q);
    }); out.push(`G0Z${n(o.z + o.up)}`);
  });
  if (o.full) out.push(`G0Z${n(o.z + o.safe)}${o.cool ? 'M9' : ''}`, 'M5'); out.push(`(${name} VEGE)`); return { lines: out, len, paths: P.length + rel.length };
}
// a programban lévő korábbi gravírozás sorai [első, utolsó], vagy null
export function findBlock(text, name = NAME) { const L = String(text).split(/\r?\n/), a = L.findIndex(l => l.trim() === `(${name})`), b = a < 0 ? -1 : L.findIndex((l, i) => i > a && l.trim() === `(${name} VEGE)`); return b < 0 ? null : [a, b]; }
const r3 = v => Math.round(v * 1000) / 1000 + 0;
// a tárolt vagy idegen adatból csak az marad, ami rajzolható
const N = v => typeof v === 'number' && Number.isFinite(v);
const pts = p => Array.isArray(p) && p.length > 1 && p.every(v => Array.isArray(v) && N(v[0]) && N(v[1])), okPath = s => (s && typeof s === 'object' && pts(s.p) ? { k: 'path', c: !!s.c, ...(pts(s.q) && s.q.length < 2000 ? { q: s.q.map(p => [p[0], p[1]]) } : {}), p: s.p.map(p => (N(p[2]) && p[2] ? [p[0], p[1], p[2]] : [p[0], p[1]])) } : null);
export function cleanEngrave(q) {
  if (!q || typeof q !== 'object' || !Array.isArray(q.list)) return null; const list = q.list.map(s => (s && s.k === 'text' && [s.x, s.y, s.h].every(N) && s.h > 0 ? { k: 'text', s: String(s.s ?? '').slice(0, 1000), x: s.x, y: s.y, h: s.h, a: N(s.a) ? s.a : 0, ...(typeof s.f === 'string' && s.f ? { f: s.f.replace(/["\\\n]/g, '').slice(0, 100) } : {}), ...(s.b ? { b: 1 } : {}), ...(s.i ? { i: 1 } : {}), ...(/^[cr]$/.test(s.al) ? { al: s.al } : {}), ...(s.mi ? { mi: 1 } : {}), ...(N(s.ls) && s.ls > 0 ? { ls: s.ls } : {}), ...(N(s.sp) ? { sp: s.sp } : {}), ...(N(s.w) && s.w > 0 ? { w: s.w } : {}), ...(N(s.bh) && s.bh > 0 ? { bh: s.bh } : {}), ...(/^[mb]$/.test(s.va) ? { va: s.va } : {}), ...(/^(fill|mid)$/.test(s.m) ? { m: s.m } : {}), ...(N(s.fp) && s.fp > 0 ? { fp: s.fp } : {}), ...(s.fm ? { fm: 1 } : {}), ...(okPath(s.cv) ? { cv: okPath(s.cv), ...(s.rv ? { rv: 1 } : {}), ...(s.bend ? { bend: 1 } : {}), ...(s.cg ? { cg: 1 } : {}), ...(N(s.of) ? { of: s.of } : {}), ...(N(s.st) ? { st: s.st } : {}) } : {}) } : s && s.k === 'path' ? okPath(s) : null)).filter(Boolean);
  const o = {}; for (const k in DEF) { const v = q.o && q.o[k]; o[k] = typeof DEF[k] === 'number' ? (N(v) ? v : DEF[k]) : typeof DEF[k] === 'boolean' ? (typeof v === 'boolean' ? v : DEF[k]) : /^G5\d(\.1P\d+|\.1 P\d+)?$/.test(v) ? v : DEF[k]; } return { list, o };
}
