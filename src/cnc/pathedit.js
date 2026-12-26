// A szerszámpálya szerkesztése: mozgatás, forgatás, méretezés, törlés, letörés és lekerekítés úgy, hogy a program sorai íródnak át.
// Menete: model() a lefutott mondatok pontjai -> plan() az új pontok -> rewrite() az új program -> verify() az újra lefuttatott program
// ellenőrzése. A nem érintett pontok a helyükön maradnak: ha egy szomszédos mondat örökölt koordinátája ettől megváltozna, bekerül a hiányzó szó.
// Hosszak: x a sugár (esztergán), a gép koordinátájában; a szavak értéke = hossz * mul.
import { wordsOf, fmtLike } from './contouroff.js';

const EPS = 1e-6, BAD_L = new Set([4, 10, 28, 30, 50, 52, 53, 65, 66, 68, 70, 71, 72, 73, 74, 75, 76, 90, 92, 94]), BAD_M = new Set([4, 10, 28, 30, 50, 52, 53, 65, 66, 68, 68.2, 92, 73, 74, 76, 81, 82, 83, 84, 85, 86, 87, 88, 89]);
const near = (a, b, t = EPS) => Math.abs(a - b) < t, copy = p => p && { ...p };
const PL = { 17: ['x', 'y', 'z'], 18: ['z', 'x', 'y'], 19: ['y', 'z', 'x'] };

export function model(res, mill) {
  const ax = mill ? ['x', 'y', 'z'] : ['x', 'z'], pos = p => p && (mill ? { x: p.x, y: p.y, z: p.z } : { x: p.r, z: p.z }), sin = res.parsed && res.parsed.dialect === 'sinumerik';
  const same = (a, b) => ax.every(k => near(a[k], b[k])); let cyc = false;
  const Q = res.trace.map((e, i) => {
    const p0 = pos(mill ? e.m0 : e.pos0), p1 = pos(mill ? e.m1 : e.pos1) || p0, w = e.wv || {}, G = e.gcodes || [], own = e.prog === 0 || !!e.subLocal, s = e.segs.length === 1 ? e.segs[0] : null, inc = mill ? !e.abs : false;
    if (!mill) { if (G.some(g => g === 90 || g === 92 || g === 94)) cyc = true; else if (G.some(g => g <= 3)) cyc = false; }
    const hasAx = (mill && !mt(res) ? ['X', 'Y', 'Z'] : ['X', 'Y', 'Z', 'U', 'V', 'W']).some(a => w[a] != null) || (e.segs.length === 1 && s.type === 'arc');
    const bad = G.some(g => (mill ? BAD_M : BAD_L).has(g)) || (cyc && !mill) || e.segs.length > 1 || (s && (s.type === 'ref' || s.polar || s.thread));
    const why = !own ? 'külön fájlban lévő alprogram' : sin ? 'Sinumerik program' : e.rot ? 'elforgatott koordináta-rendszer (G68)' : bad ? 'ciklus vagy különleges mondat' : '';
    const rw = e.kind === 'block' && hasAx && !why, turn = !!s && mill && ['a', 'b', 'c'].some(k => !near(s.from[k] || 0, s.to[k] || 0));
    const arc = s && s.type === 'arc' && !s.polar ? (mill ? { u: s.arc.u, v: s.arc.v, cu: s.arc.cu, cv: s.arc.cv, rad: s.arc.rad, sweep: s.arc.sweep } : { u: 'x', v: 'z', cu: s.c.r, cv: s.c.z, rad: Math.abs(s.rad), sweep: s.sweep }) : null;
    return { i, e, line: e.line, own, p0, p1, type: s ? s.type : e.segs.length ? 'multi' : null, mt: e.motion === 0 ? 'rapid' : 'feed', real: e.segs.length > 0, first: !p0 && !!p1, rw, why, inc, turn, arc, full: !!(arc && p0 && same(p0, p1)), mul: { x: mill ? 1 / (e.xs || 1) : 2, y: 1, z: 1 }, off: e.off || { x: 0, y: 0, z: 0 } };
  });
  return { Q, ax, mill, mt: mt(res), plane: q => (mill ? PL[q.e.plane] || PL[17] : ['x', 'z', null]) };
}
const mt = res => res.kinType === 'millturn';
// szerkeszthető, látható mozgás?
export const editable = q => q.rw && q.real;

