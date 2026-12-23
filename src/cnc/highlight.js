// Szintaxis-kiemelés: sor -> [{from, to, cls}]
// Osztályok: n, g0, g1, g23, gref, g, m, msync, t, s, f, ax, var, kw, op, cmt, pct, num, prog, err

const KW = /^(IF|WHILE|GOTO|THEN|DO|END|EQ|NE|GT|LT|GE|LE|AND|OR|XOR|MOD|SIN|COS|TAN|ASIN|ACOS|ATAN|SQRT|ABS|ROUND|FIX|FUP|LN|EXP)/;

export function gClass(v) {
  const g = Math.round(parseFloat(v) * 10) / 10;
  if (g === 0) return 'g0';
  if (g === 1) return 'g1';
  if (g === 2 || g === 3) return 'g23';
  if (g === 28 || g === 53 || g === 30) return 'gref';
  return 'g';
}

export function tokenizeLine(text, sync = { min: 500, max: 599 }) {
  const out = [];
  let i = 0;
  const n = text.length;
  let first = true;
  while (i < n) {
    const c = text[i];
    if (c === ' ' || c === '\t') { i++; continue; }
    if (c === '(') {
      let j = text.indexOf(')', i); j = j < 0 ? n : j + 1;
      out.push({ from: i, to: j, cls: 'cmt' }); i = j; continue;
    }
    if (c === ';') { out.push({ from: i, to: n, cls: 'cmt' }); break; }
    if (c === '%') { out.push({ from: i, to: i + 1, cls: 'pct' }); i++; continue; }
    const up = c.toUpperCase();
    if (up === '#') {
      let j = i + 1; while (j < n && /[0-9]/.test(text[j])) j++;
      out.push({ from: i, to: j, cls: 'var' }); i = j; continue;
    }
    if (c === '<') {            // Mazak programnév / névvel hívás: <O77>, M98<ALPROG>
      let j = text.indexOf('>', i); j = j < 0 ? n : j + 1;
      out.push({ from: i, to: j, cls: 'prog' }); i = j; continue;
    }
    if ('[]=+-*/,'.includes(c)) {
      out.push({ from: i, to: i + 1, cls: 'op' }); i++; continue;
    }
    if (/[A-Za-z]/.test(c)) {
      const rest = text.slice(i).toUpperCase();
      const km = KW.exec(rest);
      if (km && km[0].length > 1) {
        out.push({ from: i, to: i + km[0].length, cls: 'kw' }); i += km[0].length; continue;
      }
      // címszó + érték
      let j = i + 1;
      const m = /^\s*[-+]?\s*(\d+\.?\d*|\.\d+)/.exec(text.slice(j));
      let val = null;
      if (m) { val = m[1]; j += m[0].length; }
      let cls = 'ax';
      switch (up) {
        case 'N': cls = first ? 'n' : 'n'; break;
        case 'O': cls = 'prog'; break;
        case 'G': cls = val != null ? gClass(val) : 'g'; break;
        case 'M': {
          const mv = val != null ? parseInt(val, 10) : NaN;
          cls = (mv >= sync.min && mv <= sync.max) ? 'msync' : 'm'; break;
        }
        case 'T': cls = 't'; break;
        case 'S': cls = 's'; break;
        case 'F': cls = 'f'; break;
        case 'P': case 'Q': case 'L': cls = 'p'; break;
        default: cls = 'ax';
      }
      out.push({ from: i, to: j, cls });
      first = false;
      i = j; continue;
    }
    if (/[0-9.]/.test(c)) {
      let j = i; while (j < n && /[0-9.]/.test(text[j])) j++;
      out.push({ from: i, to: j, cls: 'num' }); i = j; continue;
    }
    out.push({ from: i, to: i + 1, cls: 'err' }); i++;
  }
  return out;
}

// Modális mozgáscsoport soronként (teljes sor színezéséhez)
export function modalMotionPerLine(lines) {
  let mode = null;
  const res = new Array(lines.length);
  for (let k = 0; k < lines.length; k++) {
    const t = lines[k].replace(/\([^)]*\)?/g, '').toUpperCase();
    let has = false;
    const re = /G\s*0*(\d+)(?!\d)/g; let m;
    while ((m = re.exec(t))) {
      const g = parseInt(m[1], 10);
      if (g <= 3) { mode = g; has = true; }
      if (g === 28 || g === 53 || g === 30) { res[k] = 'ref'; has = 'ref'; }
    }
    if (has === 'ref') continue;
    const axis = /[XZUW]\s*[-+#\[\d.]/.test(t.replace(/^N\d+/, ''));
    res[k] = axis && mode != null ? 'm' + mode : null;
  }
  return res;
}

