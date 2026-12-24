// Maró értelmező: Fanuc (pl. 31i) és Mazak EIA vezérlésű 5 tengelyes (A/C) gépekhez,
// valamint esztergamaró központokhoz (X Y Z, B fej, C orsó; X átmérőben).
// Tengelyek: X Y Z (mm), A B C (fok). Belül gépkoordinátában követjük a szerszámcsúcsot
// (esztergamarón az X belül sugár).
import { parseProgram } from './parse.js';
import { evalExpr, exprToString } from './expr.js';
import { patternCycle, peckCycle, threadCycle, microns } from './lathecycles.js';
import { limitWarnings } from './checks.js';

export const MILL_DEFAULTS = {
  control: 'fanuc',            // 'fanuc' | 'mazak'
  rapid: 30000,                // mm/perc
  rapidRot: 10000,             // fok/perc
  toolChange: 4,               // s
  ref1: { x: 0, y: 0, z: 0, a: 0, c: 0 },   // G28 referenciapont (gépkoordináta)
  ref2: { x: 0, y: 0, z: 0, a: 0, c: 0 },   // G30 P2
  toolLenBase: 11000, toolDiaBase: 13000,   // szerszámtábla változók (Mazak: 60000 / 61000)
  curToolVar: 0,               // aktuális szerszám rendszerváltozó (Mazak: 3020)
  maxSteps: 300000,
  // kinematika a munkadarab nézethez
  kin: { pivotY: 0, pivotZ: 0, aSign: 1, cSign: 1 },   // A forgáspont eltolása a G54 nullponttól (gép Y, Z)
  // esztergamaró (kinType: 'millturn')
  kinType: 'mill',
  mt: {
    xDiam: true, millOn: '200,300', millOff: '202,302', spMain: 901, spSub: 902, b0: 'z', bSign: 1, cSign: 1,
    subWcs: [], subLen: 0, maxS: 0, wSub: true, syncMin: 950, syncMax: 999,
    home: { x: 500, y: 0, z: 400 },    // G53 X0 Y0 Z0 (szerszámcsere-hely) a G54-hez képest, ha a nullpont nincs megadva
    home2: { x: 400, y: 0, z: 600 },   // alsó revolver
  },
  lower: false,                        // alsó revolver csatorna (G109 L2)
};

const progLabelOf = n => (typeof n === 'string' ? `<${n}>` : 'O' + String(n).padStart(4, '0'));
const AX5 = { mill: ['x', 'y', 'z', 'a', 'c'], millturn: ['x', 'y', 'z', 'b', 'c'] };
const ZERO = () => ({ x: 0, y: 0, z: 0, a: 0, b: 0, c: 0 });
const G65_ARGS = { A: 1, B: 2, C: 3, I: 4, J: 5, K: 6, D: 7, E: 8, F: 9, H: 11, M: 13, Q: 17, R: 18, S: 19, T: 20, U: 21, V: 22, W: 23, X: 24, Y: 25, Z: 26 };
const RAD = Math.PI / 180;

function splitPrograms(parsed) {
  const progs = new Map();
  parsed.forEach((p, i) => {
    if (p.prog != null && !progs.has(p.prog)) progs.set(p.prog, i);
    if (p.progName && !progs.has(p.progName.toUpperCase())) progs.set(p.progName.toUpperCase(), i);   // <O77>, <NEV>
  });
  return progs;
}

// Munkadarab-nullpont változók: G54..G59 = #5221.. (+20), tengely-index 0..4 (X Y Z A C)
// G54.1 Pn = #7001 + 20*(n-1)
export function wcsBase(wcs) {
  if (typeof wcs === 'number') return 5201 + 20 * (wcs - 53);
  return 7001 + 20 * (wcs.p - 1);
}
export function wcsName(w) { return typeof w === 'number' ? 'G' + w : 'G54.1 P' + w.p; }

