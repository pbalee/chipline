// LemonNC – asztali változat (Windows, Arch Linux)
const { app, BrowserWindow, ipcMain, dialog, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs/promises');

// Hordozható mód (Windows): minden adat a program .exe-je mellé kerül.
//  - hordozható .exe: PORTABLE_EXECUTABLE_DIR (az .exe mappája)
//  - zip változat: a kicsomagolt mappa (process.execPath mellett)
const fsSync = require('fs');
function exeDir() {
  if (process.env.PORTABLE_EXECUTABLE_DIR) return process.env.PORTABLE_EXECUTABLE_DIR;
  if (process.platform === 'win32' && app.isPackaged) return path.dirname(process.execPath);
  return null;
}
function writable(dir) {
  try { fsSync.mkdirSync(dir, { recursive: true }); const t = path.join(dir, '.irasteszt'); fsSync.writeFileSync(t, 'x'); fsSync.unlinkSync(t); return true; } catch { return false; }
}
const PORTABLE_DIR = (() => { const d = exeDir(); return d && writable(path.join(d, 'CNC-Editor')) ? d : null; })();
if (PORTABLE_DIR) {
  // a program saját belső adatai (ablakbeállítás, gyorsítótár) is az .exe mellé
  const sys = path.join(PORTABLE_DIR, 'CNC-Editor', '.rendszer');
  app.setPath('userData', sys);
  app.setPath('sessionData', sys);
  app.setPath('crashDumps', path.join(sys, 'crash'));
  // Windowson rejtett mappa legyen
  if (process.platform === 'win32') { try { fsSync.mkdirSync(sys, { recursive: true }); require('child_process').execFile('attrib', ['+h', sys], () => {}); } catch { /* */ } }
} else {
  // a program régi neve ChipLine volt: a beállítások, a jóváhagyott mappák és a munkamenet ott maradnak, ahol eddig
  const sys = path.join(app.getPath('appData'), 'ChipLine');
  app.setPath('userData', sys);
  app.setPath('sessionData', sys);
}

const cfgPath = () => path.join(app.getPath('userData'), 'config.json');

async function readCfg() { try { return JSON.parse(await fs.readFile(cfgPath(), 'utf8')); } catch { return {}; } }

// ---- Fájlhozzáférés korlátozása ----
// A felület csak olyan mappákban olvashat/írhat, amelyeket a felhasználó maga választott ki
// (megnyitás/mentés ablak, mappaválasztó, behúzott fájl, engedélykérő ablak), valamint a program
// saját adatmappájában (…/CNC-Editor). Jóváhagyott mappát CSAK a fő folyamat ad hozzá, mindig
// a felhasználó natív ablakban tett választása alapján – a felület nem tud mappát „bejelenteni”.
// A jóváhagyott mappák listája a userData mappában van, amelyet a felület nem érhet el.
const rootsPath = () => path.join(app.getPath('userData'), 'approved-folders.json');
const defaultFolder = () => PORTABLE_DIR || app.getPath('documents');
const WIN = process.platform === 'win32';
let roots = null;
const norm = (p) => { const r = path.resolve(String(p)); return WIN ? r.toLowerCase() : r; };
const inside = (n, r) => n === r || n.startsWith(r.endsWith(path.sep) ? r : r + path.sep);
// valódi útvonal (szimbolikus linkek feloldva); nem létező fájlnál a legközelebbi létező szülőből
async function real(p) {
  let cur = path.resolve(String(p)); const rest = [];
  for (let i = 0; i < 64; i++) {
    try { return norm(path.join(await fs.realpath(cur), ...rest.reverse())); }
    catch { const up = path.dirname(cur); if (up === cur) return norm(p); rest.push(path.basename(cur)); cur = up; }
  }
  return norm(p);
}
// gyökér, rendszermappa vagy a saját home teljes egésze nem hagyható jóvá
function tooBroad(n) {
  if (n === norm(path.parse(n).root)) return true;
  if (n === norm(require('os').homedir())) return true;
  const sys = WIN ? ['c:\\windows', 'c:\\program files', 'c:\\program files (x86)', 'c:\\programdata']
    : ['/etc', '/usr', '/bin', '/sbin', '/lib', '/lib64', '/boot', '/dev', '/proc', '/sys', '/root', '/var', '/opt', '/run', '/srv'];
  if (sys.some(x => inside(n, x)) && !/^\/run\/media\//.test(n)) return true;   // /run/media/<user>/<pendrive> mehet
  return false;
}
async function loadRoots() {
  if (roots) return roots;
  roots = new Set();
  let fresh = false;
  try { for (const r of JSON.parse(await fs.readFile(rootsPath(), 'utf8'))) if (typeof r === 'string' && !tooBroad(r)) roots.add(r); }
  catch { fresh = true; }
  if (fresh) {
    // első indítás ezzel a verzióval: csak a fő folyamat saját config.json-jában tárolt adatmappa kerül át
    const cfg = await readCfg();
    if (typeof cfg.dataFolder === 'string' && path.isAbsolute(cfg.dataFolder)) { const n = await real(path.join(cfg.dataFolder, 'CNC-Editor')); if (!tooBroad(n)) roots.add(n); }
    await saveRoots();
  }
  return roots;
}
async function saveRoots() { try { await fs.mkdir(path.dirname(rootsPath()), { recursive: true }); await fs.writeFile(rootsPath(), JSON.stringify([...roots], null, 1)); } catch { /* */ } }
async function approve(dir) {
  await loadRoots();
  const n = await real(dir);
  if (tooBroad(n)) return false;
  if (!roots.has(n)) { roots.add(n); await saveRoots(); }
  return true;
}
function bad(p) { return typeof p !== 'string' || !p || p.length > 4096 || p.includes('\0') || !path.isAbsolute(p); }
async function allowed(p) {
  if (bad(p)) return false;
  const n = await real(p);
  // a program belső mappája (userData: beállítás, jóváhagyott mappák) soha nem érhető el a felületről
  if (inside(n, await real(app.getPath('userData')))) return false;
  const own = await real(path.join(defaultFolder(), 'CNC-Editor'));
  for (const r of [own, ...(await loadRoots())]) if (inside(n, r)) return true;
  return false;
}
class AccessError extends Error { constructor(p) { super('NINCS_ENGEDÉLY: A program ehhez a helyhez nem fér hozzá: ' + p); this.code = 'EACCESS_APP'; } }
async function guard(p) { if (!(await allowed(p))) throw new AccessError(p); }
ipcMain.on('approveDropped', (_e, p) => { if (!bad(p)) approve(path.dirname(p)); });
// a felhasználó natív ablakban engedélyez egy mappát (pl. régi munkamenetből visszatöltött fájl mentésekor)
ipcMain.handle('requestAccess', async (e, p) => {
  if (bad(p)) return false;
  const win = BrowserWindow.fromWebContents(e.sender);
  const dir = path.dirname(p);
  const r = dialog.showMessageBoxSync(win, { type: 'question', buttons: ['Mappa kiválasztása', 'Mégse'], defaultId: 0, cancelId: 1, title: 'Hozzáférés kell',
    message: 'A program ehhez a mappához még nem kapott engedélyt:\n' + dir + '\n\nA biztonság miatt csak az általad kiválasztott mappákban dolgozik. Kiválasztod ezt a mappát?' });
  if (r !== 0) return false;
  const d = await dialog.showOpenDialog(win, { defaultPath: dir, properties: ['openDirectory'], title: 'Engedélyezett mappa: ' + dir });
  if (d.canceled || !d.filePaths[0]) return false;
  await approve(d.filePaths[0]);
  return allowed(p);
});

// a telepített betűtípusok neve (Linux, macOS: fontconfig); máshol a felület a böngészőmotortól kéri
ipcMain.handle('listFonts', () => new Promise(ok => { if (process.platform === 'win32') return ok([]); require('child_process').execFile('fc-list', [':', 'family'], { timeout: 8000, maxBuffer: 8e6 }, (e, out) => ok(e ? [] : [...new Set(String(out).split('\n').flatMap(l => l.split(',')).map(n => n.replace(/\\/g, '').trim()).filter(n => n && n.length < 100))].slice(0, 5000))); }));

function createWindow() {
  const win = new BrowserWindow({
    width: 1500, height: 900, minWidth: 700, minHeight: 500,
    title: 'LemonNC', backgroundColor: '#081226',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, '..', 'www', 'index.html'));
  // nem mentett változás: a böngészős beforeunload kérdést itt natív ablakkal kérdezzük
  win.webContents.on('will-prevent-unload', (e) => {
    const r = dialog.showMessageBoxSync(win, { type: 'question', buttons: ['Kilépés mentés nélkül', 'Mégse'], defaultId: 1, cancelId: 1, title: 'Nem mentett változás', message: 'Van nem mentett program. A munkamenet (a nem mentett módosításokkal együtt) megmarad, következő indításkor folytathatod. Kilépsz?' });
    // will-prevent-unload: az e.preventDefault() itt FELÜLBÍRÁLJA a beforeunload tiltást,
    // vagyis engedi a bezárást (Electron dokumentáció). 0 = „Kilépés mentés nélkül” → bezár, 1 = „Mégse” → marad.
    if (r === 0) e.preventDefault();
  });
  // behúzott fájl / link soha ne cserélje le az ablak tartalmát (a megnyitást a felület intézi)
  // (kivétel: a program saját magát újratöltheti, ez kell a „Minden visszaállítása” művelethez)
  win.webContents.on('will-navigate', (e, url) => { if (String(url || e.url).split('#')[0] !== win.webContents.getURL().split('#')[0]) e.preventDefault(); });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F12') win.webContents.toggleDevTools();
  });
}

