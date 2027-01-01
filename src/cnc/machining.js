// Megmunkálás a tervezőasztal rajzából: fúróciklus pontokra és körökre, kontúrmarás sugárral eltolva (Fanuc, Mazak EIA).
// A rajz elemein az op lista mondja meg, melyik megmunkáláshoz tartoznak: { …, op: [1, 3] }.
import * as G from './geom2d.js';
import { join } from './engrave.js';
import { TURN, turn, ROUGH, rough } from './turning.js';
const hyp = Math.hypot, D = Math.PI / 180, r3 = v => Math.round(v * 1000) / 1000 + 0, N = v => typeof v === 'number' && Number.isFinite(v), dist = (a, b) => hyp(a[0] - b[0], a[1] - b[1]), num = v => { const s = String(r3(v)); return s.includes('.') ? s.replace(/^(-?)0\./, '$1.') : s + '.'; };
export const BASE = { t: 1, nd: 0, top: 0, safe: 50, w: 'G54', cool: true, home: true }, DRILL = { ...BASE, k: 'drill', s: 1500, f: 150, cyc: 'G81', d: 10, q: 3, r: 2, dw: 0, p: 1, rigid: true, tip: false }, MILL = { ...BASE, k: 'mill', s: 3000, f: 500, fz: 150, side: 'out', d: 5, q: 0, al: 0, lead: 3, up: 2, comp: false, conv: false };
export const CYC = { G81: 'Fúrás', G82: 'Fúrás kivárással', G73: 'Forgácstörő fúrás', G83: 'Mélyfúrás kiemeléssel', G84: 'Menetfúrás', G85: 'Dörzsölés' };
export { TURN, ROUGH };
export const nameOf = o => `RAJZ ${o.id} ${o.k === 'drill' ? 'FURAS' : o.k === 'turn' ? 'SIMITAS' : o.k === 'rough' ? 'NAGYOLAS' : 'KONTUR'}`;
export const KIND = { drill: 'Fúrás', mill: 'Kontúrmarás', turn: 'Simítás', rough: 'Nagyolás' };
export const members = (list, id) => list.filter(s => (s.op || []).includes(id));
export function cleanOps(L) { const seen = new Set(); return (Array.isArray(L) ? L : []).slice(0, 200).flatMap(o => { if (!o || !(o.id > 0) || !Number.isInteger(o.id) || seen.has(o.id) || !/^(drill|mill|turn|rough)$/.test(o.k)) return []; seen.add(o.id); const B = o.k === 'drill' ? DRILL : o.k === 'turn' ? TURN : o.k === 'rough' ? ROUGH : MILL, q = { id: o.id }; for (const k in B) q[k] = typeof o[k] === typeof B[k] && (typeof B[k] !== 'number' || N(o[k])) ? o[k] : B[k]; q.k = o.k; if (o.k === 'rough') { if (!/^G7[12]$/.test(q.cyc)) q.cyc = 'G71'; if (!/^(C80|D55|V35)$/.test(q.fnt)) q.fnt = 'D55'; } else if (!CYC[q.cyc]) q.cyc = o.k === 'drill' ? 'G81' : undefined; if (q.cyc === undefined) delete q.cyc; if (!/^G5\d(\.1 ?P\d+)?$/.test(q.w)) q.w = /^(turn|rough)$/.test(o.k) ? '' : 'G54'; if (/^(turn|rough)$/.test(o.k)) { for (const k of ['a', 'b']) if (Array.isArray(o[k]) && N(o[k][0]) && N(o[k][1])) q[k] = [o[k][0], o[k][1]]; if (!/^M[34]$/.test(q.dir)) q.dir = 'M3'; if (!/^(C80|D55|V35)$/.test(q.nt)) q.nt = 'D55'; } if (o.k === 'mill' && !/^(out|in|on|flip)$/.test(q.side)) q.side = 'out'; if (N(o.h)) q.h = o.h; return [q]; }); }
// szöveg ujjlenyomata: ebből látszik, hogy a programban kézzel átírták-e
export const hash = t => { let h = 5381; for (const c of String(t).replace(/\r/g, '')) h = (h * 33 ^ c.charCodeAt(0)) >>> 0; return h; };