// Sinumerik sor kiemelése: ; megjegyzés, kulcsszavak (TRANS, CYCLE83, GOTOF …), R-paraméterek, nevek, = < > ( ) ,
const SK = /^(?:A?TRANS|TRABS|A?ROT|A?SCALE|A?MIRROR|RPL|MCALL|CYCLE\d{2,3}|POCKET\d*|SLOT\d*|HOLES\d|DEF|REAL|INT|BOOL|STRING|IF|ELSE|ENDIF|WHILE|ENDWHILE|FOR|TO|ENDFOR|REPEAT|UNTIL|LOOP|ENDLOOP|GOTO[FBC]?|SUPA|LIMS|CR|AC|IC|RET|MSG|DIAMON|DIAMOF|SOFT|BRISK|AND|OR|NOT|XOR|MOD|DIV|SIN|COS|TAN|ASIN|ACOS|ATAN2|SQRT|ABS|ROUND|TRUNC|POT|LN|EXP|TRUE|FALSE)(?![A-Z0-9_])/i;
export function tokenizeSinumerik(text, sync = { min: 500, max: 599 }) {
  const out = []; let i = 0; const n = text.length;
  while (i < n) {
    const c = text[i];
    if (c === ' ' || c === '\t') { i++; continue; }
    if (c === ';') { out.push({ from: i, to: n, cls: 'cmt' }); break; }
    if (c === '%') { out.push({ from: i, to: n, cls: 'pct' }); break; }
    if (c === '"') { let j = text.indexOf('"', i + 1); j = j < 0 ? n : j + 1; out.push({ from: i, to: j, cls: 'cmt' }); i = j; continue; }
    if ('()[]=+-*/,<>:'.includes(c)) { out.push({ from: i, to: i + 1, cls: 'op' }); i++; continue; }
    if (/[0-9.]/.test(c)) { let j = i; while (j < n && /[0-9.]/.test(text[j])) j++; out.push({ from: i, to: j, cls: 'num' }); i = j; continue; }
    if (/[A-Za-z_$]/.test(c)) {
      const rest = text.slice(i);
      const sk = SK.exec(rest);
      if (sk) { out.push({ from: i, to: i + sk[0].length, cls: 'kw' }); i += sk[0].length; continue; }
      const rp = /^R\d+(?![A-Z_])/i.exec(rest);
      if (rp) { out.push({ from: i, to: i + rp[0].length, cls: 'var' }); i += rp[0].length; continue; }
      // név (címke, DEF változó, alprogram): legalább két betű, és nem „cím + szám”
      const nm = /^[A-Z_$][A-Z_0-9$]+/i.exec(rest);
      if (nm && !/^[A-Z]\d/i.test(nm[0]) && !/^[A-Z]{1,2}=/i.test(rest) && nm[0].length > 1) { out.push({ from: i, to: i + nm[0].length, cls: 'prog' }); i += nm[0].length; continue; }
      // cím + szám (X10, G0, M30, L10)
      const up = c.toUpperCase(); let j = i + 1;
      const m = /^\s*[-+]?\s*(\d+\.?\d*|\.\d+)/.exec(text.slice(j)); let val = null;
      if (m) { val = m[1]; j += m[0].length; }
      let cls = 'ax';
      switch (up) {
        case 'N': cls = 'n'; break;
        case 'G': cls = val != null ? gClass(val) : 'g'; break;
        case 'M': { const mv = val != null ? parseInt(val, 10) : NaN; cls = (mv >= sync.min && mv <= sync.max) ? 'msync' : 'm'; break; }
        case 'T': cls = 't'; break; case 'S': cls = 's'; break; case 'F': cls = 'f'; break;
        case 'P': case 'Q': case 'L': case 'D': cls = 'p'; break;
        default: cls = 'ax';
      }
      out.push({ from: i, to: j, cls }); i = j; continue;
    }
    out.push({ from: i, to: i + 1, cls: 'err' }); i++;
  }
  return out;
}
