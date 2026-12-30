// A szerszámpálya szerkesztése: mozgatás, forgatás, méretezés, törlés, letörés és lekerekítés úgy, hogy a program sorai íródnak át.
// Menete: model() a lefutott mondatok pontjai -> plan() az új pontok -> rewrite() az új program -> verify() az újra lefuttatott program
// ellenőrzése. A nem érintett pontok a helyükön maradnak: ha egy szomszédos mondat örökölt koordinátája ettől megváltozna, bekerül a hiányzó szó.
// Hosszak: x a sugár (esztergán), a gép koordinátájában; a szavak értéke = hossz * mul.
import { wordsOf, fmtLike } from './contouroff.js';
import { offsetEls, maxOffset, dirAt, isClosed, areaOf, EDGE } from './offset.js';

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
 *     | { kind:'offset', sel, d (előjeles: + a haladási irány bal oldala), keep, n, before } | { kind:'delete', sel } | { kind:'fillet'|'chamfer', corners:[idx], r }
 *  -> { error } | { end, del, ins, arcs, changed } */
export function plan(M, op) {
  if (op.kind === 'offset' && op.keep) return planCopies(M, op);
  const { Q, ax } = M, n = Q.length, end = Q.map(q => copy(q.p1)), sel = new Set((op.sel || []).filter(i => Q[i] && editable(Q[i]))), del = new Set(), ins = new Map(), offA = new Map(), T0 = p => p;
  if (/^(move|rotate|scale|delete|offset)$/.test(op.kind) && !sel.size) return { error: 'Nincs kijelölve szerkeszthető szakasz.' };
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
  } else if (op.kind === 'offset') {
    const Ch = chains(M, sel); if (Ch.error) return Ch; const a0 = Ch[0].closed ? areaOf(Ch[0].E) : 0;
    for (const c of Ch) {
      const k = op.d * (a0 && c.closed && areaOf(c.E) * a0 < 0 ? -1 : 1), A = c.idx[0], B = c.idx[c.idx.length - 1], { u, v } = c, flat = p => [p[u], p[v]], lift = (p, at) => ({ ...at, [u]: p[0], [v]: p[1] }), ends = {}, how = {};
      for (const z of ['a', 'b']) {   // z: 'a' a kontúr eleje, 'b' a vége
        const s = z === 'a' ? back(A - 1) : fwd(B + 1), q = Q[s]; if (!q || !live(q)) { how[z] = null; continue; }
        if (sel.has(s) || !inPlane(M, q, c)) { if (!q.rw && !sel.has(s) && q.real && q.type !== 'rapid') return { error: `A kontúr ${z === 'a' ? 'előtt' : 'után'} ciklus vagy különleges mozgás van, ehhez nem tudok igazodni.` }; how[z] = { free: s }; continue; }
        const lead = []; let j = s, whole; while (Q[j] && lead.length < 4 && !sel.has(j) && inPlane(M, Q[j], c)) { lead.push(j); j = z === 'a' ? back(j - 1) : fwd(j + 1); }
        const ne = el(q, u, v), me = c.E[z === 'a' ? 0 : c.E.length - 1], t1 = dirAt(ne, z === 'a' ? 1 : 0), t2 = dirAt(me, z === 'a' ? 0 : 1), tang = Math.abs(t1[0] * t2[1] - t1[1] * t2[0]) < .02;
        whole = lead.length < 4 && !(Q[j] && (sel.has(j) || (z === 'a' && !Q[j].rw && !Q[j].first))) ? { lead, base: j } : null;
        if (whole && (c.closed || ne.c || tang)) { how[z] = whole; continue; }   // rá- vagy kiállás: változatlan alakkal megy arrébb
        how[z] = { step: s }; if (!c.closed && !tang) { ends[z] = ne.c ? { c: ne.c, r: ne.r } : { p: ne.a, t: dirAt(ne) }; how[z] = { on: s, ne, whole }; }
      }
      let r = offsetEls(c.E, k, ends); if (r.error === EDGE && c.E.length > 1 && !op.cut) for (const x of [B, A]) { const P = plan(M, { ...op, cut: true, sel: [...sel].filter(i => Q[i].line !== Q[x].line) }); if (!P.error) return P; }
      if (r.error) return tooBig(r, c.E, k, ends);
      for (const z of ['a', 'b']) if (how[z] && how[z].ne) {   // a szomszéd a saját egyenesén nyúljon meg vagy rövidüljön; ha így nem megy, merőleges lépcső lesz
        const { ne } = how[z], P = z === 'a' ? r.els[0].a : r.els[r.els.length - 1].b, V = z === 'a' ? ne.b : ne.a, d = Math.hypot(P[0] - V[0], P[1] - V[1]);
        const onIt = ne.c ? near(Math.hypot(P[0] - ne.c[0], P[1] - ne.c[1]), ne.r, 1e-4) && d < Math.min(ne.r, 4 * Math.abs(k)) : (() => { const t = dirAt(ne), w = [P[0] - (z === 'a' ? ne.a : ne.b)[0], P[1] - (z === 'a' ? ne.a : ne.b)[1]]; return Math.abs(w[0] * t[1] - w[1] * t[0]) < 1e-4 && (w[0] * t[0] + w[1] * t[1]) * (z === 'a' ? 1 : -1) > 1e-4 && d < 8 * Math.abs(k); })();
        if (!onIt) { ends[z] = null; how[z] = how[z].whole || { step: how[z].on }; r = offsetEls(c.E, k, ends); if (r.error) return tooBig(r, c.E, k, ends); }
      }
      const first = r.els[0].a, last = r.els[r.els.length - 1].b, h0 = Q[A].p0, h1 = Q[B].p1, d0 = [first[0] - h0[u], first[1] - h0[v]], d1 = [last[0] - h1[u], last[1] - h1[v]];
      for (const e of r.els) { const i = c.idx[e.i]; spread(i, lift(e.b, Q[i].p1)); if (e.c) offA.set(i, { rad: e.r, sweep: e.sw, cu: e.c[0], cv: e.c[1] }); }
      for (const e of r.caps) { const i = c.idx[e.after]; ins.set(i, { i, type: 'arc', start: lift(e.a, Q[i].p1), end: lift(e.b, Q[i].p1), arc: { u, v, cu: e.c[0], cv: e.c[1], rad: e.r, sweep: e.sw } }); }
      for (const g of r.gone) { const i = c.idx[g]; del.add(i); const p = g ? end[c.idx[g - 1]] : lift(first, h0); spread(i, ins.has(c.idx[g - 1]) ? ins.get(c.idx[g - 1]).end : p); }
      const S = how.a, Z = how.b, shift = (L, d) => { for (const j of L) if (end[j]) spread(j, { ...end[j], [u]: Q[j].p1[u] + d[0], [v]: Q[j].p1[v] + d[1] }); };
      if (S) {
        const j = S.lead ? S.base : S.free ?? S.on; if (S.lead) shift(S.lead, d0);
        if (S.step != null) { if (Math.hypot(...d0) > EPS) ins.set(S.step, { i: S.step, type: 'feed', start: copy(h0), end: lift(first, h0) }); }
        else if (S.on != null) spread(j, lift(first, h0));
        else if (j >= 0 && Q[j] && !sel.has(j)) { const b = Q[j].p1; if (!Q[j].rw && !Q[j].first) return { error: 'A kontúr kezdőpontja nem írható át, mert előtte különleges mozgás van.' }; spread(j, { ...end[j], [u]: b[u] + d0[0], [v]: b[v] + d0[1] }); for (const [a, x] of [[u, d0[0]], [v, d0[1]]]) if (!near(x, 0)) pull(j, a, b[a] + x); }
      }
      if (Z) {
        if (Z.lead) { shift(Z.lead, d1); const j = Z.lead[Z.lead.length - 1]; for (const [a, x] of [[u, d1[0]], [v, d1[1]]]) if (!near(x, 0)) push(j, a); }
        else if (Z.step != null) { if (Math.hypot(...d1) > EPS) ins.set(B, { i: B, type: 'feed', start: lift(last, h1), end: copy(h1) }); }
        else if (Z.free != null) for (const [a, x] of [[u, d1[0]], [v, d1[1]]]) if (!near(x, 0)) push(B, a);
      }
    }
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
      if (offA.has(i)) A = { ...A, ...offA.get(i) };
      else if (op.kind !== 'offset' && whole) { const c = T(c0); A = { ...A, cu: c[A.u], cv: c[A.v], rad: A.rad * (op.kind === 'scale' ? Math.abs(op.f) : 1) }; }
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

// ----- offset -----
function tooBig(r, E, k, ends) { if (r.error === EDGE || E.length > 300) return r; const m = maxOffset(E, k, ends); return { error: m > .01 ? `Ekkora offset ide nem fér el, legfeljebb ${fm(m)} mm.` : r.error }; }
const el = (q, u, v) => ({ a: [q.p0[u], q.p0[v]], b: [q.p1[u], q.p1[v]], ...(q.arc ? { c: [q.arc.cu, q.arc.cv], r: q.arc.rad, sw: q.arc.sweep } : {}) });
const planeOf = (M, q) => { const [u, v, h] = M.plane(q); return { u, v, h }; };
// a munkasíkban haladó, átírható előtolásos mozgás
function inPlane(M, q, pl = planeOf(M, q)) { const { u, v, h } = pl; if (!editable(q) || q.type === 'rapid' || q.turn || !q.p0 || M.plane(q)[0] !== u) return false; if (h && !near(q.p0[h], q.p1[h], 1e-5)) return false; return q.full || Math.hypot(q.p1[u] - q.p0[u], q.p1[v] - q.p0[v]) > 1e-5; }
const nextLive = (M, i, s) => { let j = i + s; while (M.Q[j] && !M.Q[j].real) j += s; return j; };
// a kijelölés összefüggő, egy síkban haladó darabjai
export function chains(M, sel) {
  const L = [...sel].sort((a, b) => a - b).filter(i => inPlane(M, M.Q[i])), out = []; if (!L.length) return { error: M.mill ? 'Offsethez a munkasíkban haladó előtolásos kontúrt jelölj ki.' : 'Offsethez előtolásos kontúrt jelölj ki.' };
  for (const i of L) { const c = out[out.length - 1], q = M.Q[i], p = c && M.Q[c.idx[c.idx.length - 1]]; if (c && nextLive(M, p.i, 1) === i && inPlane(M, q, c) && M.ax.every(a => near(p.p1[a], q.p0[a], 1e-4))) c.idx.push(i); else out.push({ ...planeOf(M, q), idx: [i] }); }
  for (const c of out) { c.E = c.idx.map(i => el(M.Q[i], c.u, c.v)); c.closed = isClosed(c.E); } return out;
}
// az i. mozgással összefüggő teljes kontúr; ha zárt hurok része, csak a hurok (rá- és kiállás nélkül)
export function contourAt(M, i) {
  const q = M.Q[i]; if (!q || !inPlane(M, q)) return []; const pl = planeOf(M, q), L = [i]; for (const s of [-1, 1]) { let j = nextLive(M, i, s); while (M.Q[j] && inPlane(M, M.Q[j], pl)) { s < 0 ? L.unshift(j) : L.push(j); j = nextLive(M, j, s); } }
  const at = L.indexOf(i); let best = null; for (let a = 0; a <= at; a++) for (let b = L.length - 1; b >= at; b--) if ((!best || b - a > best[1] - best[0]) && (b > a || q.full) && M.ax.every(x => near(M.Q[L[a]].p0[x], M.Q[L[b]].p1[x], 1e-4))) best = [a, b]; return best ? L.slice(best[0], best[1] + 1) : L;
}
// a két mozgás közti teljes szakasz
export const rangeOf = (M, a, b) => M.Q.filter(q => q.i >= Math.min(a, b) && q.i <= Math.max(a, b) && inPlane(M, q)).map(q => q.i);
// melyik oldal melyik: zárt kontúrnál kifelé (+1 / -1 a bal oldalhoz képest), esztergán az anyagtól el
export function outSide(M, sel) {
  const Ch = chains(M, sel); if (Ch.error) return { side: 0 }; const c = Ch[0]; if (c.closed) return { side: areaOf(c.E) > 0 ? -1 : 1, closed: true, cc: ccOf(M, Ch) }; if (M.mill) return { side: 0, cc: ccOf(M, Ch) };
  const B = c.idx[c.idx.length - 1], z = M.Q[B].p1, s = M.Q[c.idx[0]].p0, inner = boreSide(M, c); let N = [0, 0]; for (const e of c.E) { N[0] -= e.b[1] - e.a[1]; N[1] += e.b[0] - e.a[0]; }
  const n = M.Q[nextLive(M, B, 1)], w = [inner ? -1 : 1, 0]; if (n && n.p1 && n.type === 'rapid') w[1] = Math.sign(+(n.p1.z - z.z).toFixed(3)) * .3; if (Math.abs(N[0]) < Math.abs(N[1]) * .2) w[1] = s.z >= z.z || Math.abs(s.z - z.z) < 1 ? 1 : -1; return { side: N[0] * w[0] + N[1] * w[1] >= 0 ? 1 : -1, cc: ccOf(M, Ch) };
}
const ccOf = (M, Ch) => Ch.some(c => c.idx.some(i => (M.Q[i].e.segs[0].cc || 40) !== 40));
// esztergán: furatban dolgozik? (befelé áll ki, vagy kisebb átmérőről érkezett)
function boreSide(M, c) { const l = c.E[c.E.length - 1]; if (c.E.length > 1 && !l.c && Math.abs(l.b[1] - l.a[1]) < .01) return l.b[0] < l.a[0]; for (const [i, s] of [[c.idx[c.idx.length - 1], 1], [c.idx[0], -1]]) for (let j = nextLive(M, i, s), n = 0; M.Q[j] && n < 6 && M.Q[j].p0; j = nextLive(M, j, s), n++) { const q = M.Q[j], d = (q.p1.x - q.p0.x) * s; if (Math.abs(d) > .01) return d < 0; } return false; }

// az eredeti megtartása: a kontúr offsetelt példányai külön fogásként, kiállással és ráállással
function planCopies(M, op) {
  const { Q } = M, Ch = chains(M, new Set((op.sel || []).filter(i => Q[i] && editable(Q[i])))); if (Ch.error) return Ch; if (Ch.length > 1) return { error: Ch[0].idx.some(i => Q.some(q => q.i !== i && q.line === Q[i].line)) ? 'Ez a kontúr többször is lefut (hurok vagy alprogram). Az eredeti megtartásával nem másolható, csak átírható.' : 'Másolathoz egyetlen összefüggő kontúrt jelölj ki.' };
  const c = Ch[0], { u, v, idx, E } = c, A = Q[idx[0]], B = Q[idx[idx.length - 1]], n = Math.max(1, Math.min(50, Math.round(op.n || 1)));
  if (idx.some(i => Q.some(q => q.i !== i && q.line === Q[i].line)) || idx.some(i => Q[i].e.prog !== 0 || Q[i].e.subLocal)) return { error: 'Ez a kontúr többször is lefut, vagy alprogramban van. Az eredeti megtartásával nem másolható, csak átírható.' };
  if (idx.some(i => Q[i].inc)) return { error: 'A kontúr növekményes (G91) módban van, másolni nem tudom biztonságosan.' }; if (ccOf(M, Ch)) return { error: 'A kontúr G41 / G42 alatt van. Másolatot ide nem tudok tenni, az átírás viszont működik.' }; if (M.mt && c.h !== 'z') return { error: 'Itt csak az eredeti átírása működik, másolat nem.' };
  const passes = []; for (let k = 1; k <= n; k++) { const r = offsetEls(E, op.d * k); if (r.error === EDGE && !op.cut) for (const x of [B, A]) { const P = planCopies(M, { ...op, cut: true, sel: idx.filter(i => i !== x.i) }); if (!P.error) return P; }
    if (r.error) return { error: n > 1 ? `A ${k}. másolat (${fm(Math.abs(op.d) * k)} mm) már nem fér el. ${r.error}` : r.error }; const L = []; for (const e of r.els) { L.push({ ...e, F: Q[idx[e.i]].e.F, src: idx[e.i] }); const cap = r.caps.find(x => x.after === e.i); if (cap) L.push({ ...cap, F: Q[idx[e.i]].e.F, src: idx[e.i] }); } passes.push({ k, L }); }
  const X = M.mill ? c.h : 'x', lv = i => nextLive(M, i, -1), pr = Q[lv(A.i)], F0 = A.e.F; let safe, low = null, pf = F0;
  if (M.mill) {
    const h = A.p0[X]; let j = lv(A.i), top = null, zs = []; while (Q[j] && Q[j].real) { const q = Q[j]; if (q.type === 'feed' && q.p1[X] < q.p0[X] - 1e-6 && near(q.p1[X], h, 1e-4)) pf = q.e.F || pf; if (q.type === 'rapid') { if (low == null) low = q.p1[X]; if (q.p0 && !(near(q.p0[u], q.p1[u]) && near(q.p0[v], q.p1[v])) || !q.p0) { top = zs.length ? Math.max(...zs) : q.p1[X]; break; } zs.push(q.p1[X]); } j = lv(j); }
    if (top == null && zs.length) top = Math.max(...zs); if (top == null || top <= h + 1e-6) return { error: 'Nem találom a kontúr előtt a kiállási magasságot (gyorsjáratot az anyag felett), ezért másolatot nem tudok írni.' }; safe = top; if (low <= h + 1e-6 || low >= top - 1e-6) low = null;
  } else { const inner = boreSide(M, c), R = [A.p0.x, B.p1.x, ...passes.flatMap(p => p.L.flatMap(e => [e.a, e.b])).map(p => p[0]), ...E.flatMap(e => [e.a[0], e.b[0]])]; safe = inner ? Math.max(0, Math.min(...R) - 1) : Math.max(...R) + 1; if (pr && pr.type === 'rapid') pf = null; }
  const nx = Q[nextLive(M, B.i, 1)]; if (!op.before && nx && (nx.type !== 'rapid' || nx.e.prog !== 0 || !nx.rw)) return { error: 'A kontúr után nem gyorsjárat jön. Tedd a másolatokat az eredeti elé.' };
  const mv = [], cur = { ...(op.before || !nx ? (op.before ? A.p0 : B.p1) : nx.p1) }, go = (t, to, F) => { const p = { ...cur, ...to }; if (M.ax.some(a => !near(p[a], cur[a], 5e-6))) mv.push({ i: A.i, type: t, start: { ...cur }, end: p, F }); Object.assign(cur, p); };
  const approach = p => { go('rapid', { [X]: safe }); if (M.mill) { go('rapid', { [u]: p[0], [v]: p[1] }); if (low != null) go('rapid', { [X]: low }); go('feed', { [X]: A.p0[X] }, pf); } else { go('rapid', { z: p[1] }); go(pf == null ? 'rapid' : 'feed', { x: p[0] }, pf); } };
  for (const { k, L } of op.before ? [...passes].reverse() : passes) { mv.push({ note: `OFFSET ${fmtLike(Math.abs(op.d) * k, '.')}` }); approach(L[0].a); for (const e of L) { const to = { ...cur, [u]: e.b[0], [v]: e.b[1] }; mv.push({ i: e.src, type: e.c ? 'arc' : 'feed', start: { ...cur }, end: to, F: e.F, arc: e.c ? { u, v, cu: e.c[0], cv: e.c[1], rad: e.r, sweep: e.sw } : null }); Object.assign(cur, to); } }
  if (op.before) { mv.push({ note: 'EREDETI' }); approach([A.p0[u], A.p0[v]]); } else { const p = nx ? nx.p1 : B.p1; go('rapid', { [X]: safe }); if (M.mill) { go('rapid', { [u]: p[u], [v]: p[v] }); go('rapid', { [X]: p[X] }); } else { go('rapid', { z: p.z }); go('rapid', { x: p.x }); } }
  return { copies: mv, changed: mv.filter(q => q.end), del: new Set(), at: op.before ? A.line : (nx || B).line + 1, before: !!op.before, first: A, prevF: (nx && !op.before ? nx : A).e.F };
}
function writeCopies(text, M, P, flip) {
  const nl = text.includes('\r\n') ? '\r\n' : '\n', L = text.split(/\r?\n/), sl = L.filter(spaced).length > L.length / 4 ? ' ' : '', out = [], off = P.first.off, mul = P.first.mul; let g = null, F = null;
  for (const m of P.copies) {
    if (m.note) { out.push(`(${m.note})`); continue; }
    const t = m.type === 'rapid' ? 0 : m.type === 'feed' ? 1 : (m.arc.sweep > 0) === (M.mill !== flip) ? 3 : 2, W = []; if (t !== g || t > 1) W.push('G' + t); g = t;
    for (const a of M.ax) if (!near(m.end[a], m.start[a], 5e-5)) W.push(NAME[a] + fmtLike((m.end[a] - off[a]) * mul[a], '.'));
    if (m.arc) { const A = m.arc; if (Math.abs(A.sweep) < 3.1) W.push('R' + fmtLike(A.rad, '.')); else for (const [a, c] of [[A.u, A.cu], [A.v, A.cv]]) { const d = c - m.start[a]; if (!near(d, 0, 5e-5)) W.push(OFF[a] + fmtLike(d, '.')); } }
    if (t && m.F > 0 && (F == null || !near(m.F, F))) { W.push('F' + fmtLike(m.F, '.')); F = m.F; } if (W.length > (t !== 0 || W[0][0] === 'G' ? 0 : -1) && W.some(w => w[0] !== 'G' && w[0] !== 'F' || t > 1)) out.push(W.join(sl));
  }
  if (P.before) { const s = L[P.at], ws = wordsOf(s), hasG = ws.some(w => w.a === 'G' && gOf(w) >= 0 && gOf(w) <= 3); let c = s; if (!hasG && g !== P.first.e.motion) c = put(c, 'G', String(P.first.e.motion), !!sl); if (F != null && !near(F, P.prevF) && !ws.some(w => w.a === 'F') && P.prevF > 0) c = put(c, 'F', fmtLike(P.prevF, '.'), !!sl); L[P.at] = c; }
  else if (F != null && P.prevF > 0 && !near(F, P.prevF)) out.push('F' + fmtLike(P.prevF, '.'));
  L.splice(P.at, 0, ...out); return { text: L.join(nl), map: text.split(/\r?\n/).map((_, i) => (i < P.at ? i : i + out.length)) };
}
function verifyCopies(M, P, M2) {
  const live = m => m.Q.filter(q => q.real && (q.full || q.turn || q.type === 'multi' || q.type === 'ref' || !q.p0 || m.ax.some(a => Math.abs(q.p0[a] - q.p1[a]) > 5e-5))), A = live(M), B = live(M2), want = P.changed.filter(m => m.type === 'arc' || M.ax.some(a => Math.abs(m.start[a] - m.end[a]) > 5e-5)), n0 = A.filter(q => (P.before ? q.i < P.first.i : q.e.prog !== 0 || q.line < P.at)).length, same = (p, q) => !p || !q || M.ax.every(a => near(p[a], q[a], .003)), tail = A.slice(n0);
  if (B.length !== A.length + want.length) return 'A másolat mozgásai nem a várt módon futnának le.';
  for (let i = 0; i < n0; i++) if (!same(A[i].p1, B[i].p1) || A[i].type !== B[i].type) return 'Az eredeti program is megváltozna.';
  for (let i = 0; i < want.length; i++) { const w = want[i], q = B[n0 + i]; if (q.type !== w.type || !same(q.p1, w.end) || (w.arc && (!q.arc || !near(q.arc.rad, w.arc.rad, .003) || !near(q.arc.sweep, w.arc.sweep, .02))) || (w.type !== 'rapid' && w.F > 0 && !near(q.e.F, w.F, 1e-4))) return 'A másolat nem a várt helyre kerülne.'; }
  for (let i = 0; i < tail.length; i++) { const a = tail[i], b = B[n0 + want.length + i]; if (a.type !== b.type || !same(a.p1, b.p1) || (a.type !== 'rapid' && !near(a.e.F || 0, b.e.F || 0, 1e-4))) return 'Az eredeti program is megváltozna.'; }
  return '';
}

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
  if (P.copies) { let e = ''; for (const flip of [false, true]) { const r = writeCopies(text, M, P, flip); e = verifyCopies(M, P, model(run(r.text), mill)); if (!e) return r; } return { error: `${e} A program nem változott.` }; }
  let why = ''; for (const flip of P.ins.size ? [false, true] : [false]) { const r = rewrite(text, M, P, flip); if (r.error) return r; why = verify(M, P, model(run(r.text), mill)); if (!why) return { text: r.text, map: r.map }; }
  return { error: `${why} A program nem változott, ezt a kódban kell átírni.` };
}