// ---- fúrás ----
export function holes(list) { const o = []; for (const s of list) { const c = s.k === 'pt' ? [s.x, s.y, 0] : G.isCircle(s) ? (q => [q.x, q.y, 2 * q.r])(G.circleOf(s)) : null; if (c && !o.some(p => dist(p, c) < 1e-3)) o.push(c); } return o; }
// rövid út: a legközelebbi következő, majd a keresztező szakaszok kiegyenesítése
export function route(P, from = [0, 0]) {
  const L = [...P], o = []; let at = from; while (L.length) { let b = 0; for (let i = 1; i < L.length; i++) if (dist(L[i], at) < dist(L[b], at) - 1e-9) b = i; at = L.splice(b, 1)[0]; o.push(at); }
  if (o.length < 400) for (let go = true, k = 0; go && k < 30; k++) { go = false; for (let i = 0; i < o.length - 1; i++) for (let j = i + 1; j < o.length; j++) { const a = i ? o[i - 1] : from, b = o[i], c = o[j], e = o[j + 1]; if (dist(a, c) + (e ? dist(b, e) : 0) < dist(a, b) + (e ? dist(c, e) : 0) - 1e-6) { o.splice(i, j - i + 1, ...o.slice(i, j + 1).reverse()); go = true; } } } return o;
}
export const tipLen = t => { const a = parseFloat(t && t.param), R = (+(t && t.dia) || 0) / 2; return t && /^(drill|chamfer)$/.test(t.shape) ? Math.max(0, R - (+t.tipDia || 0) / 2) / Math.tan((a > 0 && a < 180 ? a : t.shape === 'drill' ? 118 : 90) / 2 * D) : 0; };
export function check(o, tool) {
  const L = [['t', 'a szerszám száma'], ['s', 'a fordulat'], ['d', 'a mélység'], ...(o.k === 'drill' ? [['r', 'a megközelítés'], ...(o.cyc === 'G84' ? [['p', 'a menetemelkedés']] : [['f', 'az előtolás']]), ...(/G73|G83/.test(o.cyc) ? [['q', 'a fogás']] : [])] : [['f', 'az előtolás'], ['fz', 'a Z előtolás'], ['up', 'az átállási magasság']])]; for (const [k, n] of L) if (!(o[k] > 0)) return `Hiányzik vagy nem jó ${n}.`; if (!(o.safe > (o.k === 'drill' ? o.r : o.up))) return 'A biztonsági magasság legyen nagyobb a megközelítésnél.'; if (o.k === 'mill' && o.side !== 'on' && !(+(tool && tool.dia) > 0)) return 'Hiányzik a szerszám átmérője.'; return '';
}
const head = (o, x, y) => [`T${o.t}M6`, `G90${o.w}G17G40G80`, `G0X${num(x)}Y${num(y)}S${o.s}M3`, `G43Z${num(o.top + o.safe)}H${o.t}`, ...(o.cool ? ['M8'] : [])], tail = o => [`G0Z${num(o.top + o.safe)}${o.cool ? 'M9' : ''}`, 'M5', ...(o.home ? ['G91G28Z0.', 'G90'] : [])];
function drill(list, o, tool) {
  const P = route(holes(list)); if (!P.length) return { error: 'Nincs hozzá pont vagy kör. Kattints a rajzon azokra, amelyeket fúrni kell.' }; const z = o.top - o.d - (o.tip ? tipLen(tool) : 0), tap = o.cyc === 'G84', w = [`G99${o.cyc}`, `Z${num(z)}`, `R${num(o.top + o.r)}`, ...(/G73|G83/.test(o.cyc) ? [`Q${num(o.q)}`] : []), ...(o.cyc === 'G82' ? [`P${Math.round(Math.max(0, o.dw) * 1000)}`] : []), `F${num(tap ? o.p * o.s : o.f)}`], out = [...head(o, P[0][0], P[0][1])]; if (tap && o.rigid) out.push(`M29S${o.s}`); out.push(w.join('')); let [x, y] = P[0].map(r3);
  for (const p of P.slice(1)) { const X = r3(p[0]), Y = r3(p[1]); out.push(`${X !== x ? 'X' + num(X) : ''}${Y !== y ? 'Y' + num(Y) : ''}` || `X${num(X)}`); x = X; y = Y; } out.push('G80', ...tail(o)); return { lines: out, n: P.length, pts: P, z };
}

