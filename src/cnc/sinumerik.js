// Siemens Sinumerik nyelv → a program saját (Fanuc / Custom Macro B alapú) belső alakja.
// Soronként fordít: a sorok száma nem változik (a hibák és a kiemelés a helyes sorra mutat);
// ha egy Sinumerik sorból több mondat lesz, azokat SUB_SEP választja el – a parseProgram ugyanahhoz a sorhoz bontja.
//
// Amit ért:
//   ; megjegyzés, MSG("…"), címkék (CIMKE:), GOTOF / GOTOB / GOTO / GOTOC, IF … GOTOF, IF … ELSE … ENDIF,
//   WHILE … ENDWHILE, FOR … TO … ENDFOR, REPEAT … UNTIL, LOOP … ENDLOOP
//   R-paraméterek (R1=…, X=R1+5), DEF REAL / INT nevekkel, cím=kifejezés (X=…, CR=…),
//   AC(…) / IC(…) egy tengelyen, SIN COS TAN ATAN2 SQRT ABS ROUND TRUNC POT LN EXP
//   TRANS / ATRANS (eltolás), ROT / AROT RPL= (forgatás), G500, SUPA, L123 / L123 P3 / NEV (alprogram), M17 / RET
//   CYCLE81, 82, 83, 84, 840, 85, 86, 89 (fúróciklusok), MCALL (modális hívás), G4 F (másodperc), LIMS=
// A TRABS-t (egyes oktató szimulátorok jelölése) a TRANS-szal azonos, abszolút eltolásnak veszi.

export const SUB_SEP = '\u0001';
export const RVAR = 20000;        // R0 → #20000, R1 → #20001 …
export const DEFVAR = 21000;      // DEF REAL / INT nevek: #21000-től

