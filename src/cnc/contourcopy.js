// Kontúr másolása: a kijelölt mondatok eltolt példányai az eredeti után vagy elé, az eredeti megtartásával.
// Minden másolat elé kiállás és ráállás kerül (kiálló tengely, másik tengely(ek), kezdőpont); a másolatokból az N számok,
// a szinkron- és programvezérlő M kódok kimaradnak, a mozgás G kódja és az előtolás kiírva szerepel.
import { wordsOf, fmtLike } from './contouroff.js';

const strip = s => s.replace(/\([^)]*\)/g, '').replace(/;.*$/, '').replace(/\(.*$/, '');
const num = v => fmtLike(v, '.');
const isNum = s => /^[+-]?(\d+\.?\d*|\.\d+)$/.test(s);
const shift = (val, d) => {
  if (isNum(val)) return fmtLike(parseFloat(val) + d, val);
  const t = (d < 0 ? '-' : '+') + num(Math.abs(d)).replace(/\.$/, '');
  return val.startsWith('[') && val.endsWith(']') ? `[${val.slice(1, -1)}${t}]` : `[${val}${t}]`;
};
const G = w => w.val.replace(/^0+(?=\d)/, '');

/**
 * o: { a, b (0-alapú sorok), d: {X,Y,Z}, n: darab, before: bool, mill: bool,
 *      start, end: kezdő- és végpont tengelyenként, first: az első mozgó mondat végpontja,
 *      motion: az első mondat mozgása (0–3), F: ott érvényes előtolás, rapidIn: gyorsjárat vitt a kezdőpontra,
 *      exit: a kiállás tengelye, safe: a kiállás értéke, next: a kontúr utáni első mozgás típusa }
 * -> { error } | { insertAt (e sor elé), lines, fix: {line, new} | null, warnings }
 */
export function copyContour(text, o) {
  const L = text.split(/\r?\n/), axes = o.mill ? ['X', 'Y', 'Z'] : ['X', 'Z'], warnings = [], d = o.d || {};
  if (!axes.some(x => Math.abs(d[x] || 0) > 1e-9)) return { error: 'Add meg, mennyivel kerüljön arrébb a másolat.' };
  if (!o.start || !o.end) return { error: 'Az első sorban nincs lefutó mozgás. Válassz mozgó mondatot kezdetnek.' };
  // a tartomány előtti módok: G91, sugárkorrekció
  let g91 = false, comp = false;
  for (let i = 0; i < o.a; i++) for (const w of wordsOf(L[i])) if (w.a === 'G') { const g = G(w); if (o.mill && g === '91') g91 = true; if (o.mill && g === '90') g91 = false; if (g === '41' || g === '42') comp = true; if (g === '40') comp = false; }
  if (g91) return { error: 'A kontúr növekményes (G91) módban van, ezt nem tudom biztonságosan másolni.' };
  const items = [], dropped = new Set();   // { code, ws, axis }
  for (let i = o.a; i <= o.b; i++) {
    let code = strip(L[i]).trim(); if (!code || code === '%') continue;
    const at = t => ({ error: `${i + 1}. sor: ${t}, ezért ez a tartomány nem másolható.` });
    if (/[#=]\s*\d*\s*=|^\s*(N\d+\s*)?#|GOTO|WHILE|\bIF\b|IF\s*\[|\bDO\d|\bEND\d/i.test(code)) return at('makró utasítás van benne');
    let ws = wordsOf(code); const bad = [];
    for (const w of ws) {
      if (w.a === 'O') return at('új program kezdődik');
      if (w.a === 'T') return at('szerszámváltás van benne');
      if (w.a === 'G') {
        const g = G(w), k = g.split('.')[0];
        if (o.mill && g === '91') return at('növekményes (G91) mondat');
        if (['41', '42', '40'].includes(g)) comp = true;
        if (/^(10|11|28|29|30|50|52|53|65|66|67|68|69|92)$/.test(k) || /^5[4-9]$/.test(k) || (o.mill ? /^(7[346]|8[1-9])$/ : /^(7[0-6]|90|94)$/).test(k)) return at(`G${g} van benne`);
      }
      if (w.a === 'M') { const m = parseInt(w.val, 10); if ([98, 99, 198].includes(m)) return at('alprogram hívása vagy vége'); if ([0, 1, 2, 30].includes(m) || m >= 500) { bad.push(w); dropped.add('M' + m); } }
      if (w.a === 'N') bad.push(w);
    }
    const axis = ws.some(w => axes.includes(w.a) || (!o.mill && (w.a === 'U' || w.a === 'W')));
    if (!axis) for (const w of ws) if (w.a === 'M' && !bad.includes(w)) { bad.push(w); dropped.add('M' + parseInt(w.val, 10)); }
    for (const w of bad.sort((x, y) => y.i - x.i)) code = code.slice(0, w.i) + code.slice(w.v1);
    code = code.replace(/^\s*\/\s*/, '').trim(); if (!code) continue;
    items.push({ code, axis });
  }
  const fi = items.findIndex(q => q.axis); if (fi < 0) return { error: 'A kijelölt sorokban nincs mozgás.' };
  if (dropped.size) warnings.push(`A másolatokból kimaradt: ${[...dropped].join(', ')}.`);
  if (comp) warnings.push('Sugárkorrekció (G41 / G42) van a környéken. A közbeiktatott gyorsjáratok miatt ellenőrizd a ráállást.');

  const E = o.exit || (o.mill ? 'Z' : 'X'), rest = axes.filter(x => x !== E), n = Math.max(1, Math.min(50, Math.round(o.n || 1)));
  const at = (P, k) => Object.fromEntries(axes.map(x => [x, P[x] + (d[x] || 0) * k]));
  // kiállás és ráállás a k. példány elejére; ha a kontúr gyorsjárattal kezdődik, az maga megy a kezdőpontra
  const link = k => {
    const P = at(o.motion === 0 ? o.first : o.start, k), out = [`G0${E}${num(o.safe)}`, rest.map(x => x + num(P[x])).join('')];
    if (o.motion !== 0) out.push(o.rapidIn ? `${E}${num(P[E])}` : `G1${E}${num(P[E])}${o.F ? 'F' + num(o.F) : ''}`);
    return out;
  };
  const explicit = code => {   // az első mozgó mondat önmagában is érvényes: G és F kiírva
    const ws = wordsOf(code); let c = code;
    const hasG = ws.some(w => w.a === 'G' && ['0', '1', '2', '3'].includes(G(w)));
    if (!hasG) { const nw = ws.find(w => w.a === 'N'), p = nw ? nw.v1 : /^\s*\/?\s*/.exec(c)[0].length; c = c.slice(0, p) + 'G' + o.motion + c.slice(p); }
    if (o.F && o.motion !== 0 && !ws.some(w => w.a === 'F')) { const w2 = wordsOf(c), p = w2[w2.length - 1].v1; c = c.slice(0, p) + 'F' + num(o.F) + c.slice(p); }
    return c;
  };
  const feedAt = o.motion === 0 && o.F ? items.findIndex(q => q.axis && wordsOf(q.code).some(w => w.a === 'G' && ['1', '2', '3'].includes(G(w)))) : -1;
  const copy = k => items.map((q, i) => {
    let c = i === fi ? explicit(q.code) : q.code;
    if (i === feedAt && !wordsOf(c).some(w => w.a === 'F')) c += 'F' + num(o.F);
    for (const w of wordsOf(c).filter(w => axes.includes(w.a)).reverse()) if (d[w.a]) c = c.slice(0, w.v0) + shift(w.val, d[w.a] * k) + c.slice(w.v1);
    return c;
  });
  const head = k => `(MASOLAT ${k}: ${axes.filter(x => d[x]).map(x => x + (d[x] > 0 ? '+' : '') + num(d[x] * k)).join(' ')})`;
  const lines = [], order = Array.from({ length: n }, (_, i) => (o.before ? n - i : i + 1));
  for (const k of order) lines.push(head(k), ...link(k), ...copy(k));
  let fix = null;
  if (o.before) {
    lines.push('(EREDETI)', ...link(0));
    let i = o.a; while (i <= o.b && !wordsOf(strip(L[i])).some(w => axes.includes(w.a) || (!o.mill && (w.a === 'U' || w.a === 'W')))) i++;
    const nw = explicit(L[i]); if (nw !== L[i]) fix = { line: i, new: nw };
  } else if (o.next && o.next !== 'rapid' && o.next !== 'ref') warnings.push('A kontúr után előtolásos mozgás jön, és az most az utolsó másolat végéről indul. Válassz kiállással végződő tartományt, vagy tedd a másolatokat az eredeti elé.');
  return { insertAt: o.before ? o.a : o.b + 1, lines, fix, warnings };
}

// Ajánlott kiállás: a kontúr és minden másolat fölé (külső), illetve alá (furat) 2 mm-rel
export function safeValue(pts, d, n, axis, inner, mill) {
  const v = pts.flatMap(p => [p, p + (d || 0) * n]);
  return Math.round((inner ? Math.min(...v) - 2 : Math.max(...v) + (mill ? 5 : 2)) * 1000) / 1000;
}
