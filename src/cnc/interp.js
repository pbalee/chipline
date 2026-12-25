// Fanuc jellegű esztergaprogram értelmező (G kódrendszer A)
// Koordináták belül: r = sugár (X/2), z. A kijelzés mindig átmérőben.
import { parseProgram } from './parse.js';
import { contourOf, roughCycle, hasPocket, patternCycle, finishCycle, peckCycle, threadCycle, simpleCycle, microns } from './lathecycles.js';
import { evalExpr, exprToString } from './expr.js';
import { limitWarnings } from './checks.js';

export const DEFAULTS = {
  rapid: 20000,          // gyorsjárat mm/perc
  toolChange: 2.0,       // szerszámcsere ideje s
  syncMin: 500,
  syncMax: 599,
  arcFlip: false,        // G2/G3 irány felcserélése
  maxSteps: 200000,
};

const SEG_RAPID = 'rapid', SEG_FEED = 'feed', SEG_ARC = 'arc', SEG_REF = 'ref';
export { SEG_RAPID, SEG_FEED, SEG_ARC, SEG_REF };

// Programszöveg -> több program (O-számok szerint) + fő program
function splitPrograms(parsed) {
  const progs = new Map();
  let cur = null;
  parsed.forEach((p, i) => {
    if (p.prog != null) { cur = p.prog; if (!progs.has(cur)) progs.set(cur, i); }
  });
  return progs; // progszám -> kezdő sor index
}

class Vars {
  constructor() { this.common = new Map(); this.localStack = [new Map()]; }
  get(n) {
    if (n === 0) return null;
    if (n >= 1 && n <= 33) { const v = this.localStack[this.localStack.length - 1].get(n); return v === undefined ? null : v; }
    const v = this.common.get(n); return v === undefined ? null : v;
  }
  set(n, v) {
    if (n === 0) return;
    if (n >= 1 && n <= 33) this.localStack[this.localStack.length - 1].set(n, v);
    else this.common.set(n, v);
  }
}

const G65_ARGS = { A: 1, B: 2, C: 3, I: 4, J: 5, K: 6, D: 7, E: 8, F: 9, H: 11, M: 13, Q: 17, R: 18, S: 19, T: 20, U: 21, V: 22, W: 23, X: 24, Y: 25, Z: 26 };

