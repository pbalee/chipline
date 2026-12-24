// G41 / G42 sugárkorrekció: az eltolt pálya (marón a szerszámközép, esztergán a lapka elméleti csúcsának tényleges útja).
// A G41 a haladási irány bal, a G42 a jobb oldalára tol. Bekapcsoláskor és G40-nél a Fanuc „A” típusú rá- és leállása:
// a rákapcsoló mondat végén a szerszám a következő elem kezdőpontjára merőlegesen áll. Külső saroknál a meghosszabbított
// egyenesek metszéspontja (90°-nál élesebb saroknál két pont), belső saroknál az eltolt elemek metszéspontja.
// Csak a rajzhoz és az anyagleválasztáshoz: az időt és a kijelzett koordinátát a programozott pálya adja.

const E = 1e-7;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], len = v => Math.hypot(v[0], v[1]);
const unit = v => { const l = len(v) || 1; return [v[0] / l, v[1] / l]; };
const cross = (a, b) => a[0] * b[1] - a[1] * b[0], dot = (a, b) => a[0] * b[0] + a[1] * b[1];

// egy elem (egyenes vagy pontokra bontott ív) eltolása; k: előjeles eltolás a haladási irány bal oldala felé
function offsetItem(P, k, ctr) {
  const d = []; for (let i = 0; i + 1 < P.length; i++) d.push(unit(sub(P[i + 1], P[i])));
  const nrm = v => [-v[1] * k, v[0] * k], out = []; let bad = false;
  if (ctr) {                                                    // ív: a pontos érintő szerint, nem a húrokéval
    const tan = P.map((p, i) => { const q = unit(sub(p, ctr)), t = [-q[1], q[0]]; return dot(t, d[Math.min(i, d.length - 1)]) < 0 ? [-t[0], -t[1]] : t; });
    P.forEach((p, i) => { const n = nrm(tan[i]); out.push([p[0] + n[0], p[1] + n[1]]); });
    for (let i = 0; i < d.length; i++) if (dot(sub(out[i + 1], out[i]), d[i]) < -1e-5) bad = true;
    return { out, bad, d0: tan[0], d1: tan[tan.length - 1] };
  }
  for (let i = 0; i < P.length; i++) {
    const a = d[Math.max(0, i - 1)], b = d[Math.min(d.length - 1, i)], na = nrm(a), nb = nrm(b), c = Math.max(0.05, 1 + dot(a, b));
    out.push([P[i][0] + (na[0] + nb[0]) / c, P[i][1] + (na[1] + nb[1]) / c]);
  }
  for (let i = 0; i < d.length; i++) if (dot(sub(out[i + 1], out[i]), d[i]) < -1e-6) bad = true;   // a belső ív sugara kisebb a szerszáménál
  return { out, bad, d0: d[0], d1: d[d.length - 1] };
}
// két vonallánc metszéspontja: az elsőn hátulról, a másodikon elölről keresve; vissza: [i, j, pont]
function meet(A, B) {
  for (let i = A.length - 2; i >= 0; i--) for (let j = 0; j + 1 < B.length; j++) {
    const r = sub(A[i + 1], A[i]), s = sub(B[j + 1], B[j]), q = sub(B[j], A[i]), den = cross(r, s);
    if (Math.abs(den) < 1e-12) continue;
    const t = cross(q, s) / den, u = cross(q, r) / den;
    const et = 2e-3 / Math.max(len(r), 2e-3), eu = 2e-3 / Math.max(len(s), 2e-3);       // 2 ezred tűrés a pontokra bontott íveknél
    if (t >= -et && t <= 1 + et && u >= -eu && u <= 1 + eu) return [i, j, [A[i][0] + r[0] * t, A[i][1] + r[1] * t]];
  }
  return null;
}

/**
 * items: [{ pts: [[u, v], …] a programozott elem, cc: 40 | 41 | 42, r: sugár, c: [u, v] a sugár középpontja a kijelzett ponthoz képest,
 *           arc: ív-e, ctr: az ív középpontja, brk: itt megszakad a lánc }]
 * Az elemekre teszi: out: [[u, v], …] az eltolt elem (vagy null, ha nincs korrekció), err: 'small' | 'arc'
 */
