// Legutóbbi fájlok: csak ezen a gépen tárolva (a hely és a fájl neve), a beállításfájlba nem kerül
const KEY = 'chipline-recent', MAX = 12;
const keyOf = r => (r && ((r.tree && r.tree + '|' + r.path) || r.path || r.uri)) || null;
export function recentFiles() { try { const L = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(L) ? L.filter(q => q && q.name && keyOf(q.ref)) : []; } catch { return []; } }
const put = L => { try { localStorage.setItem(KEY, JSON.stringify(L.slice(0, MAX))); } catch { /* */ } };
export const putRecent = put;
export const clearRecent = () => put([]);
export function dropRecent(ref) { const k = keyOf(ref); put(recentFiles().filter(q => keyOf(q.ref) !== k)); }
// csak az újra megnyitható helyek (a böngésző fájljai és a példák nem azok)
export function addRecent(name, ref, side) {
  if (!name || !ref || !/^(path|tree|uri)$/.test(ref.type) || !keyOf(ref)) return;
  const k = keyOf(ref), { type, path, tree, uri, dir } = ref; put([{ name, side, ref: JSON.parse(JSON.stringify({ type, path, tree, uri, dir, name })) }, ...recentFiles().filter(q => keyOf(q.ref) !== k)]);
}
export async function openRecent(app, q) {
  const S = app.activeSides(), side = S.includes(q.side) ? q.side : app.focusSide(); let text;
  try { text = await app.platform.readRef(q.ref); }
  catch (e) {
    if (await app.confirm('A fájl nem nyitható meg', `${q.name}: a fájl nincs a helyén, vagy nincs hozzá engedély. Kivegyem a listából?`.replace(/[<>&]/g, ' '))) dropRecent(q.ref); return;
  }
  return app.loadDoc(side, q.name, text, q.ref);
}
