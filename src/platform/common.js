// Alprogram fájlnév-jelöltek: O0004, O4, 0004, O0004.NC ...
export function subNames(num) {
  if (typeof num === 'string') { const ex = ['', '.NC', '.nc', '.txt', '.TXT', '.ISO', '.iso', '.PRG', '.prg', '.EIA', '.eia', '.MIN', '.min']; return ex.map(e => num + e); }
  const p4 = String(num).padStart(4, '0');
  const bases = [`O${p4}`, `O${num}`, p4, String(num)];
  const exts = ['', '.NC', '.nc', '.txt', '.TXT', '.ISO', '.iso', '.PRG', '.prg', '.EIA', '.eia', '.MIN', '.min'];
  const out = [];
  for (const b of bases) for (const e of exts) out.push(b + e);
  return out;
}

// a program száma a fájl tartalmából (O1234, :1234, <O1234…>) vagy a fájlnévből
export function progNumOf(text, name) {
  const m = /^[ \t]*%?[ \t]*(?:<\s*O?0*(\d+)[^>]*>|[O:]0*(\d+))/im.exec(text || '');
  if (m) return parseInt(m[1] ?? m[2], 10);
  const n = /O?0*(\d+)/i.exec(String(name || '').replace(/\.[^.]*$/, ''));
  return n ? parseInt(n[1], 10) : null;
}
// alprogram-keresés: a fájlnevek indexe egy mappában -> a keresett számok
export function matchSubs(items, nums) {
  const files = items.filter(i => !i.dir && !i.name.startsWith('.'));
  const names = new Map(files.map(i => [i.name.toUpperCase(), i.name]));
  const hit = new Map();
  for (const n of nums) for (const nm of subNames(n)) { const real = names.get(nm.toUpperCase()); if (real) { hit.set(n, real); break; } }
  // lazább egyezés a fájlnévben: O0002_BAL.NC, 0002 alprogram.txt, O2-RAGASZTO …
  const rest = nums.filter(n => !hit.has(n));
  if (rest.length) for (const f of files) {
    const m = /^[O:]?0*(\d{1,5})(?![\d])/i.exec(f.name);
    if (m) { const k = parseInt(m[1], 10); if (rest.includes(k) && !hit.has(k)) hit.set(k, f.name); }
  }
  return hit;
}
// a fájlnév alapján nem talált számokhoz: a mappa fájljainak tartalmát nézzük (O-szám a fájl elején)
export async function scanDirByContent(cache, key, items, nums, read) {
  const files = items.filter(i => !i.dir && !i.name.startsWith('.')).slice(0, 600);
  const sig = files.map(f => f.name).join('|');
  let idx = cache.get(key);
  if (!idx || idx.sig !== sig) {
    idx = { sig, map: new Map() };
    for (const f of files) {
      if (/\.(png|jpe?g|gif|bmp|pdf|zip|rar|7z|exe|dll|docx?|xlsx?|mp4|avi)$/i.test(f.name)) continue;
      try {
        const t = await read(f.name); const head = String(t).slice(0, 4000);
        const n = progNumOf(head, null); if (n != null && !idx.map.has(n)) idx.map.set(n, { name: f.name, text: t });
        const nm = /^[ \t]*%?[ \t]*<\s*([^<>]*?)\s*>/m.exec(head); if (nm && !idx.map.has(nm[1].toUpperCase())) idx.map.set(nm[1].toUpperCase(), { name: f.name, text: t });   // Mazak programnév
      } catch { /* */ }
    }
    cache.set(key, idx);
  }
  const out = new Map();
  for (const n of nums) if (idx.map.has(n)) out.set(n, idx.map.get(n));
  return out;
}

export const APP_DIR = 'CNC-Editor';
// a ChipLine beállításai külön fájlban vannak; az Eszterga CNC Editor settings.json fájljából csak olvas (első indításkor)
export const SETTINGS_FILE = 'chipline.json', OLD_SETTINGS_FILE = 'settings.json';
export function oldSettings(s) {
  if (!s || typeof s !== 'object') return null;
  const keep = {}; for (const k of ['machines', 'machine', 'lastMachine', 'accessTrees', 'subMemory', 'cutCalc', 'fontSize', 'hLatheAdded', 'mtvAdded', 'mtAdded', 'millAdded']) if (s[k] !== undefined) keep[k] = s[k];
  return keep;
}
// gépnévből biztonságos mappanév (nincs / \\ : * ? " < > |, nincs .. és vezérlőkarakter)
export function safeName(s) {
  const t = String(s ?? '').replace(/[\/\\:*?"<>|\x00-\x1f]/g, '_').replace(/^\.+$/, '_').trim().slice(0, 120);
  return t || '_';
}
export function sideDir(side) { return side === 'P' ? 'programok' : side === 'L' ? 'bal' : 'jobb'; }
// gépek listája: ['Eszterga 1', …] vagy [{ id, dirs: ['L','R'] | ['P'] }]
export function libDirs(machines) { return machines.map(m => typeof m === 'string' ? { id: m, dirs: ['L', 'R'] } : { id: m.id, dirs: m.dirs || ['L', 'R'] }); }
