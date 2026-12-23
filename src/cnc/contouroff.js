// Kontúr eltolás: egy mondattartomány végpontjainak eltolása X / Y / Z irányban (pl. ráhagyáshoz).
// A tartomány első mondatának VÉGPONTJÁTÓL az utolsó mondat végpontjáig minden pont ugyanannyival mozdul,
// így a közbülső ívek (I/J/K, R) változatlanul érvényesek. A tartomány előtti és utáni átmenet igazodik:
//  - abszolút koordináta (X, Z …): érték + eltolás; képletnél X[… + d]
//  - növekményes (esztergán U / W, marón G91): csak a belépő mondat kapja meg az eltolást, a kilépő a negatívját
//  - ha egy mondat nem írja az adott tengelyt, de a pozíciója változik: a program beírja (abszolút értékkel,
//    ha az előző érték ismert, egyébként esztergán U / W növekménnyel)
// Esztergán az X és az U átmérőben értendő (mint a programban).

const LATHE = { axes: ['X', 'Z'], inc: { X: 'U', Z: 'W' } };
const MILL = { axes: ['X', 'Y', 'Z'], inc: {} };

// a sor kódrészei (zárójeles megjegyzések kívül)
function codeRanges(line) {
  const out = []; let i = 0, start = 0, depth = 0;
  for (; i < line.length; i++) {
    const c = line[i];
    if (c === ';' && depth === 0) { out.push([start, i]); return { ranges: out, end: i }; }
    if (c === '(') { if (depth === 0) out.push([start, i]); depth++; }
    else if (c === ')' && depth > 0) { depth--; if (depth === 0) start = i + 1; }
  }
  if (depth === 0) out.push([start, line.length]);
  return { ranges: out, end: line.length };
}
const isL = c => c >= 'A' && c <= 'Z' || c >= 'a' && c <= 'z';
// érték a pozíciótól: szám, #n, [kifejezés], -#n, -[ ]
function readValue(s, i) {
  let j = i; while (s[j] === ' ') j++;
  const v0 = j;
  if (s[j] === '+' || s[j] === '-') j++;
  while (s[j] === ' ') j++;
  if (s[j] === '[') { let d = 0; for (; j < s.length; j++) { if (s[j] === '[') d++; else if (s[j] === ']' && --d === 0) { j++; break; } } return { v0, v1: j, str: s.slice(v0, j) }; }
  if (s[j] === '#') {
    j++;
    if (s[j] === '[') { const r = readValue(s, j); return r ? { v0, v1: r.v1, str: s.slice(v0, r.v1) } : null; }
    while (/\d/.test(s[j] || '')) j++;
    return { v0, v1: j, str: s.slice(v0, j) };
  }
  const m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(j));
  if (!m) return null;
  j += m[0].length;
  return { v0, v1: j, str: s.slice(v0, j) };
}
// címszavak helye a sorban (csak kódban, egybetűs cím, utána érték)
export function wordsOf(line) {
  const { ranges } = codeRanges(line);
  const out = [];
  for (const [a, b] of ranges) {
    const s = line.slice(0, b);
    for (let i = a; i < b; i++) {
      const c = s[i];
      if (!isL(c)) continue;
      if (isL(s[i - 1] || '') || isL(s[i + 1] || '')) { while (isL(s[i + 1] || '')) i++; continue; }   // kulcsszó (GOTO, IF …)
      const v = readValue(s, i + 1);
      if (!v) continue;
      out.push({ a: c.toUpperCase(), i, v0: v.v0, v1: v.v1, val: v.str.replace(/\s+/g, '') });
      i = v.v1 - 1;
    }
  }
  return out;
}
const numOf = (str) => /^[+-]?(\d+\.?\d*|\.\d+)$/.test(str) ? parseFloat(str) : null;
export function fmtLike(v, orig) {
  const r = Math.round(v * 10000) / 10000;
  let s = String(Math.abs(r) < 1e-9 ? 0 : r);
  if (s.includes('e')) s = r.toFixed(4);
  const hadPoint = orig == null || orig.includes('.') || Math.abs(parseFloat(orig) || 0) < 1e-12;   // pont nélküli egész csak, ha az eredeti is az volt
  if (!s.includes('.') && hadPoint) s += '.';
  return s;
}
const addTo = (str, d) => {
  const n = numOf(str);
  if (n != null) return fmtLike(n + d, str);
  const ds = (d < 0 ? '-' : '+') + fmtLike(Math.abs(d), '.').replace(/\.$/, '');
  if (str.startsWith('[') && str.endsWith(']')) return '[' + str.slice(1, -1) + ds + ']';
  return '[' + str + ds + ']';
};

