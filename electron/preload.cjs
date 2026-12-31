// Biztonságos híd a webes felület és a fájlrendszer között.
// Sandboxos preload: csak az 'electron' modul érhető el, ezért az útvonal-segédek itt, saját kóddal.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const inv = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);
const WIN = process.platform === 'win32';
const SEP = WIN ? '\\' : '/';
const SPLIT = WIN ? /[\\/]+/ : /\/+/;

function normalize(p) {
  p = String(p || '');
  if (!p) return '.';
  let prefix = '';
  if (WIN && /^[\\/]{2}[^\\/]/.test(p)) prefix = '\\\\';                 // UNC: \\szerver\megosztás
  else if (WIN && /^[A-Za-z]:/.test(p)) { prefix = p.slice(0, 2); p = p.slice(2); if (/^[\\/]/.test(p)) prefix += SEP; }
  else if (/^[\\/]/.test(p) && (WIN || p[0] === '/')) prefix = SEP;
  const out = [];
  for (const s of p.split(SPLIT)) {
    if (!s || s === '.') continue;
    if (s === '..') { if (out.length && out[out.length - 1] !== '..') out.pop(); else if (!prefix) out.push('..'); continue; }
    out.push(s);
  }
  return (prefix + out.join(SEP)) || '.';
}
const join = (...parts) => normalize(parts.filter(x => x !== '' && x != null).join(SEP));
function trimEnd(p) { p = String(p || ''); while (p.length > 1 && SPLIT.test(p[p.length - 1]) && !(WIN && /^[A-Za-z]:[\\/]$/.test(p))) p = p.slice(0, -1); return p; }
function basename(p) { p = trimEnd(p); const m = p.split(SPLIT); return m[m.length - 1] || ''; }
function dirname(p) {
  p = trimEnd(p);
  const i = Math.max(p.lastIndexOf('/'), WIN ? p.lastIndexOf('\\') : -1);
  if (i < 0) return WIN && /^[A-Za-z]:/.test(p) ? p.slice(0, 2) + SEP : '.';
  if (i === 0) return SEP;
  if (WIN && i === 2 && /^[A-Za-z]:/.test(p)) return p.slice(0, 3);
  return p.slice(0, i);
}

contextBridge.exposeInMainWorld('cncNative', {
  listFonts: inv('listFonts'),
  quit: inv('quit'), getConfig: inv('getConfig'), setConfig: inv('setConfig'), defaultFolder: inv('defaultFolder'),
  readAppFile: inv('readAppFile'), readAppFileBin: inv('readAppFileBin'), requestAccess: inv('requestAccess'),
  readFile: inv('readFile'), writeFile: inv('writeFile'), mkdirp: inv('mkdirp'), listDir: inv('listDir'),
  openFile: inv('openFile'), openFiles: inv('openFiles'), saveFile: inv('saveFile'), pickFolder: inv('pickFolder'), showInFolder: inv('showInFolder'),
  // behúzott fájl: a valódi File objektumból kapott útvonalat a fő folyamat is jóváhagyja
  pathForFile: (f) => { try { const p = webUtils.getPathForFile(f) || ''; if (p) ipcRenderer.send('approveDropped', p); return p; } catch { return ''; } },
  join, basename, dirname,
});