const rot2 = (p, c, u, v, a) => ({ ...p, [u]: c[u] + (p[u] - c[u]) * Math.cos(a) - (p[v] - c[v]) * Math.sin(a), [v]: c[v] + (p[u] - c[u]) * Math.sin(a) + (p[v] - c[v]) * Math.cos(a) });

/** op: { kind: 'move', sel:[idx], d:{x,y,z} } | { kind:'node', nodes:[idx], d } | { kind:'rotate', sel, c, u, v, a (radián) } | { kind:'scale', sel, c, f }
 *     | { kind:'delete', sel } | { kind:'fillet'|'chamfer', corners:[idx], r }
 *  -> { error } | { end, del, ins, arcs, changed } */
export function plan(M, op) {
  const { Q, ax } = M, n = Q.length, end = Q.map(q => copy(q.p1)), sel = new Set((op.sel || []).filter(i => Q[i] && editable(Q[i]))), del = new Set(), ins = new Map(), T0 = p => p;
  if (/^(move|rotate|scale|delete)$/.test(op.kind) && !sel.size) return { error: 'Nincs kijelölve szerkeszthető szakasz.' };
  const T = op.kind === 'move' || op.kind === 'node' ? p => { const r = { ...p }; for (const a of ax) r[a] += op.d[a] || 0; return r; } : op.kind === 'rotate' ? p => rot2(p, op.c, op.u, op.v, op.a) : op.kind === 'scale' ? p => { const r = { ...p }; for (const a of ax) r[a] = op.c[a] + (p[a] - op.c[a]) * op.f; return r; } : T0;
  const live = q => q.real || q.first, back = i => { let j = i; while (j >= 0 && !live(Q[j])) j--; return j; }, fwd = i => { let j = i; while (j < n && !live(Q[j])) j++; return j; };
  // a mondat nem mozdítja az adott tengelyt, és nem forgácsoló kontúr: együtt megy a szomszédjával (gyorsjárat, ráállás, kiállás, ciklus)
  const keep = (q, a) => q.p0 && near(q.p0[a], q.p1[a]) && (!q.rw || q.type === 'rapid' || q.full || (M.mill && !q.arc && a !== 'z' && !near(q.p0.z, q.p1.z) && near(q.p0.x, q.p1.x) && near(q.p0.y, q.p1.y)));
  const word = (q, a) => (q.e.wv || {})[NAME[a]] != null;
  const spread = (i, p) => { for (let j = i; j < n && (j === i || !live(Q[j])); j++) if (end[j]) end[j] = { ...p }; };   // a mozgás nélküli mondatok a helyükön maradt pontot viszik tovább
  const pull = (i, a, val, at) => {   // visszafelé: a ráállás is odébb megy
    let j = i; while (j > 0 && !sel.has(j) && keep(Q[j], a)) {
      const k = back(j - 1); for (let z = j - 1; z > k; z--) if (Q[z].rw && word(Q[z], a)) { for (let y = z; y < j; y++) if (end[y]) end[y] = { ...end[y], [a]: val }; return; }   // helyben álló, de kiírt koordináta (pl. G0 X0 Y0 a program elején)
      if (k < 0 || sel.has(k) || (at && at.has(k)) || !Q[k].rw) return; spread(k, { ...end[k], [a]: val }); j = k; }
  };
  const push = (i, a) => { let v = end[i][a], k = fwd(i + 1); while (k < n && !sel.has(k) && keep(Q[k], a)) { spread(k, { ...end[k], [a]: v }); k = fwd(k + 1); } };
  if (op.kind === 'node' || /^(move|rotate|scale)$/.test(op.kind)) {
    const L = op.kind === 'node' ? op.nodes.filter(i => Q[i] && Q[i].rw) : [...sel].sort((a, b) => a - b), at = new Set(L); if (!L.length) return { error: 'Ez a pont nem szerkeszthető.' };
    for (const i of L) spread(i, T(Q[i].p1));
    if (op.kind !== 'node') for (const i of L) { const j = back(i - 1); if (j < 0 || sel.has(j) || !Q[j].rw || !Q[i].p0) continue; const p = T(Q[i].p0); spread(j, p); for (const a of ax) if (!near(p[a], Q[i].p0[a])) pull(j, a, p[a]); }
    else for (const i of L) for (const a of ax) if (!near(end[i][a], Q[i].p1[a])) pull(i, a, end[i][a], at);
    for (const i of L) for (const a of ax) if (!near(end[i][a], Q[i].p1[a])) push(i, a);
  } else if (op.kind === 'delete') {
    for (const i of sel) del.add(i);
    let last = null;
    for (let i = 0; i < n; i++) {
      if (del.has(i)) continue; const q = Q[i]; if (!end[i]) continue; const gap = i > 0 && last && ax.some(a => !near(last[a], q.p0 ? q.p0[a] : last[a]));
      if (gap) { if (!live(q) && !(q.rw && ax.some(a => word(q, a)))) end[i] = { ...last }; else for (const a of ax) if (keep(q, a)) end[i][a] = last[a]; } last = end[i];
    }
  } else {
    const use = new Map();
    for (const i of op.corners || []) {
      const A = Q[i], k = fwd(i + 1), B = Q[k]; if (!A || !B || !A.rw || !B.rw || A.type !== 'feed' || B.type !== 'feed') return { error: 'Letörés és lekerekítés két előtolásos egyenes közé tehető.' };
      const pl = M.plane(A), [u, v, h] = pl[2] ? pl : ['x', 'z', null], V = A.p1; if (h && (!near(A.p0[h], V[h]) || !near(B.p1[h], V[h]))) return { error: 'A sarok nem a munkasíkban van, itt nem tudok lekerekíteni.' };
      const d1 = [A.p0[u] - V[u], A.p0[v] - V[v]], d2 = [B.p1[u] - V[u], B.p1[v] - V[v]], l1 = Math.hypot(...d1), l2 = Math.hypot(...d2), cos = (d1[0] * d2[0] + d1[1] * d2[1]) / l1 / l2, th = Math.acos(Math.max(-1, Math.min(1, cos)));
      if (!(op.r > 0)) return { error: 'Nullánál nagyobb méretet adj meg.' }; if (th > Math.PI - .003 || th < .003) return { error: 'Itt nincs sarok, a két szakasz egy egyenesbe esik.' };
      const t = op.kind === 'chamfer' ? op.r : op.r / Math.tan(th / 2); use.set(i, (use.get(i) || 0) + t); use.set(k, (use.get(k) || 0) + t); if (use.get(i) > l1 + 1e-6 || use.get(k) > l2 + 1e-6) return { error: `Nem fér el: a szomszédos szakasz ${fm(Math.min(l1, l2))} mm hosszú, ide ${fm(t)} mm kellene.` };
      const at = (d, l, q) => ({ ...V, [u]: V[u] + d[0] / l * q, [v]: V[v] + d[1] / l * q }), P1 = at(d1, l1, t), P2 = at(d2, l2, t), ccw = -(d1[0] * d2[1] - d1[1] * d2[0]) > 0;
      let arc = null; if (op.kind === 'fillet') { const b = [d1[0] / l1 + d2[0] / l2, d1[1] / l1 + d2[1] / l2], bl = Math.hypot(...b), e = op.r / Math.sin(th / 2); arc = { u, v, cu: V[u] + b[0] / bl * e, cv: V[v] + b[1] / bl * e, rad: op.r, sweep: (ccw ? 1 : -1) * (Math.PI - th) }; }
      spread(i, P1); for (let j = i + 1; j < k; j++) if (end[j]) end[j] = { ...P2 }; ins.set(i, { i, type: arc ? 'arc' : 'feed', end: P2, arc, start: P1 });
    }
    if (!ins.size) return { error: 'Jelölj ki egy sarkot, vagy két egymás utáni egyenest.' };
  }
  // ívek és a megváltozott mozgások
  const arcs = new Map(), start = [], changed = []; let cur = null;
  for (let i = 0; i < n; i++) {
    const q = Q[i]; if (del.has(i)) continue; start[i] = cur || q.p0; const s = start[i], t = end[i]; if (!t) continue; cur = ins.has(i) ? ins.get(i).end : t; if ((!q.real && !(q.rw && s && ax.some(a => !near(s[a], t[a])))) || !q.p0) { if (ins.has(i)) changed.push(ins.get(i)); continue; }
    const m0 = ax.map(a => s[a] - q.p0[a]), m1 = ax.map(a => t[a] - q.p1[a]), mv = [...m0, ...m1].some(d => Math.abs(d) > EPS); let A = q.arc;
    if (mv && A && q.rw) {
      const c0 = { x: 0, y: 0, z: 0, ...q.p0, [A.u]: A.cu, [A.v]: A.cv }, Ts = T(q.p0), whole = sel.has(i) && ax.every(a => near(Ts[a], s[a], 1e-5));
      if (whole) { const c = T(c0); A = { ...A, cu: c[A.u], cv: c[A.v], rad: A.rad * (op.kind === 'scale' ? Math.abs(op.f) : 1) }; }
      else if (m0.every((d, k) => near(d, m1[k], 1e-5))) A = { ...A, cu: A.cu + m0[ax.indexOf(A.u)], cv: A.cv + m0[ax.indexOf(A.v)] };
      else {
        const du = t[A.u] - s[A.u], dv = t[A.v] - s[A.v], c = Math.hypot(du, dv); if (c < 1e-6) return { error: `A ${q.line + 1}. sor íve nullára zsugorodna.` }; if (c > 2 * A.rad * (1 + 1e-6)) return { error: `A ${q.line + 1}. sor R${fm(A.rad)} íve nem éri át az új távolságot. ${op.kind === 'delete' ? 'Töröld az ívet is.' : 'Jelöld ki az ívet is, vagy mozdítsd kevesebbel.'}` };
        const hh = Math.sqrt(Math.max(0, A.rad * A.rad - c * c / 4)), side = (A.sweep > 0 ? 1 : -1) * (Math.abs(A.sweep) > Math.PI + 1e-9 ? -1 : 1), sw = 2 * Math.asin(Math.min(1, c / 2 / A.rad));
        A = { ...A, cu: (s[A.u] + t[A.u]) / 2 - side * hh * dv / c, cv: (s[A.v] + t[A.v]) / 2 + side * hh * du / c, sweep: Math.sign(A.sweep) * (Math.abs(q.arc.sweep) > Math.PI + 1e-9 ? 2 * Math.PI - sw : sw) };
      }
      arcs.set(i, A);
    }
    if (mv) changed.push({ i, type: q.type || q.mt, start: s, end: t, arc: A }); if (ins.has(i)) changed.push(ins.get(i));
  }
  return { end, start, del, ins, arcs, changed };
}
const fm = v => String(+v.toFixed(3));

