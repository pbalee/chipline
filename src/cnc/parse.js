// Egy NC program sorainak feldolgozása mondatokká
import { parseExpr, ExprError } from './expr.js';
import { isSinumerik, translateSinumerik, SUB_SEP } from './sinumerik.js';

// Egy sor -> { n, comment, words:[{a, e}], stmt, blockDelete, error, empty }
// e: kifejezés-AST (szám esetén {num})
export function parseLine(raw) {
  const out = { n: null, comment: null, words: [], stmt: null, blockDelete: false, error: null, empty: false, prog: null, percent: false };
  let s = raw.replace(/\r/g, '');
  // megjegyzések kigyűjtése
  const comments = [];
  // megjegyzések (zárójelben, egymásba ágyazva is: "(KES ( R0.8))")
  if (s.indexOf('(') >= 0) {
    let o = '', depth = 0, cur = '';
    for (const ch of s) {
      if (ch === '(') { if (depth) cur += ch; depth++; continue; }
      if (ch === ')' && depth) { depth--; if (depth) cur += ch; else { comments.push(cur.trim()); cur = ''; o += ' '; } continue; }
      if (depth) cur += ch; else o += ch;
    }
    if (depth) comments.push(cur.trim());
    s = o;
  }
  // Mazak EIA programnév: <O0071.G> vagy <NEV>
  const pn = /^\s*<([^>]*)>/.exec(s);
  if (pn) { out.progName = pn[1]; const d = /O?(\d+)/i.exec(pn[1]); out.prog = d ? parseInt(d[1], 10) : 0; s = s.slice(pn[0].length); }
  // Mazak: alprogram hívása névvel – M98<O77>, M98 <ALPROG>
  const cn = /<\s*([^<>]*?)\s*>/.exec(s);
  if (cn) { out.callName = cn[1].toUpperCase(); s = s.slice(0, cn.index) + ' ' + s.slice(cn.index + cn[0].length); }
  const semi = s.indexOf(';');
  if (semi >= 0) { const c = s.slice(semi + 1).trim(); if (c) comments.push(c); s = s.slice(0, semi); }
  if (comments.length) out.comment = comments.join(' ');
  // cím (betű) nélküli szám, pl. „G03 X63.75 Z-15.235 133.75 K-29.765” – a szóközök nélkül az előző címhez ragadna
  if (!/[\[=#]/.test(s)) {
    const lone = /(?:^|\s)([-+]?(?:\d+\.?\d*|\.\d+))(?=\s|$)/.exec(s.replace(/^\s*[O:]?\d+/i, ''));
    if (lone) {
      const n = lone[1], hint = /^1\d/.test(n) ? ` (talán I${n.slice(1)}? – az „I” betű könnyen „1”-nek látszik)` : '';
      out.error = `Cím nélküli szám: „${n}” – hiányzik előle a betű (pl. I, J, K, R)${hint}. A sor kimarad.`;
      return out;
    }
  }
  s = s.toUpperCase().replace(/[\s\t]+/g, '');
  if (s.startsWith('%')) { out.percent = true; out.empty = true; return out; }
  if (s.startsWith('/')) { out.blockDelete = true; s = s.slice(1); }
  if (!s) { if (!pn) out.empty = true; return out; }
  // Programszám O1234 vagy :1234
  let m = /^[O:](\d+)/.exec(s);
  if (m) { out.prog = parseInt(m[1], 10); s = s.slice(m[0].length); if (!s) return out; }
  if (pn && !s) return out;
  m = /^N(\d+)/.exec(s);
  if (m) { out.n = parseInt(m[1], 10); s = s.slice(m[0].length); }
  try {
    parseBody(s, out);
  } catch (err) {
    out.error = err instanceof ExprError ? err.message : String(err.message || err);
  }
  return out;
}

// Zárójel-párosítás: a megadott pozíción kezdődő [ ... ] vége
function matchBracket(s, i) {
  let d = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === '[') d++;
    else if (s[j] === ']') { d--; if (d === 0) return j; }
  }
  throw new ExprError('Hiányzó ]');
}