export function compensate(items) {
  const L = [];
  for (const it of items) {
    it.out = null; it.err = null;
    const P = []; for (const p of it.pts) if (!P.length || Math.hypot(p[0] - P[P.length - 1][0], p[1] - P[P.length - 1][1]) > E) P.push(p);
    it.P = P; it.on = it.cc === 41 || it.cc === 42; it.still = P.length < 2;
  }
  // láncok: az egymás utáni, síkban mozgó elemek
  let prev = null;
  for (const it of items) {
    if (it.brk) prev = null;
    if (it.still) { it.after = prev; continue; }
    it.start = it.on && !(prev && prev.on); it.cancel = !it.on && !!(prev && prev.on);
    it.prev = prev; if (prev) prev.next = it; it.next = null;
    if (it.on && !it.start) { const o = offsetItem(it.P, (it.cc === 41 ? 1 : -1) * it.r, it.ctr); Object.assign(it, o); if (o.bad) it.err = 'small'; }
    prev = it; L.push(it);
  }
  // sarkok a korrekciós elemek között
  for (const a of L) {
    const b = a.next; if (!a.out || a.start || !b || !b.out || b.start) continue;
    const X = b.P[0], turn = cross(a.d1, b.d0), dt = dot(a.d1, b.d0);
    if (a.cc !== b.cc || a.r !== b.r) { b.out.unshift(a.out[a.out.length - 1]); continue; }
    const k = (a.cc === 41 ? 1 : -1) * a.r;
    if (Math.abs(turn) < 1e-3 && dt > 0) { b.out[0] = a.out[a.out.length - 1]; continue; }
    if (turn * k < 0) {                                         // külső sarok
      const na = [-a.d1[1] * k, a.d1[0] * k], nb = [-b.d0[1] * k, b.d0[0] * k], R = Math.abs(k);
      if (dt >= -1e-9) { const c = 1 + dt, m = [X[0] + (na[0] + nb[0]) / c, X[1] + (na[1] + nb[1]) / c]; a.out.push(m); b.out.unshift(m); }
      else {
        const p = [X[0] + na[0] + a.d1[0] * R, X[1] + na[1] + a.d1[1] * R], q = [X[0] + nb[0] - b.d0[0] * R, X[1] + nb[1] - b.d0[1] * R];
        a.out.push(p); b.out.unshift(p, q);
      }
    } else {                                                    // belső sarok
      const m = Math.abs(k) < E ? null : meet(a.out, b.out);
      if (m) { a.out = [...a.out.slice(0, m[0] + 1), m[2]]; b.out = [m[2], ...b.out.slice(m[1] + 1)]; }
      else { if (Math.abs(k) >= E) b.err = b.err || 'small'; b.out.unshift(a.out[a.out.length - 1]); }
    }
  }
  const sh = (it, p) => (it.c ? [p[0] - it.c[0], p[1] - it.c[1]] : p);   // sugárközépből kijelzett pont (lapkacsúcs)
  const raw = new Map(L.map(it => [it, it.out]));
  for (const it of L) {
    if (it.start) {
      const n = it.next, o = n && n.on ? raw.get(n) : null;
      let end; if (o) end = o[0]; else { const q = offsetItem(it.P, (it.cc === 41 ? 1 : -1) * it.r, it.ctr); end = q.out[q.out.length - 1]; }
      if (it.arc) it.err = 'arc';
      it.out = [it.P[0], sh(it, end)]; it.end = it.out[1];
    } else if (it.cancel) { it.out = [it.prev.end, it.P[it.P.length - 1]]; it.end = null; }
    else if (it.on) { it.out = raw.get(it).map(p => sh(it, p)); it.end = it.out[it.out.length - 1]; }
  }
  // síkban álló mozgás (pl. csak Z a marón): marad az eltolt helyen
  for (const it of items) if (it.still && it.after && it.after.on && it.after.end) it.out = [it.after.end, it.after.end];
  return items;
}

