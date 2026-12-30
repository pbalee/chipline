// Asztali (Electron) platform: Windows és Arch Linux
import { SETTINGS_FILE, OLD_SETTINGS_FILE, oldSettings, APP_DIR, sideDir, subNames, matchSubs, scanDirByContent, safeName } from './common.js';

export class ElectronPlatform {
  constructor(n) { this.kind = 'electron'; this.n = n; this.base = null; }
  async init() {
    const cfg = await this.n.getConfig();
    this.base = cfg.dataFolder || (await this.n.defaultFolder());
  }
  appDir() { return this.n.join(this.base, APP_DIR); }
  label() { return 'Asztali'; }
  quit() { return this.n.quit(); }
  dataFolderLabel() { return this.appDir(); }
  async chooseDataFolder() {
    const p = await this.n.pickFolder();
    if (!p) return null;
    this.base = p;
    const cfg = await this.n.getConfig(); cfg.dataFolder = p; await this.n.setConfig(cfg);
    await this.n.mkdirp(this.appDir());
    return this.dataFolderLabel();
  }
  async loadSettings() {
    if (!this.base) await this.init();
    const rd = async f => JSON.parse(await this.n.readFile(this.n.join(this.appDir(), f), 'utf8'));
    try { return await rd(SETTINGS_FILE); } catch { /* */ }
    try { return oldSettings(await rd(OLD_SETTINGS_FILE)); } catch { return null; }
  }
  async saveSettings(s) {
    await this.n.mkdirp(this.appDir());
    await this.n.writeFile(this.n.join(this.appDir(), SETTINGS_FILE), JSON.stringify(s, null, 2), 'utf8');
  }
  // a tallózó onnan indul, ahol a nyitott program vagy projekt van; ha ilyen nincs, a legutóbb használt mappából
  startDir(side) { return (this.hintDir && this.hintDir(side)) || this.appDir(); }
  went(p) { if (this.onDir) this.onDir(this.n.dirname(p)); }
  async openProgram(_side, dir) {
    const p = await this.n.openFile(dir || this.startDir(_side));
    if (!p) return null; this.went(p);
    return { name: this.n.basename(p), text: await this.n.readFile(p), ref: { type: 'path', path: p } };
  }
  // ha a mappához még nincs engedély (pl. régi munkamenetből visszatöltött fájl), a fő folyamat natív ablakban kér
  async withAccess(p, fn) {
    try { return await fn(); }
    catch (e) {
      if (!/NINCS_ENGEDÉLY/.test(String(e && e.message)) || !this.n.requestAccess) throw e;
      if (!(await this.n.requestAccess(p))) throw new Error('Nincs engedély ehhez a mappához: ' + this.n.dirname(p));
      return fn();
    }
  }
  async saveProgram(ref, text) { await this.withAccess(ref.path, () => this.n.writeFile(ref.path, text)); return ref; }
  async saveProgramAs(name, text, dir) {
    const p = await this.n.saveFile(dir && dir.length > 1 ? dir : this.startDir(dir), name);
    if (!p) return null; this.went(p);
    await this.n.writeFile(p, text);
    return { name: this.n.basename(p), ref: { type: 'path', path: p } };
  }
  libPath(machine, side) { return this.n.join(this.appDir(), safeName(machine), sideDir(side)); }
  async listLibrary(machine, side) {
    const d = this.libPath(machine, side);
    const items = await this.n.listDir(d).catch(() => []);
    return items.filter(i => !i.dir && !i.name.startsWith('.')).map(i => ({ name: i.name, ref: { type: 'path', path: this.n.join(d, i.name) } }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
  async showInFolder(ref) { return this.withAccess(ref.path, () => this.n.showInFolder(ref.path)); }
  async readRef(ref) { return this.withAccess(ref.path, () => this.n.readFile(ref.path)); }
  async saveToLibrary(machine, side, name, text) {
    const d = this.libPath(machine, side); await this.n.mkdirp(d);
    const p = this.n.join(d, name); await this.n.writeFile(p, text);
    return { type: 'path', path: p };
  }
  // alprogramok: 1) a főprogram mappája, 2) a gép könyvtára, 3) a gép alprogram-mappái
  async resolveSubs(ref, nums, opt = {}) {
    const out = new Map(); let rest = [...nums]; this.lastSearch = [];
    const dirs = [];
    if (ref && ref.type === 'path') dirs.push({ dir: this.n.dirname(ref.path), label: 'a főprogram mappája' });
    if (opt.machine) dirs.push({ dir: this.libPath(opt.machine, opt.side || 'P'), label: 'a gép könyvtára' });
    for (const d of opt.dirs || []) if (d && d.id) dirs.push({ dir: d.id, label: d.label || d.id });
    const seen = new Set();
    for (const { dir, label } of dirs) {
      if (!rest.length) break;
      if (seen.has(dir)) continue; seen.add(dir);
      const items = await this.n.listDir(dir).catch(() => []);
      for (const [n, real] of matchSubs(items, rest)) {
        const p = this.n.join(dir, real);
        try { out.set(n, { text: await this.n.readFile(p), label, name: real, ref: { type: 'path', path: p } }); } catch { /* */ }
      }
      rest = rest.filter(n => !out.has(n));
      if (rest.length && items.length) {
        this._idx = this._idx || new Map();
        const got = await scanDirByContent(this._idx, dir, items, rest, nm => this.n.readFile(this.n.join(dir, nm)));
        for (const [n, v] of got) out.set(n, { text: v.text, label: label + ' (O-szám a fájlban)', name: v.name, ref: { type: 'path', path: this.n.join(dir, v.name) } });
        rest = rest.filter(n => !out.has(n));
      }
      this.lastSearch = this.lastSearch || []; this.lastSearch.push({ label, dir, files: items.filter(i => !i.dir).length });
    }
    return out;
  }
  async pickSubFolder() { const p = await this.n.pickFolder('Alprogram-mappa kiválasztása'); return p ? { id: p, label: p } : null; }
  async openPrograms() {
    const ps = await this.n.openFiles(this.startDir()); const out = [];
    for (const p of ps || []) { try { out.push({ name: this.n.basename(p), text: await this.n.readFile(p), ref: { type: 'path', path: p } }); } catch { /* */ } }
    return out;
  }
}