const RANK = { N: 0, G: 1, X: 2, U: 2, Y: 3, V: 3, Z: 4, W: 4, A: 5, B: 5, C: 5, I: 6, J: 6, K: 6, R: 6, F: 7, S: 8, D: 8, H: 8, T: 9, M: 10 };
const NAME = { x: 'X', y: 'Y', z: 'Z' }, INC = { x: 'U', y: 'V', z: 'W' }, OFF = { x: 'I', y: 'J', z: 'K' };
const isNum = s => /^[+-]?(\d+\.?\d*|\.\d+)$/.test(s), gOf = w => (isNum(w.val) ? parseFloat(w.val) : null);
const add = (val, d) => { if (isNum(val)) return fmtLike(parseFloat(val) + d, val); const t = (d < 0 ? '-' : '+') + fmtLike(Math.abs(d), '.').replace(/\.$/, ''); return val.startsWith('[') ? `[${val.slice(1, -1)}${t}]` : `[${val}${t}]`; };
const spaced = s => /[\d.\]]\s+[A-Z]/i.test(s);
function put(s, a, val, sp) { const W = wordsOf(s), w = W.find(q => (RANK[q.a] ?? 9) > RANK[a]), t = a + val; if (w) return s.slice(0, w.i) + t + (sp ? ' ' : '') + s.slice(w.i); const l = W[W.length - 1]; if (!l) return t + (s ? ' ' + s : ''); return s.slice(0, l.v1) + (sp ? ' ' : '') + t + s.slice(l.v1); }
const setW = (s, w, val) => s.slice(0, w.v0) + val + s.slice(w.v1);