// mozgó mondat-e (nem beállító, nem ciklus-definíció)
const NOMOVE_LATHE = /^(4|10|11|28|30|50|52|53|65|66|67|70|71|72|73|74|75|76|92|04)$/;
const NOMOVE_MILL = /^(4|04|10|11|28|29|30|52|53|65|66|67|92)$/;
const DRILL_MILL = /^(73|74|76|8[1-9])$/;

/**
 * text: a program; opt: { from, to (0-alapú sorindex, mindkettő benne van), d: {X, Y, Z}, mill: bool }
 * vissza: { text, changes: [{ line, old, new }], warnings: [] }
 */
export function offsetContour(text, { from, to, d = {}, mill = false } = {}) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const cfg = mill ? MILL : LATHE;
  const axes = cfg.axes.filter(a => d[a] && Math.abs(d[a]) > 1e-9);
  const warnings = [];
  if (from > to) [from, to] = [to, from];
  from = Math.max(0, from); to = Math.min(lines.length - 1, to);
  if (!axes.length) return { text, changes: [], warnings: ['Nincs megadva eltolás.'] };

  let g91 = false, motion = 1;
  const last = {};          // tengely -> az utolsó ismert abszolút érték (szövegként), ha egyszerű szám
  const shifted = {};       // tengely -> a mostani pozíció már el van-e tolva
  const pendingExit = {};   // tengely -> a tartomány után még igazítani kell
  const out = lines.slice();
  const changes = [];
  let arcWarnIn = false, arcWarnOut = false;
  const warnedFlow = new Set();

  for (let li = 0; li < lines.length; li++) {
    const raw = lines[li];
    const inRange = li >= from && li <= to;
    const after = li > to;
    if (after && !axes.some(a => pendingExit[a])) break;
    const ws = wordsOf(raw);
    const code = codeRanges(raw).ranges.map(([a, b]) => raw.slice(a, b)).join(' ').toUpperCase();
    if (inRange) {
      if (/GOTO|WHILE|\bIF\b/.test(code) && !warnedFlow.has('jump')) { warnings.push(`${li + 1}. sor: ugrás / ciklus van a tartományban – ellenőrizd az eredményt.`); warnedFlow.add('jump'); }
      if (/M98|M198|G65|G66/.test(code) && !warnedFlow.has('call')) { warnings.push(`${li + 1}. sor: alprogram-hívás van a tartományban – az alprogram pontjai nem tolódnak el.`); warnedFlow.add('call'); }
    }
    if (/^\s*#|=/.test(code) && !ws.some(w => w.a === 'G')) { continue; }   // értékadás, feltétel
    const gs = ws.filter(w => w.a === 'G').map(w => w.val.replace(/^0+(?=\d)/, ''));
    let skip = false, drill = false;
    for (const g of gs) {
      const gi = g.split('.')[0];
      if (mill && g === '90') g91 = false;
      if (mill && g === '91') g91 = true;
      if (['0', '1', '2', '3', '00', '01', '02', '03'].includes(g)) motion = +g;
      if (mill && g === '80') motion = 1;
      if ((mill ? NOMOVE_MILL : NOMOVE_LATHE).test(gi)) skip = true;
      if (mill && DRILL_MILL.test(gi)) { drill = true; motion = 81; }
    }
    if (skip) {
      if (inRange && gs.some(g => /^7[0-6]$/.test(g)) && !mill && !warnedFlow.has('cyc')) {
        warnings.push(`${li + 1}. sor: ciklusmondat (G7x) – maga nem tolódik, csak a hivatkozott kontúrsorok (ha a tartományban vannak).`); warnedFlow.add('cyc');
      }
      continue;
    }
    // van-e mozgás ebben a mondatban
    const hasAxis = ws.some(w => cfg.axes.includes(w.a) || Object.values(cfg.inc).includes(w.a));
    if (!hasAxis) continue;
    if (mill && motion === 81) drill = true;
    if (drill) {
      if (inRange && axes.includes('Z') && !warnedFlow.has('drill')) { warnings.push(`${li + 1}. sor: fúróciklus – csak X / Y tolódik, a Z mélység és az R sík nem.`); warnedFlow.add('drill'); }
    }
    let line = raw;
    const edits = [];   // { v0, v1, str } vagy { ins, str }
    const isArc = motion === 2 || motion === 3;
    for (const a of cfg.axes) {
      const dd = d[a] || 0;
      const wAbs = ws.find(w => w.a === a);
      const incL = cfg.inc[a];
      const wInc = incL ? ws.find(w => w.a === incL) : null;
      const absWord = wAbs && !(mill && g91) ? wAbs : null;
      const incWord = wInc || (wAbs && mill && g91 ? wAbs : null);
      const active = axes.includes(a) && !(drill && a === 'Z');
      if (absWord && numOf(absWord.val) != null) last[a] = absWord.val; else if (absWord || incWord) last[a] = null;
      if (!active) continue;
      if (inRange) {
        if (absWord) edits.push({ v0: absWord.v0, v1: absWord.v1, str: addTo(absWord.val, dd) });
        else if (incWord) { if (!shifted[a]) edits.push({ v0: incWord.v0, v1: incWord.v1, str: addTo(incWord.val, dd) }); }
        else if (!shifted[a]) edits.push({ ins: true, a, dd, known: last[a] });
        if (isArc && !shifted[a]) arcWarnIn = true;
        shifted[a] = true; pendingExit[a] = true;
      } else if (after && pendingExit[a]) {
        if (absWord) { /* abszolút: magától visszaáll */ }
        else if (incWord) edits.push({ v0: incWord.v0, v1: incWord.v1, str: addTo(incWord.val, -dd) });
        else edits.push({ ins: true, a, dd: -dd, known: last[a] != null ? last[a] : null, back: true });
        if (isArc) arcWarnOut = true;
        pendingExit[a] = false; shifted[a] = false;
      }
    }
    if (!edits.length) continue;
    // beszúrások: abszolút értékkel, ha ismert, különben növekménnyel
    const repl = edits.filter(e => !e.ins).sort((x, y) => y.v0 - x.v0);
    for (const e of repl) line = line.slice(0, e.v0) + e.str + line.slice(e.v1);
    const ins = edits.filter(e => e.ins);
    if (ins.length) {
      const parts = [];
      for (const e of ins) {
        if (mill && g91) parts.push(e.a + fmtLike(e.dd, '.'));
        else if (e.known != null) parts.push(e.a + (e.back ? e.known : fmtLike(numOf(e.known) + e.dd, e.known)));
        else if (!mill) parts.push(cfg.inc[e.a] + fmtLike(e.dd, '.'));
        else warnings.push(`${li + 1}. sor: a(z) ${e.a} értéke nem ismert (képlet vagy hívás után) – itt kézzel kell beírni.`);
      }
      if (parts.length) {
        // a mozgás címszavai után, a megjegyzés elé
        const ws2 = wordsOf(line);
        const anchor = ws2.filter(w => /[GXYZUVWABC]/.test(w.a)).pop();
        const at = anchor ? anchor.v1 : codeRanges(line).ranges.slice(-1)[0][1];
        const sp = ws2.length > 1 && !/\S\s+\S/.test(raw.slice(ws2[0].i, ws2[ws2.length - 1].i + 1)) ? '' : ' ';
        line = line.slice(0, at) + sp + parts.join(sp) + line.slice(at);
      }
    }
    if (line !== raw) { out[li] = line; changes.push({ line: li, old: raw, new: line }); }
  }
  if (arcWarnIn) warnings.push(`${from + 1}. sor környéke: a tartomány ívvel kezdődik, és az ív kezdőpontja nem tolódik – az ív hibás lesz. Válassz a kontúr elé eső kezdőpontot.`);
  if (arcWarnOut) warnings.push('A tartomány utáni első mondat ív – a kezdőpontja eltolódik, az ív hibás lehet. Válassz későbbi végpontot.');
  return { text: out.join(eol), changes, warnings };
}
