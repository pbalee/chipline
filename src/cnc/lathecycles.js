// Esztergaciklusok (Fanuc „A” rendszer) – a pálya kiszámítása mozgáslistává.
// Minden koordináta munkadarab-koordinátában: r = sugár (X/2), z.
// A függvények csak geometriát adnak vissza: [{ t: 'rapid' | 'feed' | 'thread', r, z, f? }];
// az időt és a rajzot az értelmező (interp.js) számolja belőlük.

const EPS = 1e-9;

// Ív középpontja ugyanazzal a megállapodással, mint az interp.js addArc-ja (r jobbra, z fel; cw az r–z síkban)
export function arcPoints(from, to, cw, R, I, K) {
  let cr, cz, rad;
  if (R != null) {
    const dx = to.r - from.r, dz = to.z - from.z, c = Math.hypot(dx, dz);
    if (c < EPS) return null;
    rad = Math.abs(R);
    const h = Math.sqrt(Math.max(0, rad * rad - c * c / 4));
    const mx = (from.r + to.r) / 2, mz = (from.z + to.z) / 2, ux = dx / c, uz = dz / c;
    let side = cw ? -1 : 1; if (R < 0) side = -side;
    cr = mx + side * h * -uz; cz = mz + side * h * ux;
  } else { cr = from.r + (I || 0); cz = from.z + (K || 0); rad = Math.hypot(from.r - cr, from.z - cz); }
  const a0 = Math.atan2(from.z - cz, from.r - cr), a1 = Math.atan2(to.z - cz, to.r - cr);
  let sw = a1 - a0;
  if (cw) { while (sw >= -1e-12) sw -= 2 * Math.PI; } else { while (sw <= 1e-12) sw += 2 * Math.PI; }
  const n = Math.max(4, Math.ceil(Math.abs(sw) / (Math.PI / 36)));
  const pts = [];
  for (let k = 1; k < n; k++) { const a = a0 + sw * k / n; pts.push({ r: cr + rad * Math.cos(a), z: cz + rad * Math.sin(a) }); }
  pts.push({ r: to.r, z: to.z });
  return pts;
}

// A P..Q mondatok kontúrja. lines: értelmezett sorok, ev: kifejezés-kiértékelő, start: {r,z}
// Visszaad: [{ r, z, mo, f }] – az első elem a kezdőpont (A). mo: 0 = gyorsjárat, 1 = előtolás.
export function contourOf(lines, iP, iQ, start, ev, opt = {}) {
  const pts = [{ r: start.r, z: start.z, mo: 0 }];
  let r = start.r, z = start.z, mo = opt.motion ?? 0, cc = opt.cc ?? 40;
  for (let k = iP; k <= iQ && k < lines.length; k++) {
    const q = lines[k]; if (!q || !q.words || !q.words.length) continue;
    const v = {}; let gm = null;
    for (const { a, e } of q.words) {
      let val; try { val = ev(e); } catch { continue; }
      if (val == null) continue;
      if (a === 'G') { const g = Math.round(val * 10) / 10; if (g <= 3) gm = g; else if (g === 40 || g === 41 || g === 42) cc = g !== 40 && opt.arcFlip ? 83 - g : g; } else v[a] = val;
    }
    if (gm != null) mo = gm;
    const nr = v.X != null ? v.X / 2 : v.U != null ? r + v.U / 2 : r;
    const nz = v.Z != null ? v.Z : v.W != null ? z + v.W : z;
    if (Math.abs(nr - r) < EPS && Math.abs(nz - z) < EPS) { if (v.F != null && pts.length) pts[pts.length - 1].f = v.F; continue; }
    if (mo === 2 || mo === 3) {
      let cw = mo === 3; if (opt.arcFlip) cw = !cw;
      const ap = arcPoints({ r, z }, { r: nr, z: nz }, cw, v.R ?? null, v.I ?? 0, v.K ?? 0);
      if (ap) ap.forEach((p, i) => pts.push({ r: p.r, z: p.z, mo: 1, cc, f: i === 0 ? v.F : undefined }));
    } else pts.push({ r: nr, z: nz, mo: mo === 0 ? 0 : 1, cc, f: v.F });
    r = nr; z = nz;
  }
  return pts;
}