// ---- kontúrmarás ----
const signed = s => { let A = 0; for (const [p, q] of G.segsOf(s)) { A += (p[0] * q[1] - p[1] * q[0]) / 2; const g = G.arcOf(p, q); if (g) A += g.r * g.r * (g.w - Math.sin(g.w)) / 2; } return A; };
const rot = ([x, y]) => [-y, x], at = (p, v, k) => [p[0] + v[0] * k, p[1] + v[1] * k];
// zárt vonal a leghosszabb egyenese közepén (ennek híján a leghosszabb ívén) kezdve
function begin(s) { const S = G.segsOf(s); let b = 0, m = -1; S.forEach((g, i) => { const l = G.segLen(g) + (G.arcOf(...g) ? 0 : 1e6); if (l > m + 1e-9) { m = l; b = i; } }); const p = S[b], q = G.split(s, b, .5)[0]; return { ...q, c: false, at: G.pointAt(p, .5) }; }
const arcSeg = (c, a, w) => G.segsOf(G.arcFrom(c, a, w)), hits = (A, B, P) => A.some(a => B.some(b => G.cross(a, b).some(z => dist(z.at, P) > 1e-3)));
// a pont a zárt pálya belsejében van-e (az ívek húrokra bontva)
const within = (S, z) => { let c = false; for (const g of S) { const A = G.arcOf(...g), n = A ? Math.max(2, Math.ceil(Math.abs(A.w) / .03)) : 1; for (let i = 0; i < n; i++) { const p = G.pointAt(g, i / n), q = G.pointAt(g, (i + 1) / n); if ((p[1] > z[1]) !== (q[1] > z[1]) && z[0] < (q[0] - p[0]) * (z[1] - p[1]) / (q[1] - p[1]) + p[0]) c = !c; } } return c; };
// egy vonal pályája: { path: a szerszám közepe, out: a kiadott vonal, a: be-, b: kiállás, v, u: az irány ott } vagy { error }
export function track(s, o, R) {
  const on = o.side === 'on', k = R + (o.al || 0); let q = { k: 'path', c: s.c, p: s.p.map(p => [...p]) }; const left = !o.conv;   // egyenirányú: a szerszám a haladás bal oldalán
  if (s.c && !on) { const ccw = signed(q) > 0, inside = o.side === 'in'; if ((ccw === inside) !== left) q = G.reverse(q); } else if (!s.c && !on && (o.side === 'in' || o.side === 'flip') === left) q = G.reverse(q);
  const sg = left ? 1 : -1, off = on ? q : G.offset(q, sg * k); if (!off) return { error: 'A szerszám nem fér el a kontúrban: kisebb átmérő vagy kisebb ráhagyás kell.' }; if (s.c && !on && Math.sign(signed(off)) !== Math.sign(signed(q))) return { error: 'A szerszám nem fér el a kontúrban: kisebb átmérő vagy kisebb ráhagyás kell.' };
  const path = s.c ? begin(off) : off, S = G.segsOf(path), P = path.p[0], E = path.p.at(-1), t = G.dirAt(S[0], 0), e = G.dirAt(S.at(-1), 1), n = rot(t).map(v => v * sg), m = rot(e).map(v => v * sg); let r = on ? 0 : Math.max(0, o.lead), a = null, b = null; const tries = r;
  while (r > .05) { const c = at(P, n, r), d = at(E, m, r), A = arcSeg(c, at(c, t, -r), sg * Math.PI / 2), B = arcSeg(d, E, sg * Math.PI / 2); if (!hits(A, S, P) && !hits(B, S, E) && (!s.c || on || [at(c, t, -r), at(d, e, r)].every(z => within(S, z) === (o.side === 'in')))) { a = { c, p: at(c, t, -r) }; b = { c: d, p: at(d, e, r) }; break; } r = r > .2 ? r * .7 : 0; } if (!a) r = 0;
  const T = { path, a, b, n, m, r, sg, short: !on && tries > 0 && r < tries * .99 }; if (!o.comp || on) return { ...T, out: path, k: 0 };
  // G41 / G42: maga a kontúr megy ki, a ráhagyással; a szerszám sugarát a gép számolja
  if (!r) return { error: 'Sugárkorrekcióhoz ráállási ív kell: adj meg kisebb, de nullánál nagyobb ráállási sugarat.' }; const raw = o.al ? G.offset(q, sg * o.al) : q; if (!raw) return { error: 'Ekkora ráhagyás nem fér el a kontúrban.' }; if (G.segsOf(raw).some(g => { const A = G.arcOf(...g); return A && Math.sign(A.w) === sg && A.r < R + 1e-6; })) return { error: 'Van olyan belső ív, amelyik kisebb a szerszám sugaránál, ezen a gép hibát jelezne.' };
  const pre = L => [[at(at(a.c, t, -(r + R)), n, L), a.p], [at(at(b.c, e, r + R), m, L), b.p]], L = [R + Math.max(1, r), R + 1, R + .2].find(l => pre(l).every(q => !S.some(g => G.cross(g, q).length))); if (!L) return { error: 'A sugárkorrekció be- és kikapcsolásához itt nincs elég hely. Kapcsold ki a sugárkorrekciót, vagy adj meg kisebb szerszámot.' };
  let line = raw; if (s.c) { const z = at(P, n, -R); let w = null; G.segsOf(raw).forEach((g, i) => { const h = G.nearest(g, z); if (!w || h.d < w.d) w = { ...h, i }; }); line = { ...(G.split(raw, w.i, w.t)[0]), c: false }; } return { ...T, out: line, k: R, a: { c: a.c, p: at(a.c, t, -(r + R)) , q: at(at(a.c, t, -(r + R)), n, L) }, b: { c: b.c, p: at(b.c, e, r + R), q: at(at(b.c, e, r + R), m, L) } };
}
function mill(list, o, tool) {
  const V = join(list.filter(s => s.k === 'path').map(s => { const q = { k: 'path', c: s.c, p: s.p }; return q; }), .01); if (!V.length) return { error: 'Nincs hozzá vonal. Kattints a rajzon arra, amit körbe kell marni.' }; const R = (+(tool && tool.dia) || 0) / 2, T = []; for (const s of V) { const q = track(s, o, R); if (q.error) return q; T.push(q); }
  const from = q => (q.a ? q.a.q || q.a.p : q.out.p[0]), L = route(T.map((q, i) => [...from(q), i])).map(p => T[p[2]]), n = Math.max(1, Math.ceil(o.d / (o.q > 0 ? o.q : o.d) - 1e-9)), Z = Array.from({ length: n }, (_, i) => o.top - (i === n - 1 ? o.d : (i + 1) * o.q)), out = [...head(o, ...from(L[0]))]; let len = 0, x = 0, y = 0, first = true;
  const go = (g, v, A) => { const X = r3(v[0]), Y = r3(v[1]); if (X === x && Y === y) return; const w = []; if (A) { const l = Math.abs(A.w) * A.r; len += l; if (l > .03 && A.r < 5000) { out.push(`${A.w > 0 ? 'G3' : 'G2'}X${num(X)}Y${num(Y)}I${num(A.x - x)}J${num(A.y - y)}${first ? 'F' + num(o.f) : ''}`); first = false; x = X; y = Y; return; } } else len += hyp(X - x, Y - y); w.push(g); if (X !== x) w.push('X' + num(X)); if (Y !== y) w.push('Y' + num(Y)); if (first) w.push('F' + num(o.f)); first = false; out.push(w.join('')); x = X; y = Y; };
  L.forEach((q, i) => {
    const s = from(q), g41 = q.k > 0; if (i) out.push(`G0X${num(s[0])}Y${num(s[1])}`); out.push(`Z${num(o.top + o.up)}`); Z.forEach((z, j) => {
      if (j) { out.push(`G0Z${num(o.top + o.up)}`, `X${num(s[0])}Y${num(s[1])}`, `Z${num(Math.min(o.top + o.up, Z[j - 1] + 1))}`); } [x, y] = [r3(s[0]), r3(s[1])]; out.push(`G1Z${num(z)}F${num(o.fz)}`); first = true; if (g41) go(`G1${q.sg > 0 ? 'G41' : 'G42'}D${o.t}`, q.a.p); const ar = (c, p, e) => { const A = { x: c[0], y: c[1], r: dist(c, p), w: q.sg * Math.PI / 2 }; go('G1', e, A); }; if (q.a) ar(q.a.c, q.a.p, q.out.p[0]); for (const [u, v] of G.segsOf(q.out)) go('G1', v, G.arcOf(u, v)); if (q.b) ar(q.b.c, q.out.p.at(-1), q.b.p); if (g41) go('G1G40', q.b.q);
    }); out.push(`G0Z${num(o.top + o.up)}`);
  }); out.push(...tail(o)); return { lines: out, n: L.length, len, tracks: L, short: L.some(q => q.short) };
}
// a megmunkálás programsorai: { lines, … } vagy { error }
export function codeOf(list, o, tool) { const e = /^(turn|rough)$/.test(o.k) ? '' : check(o, tool); if (e) return { error: e }; const q = (o.k === 'drill' ? drill : o.k === 'turn' ? turn : o.k === 'rough' ? rough : mill)(members(list, o.id), o, tool); if (q.error) return q; const n = nameOf(o); return { ...q, lines: [`(${n})`, ...q.lines, `(${n} VEGE)`] }; }