ipcMain.handle('quit', e => { const w = BrowserWindow.fromWebContents(e.sender); if (w) w.close(); });   // Fájl → Kilépés: ugyanaz, mint az ablak bezárása
ipcMain.handle('getConfig', () => readCfg());
ipcMain.handle('setConfig', async (_e, c) => { await fs.mkdir(path.dirname(cfgPath()), { recursive: true }); await fs.writeFile(cfgPath(), JSON.stringify(c, null, 2)); });
ipcMain.handle('defaultFolder', () => defaultFolder());
// a programmal szállított szövegfájl (pl. licencjegyzék) – csak a www mappából, csak fájlnév
ipcMain.handle('readAppFile', (_e, name) => fs.readFile(path.join(__dirname, '..', 'www', path.basename(String(name))), 'utf8'));
ipcMain.handle('readAppFileBin', (_e, name) => fs.readFile(path.join(__dirname, '..', 'www', path.basename(String(name)))));
const ENC = new Set(['latin1', 'utf8', 'utf-8']);
const enc = (e) => (ENC.has(e) ? e : 'latin1');
// NC programok: latin1 (bájthű olvasás/írás), beállítások: utf8
ipcMain.handle('readFile', async (_e, p, e) => { await guard(p); return fs.readFile(p, enc(e)); });
ipcMain.handle('writeFile', async (_e, p, text, e) => { await guard(p); await fs.mkdir(path.dirname(p), { recursive: true }); await fs.writeFile(p, String(text), enc(e)); });
ipcMain.handle('mkdirp', async (_e, p) => { await guard(p); return fs.mkdir(p, { recursive: true }); });
ipcMain.handle('listDir', async (_e, p) => { await guard(p); return (await fs.readdir(p, { withFileTypes: true })).map(d => ({ name: d.name, dir: d.isDirectory() })); });
// Linuxon nincs szűrő: ott a „Minden fájl” csak a pontot tartalmazó neveket mutatja (*.*), a kiterjesztés nélküli programok (O0001) kimaradnának
ipcMain.handle('openFile', async (e, dir) => {
  const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { defaultPath: dir, properties: ['openFile'], ...(WIN ? { filters: [{ name: 'Minden fájl', extensions: ['*'] }, { name: 'NC programok', extensions: ['nc', 'txt', 'iso', 'prg', 'cnc', 'tap'] }] } : {}) });
  if (r.canceled) return null; await approve(path.dirname(r.filePaths[0])); return r.filePaths[0];
});
ipcMain.handle('openFiles', async (e, dir) => {
  const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { defaultPath: dir, properties: ['openFile', 'multiSelections'], title: 'Alprogramok kiválasztása (több is)' });
  if (r.canceled) return []; for (const f of r.filePaths) await approve(path.dirname(f)); return r.filePaths;
});
ipcMain.handle('saveFile', async (e, dir, name) => {
  const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), { defaultPath: path.join(dir || app.getPath('documents'), name || 'O0001') });
  if (r.canceled || !r.filePath) return null; await approve(path.dirname(r.filePath)); return r.filePath;
});
// a program mappája a fájlkezelőben, a fájl kijelölve (csak engedélyezett mappa)
ipcMain.handle('showInFolder', async (_e, p) => { await guard(p); shell.showItemInFolder(path.resolve(p)); });
ipcMain.handle('pickFolder', async (e, title) => {
  const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { properties: ['openDirectory', 'createDirectory'], title: title || 'Adatmappa (ebben jön létre a CNC-Editor mappa)' });
  if (r.canceled) return null;
  // adatmappa választás (cím nélkül): csak a benne létrejövő CNC-Editor mappa kap engedélyt; egyéb mappaválasztás: a választott mappa
  await approve(title ? r.filePaths[0] : path.join(r.filePaths[0], 'CNC-Editor'));
  return r.filePaths[0];
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