function parseBody(s, out) {
  if (!s) return;
  // Makró utasítások
  let m;
  if (s.startsWith('IF[')) {
    const end = matchBracket(s, 2);
    const cond = parseExpr(s.slice(3, end));
    const rest = s.slice(end + 1);
    if (rest.startsWith('GOTO')) {
      out.stmt = { type: 'if-goto', cond, target: parseExpr(rest.slice(4)) };
    } else if (rest.startsWith('THEN')) {
      const sub = { words: [] };
      parseBody(rest.slice(4), sub);
      out.stmt = { type: 'if-then', cond, then: sub.stmt, words: sub.words };
    } else throw new ExprError('IF után GOTO vagy THEN kell');
    return;
  }
  if (s.startsWith('WHILE[')) {
    const end = matchBracket(s, 5);
    const cond = parseExpr(s.slice(6, end));
    m = /^DO(\d+)$/.exec(s.slice(end + 1));
    if (!m) throw new ExprError('WHILE után DOn kell');
    out.stmt = { type: 'while', cond, id: parseInt(m[1], 10) };
    return;
  }
  if ((m = /^END(\d+)$/.exec(s))) { out.stmt = { type: 'end', id: parseInt(m[1], 10) }; return; }
  if ((m = /^DO(\d+)$/.exec(s))) { out.stmt = { type: 'do', id: parseInt(m[1], 10) }; return; }
  if (s.startsWith('GOTO')) { out.stmt = { type: 'goto', target: parseExpr(s.slice(4)) }; return; }
  // Értékadás: #100=..., #[#1+2]=...
  if (s[0] === '#') {
    let i = 1, target;
    if (s[1] === '[') { const e = matchBracket(s, 1); target = parseExpr(s.slice(2, e)); i = e + 1; }
    else { m = /^\d+/.exec(s.slice(1)); if (!m) throw new ExprError('Hibás változó'); target = { num: parseInt(m[0], 10) }; i = 1 + m[0].length; }
    if (s[i] !== '=') throw new ExprError('Értékadásnál = kell');
    out.stmt = { type: 'assign', target, value: parseExpr(s.slice(i + 1)) };
    return;
  }
  // Címszavak
  let i = 0;
  while (i < s.length) {
    const a = s[i];
    if (!/[A-Z]/.test(a)) throw new ExprError('Váratlan karakter: ' + a);
    i++;
    let e;
    if (s[i] === '[' || ((s[i] === '-' || s[i] === '+') && s[i + 1] === '[')) {
      // Z[#1+2], Z-[#110+2] (előjeles zárójeles kifejezés – Fanuc / Mazak makró)
      const neg = s[i] === '-'; if (s[i] !== '[') i++;
      const end = matchBracket(s, i);
      e = parseExpr(s.slice(i + 1, end)); i = end + 1;
      if (neg) e = { op: 'neg', a: e };
    } else if (s[i] === '#' || (s[i] === '-' && s[i + 1] === '#')) {
      const neg = s[i] === '-'; if (neg) i++;
      i++;
      let ve;
      if (s[i] === '[') { const end = matchBracket(s, i); ve = parseExpr(s.slice(i + 1, end)); i = end + 1; }
      else { m = /^\d+/.exec(s.slice(i)); if (!m) throw new ExprError('Hibás változó'); ve = { num: parseInt(m[0], 10) }; i += m[0].length; }
      e = { v: ve };
      if (neg) e = { op: 'neg', a: e };
    } else {
      m = /^[+-]?(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
      if (!m) {
        // Mazak: referenciapontra / gépkoordinátára állásnál a tengely értéke elhagyható – „G91G28XY”, „G53G90AC”
        if (/[XYZABCUVW]/.test(a) && /G0*(?:28|29|30|53)(?![\d.])/.test(s)) { out.words.push({ a, e: { num: 0, raw: '0' } }); continue; }
        // címszó érték nélkül (pl. "G" egyedül) – hibának jelöljük
        throw new ExprError('Hiányzó érték: ' + a);
      }
      e = { num: parseFloat(m[0]), raw: m[0] };
      i += m[0].length;
    }
    out.words.push({ a, e });
  }
}

// Teljes program -> sorok tömbje
export function parseProgram(text) {
  const lines = text.split('\n');
  // Siemens Sinumerik program: soronként a saját belső alakra fordítjuk (a sorszámok nem változnak)
  if (isSinumerik(text)) {
    const tr = translateSinumerik(text);
    const tl = tr.text.split('\n');
    const out = [];
    tl.forEach((t, idx) => {
      const parts = t.split(SUB_SEP);
      parts.forEach((part, j) => {
        const p = parseLine(part);
        p.line = idx; p.raw = lines[idx]; p.sub = j; p.dialect = 'sinumerik';
        if (j === 0 && tr.notes.has(idx)) p.dialectWarn = tr.notes.get(idx);
        // több mondatból álló sor: csak az első számít külön sornak a megjelenítésben
        if (j > 0 && p.empty) return;
        out.push(p);
      });
    });
    out.dialect = 'sinumerik';
    return out;
  }
  return lines.map((raw, idx) => {
    const p = parseLine(raw);
    p.line = idx;
    p.raw = raw;
    return p;
  });
}