// G71/G72 II. típus (zsebes kontúr), a Fanuc leírás szerint: a szerszám a kezdőponthoz legközelebbi zsebet teljesen kinagyolja,
// utána megy a következőre; a zsebbe előtolással, a kontúr mentén megy le és jön ki. Két zseb között gyorsjárattal csak a már
// lemunkált szint fölött (visszahúzás, e) halad át.
export function hasPocket(prof, face) {
  const a = prof.slice(1).map(p => (face ? p.z : p.r)); if (!a.length) return false;
  const s = (face ? prof[0].z : prof[0].r) >= a[0] ? 1 : -1;
  return a.some((v, k) => k && (v - a[k - 1]) * s < -1e-6);
}
function pocketRough({ P, aAt, b0, bEnd, bdir, a0, lim, d, e, sg, go, pos }) {
  const h = b => { const v = aAt(b); return v == null ? -Infinity : v * sg; };      // magasság: a nagyobb érték mindig az anyagon kívülebb van
  const N = 1600, step = (bEnd - b0) / N, L = lim * sg, up = (x, y) => Math.max(x, y);
  let guard = 0;
  // a kontúr b1 és b2 közötti pontjai, a [lo, hi] magasságok közé vágva
  const wall = (b1, b2, lo, hi) => { const f = b2 < b1 ? 1 : -1; for (const q of P) if ((b1 - q[1]) * f > 1e-6 && (q[1] - b2) * f > 1e-6) go('feed', Math.min(hi, Math.max(lo, q[0] * sg)) * sg, q[1]); };
  const cross = (o, i, lv) => { for (let k = 0; k < 24; k++) { const m = (o + i) / 2; if (h(m) < lv - EPS) i = m; else o = m; } return i; };   // o: nem vágható, i: vágható oldal
  const level = (lv, r1, r2, hp) => {
    if (lv <= L + 1e-6 || ++guard > 4000) return;
    const iv = []; let s = null, prev = r1;
    const n = Math.max(2, Math.ceil((r2 - r1) / step - 1e-9));
    for (let k = 0; k <= n; k++) {
      const b = r1 + (r2 - r1) * k / n, cut = h(b) < lv - EPS;
      if (cut && s == null) s = k ? cross(prev, b, lv) : b;
      if (!cut && s != null) { iv.push([s, cross(b, prev, lv)]); s = null; }
      prev = b;
    }
    if (s != null) iv.push([s, r2]);
    // két szomszédos zseb között a gerinc teteje: eddig jön ki az egyikből, innen megy le a másikba
    const ridge = (x, y) => { let bb = x, hh = -Infinity; for (let k = 0; k <= 60; k++) { const b = x + (y - x) * k / 60, v = h(b); if (v > hh + 1e-9) { hh = v; bb = b; } } for (const q of P) if ((x - q[1]) * (q[1] - y) >= 0 && q[0] * sg > hh) { hh = q[0] * sg; bb = q[1]; } return bb; };
    const cuts = iv.map((_, i) => (i ? ridge(iv[i - 1][1], iv[i][0]) : r1)); cuts.push(r2);
    iv.forEach(([s1, s2], i) => {
      const open1 = Math.abs(s1 - b0) < 1e-6, open2 = Math.abs(s2 - bEnd) < 1e-6 || Math.abs(s2 - r2) < 1e-6;
      const over = Math.min(a0 * sg, hp + e), safe = up(pos()[0] * sg, over);
      go('rapid', safe * sg, pos()[1]);
      if (open1) { go('rapid', safe * sg, b0); go('rapid', lv * sg, b0); }
      else {
        const top = Math.min(hp, Math.max(lv, h(cuts[i])));
        go('rapid', safe * sg, cuts[i]); go('rapid', over * sg, cuts[i]); go('feed', top * sg, cuts[i]);
        wall(cuts[i], s1, lv, hp); go('feed', lv * sg, s1);
      }
      go('feed', lv * sg, s2);
      let out = lv;
      if (!open2) { wall(s2, cuts[i + 1], lv, hp); out = Math.min(hp, Math.max(lv, h(cuts[i + 1]))); go('feed', out * sg, cuts[i + 1]); }
      go('feed', (out + e) * sg, open2 ? s2 + bdir * e : cuts[i + 1]);
      level(lv - d, s1, s2, lv);
    });
  };
  level(a0 * sg - d, b0, bEnd, a0 * sg);
}

