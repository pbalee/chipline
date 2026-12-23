// Megállás-próba: a makró számlálók (lapka, készszár…) riasztásait próbálja végig mindkét oldalon,
// és megnézi, mit csinál közben a másik oldal. Tisztán számolás, felület nélkül.
import { parseProgram } from './parse.js';
import { evalExpr } from './expr.js';
import { interpret } from './interp.js';
import { buildTimeline } from './timeline.js';

const CMP = ['EQ', 'GE', 'GT', 'LE', 'LT'];
const FLIP = { EQ: 'EQ', GE: 'LE', GT: 'LT', LE: 'GE', LT: 'GT' };
const SIGN = { EQ: '=', GE: '≥', GT: '>', LE: '≤', LT: '<' };
// #n <op> kifejezés -> { n, op, rhs }
function simpleCond(c) {
  if (!c || !CMP.includes(c.op)) return null;
  if (c.a && c.a.v && c.a.v.num != null) return { n: c.a.v.num, op: c.op, rhs: c.b };
  if (c.b && c.b.v && c.b.v.num != null) return { n: c.b.v.num, op: FLIP[c.op], rhs: c.a };
  return null;
}
const refs = (x, n) => !!x && typeof x === 'object' && ((x.v && x.v.num === n) || ['a', 'b', 'v'].some(k => refs(x[k], n)));
const isAlarm = s => s && s.type === 'assign' && s.target && s.target.num === 3000;

// Egy oldal szövegei: { text (főprogram), subs: Map(szám -> szöveg) }
// -> triggers: melyik változó milyen értéknél visz riasztásra; counters: magát növelő változók; picks: típusválasztó értékek
export function scanStops(text, subs = new Map()) {
  const triggers = [], counters = new Set(), eq = new Map();
  const scan = (src, num) => {
    const L = parseProgram(src); let first = null, prog = num;
    // a címkétől az első riasztásig, feltétel nélküli ugrást követve
    const follow = from => {
      const seen = new Set();
      for (let i = from; i < L.length && i >= 0 && !seen.has(i);) {
        seen.add(i); const p = L[i];
        if (isAlarm(p.stmt)) return p;
        if (p.stmt && p.stmt.type === 'goto' && p.stmt.target.num != null) { i = L.findIndex(q => q.n === p.stmt.target.num); continue; }
        if (i > from && p.prog != null) return null;
        if ((p.words || []).some(w => w.a === 'M' && [99, 30, 2].includes(w.e.num))) return null;
        i++;
      }
      return null;
    };
    L.forEach((p, i) => {
      if (p.prog != null) { if (num === 0) { if (first == null) first = p.prog; prog = p.prog === first ? 0 : p.prog; } }
      const s = p.stmt; if (!s) return;
      const as = s.type === 'assign' ? s : s.type === 'if-then' && s.then && s.then.type === 'assign' ? s.then : null;
      if (as && as.target && as.target.num != null && refs(as.value, as.target.num)) counters.add(as.target.num);
      const c = (s.type === 'if-goto' || s.type === 'if-then') && simpleCond(s.cond); if (!c) return;
      const t = s.type === 'if-goto' ? (s.target.num != null ? follow(L.findIndex(q => q.n === s.target.num)) : null) : isAlarm(s.then) ? p : null;
      if (t) triggers.push({ ...c, prog, line: i, alarmLine: t.line, msg: t.comment || '' });
      else if (c.op === 'EQ' && c.rhs.num != null) { if (!eq.has(c.n)) eq.set(c.n, new Set()); eq.get(c.n).add(c.rhs.num); }
    });
  };
  scan(text, 0); for (const [n, t] of subs) if (t) scan(t, n);
  return { triggers, counters, eq };
}

// a típusválasztó: a legtöbb különböző értékkel (legalább 2) összehasonlított, nem számláló változó
export function pickVar(scans) {
  const all = new Map(), cnt = new Set(scans.flatMap(s => [...s.counters]));
  for (const s of scans) for (const [n, v] of s.eq) if (!cnt.has(n)) { if (!all.has(n)) all.set(n, new Set()); v.forEach(x => all.get(n).add(x)); }
  const b = [...all].sort((a, c) => c[1].size - a[1].size)[0];
  return b && b[1].size > 1 ? { n: b[0], values: [...b[1]].sort((x, y) => x - y) } : null;
}

// chans: { L|R: { text, subs: Map, opts } }; over: { L|R: {szám: érték} }
export function runProbe(chans, over = {}, o = { strict: true }) {
  const res = {};
  for (const s of Object.keys(chans)) { const c = chans[s]; res[s] = interpret(c.text, { ...c.opts, resolveSub: n => c.subs.get(n) || null, vars: { ...(c.opts.vars || {}), ...(over[s] || {}) } }); }
  return { res, tl: buildTimeline(res, o) };
}