const STRONG = /(^|[\s;])(?:A?TRANS|TRABS|A?ROT\b|RPL=|MCALL|CYCLE\d{2,3}\s*\(|DEF\s+(?:REAL|INT|BOOL)|GOTO[FBC]\b|ENDIF|ENDWHILE|ENDFOR|ENDLOOP|M17\b|SUPA|G500\b|DIAMON|LIMS=|CR=|=\s*(?:AC|IC)\s*\(|%_N_)/i;
const RPARAM = /(^|\s)R\d+\s*=/i;

// Sinumerik program-e? (egyértelmű kulcsszavak alapján; a ; megjegyzés egyedül nem elég)
export function isSinumerik(text) {
  const t = String(text);
  if (STRONG.test(t)) return true;
  // R1=… értékadás több sorban
  return t.split('\n').filter(l => RPARAM.test(l.replace(/;.*/, ''))).length >= 2;
}

const FN = { SIN: 'SIN', COS: 'COS', TAN: 'TAN', ASIN: 'ASIN', ACOS: 'ACOS', ATAN2: 'ATAN2', SQRT: 'SQRT', ABS: 'ABS', ROUND: 'ROUND', TRUNC: 'FIX', LN: 'LN', EXP: 'EXP' };
const IGNORE = /^(?:G6[0-4]\d?|G60|G601|G602|G603|G64|G641|G642|G645|SOFT|BRISK|DRIVE|FFWON|FFWOF|CFC|CFTCP|CFIN|G450|G451|DIAMON|DIAMOF|DIAM90|ORIWKS|ORIMKS|TRAFOOF|CUT2D|CUT2DF|CUT3DC|G40|G17|G18|G19|G90|G91|G94|G95|G96|G97|G70|G71|G700|G710)$/i;

// Kifejezés Sinumerik → Fanuc (zárójel → [ ], összehasonlítás → EQ…, R1 → #20001, nevek → #21xxx)
export function convExpr(src, ctx) {
  const s = String(src).trim();
  let i = 0, out = '';
  const peek = () => s[i];
  const readParen = () => {        // s[i] === '(' → a zárójel tartalma
    let d = 0, j = i;
    for (; j < s.length; j++) { if (s[j] === '(') d++; else if (s[j] === ')') { d--; if (!d) break; } }
    const inner = s.slice(i + 1, j); i = j + 1; return inner;
  };
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9.]/.test(c)) { const m = /^\d*\.?\d+(?:E[-+]?\d+)?|^\d+\.?/i.exec(s.slice(i)); out += m[0]; i += m[0].length; continue; }
    if (c === '(') { out += '[' + convExpr(readParen(), ctx) + ']'; continue; }
    if (c === '=' && s[i + 1] === '=') { out += 'EQ'; i += 2; continue; }
    if (c === '<' && s[i + 1] === '>') { out += 'NE'; i += 2; continue; }
    if (c === '>' && s[i + 1] === '=') { out += 'GE'; i += 2; continue; }
    if (c === '<' && s[i + 1] === '=') { out += 'LE'; i += 2; continue; }
    if (c === '>') { out += 'GT'; i++; continue; }
    if (c === '<') { out += 'LT'; i++; continue; }
    if ('+-*/'.includes(c)) { out += c; i++; continue; }
    if (c === '$') { const m = /^\$[A-Z_0-9]+(\[[^\]]*\])?/i.exec(s.slice(i)); i += m ? m[0].length : 1; out += '0'; ctx.warn(`${m ? m[0] : '$'} rendszerváltozó: 0-nak veszi`); continue; }
    if (c === '"') { const j = s.indexOf('"', i + 1); i = j < 0 ? s.length : j + 1; out += '0'; continue; }
    const m = /^[A-Z_][A-Z_0-9]*/i.exec(s.slice(i));
    if (!m) { i++; continue; }
    const w = m[0].toUpperCase(); i += m[0].length;
    if (/^R\d+$/.test(w)) { out += '#' + (RVAR + +w.slice(1)); continue; }
    if (w === 'AND' || w === 'OR' || w === 'XOR') { out += w; continue; }
    if (w === 'MOD') { out += 'MOD'; continue; }
    if (w === 'DIV') { out += '/'; continue; }
    if (w === 'NOT') { // NOT x → [x EQ 0] (a következő tag)
      const rest = s.slice(i).trim(); let term;
      if (rest[0] === '(') { const save = i; i = s.indexOf('(', save); term = convExpr(readParen(), ctx); }
      else { const t = /^[A-Z_0-9.$#]+/i.exec(rest); i = s.indexOf(rest) + (t ? t[0].length : 0); term = convExpr(t ? t[0] : '0', ctx); }
      out += '[' + term + 'EQ0]'; continue;
    }
    if (w === 'TRUE') { out += '1'; continue; }
    if (w === 'FALSE') { out += '0'; continue; }
    while (peek() === ' ') i++;
    if (peek() === '(') {
      const inner = readParen();
      if (w === 'POT') { const a = convExpr(inner, ctx); out += `[[${a}]*[${a}]]`; continue; }
      if (w === 'MINVAL' || w === 'MAXVAL') { const [a, b] = splitArgs(inner).map(x => convExpr(x, ctx)); out += `[${a}]`; ctx.warn(`${w}: az első értéket veszi`); void b; continue; }
      if (w === 'ATAN2') { const [a, b] = splitArgs(inner).map(x => convExpr(x, ctx)); out += `ATAN[${a}]/[${b}]`; continue; }
      if (FN[w]) { out += FN[w] + '[' + convExpr(inner, ctx) + ']'; continue; }
      ctx.warn(`${w}(…) függvény nem ismert: 0-nak veszi`); out += '0'; continue;
    }
    if (ctx.names.has(w)) { out += '#' + ctx.names.get(w); continue; }
    ctx.warn(`Ismeretlen név a kifejezésben: ${w} (0-nak veszi)`); out += '0';
  }
  return out;
}

