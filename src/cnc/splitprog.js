// A vezérlőről egyetlen fájlba kimentett összes program (pl. Fanuc „ALL-PROG.TXT”) szétválogatása.
// Új program ott kezdődik, ahol a sor elején O és szám (O0001), :szám vagy <NÉV> áll; megjegyzésben vagy sor közben nem.
const HEAD = /^[ \t]*%?[ \t]*(?:(O\d+)(?![\d.])|:(\d+)(?![\d.])|<([^<>]+)>)/i;
const fileName = s => s.replace(/[\/\\:*?"<>|\x00-\x1f]/g, '_').trim().replace(/^\.+/, '_').slice(0, 100) || '_';

/** -> { programs: [{ name, title, lines, text, dup }], cut: a fájl vége hiányozhat (nincs záró %), stray: programhoz nem tartozó sorok száma } */
export function splitPrograms(src) {
  // a soros átvitel vezérlőkarakterei (NUL, DC1–DC4, Ctrl+Z) nem részei a programnak
  const raw = String(src).replace(/[\x00\x11-\x14\x1a]/g, '');
  // a vezérlő LF CR CR sorvéget is küldhet: ez egyetlen sorvég
  const lines = raw.split(/\r*\n\r*|\r/), eol = /\r/.test(raw) ? '\r\n' : '\n';
  const found = []; let cur = null, stray = 0, last = '';
  for (const l of lines) {
    const t = l.trim(); if (t) last = t;
    const m = HEAD.exec(l);
    if (m) { cur = { base: m[1] ? m[1].toUpperCase() : m[2] ? 'O' + m[2] : fileName(m[3]), body: [l.replace(/^[ \t]*%?[ \t]*/, '')] }; found.push(cur); continue; }
    if (t === '%') { cur = null; continue; }          // a program (vagy a teljes adás) vége
    if (/^&F=/i.test(t)) { cur = null; continue; }    // mappajelölés a programok között
    if (cur) cur.body.push(l); else if (t) stray++;
  }
  const used = new Set(), bases = new Set(found.map(p => p.base.toUpperCase()));
  const programs = found.map(({ base, body }) => {
    while (body.length > 1 && !body[body.length - 1].trim()) body.pop();
    let name = base, k = 2; const dup = used.has(name.toUpperCase());
    while (used.has(name.toUpperCase()) || (name !== base && bases.has(name.toUpperCase()))) name = `${base}_${k++}`;
    used.add(name.toUpperCase());
    const c = /\(([^)]*)\)/.exec(body[0]);
    return { name, title: c ? c[1].trim() : '', lines: body.length, text: ['%', ...body, '%', ''].join(eol), dup };
  });
  return { programs, cut: programs.length > 0 && !last.endsWith('%'), stray };
}
