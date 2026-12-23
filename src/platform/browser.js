// Böngészős tartalék (teszteléshez, illetve asztali Chrome-ban File System Access API-val)
import { SETTINGS_FILE, oldSettings, APP_DIR, sideDir, subNames, libDirs } from './common.js';

const LS_KEY = 'chipline-settings', LS_OLD = 'cnc-editor-settings';

export class BrowserPlatform {
  constructor() { this.kind = 'browser'; this.dir = null; }
  label() { return 'Böngésző'; }
  async loadSettings() { try { return JSON.parse(localStorage.getItem(LS_KEY) || 'null') || oldSettings(JSON.parse(localStorage.getItem(LS_OLD) || 'null')); } catch { return null; } }
  async saveSettings(s) { try { localStorage.setItem(LS_KEY, JSON.stringify(s)); } catch { /* */ } if (this.dir) { try { const d = await this.dir.getDirectoryHandle(APP_DIR, { create: true }); await writeHandle(await d.getFileHandle(SETTINGS_FILE, { create: true }), JSON.stringify(s, null, 2)); } catch { /* */ } } }
  dataFolderLabel() { return this.dir ? this.dir.name + '/' + APP_DIR : 'nincs kiválasztva (böngészőben a beállítás a böngésző tárolójában van)'; }
  async chooseDataFolder() {
    if (!window.showDirectoryPicker) throw new Error('Ez a böngésző nem enged mappát választani. Használd az asztali vagy Android alkalmazást.');
    this.dir = await window.showDirectoryPicker({ mode: 'readwrite' });
    return this.dataFolderLabel();
  }
  async openProgram() {
    if (window.showOpenFilePicker) {
      try {
        const [h] = await window.showOpenFilePicker({ multiple: false });
        const f = await h.getFile();
        return { name: f.name, text: await f.text(), ref: { type: 'fsa', handle: h } };
      } catch (e) { if (e.name === 'AbortError') return null; }
    }
    return new Promise(resolve => {
      const inp = document.createElement('input'); inp.type = 'file';
      inp.onchange = async () => {
        const f = inp.files[0]; if (!f) return resolve(null);
        resolve({ name: f.name, text: await f.text(), ref: { type: 'blob', name: f.name } });
      };
      inp.click();
    });
  }
  async saveProgram(ref, text) {
    if (ref && ref.type === 'fsa') { await writeHandle(ref.handle, text); return ref; }
    if (ref && ref.type === 'dir') { await writeHandle(ref.handle, text); return ref; }
    download(ref?.name || 'program.nc', text);
    return ref;
  }
  async saveProgramAs(name, text) {
    if (window.showSaveFilePicker) {
      try {
        const h = await window.showSaveFilePicker({ suggestedName: name });
        await writeHandle(h, text);
        return { name: h.name, ref: { type: 'fsa', handle: h } };
      } catch (e) { if (e.name === 'AbortError') return null; throw e; }
    }
    download(name, text);
    return { name, ref: { type: 'blob', name } };
  }
  async libDir(machine, side, create) {
    if (!this.dir) return null;
    const a = await this.dir.getDirectoryHandle(APP_DIR, { create });
    const b = await a.getDirectoryHandle(machine, { create });
    return b.getDirectoryHandle(sideDir(side), { create });
  }
  async ensureLibrary(machines) {
    if (!this.dir) return;
    for (const m of libDirs(machines)) for (const s of m.dirs) await this.libDir(m.id, s, true);
  }
  async listLibrary(machine, side) {
    const d = await this.libDir(machine, side, false).catch(() => null);
    if (!d) return [];
    const out = [];
    for await (const [name, h] of d.entries()) if (h.kind === 'file' && !name.startsWith('.')) out.push({ name, ref: { type: 'dir', handle: h, parent: d, name } });
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }
  async readRef(ref) {
    if (ref.handle) return (await ref.handle.getFile()).text();
    throw new Error('Nem olvasható');
  }
  async saveToLibrary(machine, side, name, text) {
    const d = await this.libDir(machine, side, true);
    if (!d) throw new Error('Előbb válaszd ki az adatmappát (Beállítások).');
    const h = await d.getFileHandle(name, { create: true });
    await writeHandle(h, text);
    return { type: 'dir', handle: h, parent: d, name };
  }
  async resolveSubs(ref, nums) {
    const out = new Map();
    if (!ref || ref.type !== 'dir' || !ref.parent) return out;
    for (const n of nums) {
      for (const nm of subNames(n)) {
        try { const h = await ref.parent.getFileHandle(nm); out.set(n, await (await h.getFile()).text()); break; } catch { /* */ }
      }
    }
    return out;
  }
  async openPrograms() {
    if (window.showOpenFilePicker) {
      try {
        const hs = await window.showOpenFilePicker({ multiple: true }); const out = [];
        for (const h of hs) { const f = await h.getFile(); out.push({ name: f.name, text: new TextDecoder('latin1').decode(await f.arrayBuffer()), ref: { type: 'fsa', handle: h } }); }
        return out;
      } catch (e) { if (e.name === 'AbortError') return []; }
    }
    return new Promise(resolve => {
      const inp = document.createElement('input'); inp.type = 'file'; inp.multiple = true;
      inp.onchange = async () => { const out = []; for (const f of inp.files) out.push({ name: f.name, text: new TextDecoder('latin1').decode(await f.arrayBuffer()), ref: { type: 'blob', name: f.name } }); resolve(out); };
      inp.click();
    });
  }
}

async function writeHandle(h, text) {
  const w = await h.createWritable(); await w.write(text); await w.close();
}
function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