function splitArgs(s) {
  const out = []; let d = 0, cur = '';
  for (const ch of String(s)) {
    if (ch === '(' ) d++; else if (ch === ')') d--;
    if (ch === ',' && d === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  out.push(cur.trim()); return out;
}

// tokenek szóköz mentén, a zárójeleken és idézőjeleken belül nem bont
function tokens(s) {
  const out = []; let d = 0, q = false, cur = '';
  for (const ch of s) {
    if (ch === '"') q = !q;
    if (!q) { if (ch === '(') d++; else if (ch === ')') d--; }
    if (/\s/.test(ch) && !d && !q) { if (cur) out.push(cur); cur = ''; } else cur += ch;
  }
  if (cur) out.push(cur);
  // „X =5” / „X= 5” összevonása
  for (let k = 0; k < out.length; k++) {
    if (out[k + 1] === '=' && k + 2 < out.length) { out.splice(k, 3, out[k] + '=' + out[k + 2]); }
    else if (/=$/.test(out[k]) && k + 1 < out.length) { out.splice(k, 2, out[k] + out[k + 1]); }
    else if (out[k + 1] && out[k + 1].startsWith('=') && /^[A-Z_][A-Z_0-9]*$/i.test(out[k])) { out.splice(k, 2, out[k] + out[k + 1]); }
  }
  return out;
}

const AXV = { X: 5001, Y: 5002, Z: 5003, A: 5004, B: 5005, C: 5006 };   // aktuális pozíció (munkadarab)

// A teljes programot fordítja; visszaad: { text, notes: Map(sor → [üzenetek]) }
export function translateSinumerik(text) {
  const lines = String(text).split('\n');
  const notes = new Map();
  const ctx = { names: new Map(), nextName: DEFVAR, warn: null };
  // címkék: név → N szám (90000-től)
  const labels = new Map(); let nextL = 90000;
  const lab = (name) => { const k = String(name).toUpperCase(); if (/^N?\d+$/.test(k)) return +k.replace(/^N/, ''); if (!labels.has(k)) labels.set(k, nextL++); return labels.get(k); };
  // blokkszerkezetek (IF/ELSE/ENDIF, WHILE, FOR, REPEAT, LOOP)
  const stack = []; let doDepth = 0;
  let abs = true;
  // programozható eltolás / forgatás (kifejezés-szövegként, hogy R-paraméterrel is működjön)
  let tr = { X: '0', Y: '0', Z: '0' }, rot = '0';
  let mcall = false;

  const outLines = lines.map((raw, li) => {
    const msgs = [];
    ctx.warn = (m) => msgs.push(m);
    let s = raw.replace(/\r/g, '');
    // program fejléc: %_N_NEV_MPF / %_N_NEV_SPF
    if (/^\s*%_N_/i.test(s)) return '';
    // megjegyzés
    let comment = '';
    const semi = indexOutsideQuotes(s, ';');
    if (semi >= 0) { comment = s.slice(semi + 1).trim(); s = s.slice(0, semi); }
    // MSG("…") → megjegyzés
    s = s.replace(/MSG\s*\(\s*"([^"]*)"\s*\)/gi, (_, m) => { comment = comment ? comment + ' ' + m : m; return ' '; });
    const outs = [];         // a sorból keletkező mondatok
    let pre = '';            // N szám, címke
    // N szám
    let m = /^\s*(\/?)\s*(N\d+)\s*/i.exec(s);
    if (m) { pre = (m[1] || '') + m[2].toUpperCase(); s = s.slice(m[0].length); }
    // címke: NEV:
    m = /^\s*([A-Z_][A-Z_0-9]{1,31})\s*:(?!=)\s*/i.exec(s);
    if (m && !/^(?:[XYZABCIJKUVWFSTDHPQRLMG]\d)/i.test(m[1])) { outs.push('N' + lab(m[1])); s = s.slice(m[0].length); }
    const t = tokens(s.trim());
    const words = [];       // a mondat Fanuc szavai
    const after = [];       // a mondat után jövő mondatok
    let k = 0;
    const kw = (x) => (t[k] || '').toUpperCase() === x;
    while (k < t.length) {
      const tok = t[k], up = tok.toUpperCase();
      // vezérlési szerkezetek
      if (up === 'IF') {
        // IF feltétel GOTOx CIMKE   |   IF feltétel (blokk)
        const gi = t.findIndex((x, j) => j > k && /^GOTO[FBC]?$/i.test(x));
        if (gi > 0) {
          const cond = convExpr(t.slice(k + 1, gi).join(' '), ctx);
          outs.push(`IF[${cond}]GOTO${lab(t[gi + 1] || '')}`); k = gi + 2; continue;
        }
        const cond = convExpr(t.slice(k + 1).join(' '), ctx);
        const fr = { type: 'if', els: nextL++, end: nextL++ };
        stack.push(fr); outs.push(`IF[[${cond}]EQ0]GOTO${fr.els}`); k = t.length; continue;
      }
      if (up === 'ELSE') { const fr = top(stack, 'if'); if (fr) { outs.push(`GOTO${fr.end}`, `N${fr.els}`); fr.hasElse = true; } k++; continue; }
      if (up === 'ENDIF') { const fr = pop(stack, 'if'); if (fr) { if (!fr.hasElse) outs.push(`N${fr.els}`); outs.push(`N${fr.end}`); } k++; continue; }
      if (up === 'WHILE') {
        const cond = convExpr(t.slice(k + 1).join(' '), ctx);
        const d = ++doDepth; stack.push({ type: 'while', d }); outs.push(`WHILE[${cond}]DO${d}`); k = t.length; continue;
      }
      if (up === 'ENDWHILE') { const fr = pop(stack, 'while'); if (fr) { outs.push(`END${fr.d}`); doDepth--; } k++; continue; }
      if (up === 'FOR') {
        // FOR R1=1 TO 10   |   FOR VAR=…
        const rest = t.slice(k + 1).join(' '); const fm = /^(.+?)=(.+?)\bTO\b(.+)$/i.exec(rest);
        if (fm) {
          const v = varRef(fm[1].trim(), ctx), d = ++doDepth;
          stack.push({ type: 'for', d, v });
          outs.push(`${v}=${convExpr(fm[2], ctx)}`, `WHILE[${v}LE${convExpr(fm[3], ctx)}]DO${d}`);
        } else msgs.push('FOR: nem értelmezhető');
        k = t.length; continue;
      }
      if (up === 'ENDFOR') { const fr = pop(stack, 'for'); if (fr) { outs.push(`${fr.v}=${fr.v}+1`, `END${fr.d}`); doDepth--; } k++; continue; }
      if (up === 'REPEAT') { const fr = { type: 'repeat', l: nextL++ }; stack.push(fr); outs.push('N' + fr.l); k++; continue; }
      if (up === 'UNTIL') { const fr = pop(stack, 'repeat'); const cond = convExpr(t.slice(k + 1).join(' '), ctx); if (fr) outs.push(`IF[[${cond}]EQ0]GOTO${fr.l}`); k = t.length; continue; }
      if (up === 'LOOP') { const fr = { type: 'loop', l: nextL++ }; stack.push(fr); outs.push('N' + fr.l); k++; continue; }
      if (up === 'ENDLOOP') { const fr = pop(stack, 'loop'); if (fr) outs.push('GOTO' + fr.l); k++; continue; }
      if (/^GOTO[FBC]?$/.test(up)) { outs.push('GOTO' + lab(t[k + 1] || '')); k += 2; continue; }
      if (up === 'DEF') {
        // DEF REAL A=1, B   (a típus után vesszővel elválasztott nevek)
        const rest = t.slice(k + 2).join(' ');
        for (const part of splitArgs(rest)) {
          const dm = /^([A-Z_][A-Z_0-9]*)(?:\s*\[[^\]]*\])?\s*(?:=\s*(.+))?$/i.exec(part.trim());
          if (!dm) continue;
          const nm = dm[1].toUpperCase(); if (!ctx.names.has(nm)) ctx.names.set(nm, ctx.nextName++);
          outs.push(`#${ctx.names.get(nm)}=${dm[2] != null ? convExpr(dm[2], ctx) : '0'}`);
        }
        k = t.length; continue;
      }
      // programozható eltolás / forgatás
      if (up === 'TRANS' || up === 'ATRANS' || up === 'TRABS' || up === 'ROT' || up === 'AROT') {
        const vals = {}; let j = k + 1;
        for (; j < t.length; j++) {
          const am = /^(X|Y|Z|RPL)\s*=?\s*(.+)$/i.exec(t[j]);
          if (!am) break;
          vals[am[1].toUpperCase()] = convExpr(am[2].replace(/^=/, ''), ctx);
        }
        const isAbs = up !== 'ATRANS' && up !== 'AROT';
        if (up === 'TRANS' || up === 'TRABS' || up === 'ATRANS') {
          if (isAbs) { tr = { X: '0', Y: '0', Z: '0' }; rot = '0'; }
          for (const a of ['X', 'Y', 'Z']) if (vals[a] != null) tr[a] = isAbs ? vals[a] : `${tr[a]}+[${vals[a]}]`;
        } else {
          if (isAbs) { tr = { X: '0', Y: '0', Z: '0' }; rot = vals.RPL ?? '0'; }
          else rot = `${rot}+[${vals.RPL ?? '0'}]`;
          if (vals.X != null || vals.Y != null) msgs.push(`${up} X/Y (tengely körüli forgatás) nem szimulált – csak az RPL (munkasík) forgatás`);
        }
        after.push(`G52X[${tr.X}]Y[${tr.Y}]Z[${tr.Z}]`);
        after.push(rot === '0' ? 'G69' : `G68X0Y0R[${rot}]`);
        k = j; continue;
      }
      if (/^A?(SCALE|MIRROR)$/.test(up)) { msgs.push(`${up} nem szimulált`); k = t.length; continue; }
      // fúróciklusok
      const cm = /^(CYCLE(\d{2,3}))\((.*)\)$/i.exec(tok);
      if (cm || (up === 'MCALL' && t[k + 1])) {
        const isM = up === 'MCALL'; const c = isM ? /^(CYCLE(\d{2,3}))\((.*)\)$/i.exec(t[k + 1] || '') : cm;
        if (!c) { msgs.push('MCALL: ismeretlen hívás'); k = t.length; continue; }
        const g = drillCycle(+c[2], splitArgs(c[3]), ctx, msgs);
        if (g) { words.push(g + (isM ? 'K0' : '')); if (!isM) after.push('G80'); mcall = isM; }
        k = isM ? k + 2 : k + 1; continue;
      }
      if (up === 'MCALL') { words.push('G80'); mcall = false; k++; continue; }
      if (/^CYCLE\d+|^POCKET|^SLOT|^HOLES|^LONGHOLE|^CYCLE/i.test(up)) { msgs.push(`${tok.replace(/\(.*/, '')} ciklus nem szimulált`); k++; continue; }
      // alprogram: L123 [P3]
      let lm = /^L(\d+)$/.exec(up);
      if (lm) { const pm = /^P(\d+)$/i.exec(t[k + 1] || ''); words.push(`M98P${+lm[1]}` + (pm ? `L${pm[1]}` : '')); k += pm ? 2 : 1; continue; }
      if (up === 'M17' || up === 'RET') { words.push('M99'); k++; continue; }
      if (up === 'SUPA') { words.push('G53'); k++; continue; }
      if (up === 'G500') { words.push('G54'); msgs.push('G500: a G54-gyel azonosnak veszi'); k++; continue; }
      if (up === 'G90') abs = true; if (up === 'G91') abs = false;
      // G4 F… (másodperc) → G4 X…
      if (up === 'G4' && /^F/i.test(t[k + 1] || '')) { words.push('G4X' + bracket(convVal(t[k + 1].slice(1).replace(/^=/, ''), ctx))); k += 2; continue; }
      if (up.startsWith('LIMS=')) { after.push('G50S' + bracket(convExpr(tok.slice(5), ctx))); k++; continue; }
      if (IGNORE.test(up)) { if (/^G(17|18|19|90|91|94|95|96|97|70|71|40)$/.test(up)) words.push(up === 'G70' ? 'G20' : up === 'G71' ? 'G21' : up); k++; continue; }
      if (/^CR=/i.test(tok)) { words.push('R' + bracket(convVal(tok.slice(3), ctx))); k++; continue; }
      if (/^T="?/i.test(tok) && tok.includes('"')) { comment = (comment ? comment + ' ' : '') + 'T=' + tok.replace(/^T=|"/gi, ''); k++; continue; }
      // R-paraméter / név értékadás
      const am = /^([A-Z_][A-Z_0-9]*)\s*=(.+)$/i.exec(tok);
      if (am) {
        const nm = am[1].toUpperCase(), val = am[2];
        if (/^R\d+$/.test(nm) || ctx.names.has(nm)) { outs.push(`${varRef(nm, ctx)}=${convExpr(val, ctx)}`); k++; continue; }
        if (/^[A-Z]$/.test(nm) || /^[IJK]$/.test(nm)) {
          // cím = kifejezés, AC() / IC()
          const ai = /^(AC|IC)\s*\((.*)\)$/i.exec(val.trim());
          let e;
          if (ai) {
            const inner = convExpr(ai[2], ctx), mode = ai[1].toUpperCase();
            if (/^[IJK]$/.test(nm)) {
              const ax = { I: 'X', J: 'Y', K: 'Z' }[nm];
              e = mode === 'AC' ? `[${inner}]-#${AXV[ax]}` : inner;
            } else if (AXV[nm]) {
              e = mode === 'IC' ? (abs ? `#${AXV[nm]}+[${inner}]` : inner) : (abs ? inner : `[${inner}]-#${AXV[nm]}`);
            } else e = inner;
          } else e = convExpr(val, ctx);
          words.push(nm + bracket(e)); k++; continue;
        }
        { // elírás? a DEF-ben megadott nevek közül a legközelebbi
          const near = [...ctx.names.keys()].find(n => n.length === nm.length && [...n].filter((ch, q) => ch !== nm[q]).length === 1);
          msgs.push(`${nm}= nincs DEF-fel megadva – kihagyva${near ? ` (elírás? ${near})` : ''}`);
        }
        k++; continue;
      }
      // alprogram névvel: egy szó, ami nem cím
      if (/^[A-Z_][A-Z_0-9]{2,}$/i.test(tok) && !/^[A-Z]\d/i.test(tok) && !/^(?:[A-Z]\d+)+$/i.test(tok)) {
        const pm = /^P(\d+)$/i.exec(t[k + 1] || '');
        words.push(`M98<${up}>` + (pm ? `L${pm[1]}` : '')); k += pm ? 2 : 1; continue;
      }
      // sima cím(ek): X10, G0X10Y20 – változatlanul
      words.push(tok); k++;
    }
    void kw;
    if (mcall && words.some(w => /^[XYZ]/i.test(w)) && !words.some(w => /^G8\d|^G7[346]/i.test(w))) { /* modális ciklus: a G81… K0 után a pozíciók fúrnak */ }
    const main = words.join(' ') + (comment ? ` (${comment.replace(/[()]/g, '')})` : '');
    const all = [...outs, ...(main.trim() || !outs.length ? [main] : []), ...after];
    // az N szám az első mondatra kerüljön (ugráscél)
    if (pre) all[0] = pre + all[0];
    if (msgs.length) notes.set(li, msgs);
    return all.join(SUB_SEP);
  });
  if (stack.length) notes.set(lines.length - 1, [...(notes.get(lines.length - 1) || []), `Lezáratlan blokk: ${stack.map(f => f.type.toUpperCase()).join(', ')}`]);
  return { text: outLines.join('\n'), notes };
}

function indexOutsideQuotes(s, ch) { let q = false; for (let i = 0; i < s.length; i++) { if (s[i] === '"') q = !q; else if (s[i] === ch && !q) return i; } return -1; }
const bracket = (e) => (/^-?\d*\.?\d+$/.test(e) ? e : `[${e}]`);
function convVal(v, ctx) { return convExpr(String(v).replace(/^=/, ''), ctx); }
function varRef(name, ctx) {
  const nm = name.toUpperCase();
  if (/^R\d+$/.test(nm)) return '#' + (RVAR + +nm.slice(1));
  if (!ctx.names.has(nm)) ctx.names.set(nm, ctx.nextName++);
  return '#' + ctx.names.get(nm);
}
function top(st, type) { for (let i = st.length - 1; i >= 0; i--) if (st[i].type === type) return st[i]; return null; }
function pop(st, type) { const i = st.map(f => f.type).lastIndexOf(type); if (i < 0) return null; return st.splice(i, 1)[0]; }

// CYCLE81(RTP, RFP, SDIS, DP, DPR) … → G81 Z R [P] [Q]  (G98: vissza a kezdő magasságra)
function drillCycle(n, a, ctx, msgs) {
  const v = (i) => (a[i] != null && a[i] !== '' ? convExpr(a[i], ctx) : null);
  const RFP = v(1) ?? '0', SDIS = v(2) ?? '0', DP = v(3), DPR = v(4);
  const R = `[${RFP}]+[${SDIS}]`;
  const Z = DP != null ? DP : `[${RFP}]-[${DPR ?? '0'}]`;
  const base = `Z[${Z}]R[${R}]`;
  switch (n) {
    case 81: return `G98G81${base}`;
    case 82: { const dt = v(5); return `G98G82${base}` + (dt ? `P[[${dt}]*1000]` : ''); }
    case 83: {
      // CYCLE83(RTP, RFP, SDIS, DP, DPR, FDEP, FDPR, DAM, DTB, DTS, FRF, VARI)
      const FDEP = v(5), FDPR = v(6), VARI = a[11] != null && a[11] !== '' ? +a[11] : 1;
      const Q = FDPR != null ? FDPR : FDEP != null ? `[${RFP}]-[${FDEP}]` : '5';
      return `G98${VARI === 0 ? 'G73' : 'G83'}${base}Q[ABS[${Q}]]`;
    }
    case 84: case 840: return `G98G84${base}`;
    case 85: return `G98G85${base}`;
    case 86: return `G98G86${base}`;
    case 89: { const dt = v(5); return `G98G89${base}` + (dt ? `P[[${dt}]*1000]` : ''); }
    default: msgs.push(`CYCLE${n} nem szimulált`); return null;
  }
}
