// Szerszámok a program megjegyzéseiből: a szerszámhívás sorában lévő zárójeles szöveg lesz a szerszám neve,
// és ebből jön az átmérő, a csúcs alakja (maró) és a lapka alakja (eszterga, lásd lathetool.js).
import { toolKey, baseKey } from './lathetool.js';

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

// zárójeles megjegyzések egy sorban, az egymásba ágyazottak egyben: [kezdet, vég, szöveg]
function notesIn(raw) {
  const out = []; let d = 0, a = 0; for (let i = 0; i < raw.length; i++) { const c = raw[i]; if (c === '(') { if (!d++) a = i; } else if (c === ')' && d && !--d) out.push([a, i + 1, raw.slice(a + 1, i)]); }
  if (d) out.push([a, raw.length, raw.slice(a + 1)]); return out;
}
const LEAD = /^\s*T\d+(?=[\s.:=-])[\s.:=-]*/i;
// a szerszámokhoz tartozó sorok: k: 'call' a hívás sora, 'list' a felsorolás („(T10 FURO D25)” külön sorban), 'prev' a hívás fölötti megjegyzés; a zárójelek helye from–to
function toolLines(text, mode) {
  const lathe = mode === 'lathe', id = t => (lathe ? toolKey('T' + t) : parseInt(t, 10)), out = []; let prev = null, next = 0, line = -1;
  for (const raw of String(text || '').split('\n')) {
    line++; if (!/[tT(]|M0?6/i.test(raw)) { if (raw.trim()) prev = null; continue; }
    const cs = notesIn(raw); let code = ''; { let p = 0; for (const [a, b] of cs) { code += raw.slice(p, a) + ' '; p = b; } code = (code + raw.slice(p)).replace(/;.*$/, ' ').toUpperCase(); }
    const note = cs.map(q => q[2]).join(' '), at = cs.length ? { from: cs[0][0], to: cs[cs.length - 1][1] } : {};
    if (!code.replace(/N\d+/, '').trim()) { if (!cs.length) continue; const q = cs.length === 1 && /^\s*T(\d+)[\s.:=-]+\S/i.exec(cs[0][2]); if (q) out.push({ k: 'list', t: id(q[1]), line, note, ...at }); prev = { line, note, ...at }; continue; }
    const T = [...code.matchAll(/(?<![A-Z#])T(\d+)/g)].map(q => q[1]), m6 = /M0?6(?!\d)/.test(code), macro = /IF|WHILE|#\d+\s*=/.test(code);
    if (!macro && (lathe ? T.length : m6)) {
      const t = T.length ? id(T[0]) : next; if (t > 0) { out.push({ k: 'call', t, line, note, off: lathe && /\d00$/.test(T[0]), ...at }); if (!note && prev && prev.note && (lathe || guessMillTool(prev.note))) out.push({ k: 'prev', t, ...prev }); }
    }
    if (T.length) next = id(T[T.length - 1]); prev = null;
  }
  return out;
}

// a programban szereplő szerszámok neve: szám -> szöveg. Sorrend: a hívás sora, a szerszámlista, végül a hívás előtti megjegyzéssor
export function toolNotes(texts, mode) {
  const L = texts.flatMap(t => toolLines(t, mode)), A = new Map();
  for (const k of ['call', 'list', 'prev']) for (const q of L) { const s = q.k === k && q.t > 0 && clean(q.note); if (s && !A.has(q.t)) A.set(q.t, s); }
  if (mode === 'lathe') for (const [t, s] of [...A]) if (!A.has(baseKey(t))) A.set(baseKey(t), s);
  return A;
}

// a vezérlő csak ékezet nélküli nagybetűt ismer, és a zárójel lezárná a megjegyzést
export const ncNote = s => plain(String(s || '').replace(/[Øø]/g, 'D')).replace(/[()[\]{};%]/g, ' ').replace(/[^\x20-\x7e]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
// a t szerszám nevének átírása a programban: { text, n (átírt sorok), name }; null: ebben a szövegben nincs ilyen szerszám. A más szövegű (például műveletet leíró) megjegyzések maradnak
export function renameTool(text, mode, t, name) {
  name = ncNote(name); if (!name) return null; let L = toolLines(text, mode).filter(q => q.t === t); if (!L.length && mode === 'lathe') L = toolLines(text, mode).filter(q => baseKey(q.t) === t); if (!L.some(q => q.k === 'call')) return null;
  const old = toolNotes([text], mode).get(L[0].t), R = String(text).split('\n'), hit = L.filter(q => old && clean(q.note) === old), done = new Set();
  for (const q of hit) { if (done.has(q.line)) continue; done.add(q.line); const s = R[q.line], lead = (LEAD.exec(s.slice(q.from + 1, q.to)) || [''])[0]; R[q.line] = `${s.slice(0, q.from)}(${lead}${name})${s.slice(q.to)}`; }
  if (!hit.length) { const q = L.find(q => q.k === 'call' && !q.off) || L.find(q => q.k === 'call'), m = /^(.*?)(\s*;?\s*)$/.exec(R[q.line]); R[q.line] = `${m[1]}(${name})${m[2]}`; done.add(q.line); }
  return { text: R.join('\n'), n: done.size, name };
}
