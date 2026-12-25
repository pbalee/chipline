// Android (Capacitor) platform – a saját CncFs natív bővítményen keresztül (Storage Access Framework)
// Így pendrive (USB OTG), memóriakártya és belső tár is elérhető, és az eredeti fájl felülírható.
import { SETTINGS_FILE, OLD_SETTINGS_FILE, oldSettings, APP_DIR, sideDir, subNames, libDirs, matchSubs, scanDirByContent, safeName } from './common.js';
import { registerPlugin } from '@capacitor/core';

const CncFs = registerPlugin('CncFs');

const LS_SETTINGS = 'chipline-settings';
const LS_TREE = 'chipline-tree';

export class AndroidPlatform {
  constructor() {
    this.kind = 'android';
    this.fs = CncFs;
    this.tree = localStorage.getItem(LS_TREE) || null;
    this.treeName = localStorage.getItem(LS_TREE + '-name') || null;
  }
  label() { return 'Android'; }
  quit() { return this.fs.exitApp(); }
  dataFolderLabel() { return this.tree ? (this.treeName || 'kiválasztott mappa') + '/' + APP_DIR : 'nincs kiválasztva – válassz mappát (pl. a memóriakártyán)'; }
  async chooseDataFolder() {
    const r = await this.fs.pickFolder();
    if (!r || !r.uri) return null;
    this.tree = r.uri; this.treeName = r.name || '';
    localStorage.setItem(LS_TREE, this.tree); localStorage.setItem(LS_TREE + '-name', this.treeName);
    await this.fs.ensureDir({ tree: this.tree, path: APP_DIR });
    return this.dataFolderLabel();
  }
  async loadSettings() {
    if (this.tree) {
      const rd = async f => JSON.parse((await this.fs.readPath({ tree: this.tree, path: APP_DIR + '/' + f, enc: 'utf8' })).text);
      try { return await rd(SETTINGS_FILE); } catch { /* */ }
      try { return oldSettings(await rd(OLD_SETTINGS_FILE)); } catch { /* */ }
    }
    try { return JSON.parse(localStorage.getItem(LS_SETTINGS) || 'null'); } catch { return null; }
  }
  async saveSettings(s) {
    const txt = JSON.stringify(s, null, 2);
    localStorage.setItem(LS_SETTINGS, txt);
    if (this.tree) await this.fs.writePath({ tree: this.tree, path: APP_DIR + '/' + SETTINGS_FILE, text: txt, enc: 'utf8' });
  }
  // saját tallózó (ui/filebrowser.js), ha be van kötve; a kiválasztott hely -> megnyitott fájl
  async readPos(p) { return { name: p.name, text: (await this.fs.readPath({ tree: p.tree, path: p.path })).text, ref: { type: 'tree', ...p } }; }
  async openProgram(side) {
    if (this.browse) { const p = await this.browse({ side }); if (p !== 'system') return p ? this.readPos(p) : null; }
    const r = await this.fs.pickFile();
    if (!r || !r.uri) return null;
    return { name: r.name, text: r.text, ref: { type: 'uri', uri: r.uri, name: r.name } };
  }
  async saveProgram(ref, text) {
    if (ref.type === 'uri') await this.fs.writeUri({ uri: ref.uri, text });
    else if (ref.type === 'tree') await this.fs.writePath({ tree: ref.tree, path: ref.path, text });
    return ref;
  }
  async saveProgramAs(name, text, side) {
    if (this.browse) { const p = await this.browse({ save: name, side }); if (p !== 'system') { if (!p) return null; await this.fs.writePath({ tree: p.tree, path: p.path, text }); return { name: p.name, ref: { type: 'tree', ...p } }; } }
    const r = await this.fs.createFile({ name, text });
    if (!r || !r.uri) return null;
    return { name: r.name || name, ref: { type: 'uri', uri: r.uri, name: r.name || name } };
  }
  libPath(machine, side) { return `${APP_DIR}/${safeName(machine)}/${sideDir(side)}`; }
  async ensureLibrary(machines) {
    if (!this.tree) return;
    for (const m of libDirs(machines)) for (const s of m.dirs) await this.fs.ensureDir({ tree: this.tree, path: this.libPath(m.id, s) });
  }
  async listLibrary(machine, side) {
    if (!this.tree) return [];
    const path = this.libPath(machine, side);
    try {
      const r = await this.fs.listDir({ tree: this.tree, path });
      return (r.items || []).filter(i => !i.dir && !i.name.startsWith('.'))
        .map(i => ({ name: i.name, ref: { type: 'tree', tree: this.tree, path: path + '/' + i.name, dir: path, name: i.name } }))
        .sort((a, b) => a.name.localeCompare(b.name));
    } catch { return []; }
  }
  async readRef(ref) {
    if (ref.type === 'tree') return (await this.fs.readPath({ tree: ref.tree, path: ref.path })).text;
    return (await this.fs.readUri({ uri: ref.uri })).text;
  }
  async saveToLibrary(machine, side, name, text) {
    if (!this.tree) throw new Error('Előbb válaszd ki az adatmappát (Beállítások → Adatmappa).');
    const path = this.libPath(machine, side) + '/' + name;
    await this.fs.writePath({ tree: this.tree, path, text });
    return { type: 'tree', tree: this.tree, path, dir: this.libPath(machine, side), name };
  }
  // alprogramok: 1) a főprogram mappája (ha a könyvtárból nyílt), 2) a gép könyvtára, 3) a kiválasztott alprogram-mappák
  // tallózással megnyitott fájl (content://…/document/primary:Mappa/Al/O0001) mappája egy engedélyezett fán belül
  folderInTree(uri, trees) {
    const m = /\/document\/([^/?#]+)/.exec(uri || ''); if (!m) return null;
    const docId = decodeURIComponent(m[1]);
    const host = (/^content:\/\/([^/]+)/.exec(uri) || [])[1];
    for (const t of trees) {
      const tm = /^content:\/\/([^/]+)\/tree\/([^/?#]+)/.exec(t || ''); if (!tm || tm[1] !== host) continue;
      const treeId = decodeURIComponent(tm[2]);
      let rel = null;
      if (docId.startsWith(treeId + '/')) rel = docId.slice(treeId.length + 1);
      else if (treeId.endsWith(':') && docId.startsWith(treeId)) rel = docId.slice(treeId.length);
      if (rel == null) continue;
      const i = rel.lastIndexOf('/');
      return { tree: t, dir: i >= 0 ? rel.slice(0, i) : '' };
    }
    return null;
  }
  async resolveSubs(ref, nums, opt = {}) {
    const out = new Map(); let rest = [...nums]; this.lastSearch = [];
    const dirs = [];
    if (ref && ref.type === 'tree') dirs.push({ tree: ref.tree, dir: ref.dir, label: 'a főprogram mappája' });
    if (ref && ref.type === 'uri') {
      const f = this.folderInTree(ref.uri, [...(opt.trees || []).map(t => t.id), this.tree].filter(Boolean));
      if (f) dirs.push({ ...f, label: 'a főprogram mappája' });
      else this.lastSearch.push({ label: 'a főprogram mappája', dir: 'nincs engedély a mappához', files: 0, noAccess: true });
    }
    if (this.tree && opt.machine) dirs.push({ tree: this.tree, dir: this.libPath(opt.machine, opt.side || 'P'), label: 'a gép könyvtára' });
    for (const d of opt.dirs || []) if (d && d.id) dirs.push({ tree: d.id, dir: '', label: d.label || 'alprogram-mappa' });
    const seen = new Set();
    for (const { tree, dir, label } of dirs) {
      if (!rest.length) break;
      const key = tree + '|' + dir; if (seen.has(key)) continue; seen.add(key);
      let items = [];
      try { items = (await this.fs.listDir({ tree, path: dir })).items || []; } catch { continue; }
      for (const [n, real] of matchSubs(items, rest)) {
        const path = dir ? dir + '/' + real : real;
        try { out.set(n, { text: (await this.fs.readPath({ tree, path })).text, label, name: real, ref: { type: 'tree', tree, path, dir, name: real } }); } catch { /* */ }
      }
      rest = rest.filter(n => !out.has(n));
      if (rest.length && items.length) {
        this._idx = this._idx || new Map();
        const pth = nm => (dir ? dir + '/' + nm : nm);
        const got = await scanDirByContent(this._idx, key, items, rest, async nm => (await this.fs.readPath({ tree, path: pth(nm) })).text);
        for (const [n, v] of got) out.set(n, { text: v.text, label: label + ' (O-szám a fájlban)', name: v.name, ref: { type: 'tree', tree, path: pth(v.name), dir, name: v.name } });
        rest = rest.filter(n => !out.has(n));
      }
      this.lastSearch.push({ label, dir: dir || label, files: items.filter(i => !i.dir).length });
    }
    return out;
  }
  async pickSubFolder(initial) { const r = await this.fs.pickFolder(initial ? { initial } : {}); return r && r.uri ? { id: r.uri, label: r.name || 'alprogram-mappa' } : null; }
  // tárhely-engedély egy felsőbb mappára: utána a tallózott programok mappája is elérhető
  async grantTree(initial) { return this.pickSubFolder(initial); }
  async openPrograms() {
    if (this.browse) { const L = await this.browse({ multi: true }); if (L !== 'system') { const o = []; for (const p of L || []) try { o.push(await this.readPos(p)); } catch { /* */ } return o; } }
    const r = await this.fs.pickFiles();
    return ((r && r.files) || []).map(f => ({ name: f.name, text: f.text, ref: { type: 'uri', uri: f.uri, name: f.name } }));
  }
}