// Egy futás értékelése -> { level: 'ok'|'warn'|'bad', kind }
export function judge(tl) {
  const S = tl.stop, two = tl.sides.length > 1;
  if (!S) return { level: 'ok', kind: 'none' };
  const al = Object.keys(S.alarms), hd = Object.keys(S.held);
  if (!al.length) return { level: 'warn', kind: 'locked' };                     // eltérő kódnál ragadt, az üzenetig el sem jut
  if (!two) return { level: 'ok', kind: 'alarm' };
  const cut = tl.sides.filter(s => S.after[s].cut > 0.01);
  if (cut.length) return { level: 'bad', kind: 'cutting', side: cut[0] };      // a másik közben forgácsol
  if (tl.sides.some(s => S.after[s].end)) return { level: 'bad', kind: 'runs' };   // a másik végigfut: új darabot kezdene
  return { level: 'ok', kind: al.length === 2 ? 'both' : 'waits', side: hd[0] };
}

export const condText = t => `#${t.n} ${SIGN[t.op]} ${t.value}`;

// Teljes próba egy típusra. pick: { n, v } | null
export function checkStops(chans, pick = null) {
  const sides = Object.keys(chans), scans = {}, base = {};
  for (const s of sides) scans[s] = scanStops(chans[s].text, chans[s].subs);
  // tiszta kezdés: a riasztást kiváltó számlálók nulláról, hogy egymást ne zavarják
  for (const s of sides) {
    base[s] = pick ? { [pick.n]: pick.v } : {};
    for (const t of scans[s].triggers) if (scans[s].counters.has(t.n)) base[s][t.n] = 0;
  }
  const plain = runProbe(chans, base), missing = {};
  for (const s of sides) missing[s] = plain.res[s].subsMissing;
  const cases = [], never = [], notes = [], hit = {};
  for (const s of sides) {
    hit[s] = [];
    const c = chans[s], start = { ...(c.opts.vars || {}), ...base[s] }, get = { get: n => start[n] ?? null };
    const go = vars => interpret(c.text, { ...c.opts, resolveSub: n => c.subs.get(n) || null, vars });
    for (const t0 of scans[s].triggers) {
      let v; try { v = evalExpr(t0.rhs, get); } catch { v = null; }
      if (v == null || (pick && t0.n === pick.n && !scans[s].counters.has(t0.n))) continue;
      const t = { ...t0, side: s, value: v }, cnt = scans[s].counters.has(t.n);
      let found = null;
      for (const x of [v - 1, v, v + 1, v - 2]) {
        const r = go({ ...start, [t.n]: x });
        if (r.alarm && r.alarm.line === t.alarmLine && r.alarm.prog === t.prog && r.trace.some(e => e.cond && e.line === t.line && e.prog === t.prog)) { found = { x, r }; break; }
      }
      if (!found) { never.push(t); continue; }
      t.start = found.x; t.counter = cnt; hit[s].push(t);
      // újraindítás a riasztás után, a megmaradt értékekkel: ugyanaz a riasztás nem jöhet azonnal megint
      if (cnt) { const r2 = go({ ...(c.opts.vars || {}), ...found.r.endVars }); if (r2.alarm && r2.alarm.line === t.alarmLine && r2.alarm.prog === t.prog) t.stuck = true; }
    }
    // számolja, de nem vizsgálja / vizsgálja, de nem számolja – ennél a típusnál
    const tr = plain.res[s].trace, trig = scans[s].triggers;
    const touched = tr.some(e => (e.assigns || []).some(a => trig.some(t => t.n === a.n)) || (e.cond != null && trig.some(t => scans[s].counters.has(t.n) && t.line === e.line && t.prog === e.prog)));
    if (touched && !plain.res[s].alarm) {
      for (const n of new Set(trig.filter(t => scans[s].counters.has(t.n)).map(t => t.n))) {
        const inc = tr.some(e => (e.assigns || []).some(a => a.n === n)), seen = tr.some(e => e.cond != null && trig.some(t => t.n === n && t.line === e.line && t.prog === e.prog));
        if (inc && !seen) notes.push({ side: s, n, kind: 'unchecked' }); else if (!inc && seen) notes.push({ side: s, n, kind: 'uncounted' });
      }
    }
  }
  const add = ts => {
    const over = {}; for (const s of sides) over[s] = { ...base[s] };
    for (const t of ts) over[t.side][t.n] = t.start;
    const { tl } = runProbe(chans, over), c = { ts, over, tl, ...judge(tl), stuck: ts.length === 1 && !!ts[0].stuck };
    // eltérő kódnál: mi lenne, ha a vezérlő mégis átengedné
    if (c.kind === 'locked') { const j = runProbe(chans, over, { strict: true, loose: true }).tl; const q = judge(j); if (q.kind === 'cutting') c.pass = { side: q.side, cut: j.stop.after[q.side].cut, tool: j.stop.after[q.side].tool }; }
    cases.push(c);
  };
  for (const s of sides) for (const t of hit[s]) add([t]);
  if (sides.length === 2) for (const a of hit.L) for (const b of hit.R) add([a, b]);
  const rank = c => (c.level === 'bad' ? 2 : c.stuck || c.level === 'warn' ? 1 : 0);
  const level = Math.max(0, ...cases.map(rank), notes.length ? 1 : 0);
  return { cases, never: never.filter((t, i) => never.findIndex(q => q.side === t.side && q.n === t.n && q.op === t.op && q.value === t.value) === i && !cases.some(c => c.ts.some(q => q.side === t.side && q.n === t.n && q.value === t.value))), notes, missing, reached: !!cases.length || notes.length > 0, base, plain: { alarm: sides.some(s => plain.res[s].alarm), stop: plain.tl.stop, tl: plain.tl, over: base }, level: ['ok', 'warn', 'bad'][plain.tl.stop ? 2 : level] };
}