// az új program; flip: a beszúrt ívek G2 / G3 iránya felcserélve
export function rewrite(text, M, P, flip = false) {
  const nl = text.includes('\r\n') ? '\r\n' : '\n', L = text.split(/\r?\n/), out = new Map(), after = new Map(), { Q, ax } = M, refd = new Set(); let g = null, F = null, err = null;
  for (const l of L) for (const m of l.toUpperCase().matchAll(/(?:GOTO|[PQ])\s*(\d+)/g)) refd.add(+m[1]);
  // a többször lefutó sor (hurok, alprogram) minden futásakor ugyanannak kell kijönnie
  const store = (map, line, v) => { if (map.has(line) && String(map.get(line)) !== String(v)) err = err || `A ${line + 1}. sor többször is lefut, és nem mindig ugyanaz lenne az új értéke.`; map.set(line, v); };
  const sp = L.filter(spaced).length > L.length / 4;
  for (const q of Q) {
    const e = q.e, w = e.wv || {}, mg = (e.gcodes || []).filter(x => x >= 0 && x <= 3).pop();
    if (P.del.has(q.i)) {   // törlés: a mozgás szavai mennek ki; ha más is van a sorban (S, M, T, G96 …), az marad
      let s = L[q.line]; const W = wordsOf(s), drop = W.filter(x => 'XYZUVWIJKR'.includes(x.a) || (x.a === 'G' && gOf(x) != null && gOf(x) <= 3)), rest = W.filter(x => !drop.includes(x) && x.a !== 'N' && x.a !== 'F'), N = W.find(x => x.a === 'N');
      if (!rest.length) store(out, q.line, N && refd.has(parseInt(N.val, 10)) ? s.slice(0, N.v1).trim() : null);
      else { for (const x of drop.reverse()) s = s.slice(0, x.i) + s.slice(x.v1); store(out, q.line, s.replace(/\s{2,}/g, ' ').trimEnd()); if (w.F != null) F = w.F; } continue;
    }
    if (!q.rw || !P.end[q.i]) { if (mg != null) g = mg; if (w.F != null) F = w.F; continue; }
    let s = L[q.line]; const s0 = P.start[q.i], t = P.end[q.i], o0 = q.p0 || q.p1, sl = spaced(s) || (sp && !/\S\S*[\d.][A-Z]/i.test(s.replace(/\([^)]*\)/g, '')));
    for (const a of ax) {
      const W = wordsOf(s), nm = NAME[a], ab = W.find(x => x.a === nm), ic = (!M.mill || M.mt) && W.find(x => x.a === INC[a]), dEnd = t[a] - q.p1[a], step0 = q.p1[a] - o0[a], step1 = s0 ? t[a] - s0[a] : step0, mul = q.mul[a];
      if (ab && !q.inc) { if (!near(dEnd, 0)) s = setW(s, ab, add(ab.val, dEnd * mul)); }
      else if (ab || ic) { const x = ab || ic; if (!near(step1, step0)) s = setW(s, x, add(x.val, (step1 - step0) * mul)); }
      else if (s0 && !near(step1, 0, 5e-5)) s = put(s, nm, fmtLike((q.inc ? step1 : t[a] - q.off[a]) * mul, '.'), sl);
    }
    const A = P.arcs.get(q.i);
    if (A) {
      const R = wordsOf(s).find(x => x.a === 'R'); if (R) { if (!near(A.rad, q.arc.rad, 5e-5)) s = isNum(R.val) ? setW(s, R, fmtLike(Math.sign(parseFloat(R.val)) * A.rad, R.val)) : setW(s, R, add(R.val, A.rad - q.arc.rad)); }
      else for (const [a, c1, c0] of [[A.u, A.cu, q.arc.cu], [A.v, A.cv, q.arc.cv]]) { const x = wordsOf(s).find(y => y.a === OFF[a]), v1 = c1 - s0[a], v0 = c0 - q.p0[a]; if (x) { if (!near(v1, v0)) s = setW(s, x, isNum(x.val) ? fmtLike(v1, x.val) : add(x.val, v1 - v0)); } else if (!near(v1, 0, 5e-5)) s = put(s, OFF[a], fmtLike(v1, '.'), sl); }
    }
    const cut = q.type === 'feed' || q.type === 'arc'; if (mg != null) g = mg; else if ((q.real || (s0 && ax.some(a => !near(s0[a], t[a])))) && g != null && g !== e.motion && e.motion <= 3) { s = put(s, 'G', String(e.motion), sl); g = e.motion; }
    if (w.F != null) F = w.F; else if (cut && F !== null && e.F > 0 && !near(F, e.F)) { s = put(s, 'F', fmtLike(e.F, '.'), sl); F = e.F; } else if (cut && F === null && e.F > 0 && P.del.size) { s = put(s, 'F', fmtLike(e.F, '.'), sl); F = e.F; }
    store(out, q.line, s);
    const N = P.ins.get(q.i);
    if (N) {
      let c = N.arc ? 'G' + ((N.arc.sweep > 0) === (M.mill !== flip) ? 3 : 2) : 'G1'; g = +c[1];
      for (const a of ax) { const d = N.end[a] - N.start[a]; if (!near(d, 0, 5e-5)) c += (sl ? ' ' : '') + NAME[a] + fmtLike((q.inc ? d : N.end[a] - q.off[a]) * q.mul[a], '.'); }
      if (N.arc) c += (sl ? ' ' : '') + 'R' + fmtLike(N.arc.rad, '.'); store(after, q.line, [c]);
    }
  }
  if (err) return { error: err };
  const map = [], R = []; L.forEach((l, i) => { const v = out.has(i) ? out.get(i) : l; map[i] = v === null ? null : R.length; if (v !== null) R.push(v); for (const x of after.get(i) || []) R.push(x); });
  return { text: R.join(nl), map, out, after };
}

