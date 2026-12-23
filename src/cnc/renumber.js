// N mondatszámok újraszámozása / törlése a hivatkozások (GOTO, G70–G73 P/Q, M99 P) megtartásával.
// mode: 'all' (minden mondat kap számot), 'existing' (csak ahol már van), 'remove' (törlés; a hivatkozott N-ek maradnak)

const N_RE = /^(\s*\/?\s*)N(\d+)(\s*)/i;
const isSkip = (t) => {
  const s = t.trim();
  return !s || s.startsWith('%') || s.startsWith('(') || s.startsWith(';') || /^O\d+/i.test(s) || /^<[^>]*>\s*(\(.*)?$/.test(s);
};
// egy sor részei: megjegyzés (zárójel) és kód felváltva
const splitComments = (line) => line.split(/(\([^)]*\)?)/);

function refsIn(code) {
  const out = [];
  for (const m of code.matchAll(/GOTO\s*(\d+)/gi)) out.push(+m[1]);
  if (/G0?7[0-3](?![\d.])/i.test(code)) for (const m of code.matchAll(/([PQ])\s*(\d+)(?![\d.])/gi)) out.push(+m[2]);
  if (/M99(?!\d)/i.test(code)) for (const m of code.matchAll(/P\s*(\d+)(?![\d.])/gi)) out.push(+m[1]);
  return out;
}
function rewriteRefs(code, map) {
  const sub = (n) => (map.has(+n) ? String(map.get(+n)) : n);
  code = code.replace(/(GOTO\s*)(\d+)/gi, (_, a, n) => a + sub(n));
  if (/G0?7[0-3](?![\d.])/i.test(code)) code = code.replace(/([PQ]\s*)(\d+)(?![\d.])/gi, (_, a, n) => a + sub(n));
  if (/M99(?!\d)/i.test(code)) code = code.replace(/(P\s*)(\d+)(?![\d.])/gi, (_, a, n) => a + sub(n));
  return code;
}
const codeOf = (line) => splitComments(line).filter((_, i) => i % 2 === 0).join(' ');

export function renumber(text, { mode = 'all', start = 10, step = 10 } = {}) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  // hivatkozott számok
  const refs = new Set();
  for (const l of lines) if (!isSkip(l)) for (const n of refsIn(codeOf(l))) refs.add(n);
  // stílus: van-e szóköz az N szám után
  let withSpace = 0, without = 0;
  for (const l of lines) { const m = l.match(N_RE); if (m) (m[3] ? withSpace++ : without++); }
  const gap = withSpace > without ? ' ' : '';
  const map = new Map();
  let n = start, changed = 0;
  const out = lines.map(l => {
    if (isSkip(l)) return l;
    const m = l.match(N_RE);
    if (mode === 'remove') {
      if (!m || refs.has(+m[2])) return l;
      changed++; return m[1] + l.slice(m[0].length);
    }
    if (!m && mode === 'existing') return l;
    const nn = n; n += step;
    if (m) { if (!map.has(+m[2])) map.set(+m[2], nn); changed++; return m[1] + 'N' + nn + (m[3] || gap) + l.slice(m[0].length); }
    const lead = l.match(/^(\s*\/?\s*)/)[1];
    changed++; return lead + 'N' + nn + gap + l.slice(lead.length);
  });
  // hivatkozások átírása
  const res = mode === 'remove' ? out : out.map(l => (isSkip(l) ? l : splitComments(l).map((p, i) => (i % 2 === 0 ? rewriteRefs(p, map) : p)).join('')));
  const missing = [...refs].filter(r => mode !== 'remove' && !map.has(r));
  return { text: res.join(eol), changed, missing };
}