// pont az eltolt elemen: u = 0…1 az út mentén
export function pointOn(q, u) {
  if (!q.cum) { q.cum = [0]; for (let i = 1; i < q.length; i++) q.cum.push(q.cum[i - 1] + Math.hypot(...q[i].map((v, k) => v - q[i - 1][k]))); }
  const L = q.cum[q.length - 1] * Math.max(0, Math.min(1, u)); let i = 1; while (i < q.length - 1 && q.cum[i] < L) i++;
  const a = q.cum[i - 1], b = q.cum[i], f = b > a ? (L - a) / (b - a) : 1;
  return q[i - 1].map((v, k) => v + (q[i][k] - v) * f);
}
// a [u0, u1] rész pontjai
export function partOf(q, u0, u1) {
  const out = [pointOn(q, u0)], L = q.cum[q.length - 1];
  for (let i = 1; i < q.length - 1; i++) if (q.cum[i] > u0 * L + 1e-9 && q.cum[i] < u1 * L - 1e-9) out.push(q[i]);
  out.push(pointOn(q, u1)); return out;
}

const MSG = {
  small: r => `G41/G42: a szerszám sugara (R${+r.toFixed(3)}) nem fér el a belső sarokban vagy ívben, a vezérlő itt riasztana`,
  arc: () => 'G41/G42: a korrekciót egyenes mondatban (G0 vagy G1) kell bekapcsolni, ívnél a vezérlő riaszt',
};
const collect = (warns, seen, it) => { if (it.err && !seen.has(it.e.line + it.err)) { seen.add(it.e.line + it.err); warns.push({ line: it.e.prog === 0 ? it.e.line : (it.e.callLine ?? it.e.line), msg: MSG[it.err](it.r), kind: 'error' }); } };

// Eszterga: noseOf(e) -> { re, c: [dr, dz] a sugár középpontja a csúcstól } | null. A szakaszokra teszi: sg.co = [[r, z], …]
export function compLathe(trace, noseOf) {
  const items = [], warns = [], seen = new Set(); let any = false, tool = null;
  for (const e of trace) for (const sg of e.segs) {
    delete sg.co;
    let pts = [[sg.from.z, sg.from.r], [sg.to.z, sg.to.r]];
    if (sg.type === 'arc') { const n = Math.max(4, Math.ceil(Math.abs(sg.sweep) / (Math.PI / 60))); pts = Array.from({ length: n + 1 }, (_, i) => { const a = sg.a0 + sg.sweep * i / n; return [sg.c.z + sg.rad * Math.sin(a), sg.c.r + sg.rad * Math.cos(a)]; }); pts[n] = [sg.to.z, sg.to.r]; }
    let cc = sg.type === 'ref' ? 40 : sg.cc || 40, n = null;
    if (cc !== 40) {
      any = true; n = noseOf(e);
      if (!n) { if (!seen.has('t' + e.tool)) { seen.add('t' + e.tool); warns.push({ line: e.prog === 0 ? e.line : (e.callLine ?? e.line), msg: `G41/G42: add meg a ${e.tool || 'szerszám'} lapkáját a Szerszámtáblában, és látszik a korrekciós pálya`, kind: 'warn' }); } cc = 40; }
    }
    items.push({ e, sg, pts, cc, r: n ? n.re : 0, c: n ? [n.c[1], n.c[0]] : null, arc: sg.type === 'arc', ctr: sg.type === 'arc' ? [sg.c.z, sg.c.r] : null, brk: tool !== e.tool }); tool = e.tool;
  }
  if (any) for (const it of compensate(items)) { if (it.out) it.sg.co = it.out.map(([z, r]) => [r, z]); collect(warns, seen, it); }
  return warns;
}