// G71 (hossz) / G72 (homlok) nagyolás. prof: contourOf eredménye; u: ráhagyás X-ben (sugár), w: Z-ben
// d: fogásmélység, e: visszahúzás
export function roughCycle(prof, start, { face = false, d = 1, e = 0.5, u = 0, w = 0 } = {}) {
  const mv = [];
  const sw = (a, b) => (face ? [b, a] : [a, b]);             // [szint, vágás] <-> [r, z]
  const P = prof.slice(1).map(p => (face ? [p.z + w, p.r + u] : [p.r + u, p.z + w]));
  if (!P.length) return mv;
  const [a0, b0] = face ? [start.z, start.r] : [start.r, start.z];
  const ext = a0 >= P[0][0];
  d = Math.max(0.05, Math.abs(d) || 1); e = Math.abs(e);
  const bEnd = P[P.length - 1][1];
  const aAt = (bq) => {
    let best = null;
    for (let k = 0; k < P.length - 1; k++) {
      const [x1, z1] = P[k], [x2, z2] = P[k + 1];
      if ((bq <= z1 + EPS && bq >= z2 - EPS) || (bq >= z1 - EPS && bq <= z2 + EPS)) {
        const v = Math.abs(z2 - z1) < EPS ? (ext ? Math.max(x1, x2) : Math.min(x1, x2)) : x1 + (x2 - x1) * (bq - z1) / (z2 - z1);
        best = best == null ? v : (ext ? Math.max(best, v) : Math.min(best, v));
      }
    }
    return best;
  };
  const lim = ext ? Math.min(...P.map(q => q[0])) : Math.max(...P.map(q => q[0]));
  const go = (t, A, B) => { const [r, z] = sw(A, B); mv.push({ t, r, z }); };
  let curA = a0, curB = b0;
  const goS = (t, A, B) => { go(t, A, B); curA = A; curB = B; };
  const bdir = bEnd < b0 ? 1 : -1;
  // II. típus: a kontúrban zseb van (az átmérő visszafelé is változik)
  const pocket = hasPocket(prof, face);
  if (pocket) pocketRough({ P, aAt, b0, bEnd, bdir, a0, lim, d, e, sg: ext ? 1 : -1, go: goS, pos: () => [curA, curB] });
  let guard = 0;
  for (let lv = pocket ? lim : ext ? a0 - d : a0 + d; ext ? lv > lim + 1e-6 : lv < lim - 1e-6; lv += ext ? -d : d) {
    if (++guard > 2000) break;
    const iv = []; const N = 800; let inCut = false, ba = null, prevB = b0;
    for (let k = 0; k <= N; k++) {
      const bq = b0 + (bEnd - b0) * k / N; const ap = aAt(bq);
      const cut = ap == null ? true : (ext ? ap < lv - EPS : ap > lv + EPS);
      if (cut && !inCut) { inCut = true; ba = bq; }
      if ((!cut || k === N) && inCut) { inCut = false; iv.push([ba, cut ? bq : prevB]); }
      prevB = bq;
    }
    for (const [ba1, bb1] of iv) {
      const out = ext ? lv + e : lv - e;
      const atStart = Math.abs(ba1 - b0) < 1e-6;
      if (!atStart) goS('rapid', ext ? Math.max(curA, out) : Math.min(curA, out), ba1);
      goS(atStart ? 'rapid' : 'feed', lv, ba1);
      goS('feed', lv, bb1);
      goS('feed', out, bb1 + bdir * e);
      goS('rapid', out, b0);
    }
  }
  // utolsó fogás a kontúr mentén (ráhagyással), majd vissza a kezdőpontba
  if (pocket) { goS('rapid', a0, curB); goS('rapid', a0, b0); }
  goS('rapid', P[0][0], curB);
  goS('rapid', P[0][0], b0);
  for (const q of P) goS('feed', q[0], q[1]);
  if (face) { go('rapid', start.z, mv[mv.length - 1].r); } else { go('rapid', start.r, mv[mv.length - 1].z); }
  mv.push({ t: 'rapid', r: start.r, z: start.z });
  return mv;
}

// G73 alakmásoló ciklus: a kontúr eltolva (i, k összesen), n fogásban közelít a ráhagyásig
export function patternCycle(prof, start, { i = 0, k = 0, n = 1, u = 0, w = 0 } = {}) {
  const mv = []; n = Math.max(1, Math.round(n));
  for (let p = 1; p <= n; p++) {
    const f = n > 1 ? (n - p) / (n - 1) : 0;
    const dr = u + i * f, dz = w + k * f;
    const pts = prof.slice(1);
    pts.forEach((q, j) => mv.push({ t: j === 0 ? 'rapid' : 'feed', r: q.r + dr, z: q.z + dz, f: q.f }));
    mv.push({ t: 'rapid', r: start.r, z: mv[mv.length - 1].z }, { t: 'rapid', r: start.r, z: start.z });
  }
  return mv;
}

// G70 simítás: a kontúr úgy, ahogy programozva van, majd vissza a kezdőpontba
export function finishCycle(prof, start) {
  const mv = prof.slice(1).map(q => ({ t: q.mo === 0 ? 'rapid' : 'feed', r: q.r, z: q.z, f: q.f, cc: q.cc }));
  if (!mv.length) return mv;
  mv.push({ t: 'rapid', r: start.r, z: mv[mv.length - 1].z }, { t: 'rapid', r: start.r, z: start.z });
  return mv;
}

