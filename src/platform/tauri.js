// Windows-változat (Tauri + WebView2): ugyanazt a „cncNative” hidat adja, mint az Electron preload,
// így a felület többi része (ElectronPlatform) változatlanul működik.
const T = () => window.__TAURI__;

let askClose = null;   // bezárás kérdéssel (az ablak X gombja és a Kilépés is ezt hívja)

export function isTauri() { return !!(window.__TAURI__ && window.__TAURI__.core); }

export function makeTauriNative() {
  const invoke = (cmd, args) => T().core.invoke(cmd, args || {});
  const WIN = /Windows/i.test(navigator.userAgent);
  const SEP = WIN ? '\\' : '/';
  const SPLIT = WIN ? /[\\/]+/ : /\/+/;
  function normalize(p) {
    p = String(p || '');
    if (!p) return '.';
    let prefix = '';
    if (WIN && /^[\\/]{2}[^\\/]/.test(p)) prefix = '\\\\';
    else if (WIN && /^[A-Za-z]:/.test(p)) { prefix = p.slice(0, 2); p = p.slice(2); if (/^[\\/]/.test(p)) prefix += SEP; }
    else if (/^[\\/]/.test(p)) prefix = SEP;
    const out = [];
    for (const s of p.split(SPLIT)) {
      if (!s || s === '.') continue;
      if (s === '..') { if (out.length && out[out.length - 1] !== '..') out.pop(); else if (!prefix) out.push('..'); continue; }
      out.push(s);
    }
    return (prefix + out.join(SEP)) || '.';
  }
  const join = (...parts) => normalize(parts.filter(x => x !== '' && x != null).join(SEP));
  const trimEnd = (p) => { p = String(p || ''); while (p.length > 1 && SPLIT.test(p[p.length - 1]) && !(WIN && /^[A-Za-z]:[\\/]$/.test(p))) p = p.slice(0, -1); return p; };
  const basename = (p) => { const m = trimEnd(p).split(SPLIT); return m[m.length - 1] || ''; };
  function dirname(p) {
    p = trimEnd(p);
    const i = Math.max(p.lastIndexOf('/'), WIN ? p.lastIndexOf('\\') : -1);
    if (i < 0) return WIN && /^[A-Za-z]:/.test(p) ? p.slice(0, 2) + SEP : '.';
    if (i === 0) return SEP;
    if (WIN && i === 2 && /^[A-Za-z]:/.test(p)) return p.slice(0, 3);
    return p.slice(0, i);
  }
  return {
    kind: 'tauri',
    quit: () => askClose && askClose(),
    getConfig: () => invoke('get_config'),
    setConfig: (c) => invoke('set_config', { c }),
    defaultFolder: () => invoke('default_folder'),
    readAppFile: (name) => invoke('read_app_file', { name }),
    readFile: (p, enc) => invoke('read_file', { p, enc }),
    writeFile: (p, text, enc) => invoke('write_file', { p, text: String(text), enc }),
    mkdirp: (p) => invoke('mkdirp', { p }),
    listDir: (p) => invoke('list_dir', { p }),
    openFile: (dir) => invoke('open_file', { dir }),
    openFiles: (dir) => invoke('open_files', { dir }),
    saveFile: (dir, name) => invoke('save_file', { dir, name }),
    pickFolder: (title) => invoke('pick_folder', { title }),
    requestAccess: (p) => invoke('request_access', { p }),
    showInFolder: (p) => invoke('show_in_folder', { p }),
    pathForFile: () => '',              // a behúzott fájlok útvonala a Tauri saját eseményéből jön (lent)
    join, basename, dirname,
  };
}

// fájlbehúzás és bezárás – a program indulása után
export function bindTauriWindow(app) {
  const ev = T().event, invoke = T().core.invoke;
  ev.listen('tauri://drag-drop', (e) => {
    const p = e.payload || {}; const paths = p.paths || [];
    if (!paths.length) return;
    const r = window.devicePixelRatio || 1;
    const x = ((p.position && p.position.x) || 0) / r, y = ((p.position && p.position.y) || 0) / r;
    const el = document.elementFromPoint(x, y);
    const pane = el && el.closest && el.closest('[data-side]');
    const side = pane ? pane.dataset.side : 'L';
    const uris = paths.map(f => 'file:///' + String(f).replace(/\\/g, '/').replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/').replace(/^([A-Za-z])%3A/, '$1:')).join('\n');
    app.openDropped(side, [], uris);
  });
  askClose = async () => {
    const dirty = ['L', 'R'].some(s => (app.tabs[s] || []).some(d => d.dirty));
    if (!dirty || await app.confirm('Nem mentett változás', 'Van nem mentett program. A munkamenet (a nem mentett módosításokkal együtt) megmarad, következő indításkor folytathatod. Kilépsz?')) {
      if (app.saveSessionNow) { try { app.saveSessionNow(); } catch { /* */ } }
      invoke('close_confirmed');
    }
  };
  ev.listen('chipline-close', () => askClose());
  // fejlesztői önteszt (CHIPLINE_SELFTEST=1)
  invoke('selftest_enabled').then(on => { if (on) import('./tauri-selftest.js').then(m => m.run(app)).catch(e => invoke('selftest_report', { text: 'ÖNTESZT HIBA: ' + e })); });
}
