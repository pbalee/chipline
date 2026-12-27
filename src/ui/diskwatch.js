// A nyitott fájlok figyelése: ha a lemezen (pendrive-on) megváltozik a megnyitott program, sáv szól a kód fölött.
// Nincs hozzá külön rendszerhívás: a program időnként és az ablakra visszatéréskor újraolvassa a fájlt, és az ujjlenyomatát hasonlítja.
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SIDES = ['L', 'R'], TYPES = ['path', 'uri', 'tree', 'fsa', 'dir'];
export const norm = t => String(t).replace(/\r\n/g, '\n');
export function print(t) {   // 53 bites ujjlenyomat a hosszal; a sorvégek fajtája nem számít
  t = norm(t); let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909); return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36) + ':' + t.length;
}
const keyOf = r => (r && ((r.tree && r.tree + '|' + r.path) || r.path || r.uri)) || null, readable = r => !!r && TYPES.includes(r.type);

export const diskMixin = {
  canReload(d) { return !!d && d.loaded && readable(d.ref) && !!this.platform.readRef; },
  // mostantól ez a lemezen lévő állapot; szöveg nélkül a fájlból olvassa (a mentés és a kódolás eltérhet a szerkesztő szövegétől)
  async markDisk(d, text) {
    d.fresh = d.later = d._see = null; const ref = d.ref; if (!this.canReload(d)) { d.disk = null; return this.diskBars(); }
    if (text == null) { d.disk = null; try { text = await this.platform.readRef(ref); } catch { return; } if (d.ref !== ref) return; } d.disk = print(text); this.diskBars();
  },
  startDiskWatch() {
    let n = 0; const tick = all => { if (!document.hidden && this.settings.watchFiles !== false) this.checkDisk(all); };
    setInterval(() => tick(++n % 4 === 0 ? 'subs' : ''), this.platform.kind === 'android' ? 8000 : 3000);
    const back = () => { clearTimeout(this._dwT); this._dwT = setTimeout(() => tick('all'), 250); }; window.addEventListener('focus', back); document.addEventListener('visibilitychange', back);
  },
  // all: '' = a látható programok, 'subs' = az alprogramjaik is, 'all' = minden fül
  async checkDisk(all = '') {
    if (this._dw || !this.platform.readRef) return; this._dw = true; let again = false;
    try {
      const front = this.activeSides().map(s => this.docs[s]), L = all === 'all' ? SIDES.flatMap(s => this.tabs[s]) : front;
      for (const d of L) {
        if (!this.canReload(d) || !d.disk || d._saving) continue; const ref = d.ref; let t; try { t = await this.platform.readRef(ref); } catch { continue; }   // kihúzott pendrive: nem baj, majd ha újra látszik
        if (d.ref !== ref || d._saving || typeof t !== 'string') continue; const h = print(t);
        if (h === d.disk) { if (d.fresh != null) { d.fresh = null; this.diskBars(); } d._see = null; continue; }
        if (h === d.later || !t.trim()) continue; if (h === print(this.docText(d))) { d.disk = h; d.fresh = d._see = null; if (d.dirty) { d.dirty = false; for (const s of SIDES) if (this.tabs[s].includes(d)) this.renderTabs(s); } this.diskBars(); continue; }
        if (d._see !== h) { d._see = h; again = true; continue; }   // másolás közben félkész lehet: csak akkor szól, ha már nem változik
        if (d.fresh == null || print(d.fresh) !== h) { d.fresh = t; this.diskBars(); if (front.includes(d)) this.status(`${d.name}: a fájl megváltozott a lemezen.`); }
      }
      if (all) for (const d of front) {
        const open = new Set(SIDES.flatMap(s => this.tabs[s]).map(x => keyOf(x.ref)).filter(Boolean)), S = [...[...(d.subs || new Map())].map(([n, v]) => [n, v && v.ref, v && v.text]), ...[...(d.manualSubs || new Map())].map(([n, t]) => [n, (d.manualInfo.get(n) || {}).ref, t])].filter(([, r, t]) => readable(r) && typeof t === 'string' && !open.has(keyOf(r))).slice(0, 60), ch = [];
        d._subSee = d._subSee || new Map(); d._subLater = d._subLater || new Map();
        for (const [n, r, old] of S) { let t; try { t = await this.platform.readRef(r); } catch { continue; } const h = print(t); if (h === print(old) || h === d._subLater.get(n) || !t.trim()) { d._subSee.delete(n); continue; } if (d._subSee.get(n) !== h) { d._subSee.set(n, h); again = true; } else ch.push([n, h]); }
        if (String(ch) !== String(d.freshSubs || [])) { d.freshSubs = ch; this.diskBars(); }
      }
    } finally { this._dw = false; }
    if (again) { clearTimeout(this._dwA); this._dwA = setTimeout(() => this.checkDisk(all), 900); }
  },
  // sáv a kód fölött
  diskBars() {
    for (const s of SIDES) {
      const p = document.getElementById('path' + s); if (!p) continue; let b = p.parentElement.querySelector('.diskbar'); const d = this.docs[s], main = !!d && d.loaded && d.fresh != null, subs = (d && d.loaded && d.freshSubs) || [], sig = d ? [d.id, main && print(d.fresh), d.dirty, subs].join('|') : '';
      if (!main && !subs.length) { if (b) b.remove(); continue; } if (b && b.dataset.sig === sig) continue; if (!b) { b = document.createElement('div'); b.className = 'diskbar'; b.setAttribute('role', 'status'); p.after(b); } b.dataset.sig = sig;
      const nm = subs.map(([n]) => (typeof n === 'number' ? 'O' + String(n).padStart(4, '0') : n)).slice(0, 4).join(', ') + (subs.length > 4 ? '…' : '');
      b.innerHTML = `<span>${main ? `<b>Megváltozott a fájl a lemezen.</b>${d.dirty ? ' Itt is van nem mentett módosításod.' : ''}` : `<b>Megváltozott alprogram a lemezen:</b> ${esc(nm)}`}</span><span class="db-b">${main ? '<button type="button" data-d="diff">Eltérések</button>' : ''}<button type="button" data-d="keep">Marad a mostani</button><button type="button" class="pri" data-d="load">Frissítés</button></span>`;
      b.onclick = e => { const a = e.target.closest('[data-d]'); if (!a) return; if (a.dataset.d === 'diff') return this.showDiff({ s, d }, { s, d: { side: s, name: (d.name || '') + ' (a lemezen)', machineId: null, state: d.editor.makeState(norm(d.fresh)), editor: d.editor, loaded: true, dirty: true } });
        if (a.dataset.d === 'keep') { if (main) { d.later = print(d.fresh); d.fresh = null; } else { subs.forEach(([n, h]) => d._subLater.set(n, h)); d.freshSubs = []; } return this.diskBars(); }
        if (main) this.takeDisk(s, d, d.fresh); else this.reloadSubs(s, d); };
    }
  },
  // a lemezen lévő szöveg átvétele; a szerkesztőben egyetlen, visszavonható lépés, a kurzor a helyén marad
  async takeDisk(s, d, text) {
    const t = norm(text), had = d.dirty; this.pause(); this.applyDocText({ s, d }, t); clearTimeout(this.recalcTimers[s]); d.dirty = false; d.subs = null; d.freshSubs = []; d.res = null; d.fresh = d.later = d._see = null; d.disk = print(text);
    this.updateName(s); this.diskBars(); this.syncSubText(d, t); if (d === this.docs[s]) await this.recalc(s, true); this.saveSessionSoon(); this.status(`${d.name}: frissítve a lemezről.${had ? ' A korábbi módosításod a Visszavonással visszahozható.' : ''}`);
  },
  async reloadSubs(s, d) {
    for (const [n, i] of d.manualInfo || new Map()) if (i && readable(i.ref)) try { d.manualSubs.set(n, norm(await this.platform.readRef(i.ref))); } catch { /* marad a régi */ }
    d.freshSubs = []; d.subs = null; this.subVer = (this.subVer || 0) + 1; this.diskBars(); await this.recalc(s, true); this.status('Az alprogramok frissítve a lemezről.');
  },
  // kézi újratöltés; quiet: a Frissítés / Újraszámolás része, ilyenkor nem mentett módosításnál csak a sáv szól
  async reloadDisk(s, quiet) {
    const d = this.docs[s]; if (!d || !d.loaded) return quiet ? false : this.status('Nincs megnyitott program.');
    if (!this.canReload(d)) { if (!quiet) this.alert('Újratöltés a lemezről', d.ref && d.ref.type === 'blob' ? 'Ezt a fájlt így nem tudom újraolvasni, mert a rendszer nem adta meg a helyét. Nyisd meg újra a Megnyitás gombbal.' : 'Ehhez a programhoz még nem tartozik fájl a lemezen.'); return false; }
    let t; try { t = await this.platform.readRef(d.ref); } catch (e) { if (!quiet) this.alert('Nem olvasható a fájl', `A(z) <b>${esc(d.name || '')}</b> most nem érhető el. Ha pendrive-on van, nézd meg, be van-e dugva. A megnyitott program megmaradt.`); return false; }
    if (print(t) === print(this.docText(d))) { d.disk = print(t); d.fresh = d.later = null; if (d.dirty) { d.dirty = false; this.updateName(s); } this.diskBars(); if (!quiet) { await this.reloadSubs(s, d); this.status(`${d.name}: megegyezik a lemezen lévővel, az alprogramok is újraolvasva.`); } return false; }
    if (!t.trim()) { if (!quiet) this.alert('Üres a fájl', 'A lemezen lévő fájl most üres, ezért nem töltöttem be. Lehet, hogy még tart a másolása.'); return false; }
    if (d.dirty) { if (quiet) { if (print(t) !== d.disk) { d.fresh = t; this.diskBars(); } return false; } if (!(await this.confirm('Nem mentett módosítás', `A(z) ${esc(d.name || '')} programot módosítottad, és még nincs mentve. Betöltöd helyette a lemezen lévőt?`))) return false; }
    await this.takeDisk(s, d, t); return true;
  },
  // mentés előtt: ha a lemezen közben újabb lett a fájl, kérdez; true = mehet
  async maySave(d, text) {
    if (!this.canReload(d) || !d.disk) return true; let t; try { t = await this.platform.readRef(d.ref); } catch { return true; } const h = print(t); if (h === d.disk || h === d.later || h === print(text)) return true;
    if (await this.confirm('A fájl közben megváltozott', `A(z) ${esc(d.name || '')} fájl a lemezen megváltozott, mióta megnyitottad. Ha most mentesz, a lemezen lévő újabb változat elvész. Felülírod?`)) return true; d.fresh = t; this.diskBars(); return false;
  },
};