// G74 (homlok: fogások Z-ben, eltolás X-ben) / G75 (beszúrás: fogások X-ben, eltolás Z-ben) – csipegetve
// tgt: {r,z} a végpont; peck: fogáshossz a fő irányban; step: eltolás a másik irányban; e: visszahúzás
export function peckCycle(start, tgt, { axis = 'z', peck = 0, step = 0, e = 0.5 } = {}) {
  const mv = [];
  const main = axis, side = axis === 'z' ? 'r' : 'z';
  const m0 = start[main], m1 = tgt[main], s0 = start[side], s1 = tgt[side];
  const md = Math.sign(m1 - m0) || 1, sd = Math.sign(s1 - s0) || 1;
  const L = Math.abs(m1 - m0), S = Math.abs(s1 - s0);
  peck = peck > 0 ? peck : L; step = step > 0 ? step : (S || 1);
  const pt = (mVal, sVal) => (main === 'z' ? { r: sVal, z: mVal } : { r: mVal, z: sVal });
  let guard = 0;
  for (let s = 0; ; s = Math.min(S, s + step)) {
    if (++guard > 500) break;
    const sv = s0 + sd * s;
    if (s > 0) mv.push({ t: 'rapid', ...pt(m0, sv) });
    let depth = 0, g2 = 0;
    while (depth < L - 1e-6 && ++g2 < 2000) {
      depth = Math.min(L, depth + peck);
      mv.push({ t: 'feed', ...pt(m0 + md * depth, sv) });
      if (depth < L - 1e-6 && e > 0) mv.push({ t: 'rapid', ...pt(m0 + md * Math.max(0, depth - e), sv) });
    }
    mv.push({ t: 'rapid', ...pt(m0, sv) });
    if (s >= S - 1e-6) break;
  }
  mv.push({ t: 'rapid', r: start.r, z: start.z });
  return mv;
}

// G76 többfogásos menetvágás. root: a menet tövének sugara (X/2), zEnd, taper i (sugár, a kezdő és vég eltérése),
// k: menetmélység (sugár), dFirst: első fogás mélysége, dMin: legkisebb fogás, fin: simítási ráhagyás, m: simító fogások száma
export function threadCycle(start, { root, zEnd, i = 0, k, dFirst, dMin = 0, fin = 0, m = 1 } = {}) {
  const mv = [];
  const sgn = start.r >= root ? 1 : -1;             // külső menet: a tő a kezdőpont alatt
  const passes = [];
  if (k > 0) {
    const kr = Math.max(0, k - fin);
    const d1 = dFirst > 0 ? dFirst : kr;
    let n = 1, prev = 0;
    while (prev < kr - 1e-9 && n < 200) {
      let dn = Math.min(kr, d1 * Math.sqrt(n));
      if (dn - prev < dMin && dn < kr) dn = Math.min(kr, prev + dMin);
      passes.push(dn); prev = dn; n++;
    }
    for (let j = 0; j < Math.max(1, Math.round(m)); j++) passes.push(k);
  } else passes.push(0);
  for (const dd of passes) {
    const rEnd = root + sgn * (k - dd);
    mv.push({ t: 'rapid', r: rEnd + i, z: start.z });
    mv.push({ t: 'thread', r: rEnd, z: zEnd });
    mv.push({ t: 'rapid', r: start.r, z: zEnd });
    mv.push({ t: 'rapid', r: start.r, z: start.z });
  }
  return mv;
}

// G90 (hossz), G94 (homlok), G92 (menet) egyszerű, modális ciklusok egy fogása. R: kúposság
export function simpleCycle(g, start, tgt, R = 0) {
  if (g === 94) return [
    { t: 'rapid', r: start.r, z: tgt.z + R }, { t: 'feed', r: tgt.r, z: tgt.z },
    { t: 'feed', r: tgt.r, z: start.z }, { t: 'rapid', r: start.r, z: start.z }];
  const cut = g === 92 ? 'thread' : 'feed';
  return [
    { t: 'rapid', r: tgt.r + R, z: start.z }, { t: cut, r: tgt.r, z: tgt.z },
    { t: g === 92 ? 'rapid' : 'feed', r: start.r, z: tgt.z }, { t: 'rapid', r: start.r, z: start.z }];
}

// P/Q a G74/G75/G76-ban: tizedespont nélkül mikronban (Fanuc), egyébként mm
export const microns = (v) => (v == null ? null : (Number.isInteger(v) && Math.abs(v) >= 10 ? v / 1000 : v));