const NM = { L: 'bal', R: 'jobb' };
const cap = t => t[0].toUpperCase() + t.slice(1);
const oldal = s => `${NM[s]} oldal`;
const toolTxt = t => (t ? `, ${t.replace(/^T(\d{1,2})(\d{2})$/, 'T$1')}` : '');
const secs = x => (x < 60 ? `${x.toFixed(x < 10 ? 1 : 0)} mp` : `${Math.floor(x / 60)} p ${Math.round(x % 60)} mp`);
const at = h => `M${h.code} (${h.prog ? 'O' + String(h.prog).padStart(4, '0') + ' ' : ''}${h.line + 1}. sor)`;

// A megállás mondatokban, oldalanként -> [{ s, bad, text }]
export function describeStop(tl) {
  const S = tl.stop, two = tl.sides.length > 1; if (!S) return [];
  const any = Object.keys(S.alarms).length > 0;
  const out = tl.sides.map(s => {
    const a = S.alarms[s], h = S.held[s], f = S.after[s], who = two ? cap(oldal(s)) : 'A gép';
    if (a) return { s, stop: true, text: `${who} kiáll: ${a.msg || `#3000=${a.code}`}` };
    const cut = any && f.cut > 0.01 ? ` előtte még ${secs(f.cut)} forgácsol${toolTxt(f.tool)}` : '';
    if (h) return { s, bad: !!cut, text: `${who} az ${at(h)} szinkronnál vár${cut ? ',' + cut : ''}` };
    return { s, bad: true, text: `${who} nem áll meg, a program végéig fut${cut ? ',' + cut.replace(' előtte még', ' közben') : ''}` };
  });
  if (!any) out.push({ s: null, bad: true, text: Object.keys(S.held).length > 1 ? 'Eltérő szinkronkód: egyik oldal sem tud továbbmenni' : 'Ennek a szinkronkódnak nincs párja a másik oldalon' });
  return out;
}
// Egy próba eredménye egy mondatban
export function caseText(c) {
  const S = c.tl.stop, h = S && S.held;
  if (c.kind === 'locked') {
    const L = Object.entries(h).map(([s, x]) => `${oldal(s)} ${at(x)}`).join(', ');
    return `Eltérő szinkronkódnál állnak meg: ${L}. A hibaüzenetig így nem jut el.${c.pass ? ` Ha a vezérlő mégis átengedné, a ${oldal(c.pass.side)} tovább dolgozna: ${secs(c.pass.cut)} forgácsolás${toolTxt(c.pass.tool)}.` : ''}`;
  }
  if (c.kind === 'alarm') return 'A gép kiáll az üzenettel.';
  if (c.kind === 'both') return 'Mindkét oldal kiáll az üzenettel.';
  const al = Object.keys(S.alarms)[0];
  if (c.kind === 'waits') return `A ${oldal(al)} kiáll az üzenettel, a ${oldal(c.side)} az ${at(h[c.side])} szinkronnál vár, nem forgácsol.`;
  if (c.kind === 'cutting') return `A ${oldal(al)} kiáll, de a ${oldal(c.side)} tovább dolgozik: ${secs(S.after[c.side].cut)} forgácsolás${toolTxt(S.after[c.side].tool)}${h[c.side] ? `, csak az ${at(h[c.side])} szinkronnál áll meg` : ', és a program végéig fut'}.`;
  if (c.kind === 'runs') return `A ${oldal(al)} kiáll, de a másik oldal megállás nélkül a program végére ér.`;
  return '';
}
