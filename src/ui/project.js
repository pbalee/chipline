// Projektfájl (.cncproj): egy teljesen beállított megmunkálás egyetlen fájlban: programok, alprogramok, makrók, szerszámozás, nyersdarab, gépbeállítás.
// Megnyitáskor külön gépként kerül be, így a fogadó fél saját gépeihez, makróihoz nem nyúl. A LemonNC és az Eszterga CNC Editor közös formátuma.
import { cleanModel } from '../cnc/model.js';
import { putMesh } from './meshstore.js';
import { meshRef, meshSize } from '../cnc/feat3d.js';
import { cleanDesk } from './desk.js';
import { cleanDims } from '../cnc/dims.js';
import { cleanOps } from '../cnc/machining.js';
import { refKey } from './tooling.js';
import { addRecent } from './recent.js';
import { defaultMachine, defaultMillMachine, defaultMillTurnMachine } from './themes.js';
const FORMAT = 'cnc-projekt', SIDES = ['L', 'R'], esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const lbl = n => (/^\d+$/.test(String(n)) ? 'O' + String(n).padStart(4, '0') : `<${n}>`), clone = x => JSON.parse(JSON.stringify(x));
export const isProject = t => /^(?:\uFEFF|\u00ef\u00bb\u00bf)?\s*\{\s*"format"\s*:\s*"cnc-projekt"/.test(String(t || '').slice(0, 200));
// ékezet és minden nem ASCII jel kódolva, így bármilyen kódolású mentésen és üzenetküldőn sértetlenül átmegy
export const projectText = P => JSON.stringify(P, null, 1).replace(/[\u007f-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')) + '\n';
// idegen fájlból jövő adat: jelölőnyelvi jelek és a prototípus kulcsai nélkül
export function scrub(v, k = 0) {
  if (k > 12) return null; if (typeof v === 'string') return v.replace(/[<>"`]/g, '').slice(0, 500); if (v == null || typeof v === 'boolean') return v; if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (Array.isArray(v)) return v.slice(0, 20000).map(x => scrub(x, k + 1)); if (typeof v !== 'object') return null;
  const o = {}; for (const [q, x] of Object.entries(v).slice(0, 20000)) if (!/^(__proto__|constructor|prototype)$/.test(q)) o[scrub(q)] = scrub(x, k + 1); return o;
}
// UTF-8 szöveg, amit bájtonként (latin1) olvastunk be: a más programmal mentett projektfájl nevei így is jók maradnak
export const fixUtf8 = s => { if (typeof s !== 'string' || !/[\u00c2-\u00f4][\u0080-\u00bf]/.test(s) || /[^\u0000-\u00ff]/.test(s)) return s; try { return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(s, c => c.charCodeAt(0))); } catch { return s; } };
export function parseProject(text) {
  let P; try { P = JSON.parse(String(text).replace(/^(\uFEFF|\u00ef\u00bb\u00bf)/, ''), (k, v) => fixUtf8(v)); } catch { throw new Error('A projektfájl sérült, vagy nem teljes.'); }
  if (!P || P.format !== FORMAT || !P.machine || !['lathe', 'mill'].includes(P.machine.type) || !Array.isArray(P.programs)) throw new Error('Ez nem projektfájl.');
  if (P.v > 1) throw new Error('A projektfájl újabb programmal készült, frissítsd ezt a programot.');
  const programs = P.programs.filter(q => q && SIDES.includes(q.side) && typeof q.text === 'string').slice(0, 2).map(q => ({ side: q.side, name: scrub(String(q.name || 'program')), text: q.text, from: scrub(String(q.from || '')).slice(0, 200), tooling: scrub(q.tooling) || null, blank: scrub(q.blank) || null, model: cleanModel(q.model),  sheet: scrub(q.sheet) || null, prod: q.prod && q.prod.set && typeof q.prod.set === 'object' ? { cur: q.prod.cur == null ? null : String(q.prod.cur), set: scrub(q.prod.set) } : null,
    subs: (Array.isArray(q.subs) ? q.subs : []).filter(x => x && typeof x.text === 'string' && /^(\d+|[^<>"&]{1,60})$/.test(String(x.n))).map(x => ({ n: String(x.n), name: scrub(String(x.name || '')), text: x.text })) }));
  if (!programs.length) throw new Error('A projektben nincs program.');
  return { name: scrub(String(P.name || programs[0].name)), machine: scrub(P.machine), programs, ...Object.fromEntries(['desk', 'deskT'].map(k => [k, P[k] && Array.isArray(P[k].list) ? P[k] : null])) };
}

// a program száma vagy neve: az első O-sorból, különben a fájlnévből
export function progId(t, n) {
  const b = String(n || '').replace(/\.[a-z0-9]{1,5}$/i, ''), m = /^[ \t]*%?\s*(?:<\s*([^<>\n]+?)\s*>|[O:]0*(\d+))/i.exec(t), q = m ? m[1] || m[2] : (/(\d+)/.exec(b) || [])[1] || b; return /^O?\d+$/i.test(q) ? +q.replace(/^O/i, '') : q.toUpperCase();
}
// az Eszterga programban a nyersdarab a gépé
function setMachBlank(m, b) {
  if (m.type === 'lathe') m.stock = b && (b.kind === 'rod' || b.kind === 'tube') ? { on: true, d: +b.d || 0, l: +b.l || 0, di: +b.di || 0, z: +b.z || 0 } : { ...(m.stock || {}), on: false };
  else if (m.kinType !== 'millturn') { if (b && (b.kind === 'box' || b.kind === 'cyl')) { const { kind, ...o } = b; m.mstock = { ...o, shape: kind }; } else m.mstock = { ...(m.mstock || {}), shape: 'none' }; }
}

// melyik makró választja ki az alprogramot: M98 P#120, vagy IF[#120 EQ 15]
export function mainVar(text, num) {
  const T = String(text).replace(/\([^()\n]*\)/g, ''), a = /(?:M98|M198|G65|G66)(?!\d)[^\n]*?P\s*\[?\s*#(\d+)/i.exec(T); if (a) return +a[1]; if (typeof num !== 'number') return 0;
  const b = new RegExp(`#(\\d+)\\s*\\]?\\s*EQ\\s*\\[?\\s*0*${num}(?:\\.0*)?(?![\\d.])`, 'i').exec(T); return b ? +b[1] : 0;
}

// a mappa utolsó négy tagja: ebből látszik, melyik gépé, de a felhasználó saját mappája nem kerül a fájlba
export const shortDir = s => { const p = String(s || '').split(/[\\/]+/).filter(Boolean); return (p.length > 4 ? '…/' : '') + p.slice(-4).join('/'); };

// új projekt ajánlott neve: melyik gép, melyik program
export const projName = (mach, prog) => { const p = String(prog || 'projekt').replace(/\.[a-z0-9]{1,5}$/i, ''), g = String(mach || '').trim(); return !g || p.toLowerCase().startsWith(g.toLowerCase()) ? p : `${g} ${p}`; };

export const projectMixin = {
  // honnan való a program: { dir: mappa, txt: kiírható szöveg }; projektből nyitva a projekt neve és az eredeti mappa
  whereOf(d) {
    if (!d || !d.loaded) return { dir: '', txt: '' }; const dir = d.ref ? this.refDir(d.ref) : ''; if (dir) return { dir, txt: `${dir}/${d.name || ''}` };
    const f = d.from; return f ? { dir: f.dir || '', txt: `Projektből: ${f.project}${f.dir ? `, eredetileg ${f.dir}/${d.name || ''}` : ''}` } : { dir: '', txt: 'Még nincs fájlba mentve' };
  },
  // a kód fölötti útvonal: dupla kattintásra a mappa kijelölve és a vágólapon; asztali gépen a mappa ikon a fájlkezelőben nyitja meg
  bindPaths() {
    for (const s of SIDES) {
      const pb = document.querySelector('#path' + s); if (!pb) continue;
      pb.addEventListener('mousedown', e => { if (e.detail > 1) e.preventDefault(); });
      pb.addEventListener('dblclick', e => { if (e.target.closest('button')) return; e.preventDefault(); this.copyDir(s); });
      pb.addEventListener('click', e => { if (e.target.closest('.pb-dir')) this.showFolder(this.docs[s]); });
    }
  },
  async copyDir(s) {
    const d = this.docs[s], { dir } = this.whereOf(d), t = document.querySelector(`#path${s} .pb-t > span`); if (!t || !dir) return;
    const r = document.createRange(), n = t.firstChild; r.selectNodeContents(t); if (n && n.nodeType === 3 && n.data.startsWith(dir)) { r.setStart(n, 0); r.setEnd(n, dir.length); } const q = getSelection(); q.removeAllRanges(); q.addRange(r);
    let ok = true; try { await navigator.clipboard.writeText(dir); } catch { try { ok = document.execCommand('copy'); } catch { ok = false; } }
    this.status(ok ? `A mappa útvonala a vágólapon: ${dir}` : 'A másolás nem sikerült. Az útvonal ki van jelölve, Ctrl+C-vel másolható.');
  },
  async showFolder(d) { try { await this.platform.showInFolder(d.ref); } catch (e) { this.alert('A mappa nem nyitható meg', esc(String((e && e.message) || e))); } },
  // az aktív program(ok) mindennel együtt; missing: hiányzó alprogramok
  buildProject() {
    const m = clone(this.machine()), missing = []; for (const k of ['subDirs', 'macroProfiles', 'macroProfile', 'projSubs', 'project', 'projRef', 'projPrev', 'projSig', 'prod', 'tools', 'latheTools']) delete m[k]; const pj = this.machine().project ? m.name : ''; if (m.projBase) m.name = m.projBase; delete m.projBase; m.id = m.name;
    const programs = this.activeSides().filter(s => this.docs[s].loaded).map(s => {
      const d = this.docs[s], text = this.docText(d), local = this.inFileNums(text), subs = [];
      for (const n of d.subCalls || []) { if (local.has(n)) continue; const t = this.subTextOf(s, n), i = (d.manualInfo && d.manualInfo.get(n)) || (d.subs && d.subs.get(n)) || {}; if (t) subs.push({ n: String(n), name: i.name || lbl(n), text: t }); else missing.push(lbl(n)); }
      if (this.projMain(d)) for (const [n, q] of Object.entries((this.machine().projSubs || {})[this.projSide(this.machine(), s)] || {})) if (!subs.some(x => x.n === n) && q && q.text) subs.push({ n, name: q.name || lbl(n), text: q.text }); if (this.projMain(d)) for (const [n, t] of d.manualSubs || []) if (t && !local.has(n) && !subs.some(x => x.n === String(n))) subs.push({ n: String(n), name: (d.manualInfo.get(n) || {}).name || lbl(n), text: t });   // amit épp nem hív (makrótól függ), az sem veszhet el
      return { side: s, name: d.name || 'program', text, from: d.ref ? shortDir(this.refDir(d.ref)) : d.from ? d.from.dir : '', subs, tooling: clone(this.ownTooling(s) || this.baseTooling(s)), blank: clone(this.projBlank(s) || null), ...(d.model && (!d.model.mill || d.model.S && meshSize(d.model) < 24e6) ? { model: clone(d.model) } : {}), sheet: clone(d.sheet || null), ...(this.projMain(d) && this.prodOf(this.machine(), s) ? { prod: (P => ({ cur: P.cur, set: { ...clone(P.set), ...(P.cur != null ? { [P.cur]: { ...(clone(P.set[P.cur]) || {}), ...this.prodLive(s) } } : {}) } }))(this.prodOf(this.machine(), s)) } : {}) };
    });
    return { P: { format: FORMAT, v: 1, name: pj || projName(m.name, (programs[0] || {}).name), machine: m, programs, ...(this.projDesk(this.machine()) || {}) }, missing };
  },
  // a tervezőasztal rajza, ha ehhez a projekthez van kapcsolva
  projDesk(m) { const o = {}; for (const k of ['desk', 'deskT']) { const D = this.settings[k]; if (D && D.proj === m.id && D.list && D.list.length) o[k] = clone({ name: D.name || '', list: D.list, dims: D.dims || [], ops: D.ops || [] }); } return Object.keys(o).length ? o : null; },
  // a gép beállításaiban lévő egyszerű nyersdarab is a programhoz kerül
  projBlank(s) {
    if (this.blankDef) return s === this.activeSides()[0] ? this.blankDef(s).b : null; const m = this.machine(), q = m.stock || {}, z = m.mstock || {}; if (s !== this.activeSides()[0] || this.isMT()) return null;
    if (this.isMill()) { if (!z.shape || z.shape === 'none') return null; const { shape, ...o } = z; return { ...o, kind: shape }; } return q.on && +q.d > 0 && +q.l > 0 ? { kind: +q.di > 0 ? 'tube' : 'rod', d: +q.d, l: +q.l, di: +q.di || 0, z: +q.z || 0 } : null;
  },
  // ---- nyitott projektek: belül külön gép tartja őket, de csak addig, amíg a fülük nyitva van
  projMain(d) { const m = d && !d.ref && d.loaded && this.settings.machines.find(x => x.id === d.machineId); return m && m.project ? m : null; },
  projDocs(m) { return SIDES.flatMap(s => this.tabs[s]).filter(d => (d.loaded || d.dirty) && d.machineId === m.id); },
  projRefOf(m) { return (this._projH && this._projH[m.id]) || m.projRef || null; },
  setProjRef(m, ref) { const ok = ref && /^(path|tree|uri)$/.test(ref.type); if (ok) m.projRef = clone(ref); else delete m.projRef; (this._projH ||= {})[m.id] = !ok && ref && ref.type === 'fsa' ? ref : null; },
  // mi van benne: ebből látszik bezáráskor, hogy van-e mit menteni
  projSig(m) { const D = this.projDocs(m).filter(d => !d.ref).sort((a, b) => (a.side < b.side ? -1 : 1)).map(d => [d.side, d.name, this.docText(d), (d.tooling && d.tooling[m.id]) || null, d.blank || null, d.sheet || null, ...(d.model ? [meshRef(d.model)] : [])]), k = this.projDesk(m), t = JSON.stringify([D, m.macrosL, m.macrosR, m.projSubs, m.prod || null, ...(k ? [k] : [])]); let h = 5381; for (let i = 0; i < t.length; i++) h = (h * 33 ^ t.charCodeAt(i)) >>> 0; return `${t.length}-${h}`; },
  projChanged(m) { return m.projSig ? m.projSig !== this.projSig(m) : this.projDocs(m).some(d => d.dirty); },
  async showProject(m) { const d = this.projDocs(m).find(q => !q.ref) || this.projDocs(m)[0]; return this.showUnit(d ? this.unitOf(d) : null, { machine: m }); },
  // a saját gép: projekt közben az, amelyikről a projekt nyílt
  ownMachine(m = this.machine()) {
    const L = this.settings.machines.filter(x => !x.project); if (!m.project) return m;
    return L.find(x => x.id === m.projPrev) || L.find(x => x.name === m.projBase && this.modeOf(x) === this.modeOf(m)) || L.find(x => this.modeOf(x) === this.modeOf(m)) || L[0] || this.machineOfMode(this.modeOf(m));
  },
  dropProject(m) {
    if (!m.project || this.projDocs(m).length) return; const S = this.settings; if (S.machine === m.id) S.machine = this.ownMachine(m).id;
    S.machines = S.machines.filter(x => x !== m); if (this._projH) delete this._projH[m.id]; this.saveSettings(); this.fillMachineSel();
  },
  // saját gépen nyitott program, amiből már mentettél projektet: a következő mentés ugyanabba a fájlba megy. { name, ref }; null: még nem volt, vagy a két oldal nem ugyanabba tartozik
  savedProj() { const D = this.activeSides().map(s => this.docs[s]).filter(d => d.loaded), p = D.length && D[0].proj; return p && p.ref && D.every(d => d.proj && d.proj.id === p.id) ? p : null; },
  // mentés: a megnyitott projekt a saját fájljába, kérdés nélkül; új projektnél, vagy ha as: név és hely
  async saveProject(as) {
    if (!this.activeSides().some(s => this.docs[s].loaded)) { await this.alert('Projekt mentése', 'Előbb nyiss meg egy programot.'); return false; }
    const { P, missing } = this.buildProject(), m = this.machine(), pm = m.project ? m : null, sv = pm ? null : this.savedProj(), ref = pm ? this.projRefOf(m) : sv && sv.ref, done = (name, r) => {
      if (pm) { m.name = name.replace(/\.cncproj$/i, ''); this.setProjRef(m, r); m.projSig = this.projSig(m); } else { const id = (sv && !as && sv.id) || Date.now(), ok = r && /^(path|tree|uri|fsa)$/.test(r.type); for (const s of this.activeSides()) if (this.docs[s].loaded) this.docs[s].proj = ok ? { id, name, ref: r } : null; } for (const s of this.activeSides()) if (!this.docs[s].ref) this.docs[s].dirty = false;
      addRecent(name, r, this.activeSides()[0]); this.saveSettings(); this.saveSessionSoon(); for (const s of SIDES) this.updateName(s); const own = this.activeSides().map(s => this.docs[s]).filter(d => d.loaded && d.ref && d.dirty).map(d => d.name); this.status(`Projekt mentve: ${name}${missing.length ? `. Hiányzó alprogram: ${missing.join(', ')}` : ''}${own.length ? `. A program saját fájlja (${own.join(', ')}) nem változott, az Ctrl+Shift+S-re mentődik` : ''}`); return true;
    };
    if (ref && !as) { try { const r = await this.platform.saveProgram(ref, projectText(P)); return done(ref.name || (ref.handle && ref.handle.name) || String(ref.path || '').split(/[\\/]/).pop() || P.name, r || ref); } catch (e) { await this.alert('A projekt nem menthető a helyére', `${esc(String((e && e.message) || e))}<br>Válassz neki másik helyet.`); } }
    if (sv) P.name = sv.name.replace(/\.cncproj$/i, ''); const mc = P.machine, nM = ['macrosL', 'macrosR'].reduce((a, k) => a + Object.keys(mc[k] || {}).length, 0), nT = P.programs.reduce((a, q) => a + Object.keys(q.tooling.lt || {}).length + (q.tooling.tools || []).length, 0), subs = P.programs.flatMap(q => q.subs);
    const nm = await new Promise(r => this.dialog({ title: 'Projekt mentése', buttons: [['Mégse', null], ['Mentés…', 'ok', true]], onClose: (v, f) => r(v === 'ok' ? f.elements.pn.value.trim() || P.name : null), body: `<label class="row">A projekt neve<input type="text" name="pn" value="${esc(P.name)}" autocomplete="off"></label><p class="hint">Egyetlen fájlba kerül minden, ami ehhez a megmunkáláshoz be van állítva:</p><ul class="pj">
      ${P.programs.map(q => `<li><b>${esc(q.name)}</b>${P.programs.length > 1 ? (q.side === 'L' ? ' (bal)' : ' (jobb)') : ''}</li>`).join('')}<li>${subs.length ? `${subs.length} alprogram: ${subs.slice(0, 8).map(q => esc(lbl(q.n))).join(', ')}${subs.length > 8 ? '…' : ''}` : 'nincs külön alprogram'}</li><li>${nM} makróérték</li><li>${nT} szerszám</li><li>${P.programs.some(q => q.blank && q.blank.kind !== 'none') ? 'nyersdarab' : 'nincs nyersdarab megadva'}</li>${P.programs.some(q => q.model) ? '<li>a kész darab modellje</li>' : ''}<li>a gép beállításai: ${esc(P.machine.name)}</li></ul>
      ${missing.length ? `<p class="pj-w"><b>Hiányzó alprogram: ${missing.map(esc).join(', ')}.</b> Nélküle a kollégánál is hiányozni fog.</p>` : ''}` }));
    if (!nm) return false; P.name = scrub(nm); const s0 = this.activeSides()[0], r = await this.platform.saveProgramAs(nm.replace(/\.cncproj$/i, '').replace(/[^\p{L}\p{N}._ -]+/gu, '_') + '.cncproj', projectText(P), this.platform.kind === 'android' ? s0 : this.dirHint(s0));
    return r ? done(r.name, r.ref) : false;
  },
  // ---- termékek egy projektben: minden termék (alprogram) saját nyersdarabbal és szerszámozással; a főprogram kiválasztó makrója váltja őket
  // m.prod[oldal] = { cur: a mostani termék, set: { szám: { name, blank, tooling } } }; a mostani termék élő adatai a programnál vannak, váltáskor kerülnek a helyükre
  prodOf(m, s) { return (m && m.prod && m.prod[s]) || null; },
  prodLive(s) { return { blank: clone(this.projBlank(s) || null), ...(this.docs[s].model && !this.docs[s].model.mill ? { model: clone(this.docs[s].model) } : {}), tooling: clone(this.ownTooling(s) || this.baseTooling(s)) }; },
  // a termék száma, amit a főprogram most hív: a kiválasztó makró értéke, különben az első hívott, amihez van beállítás
  prodCalled(m, s) {
    const d = this.docs[s], P = this.prodOf(m, s), T = d.res && d.res.trace; if (!P || !T || !T.length) return null; const run = new Set(); for (const e of T) { if (e.prog) run.add(String(e.prog)); if (e.subProg) run.add(String(e.subProg)); }
    const v = m.prodVar && (m[s === 'R' && m.type !== 'mill' ? 'macrosR' : 'macrosL'] || {})[m.prodVar]; if (v != null && run.has(String(+v))) return String(+v); for (const n of run) if (P.set[n]) return n; return null;
  },
  putProduct(m, s, q) {
    const d = this.docs[s], k = this.modeOf(m); if (k === 'lathe') d.model = cleanModel(q.model); if (this.blankDef) { if (s === this.activeSides()[0]) d.blank = clone(q.blank || { kind: 'none' }); } else if (s === this.activeSides()[0]) setMachBlank(m, q.blank);
    d.tooling = { ...(d.tooling || {}), [m.id]: q.tooling && q.tooling.k === k ? clone(q.tooling) : k === 'lathe' ? { k, lt: {} } : { k, tools: [], ...(k === 'mt' ? { lt: {} } : {}) } }; this._draft = null; this._toolRev = (this._toolRev || 0) + 1;
  },
  // számolás után: ha a főprogram más terméket hív, annak a nyersdarabja és szerszámozása jön elő. Igaz, ha váltott
  syncProduct(s) {
    const d = this.docs[s], m = this.projMain(d), P = m && m.id === this.machine().id ? this.prodOf(m, s) : null; if (!P) return false; const n = this.prodCalled(m, s); if (n == null || n === P.cur) return false;
    if (P.cur != null) P.set[P.cur] = { ...(P.set[P.cur] || {}), ...this.prodLive(s) }; const known = P.set[n]; P.cur = n; P.set[n] = { name: known ? known.name : lbl(n), blank: null, tooling: null, ...known }; this.putProduct(m, s, P.set[n]); this.saveSettings(); this.saveSessionSoon();
    setTimeout(() => { this.status(known ? `Termék: ${lbl(n)}, a saját nyersdarabjával és szerszámaival.` : `Termék: ${lbl(n)}. Ehhez még nincs nyersdarab és szerszámozás; amit most beállítasz, ehhez a termékhez kerül.`); this.visibleViews().forEach(v => v.fit()); if (this.shell) this.shell.renderDock(); if (this.grid && this.grid.visible && this.grid.visible() && this.grid.tab === 'tools') this.grid.render(true); }, 60); return true;
  },
  // régebben készült projekt: a most hívott alprogram legyen az első termék
  initProducts(m, s) {
    if (this.prodOf(m, s)) return m.prod[s]; const d = this.docs[s], T = (d.res && d.res.trace) || [], K = m[s === 'R' && m.type !== 'mill' ? 'macrosR' : 'macrosL'] || {}, nums = Object.keys((m.projSubs || {})[this.projSide(m, s)] || {});
    if (!m.prodVar) for (const n of ['', ...nums]) { const v = mainVar(this.docText(d), +n || undefined); if (v) { m.prodVar = v; break; } }
    const run = new Set(T.map(e => String(e.prog || e.subProg || '')).filter(Boolean)), v = m.prodVar && K[m.prodVar], n = v != null && run.has(String(+v)) ? String(+v) : [...run][0]; m.prod = { ...(m.prod || {}), [s]: { cur: n || null, set: n ? { [n]: { name: lbl(n), ...this.prodLive(s) } } : {} } }; return m.prod[s];
  },
  // másik termék a projektbe: projektfájlból a beállításaival, vagy programfájlból azzal, amit ehhez a programhoz itt korábban megadtál
  async addProduct(s) {
    const m = this.machine(), P = this.initProducts(m, s), r = await this.platform.openProgram(s); if (!r) return ''; const side = this.projSide(m, s), subs = ((m.projSubs ||= {})[side] ||= {}), mac = s === 'R' && m.type !== 'mill' ? 'macrosR' : 'macrosL', L = [], k = this.modeOf(m);
    if (isProject(r.text)) {
      const p = parseProject(r.text), q = p.programs.find(x => x.side === s) || p.programs[0]; if (p.machine.type !== m.type || (p.machine.kinType || '') !== (m.kinType || '')) throw new Error('Ez a projekt más fajta gépre készült.');
      const inner = q.prod && Object.keys(q.prod.set).length ? q.prod.set : null, num = progId(q.text, q.name);
      if (inner) for (const [n, x] of Object.entries(inner)) L.push([n, { name: x.name || lbl(n), blank: x.blank, tooling: x.tooling }]); else { L.push([String(num), { name: q.name, blank: q.blank, tooling: q.tooling }]); subs[String(num)] = { name: q.name, text: q.text }; }
      for (const x of q.subs) if (!subs[x.n]) subs[x.n] = { name: x.name, text: x.text }; m[mac] = { ...(p.machine[q.side === 'R' && m.type !== 'mill' ? 'macrosR' : 'macrosL'] || {}), ...(m[mac] || {}) };
    } else {
      const n = String(progId(r.text, r.name)), tl = this.toolingFor(r.ref) || {}, own = this.ownMachine(m).id, t = [tl[own], ...Object.values(tl)].find(x => x && x.k === k) || null, b = this.blankKey ? (this.settings.blanks || {})[this.blankKey(r.ref)] || null : null; subs[n] = { name: r.name, text: r.text }; L.push([n, { name: r.name, blank: b, tooling: t }]);
      let want = [...this.callNums(r.text)]; for (let i = 0; i < 6 && want.length; i++) { const need = [...new Set(want)].filter(x => !subs[x]); if (!need.length || !this.platform.resolveSubs) break; const got = await this.platform.resolveSubs(r.ref, need, { machine: own, side: this.libSide(s), dirs: this.subDirsOf(this.ownMachine(m), s), trees: this.settings.accessTrees || [] }).catch(() => new Map()); want = []; for (const x of need) { const g = got.get(x), tx = typeof g === 'string' ? g : g && g.text; if (tx) { subs[x] = { name: (g && g.name) || lbl(x), text: tx }; want.push(...this.callNums(tx)); } } }
    }
    for (const [n, x] of L) { P.set[n] = clone(x); if (n === P.cur) this.putProduct(m, s, x); } const d = this.docs[s]; d.subs = null; d.dirty = true; this.updateName(s); this.saveSettings(); await this.recalc(s, true); this.renderViews();
    return `Hozzáadva: ${L.map(([n, x]) => `${lbl(n)}${x.blank && x.blank.kind !== 'none' ? '' : ' (nincs nyersdarabja)'}${x.tooling ? '' : ' (nincs szerszámozása)'}`).join(', ')}.`;
  },
  async productsDialog() {
    const s = this.focusSide(), d = this.docs[s], m = this.projMain(d); if (!m || m.id !== this.machine().id) return this.alert('Termékek', 'Ez a főprogram projektjéhez tartozik. Előbb nyisd meg az egyik beállított terméket, és válaszd a <b>Főprogram behívása</b> pontot.');
    this.initProducts(m, s); const mac = s === 'R' && m.type !== 'mill' ? 'macrosR' : 'macrosL';
    const dlg = this.dialog({ title: 'Termékek ebben a projektben', buttons: [['Bezárás', null, true]], body: `<p class="hint">Minden terméknek saját nyersdarabja és szerszámozása van. Ha a főprogram a kiválasztó makró szerint másikat hív, magával hozza a sajátját.</p><label class="row">Kiválasztó makró (#)<input type="text" inputmode="numeric" name="pv" value="${m.prodVar || ''}" placeholder="pl. 120" autocomplete="off"></label><div class="pr-l"></div><p><button type="button" data-p="add">Termék hozzáadása…</button></p><p class="hint">Projektfájl (.cncproj) vagy programfájl. Programfájlnál azt a szerszámozást${this.blankDef ? ' és nyersdarabot' : ''} hozza, amit itt korábban ahhoz a programhoz beállítottál.</p><p class="pr-m" role="status"></p>` });
    const $ = q => dlg.querySelector(q), msg = t => { $('.pr-m').textContent = t; };
    const fill = () => { const P = m.prod[s]; $('.pr-l').innerHTML = Object.entries(P.set).sort((a, b) => a[0].localeCompare(b[0], 'hu', { numeric: true })).map(([n, x]) => { const q = n === P.cur ? this.prodLive(s) : x, nt = q.tooling ? (q.tooling.tools || Object.keys(q.tooling.lt || {})).length : 0; return `<div class="pr-r${n === P.cur ? ' on' : ''}"><span><b>${esc(lbl(n))}</b>${n === P.cur ? ' (most ez látszik)' : ''}<small>${q.blank && q.blank.kind !== 'none' ? 'nyersdarab megvan' : 'nincs nyersdarab'}, ${nt} szerszám</small></span><button type="button" data-go="${esc(n)}" ${n === P.cur || !m.prodVar || !/^\d+$/.test(n) ? 'disabled' : ''}>Behívás</button><button type="button" data-del="${esc(n)}" ${n === P.cur ? 'disabled' : ''}>Kivétel</button></div>`; }).join('') || '<p class="hint">Még nincs termék.</p>'; };
    $('[name=pv]').onchange = e => { m.prodVar = parseInt(e.target.value, 10) || 0; this.saveSettings(); fill(); };
    $('[data-p=add]').onclick = async () => { try { const t = await this.addProduct(s); if (t) msg(t); } catch (e) { msg(String((e && e.message) || e)); } fill(); };
    $('.pr-l').onclick = async e => {
      const g = e.target.closest('button'); if (!g) return; const n = g.dataset.go || g.dataset.del;
      if (g.dataset.del) { if (!(await this.confirm('Termék kivétele', `Kiveszed ebből a projektből: ${esc(lbl(n))}? A nyersdarabja és a szerszámozása is törlődik innen. A saját projektfájlja megmarad.`))) return; delete m.prod[s].set[n]; const S = (m.projSubs || {})[this.projSide(m, s)]; if (S) delete S[n]; d.dirty = true; this.updateName(s); this.saveSettings(); return fill(); }
      m[mac] = { ...(m[mac] || {}), [m.prodVar]: +n }; d.dirty = true; this.saveSettings(); await this.recalc(s, false); this.renderViews(); this.updateName(s); fill(); msg(m.prod[s].cur === n ? `Most ez látszik: ${lbl(n)}` : `A főprogram #${m.prodVar}=${n} értékkel sem hívja ezt: ${lbl(n)}. Lehet, hogy más makrót is figyel, vagy maga ad értéket a #${m.prodVar}-nek.`);
    };
    fill();
  },
  // főprogram a kész beállítások fölé: a mostani program az alprogramja lesz, a szerszámozás, a nyersdarab, a makrók és a gép beállítása marad. Új projekt nyílik, az eredeti érintetlen
  async addMainProgram() {
    const s = this.focusSide(), d = this.docs[s]; if (!d || !d.loaded) return this.alert('Főprogram behívása', 'Előbb nyisd meg a már beállított programot vagy projektet, amelyik az alprogram lesz.');
    const r = await this.platform.openProgram(s); if (!r) return; if (isProject(r.text)) return this.alert('Főprogram behívása', `A(z) ${esc(r.name)} projektfájl. Itt a főprogram G-kódját válaszd ki.`);
    const old = this.docText(d), num = progId(old, d.name);
    if (progId(r.text, r.name) === num) return this.alert('Főprogram behívása', `A kiválasztott program száma is ${esc(lbl(num))}, vagyis ugyanez. A hívó főprogramot válaszd ki.`);
    const hint = mainVar(r.text, num), v = await new Promise(ok => this.dialog({ title: 'Főprogram behívása', buttons: [['Mégse', null], ['Behívás', 'ok', true]], onClose: (b, f) => ok(b === 'ok' ? [f.elements.mv.value, f.elements.mx.value] : null), body: `<p>Főprogram: <b>${esc(r.name)}</b><br>Alprogram: <b>${esc(lbl(num))}</b>, a mostani beállításaival.</p>
      <label class="row">Makró, ami kiválasztja (#)<input type="text" inputmode="numeric" name="mv" value="${hint || ''}" placeholder="pl. 120" autocomplete="off"></label><label class="row">Értéke<input type="text" inputmode="decimal" name="mx" value="${typeof num === 'number' ? num : ''}" autocomplete="off"></label>
      <p class="hint">Ha a főprogram makróból tudja, melyik programot hívja, itt add meg. Ha közvetlenül hívja, hagyd üresen a makró számát. Később a Makrók fülön átírható.</p><p class="hint">Új projektként nyílik meg: a szerszámok, a nyersdarab és a gép beállítása átkerül, a mostani projekt vagy program változatlan marad.</p>` })); if (!v) return;
    const { P } = this.buildProject(), q = P.programs.find(x => x.side === s), mill = this.isMill(), T = clone(this.ownTooling(s) || this.baseTooling(s)), plain = t => { const { autoName, ...o } = t; return o; };
    if (T.tools) T.tools = clone(this.millTools()).map(plain); if (T.lt) T.lt = clone(mill ? this.latheTools() : this.latheTools()[s] || {});   // ami eddig a megjegyzésből jött, az is beíródik: a főprogramban nincs ott
    const have = new Map(q.subs.map(x => [String(x.n), x])); have.set(String(num), { n: String(num), name: d.name || lbl(num), text: old });
    const miss = new Set(), local = this.inFileNums(r.text), m = this.machine(); let want = [...this.callNums(r.text)];
    for (let k = 0; k < 6 && want.length; k++) { const need = [...new Set(want)].filter(n => !local.has(n) && !have.has(String(n)) && !miss.has(n)); if (!need.length) break; const got = this.platform.resolveSubs ? await this.platform.resolveSubs(r.ref, need, { machine: m.id, side: this.libSide(s), dirs: this.subDirsOf(m, s), trees: this.settings.accessTrees || [] }).catch(() => new Map()) : new Map(); want = []; for (const n of need) { const g = got.get(n), t = typeof g === 'string' ? g : g && g.text; if (!t) { miss.add(n); continue; } have.set(String(n), { n: String(n), name: (g && g.name) || lbl(n), text: t }); want.push(...this.callNums(t)); } }
    Object.assign(q, { name: r.name, text: r.text, from: r.ref ? shortDir(this.refDir(r.ref)) : '', subs: [...have.values()], tooling: T, prod: { cur: String(num), set: { [num]: { name: d.name || lbl(num), blank: q.blank || null, tooling: T } } } });
    const vn = parseInt(v[0], 10), vx = parseFloat(String(v[1]).replace(',', '.')); if (vn > 0 && Number.isFinite(vx)) { const k = s === 'R' && !mill ? 'macrosR' : 'macrosL'; P.machine[k] = { ...(P.machine[k] || {}), [vn]: vx }; P.machine.prodVar = vn; }
    P.name = scrub(`${String(r.name).replace(/\.[a-z0-9]{1,5}$/i, '')} ${typeof num === 'number' ? lbl(num) : num}`); await this.openProject(projectText(P), null, null);
    const n = this.docs[s], pm = this.projMain(n); if (!pm) return; pm.projSig = ''; n.dirty = true; for (const x of SIDES) this.updateName(x); await new Promise(ok => setTimeout(ok, 400));
    const runs = !!(n.res && n.res.trace && n.res.trace.some(e => e.prog === num || e.subProg === num));
    this.status(runs ? `Kész: ${r.name} hívja ezt: ${lbl(num)}. Ctrl+S-sel mentsd új projektként.${miss.size ? ` Hiányzó alprogram: ${[...miss].map(lbl).join(', ')}.` : ''}` : `A főprogram megnyílt, de most nem hívja ezt: ${lbl(num)}. Nézd meg a Makrók fülön, milyen értékek kellenek a híváshoz.${miss.size ? ` Hiányzó alprogram: ${[...miss].map(lbl).join(', ')}.` : ''}`);
  },
  async openProjectFile() {
    const r = await this.platform.openProgram(this.activeSides()[0]); if (!r) return; if (!isProject(r.text)) return this.alert('Projekt megnyitása', `A(z) ${esc(r.name)} nem projektfájl. Programot a Megnyitás menüponttal nyiss meg.`);
    return this.loadDoc(this.activeSides()[0], r.name, r.text, r.ref);
  },
  async openProject(text, ref, file) {
    let P; try { P = parseProject(text); } catch (e) { return this.alert('Projekt megnyitása', esc(e.message)); }
    const S = this.settings, m0 = P.machine, base = m0.type === 'lathe' ? defaultMachine('x') : m0.kinType === 'millturn' ? defaultMillTurnMachine('x') : defaultMillMachine('x'), nS = P.programs.reduce((a, q) => a + q.subs.length, 0);
    const rk = ref && refKey(ref), open = rk && S.machines.find(m => m.project && refKey(this.projRefOf(m)) === rk && this.projDocs(m).length); if (open) { await this.showProject(open); return this.status(`${open.name}: ez a projekt már nyitva van.`); }
    const shown = scrub(String(file || '').replace(/\.cncproj$/i, '')) || P.name, own = this.ownMachine(); let name = shown, had = null;   // a projekt neve a fájl neve
    for (let i = 2; (had = S.machines.find(m => m.id === name)) && (!had.project || this.projDocs(had).length); i++) name = `${shown} (${i})`;
    const m = { ...base, ...m0, ...(base.mt ? { mt: { ...base.mt, ...(m0.mt || {}) } } : {}), ...(base.kin ? { kin: { ...base.kin, ...(m0.kin || {}) } } : {}), id: name, name: shown, project: 1, projBase: m0.name || '', projPrev: own.id, macroProfiles: {}, macroProfile: null, projSubs: {}, prod: {}, tools: [], latheTools: {} }; for (const k of ['macrosL', 'macrosR', 'macroNames']) m[k] = m[k] && typeof m[k] === 'object' ? m[k] : {};
    if (m.type === 'mill') m.sides = 'L'; else if (!['dual', 'L', 'R'].includes(m.sides)) m.sides = 'dual';
    const act = this.activeSides(m), notes = []; for (const q of P.programs) if (q.prod) m.prod[q.side] = q.prod; for (const q of P.programs) if (q.subs.length) (m.projSubs[this.projSide(m, q.side)] = Object.fromEntries(q.subs.map(x => [x.n, { name: x.name, text: x.text }])));
    if (!this.blankDef) for (const q of P.programs) if (q.blank && q.blank.kind !== 'none') {   // itt a nyersdarab a gépé
      const b = q.blank; if (m.type === 'lathe' && (b.kind === 'rod' || b.kind === 'tube')) m.stock = { on: true, d: +b.d || 0, l: +b.l || 0, di: +b.di || 0, z: +b.z || 0 }; else if (m.type === 'mill' && m.kinType !== 'millturn' && (b.kind === 'box' || b.kind === 'cyl')) { const { kind, ...o } = b; m.mstock = { ...o, shape: kind }; } else if (m.kinType !== 'millturn') notes.push('A rajzolt vagy fekvő nyersdarabot csak a LemonNC tudja megjeleníteni.');
    }
    this.pause(); this.time = 0; if (had) S.machines[S.machines.indexOf(had)] = m; else S.machines.push(m); this._draft = null; const u = { L: null, R: null };
    for (const s of act) {
      const q = P.programs.find(x => x.side === s); if (!q) continue; const d = this.newDoc(s);
      if (q.model && q.model.mill) putMesh(q.model); Object.assign(d, { name: q.name, from: { project: shown, dir: q.from || '' }, loaded: true, dirty: false, machineId: name, tooling: q.tooling && q.tooling.k ? { [name]: q.tooling } : null, blank: q.blank, model: q.model || null, sheet: q.sheet, dynCalls: new Set(), dynTried: new Set() }); d.state = d.editor.makeState(q.text.replace(/\r\n/g, '\n')); this.tabs[s].push(d); u[s] = d;
    }
    S.view.codeTab = act.includes(P.programs[0].side) ? P.programs[0].side : act[0]; if (S.view.hideCode && S.view.hideSim) S.view.hideCode = false;
    if (u.L && u.R) this.pairDocs(u.L, u.R); await this.showUnit(u, { force: 1, focus: S.view.codeTab }); this.setTime(0); for (const kd of ['desk', 'deskT']) if (P[kd]) { const q = { list: cleanDesk(P[kd].list), dims: cleanDims(P[kd].dims), ops: cleanOps(P[kd].ops) }, now = S[kd] || {}, own = now.list && now.list.length && JSON.stringify([now.list, now.dims || []]) !== JSON.stringify([q.list, q.dims]); if (q.list.length && (!own || await this.confirm('Rajz a projektben', 'Ehhez a projekthez rajz is tartozik. Betöltöd a tervezőasztalra a mostani rajzod helyére? Ha azt meg akarod tartani, előbb mentsd el a tervezőasztalon.'))) S[kd] = { ...now, ...q, name: String(P[kd].name || '').slice(0, 100), ref: null, proj: name }; } this.setProjRef(m, ref); m.projSig = this.projSig(m); this.saveSettings(); this.saveSessionSoon();
    this.status(`Projekt megnyitva: ${shown} (${P.programs.map(q => q.name).join(' és ')}${nS ? `, ${nS} alprogram` : ''}). ${notes.join(' ')}`);
  },
  projSide(m, s) { return m.type === 'mill' ? 'P' : s; },
  // a projekttel kapott alprogram; saját hivatkozása van, így szerkeszthető és visszamenthető a projektbe
  projSubRef(m, s, n) { const q = ((m.projSubs || {})[this.projSide(m, s)] || {})[String(n)]; return q ? { text: q.text, name: q.name || lbl(n), label: 'a projektből', ref: { type: 'proj', uri: `proj:${m.id}/${this.projSide(m, s)}/${n}`, m: m.id, s: this.projSide(m, s), n: String(n), name: q.name || lbl(n) } } : null; },
  saveProjSub(ref, text) { const m = this.settings.machines.find(x => x.id === ref.m), q = m && m.projSubs && m.projSubs[ref.s] && m.projSubs[ref.s][ref.n]; if (!q) return false; q.text = text; this.saveSettings(); return true; },
};
