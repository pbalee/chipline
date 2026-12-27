// A felismerő (PaddleOCR) hasábokba rendezett soraiból programsorok: a gép képernyőkeretének levágása, sorvégek,
// tört sorok, sorszámok, G-kódra szabott javítás, bizonytalan sorok jelölése, egymást átfedő képek.
import { fixGcodeLine, fixSinumerikNames, fixMacro } from './ocrfix.js';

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

// ---- a neurális felismerő hasábjaiból programsorok ----
const CODEY = /^\s*[/(%;]|^\s*[A-Z]\s*[-+#]?[\d.O]|#\s*\d|^\s*[1IL]F\s*[[(]|^\s*(IF|WHILE|END|GOTO|DEF|M?CALL|CYCLE)/i;
// a gép képernyőjének kerete: a program fölötti fejléc, alatta a riasztások, az üzemmód és a gombok
const HEAD = /CNC_?\s?MEM|\(?\s*[BF]G-?EDIT/i, FOOT = /^\s*[A-Z]\s*>\s*[_-]?\s*$|\bPROTECT$|\bALARM\b|^(MEM|MDI|EDIT|HND|JOG)\s*(STOP|STRT|\*)|^(PRO?GRA?M|SEARCH|REPLA?CE|FOLDER|SELECT|PASTE|RESTART?)$/i;
export function frameCut(cols, height) {
  const L = cols.flat(), mid = l => (l.box.y0 + l.box.y1) / 2, top = L.filter(l => HEAD.test(l.text) && mid(l) < height * .3).map(l => l.box.y1), screen = top.length > 0, y0 = screen ? Math.max(...top) - 4 : -1, low = screen ? L.filter(l => FOOT.test(l.text.trim()) && l.text.length < 60 && mid(l) > height * .55).map(l => l.box.y0) : [], y1 = low.length ? Math.min(...low) + 4 : Infinity;
  return cols.map(c => c.filter(l => mid(l) > y0 && mid(l) < y1));
}
// melyik hasáb program: ha a jobb oldali csak megjegyzés, akkor nem külön hasáb, hanem a sorok vége
export function joinColumns(cols) {
  const out = []; for (const c of cols) {
    const real = c.filter(l => /[A-Z0-9]{2}/i.test(l.text)), note = real.filter(l => /^\s*[(;]/.test(l.text)).length, code = real.filter(l => CODEY.test(l.text)).length; if (!real.length || (cols.length > 1 && code < real.length * .4)) continue;
    const prev = out[out.length - 1]; if (prev && note > real.length * .85) { for (const l of c) { const y = (l.box.y0 + l.box.y1) / 2, h = l.box.y1 - l.box.y0, q = prev.find(p => Math.abs((p.box.y0 + p.box.y1) / 2 - y) < h * .5); if (q) { q.text += ' ' + l.text; if (l.alt || q.alt) q.alt = (q.alt || q.text) + ' ' + (l.alt || l.text); q.conf = Math.min(q.conf, l.conf); } else prev.push(l); } prev.sort((a, b) => a.box.y0 - b.box.y0); } else out.push(c.map(l => ({ ...l })));
  } return out;
}
/** cols: PaddleOcr.read hasábjai; vissza: [{ t, conf, raw, alt }] */
export function cleanOcr(cols, height, opts = {}) {
  let C = frameCut(joinColumns(cols), height);   // előbb a hasábok: az oldalsó gombsor ne számítson
  // Fanuc képernyő: minden mondat „;”-vel zárul; ez csak a sorvég jele, a programba nem kell. Ami nem azzal zárul, és beljebb folytatódik, az egy mondat.
  const all = C.flat(), eob = all.filter(l => /[;:]\s*$/.test(l.text)).length > all.length * .5 && !all.some(l => /;\s*[A-Z0-9]{2}/i.test(l.text));
  if (eob) C = C.map(c => {
    const W = l => l.box.x1 - l.box.x0, pitch = (r => r[r.length >> 1] || 10)(c.filter(l => l.text.length > 8).map(l => W(l) / l.text.length).sort((a, b) => a - b)), out = []; let open = false, x0 = 0;
    for (const l of c) { const end = /[;:]\s*$/.test(l.text), t = l.text.replace(/[\s;:]+$/, ''), cut = s => s && s.replace(/[\s;:]+$/, ''), ins = l.box.x0 - x0; if (open && ins > pitch * .4 && ins < pitch * 3 && !/^\s*(N\d|[1IL]F\b|WHILE|[G6][O0]T[O0]|[O0]\d{4}|END)/i.test(t)) { const p = out[out.length - 1]; if (t) { p.text += ' ' + t; p.alt = null; p.conf = Math.min(p.conf, l.conf, 74); } open = !end; continue; } open = !end && !!t; x0 = l.box.x0; if (/[A-Z0-9%]/i.test(t)) out.push({ ...l, text: t, alt: cut(l.alt) }); } return out;
  });
  const L = C.flat(), nums = L.map(l => { const m = /^\s*(\d{1,4})(?=[\s:|.]*[A-Z%;(#/]|\s+\S)/i.exec(l.text); return m ? +m[1] : null; }); let last = null;
  const strip = opts.stripLineNo === false ? L.map(l => l.text) : L.map((l, i) => { const n = nums[i]; if (n == null) return l.text; let fwd = false; for (let j = i + 1; j < Math.min(nums.length, i + 5); j++) if (nums[j] != null && Math.abs(nums[j] - n - (j - i)) <= 1) { fwd = true; break; } if ((last != null && n > last && n - last <= 3) || fwd) { last = n; return l.text.replace(/^\s*\d{1,4}[\s:|.]*/, ''); } return l.text; });
  const fix = s => (opts.fix === false ? s : fixGcodeLine((opts.respace || (x => x))(fixMacro(s)), { stripLineNo: false })), key = s => s.replace(/[\s;]/g, '').toUpperCase();
  let O = L.map((l, i) => { const t = fix(strip[i]), a = l.alt ? fix(opts.stripLineNo === false ? l.alt : strip[i] === l.text ? l.alt : l.alt.replace(/^\s*\d{1,4}[\s:|.]*/, '')) : null, same = a && key(a) === key(t); return { raw: l.text, t, alt: a && !same ? a : null, conf: same ? Math.max(l.conf, 80) : l.conf }; });
  O = O.filter(r => { const z = r.t.replace(/\s/g, ''), s = gcodeScore(r.t); return z && !(z.length <= 3 && !/^(%|[A-Z]\d+[A-Z]?\d*)$/.test(z)) && (opts.fix === false || s >= .4); });
  for (const r of O) { const q = r.t.replace(/\([^)]*\)/g, ''); if (gcodeScore(r.t) < .95 || (q.match(/\[/g) || []).length !== (q.match(/\]/g) || []).length || /\([^)]*$/.test(q)) r.conf = Math.min(r.conf, 70); }
  if (opts.fix === false) return O; const named = fixSinumerikNames(O.map(l => l.t)); return O.map((l, k) => ({ ...l, t: named[k], conf: named[k] !== l.t ? Math.min(l.conf, 70) : l.conf }));
}
// egymás utáni képek átfedése: ahány sor a következő kép elején megismétli az előző végét (legalább 3, vagy 2 hosszabb)
export function overlap(A, B) {
  for (let n = Math.min(A.length, B.length); n > 1; n--) { let s = 0, len = 0, ok = true; for (let i = 0; i < n && ok; i++) { const a = A[A.length - n + i], q = similarity(a, B[i]); if (q < .8) ok = false; s += q; len += a.length; } if (ok && s / n > .92 && (n > 2 || len > 30)) return n; } return 0;
}
