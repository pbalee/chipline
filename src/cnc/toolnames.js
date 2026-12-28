// Szerszámok a program megjegyzéseiből: a szerszámhívás sorában lévő zárójeles szöveg lesz a szerszám neve,
// és ebből jön az átmérő, a csúcs alakja (maró) és a lapka alakja (eszterga, lásd lathetool.js).
import { toolNum } from './lathetool.js';

const plain = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/,(?=\d)/g, '.');
const clean = s => s.replace(/^\s*T\d+\s*$/i, '').replace(/^\s*T\d+(?=[\s.:=-])[\s.:=-]*/i, '').replace(/\s+/g, ' ').trim();

// név -> { dia, shape, param } marószerszámnál; null, ha nincs benne egyértelmű átmérő
export function guessMillTool(name) {
  const s = plain(name), num = '(\\d+(?:\\.\\d+)?)', at = re => { const m = new RegExp(re).exec(s); return m ? +m[1] : 0; };
  const d = new RegExp(`(?:^|[^A-Z])(?:D|Ø|O\\/|ATM\\.?|DM)\\s*[=:]?\\s*${num}`).exec(s), menet = /MENET|TAP(?![A-Z])|FURAT/.test(s), m = /(?:^|[^A-Z0-9])M\s*(\d+(?:\.\d+)?)(?![\d.]*[A-WYZ])/.exec(s);
  const kind = '(?:FURO|MARO|DORZSAR|DORZS|DRILL|ENDMILL|MILL|REAMER|GOMB\\w*|LETORO|SULLYESZTO)', no = '(?![\\d.]*\\s*(?:[\\d\\/X*°]|FOK|DEG|ELU|FOG))';   // „FURO 8.5”, „20-AS MARO”, „MARO 12MM”; a „12/7.5” és a „90 FOK” nem az
  const dia = d ? +d[1] : menet && m ? +m[1] : at(`${kind}\\s+${num}${no}`) || at(`(?:^|\\s)${num}(?:\\s*MM|-?\\s*[AEO]S)?\\s+(?:\\w+\\s+)?\\w*${kind}`) || at(`(?:^|\\s)${num}\\s*MM`);
  if (!(dia > 0 && dia < 400)) return null;
  if (/LETOR|FOKOS|SULLYESZT|CHAMF|KUPOS/.test(s)) { const a = /(?:^|\s)(60|82|90|100|118|120)\s*(?:FOK|°|DEG)?(?:\s|$)/.exec(s.replace(d ? d[0] : '', ' ')); return { dia, shape: 'chamfer', param: a ? +a[1] : 90 }; }
  if (/GOMB|BALL/.test(s)) return { dia, shape: 'ball' };
  if (/MENET|TAP|DORZS|REAM|MARO|MILL/.test(s)) return { dia, shape: 'flat' };
  return /FUR|DRILL/.test(s) ? { dia, shape: 'drill', param: 118 } : { dia, shape: 'flat' };
}

// a programban szereplő szerszámok neve: szám -> szöveg. Sorrend: a hívás sora, a szerszámlista („(T10 FURO D25)” külön sorban), végül a hívás előtti megjegyzéssor
export function toolNotes(texts, mode) {
  const lathe = mode === 'lathe', A = new Map(), B = new Map(), C = new Map(), put = (m, t, s) => { s = clean(s); if (t > 0 && s && !m.has(t)) m.set(t, s); };
  const id = t => (lathe ? toolNum('T' + t) : parseInt(t, 10));
  for (const text of texts) {
    let prev = '', next = 0;
    for (const raw of String(text || '').split('\n')) {
      if (raw.indexOf('T') < 0 && raw.indexOf('t') < 0 && !/M0?6/i.test(raw)) { const q = /^\s*(?:N\d+)?\s*\(([^()]*)\)\s*$/.exec(raw); if (q || raw.trim()) prev = q ? q[1] : ''; continue; }
      const cs = [...raw.matchAll(/\(([^()]*)\)/g)].map(q => q[1]), code = raw.replace(/\([^()]*\)/g, ' ').replace(/;.*$/, ' ').toUpperCase(), only = !code.replace(/N\d+/, '').trim();
      if (only) { const q = cs.length === 1 && /^\s*T(\d+)[\s.:=-]+(\S.*)$/i.exec(cs[0]); if (q) put(B, id(q[1]), q[2]); prev = cs.length ? cs.join(' ') : prev; continue; }
      const T = [...code.matchAll(/(?<![A-Z#])T(\d+)/g)].map(q => q[1]), m6 = /M0?6(?!\d)/.test(code), macro = /IF|WHILE|#\d+\s*=/.test(code);
      if (!macro && (lathe ? T.length : m6)) {
        const t = lathe ? id(T[0]) : T.length ? id(T[0]) : next, note = cs.join(' ');
        if (note) put(A, t, note); else if (prev && (lathe || guessMillTool(prev))) put(C, t, prev);
      }
      if (T.length) next = id(T[T.length - 1]); prev = '';
    }
  }
  for (const m of [B, C]) for (const [t, s] of m) if (!A.has(t)) A.set(t, s);
  return A;
}
