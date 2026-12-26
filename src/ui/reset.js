// Minden visszaállítása alaphelyzetbe, és az előtte lévő állapot visszatöltése.
// A CNC-Editor mappában lévő programokhoz nem nyúl: csak a beállítás, a megnyitott fülek és a legutóbbi fájlok listája indul újra.
import { defaultSettings } from './themes.js';
import { recentFiles, clearRecent, putRecent } from './recent.js';
const FILE = 'chipline-visszaallitas-elott.json', LS = 'chipline-visszaallitas-elott', DIR = 'CNC-Editor', SESSION = 'chipline-session';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// a mentés az adatmappába kerül, ahol nincs, ott a program saját tárolójába
async function write(p, text) {
  if (p.n && p.appDir) { await p.n.mkdirp(p.appDir()); return p.n.writeFile(p.n.join(p.appDir(), FILE), text, 'utf8'); }
  if (p.fs && p.tree) return p.fs.writePath({ tree: p.tree, path: DIR + '/' + FILE, text, enc: 'utf8' });
  localStorage.setItem(LS, text);
}
async function read(p) {
  try {
    const t = p.n && p.appDir ? await p.n.readFile(p.n.join(p.appDir(), FILE), 'utf8') : p.fs && p.tree ? (await p.fs.readPath({ tree: p.tree, path: DIR + '/' + FILE, enc: 'utf8' })).text : localStorage.getItem(LS);
    const b = JSON.parse(t); return b && b.settings && Array.isArray(b.settings.machines) ? b : null;
  } catch { return null; }
}

export const resetMixin = {
  snapshot() { this.saveSessionNow(); return JSON.stringify({ date: new Date().toISOString(), settings: this.settings, session: localStorage.getItem(SESSION), recent: recentFiles() }); },
  // innentől kilépéskor sem íródik vissza a régi állapot; az újratöltés már az új beállítással indul
  async restartWith(settings, session, recent) {
    this.pause(); this.wiped = true; clearTimeout(this.sessTimer); await this.platform.saveSettings(settings);
    if (session) localStorage.setItem(SESSION, session); else localStorage.removeItem(SESSION);
    clearRecent(); if (Array.isArray(recent)) putRecent(recent); location.reload();
  },
  async resetAll() {
    const dirty = ['L', 'R'].flatMap(s => this.tabs[s] || []).filter(d => d.dirty).map(d => d.name || 'névtelen program');
    const ok = await new Promise(r => this.dialog({ title: 'Minden visszaállítása alaphelyzetbe', buttons: [['Mégse', null], ['Visszaállítás', 'ok', true]], onClose: v => r(v === 'ok'),
      body: `<p>A program olyan lesz, mint az első indításkor. <b>Alaphelyzetbe kerül:</b> a gépek és a referenciapontok, a makrók, a szerszámtáblák, a nyersdarabok, a színek és az elrendezés, a megnyitott fülek és a legutóbbi fájlok listája.</p><p><b>Megmaradnak</b> a programfájljaid és az adatmappa helye.</p>${dirty.length ? `<p><b>Nem mentett program:</b> ${dirty.map(esc).join(', ')}</p>` : ''}<p class="hint">A mostani állapotról előbb mentés készül. A Beállítások → Adatmappa fülön egy gombbal visszatölthető.</p>` }));
    if (!ok) return; try { await write(this.platform, this.snapshot()); } catch (e) { return this.alert('A visszaállítás elmaradt', 'A mostani állapotot nem sikerült elmenteni, ezért semmi nem változott. ' + esc(e.message || e)); }
    try { await this.restartWith(defaultSettings(), null, null); } catch (e) { this.wiped = false; this.alert('A visszaállítás nem sikerült', esc(e.message || e)); }
  },
  async undoReset() {
    const b = await read(this.platform); if (!b) return this.alert('Előző állapot', 'Nincs visszatölthető mentés.');
    if (!(await this.confirm('Előző állapot visszatöltése', `Visszatöltöd a ${esc(new Date(b.date).toLocaleString('hu-HU'))}-kor elmentett állapotot? A mostani kerül a helyére, így ez is visszacsinálható.`))) return;
    try { await write(this.platform, this.snapshot()); await this.restartWith(b.settings, b.session, b.recent); } catch (e) { this.wiped = false; this.alert('A visszatöltés nem sikerült', esc(e.message || e)); }
  },
  // a Beállítások → Adatmappa fül gombjai; back: a megkezdett, el nem mentett módosítások elvetése
  bindReset(dlg, back) {
    const go = fn => () => { back(); dlg.close('reopen'); fn(); }; dlg.querySelector('#resetBtn').onclick = go(() => this.resetAll());
    const u = dlg.querySelector('#undoResetBtn'); u.onclick = go(() => this.undoReset()); read(this.platform).then(b => { u.style.display = b ? '' : 'none'; });
  },
};