// Fő értelmező.
// opts: { ref:{x,z}|null (átmérő!), resolveSub(num)->text|null, rapid, toolChange, syncMin, syncMax, arcFlip, single }
export function interpret(text, opts = {}) {
  const o = { ...DEFAULTS, ...opts };
  const parsed = parseProgram(text);
  const progStarts = splitPrograms(parsed);
  const warnings = []; const subsMissing = new Set(); // {line, msg, kind}
  const seenW = new Set();
  const warn = (line, msg, kind = 'warn') => {
    const k = line + '|' + msg; if (seenW.has(k)) return; seenW.add(k);
    warnings.push({ line, msg, kind });
  };
  const trace = [];
  const vars = new Vars();
  const externals = new Map(); // progszám -> parsed

  // Tool-név: a T előtti megjegyzés
  const lastCommentBefore = (lines, idx) => {
    for (let k = idx; k >= Math.max(0, idx - 3); k--) {
      const p = lines[k];
      if (p.comment && (k === idx || p.words.length === 0)) return p.comment;
      if (k !== idx && p.words.length > 0) break;
    }
    return null;
  };

  const ref = o.ref ? { r: o.ref.x / 2, z: o.ref.z } : null;
  // makró kezdőértékek (a gép makró táblázatából)
  const initialVars = {};
  for (const [k, v] of Object.entries(o.vars || {})) {
    const n = parseInt(k, 10); const val = typeof v === 'number' ? v : parseFloat(v);
    if (isFinite(n) && isFinite(val)) { vars.set(n, val); initialVars[n] = val; }
  }
  const assignLog = new Map(); // változó -> {v, line, prog}
  const wcsUsed = new Map();   // G54.. -> első sor
  const noteAssign = (n, v, p, e) => {
    if (e) { (e.assigns || (e.assigns = [])).push({ n, v }); e.raw = p.raw; }
    assignLog.set(n, { v, line: p.line, prog, raw: p.raw });
  };
  const st = { comp: 40,
    pos: ref ? { ...ref } : null,
    motion: 0, feedMode: 99, spMode: 97, F: 0, S: 0, maxRpm: 0, rpm: 0,
    tool: null, toolName: null, op: null, wcs: 54, inc: false, spindle: false, coolant: false, fixed: null,
  };

  // Hívási verem: {lines, pc, prog, repeat, startPc}
  const mainLines = parsed;
  let lines = mainLines, prog = 0, pc = 0;
  const callStack = [];
  const loopStack = [];
  let steps = 0;
  let ended = false;
  let alarm = null;   // #3000 = n (üzenet): a gép riasztással kiáll

  // Fő program kezdete: az első O utáni sor vagy 0
  const firstProg = [...progStarts.entries()].sort((a, b) => a[1] - b[1])[0];
  const mainProgNum = firstProg ? firstProg[0] : null;

  const findSub = (num) => {
    if (progStarts.has(num) && num !== mainProgNum) return { lines: mainLines, pc: progStarts.get(num) + 1, prog: num, local: true };
    if (externals.has(num)) return externals.get(num);
    if (o.resolveSub) {
      const t = o.resolveSub(num);
      if (t) {
        const pl = parseProgram(t);
        const ps = splitPrograms(pl);
        const start = ps.has(num) ? ps.get(num) + 1 : 0;
        const rec = { lines: pl, pc: start, prog: num, local: false };
        externals.set(num, rec);
        return rec;
      }
    }
    return null;
  };

  const ev = (e) => evalExpr(e, vars);

  const machineToWork = (axis, v) => {
    // G54: #5221 (X), #5222 (Z); G55: #5241, #5242 ...
    const base = 5201 + (st.wcs - 53) * 20;
    const off = vars.get(axis === 'X' ? base : base + 1) || 0;
    return v - off;
  };

  const rpmAt = (r) => {
    if (st.spMode === 96) {
      const d = Math.max(2 * Math.abs(r), 0.001);
      let n = st.S * 1000 / (Math.PI * d);
      if (st.maxRpm > 0) n = Math.min(n, st.maxRpm);
      return n;
    }
    return st.S;
  };
  const feedPerMin = (r) => {
    if (st.feedMode === 98) return st.F;
    return st.F * rpmAt(r);
  };

  const pushEntry = (p, extra) => {
    const e = {
      line: p.line, prog, n: p.n, segs: [], dur: 0, sync: null, mcodes: [], gcodes: [],
      tool: st.tool, toolName: st.toolName, op: st.op, wcs: st.wcs,
      callLine: callStack.length ? callStack[0].callLine : null, subProg: prog || null, subLocal: prog !== 0 && lines === mainLines, depth: callStack.length,
      F: st.F, S: st.S, spMode: st.spMode, feedMode: st.feedMode, maxRpm: st.maxRpm, motion: st.motion,
      pos0: st.pos ? { ...st.pos } : null, pos1: null, warn: null, dwell: 0,
      ...extra,
    };
    return e;
  };

  // Mozgás szegmens hozzáadása
  const addLine = (e, to, type) => {
    if (!st.pos) { st.pos = { ...to }; return; }
    const from = st.pos;
    const len = Math.hypot(to.r - from.r, to.z - from.z);
    if (len < 1e-9) { st.pos = { ...to }; return; }
    let dur;
    if (type === SEG_RAPID || type === SEG_REF) dur = len / o.rapid * 60;
    else {
      // átlagos előtolás a szakaszon (G96 miatt változhat)
      let t = 0; const N = 6;
      for (let k = 0; k < N; k++) {
        const rr = from.r + (to.r - from.r) * (k + 0.5) / N;
        const f = feedPerMin(rr);
        t += f > 0 ? (len / N) / f * 60 : 0;
      }
      dur = t;
      if (feedPerMin(from.r) <= 0) e.warn = e.warn || 'Nincs előtolás (F) vagy fordulatszám (S) megadva';
    }
    e.segs.push({ type, cc: type === SEG_REF ? 40 : st.comp, from: { ...from }, to: { ...to }, len, dur });
    e.dur += dur;
    st.pos = { ...to };
  };

  const addArc = (e, to, cw, R, I, K, p) => {
    if (!st.pos) { st.pos = { ...to }; return; }
    const from = st.pos;
    let cr, cz, rad;
    if (R != null) {
      const dx = to.r - from.r, dz = to.z - from.z;
      const c = Math.hypot(dx, dz);
      if (c < 1e-9) { warn(p.line, 'Ív: kezdő- és végpont azonos', 'error'); return; }
      rad = Math.abs(R);
      let h2 = rad * rad - c * c / 4;
      if (h2 < -1e-3 * rad) e.warn = `Ív sugara (R${R}) kisebb, mint a húr fele (${(c / 2).toFixed(3)})`;
      const h = Math.sqrt(Math.max(0, h2));
      const mx = (from.r + to.r) / 2, mz = (from.z + to.z) / 2;
      const ux = dx / c, uz = dz / c;
      // bal normális (-uz, ux). CCW (G2 itt) kis ívnél a középpont balra esik
      let side = cw ? -1 : 1;
      if (R < 0) side = -side;
      cr = mx + side * h * -uz; cz = mz + side * h * ux;
    } else {
      cr = from.r + (I || 0); cz = from.z + (K || 0);
      rad = Math.hypot(from.r - cr, from.z - cz);
      const rad2 = Math.hypot(to.r - cr, to.z - cz);
      if (Math.abs(rad - rad2) > 0.01) e.warn = `Ív: a végpont sugara eltér (${rad.toFixed(3)} / ${rad2.toFixed(3)})`;
    }
    const a0 = Math.atan2(from.z - cz, from.r - cr);
    let a1 = Math.atan2(to.z - cz, to.r - cr);
    let sweep = a1 - a0;
    if (cw) { while (sweep >= -1e-12) sweep -= 2 * Math.PI; if (sweep < -2 * Math.PI) sweep += 2 * Math.PI; }
    else { while (sweep <= 1e-12) sweep += 2 * Math.PI; if (sweep > 2 * Math.PI) sweep -= 2 * Math.PI; }
    // teljes kör csak I/K-val, ha kezdő=vég
    const same = Math.hypot(to.r - from.r, to.z - from.z) < 1e-9;
    if (same && R != null) return;
    const len = Math.abs(sweep) * rad;
    let t = 0; const N = 8;
    for (let k = 0; k < N; k++) {
      const a = a0 + sweep * (k + 0.5) / N;
      const f = feedPerMin(cr + rad * Math.cos(a));
      t += f > 0 ? (len / N) / f * 60 : 0;
    }
    if (feedPerMin(from.r) <= 0) e.warn = e.warn || 'Nincs előtolás (F) vagy fordulatszám (S) megadva';
    e.segs.push({ type: SEG_ARC, cc: st.comp, from: { ...from }, to: { ...to }, c: { r: cr, z: cz }, rad, a0, sweep, cw, len, dur: t });
    e.dur += t;
    st.pos = { ...to };
  };

  // ---------- esztergaciklusok ----------
  const findN = (n) => { for (let k = pc; k < lines.length; k++) if (lines[k].n === n) return k; for (let k = 0; k < pc; k++) if (lines[k].n === n) return k; return -1; };
  const cycSt = {};
  const execMoves = (e, mv, lead) => {
    const F0 = st.F, FM = st.feedMode, C0 = st.comp;
    for (const m of mv) {
      st.comp = m.cc || 40;                             // nagyolásnál nincs korrekció, a G70 a kontúrban lévőt követi
      if (m.t === 'rapid') addLine(e, { r: m.r, z: m.z }, SEG_RAPID);
      else if (m.t === 'thread') { st.feedMode = 99; st.F = lead || F0; addLine(e, { r: m.r, z: m.z }, SEG_FEED); st.feedMode = FM; st.F = F0; }
      else { if (m.f != null) st.F = m.f; addLine(e, { r: m.r, z: m.z }, SEG_FEED); }
    }
    st.comp = C0;
  };
  const tgtOf = (w, A, prev) => ({
    r: w.X != null ? w.X / 2 : w.U != null ? A.r + w.U / 2 : prev ? prev.r : A.r,
    z: w.Z != null ? w.Z : w.W != null ? A.z + w.W : prev ? prev.z : A.z,
  });
  const pq = (w, p, g) => {
    const iP = findN(Math.round(w.P)), iQ = findN(Math.round(w.Q));
    if (iP < 0 || iQ < 0) { warn(p.line, `G${g}: N${Math.round(w.P)} / N${Math.round(w.Q)} nem található`, 'error'); return null; }
    return { iP, iQ, prof: contourOf(lines, iP, iQ, st.pos, ev, { arcFlip: o.arcFlip, motion: 0, cc: st.comp }) };
  };
  // igaz, ha a mondatot ciklusként kezelte (ilyenkor nincs külön tengelymozgás)
  const runCycle = (g, w, p, e) => {
    const has = (...a) => a.some(k => w[k] != null);
    const A = st.pos;
    if (g === 90 || g === 92 || g === 94) {
      if (!has('X', 'Z', 'U', 'W')) {
        if (g === 92 && w.S != null) st.maxRpm = w.S;
        return false;                                   // G90 = abszolút mód, G92 S = fordulatkorlát
      }
      if (g === 92 && w.F == null && !(st.fixed && st.fixed.g === 92)) { warn(p.line, 'G92 X/Z F nélkül: koordináta-beállítás, nem szimulált', 'warn'); return true; }
      if (!A) return false;
      const prev = st.fixed && st.fixed.g === g ? st.fixed : null;
      const tgt = tgtOf(w, A, prev);
      const Rr = w.R ?? (prev ? prev.R : 0);
      const lead = g === 92 ? (w.F ?? (prev ? prev.lead : st.F)) : null;
      st.fixed = { g, r: tgt.r, z: tgt.z, R: Rr, lead };
      if (g === 92) e.rough = true;
      execMoves(e, simpleCycle(g, A, tgt, Rr), lead);
      e.note = e.note || (g === 90 ? 'G90 hossz-esztergáló ciklus' : g === 94 ? 'G94 homlokciklus' : `G92 menetvágás (emelkedés ${lead})`);
      return true;
    }
    if (!A) { warn(p.line, `G${g}: nincs kiinduló pont`, 'warn'); return true; }
    if (g === 71 || g === 72) {
      if (w.P == null || w.Q == null) { cycSt[g] = { d: (g === 71 ? w.U : w.W ?? w.U) ?? cycSt[g]?.d ?? 1, e: w.R ?? cycSt[g]?.e ?? 0.5 }; return true; }
      const c = pq(w, p, g); if (!c) return true;
      const cs = cycSt[g] || { d: w.D != null ? microns(w.D) : 1, e: 0.5 };
      const on = a => lines[c.iP] && (lines[c.iP].words || []).some(q => a.includes(q.a));
      if (!(on('XU') && on('ZW')) && hasPocket(c.prof, g === 72)) warn(p.line, `G${g}: a kontúrban zseb van, de a P mondatban nincs X és Z is. A Fanuc ezt I. típusnak veszi, és a zsebet nem így nagyolja; írj mellé ${g === 72 ? 'U0' : 'W0'}-t`, 'warn');
      e.rough = true;
      execMoves(e, roughCycle(c.prof, A, { face: g === 72, d: cs.d, e: cs.e, u: (w.U ?? 0) / 2, w: w.W ?? 0 }));
      e.note = e.note || `G${g} ${g === 71 ? 'hossz' : 'homlok'}nagyoló ciklus (fogás ${cs.d} mm)`;
      if (c.iP === pc) pc = c.iQ + 1;
      return true;
    }
    if (g === 73) {
      if (w.P == null || w.Q == null) { cycSt[73] = { i: w.U ?? 0, k: w.W ?? 0, n: w.R ?? 1 }; return true; }
      const c = pq(w, p, g); if (!c) return true;
      const cs = cycSt[73] || { i: 0, k: 0, n: 1 };
      e.rough = true;
      execMoves(e, patternCycle(c.prof, A, { ...cs, u: (w.U ?? 0) / 2, w: w.W ?? 0 }));
      e.note = e.note || `G73 alakmásoló ciklus (${Math.round(cs.n)} fogás)`;
      if (c.iP === pc) pc = c.iQ + 1;
      return true;
    }
    if (g === 70) {
      if (w.P == null || w.Q == null) { warn(p.line, 'G70 P/Q nélkül', 'warn'); return true; }
      const c = pq(w, p, g); if (!c) return true;
      execMoves(e, finishCycle(c.prof, A));
      e.note = e.note || 'G70 simító ciklus';
      return true;
    }
    if (g === 74 || g === 75) {
      if (!has('X', 'Z', 'U', 'W')) { cycSt[g] = { e: w.R ?? 0.5 }; return true; }
      const tgt = tgtOf(w, A);
      const P = microns(w.P), Q = microns(w.Q);
      const ee = cycSt[g] ? cycSt[g].e : 0.5;
      execMoves(e, g === 74 ? peckCycle(A, tgt, { axis: 'z', peck: Q, step: P, e: ee }) : peckCycle(A, tgt, { axis: 'r', peck: P, step: Q, e: ee }));
      e.note = e.note || (g === 74 ? 'G74 homlok-csipegető ciklus' : 'G75 beszúró ciklus');
      return true;
    }
    if (g === 76) {
      if (!has('X', 'Z', 'U', 'W')) {
        const P = Math.round(w.P ?? 0);
        cycSt[76] = { m: Math.max(1, Math.floor(P / 10000)), dMin: microns(w.Q) ?? 0, fin: w.R ?? 0 };
        return true;
      }
      const cs = cycSt[76] || { m: 1, dMin: 0, fin: 0 };
      const tgt = tgtOf(w, A);
      const lead = w.F ?? st.F;
      e.rough = true;
      execMoves(e, threadCycle(A, { root: tgt.r, zEnd: tgt.z, i: w.R ?? 0, k: microns(w.P) ?? 0, dFirst: microns(w.Q) ?? 0, dMin: cs.dMin, fin: cs.fin, m: cs.m }), lead);
      e.note = e.note || `G76 menetvágó ciklus (emelkedés ${lead})`;
      return true;
    }
    return false;
  };

  const raise = (code, p, me) => {
    alarm = me.alarm = { code, msg: p.comment || '', line: p.line, prog };
    const at = prog === 0 ? p.line : callStack[0]?.callLine ?? p.line;
    warn(at, `Riasztás, a gép kiáll: #3000=${code ?? ''}${p.comment ? ` (${p.comment})` : ''}${prog ? `, O${String(prog).padStart(4, '0')} ${p.line + 1}. sor` : ''}`, 'error');
    ended = true;
  };

  while (!ended) {
    if (pc >= lines.length) {
      if (callStack.length) { const f = callStack.pop(); ({ lines, pc, prog } = f); vars.localStack.length > f.localDepth && (vars.localStack.length = f.localDepth); continue; }
      break;
    }
    if (++steps > o.maxSteps) { warn(lines[pc]?.line ?? 0, 'Túl sok végrehajtott mondat – végtelen ciklus?', 'error'); break; }
    const p = lines[pc];
    const curPc = pc;
    pc++;
    if (p.dialectWarn && prog === 0 && !p._dw) { p._dw = true; for (const msg of p.dialectWarn) warn(p.line, 'Sinumerik: ' + msg, 'warn'); }
    if (p.error) { if (prog === 0) warn(p.line, 'Szintaktikai hiba: ' + p.error, 'error'); continue; }
    if (p.percent) { if (curPc > 0 && prog === 0 && trace.length) { /* program vége jel */ } continue; }
    if (p.prog != null && p.words.length === 0 && !p.stmt) {
      // új O-blokk kezdete: a fő programban a második O-nál vége (alprogramok következnek)
      if (prog === 0 && p.prog !== mainProgNum && trace.length) break;
      if (p.comment && prog === 0) st.op = st.op || null;
      continue;
    }
    if (p.empty && !p.comment) continue;
    if (p.words.length === 0 && !p.stmt) {
      if (p.comment) st.op = p.comment;
      continue;
    }

    // Makró utasítások
    if (p.stmt) {
      const s = p.stmt;
      const me = pushEntry(p, { kind: 'macro' });
      try {
        if (s.type === 'assign') {
          const n = Math.round(ev(s.target)), v = ev(s.value);
          if (n === 3000) raise(v, p, me); else { vars.set(n, v); noteAssign(n, v, p, me); }
        } else if (s.type === 'goto' || (s.type === 'if-goto' && (me.cond = !!ev(s.cond)))) {
          const n = Math.round(ev(s.target));
          let idx = -1;
          for (let k = pc; k < lines.length; k++) if (lines[k].n === n) { idx = k; break; }
          if (idx < 0) for (let k = 0; k < pc; k++) if (lines[k].n === n) { idx = k; break; }
          if (idx < 0) { warn(p.line, `GOTO ${n}: nincs ilyen N szám`, 'error'); ended = true; }
          else pc = idx;
        } else if (s.type === 'if-then') {
          if ((me.cond = !!ev(s.cond)) && s.then && s.then.type === 'assign') { const n = Math.round(ev(s.then.target)), v = ev(s.then.value); if (n === 3000) raise(v, p, me); else { vars.set(n, v); noteAssign(n, v, p, me); } }
        } else if (s.type === 'while') {
          if ((me.cond = !!ev(s.cond))) {
            if (!loopStack.length || loopStack[loopStack.length - 1].pc !== curPc) loopStack.push({ id: s.id, pc: curPc, lines });
          } else {
            if (loopStack.length && loopStack[loopStack.length - 1].pc === curPc) loopStack.pop();
            // ugrás a megfelelő ENDn utánra
            let k = pc, depth = 0;
            for (; k < lines.length; k++) {
              const q = lines[k].stmt;
              if (!q) continue;
              if (q.type === 'while' && q.id === s.id) depth++;
              if (q.type === 'end' && q.id === s.id) { if (depth === 0) break; depth--; }
            }
            if (k >= lines.length) { warn(p.line, `Hiányzó END${s.id}`, 'error'); ended = true; }
            else pc = k + 1;
          }
        } else if (s.type === 'end') {
          const top = loopStack[loopStack.length - 1];
          if (!top || top.id !== s.id) warn(p.line, `END${s.id} párja nélkül`, 'error');
          else pc = top.pc;
        }
      } catch (err) {
        warn(p.line, 'Makró hiba: ' + err.message, 'error');
      }
      // A makró sorok is látszódjanak a nyomvonalban (0 idő)
      me.pos1 = st.pos ? { ...st.pos } : null;
      trace.push(me);
      continue;
    }

    if (p.blockDelete) { /* opcionális mondat: végrehajtjuk */ }
    if (p.comment) {
      // soron belüli megjegyzés: ha T is van a sorban, szerszámnév
    }

    // Szavak kiértékelése
    const w = {}; const gs = []; const ms = [];
    let bad = false;
    for (const { a, e } of p.words) {
      let v;
      try { v = ev(e); } catch (err) { warn(p.line, 'Kifejezés hiba: ' + err.message, 'error'); bad = true; break; }
      if (v == null) continue; // üres változó: a szó elmarad
      if (a === 'G') gs.push(v);
      else if (a === 'M') ms.push(Math.round(v));
      else w[a] = v;
    }
    if (bad) continue;
    // Sinumerik G91 (növekményes) esztergán: X/Z → U/W
    if (p.dialect === 'sinumerik') {
      for (const g of gs) { const gi = Math.round(g); if (gi === 90) st.sinInc = false; if (gi === 91) st.sinInc = true; }
      if (st.sinInc) { if (w.X != null) { w.U = w.X; delete w.X; } if (w.Z != null) { w.W = w.Z; delete w.Z; } }
    }

    const entry = pushEntry(p, { kind: 'block', gcodes: gs, mcodes: ms, wv: { ...w } });

    // Modális G kódok
    let g28 = false, g53 = false, g4 = false, g50 = false, g65 = false, g30 = false, g10 = false, cyc = null;
    for (const g of gs) {
      const gi = Math.round(g * 10) / 10;
      // Sinumerik esztergán: G90 / G91 = abszolút / növekményes, G94 / G95 = mm/perc / mm/fordulat (nem ciklusok)
      if (p.dialect === 'sinumerik' && [90, 91, 94, 95].includes(gi)) {
        if (gi === 90) st.sinInc = false; else if (gi === 91) st.sinInc = true; else st.feedMode = gi === 94 ? 98 : 99;
        continue;
      }
      switch (gi) {
        case 0: case 1: case 2: case 3: st.motion = gi; break;
        case 4: g4 = true; break;
        case 10: g10 = true; break;
        case 28: g28 = true; break;
        case 30: g30 = true; break;
        case 53: g53 = true; break;
        case 50: g50 = true; break;
        case 65: g65 = true; break;
        case 96: st.spMode = 96; break;
        case 97: st.spMode = 97; break;
        case 98: st.feedMode = 98; break;
        case 99: st.feedMode = 99; break;
        case 54: case 55: case 56: case 57: case 58: case 59: st.wcs = gi; break;
        case 18: case 17: case 19: case 40: case 41: case 42: case 80: case 21: case 20: case 69: case 68: case 113: case 112: break;
        case 70: case 71: case 72: case 73: case 74: case 75: case 76: case 90: case 92: case 94:
          cyc = gi; break;
        default: break;
      }
    }
    // sugárkorrekció (felcserélt G2/G3-nál a két oldal is felcserélődik)
    for (const g of gs) if (g === 40 || g === 41 || g === 42) st.comp = g !== 40 && o.arcFlip ? 83 - g : g;

    // S, F, T
    if (g50) {
      if (w.S != null) st.maxRpm = w.S;
      if (w.X != null || w.Z != null) { warn(p.line, 'G50 X/Z koordináta-beállítás nem szimulált', 'warn'); }
    } else if (w.S != null && !g65) st.S = w.S;
    if (w.F != null && !g65) st.F = w.F;
    let toolChanged = false;
    if (w.T != null && !g65) {
      const t = Math.round(w.T);
      st.tool = 'T' + String(t).padStart(4, '0');
      st.toolName = (p.comment) || lastCommentBefore(lines, curPc - 1) || null;
      toolChanged = true;
      entry.dur += o.toolChange;
    }
    entry.tool = st.tool; entry.toolName = st.toolName; entry.F = st.F; entry.S = st.S;
    entry.spMode = st.spMode; entry.feedMode = st.feedMode; entry.maxRpm = st.maxRpm; entry.motion = st.motion;
    if (p.comment && !toolChanged) entry.note = p.comment;

    // M kódok
    for (const m of ms) {
      if (m >= o.syncMin && m <= o.syncMax) {
        if (entry.sync != null) warn(p.line, 'Egy mondatban több szinkronkód', 'warn');
        entry.sync = m;
      }
      if (m === 3 || m === 4) st.spindle = true;
      if (m === 5) st.spindle = false;
      if (m === 30 || m === 2) ended = true;
    }

    // Alprogram hívás
    const m98 = ms.includes(98);
    const m99 = ms.includes(99);

    // G10 L2 Pn X Z: munkadarab-nullpont beállítása (P1=G54 … P6=G59)
    if (g10) {
      const L = Math.round(w.L ?? 2), P = Math.round(w.P ?? 0);
      if (L === 2 && P >= 0 && P <= 6) {
        const base = 5201 + 20 * P;
        if (w.X != null) { vars.set(base, w.X); noteAssign(base, w.X, p, entry); }
        if (w.Z != null) { vars.set(base + 1, w.Z); noteAssign(base + 1, w.Z, p, entry); }
      } else warn(p.line, `G10 L${L} nem szimulált`, 'warn');
    }
    // M0 / M1 programozott és opcionális stop
    if (ms.includes(0)) entry.stop = 0; else if (ms.includes(1)) entry.stop = 1;

    // Mozgások
    const hasAxis = ['X', 'Z', 'U', 'W'].some(a => w[a] != null);
    // esztergaciklusok (G70–G76, G90/G92/G94); a G90/G92/G94 modális: a következő X/Z-s mondat is ciklus
    if (gs.some(g => [0, 1, 2, 3].includes(Math.round(g * 10) / 10))) st.fixed = null;
    if (cyc == null && st.fixed && hasAxis && !g28 && !g30 && !g53 && !g50 && !g10 && !g65 && !g4) cyc = st.fixed.g;
    const cycDone = cyc != null && runCycle(cyc, w, p, entry);
    if (cycDone) { /* a ciklus mozgásai már a bejegyzésben */ }
    else if (g4) {
      const t = w.P != null ? w.P / 1000 : (w.X ?? w.U ?? 0);
      entry.dwell = t; entry.dur += t;
    } else if (g28 || g30) {
      if (!ref) {
        entry.warn = 'Referenciapont nincs megadva – G28 mozgás kihagyva';
      } else if (st.pos) {
        const mid = { ...st.pos };
        const axX = w.X != null || w.U != null, axZ = w.Z != null || w.W != null;
        if (w.X != null) mid.r = w.X / 2; if (w.U != null) mid.r = st.pos.r + w.U / 2;
        if (w.Z != null) mid.z = w.Z; if (w.W != null) mid.z = st.pos.z + w.W;
        addLine(entry, mid, SEG_REF);
        const fin = { r: axX ? ref.r : st.pos.r, z: axZ ? ref.z : st.pos.z };
        addLine(entry, fin, SEG_REF);
      } else st.pos = { ...ref };
    } else if (g53) {
      const tgt = st.pos ? { ...st.pos } : { r: 0, z: 0 };
      if (w.X != null) tgt.r = machineToWork('X', w.X) / 2;
      if (w.Z != null) tgt.z = machineToWork('Z', w.Z);
      addLine(entry, tgt, SEG_REF);
    } else if (g65) {
      // makróhívás argumentumokkal
      const num = Math.round(w.P ?? -1);
      const sub = findSub(num);
      if (!sub) { subsMissing.add(num); warn(p.line, `G65 P${num}: a makróprogram nem található`, 'warn'); entry.warn = `O${String(num).padStart(4, '0')} hiányzik`; }
      else {
        const loc = new Map();
        for (const [a, n] of Object.entries(G65_ARGS)) if (w[a] != null) loc.set(n, w[a]);
        trace.push(entry);
        callStack.push({ lines, pc, prog, localDepth: vars.localStack.length, callLine: prog === 0 ? p.line : callStack[0]?.callLine });
        vars.localStack.push(loc);
        lines = sub.lines; pc = sub.pc; prog = sub.prog;
        continue;
      }
    } else if (hasAxis && !g50 && !g10 && cyc == null) {
      if (!st.pos) {
        // nincs kiinduló pont: az első pozíció a kezdet
        const tgt = { r: (w.X ?? 0) / 2, z: w.Z ?? 0 };
        st.pos = tgt;
      } else {
        const tgt = { ...st.pos };
        if (w.X != null) tgt.r = w.X / 2;
        if (w.U != null) tgt.r = st.pos.r + w.U / 2;
        if (w.Z != null) tgt.z = w.Z;
        if (w.W != null) tgt.z = st.pos.z + w.W;
        if (st.motion === 0) addLine(entry, tgt, SEG_RAPID);
        else if (st.motion === 1) addLine(entry, tgt, SEG_FEED);
        else {
          // G2 = matematikai CCW az (r jobbra, z fel) síkban, G3 = CW
          let cw = st.motion === 3;
          if (o.arcFlip) cw = !cw;
          if (w.R == null && w.I == null && w.K == null) { warn(p.line, 'Ív R vagy I/K nélkül', 'error'); }
          else addArc(entry, tgt, cw, w.R ?? null, (w.I ?? 0), (w.K ?? 0), p);
        }
      }
    }
    entry.pos1 = st.pos ? { ...st.pos } : null;
    entry.wcs = st.wcs;
    if (entry.segs.some(sg => sg.type !== SEG_REF) && !wcsUsed.has(st.wcs)) wcsUsed.set(st.wcs, { line: prog === 0 ? p.line : (callStack[0]?.callLine ?? p.line) });
    if (entry.warn && prog === 0) warn(p.line, entry.warn, 'warn');
    trace.push(entry);

    if (m98) {
      const pw = p.words.find(x => x.a === 'P');
      const pTxt = pw ? exprToString(pw.e) : '';
      let P = Math.round(w.P ?? -1), L = Math.round(w.L ?? 1);
      if (w.P == null) {
        warn(p.line, pw ? `M98 P${pTxt}: a változó üres – nincs alprogramszám (kihagyva)` : 'M98 P nélkül – kihagyva', 'warn');
        entry.warn = 'M98: üres alprogramszám';
      } else {
      if (P > 9999) { const rep = Math.floor(P / 10000); P = P % 10000; if (rep > 0) L = rep; }
      const sub = findSub(P);
      if (!sub) {
        subsMissing.add(P);
        warn(p.line, `M98 P${P}: az O${String(P).padStart(4, '0')} alprogram nem található – kihagyva`, 'warn');
        entry.warn = `Alprogram O${String(P).padStart(4, '0')} kihagyva`;
      } else {
        // visszatérési pont, fölé a további ismétlések (LIFO)
        const cl = prog === 0 ? p.line : callStack[0]?.callLine;
        callStack.push({ lines, pc, prog, localDepth: vars.localStack.length, callLine: cl });
        for (let k = 1; k < Math.min(L, 999); k++) callStack.push({ lines: sub.lines, pc: sub.pc, prog: sub.prog, localDepth: vars.localStack.length, callLine: cl });
        entry.subCall = P;
        lines = sub.lines; pc = sub.pc; prog = sub.prog;
      }
      }
    } else if (m99) {
      if (callStack.length) {
        const f = callStack.pop();
        if (vars.localStack.length > f.localDepth) vars.localStack.length = f.localDepth;
        lines = f.lines; pc = f.pc; prog = f.prog;
        if (w.P != null) { const idx = lines.findIndex(q => q.n === Math.round(w.P)); if (idx >= 0) pc = idx; }
      } else {
        ended = true; // fő programban M99 = vége (a gép újraindítaná)
      }
    }
  }

  // határérték-figyelmeztetések (G96 korlát nélkül, gyanús F, referenciaponton túl)
  for (const x of limitWarnings(trace, { lathe: true, ref })) warn(x.line, x.msg, x.kind);

  // Összesítés
  let t = 0;
  let bounds = null;
  // nézet-határok: elsősorban a forgácsoló mozgások
  for (const e of trace) for (const s of e.segs) if (s.type === SEG_FEED || s.type === SEG_ARC) bounds = growBounds(bounds, s);
  if (!bounds) for (const e of trace) for (const s of e.segs) if (s.type === SEG_RAPID) bounds = growBounds(bounds, s);
  if (!bounds) for (const e of trace) for (const s of e.segs) bounds = growBounds(bounds, s);
  let fullBounds = null;
  for (const e of trace) for (const s of e.segs) fullBounds = growBounds(fullBounds, s);
  for (const e of trace) t += e.dur;
  // első végrehajtás indexe soronként (ugráshoz)
  const lineFirst = new Map();
  trace.forEach((e, i) => { if (e.prog === 0 && !lineFirst.has(e.line)) lineFirst.set(e.line, i); });
  const syncLines = trace.filter(e => e.sync != null && e.prog === 0).map(e => ({ line: e.line, code: e.sync }));
  // nullpont adatok: a használt koordináta-rendszerek eltolásai (#5221/#5222 = G54 X/Z …)
  const zero = {};
  for (const [wcs, info] of wcsUsed) {
    const base = 5201 + (wcs - 53) * 20;
    const ax = (n) => ({ v: vars.get(n), src: assignLog.get(n) || null, preset: initialVars[n] != null });
    zero[wcs] = { line: info.line, X: ax(base), Z: ax(base + 1) };
  }
  const usedVars = new Set();
  for (const m of text.matchAll(/#\s*(\d+)/g)) usedVars.add(parseInt(m[1], 10));
  for (const n of assignLog.keys()) usedVars.add(n);
  const subsCalled = [...new Set(trace.filter(e => e.subCall != null).map(e => e.subCall))];
  return { trace, warnings, alarm, endVars: Object.fromEntries(vars.common), totalTime: t, bounds, fullBounds, zero, initialVars, usedVars: [...usedVars].sort((a, b) => a - b), subsCalled, subsMissing: [...subsMissing], lineFirst, syncLines, parsed, hasRef: !!ref, startPos: ref };
}

function growBounds(b, s) {
  const pts = [s.from, s.to];
  if (s.type === SEG_ARC) {
    // ív szélső pontjai
    for (let k = 0; k <= 16; k++) {
      const a = s.a0 + s.sweep * k / 16;
      pts.push({ r: s.c.r + s.rad * Math.cos(a), z: s.c.z + s.rad * Math.sin(a) });
    }
  }
  for (const p of pts) {
    if (!b) b = { rMin: p.r, rMax: p.r, zMin: p.z, zMax: p.z };
    else { b.rMin = Math.min(b.rMin, p.r); b.rMax = Math.max(b.rMax, p.r); b.zMin = Math.min(b.zMin, p.z); b.zMax = Math.max(b.zMax, p.z); }
  }
  return b;
}

// Pont a szegmensen u (0..1) paraméterrel
export function segPoint(s, u) {
  if (s.type === SEG_ARC) {
    const a = s.a0 + s.sweep * u;
    return { r: s.c.r + s.rad * Math.cos(a), z: s.c.z + s.rad * Math.sin(a) };
  }
  return { r: s.from.r + (s.to.r - s.from.r) * u, z: s.from.z + (s.to.z - s.from.z) * u };
}

// Vágósebesség (m/perc) és fordulat egy bejegyzés állapotából, adott sugáron
export function techAt(e, r) {
  const d = 2 * Math.abs(r);
  let rpm, vc;
  if (e.spMode === 96) {
    vc = e.S;
    rpm = d > 0 ? e.S * 1000 / (Math.PI * d) : Infinity;
    if (e.maxRpm > 0) rpm = Math.min(rpm, e.maxRpm);
    if (e.maxRpm > 0 && rpm >= e.maxRpm) vc = Math.PI * d * rpm / 1000;
  } else {
    rpm = e.S;
    vc = Math.PI * d * rpm / 1000;
  }
  const fmin = e.feedMode === 98 ? e.F : e.F * rpm;
  return { d, rpm, vc, F: e.F, feedMode: e.feedMode, fmin, spMode: e.spMode };
}
