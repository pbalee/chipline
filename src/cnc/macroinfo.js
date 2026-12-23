// Makróváltozók nevei és javasolt értékei a program megjegyzéseiből
// Felismert minták:
//   #510=#510+1(T5 FURO DARABSZAM)              -> név
//   (#120 ANYAGVASTAGSAG)                        -> név
//   (#130=150.0 LAPKA CSUCS TAVOLSAG)            -> név + javasolt érték
//   #650=-325.008 (X)                           -> név "X" (rövid), konstans érték
//   #3000=100 (ROSSZ_SZERSZAMHOSSZ)             -> riasztás szövege (nem név)
export function macroInfo(texts) {
  const info = new Map(); // n -> { name, suggest, srcLine }
  const put = (n, name, suggest) => {
    if (n === 3000 || n === 0) return;
    const r = info.get(n) || {};
    if (name && (!r.name || r.name.length < 3 && name.length >= 3)) r.name = name.trim();
    if (suggest != null && r.suggest == null) r.suggest = suggest;
    info.set(n, r);
  };
  for (const text of texts) {
    if (!text) continue;
    for (const raw of text.split('\n')) {
      // (#130=150.0 NEV) vagy (#120 NEV)
      for (const m of raw.matchAll(/\(\s*#(\d+)\s*(?:=\s*([-+]?\d*\.?\d+))?\s+([^)]*?)\s*\)/g)) {
        put(parseInt(m[1], 10), m[3], m[2] != null ? parseFloat(m[2]) : null);
      }
      // #570=#570+1(NEV) / #650=-325.008 (X)
      const m = /^\s*(?:N\d+\s*)?#(\d+)\s*=\s*([^(;]*?)\s*\(([^)]*)\)/.exec(raw);
      if (m) {
        const n = parseInt(m[1], 10); const val = m[2].trim();
        const name = m[3].trim();
        if (name && !/^#?\d/.test(name)) put(n, name, null);
        if (/^[-+]?\d*\.?\d+$/.test(val)) { /* konstans: a program maga adja */ }
      }
    }
  }
  return info;
}

// Csoportok a táblázathoz
export function varGroup(n) {
  if (n >= 1 && n <= 33) return 'local';
  if (n >= 100 && n <= 199) return 'common';
  if (n >= 500 && n <= 999) return 'keep';
  if (n >= 100000 && n <= 199999) return 'common';
  if (n >= 500000 && n <= 999999) return 'keep';
  return 'sys';
}
export const GROUP_NAMES = { all: 'Mind', used: 'A programban használt', missing: 'Hiányzó érték', local: 'Helyi #1–33', common: 'Közös #100–199', keep: 'Tartós #500–999', sys: 'Rendszer (#1000-től)' };