export function interpretMill(text, opts = {}) {
  const o = { ...MILL_DEFAULTS, ...opts, kin: { ...MILL_DEFAULTS.kin, ...(opts.kin || {}) }, mt: { ...MILL_DEFAULTS.mt, ...(opts.mt || {}) } };
  const MT = o.kinType === 'millturn';
  const AX = AX5[MT ? 'millturn' : 'mill'];
  const AXU = MT ? { X: 'x', Y: 'y', Z: 'z', B: 'b', C: 'c' } : { X: 'x', Y: 'y', Z: 'z', A: 'a', C: 'c' };
  // esztergán: U (V) növekményes; W = ellenorsó tengely (beállítható) vagy növekményes Z
  const INC = MT ? (o.mt.wSub === false ? { U: 'x', V: 'y', W: 'z' } : { U: 'x', V: 'y' }) : {};
  const xs = MT && o.mt.xDiam ? 0.5 : 1;                       // X (átmérő) -> belső sugár (alap)
  const numList = v => String(v ?? '').split(/[^0-9]+/).filter(Boolean).map(Number);
  const millOnSet = new Set(numList(o.mt.millOn)), millOffSet = new Set(numList(o.mt.millOff));
  const subWcs = new Set((o.mt.subWcs || []).map(w => String(w).toUpperCase().replace(/\s+/g, '')));
  let spSel = 1;                                               // M901 / M902: fő- / ellenorsó
  const isSub = w => MT && (spSel === 2 || subWcs.has(wcsName(w).replace(/\s+/g, '')));
  const syncMin = MT ? (o.mt.syncMin ?? 950) : (o.syncMin ?? 1e9), syncMax = MT ? (o.mt.syncMax ?? 999) : (o.syncMax ?? -1);
  const mazak = o.control === 'mazak';
  if (mazak && !opts.toolLenBase) { o.toolLenBase = 60000; o.toolDiaBase = 61000; o.curToolVar = o.curToolVar || 3020; }
  const parsed = parseProgram(text);
  const progStarts = splitPrograms(parsed);
  const warnings = []; const seenW = new Set(); const subsMissing = new Set();
  const warn = (line, msg, kind = 'warn') => { const k = line + '|' + msg; if (seenW.has(k)) return; seenW.add(k); warnings.push({ line, msg, kind }); };
  const trace = [];
  const externals = new Map();
  const assignLog = new Map();
  const readsEmpty = new Map(); // változó -> első sor, ahol érték nélkül olvasták
  let selfAssign = null;        // az éppen értéket kapó változó (#n=#n+1 számlálóhoz)
  let alarm = null;
  let partLen = 0;

  // ----- állapot -----
  const st = {
    m: ZERO(),   // gépkoordináta (szerszámcsúcs)
    motion: 0, abs: true, plane: MT ? 18 : 17, feedMode: MT ? 95 : 94, F: 0, S: 0, spindle: 0,
    css: false, maxS: o.mt.maxS || 0, millMode: false, polar: false, xd: xs !== 1, rot: null, cyc: null,
    wcs: 54, toolActive: 0, toolNext: 0, H: 0, D: 0, Dt: null, lenComp: false, cutComp: 40,
    toolName: null, op: null,
    loc: { x: 0, y: 0, z: 0 },   // G52 helyi eltolás (Sinumerik TRANS / ATRANS is ide fordul)
    drill: null, ret98: true,    // fúróciklus (G73/G74/G76/G81–G89), G98 / G99 visszatérés
  };
  // indulás: referenciaponton
  Object.assign(st.m, o.ref1); if (MT) st.m.x = (o.ref1.x || 0) * xs;
  // X értelmezése: G10.9 X1 átmérő, X0 sugár
  const sc = (k, v) => (k === 'x' && st.xd ? v * 0.5 : v);

  // ----- változók -----
  const common = new Map(); const localStack = [new Map()];
  let curLine = 0, curProg = 0;
  const modal = () => ({ 4001: st.motion, 4002: st.plane, 4003: st.abs ? 90 : 91, 4005: st.feedMode, 4007: st.cutComp, 4008: st.lenComp ? 43 : 49, 4014: typeof st.wcs === 'number' ? st.wcs : 54.1, 4107: st.D, 4109: st.F, 4111: st.H, 4119: st.S, 4120: st.toolActive });
  const vars = {
    get(n) {
      if (n === 0) return null;
      if (n >= 1 && n <= 33) { const v = localStack[localStack.length - 1].get(n); return v === undefined ? null : v; }
      if (n >= 4001 && n <= 4130) { const v = modal()[n]; return v === undefined ? null : v; }
      if (n >= 5001 && n <= 5005) { const w = toWork(st.m); const k = AX[n - 5001]; return k === 'x' ? w.x / xs : w[k]; }
      if (n >= 5021 && n <= 5025) { const k = AX[n - 5021]; return k === 'x' ? st.m.x / xs : st.m[k]; }
      if (n >= 5041 && n <= 5045) { const w = toWork(st.m); const k = AX[n - 5041]; return k === 'x' ? w.x / xs : w[k]; }
      if (o.curToolVar && n === o.curToolVar) return st.toolActive;
      if (n === 3000) return null;
      const v = common.get(n);
      if (v === undefined || v === null) {
        // számláló (#801=#801+1): az üres érték itt 0-nak számít, ez nem hiányzó adat
        if (!readsEmpty.has(n) && n !== selfAssign) readsEmpty.set(n, { line: curLine, prog: curProg });
        return null;
      }
      return v;
    },
    set(n, v) {
      if (n === 0) return;
      if (n >= 1 && n <= 33) localStack[localStack.length - 1].set(n, v);
      else common.set(n, v);
    },
  };
  const initialVars = {};
  for (const [k, v] of Object.entries(o.vars || {})) {
    const n = parseInt(k, 10); const val = typeof v === 'number' ? v : parseFloat(v);
    if (isFinite(n) && isFinite(val)) { vars.set(n, val); initialVars[n] = val; }
  }
  // szerszámtábla -> változók
  for (const t of o.tools || []) {
    const n = parseInt(t.t, 10); if (!isFinite(n)) continue;
    if (isFinite(parseFloat(t.len))) { vars.set(o.toolLenBase + n, parseFloat(t.len)); initialVars[o.toolLenBase + n] = parseFloat(t.len); }
    if (isFinite(parseFloat(t.dia))) { vars.set(o.toolDiaBase + n, parseFloat(t.dia)); initialVars[o.toolDiaBase + n] = parseFloat(t.dia); }
  }
  const toolNames = new Map((o.tools || []).filter(t => t.name).map(t => [parseInt(t.t, 10), t.name]));
  const ev = e => evalExpr(e, vars);

  const offOf = (wcs) => {
    const b = wcsBase(wcs);
    const g = k => { const v = common.get(b + k); return v == null ? null : v; };
    const r = ZERO();
    const home = o.lower ? o.mt.home2 : o.mt.home;
    AX.forEach((k, i) => {
      const v = g(i);
      if (v != null) r[k] = k === 'x' ? v * xs : v;
      else if (MT && home && (k === 'x' || k === 'y' || k === 'z')) r[k] = -(k === 'x' ? (home.x || 0) * xs : (home[k] || 0));
    });
    return r;
  };
  const toWork = (m, wcs = st.wcs) => { const f = offOf(wcs); const r = {}; for (const k in m) r[k] = m[k] - (f[k] || 0) - (st.loc[k] || 0); return r; };
  const toMach = (w, wcs = st.wcs) => { const f = offOf(wcs); const r = {}; for (const k in w) r[k] = w[k] + (f[k] || 0) + (st.loc[k] || 0); return r; };
  const noteAssign = (n, v, p, e) => {
    if (e) { (e.assigns || (e.assigns = [])).push({ n, v }); e.raw = p.raw; }
    assignLog.set(n, { v, line: p.line, prog: curProg, raw: p.raw });
  };

  // ----- mozgás -----
  // fordulat: G96 (állandó vágósebesség) esztergáláskor az aktuális átmérőn, G50 S korláttal
  const rpmAt = (m) => {
    if (!(MT && st.css && !st.millMode)) return st.S || 0;
    const D = Math.max(0.5, 2 * Math.abs(toWork(m).x));
    let n = st.S * 1000 / (Math.PI * D);
    if (st.maxS > 0) n = Math.min(n, st.maxS);
    return n;
  };
  const rpm = () => rpmAt(st.m);
  const feedRate = (m = st.m) => st.feedMode === 95 ? st.F * rpmAt(m) : st.F;  // mm/perc
  const lin = (from, to) => Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
  const rot = (from, to) => Math.max(Math.abs((to.a || 0) - (from.a || 0)), Math.abs((to.b || 0) - (from.b || 0)), Math.abs(to.c - from.c));
  const mkSeg = (e, type, from, to, extra = {}) => {
    const L = extra.len ?? lin(from, to); const R = rot(from, to);
    if (L < 1e-9 && R < 1e-9 && !extra.full) return;
    let dur;
    if (type === 'rapid' || type === 'ref') dur = Math.max(L / o.rapid, R / o.rapidRot) * 60;
    else {
      const mid = {}; for (const k in from) mid[k] = (from[k] + to[k]) / 2;
      const f = feedRate(mid);
      if (f <= 0) { e.warn = e.warn || 'Nincs előtolás (F) vagy fordulat (S)'; dur = 0; }
      else dur = (L > 1e-9 ? L : R) / f * 60;
    }
    const seg = { type, from: { ...from }, to: { ...to }, len: L, dur, wcs: st.wcs, sub: isSub(st.wcs), cc: st.cutComp, pl: st.plane, mm: st.millMode, ...extra };
    // leszúrás a főorsón (esztergálás a tengelyig): ebből adódik a darab hossza az ellenorsós oldalhoz
    if (MT && type === 'feed' && !st.millMode && !seg.sub) { const tw = toWork(to); if (tw.x <= 0.05 && tw.z < -1) partLen = Math.max(partLen, -tw.z); }
    e.segs.push(seg); e.dur += dur;
    st.m = { ...to };
  };
  // ív a munkasíkban (gépkoordinátában; a nullpont-eltolás tiszta eltolás)
  // ív középpontja és szöge a (u, v) síkban
  const arcGeom = (e, su, sv, eu, evv, cw, R, ou, ov, p) => {
    let cu, cv, rad;
    const full = Math.hypot(eu - su, evv - sv) < 1e-6;
    if (R != null && !full) {
      const dx = eu - su, dy = evv - sv, c = Math.hypot(dx, dy);
      rad = Math.abs(R);
      const h2 = rad * rad - c * c / 4;
      if (h2 < -1e-3 * rad) e.warn = `Ív sugara (R${R}) kisebb a húr felénél`;
      const hh = Math.sqrt(Math.max(0, h2));
      const mx = (su + eu) / 2, my = (sv + evv) / 2, ux = dx / c, uy = dy / c;
      let side = cw ? -1 : 1; if (R < 0) side = -side;
      cu = mx + side * hh * -uy; cv = my + side * hh * ux;
    } else {
      if (R != null && full) { warn(p.line, 'Teljes kör R-rel nem értelmezhető', 'error'); return null; }
      cu = su + ou; cv = sv + ov;
      rad = Math.hypot(su - cu, sv - cv);
      const r2 = Math.hypot(eu - cu, evv - cv);
      if (!full && Math.abs(rad - r2) > 0.02) e.warn = `Ív: végpont sugara eltér (${rad.toFixed(3)} / ${r2.toFixed(3)})`;
    }
    const a0 = Math.atan2(sv - cv, su - cu);
    let sweep = Math.atan2(evv - cv, eu - cu) - a0;
    if (cw) { while (sweep >= -1e-9) sweep -= 2 * Math.PI; if (full) sweep = -2 * Math.PI; }
    else { while (sweep <= 1e-9) sweep += 2 * Math.PI; if (full) sweep = 2 * Math.PI; }
    return { cu, cv, rad, a0, sweep, full };
  };
  const mkArc = (e, from, to, cw, R, I, J, K, p) => {
    const pl = st.plane === 18 ? ['z', 'x', 'y'] : st.plane === 19 ? ['y', 'z', 'x'] : ['x', 'y', 'z'];
    const [u, v, h] = pl;
    const off = { x: I || 0, y: J || 0, z: K || 0 };
    // esztergán (G18, X felfelé, Z jobbra) a G2 az óramutató járásával megegyező
    if (MT && st.plane === 18 && o.mt.arcFlip) cw = !cw;
    const g = arcGeom(e, from[u], from[v], to[u], to[v], cw, R, off[u], off[v], p);
    if (!g) return;
    const { cu, cv, rad, a0, sweep, full } = g;
    const dh = to[h] - from[h];
    const len = Math.hypot(Math.abs(sweep) * rad, dh);
    mkSeg(e, 'arc', from, to, { len, arc: { u, v, h, cu, cv, rad, a0, sweep, dh }, full });
  };

  // ----- polárkoordináta-interpoláció (G12.1): X (átmérő) és C (lineáris, mm) a homloksíkban -----
  // A munkadarab-nézet a gép pontját -C-vel forgatja vissza: (r, 0) -> (r·cos c, -r·sin c).
  const cS = () => (o.mt.cSign || 1);
  const toCart = (m) => { const wk = toWork(m); const c = wk.c * RAD * cS(); return [wk.x * Math.cos(c), -wk.x * Math.sin(c)]; };
  const polarMove = (e, w, p) => {
    const [x0, y0] = toCart(st.m);
    let x1 = x0, y1 = y0;
    if (w.X != null) x1 = st.abs ? w.X * xs : x0 + w.X * xs;
    if (w.U != null) x1 = x0 + w.U * xs;
    if (w.C != null) y1 = st.abs ? w.C : y0 + w.C;
    if (w.H != null) y1 = y0 + w.H;
    const cur = toWork(st.m); const tw = { ...cur };
    if (w.Z != null) tw.z = st.abs ? w.Z : cur.z + w.Z;
    if (w.W != null) tw.z = cur.z + w.W;
    if (w.Y != null) tw.y = st.abs ? w.Y : cur.y + w.Y;
    if (w.B != null) tw.b = st.abs ? w.B : cur.b + w.B;
    const r = Math.hypot(x1, y1);
    let c = r > 1e-9 ? Math.atan2(-y1, x1) / RAD / cS() : cur.c;
    while (c - cur.c > 180) c -= 360; while (c - cur.c < -180) c += 360;
    tw.x = r; tw.c = c;
    const to = toMach(tw);
    const f = toWork(st.m);
    const pol = { offX: st.m.x - f.x, offC: st.m.c - f.c, f: [x0, y0], t: [x1, y1], cs: cS() };
    if (st.motion === 2 || st.motion === 3) {
      const g = arcGeom(e, x0, y0, x1, y1, st.motion === 2, w.R ?? null, (w.I || 0) * 1, w.J || 0, p);
      if (!g) return;
      pol.arc = g;
      mkSeg(e, 'arc', st.m, to, { len: Math.hypot(Math.abs(g.sweep) * g.rad, to.z - st.m.z), polar: pol, full: g.full });
    } else mkSeg(e, st.motion === 0 ? 'rapid' : 'feed', st.m, to, { len: Math.hypot(x1 - x0, y1 - y0, to.z - st.m.z), polar: pol });
  };

  // ----- G68 forgatás (Rodrigues) -----
  const rotVec = (v, k, R) => {
    const c = Math.cos(R), s = Math.sin(R), d = k[0] * v[0] + k[1] * v[1] + k[2] * v[2];
    const cr = [k[1] * v[2] - k[2] * v[1], k[2] * v[0] - k[0] * v[2], k[0] * v[1] - k[1] * v[0]];
    return [0, 1, 2].map(i => v[i] * c + cr[i] * s + k[i] * d * (1 - c));
  };
  const rotFwd = (q) => { const r = st.rot; const v = rotVec([q.x - r.c[0], q.y - r.c[1], q.z - r.c[2]], r.k, r.R); return { ...q, x: v[0] + r.c[0], y: v[1] + r.c[1], z: v[2] + r.c[2] }; };
  const rotInv = (q) => { const r = st.rot; const v = rotVec([q.x - r.c[0], q.y - r.c[1], q.z - r.c[2]], r.k, -r.R); return { ...q, x: v[0] + r.c[0], y: v[1] + r.c[1], z: v[2] + r.c[2] }; };
  // ív elforgatott koordináta-rendszerben: rövid egyenesekre bontva
  const rotArc = (e, from, to, w, p) => {
    const pl = st.plane === 18 ? ['z', 'x', 'y'] : st.plane === 19 ? ['y', 'z', 'x'] : ['x', 'y', 'z'];
    const [u, v, h] = pl; const off = { x: w.I || 0, y: w.J || 0, z: w.K || 0 };
    const g = arcGeom(e, from[u], from[v], to[u], to[v], st.motion === 2, w.R ?? null, off[u], off[v], p);
    if (!g) return;
    const n = Math.max(4, Math.ceil(Math.abs(g.sweep) / (Math.PI / 36)));
    for (let k = 1; k <= n; k++) {
      const t = k / n, a = g.a0 + g.sweep * t; const q = { ...from };
      for (const kk in to) q[kk] = from[kk] + (to[kk] - from[kk]) * t;
      q[u] = g.cu + g.rad * Math.cos(a); q[v] = g.cv + g.rad * Math.sin(a); q[h] = from[h] + (to[h] - from[h]) * t;
      mkSeg(e, 'feed', st.m, toMach(rotFwd(q)));
    }
  };
  // ----- esztergaciklusok: G71/G271 nagyolás, G70/G270 simítás, G72/G73 (kontúr) -----
  const findN = (n) => { for (let k = pc; k < lines.length; k++) if (lines[k].n === n) return k; for (let k = 0; k < pc; k++) if (lines[k].n === n) return k; return -1; };
  const contourOf = (iP, iQ, start, e, p) => {
    // a P..Q mondatok geometriája munkadarab-koordinátában (x sugár, z), ívek felbontva
    const pts = [[start.x, start.z]]; let x = start.x, z = start.z, mo = 1;
    for (let k = iP; k <= iQ && k < lines.length; k++) {
      const q = lines[k]; if (!q.words.length) continue;
      const v = {}; let gm = null;
      for (const { a, e: ex } of q.words) { let val; try { val = ev(ex); } catch { continue; } if (a === 'G') { const gg = Math.round(val * 10) / 10; if (gg <= 3) gm = gg; } else v[a] = val; }
      if (gm != null) mo = gm;
      const nx = v.X != null ? sc('x', v.X) : v.U != null ? x + sc('x', v.U) : x;
      const nz = v.Z != null ? v.Z : v.W != null ? z + v.W : z;
      if (nx === x && nz === z) continue;
      if (mo === 2 || mo === 3) {
        let cw = mo === 2; if (o.mt.arcFlip) cw = !cw;
        const g = arcGeom(e, z, x, nz, nx, cw, v.R ?? null, v.K || 0, v.I || 0, q);
        if (g) { const n = Math.max(4, Math.ceil(Math.abs(g.sweep) / (Math.PI / 24))); for (let t = 1; t <= n; t++) { const a = g.a0 + g.sweep * t / n; pts.push([g.cv + g.rad * Math.sin(a), g.cu + g.rad * Math.cos(a)]); } }
      } else pts.push([nx, nz]);
      x = nx; z = nz;
    }
    return pts;
  };
  const turnCycle = (e, kind, w, p) => {
    const iP = findN(Math.round(w.P)), iQ = findN(Math.round(w.Q));
    if (iP < 0 || iQ < 0) { warn(p.line, `Ciklus: N${Math.round(w.P)} / N${Math.round(w.Q)} nem található`, 'error'); return; }
    if (w.F != null) st.F = w.F;
    if (w.S != null) st.S = w.S;
    const cur = toWork(st.m); const S0 = { ...cur };
    const prof = contourOf(iP, iQ, cur, e, p);
    const go = (type, x, z) => { const t = toWork(st.m); t.x = x; t.z = z; mkSeg(e, type, st.m, toMach(t)); };
    if (kind === 'rough' || kind === 'face') {
      // G71: hosszirányú fogások (X szintek), G72: homlokfogások (Z szintek) – ugyanaz a számítás, felcserélt tengelyekkel
      const face = kind === 'face';
      const u = (w.U ?? 0) * (st.xd ? 0.5 : 1), wz = w.W ?? 0;
      const sw = (q) => (face ? [q[1], q[0]] : q);            // [szint-tengely, vágási tengely]
      const P = prof.slice(1).map(([x, z]) => sw([x + u, z + wz]));
      if (!P.length) return;
      const [a0, b0] = sw([cur.x, cur.z]);
      const ext = a0 >= P[0][0];                              // a szintek csökkennek (külső / homlok felülről)
      const d = Math.max(0.05, (st.cyc && st.cyc.d) || 1);
      const rr = (st.cyc && st.cyc.e) || 0.5;
      const bEnd = P[P.length - 1][1];
      const aAt = (bq) => {
        for (let k = 0; k < P.length - 1; k++) { const [x1, z1] = P[k], [x2, z2] = P[k + 1]; if ((bq <= z1 && bq >= z2) || (bq >= z1 && bq <= z2)) { if (Math.abs(z2 - z1) < 1e-9) return ext ? Math.max(x1, x2) : Math.min(x1, x2); return x1 + (x2 - x1) * (bq - z1) / (z2 - z1); } }
        return null;
      };
      const lim = ext ? Math.min(...P.map(q => q[0])) : Math.max(...P.map(q => q[0]));
      const goS = (type, A, B) => { const [x, z] = sw([A, B]); go(type, x, z); };
      const curB = () => sw([toWork(st.m).x, toWork(st.m).z])[1];
      const bdir = bEnd < b0 ? 1 : -1;
      let guard = 0;
      for (let lv = ext ? a0 - d : a0 + d; ext ? lv > lim + 1e-6 : lv < lim - 1e-6; lv += ext ? -d : d) {
        if (++guard > 1000) break;
        const iv = []; const N = 600; let inCut = false, ba = null, prevB = b0;
        for (let k = 0; k <= N; k++) {
          const bq = b0 + (bEnd - b0) * k / N; const ap = aAt(bq);
          const free = ap == null ? true : (ext ? ap < lv - 1e-9 : ap > lv + 1e-9);
          if (free && !inCut) { inCut = true; ba = bq; }
          if ((!free || k === N) && inCut) { inCut = false; iv.push([ba, free ? bq : prevB]); }
          prevB = bq;
        }
        // Fanuc G71 szerint: a kezdő Z-ből (anyagon kívül) gyorsjárattal a fogásra, előtolással végig,
        // 45°-os visszahúzás R-rel, majd a visszahúzott magasságon gyorsjárattal vissza a kezdő Z-be
        const curA = () => sw([toWork(st.m).x, toWork(st.m).z])[0];
        for (const [ba1, bb1] of iv) {
          const out = ext ? lv + rr : lv - rr;
          const atStart = Math.abs(ba1 - b0) < 1e-6;
          if (!atStart) { goS('rapid', ext ? Math.max(curA(), out) : Math.min(curA(), out), ba1); }
          if (atStart) goS('rapid', lv, ba1); else goS('feed', lv, ba1);   // zsebbe: előtolással
          goS('feed', lv, bb1);
          goS('feed', out, bb1 + bdir * rr);
          goS('rapid', out, b0);
        }
      }
      // a kontúr mentén (ráhagyással), majd vissza a kezdőpontba
      goS('rapid', P[0][0], curB());
      goS('rapid', P[0][0], b0);
      for (const q of P) goS('feed', q[0], q[1]);
      go('rapid', face ? toWork(st.m).x : S0.x, face ? S0.z : toWork(st.m).z); go('rapid', S0.x, S0.z);
      e.note = e.note || `${face ? 'Homlok' : 'Hossz'} nagyoló ciklus (${prof.length - 1} kontúrpont, fogás ${d} mm)`;
    } else {
      if (kind === 'contour') {
        const cs = st.c73 || { i: 0, k: 0, n: 1 };
        const mv = patternCycle(prof.map(([x, z]) => ({ r: x, z })), { r: S0.x, z: S0.z }, { i: sc('x', cs.i), k: cs.k, n: cs.n, u: (w.U ?? 0) * (st.xd ? 0.5 : 1), w: w.W ?? 0 });
        for (const m of mv) go(m.t === 'rapid' ? 'rapid' : 'feed', m.r, m.z);
      } else {
        for (const [x, z] of prof.slice(1)) go('feed', x, z);
        go('rapid', S0.x, toWork(st.m).z); go('rapid', S0.x, S0.z);
      }
    }
    // a P..Q mondatokat a ciklus után átugorjuk (ha közvetlenül a ciklus után állnak)
    if (iP === pc) pc = iQ + 1;
  };

  // Fúróciklus egy furata (G17): gyorsjárat a pozícióra, R síkra, fúrás (csipegetve), vissza G98: kezdő / G99: R magasságra
  const drillAt = (e, w) => {
    const d = st.drill;
    const W = () => (st.rot ? rotInv(toWork(st.m)) : toWork(st.m));
    const go = (type, pos) => { const t = { ...W(), ...pos }; mkSeg(e, type, st.m, toMach(st.rot ? rotFwd(t) : t)); };
    const c = W();
    const x = w.X != null ? (st.abs ? w.X : c.x + w.X) : c.x, y = w.Y != null ? (st.abs ? w.Y : c.y + w.Y) : c.y;
    const R = st.abs ? d.R : d.initZ + d.R, Z = st.abs ? d.Z : R + d.Z;
    const dir = Z < R ? -1 : 1, depth = Math.abs(Z - R);
    go('rapid', { x, y });
    go('rapid', { z: R });
    const q = Math.abs(d.Q || 0), back = 0.5;
    if ((d.g === 83 || d.g === 73) && q > 0) {
      let done = 0, guard = 0;
      while (done < depth - 1e-6 && ++guard < 2000) {
        const nx = Math.min(depth, done + q);
        if (done > 0) go('rapid', { z: R + dir * Math.max(0, done - back) });
        go('feed', { z: R + dir * nx }); done = nx;
        if (done < depth - 1e-6) go('rapid', d.g === 83 ? { z: R } : { z: R + dir * Math.max(0, done - back) });
      }
    } else go('feed', { z: Z });
    if (d.P && (d.g === 82 || d.g === 89 || d.g === 76)) { e.dur += d.P / 1000; }
    const top = st.ret98 ? d.initZ : R;
    if (d.g === 85 || d.g === 89 || d.g === 84 || d.g === 74) { go('feed', { z: R }); if (top !== R) go('rapid', { z: top }); }
    else go('rapid', { z: top });
  };
  // G73 első mondat, G74 / G75 (csipegetés), G76 (menet) – közös számítás a lathecycles.js-ből
  const latheCyc = (e, kind, w, p) => {
    const has = ['X', 'Z', 'U', 'W'].some(a => w[a] != null);
    if (kind === 'contour') { st.c73 = { i: w.U ?? 0, k: w.W ?? 0, n: w.R ?? 1 }; return; }
    if (!has) {
      if (kind === 'g76') { const P = Math.round(w.P ?? 0); st.c76 = { m: Math.max(1, Math.floor(P / 10000)), dMin: microns(w.Q) ?? 0, fin: w.R ?? 0 }; }
      else st['c' + kind] = { e: w.R ?? 0.5 };
      return;
    }
    const cur = toWork(st.m), A = { r: cur.x, z: cur.z };
    const tgt = { r: w.X != null ? sc('x', w.X) : w.U != null ? A.r + sc('x', w.U) : A.r, z: w.Z != null ? w.Z : w.W != null ? A.z + w.W : A.z };
    const go = (type, r, z) => { const t = toWork(st.m); t.x = r; t.z = z; mkSeg(e, type, st.m, toMach(t)); };
    let mv, lead = null;
    if (kind === 'g76') {
      const cs = st.c76 || { m: 1, dMin: 0, fin: 0 }; lead = w.F ?? st.F;
      mv = threadCycle(A, { root: tgt.r, zEnd: tgt.z, i: w.R ?? 0, k: microns(w.P) ?? 0, dFirst: microns(w.Q) ?? 0, dMin: cs.dMin, fin: cs.fin, m: cs.m });
      e.note = e.note || `G76 menetvágó ciklus (emelkedés ${lead})`;
    } else {
      const ee = (st['c' + kind] || { e: 0.5 }).e, P = microns(w.P), Q = microns(w.Q);
      mv = kind === 'g74' ? peckCycle(A, tgt, { axis: 'z', peck: Q, step: P, e: ee }) : peckCycle(A, tgt, { axis: 'r', peck: P, step: Q, e: ee });
      e.note = e.note || (kind === 'g74' ? 'G74 homlok-csipegető ciklus' : 'G75 beszúró ciklus');
    }
    const F0 = st.F, FM = st.feedMode;
    for (const m of mv) {
      if (m.t === 'thread') { st.F = lead; st.feedMode = 95; go('feed', m.r, m.z); st.F = F0; st.feedMode = FM; }
      else go(m.t, m.r, m.z);
    }
  };

  // ----- program-végrehajtás -----
  const firstProg = [...progStarts.entries()].sort((a, b) => a[1] - b[1])[0];
  const mainProgNum = firstProg ? firstProg[0] : null;
  const findSub = (num) => {
    if (progStarts.has(num) && num !== mainProgNum) return { lines: parsed, pc: progStarts.get(num) + 1, prog: num };
    if (externals.has(num)) return externals.get(num);
    const t = o.resolveSub && o.resolveSub(num);
    if (t) {
      const pl = parseProgram(t); const ps = splitPrograms(pl);
      const rec = { lines: pl, pc: ps.has(num) ? ps.get(num) + 1 : 0, prog: num };   // num: szám vagy név (<O77>)
      externals.set(num, rec); return rec;
    }
    return null;
  };
  let lines = parsed, pc = 0, prog = 0;
  const callStack = []; const loopStack = [];
  let steps = 0, ended = false;
  const lastCommentBefore = (ls, idx) => {
    for (let k = idx; k >= Math.max(0, idx - 3); k--) {
      const q = ls[k]; if (!q) continue;
      if (q.comment && (k === idx || q.words.length === 0)) return q.comment;
      if (k !== idx && q.words.length > 0) break;
    }
    return null;
  };
  const pushEntry = (p, extra) => ({
    line: p.line, prog, n: p.n, segs: [], dur: 0, sync: null, mcodes: [], gcodes: [], ch: o.lower ? 'R' : 'L',
    callLine: callStack.length ? callStack[0].callLine : null, subProg: prog || null, subLocal: prog !== 0 && lines === parsed, depth: callStack.length,
    tool: st.toolActive ? 'T' + st.toolActive : null, toolName: st.toolName, op: st.op,
    F: st.F, S: st.S, feedMode: st.feedMode, motion: st.motion, wcs: st.wcs, abs: st.abs, plane: st.plane,
    css: st.css, millMode: st.millMode, maxS: st.maxS, polar: st.polar,
    m0: { ...st.m }, m1: null, warn: null, ...extra,
  });
  // GOTO: előre keres a jelenlegi helytől, majd a program elejétől (Fanuc szerint)
  const jumpN = (n) => {
    for (let k = pc; k < lines.length; k++) { if (lines[k].prog != null && k > pc && lines[k].words.length === 0 && !lines[k].stmt && k !== pc) break; if (lines[k].n === n) return k; }
    for (let k = 0; k < pc; k++) if (lines[k].n === n) return k;
    return -1;
  };

  while (!ended) {
    if (pc >= lines.length) {
      if (callStack.length) { const f = callStack.pop(); ({ lines, pc, prog } = f); if (localStack.length > f.localDepth) localStack.length = f.localDepth; continue; }
      break;
    }
    if (++steps > o.maxSteps) { warn(lines[pc]?.line ?? 0, 'Túl sok mondat – végtelen ciklus?', 'error'); break; }
    const p = lines[pc]; const curPc = pc; pc++;
    curLine = p.line; curProg = prog;
    if (p.dialectWarn && prog === 0 && !p._dw) { p._dw = true; for (const msg of p.dialectWarn) warn(p.line, 'Sinumerik: ' + msg, 'warn'); }
    if (p.error) { if (prog === 0) warn(p.line, 'Szintaktikai hiba: ' + p.error, 'error'); continue; }
    if (p.percent) continue;
    if (p.prog != null && p.words.length === 0 && !p.stmt) {
      if (prog === 0 && p.prog !== mainProgNum && trace.length) break;
      continue;
    }
    if (p.words.length === 0 && !p.stmt) { if (p.comment) st.op = p.comment; continue; }

    if (p.stmt) {
      const s = p.stmt; const me = pushEntry(p, { kind: 'macro' });
      try {
        if (s.type === 'assign') {
          const n = Math.round(ev(s.target)); selfAssign = n;
          let v; try { v = ev(s.value); } finally { selfAssign = null; }
          if (n === 3000 || (n >= 3006 && n <= 3006)) {
            alarm = { code: v, msg: p.comment || '', line: p.line, prog, callLine: me.callLine };
            me.alarm = alarm; me.m1 = { ...st.m }; trace.push(me);
            warn(prog === 0 ? p.line : (me.callLine ?? p.line), `RIASZTÁS #3000=${v}${p.comment ? ' (' + p.comment + ')' : ''}${prog ? ' – O' + String(prog).padStart(4, '0') + ' ' + (p.line + 1) + '. sor' : ''}`, 'error');
            ended = true; break;
          }
          vars.set(n, v); noteAssign(n, v, p, me);
        } else if (s.type === 'goto' || (s.type === 'if-goto' && (me.cond = !!ev(s.cond)))) {
          const n = Math.round(ev(s.target)); const idx = jumpN(n);
          if (idx < 0) { warn(prog === 0 ? p.line : (me.callLine ?? p.line), `GOTO ${n}: nincs ilyen N szám${prog ? ' (O' + prog + ')' : ''}`, 'error'); ended = true; }
          else pc = idx;
        } else if (s.type === 'if-then') {
          if ((me.cond = !!ev(s.cond)) && s.then && s.then.type === 'assign') { const n = Math.round(ev(s.then.target)), v = ev(s.then.value); vars.set(n, v); noteAssign(n, v, p, me); }
        } else if (s.type === 'while') {
          if ((me.cond = !!ev(s.cond))) { if (!loopStack.length || loopStack[loopStack.length - 1].pc !== curPc || loopStack[loopStack.length - 1].lines !== lines) loopStack.push({ id: s.id, pc: curPc, lines }); }
          else {
            if (loopStack.length && loopStack[loopStack.length - 1].pc === curPc) loopStack.pop();
            let k = pc, depth = 0;
            for (; k < lines.length; k++) { const q = lines[k].stmt; if (!q) continue; if (q.type === 'while' && q.id === s.id) depth++; if (q.type === 'end' && q.id === s.id) { if (depth === 0) break; depth--; } }
            if (k >= lines.length) { warn(p.line, `Hiányzó END${s.id}`, 'error'); ended = true; } else pc = k + 1;
          }
        } else if (s.type === 'end') {
          const top = loopStack[loopStack.length - 1];
          if (!top || top.id !== s.id) warn(p.line, `END${s.id} párja nélkül`, 'error'); else pc = top.pc;
        }
      } catch (err) { warn(prog === 0 ? p.line : (me.callLine ?? p.line), 'Makró hiba: ' + err.message, 'error'); }
      if (ended && alarm) break;
      me.m1 = { ...st.m }; trace.push(me);
      continue;
    }

    // szavak
    const w = {}; const gs = []; const ms = []; const ts = []; let bad = false;
    for (const { a, e } of p.words) {
      let v; try { v = ev(e); } catch (err) { warn(p.line, 'Kifejezés hiba: ' + err.message, 'error'); bad = true; break; }
      if (v == null) continue;
      if (a === 'G') gs.push(Math.round(v * 10) / 10);
      else if (a === 'M') ms.push(Math.round(v));
      else if (a === 'T') ts.push(Math.round(v));
      else w[a] = v;
    }
    if (bad) continue;
    const entry = pushEntry(p, { kind: 'block', gcodes: gs, mcodes: ms, wv: { ...w, ...(ts.length ? { T: ts[0] } : {}) } });

    let g28 = false, g30 = false, g53 = false, g4 = false, g10 = false, g65 = false, g92 = false, wcsChange = null, g91once = null, g50 = false;
    let g109 = false, cycle = null, g68 = false, g52 = false, drillG = null;
    for (const g of gs) {
      if (MT) {
        let done = true;
        switch (g) {
          case 96: st.css = true; break;
          case 97: st.css = false; break;
          case 50: g50 = true; break;
          case 98: st.feedMode = 94; break;
          case 99: st.feedMode = 95; break;
          case 12.1: case 112: st.polar = true; st.plane = 17; break;
          case 10.9: g109 = true; if (w.X != null) st.xd = w.X !== 0; break;
          case 92: if (w.S != null) { st.maxS = w.S; g109 = true; } else g92 = true; break;
          case 92.5: case 109: case 110: case 111: case 61.1: g109 = true; break;
          case 32: case 33: st.motion = 33; break;
          case 68: g68 = true; g109 = true; break;
          case 69: st.rot = null; break;
          case 70: case 270: cycle = 'finish'; break;
          case 71: case 271: cycle = 'rough'; break;
          case 72: case 272: cycle = 'face'; break;
          case 73: case 273: cycle = 'contour'; break;
          case 13.1: case 113: st.polar = false; break;
          case 7.1: case 107: warn(p.line, `G${g} hengerpalást-interpoláció még nem szimulált`, 'warn'); break;
          case 74: case 274: cycle = 'g74'; break;
          case 75: case 275: cycle = 'g75'; break;
          case 76: case 276: cycle = 'g76'; break;
          case 83: case 84: case 85: case 86: case 87: case 88: case 89:
            warn(p.line, `G${g} fúróciklus még nem szimulált`, 'warn'); entry.warn = `G${g} ciklus nem szimulált`; break;
          case 80: case 40.1: case 41.1: case 42.1: case 122: case 123: break;
          default: done = false;
        }
        if (done) continue;
      }
      switch (g) {
        case 0: case 1: case 2: case 3: st.motion = g; if (!MT) st.drill = null; break;
        case 4: g4 = true; break;
        case 80: if (!MT) st.drill = null; break;
        case 52: g52 = true; break;
        case 98: if (!MT) st.ret98 = true; break;
        case 99: if (!MT) st.ret98 = false; break;
        case 9: case 61: case 61.1: case 64: case 21: case 49.1: break;
        case 10: g10 = true; break;
        case 17: case 18: case 19: st.plane = g; break;
        case 28: g28 = true; break;
        case 30: g30 = true; break;
        case 40: case 41: case 42: st.cutComp = g; break;
        case 43: case 44: st.lenComp = true; break;
        case 49: st.lenComp = false; break;
        case 53: g53 = true; break;
        case 54: case 55: case 56: case 57: case 58: case 59: wcsChange = g; break;
        case 54.1: wcsChange = { p: Math.round(w.P ?? 1) }; break;
        case 65: g65 = true; break;
        case 90: st.abs = true; break;
        case 91: st.abs = false; break;
        case 92: g92 = true; break;
        case 94: st.feedMode = 94; break;
        case 95: st.feedMode = 95; break;
        case 20: warn(p.line, 'G20 (hüvelyk) – a szimuláció mm-ben számol', 'warn'); break;
        case 68: g68 = true; break;
        case 69: st.rot = null; break;
        case 68.2: case 43.4: case 43.5: case 49.2:
          warn(p.line, `G${g} (döntött sík / TCP) még nem szimulált`, 'warn'); break;
        case 73: case 74: case 76: case 81: case 82: case 83: case 84: case 85: case 86: case 87: case 88: case 89:
          drillG = g; break;
        default: break;
      }
    }
    if (wcsChange != null) st.wcs = wcsChange;
    if (w.F != null && !g65) st.F = w.F;
    if (g50 && w.S != null) { st.maxS = w.S; delete w.S; }
    if (g50 && ['X', 'Z', 'U', 'W'].some(a => w[a] != null)) { warn(p.line, 'G50 koordináta-beállítás nem szimulált', 'warn'); ['X', 'Z', 'U', 'W'].forEach(a => delete w[a]); }
    if (w.S != null && !g65 && !g4) st.S = w.S;
    if (w.H != null && !g65 && !g10) st.H = Math.round(w.H);
    if (w.D != null && !g65 && !g10) st.D = Math.round(w.D);
    // szerszám: T előválaszt, M6 cserél (Mazak: "T4T11M6" – az első T kerül be, a második a következő)
    const m6 = ms.includes(6);
    if (ts.length && !g65) {
      if (m6) { st.toolActive = ts[0]; st.toolNext = ts[1] ?? st.toolNext; }
      else st.toolNext = ts[ts.length - 1];
    }
    if (m6) {
      if (!ts.length) st.toolActive = st.toolNext;
      st.toolName = toolNames.get(st.toolActive) || p.comment || lastCommentBefore(lines, curPc - 1) || null;
      entry.dur += o.toolChange;
      if (o.curToolVar) { /* #3020 a vars.get-ben */ }
    }
    for (const m of ms) {
      if (MT && millOnSet.has(m)) st.millMode = true;
      if (MT && millOffSet.has(m)) { st.millMode = false; st.polar = false; st.m = { ...st.m, c: 0 }; }
      if (MT && m === +o.mt.spMain) spSel = 1;
      if (MT && m === +o.mt.spSub) spSel = 2;
      if (m >= syncMin && m <= syncMax) entry.sync = m;
      if (m === 3 || m === 4) st.spindle = m; if (m === 5) st.spindle = 0;
      if (m === 30 || m === 2) ended = true;
    }
    if (ms.includes(0)) entry.stop = 0; else if (ms.includes(1)) entry.stop = 1;
    // a G41/G42 sugarát a D száma adja (a szerszámtábla annyiadik sora), ha a szerszámhoz írtak D-t; Sinumeriken a D a szerszám éle, ott a T számít
    if (w.D != null && !g65 && !g10) st.Dt = st.toolActive;
    entry.dn = st.Dt === st.toolActive && !(w.D == null && st.Dt == null) && parsed.dialect !== 'sinumerik' ? st.D : null;
    entry.xs = st.xd ? 0.5 : 1;
    Object.assign(entry, { tool: st.toolActive ? 'T' + st.toolActive : null, toolName: st.toolName, F: st.F, S: st.S, feedMode: st.feedMode, motion: st.motion, wcs: st.wcs, abs: st.abs, plane: st.plane, H: st.H, D: st.D, css: st.css, millMode: st.millMode, maxS: st.maxS, polar: st.polar, sub: isSub(st.wcs) });
    if (p.comment && !m6) entry.note = p.comment;

    // esztergamarón: T0101 alakú szerszám (M6 nélkül is cserél), U V W növekményes
    if (MT && ts.length && !m6 && !g65) {
      // T0101 (4 jegy): szerszám 01, korrekció 01; T002000 (6 jegy): szerszám 002; T001.01: szerszám 1
      const dig = /T\s*(\d+)/i.exec((p.raw || '').replace(/\([^)]*\)/g, ''));
      const nd = dig ? dig[1].length : 0; const t = ts[0];
      const tn = nd >= 6 ? Math.floor(t / 1000) : nd === 4 ? Math.floor(t / 100) : t;
      if (tn && tn !== st.toolActive) { st.toolActive = tn; st.toolName = toolNames.get(tn) || p.comment || lastCommentBefore(lines, curPc - 1) || null; entry.tool = 'T' + tn; entry.toolName = st.toolName; }
    }
    let hasAxis = [...Object.keys(AXU), ...Object.keys(INC)].some(a => w[a] != null);
    if (g109) hasAxis = false;
    if (g52) {
      // G52 helyi koordináta-rendszer: a megadott tengelyek eltolása a munkadarab-nullponthoz képest
      for (const [A, k] of Object.entries(AXU)) if (w[A] != null && (k === 'x' || k === 'y' || k === 'z')) st.loc[k] = sc(k, w[A]);
      hasAxis = false;
    }
    if (!MT && g68) hasAxis = false;
    // fúróciklusok (marón): G73 G74 G76 G81–G89, G98/G99, R Z Q P K
    if (!MT && drillG != null) {
      const d0 = st.drill;
      st.drill = { g: drillG, R: w.R ?? d0?.R ?? null, Z: w.Z ?? d0?.Z ?? null, Q: w.Q ?? d0?.Q ?? null, P: w.P ?? d0?.P ?? null, initZ: d0 ? d0.initZ : (st.rot ? rotInv(toWork(st.m)) : toWork(st.m)).z };
    } else if (!MT && st.drill) {
      for (const a of ['R', 'Z', 'Q', 'P']) if (w[a] != null) st.drill[a] = w[a];
    }
    if (!MT && st.drill && !g28 && !g30 && !g53 && !g10 && !g65 && !g52 && (drillG != null || w.X != null || w.Y != null)) {
      const K = w.K != null ? Math.round(w.K) : 1;
      if (st.plane !== 17) warn(p.line, 'Fúróciklus csak G17 síkban szimulált', 'warn');
      else if (st.drill.Z == null || st.drill.R == null) warn(p.line, `G${st.drill.g}: hiányzik a Z vagy az R`, 'warn');
      else for (let n = 0; n < Math.min(K, 999); n++) drillAt(entry, w);
      hasAxis = false;
      entry.note = entry.note || `G${st.drill.g} fúróciklus`;
    }
    if (g68) {
      // 3D koordináta-forgatás: G68 X Y Z I J K R (I J K nélkül: a munkasík normálisa körül)
      let ax = [w.I ?? 0, w.J ?? 0, w.K ?? 0];
      if (w.I == null && w.J == null && w.K == null) ax = st.plane === 18 ? [0, 1, 0] : st.plane === 19 ? [1, 0, 0] : [0, 0, 1];
      const n = Math.hypot(...ax); const R = (w.R ?? 0) * RAD;
      st.rot = n > 0 && Math.abs(R) > 1e-12 ? { c: [sc('x', w.X ?? 0), w.Y ?? 0, w.Z ?? 0], k: ax.map(v => v / n), R } : null;
    }
    if (MT && (cycle === 'g74' || cycle === 'g75' || cycle === 'g76' || (cycle === 'contour' && (w.P == null || w.Q == null)))) {
      latheCyc(entry, cycle, w, p); hasAxis = false;
    } else if (MT && cycle && (w.P != null || (cycle !== 'rough' && cycle !== 'face'))) {
      if (w.P == null || w.Q == null) { if (cycle !== 'rough' && cycle !== 'face') warn(p.line, `G${gs.find(g => g >= 70)} P/Q nélkül`, 'warn'); }
      else { turnCycle(entry, cycle, w, p); hasAxis = false; }
    } else if (MT && (cycle === 'rough' || cycle === 'face')) {
      // első mondat: fogásmélység (G71: U, G72: W) és visszahúzás (R)
      const dd = cycle === 'face' ? (w.W ?? w.U) : w.U;
      st.cyc = { d: dd ?? (st.cyc ? st.cyc.d : 1), e: w.R ?? (st.cyc ? st.cyc.e : 0.5) };
      hasAxis = false;
    }
    if (g10) {
      const L = Math.round(w.L ?? 2), P = Math.round(w.P ?? 0);
      let base = null;
      if (L === 2 && P >= 0 && P <= 6) base = 5201 + 20 * P;
      else if (L === 20 && P >= 1) base = 7001 + 20 * (P - 1);
      if (base == null) warn(p.line, `G10 L${L} nem szimulált (szerszámkorrekció?)`, 'warn');
      else AX.map(k => k.toUpperCase()).forEach((a, k) => {
        if (w[a] == null) return;
        const nv = st.abs ? w[a] : ((common.get(base + k) || 0) + w[a]);
        vars.set(base + k, nv); noteAssign(base + k, nv, p, entry);
      });
    } else if (g4) {
      const t = w.P != null ? w.P / 1000 : (w.X ?? 0);
      entry.dur += t; entry.dwell = t;
    } else if (g28 || g30) {
      const ref = g30 && Math.round(w.P ?? 2) !== 1 ? o.ref2 : o.ref1;
      const mid = { ...st.m }; const fin = { ...st.m };
      for (const [A, k] of Object.entries(AXU)) {
        if (w[A] == null) continue;
        if (st.abs) { const wk = toWork(st.m); wk[k] = sc(k, w[A]); mid[k] = toMach(wk)[k]; }
        else mid[k] = st.m[k] + sc(k, w[A]);
        fin[k] = sc(k, ref[k] || 0);
      }
      for (const [A, k] of Object.entries(INC)) { if (w[A] == null) continue; mid[k] = st.m[k] + sc(k, w[A]); fin[k] = sc(k, ref[k] || 0); }
      mkSeg(entry, 'ref', st.m, mid); mkSeg(entry, 'ref', st.m, fin);
    } else if (g53) {
      const tgt = { ...st.m };
      for (const [A, k] of Object.entries(AXU)) if (w[A] != null) tgt[k] = st.abs ? sc(k, w[A]) : st.m[k] + sc(k, w[A]);
      for (const [A, k] of Object.entries(INC)) if (w[A] != null) tgt[k] = st.m[k] + sc(k, w[A]);
      mkSeg(entry, 'ref', st.m, tgt);
    } else if (g92) {
      warn(p.line, 'G92 koordináta-beállítás nem szimulált', 'warn');
    } else if (g65) {
      const num = Math.round(w.P ?? -1); const sub = findSub(num);
      if (!sub) { subsMissing.add(num); warn(p.line, `G65 P${num}: a makróprogram nem található`, 'warn'); entry.warn = `O${String(num).padStart(4, '0')} hiányzik`; }
      else {
        const loc = new Map(); for (const [a, n] of Object.entries(G65_ARGS)) if (w[a] != null) loc.set(n, w[a]);
        entry.m1 = { ...st.m }; trace.push(entry);
        callStack.push({ lines, pc, prog, localDepth: localStack.length, callLine: prog === 0 ? p.line : callStack[0]?.callLine });
        localStack.push(loc); lines = sub.lines; pc = sub.pc; prog = sub.prog; entry.subCall = num;
        continue;
      }
    } else if (hasAxis) {
      // cél munkadarab-koordinátában
      const cur = toWork(st.m);
      if (MT && st.polar) { polarMove(entry, w, p); }
      else {
      const base = st.rot ? rotInv(cur) : cur;      // G68: program koordinátában számolunk
      const tw = { ...base };
      for (const [A, k] of Object.entries(AXU)) if (w[A] != null) tw[k] = st.abs ? sc(k, w[A]) : base[k] + sc(k, w[A]);
      for (const [A, k] of Object.entries(INC)) if (w[A] != null) tw[k] = base[k] + sc(k, w[A]);
      const to = toMach(st.rot ? rotFwd(tw) : tw);
      if (st.rot && (st.motion === 2 || st.motion === 3)) rotArc(entry, base, tw, w, p);
      else if (st.motion === 33) { const fm = st.feedMode; st.feedMode = 95; mkSeg(entry, 'feed', st.m, to, { thread: true }); st.feedMode = fm; }
      else if (st.motion === 0) mkSeg(entry, 'rapid', st.m, to);
      else if (st.motion === 1) mkSeg(entry, 'feed', st.m, to);
      else {
        let cw = st.motion === 2;
        if (w.R == null && w.I == null && w.J == null && w.K == null) warn(p.line, 'Ív R vagy I/J/K nélkül', 'error');
        else mkArc(entry, st.m, to, cw, w.R ?? null, w.I, w.J, w.K, p);
      }
      }
    } else if ((st.motion === 2 || st.motion === 3) && (w.I != null || w.J != null || w.K != null)) {
      // teljes kör csak I/J/K-val (pl. "G3J-2.69")
      mkArc(entry, st.m, { ...st.m }, st.motion === 2, null, w.I, w.J, w.K, p);
    }
    entry.m1 = { ...st.m };
    if (entry.warn && prog === 0) warn(p.line, entry.warn, 'warn');
    trace.push(entry);

    // alprogram
    if (ms.includes(98)) {
      const pw = p.words.find(x => x.a === 'P');
      const pTxt = pw ? exprToString(pw.e) : '';
      let P = p.callName || Math.round(w.P ?? -1), L = Math.round(w.L ?? 1);
      const pLabel = typeof P === 'string' ? `<${P}>` : `O${String(P).padStart(4, '0')}`;
      if (w.P == null && !p.callName) {
        // honnan jött az üres érték? (pl. #100=#600, és a #600 nincs megadva)
        const vn = pw && pw.e && pw.e.v && pw.e.v.num, al = vn != null ? assignLog.get(vn) : null;
        let why = '';
        if (al) {
          const src = String(al.raw || '').replace(/\([^)]*\)/g, '').trim();
          const empt = [...src.matchAll(/#(\d+)/g)].map(m => +m[1]).filter(k => k !== vn && readsEmpty.has(k));
          why = ` – ${al.prog ? progLabelOf(al.prog) + ' ' : ''}${al.line + 1}. sor: ${src}` + (empt.length ? `, de a ${empt.map(k => '#' + k).join(', ')} nincs megadva → add meg a makró táblázatban (Kezdőérték)` : '');
        }
        warn(p.line, pw ? `M98 P${pTxt}: a változó üres, nincs alprogramszám (kihagyva)${why}` : 'M98 P nélkül – kihagyva', 'warn');
        entry.warn = 'M98: üres alprogramszám';
      } else {
      if (typeof P === 'number' && P > 9999) { const rep = Math.floor(P / 10000); P %= 10000; if (rep > 0) L = rep; }
      const sub = findSub(P);
      if (!sub) { subsMissing.add(P); warn(prog === 0 ? p.line : (entry.callLine ?? p.line), `M98 ${typeof P === 'string' ? pLabel : 'P' + P}: az ${typeof P === 'string' ? pLabel : 'O' + String(P).padStart(4, '0')} alprogram nem található – kihagyva`, 'warn'); entry.warn = `${typeof P === 'string' ? pLabel : 'O' + String(P).padStart(4, '0')} kihagyva`; }
      else {
        const cl = prog === 0 ? p.line : callStack[0]?.callLine;
        callStack.push({ lines, pc, prog, localDepth: localStack.length, callLine: cl });
        for (let k = 1; k < Math.min(L, 999); k++) callStack.push({ lines: sub.lines, pc: sub.pc, prog: sub.prog, localDepth: localStack.length, callLine: cl });
        lines = sub.lines; pc = sub.pc; prog = sub.prog; entry.subCall = P;
      }
      }
    } else if (ms.includes(99)) {
      if (callStack.length) {
        const f = callStack.pop(); if (localStack.length > f.localDepth) localStack.length = f.localDepth;
        lines = f.lines; pc = f.pc; prog = f.prog;
        if (w.P != null) { const idx = lines.findIndex(q => q.n === Math.round(w.P)); if (idx >= 0) pc = idx; }
      } else ended = true;
    }
  }

  // ----- megjelenítési pontok (gép / munkadarab / program) -----
  const kin = o.kin;
  // a munkadarab nézet a G54-hez rögzített: az A forgáspont a G54 nullpont + (pivotY, pivotZ)
  const off54 = offOf(54);
  const pivot = { x: off54.x, y: off54.y + (kin.pivotY || 0), z: off54.z + (kin.pivotZ || 0) };
  const toPartMill = (m) => {
    const a = (m.a - off54.a) * RAD * (kin.aSign || 1), c = (m.c - off54.c) * RAD * (kin.cSign || 1);
    // vissza A körül (X tengely), a forgásponthoz képest
    let x = m.x - pivot.x, y = m.y - pivot.y, z = m.z - pivot.z;
    const ca = Math.cos(-a), sa = Math.sin(-a);
    [y, z] = [y * ca - z * sa, y * sa + z * ca];
    // a forgáspontból a G54 nullpontba
    x += pivot.x - off54.x; y += pivot.y - off54.y; z += pivot.z - off54.z;
    // vissza C körül (Z tengely, a G54 nullponton át)
    const cc = Math.cos(-c), sc = Math.sin(-c);
    return [x * cc - y * sc, x * sc + y * cc, z];
  };
  // esztergamaró: a munkadarab a főorsó G54 nullpontjához rögzítve, C körül visszaforgatva;
  // az ellenorsó koordinátarendszerei tükrözve (Z), a darab hosszával eltolva
  const toPartMT = (m, wcs, subFlag) => {
    const sub = subFlag != null ? !!subFlag : (wcs != null && subWcs.has(wcsName(wcs).replace(/\s+/g, '')));
    const f = sub ? offOf(wcs) : off54;
    const x = m.x - f.x, y = m.y - f.y, z = m.z - f.z;
    const c = (m.c - f.c) * RAD * cS() * (sub ? -1 : 1);
    const cc = Math.cos(-c), sn = Math.sin(-c);
    // gép (x radiális, y) -> munkadarab: visszaforgatás C-vel
    const px = x * cc - y * sn, py = x * sn + y * cc;
    const lw = o.lower ? -1 : 1;    // alsó revolver: a forgástengely alatt (X, Y tükrözve)
    return sub ? [lw * px, -lw * py, -(o.mt.subLen || partLen || 0) - z] : [lw * px, lw * py, z];
  };
  const toPart = MT ? toPartMT : toPartMill;
  const toProg = (m, wcs) => { const f = offOf(wcs); return [m.x - f.x, m.y - f.y, m.z - f.z]; };
  // szerszámtengely (gépkoordinátában): a szerszám teste a csúcstól ebbe az irányba nyúlik
  const toolAxis = (m) => {
    if (!MT) return { d: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] };
    if (o.lower) return { d: [1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] };
    const b = (m.b || 0) * (o.mt.bSign || 1);
    const be = (o.mt.b0 === 'z' ? b : 90 - b) * RAD;
    return { d: [Math.sin(be), 0, Math.cos(be)], u: [Math.cos(be), 0, -Math.sin(be)], v: [0, 1, 0] };
  };
  let bounds = { part: null, mach: null, prog: null };
  const grow = (key, q) => {
    const b = bounds[key];
    if (!b) bounds[key] = { x0: q[0], x1: q[0], y0: q[1], y1: q[1], z0: q[2], z1: q[2] };
    else { b.x0 = Math.min(b.x0, q[0]); b.x1 = Math.max(b.x1, q[0]); b.y0 = Math.min(b.y0, q[1]); b.y1 = Math.max(b.y1, q[1]); b.z0 = Math.min(b.z0, q[2]); b.z1 = Math.max(b.z1, q[2]); }
  };
  for (const e of trace) for (const s of e.segs) {
    const n = s.polar ? Math.max(12, Math.min(240, Math.ceil((s.polar.arc ? Math.abs(s.polar.arc.sweep) * s.polar.arc.rad : s.len) / 2))) : s.type === 'arc' ? Math.max(8, Math.min(96, Math.ceil(Math.abs(s.arc.sweep) / (Math.PI / 24)))) : (rot(s.from, s.to) > 1e-6 ? Math.max(2, Math.ceil(rot(s.from, s.to) / 3)) : 1);
    const pts = [];
    for (let k = 0; k <= n; k++) pts.push(millSegPoint(s, k / n));
    s.pm = pts.map(m => [m.x, m.y, m.z]);
    s.pp = pts.map(q => toPart(q, s.wcs, s.sub));
    s.pw = pts.map(m => toProg(m, s.wcs));
    const cut = s.type === 'feed' || s.type === 'arc';
    for (let k = 0; k <= n; k++) { if (cut) { grow('part', s.pp[k]); grow('mach', s.pm[k]); grow('prog', s.pw[k]); } }
  }
  if (!bounds.part) for (const e of trace) for (const s of e.segs) if (s.type === 'rapid') s.pp.forEach((q, k) => { grow('part', q); grow('mach', s.pm[k]); grow('prog', s.pw[k]); });

  let total = 0; for (const e of trace) total += e.dur;
  const lineFirst = new Map(); trace.forEach((e, i) => { if (e.prog === 0 && !lineFirst.has(e.line)) lineFirst.set(e.line, i); });
  const usedVars = new Set();
  for (const m of text.matchAll(/#\s*(\d+)/g)) usedVars.add(parseInt(m[1], 10));
  for (const n of assignLog.keys()) usedVars.add(n);
  for (const n of readsEmpty.keys()) usedVars.add(n);
  for (const t of externals.values()) for (const q of t.lines) for (const m of (q.raw || '').matchAll(/#\s*(\d+)/g)) usedVars.add(parseInt(m[1], 10));
  const subsCalled = [...new Set(trace.filter(e => e.subCall != null).map(e => e.subCall))];
  // használt nullpontok (eltolások) összegzése
  for (const x of limitWarnings(trace, { lathe: false })) warn(x.line, x.msg, x.kind);
  const zero = {};
  for (const e of trace) if (e.segs.some(s => s.type !== 'ref')) {
    const k = wcsName(e.wcs); if (!zero[k]) zero[k] = { wcs: e.wcs, off: offOf(e.wcs), line: e.prog === 0 ? e.line : e.callLine };
  }
  return {
    kind: 'mill', trace, warnings, totalTime: total, bounds, lineFirst, alarm, zero,
    initialVars, usedVars: [...usedVars].sort((a, b) => a - b), subsCalled, subsMissing: [...subsMissing], syncLines: [],
    readsEmpty: [...readsEmpty.entries()].map(([n, r]) => ({ n, ...r })).filter(r => !(r.n >= 1 && r.n <= 33)),
    externals: [...externals.keys()], segPoint: millSegPoint, parsed, toPart, toProg, offOf, toolAxis,
    kinType: MT ? 'millturn' : 'mill', xScale: xs, axes: AX, partLen,
  };
}

// Pont a szegmensen (gépkoordináta)
export function millSegPoint(s, u) {
  const L = (a, b) => a + (b - a) * u;
  if (s.polar) {
    // polárinterpoláció: a homloksíkban egyenes / ív, a gép X (sugár) és C szerint mozog
    const P = s.polar; let cx, cy;
    if (P.arc) { const a = P.arc.a0 + P.arc.sweep * u; cx = P.arc.cu + P.arc.rad * Math.cos(a); cy = P.arc.cv + P.arc.rad * Math.sin(a); }
    else { cx = L(P.f[0], P.t[0]); cy = L(P.f[1], P.t[1]); }
    const r = Math.hypot(cx, cy);
    const lc = L(s.from.c, s.to.c) - P.offC;
    let c = r > 1e-9 ? Math.atan2(-cy, cx) * 180 / Math.PI / P.cs : lc;
    while (c - lc > 180) c -= 360; while (c - lc < -180) c += 360;
    return { x: r + P.offX, y: L(s.from.y, s.to.y), z: L(s.from.z, s.to.z), a: L(s.from.a || 0, s.to.a || 0), b: L(s.from.b || 0, s.to.b || 0), c: c + P.offC };
  }
  if (s.type === 'arc') {
    const A = s.arc; const ang = A.a0 + A.sweep * u;
    const p = lerpAll(s, u);
    p[A.u] = A.cu + A.rad * Math.cos(ang); p[A.v] = A.cv + A.rad * Math.sin(ang);
    p[A.h] = s.from[A.h] + A.dh * u;
    return p;
  }
  return lerpAll(s, u);
}
function lerpAll(s, u) { const r = {}; for (const k in s.from) r[k] = s.from[k] + ((s.to[k] ?? s.from[k]) - s.from[k]) * u; return r; }
