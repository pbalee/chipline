// Két felismerő (PaddleOCR és Tesseract) eredményének összefésülése soronként.
// A sorokat szövegük hasonlósága alapján párosítja (a kihagyott / plusz sorokat is kezelve), és minden párból
// azt választja, amelyik „jobb G-kód”: több része illeszkedik a G-kód szerkezetére (címszó, kulcsszó, név,
// kifejezés), és a felismerő magabiztosabb volt. A végén a G-kódra szabott javítások az egész oldalon.
import { fixGcodeLine, fixSinumerikNames } from './ocrfix.js';

const KW = /^(?:A?TRANS|TRABS|A?ROT|A?SCALE|A?MIRROR|MCALL|CYCLE\d+|DEF|REAL|INT|BOOL|IF|ELSE|ENDIF|WHILE|ENDWHILE|FOR|TO|ENDFOR|REPEAT|UNTIL|LOOP|ENDLOOP|GOTO[FBC]?|THEN|DO|END|EQ|NE|GT|LT|GE|LE|AND|OR|XOR|MOD|SIN|COS|TAN|ATAN|SQRT|ABS|ROUND|FIX|FUP|SUPA|LIMS|CR|AC|IC|RET|MSG|POT|TRUNC)$/;

// mennyire „G-kód” egy sor: a felismert szerkezetbe illő jelek aránya (0–1)
export function gcodeScore(line) {
  const s = String(line).trim(); if (!s) return 0;
  if (/^[;(%]/.test(s) || /^O\d+/.test(s)) return 1;
  const code = s.replace(/\([^)]*\)?|;.*$/g, '');
  let ok = 0, all = 0, prev = '';
  const re = /\s+|[A-Z][A-Z0-9]*_[A-Z0-9_]*|[A-Z]{2,}\d*|[A-Z](?:[+-]?(?:\d+\.?\d*|\.\d+)|#\d+)|[A-Z](?==)|#\d+|\d+\.?\d*|\.\d+|[=<>+\-*/[\](),:]|./g;
  let m;
  while ((m = re.exec(code))) {
    const t = m[0];
    if (/^\s+$/.test(t)) continue;
    all += t.length;
    let good = false;
    if (/^[A-Z]{2,}\d*$/.test(t)) good = KW.test(t.replace(/\d+$/, '')) || /^CYCLE\d+$/.test(t);          // kulcsszó; ismeretlen szó rossz
    else if (/^[A-Z][A-Z0-9]*_/.test(t)) good = true;                                  // változónév
    else if (/^[A-Z]./.test(t) || (/^[A-Z]$/.test(t) && /^\s*=/.test(code.slice(m.index + 1)))) good = true;   // címszó, „X=”
    else if (/^[#\d.]/.test(t)) good = /[=<>+\-*/[(,]$/.test(prev) || /^(IF|WHILE|UNTIL|TO|GOTO[FBC]?|EQ|NE|GT|LT|GE|LE)$/.test(prev);   // szám csak kifejezésben
    else if (/^[=<>+\-*/[\](),:]$/.test(t)) good = true;
    if (good) ok += t.length;
    prev = t;
  }
  return all ? ok / all : 0;
}

const norm = s => String(s).toUpperCase().replace(/[\s_]/g, '').replace(/O/g, '0');
function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length; if (!m || !n) return Math.max(m, n);
  let prev = Array.from({ length: n + 1 }, (_, j) => j), cur = new Array(n + 1);
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    [prev, cur] = [cur, prev];
  }
  return prev[n];
}
export const similarity = (a, b) => { const x = norm(a), y = norm(b); const L = Math.max(x.length, y.length); return L ? 1 - lev(x, y) / L : 1; };

// sorok párosítása (Needleman–Wunsch): [[ia, ib], …] (-1 = nincs párja)
export function alignLines(A, B) {
  const m = A.length, n = B.length, G = -0.35;
  const S = [...Array(m + 1)].map(() => new Float64Array(n + 1)), P = [...Array(m + 1)].map(() => new Int8Array(n + 1));
  for (let i = 1; i <= m; i++) { S[i][0] = i * G; P[i][0] = 1; }
  for (let j = 1; j <= n; j++) { S[0][j] = j * G; P[0][j] = 2; }
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
    const sim = similarity(A[i - 1], B[j - 1]);
    const d = S[i - 1][j - 1] + (sim - 0.45), u = S[i - 1][j] + G, l = S[i][j - 1] + G;
    if (d >= u && d >= l) { S[i][j] = d; P[i][j] = 0; } else if (u >= l) { S[i][j] = u; P[i][j] = 1; } else { S[i][j] = l; P[i][j] = 2; }
  }
  const out = []; let i = m, j = n;
  while (i > 0 || j > 0) {
    const p = i > 0 && j > 0 ? P[i][j] : i > 0 ? 1 : 2;
    if (p === 0) { out.push([i - 1, j - 1]); i--; j--; } else if (p === 1) { out.push([i - 1, -1]); i--; } else { out.push([-1, j - 1]); j--; }
  }
  return out.reverse();
}

