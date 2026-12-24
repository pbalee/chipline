// Két revolver (csatorna) közös idővonala M5xx szinkronkódokkal
import { segPoint } from './interp.js';

// chans: { L: interpretResult|null, R: interpretResult|null }
// Ha valamelyik oldal riasztással (#3000) kiáll, vagy o.strict, a szinkron szigorú: eltérő vagy pár nélküli kódnál
// az oldal ott marad, ahogy a gépen. Különben az eltérést csak jelzi és továbbmegy, hogy a pálya végig látszódjon.
// o.loose: eltérő kódok átengedése, de a riasztással megállt oldalra a másik vár.
export function buildTimeline(chans, o = {}) {
  const sides = ['L', 'R'].filter(s => chans[s]);
  const dual = sides.length === 2;
  const strict = dual && (o.strict || sides.some(s => chans[s].alarm));
  const tl = { sides, dual, ch: {}, syncs: [], warnings: [], total: 0, stop: null };
  const held = {};   // oldal -> { code, line, prog, idx }: ennél a szinkronkódnál ragadt
  for (const s of sides) {
    const n = chans[s].trace.length;
    // az előző összefűzés jelölései ne maradjanak meg (pl. amikor előbb csak az egyik oldal volt nyitva)
    for (const e of chans[s].trace) if (e.sync != null) { delete e.syncHeld; delete e.syncSkipped; delete e.syncOrphan; delete e.syncMismatch; }
    tl.ch[s] = { res: chans[s], t0: new Float64Array(n), t1: new Float64Array(n), wait: new Float64Array(n), pos: 0, time: 0 };
  }
  // egy csatorna léptetése a következő szinkronkódig (azt is beleértve, várakozás nélkül)
  const advance = (s) => {
    const c = tl.ch[s]; const tr = c.res.trace;
    while (c.pos < tr.length) {
      const e = tr[c.pos];
      c.t0[c.pos] = c.time;
      c.time += e.dur;
      c.t1[c.pos] = c.time;
      if (e.sync != null && dual) return e; // szinkronnál megállunk
      if (e.sync != null && !dual) e.syncSkipped = true;
      c.pos++;
    }
    return null;
  };
  if (!dual) {
    advance(sides[0]);
  } else {
    const L = tl.ch.L, R = tl.ch.R;
    let guard = 0;
    while (guard++ < 100000) {
      const eL = advance('L');
      const eR = advance('R');
      if (!eL && !eR) break;
      if (strict && !(eL && eR && (o.loose || eL.sync === eR.sync))) {
        for (const [s, e] of [['L', eL], ['R', eR]]) if (e) { e.syncHeld = true; held[s] = { code: e.sync, line: e.line, prog: e.prog, idx: tl.ch[s].pos }; }
        break;
      }
      if (eL && eR) {
        if (eL.sync !== eR.sync) {
          tl.warnings.push({ msg: `Szinkron eltérés: bal M${eL.sync} (sor ${eL.line + 1}) ↔ jobb M${eR.sync} (sor ${eR.line + 1})`, lineL: eL.line, lineR: eR.line });
          eL.syncMismatch = eR.syncMismatch = true;
        }
        const t = Math.max(L.time, R.time);
        L.wait[L.pos] = t - L.time; R.wait[R.pos] = t - R.time;
        L.t1[L.pos] = t; R.t1[R.pos] = t;
        L.time = R.time = t;
        tl.syncs.push({ code: eL.sync, t, lineL: eL.line, lineR: eR.line, idxL: L.pos, idxR: R.pos });
        L.pos++; R.pos++;
      } else {
        const s = eL ? 'L' : 'R';
        const e = eL || eR; const c = tl.ch[s];
        e.syncOrphan = true;
        tl.warnings.push({ msg: `${s === 'L' ? 'Bal' : 'Jobb'} M${e.sync} (sor ${e.line + 1}): nincs párja a másik oldalon – átugorva`, ['line' + s]: e.line });
        c.pos++;
      }
    }
  }
  for (const s of sides) tl.total = Math.max(tl.total, tl.ch[s].time);
  // az elakadt oldal hátralévő mondatai nem futnak le
  for (const s of Object.keys(held)) {
    const c = tl.ch[s]; c.res = { ...c.res, trace: c.res.trace.slice(0, held[s].idx + 1), alarm: null };
    for (let i = held[s].idx + 1; i < c.t0.length; i++) c.t0[i] = c.t1[i] = Infinity;
  }
  const alarms = {};
  for (const s of sides) { const r = tl.ch[s].res; if (r.alarm) alarms[s] = { ...r.alarm, t: tl.ch[s].time }; }
  if (Object.keys(alarms).length || Object.keys(held).length) {
    const from = Object.keys(alarms).length ? Math.min(...Object.values(alarms).map(a => a.t)) : Infinity;
    // mit csinál a másik oldal az első riasztás után: forgácsolás (s), és visszatért-e a főprogramba
    const after = {};
    for (const s of sides) {
      const c = tl.ch[s]; let cut = 0, main = false, tool = null;
      c.res.trace.forEach((e, i) => {
        if (c.t1[i] <= from + 1e-9 && !(c.t0[i] >= from - 1e-9)) return;
        if (e.prog === 0 && c.t0[i] >= from - 1e-9 && i && !e.alarm) main = true;
        let t = c.t0[i] + e.dur - e.segs.reduce((a, q) => a + q.dur, 0);
        for (const q of e.segs) { const t2 = t + q.dur; if (q.type !== 'rapid' && q.type !== 'ref' && t2 > from + 1e-9) { cut += t2 - Math.max(t, from); tool = e.tool || tool; } t = t2; }
      });
      after[s] = { cut, main, tool, end: !alarms[s] && !held[s] };
    }
    tl.stop = { t: tl.total, from, alarms, held, after };
  }
  return tl;
}