// az új program tényleges pályája a tervvel összevetve; '' ha rendben
export function verify(M, P, M2) {
  const { Q, ax } = M, want = [], len = (a, b) => Math.max(...ax.map(k => Math.abs(a[k] - b[k])));
  for (const q of Q) { if (P.del.has(q.i) || !P.end[q.i]) continue; const s = P.start[q.i] || q.p0, t = P.end[q.i], A = P.arcs.get(q.i) || q.arc; if (!q.real && q.rw && s && len(s, t) > 5e-5) want.push({ l: q.line, t: q.mt, p: t }); if (q.real && (q.type === 'multi' || q.type === 'ref' || q.turn || q.full || len(s, t) > 5e-5)) want.push({ l: q.line, t: q.type, p: t, a: q.rw ? A : null, F: q.rw && q.type !== 'rapid' ? q.e.F : null }); const N = P.ins.get(q.i); if (N) want.push({ l: q.line, t: N.type, p: N.end, a: N.arc, F: q.e.F }); }
  const got = M2.Q.filter(q => q.real && (q.type !== 'feed' && q.type !== 'rapid' || q.turn || len(q.p0, q.p1) > 5e-5));
  for (let i = 0; i < want.length; i++) { const w = want[i], q = got[i]; if (!q) return `A ${w.l + 1}. sor mozgása kimaradna.`; if (q.type !== w.t || len(q.p1, w.p) > .003 || (w.a && (!q.arc || !near(q.arc.rad, w.a.rad, .003 + w.a.rad * 1e-4) || !near(q.arc.sweep, w.a.sweep, .02)))) return `A ${w.l + 1}. sor nem a várt helyre kerülne.`; if (w.F != null && !near(q.e.F, w.F, 1e-4)) return `A ${w.l + 1}. sor előtolása megváltozna.`; }
  return got.length > want.length ? 'Fölösleges mozgás kerülne a programba.' : '';
}

/** run(text) -> az interpreter eredménye. -> { error } | { text, map } */
export function editPath(text, res, mill, op, run) {
  const M = model(res, mill), P = plan(M, op); if (P.error) return P; if (!P.changed.length && !P.del.size) return { error: 'Nincs változás.' };
  let why = ''; for (const flip of P.ins.size ? [false, true] : [false]) { const r = rewrite(text, M, P, flip); if (r.error) return r; why = verify(M, P, model(run(r.text), mill)); if (!why) return { text: r.text, map: r.map }; }
  return { error: `${why} A program nem változott, ezt a kódban kell átírni.` };
}