const PUNCT = /[<>_,=\[\]#]/g;
// a = { t, conf } (PaddleOCR), b = { t, conf } (Tesseract) – a már javított szövegekkel
function pick(a, b) {
  if (!a) return { ...b, src: 'T' };
  if (!b) return { ...a, src: 'P' };
  const sa = gcodeScore(a.t), sb = gcodeScore(b.t);
  const sim = similarity(a.t, b.t);
  let wa = sa * 100 + a.conf * 0.25, wb = sb * 100 + b.conf * 0.25;
  // ha lényegében ugyanaz (a szóközöket, aláhúzásokat nem számítva), a több írásjelet hordozó a teljesebb
  if (sim > 0.85) { wa += 4 * (a.t.match(PUNCT) || []).length; wb += 4 * (b.t.match(PUNCT) || []).length; }
  const best = wa >= wb ? { ...a, src: 'P' } : { ...b, src: 'T' };
  // a két felismerő nem egyezik: ellenőrizni kell (sárga) – kivéve, ha a másik olvasat egyértelműen zagyva,
  // a választott pedig hibátlan szerkezetű és magabiztos
  const agree = sim > 0.97;
  const [sBest, sOther] = best.src === 'P' ? [sa, sb] : [sb, sa];
  const clear = sBest >= 0.99 && sOther < sBest - 0.3 && best.conf >= 85;
  best.conf = agree ? Math.max(a.conf, b.conf) : clear ? best.conf : Math.min(best.conf, sim > 0.8 ? 74 : 60);
  best.alt = agree ? null : (best.src === 'P' ? b.t : a.t);
  return best;
}

/**
 * pa: PaddleOCR sorai [{ t (nyers), conf }], tb: Tesseract sorai [{ t, conf }]; opts.stripLineNo
 * vissza: [{ t (javított), conf, raw, src: 'P'|'T', alt }]
 */
export function mergeOcr(pa, tb, opts = {}) {
  const fix = (arr, respace) => arr.map(l => ({ ...l, raw: l.t, t: fixGcodeLine(respace ? respace(l.t) : l.t, { stripLineNo: false }) }));
  // a sorszám-levágás oldalanként, a nyers szövegen (mindkét felismerőnél)
  const strip = (arr) => {
    if (opts.stripLineNo === false) return arr;
    const nums = arr.map(l => { const m = /^\s*(\d{1,4})(?=[\s:|.]*[A-Z%;(#/]|\s+\S)/i.exec(l.t); return m ? +m[1] : null; });
    let last = null;
    return arr.map((l, i) => {
      const n = nums[i]; if (n == null) return l;
      let fwd = false;
      for (let j = i + 1; j < Math.min(nums.length, i + 5); j++) if (nums[j] != null && Math.abs(nums[j] - n - (j - i)) <= 1) { fwd = true; break; }
      if ((last != null && n > last && n - last <= 3) || fwd) { last = n; return { ...l, t: l.t.replace(/^\s*\d{1,4}[\s:|.]*/, '') }; }
      return l;
    });
  };
  const A = fix(strip(pa), opts.respace), B = fix(strip(tb));
  const pairs = alignLines(A.map(l => l.t), B.map(l => l.t));
  const out = [];
  for (const [i, j] of pairs) {
    const r = pick(i >= 0 ? A[i] : null, j >= 0 ? B[j] : null);
    // csak az egyik felismerő látta: ha zagyva, kihagyjuk; egyébként bizonytalanként marad
    if ((i < 0 || j < 0) && (gcodeScore(r.t) < 0.6 || r.t.length < 2)) continue;
    if (gcodeScore(r.t) < 0.4 || (r.conf < 20 && gcodeScore(r.t) < 0.8)) continue;
    { const z = r.t.replace(/\s/g, ''); if (z.length <= 3 && !/^(%|[A-Z]\d+[A-Z]?\d*)$/.test(z)) continue; }   // pár jeles törmelék   // nem G-kód (pl. a képernyő többi felirata)
    if (i < 0 || j < 0) r.conf = Math.min(r.conf, 65);
    if (r.t.trim()) out.push(r);
  }
  const named = fixSinumerikNames(out.map(l => l.t));
  return out.map((l, k) => ({ ...l, t: named[k], conf: named[k] !== l.t ? Math.min(l.conf, 70) : l.conf }));
}