// Bináris keresés: az a bejegyzés, amelyik T-ben aktív
export function indexAt(ch, T) {
  const t1 = ch.t1, n = ch.res.trace.length;
  if (!n) return -1;
  let lo = 0, hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (t1[mid] > T) hi = mid; else lo = mid + 1;
  }
  // nulla idejű bejegyzések átugrása, ha T már túl van rajtuk
  return lo;
}

// Csatorna állapota T időpontban
// a kijelzendő mozgásfajta: cikluson belül (G71, G76…) az éppen futó szakaszé, nem a mondat előtti G0/G1
export function motionNow(e, st) {
  const s = st && e.segs && e.segs.length > 1 && e.segs[Math.max(0, st.segIdx)];
  if (!s || e.motion > 1) return e.motion;
  return s.type === 'rapid' || s.type === 'ref' ? 0 : s.type === 'feed' ? 1 : e.motion;
}
export function stateAt(ch, T) {
  const tr = ch.res.trace;
  if (!tr.length) return null;
  let i = indexAt(ch, T);
  if (T >= ch.t1[tr.length - 1]) i = tr.length - 1;
  const e = tr[i];
  const t0 = ch.t0[i];
  const sp = ch.res.segPoint || segPoint;
  const P0 = e.pos0 || e.m0, P1 = e.pos1 || e.m1;
  let pos = P0 || P1, segIdx = -1, segU = 0, waiting = false, done = false;
  const local = T - t0;
  if (local >= e.dur) {
    pos = P1 || pos; segIdx = e.segs.length - 1; segU = 1;
    waiting = ch.wait[i] > 0 && T < ch.t1[i];
    done = true;
  } else if (e.segs.length) {
    let acc = 0;
    // szerszámcsere/dwell idő a mozgás előtt
    const motion = e.segs.reduce((a, s) => a + s.dur, 0);
    const pre = e.dur - motion;
    if (local < pre) { pos = P0; segIdx = -1; }
    else {
      let rem = local - pre;
      for (let k = 0; k < e.segs.length; k++) {
        const s = e.segs[k];
        if (rem <= s.dur || k === e.segs.length - 1) {
          const u = s.dur > 0 ? Math.min(1, rem / s.dur) : 1;
          pos = sp(s, u); segIdx = k; segU = u; break;
        }
        rem -= s.dur; acc += s.dur;
      }
    }
  }
  if (T >= ch.t1[tr.length - 1]) done = true;
  return { idx: i, e, pos, segIdx, segU, waiting, finished: T >= ch.t1[tr.length - 1] };
}

// Mondatonkénti léptetés: a következő mondat-határ T után (bármelyik csatornán)
export function nextBoundary(tl, T, side = null) {
  let best = Infinity;
  for (const s of tl.sides) {
    if (side && s !== side) continue;
    const ch = tl.ch[s]; const n = ch.t1.length;
    let i = indexAt(ch, T + 1e-9);
    for (; i < n; i++) {
      // mozgásvég vagy várakozás vége
      const tm = ch.t0[i] + ch.res.trace[i].dur;
      if (tm > T + 1e-9 && ch.res.trace[i].dur > 0) { best = Math.min(best, tm); break; }
      if (ch.t1[i] > T + 1e-9 && ch.wait[i] > 0) { best = Math.min(best, ch.t1[i]); break; }
    }
  }
  return best === Infinity ? tl.total : best;
}

export function prevBoundary(tl, T, side = null) {
  let best = 0;
  for (const s of tl.sides) {
    if (side && s !== side) continue;
    const ch = tl.ch[s];
    for (let i = ch.t1.length - 1; i >= 0; i--) {
      const tm = ch.t0[i] + ch.res.trace[i].dur;
      if (tm < T - 1e-9 && ch.res.trace[i].dur > 0) { best = Math.max(best, tm); break; }
    }
  }
  return best;
}
