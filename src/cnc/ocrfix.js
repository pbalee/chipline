// Fényképről felismert szöveg javítása G-kódhoz.
// A G-kód szerkezete kötött (egy betű, utána egy szám), ezért a jellegzetes felismerési tévesztések
// visszafordíthatók: a betű után álló „O” nulla (GO → G0, X1OO → X100), vessző → pont, | → 1,
// a szám végén álló S / B / Z / G számjegy (X1S → X15). A címként is használt betűket (I, D, Q, T …)
// a szám belsejében nem cseréli, mert azok új szót kezdhetnek.
// Sinumerik-kulcsszavak (TRANS, CYCLE83, WHILE …) és a megjegyzések érintetlenek maradnak.

const KEYWORDS = /^(?:A?TRANS|TRABS|A?ROT|A?SCALE|A?MIRROR|RPL|MCALL|CYCLE\d*|DEF|REAL|INT|IF|ELSE|ENDIF|WHILE|ENDWHILE|FOR|TO|ENDFOR|REPEAT|UNTIL|LOOP|ENDLOOP|GOTO[FBC]?|THEN|DO|END|EQ|NE|GT|LT|GE|LE|AND|OR|XOR|MOD|SIN|COS|TAN|ATAN|SQRT|ABS|ROUND|FIX|FUP|SUPA|LIMS|CR|AC|IC|RET|MSG|POT|TRUNC)$/;
const END_DIGIT = { S: '5', B: '8', Z: '2', G: '6' };