// Maró: radOf(e) -> sugár | null. sg.co = [[x, y, z], …] gépkoordinátában, sg.com: a gép pontja u-nál (a szerszám rajzához)
export function compMill(res, radOf) {
  const items = [], warns = [], seen = new Set(); let any = false, last = null;
  const AX = { 17: ['x', 'y', 'z'], 18: ['z', 'x', 'y'], 19: ['y', 'z', 'x'] }, rotKey = m => ['a', 'b', 'c'].map(k => (m[k] || 0).toFixed(4)).join();
  for (const e of res.trace) for (const sg of e.segs) {
    delete sg.co; delete sg.cf;
    let cc = sg.type === 'ref' ? 40 : sg.cc || 40, r = 0; const pol = sg.polar, ax = AX[sg.pl] || AX[17], spin = rotKey(sg.from) !== rotKey(sg.to);
    if (res.kinType === 'millturn' && !pol && !sg.mm) cc = 40;                  // esztergálás a maróközponton: nincs lapkaadat
    if (cc !== 40) {
      any = true; r = radOf(e);
      const id = e.dn != null ? 'd' + e.dn : 't' + e.tool;
      if (r == null) { if (!seen.has(id)) { seen.add(id); warns.push({ line: e.prog === 0 ? e.line : (e.callLine ?? e.line), msg: e.dn != null && 'T' + e.dn !== e.tool ? `G41/G42: a mondat a D${e.dn} korrekciót kéri, de a szerszámtábla ${e.dn}. sorában nincs átmérő vagy D sugár` : `G41/G42: add meg a ${e.tool || 'szerszám'} átmérőjét a szerszámtáblában, és látszik a korrekciós pálya`, kind: 'warn' }); } cc = 40; }
    }
    const src = pol ? sg.pp : sg.pm, iu = pol ? 0 : 'xyz'.indexOf(ax[0]), iv = pol ? 1 : 'xyz'.indexOf(ax[1]), ih = 3 - iu - iv;
    const key = [e.tool, pol ? 'p' : sg.pl, e.sub, pol ? '' : rotKey(sg.from)].join('|');
    if (spin && !pol) cc = 40;
    items.push({ e, sg, pts: src.map(p => [p[iu], p[iv]]), cc, r: r || 0, arc: sg.type === 'arc', ctr: sg.type !== 'arc' ? null : pol ? [pol.arc.cu, pol.arc.cv] : sg.arc.u === ax[0] ? [sg.arc.cu, sg.arc.cv] : null, brk: last !== key, iu, iv, ih, h0: src[0][ih], h1: src[src.length - 1][ih], pol }); last = spin && !pol ? null : key;
  }
  if (any) for (const it of compensate(items)) {
    collect(warns, seen, it); if (!it.out || (!it.r && it.on)) continue;
    let L = 0; const cum = it.out.map((p, i) => (i ? (L += Math.hypot(p[0] - it.out[i - 1][0], p[1] - it.out[i - 1][1])) : 0));
    const q = it.out.map((p, i) => { const o = []; o[it.iu] = p[0]; o[it.iv] = p[1]; o[it.ih] = it.h0 + (it.h1 - it.h0) * (L > 0 ? cum[i] / L : i / Math.max(1, it.out.length - 1)); return o; });
    it.sg.co = q; const s = it.sg;
    if (it.pol) s.cf = { pp: q };
    else { const M = q.map(p => ({ ...s.from, x: p[0], y: p[1], z: p[2] })); s.cf = { pm: q, pp: M.map(m => res.toPart(m, s.wcs, s.sub)), pw: M.map(m => res.toProg(m, s.wcs)) }; }
  }
  return warns;
}
// a szerszám tényleges helye (gépkoordináta) a kiválasztott szakasz u pontján; null, ha nincs korrekció
export function compMillPos(sg, u, m) {
  if (!sg || !sg.co) return null;
  const p = pointOn(sg.co, u);
  if (!sg.polar) return { ...m, x: p[0], y: p[1], z: p[2] };
  const P = sg.polar; return { ...m, x: Math.hypot(p[0], p[1]) + P.offX, c: Math.atan2(-p[1], p[0]) * 180 / Math.PI / P.cs + P.offC };
}