// makrómondatok és megjegyzések jellegzetes tévesztései: G0T0 → GOTO, 1F( → IF[, D01 → DO1, T0OL → TOOL, 16,5×30 → 16,5x30
export function fixMacro(raw) {
  const P = String(raw).replace(/×/g, 'x').replace(/·/g, ' ').replace(/^(\s*\/?\s*(?:N\d+\s*)?)(?:[1lI|]F|(WHILE))\s*[([](?=\s*#)/i, (m, a, w) => a + (w || 'IF') + '[').split(/(\([^()]*[A-Z]{2}[^()]*\)?)/i);
  return P.map((p, i) => {
    if (i % 2) return p.replace(/([A-Z])0(?=[A-Z])/gi, '$1O').replace(/(\d)([.,]) (?=\d)/g, '$1$2');
    let s = p.replace(/^(\s*\/?\s*(?:N\d+\s*)?)[1lI|]F\s*(?=[[(#])/i, '$1IF').replace(/\b(IF|WHILE)\s*\((?=\s*#)([^()]*)\]/gi, '$1[$2]').replace(/\b(IF|WHILE)\s*\[([^[\]()]*)\)/gi, '$1[$2]');
    if (/\bIF\b|#/i.test(s) || /^\s*(N\d+\s*)?G[0O]T[0O]\s*[#\d[]/i.test(s)) s = s.replace(/\bG[0O]T[0O](?=\s*[#\d[])/gi, 'GOTO').replace(/\](\s*)G[0O]T[0O]/gi, ']$1GOTO');
    if (/WHILE/i.test(s)) s = s.replace(/\bD0\s?(?=[1-3]\b)/gi, 'DO'); s = s.replace(/^(\s*)END\s?([1-3])\s*$/i, '$1END$2');
    return s.replace(/\bC[0O]S(?=\s*\[)/gi, 'COS').replace(/\bS[1Il]N(?=\s*\[)/gi, 'SIN').replace(/\bR[0O]UND(?=\s*\[)/gi, 'ROUND');
  }).join('');
}

// egy sor javítása; opts.stripLineNo: a sor elején álló szerkesztő-sorszám („12 G1 X…”) levágása
export function fixGcodeLine(raw, opts = {}) {
  let s = String(raw).replace(/\$(?=\d)/g, 'S').replace(/[\u2018\u2019`´]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  // a szerkesztő sorszám-margója: a sor elején álló szám + szóköz (G-kód sor nem kezdődik cím nélküli számmal)
  if (opts.stripLineNo !== false) s = s.replace(/^\d{1,4}(\s*[:|.]\s*|\s+)(?=\S)/, "");
  // programszám: „01000(” / „01000” a sor elején → O1000
  s = s.replace(/^0(\d{3,5})(?=\s*(\(|$))/, 'O$1');
  // megjegyzés: (…) és ; utáni rész változatlan
  const parts = s.split(/(\([^)]*\)?|;.*$)/);
  let out = parts.map((p, i) => (i % 2 ? p : fixCode(p))).join('').replace(/\s+/g, ' ').trim();
  // címszóhoz tapadt kulcsszó: „G54TRABS” → G54 TRABS
  out = out.replace(/(\d)(A?TRANS|TRABS|A?ROT|A?SCALE|A?MIRROR|MCALL|CYCLE\d+)(?=\s|$)/g, '$1 $2');
  // a Z kettesnek olvasva a G-kód után: „G1220” → G1 Z20 (ilyen G-kód nincs)
  out = out.replace(/G(28|30)\s*2(0+(?:\.0*)?)(?=\s|$)/g, 'G$1 Z$2');        // G28Z0.0 → „G2820.0”
  out = out.replace(/(^|\s)G([0-3])2(\d+\.?\d*)(?=\s|$)/g, (m, sp, g, n) => sp + 'G' + g + ' Z' + n);
  // Sinumerik kulcsszó elírva: TRAHS / TRARS → TRANS
  out = out.replace(/(^|\s)TRA[A-Z]S(?=\s|$)/g, (m, sp) => (m.trim() === 'TRABS' ? m : sp + 'TRANS'));
  // ívnél (G2 / G3) az I betű gyakran 1-nek látszik: „16.25” → I6.25
  if (/(^|[^0-9.])G0?[23](?![0-9.])/.test(out)) {
    out = out.replace(/(\s)1(\d*\.\d+)(?=\s|$)/g, '$1I$2');
    // két tizedespontos szám: az I betű egybeolvadt az előző számmal („X-37.516.25” → X-37.5 I6.25)
    out = out.replace(/([XYZ]-?\d+\.\d+?)1(\d*\.\d+)(?=\s|$)/g, (m, a, b) => /\./.test(a) ? a + ' I' + b : m);
  }
  // cím nélküli szám a sor közepén: az első jegy valószínűleg betű volt (S2000 → „52000”, Z50 → „250”)
  out = out.replace(/(^|\s)([5268])(\d+\.?\d*)(?=\s|$)/g, (m, sp, first, rest, off, all) => ((off === 0 && !sp) || /(GOTO[FBC]?|DO|END|EQ|NE|GT|LT|GE|LE|AND|OR|MOD|[=\[,(<>+\-*\/])\s*$/i.test(all.slice(0, off)) ? m : sp + ({ 5: 'S', 2: 'Z', 6: 'G', 8: 'B' })[first] + rest));
  return out;
}

function fixCode(code) {
  const c = code.toUpperCase();
  let out = '', i = 0;
  const n = c.length;
  while (i < n) {
    const ch = c[i];
    if (/[A-Z]/.test(ch)) {
      let j = i; while (j < n && /[A-Z]/.test(c[j])) j++;
      const L = c.slice(i, j); i = j;
      if (L.length > 1 && KEYWORDS.test(L)) { out += L; continue; }
      if (L.length > 1) {
        // „GO” → G0, „GOO” → G00, „MO6” → M06; egyéb több betűs szó (név, címke) változatlan
        if (/^[A-Z]O+$/.test(L)) out += L[0] + '0'.repeat(L.length - 1);
        // „Gl” / „GI” → G1 (a kis l és az I egyesnek látszik), ha utána szám vagy szóköz jön
        else if (/^[GM][LI][O0-9]?$/.test(L.slice(0, 2)) && L.length === 2 && !/[A-Z_]/.test(c[i] || '')) out += L[0] + '1';
        else { out += L; continue; }
      } else out += L;
      // a szám része: O → 0, vessző → pont, | → 1
      let num = '';
      while (i < n && /[0-9O.,|+\-]/.test(c[i]) && !(num && /[+\-]/.test(c[i]))) { num += c[i] === 'O' ? '0' : c[i] === ',' ? '.' : c[i] === '|' ? '1' : c[i]; i++; }
      // a szám végén álló S/B/Z/G valószínűleg számjegy (X1S → X15), ha utána nem szám jön
      if (num && /\d/.test(num) && END_DIGIT[c[i]] && !/[0-9.\-+O=]/.test(c[i + 1] || '')) { num += END_DIGIT[c[i]]; i++; }
      out += num;
      continue;
    }
    out += ch; i++;
  }
  return out;
}

// szóközök nélkül felismert sor (a PaddleOCR gyakran elhagyja őket) szavakra bontása: „GOZ5OM8” → „G0 Z50 M8”.
// Csak a tisztán címszavakból álló darabokat bontja; kulcsszó, név (aláhúzással), kifejezés (=) érintetlen marad.
const ADDR = 'ABCDFGHIJKLMNPQRSTUVWXYZ';
export function respaceGcode(line) {
  const s = String(line);
  const cut = s.search(/[;(]/);
  const code = cut < 0 ? s : s.slice(0, cut), rest = cut < 0 ? '' : s.slice(cut);
  const split = (T) => {   // csak címszavakból álló darab szétbontása; null, ha nem az
    const words = []; let i = 0;
    const lead = /^\d+(?=[A-Z])/.exec(T); if (lead) { words.push(lead[0]); i = lead[0].length; }
    while (i < T.length) {
      const a = T[i]; if (!ADDR.includes(a)) return null;
      let w = a; i++;
      while (i < T.length && (/[0-9.,|+\-]/.test(T[i]) || (T[i] === 'O' && !(i + 1 < T.length && /[0-9]/.test(T[i + 1]) && w.length > 1 && false)))) {
        // az O csak akkor számjegy, ha nem egy új cím kezdete (O utáni betű: az O szám volt)
        if (T[i] === 'O' && i + 1 < T.length && ADDR.includes(T[i + 1]) === false && !/[0-9.,O]/.test(T[i + 1])) return null;
        if ((T[i] === '+' || T[i] === '-') && w.length > 1) break;
        w += T[i]; i++;
      }
      if (w.length === 1) return null;
      words.push(w);
    }
    return words.length ? words : null;
  };
  const out = code.split(/\s+/).filter(Boolean).map(tok => {
    const T = tok.toUpperCase().replace(/^([GM])[IL](?=[A-Z]|$)/, '$11');   // „GIZ-5” → G1Z-5
    if (/[_\[\]<>]/.test(T) || KEYWORDS.test(T) || /^(GOTO|WHILE|ENDWHILE|IF|ENDIF|ELSE|DEF|REPEAT|UNTIL|LOOP|ENDLOOP|FOR|ENDFOR|CYCLE|MSG)/.test(T)) return tok;
    const eq = T.indexOf('=');
    if (eq >= 0) {   // „G1Z=-DEP”: az egyenlőség előtti cím előtti rész bontható
      const k = eq - 1; if (k < 1 || !ADDR.includes(T[k])) return tok;
      const w = split(T.slice(0, k)); return w ? w.join(' ') + ' ' + T.slice(k) : tok;
    }
    const w = /\d|O/.test(T.slice(1)) ? split(T) : null;
    return w ? w.join(' ') : tok;
  });
  return (out.join(' ') + (rest ? (out.length ? ' ' : '') + rest : '')).trim();
}
// a sor eleji szám csak akkor szerkesztő-sorszám, ha sorban következik (1, 2, 3 …) – így a betűjét vesztett
// „2200 M3” (S2200) nem tűnik el
function lineNoMask(raws) {
  const nums = raws.map(r => { const m = /^\s*(\d{1,4})(\s*[:|.]\s*|\s+)(?=\S)/.exec(String(r)); return m ? +m[1] : null; });
  const mask = nums.map(() => false);
  let last = null;
  nums.forEach((n, i) => {
    if (n == null) return;
    // előre nézve: a következő néhány sor közül valamelyik sorszáma a távolságnak megfelelően nő
    let fwd = false;
    for (let j = i + 1; j < Math.min(nums.length, i + 5); j++) if (nums[j] != null && Math.abs(nums[j] - n - (j - i)) <= 1) { fwd = true; break; }
    const seq = last != null ? (n > last && n - last <= 3) || fwd : fwd;
    if (seq) { mask[i] = true; last = n; }
  });
  return mask;
}
// Sinumerik változónevek: a DEF-ben megadott nevek elírásait (DEP_2Z, DEP_2, RAD _P) a pontos névre javítja
const CONF = { Z: '2', '2': 'Z', O: '0', '0': 'O', S: '5', '5': 'S', B: '8', '8': 'B', I: '1', '1': 'I', L: '1', G: '6', '6': 'G' };
function nameDist(a, b) {
  const m = a.length, n = b.length, d = [...Array(m + 1)].map((_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
    const sub = a[i - 1] === b[j - 1] ? 0 : CONF[a[i - 1]] === b[j - 1] ? 0.4 : 1;
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + sub);
  }
  return d[m][n];
}
export function fixSinumerikNames(lines) {
  const names = new Set();
  for (const l of lines) { const m = /^\s*DEF\s+(?:REAL|INT|BOOL|CHAR|STRING(?:\[\d+\])?|AXIS|FRAME)\s+(.+)$/i.exec(l.replace(/;.*$/, '')); if (m) for (const p of m[1].split(',')) { const k = /^\s*([A-Z_][A-Z0-9_]*)/i.exec(p.replace(/\s*_\s*/g, '_')); if (k) names.add(k[1].toUpperCase()); } }
  if (!names.size) return lines;
  const list = [...names];
  // a név aláhúzása helyén szóköz vagy semmi (DEP Z, RADP), a jellegzetes tévesztésekkel; utána cím jöhet (DEP ZF80)
  const cls = ch => ({ Z: '[Z2]', O: '[O0]', S: '[S5]', B: '[B8]', I: '[I1L]', G: '[G6]', '0': '[0O]', '2': '[2Z]', '5': '[5S]', '8': '[8B]', '1': '[1IL]', '6': '[6G]' })[ch] || ch.replace(/[^A-Z0-9]/g, '\\$&');
  const pats = list.filter(n => n.includes('_')).map(n => ({ n, re: new RegExp('(?<![A-Z0-9_])' + n.split('_').map(part => [...part].map(cls).join('')).join(' ?') + '(?=$|[^A-Z0-9_]|[A-Z][-+]?[0-9O.])', 'g') }));
  return lines.map(l => {
    if (/^\s*DEF\s/i.test(l)) return l;
    const [code, cm] = l.split(/(?=;)/);
    let c = code.replace(/([A-Z0-9])\s+_(?=[A-Z0-9])/g, '$1_').replace(/([A-Z0-9])_\s+(?=[A-Z0-9])/g, '$1_');
    c = c.replace(/[A-Z_][A-Z0-9_]*/g, tok => {
      if (names.has(tok) || tok.length < 3 || !/_/.test(tok) || KEYWORDS.test(tok)) return tok;
      let best = null, bd = 9, tie = false;
      for (const nm of list) { const dd = nameDist(tok, nm); if (dd < bd) { bd = dd; best = nm; tie = false; } else if (dd === bd) tie = true; }
      return best && !tie && bd <= 1.2 ? best : tok;
    });
    for (const { n, re } of pats) c = c.replace(re, (m, off, all) => n + (/^[A-Z][-+]?[0-9O.]/.test(all.slice(off + m.length)) ? ' ' : ''));
    return c + (cm || '');
  });
}
// egy oldal sorai együtt (sorszám-felismerés és változónevek miatt); vissza: a javított sorok tömbje
export function fixGcodeLines(raws, opts = {}) {
  const mask = opts.stripLineNo === false ? raws.map(() => false) : lineNoMask(raws);
  const out = raws.map((r, i) => fixGcodeLine(r, { ...opts, stripLineNo: mask[i] }));
  return fixSinumerikNames(out);
}
// több sor; visszaad: szöveg (az egymás utáni üres sorokból egy marad)
export function fixGcodeText(text, opts = {}) {
  return fixGcodeLines(String(text).split(/\r?\n/), opts).filter((l, i, a) => l || (i > 0 && a[i - 1] !== '')).join('\n').replace(/\n+$/, '');
}
