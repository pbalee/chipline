// Projektfájl (.cncproj): egy teljesen beállított megmunkálás egyetlen fájlban: programok, alprogramok, makrók, szerszámozás, nyersdarab, gépbeállítás.
// Megnyitáskor külön gépként kerül be, így a fogadó fél saját gépeihez, makróihoz nem nyúl. A Chipline és az Eszterga CNC Editor közös formátuma.
import { defaultMachine, defaultMillMachine, defaultMillTurnMachine } from './themes.js';
const FORMAT = 'cnc-projekt', SIDES = ['L', 'R'], esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const lbl = n => (/^\d+$/.test(String(n)) ? 'O' + String(n).padStart(4, '0') : `<${n}>`), clone = x => JSON.parse(JSON.stringify(x));
export const isProject = t => /^\uFEFF?\s*\{\s*"format"\s*:\s*"cnc-projekt"/.test(String(t || '').slice(0, 200));
// ékezet és minden nem ASCII jel kódolva, így bármilyen kódolású mentésen és üzenetküldőn sértetlenül átmegy
export const projectText = P => JSON.stringify(P, null, 1).replace(/[\u007f-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')) + '\n';
// idegen fájlból jövő adat: jelölőnyelvi jelek és a prototípus kulcsai nélkül
export function scrub(v, k = 0) {
  if (k > 12) return null; if (typeof v === 'string') return v.replace(/[<>"`]/g, '').slice(0, 500); if (v == null || typeof v === 'boolean') return v; if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (Array.isArray(v)) return v.slice(0, 20000).map(x => scrub(x, k + 1)); if (typeof v !== 'object') return null;
  const o = {}; for (const [q, x] of Object.entries(v).slice(0, 20000)) if (!/^(__proto__|constructor|prototype)$/.test(q)) o[scrub(q)] = scrub(x, k + 1); return o;
}
export function parseProject(text) {
  let P; try { P = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch { throw new Error('A projektfájl sérült, vagy nem teljes.'); }
  if (!P || P.format !== FORMAT || !P.machine || !['lathe', 'mill'].includes(P.machine.type) || !Array.isArray(P.programs)) throw new Error('Ez nem projektfájl.');
  if (P.v > 1) throw new Error('A projektfájl újabb programmal készült, frissítsd ezt a programot.');
  const programs = P.programs.filter(q => q && SIDES.includes(q.side) && typeof q.text === 'string').slice(0, 2).map(q => ({ side: q.side, name: scrub(String(q.name || 'program')), text: q.text, from: scrub(String(q.from || '')).slice(0, 200), tooling: scrub(q.tooling) || null, blank: scrub(q.blank) || null, sheet: scrub(q.sheet) || null,
    subs: (Array.isArray(q.subs) ? q.subs : []).filter(x => x && typeof x.text === 'string' && /^(\d+|[^<>"&]{1,60})$/.test(String(x.n))).map(x => ({ n: String(x.n), name: scrub(String(x.name || '')), text: x.text })) }));
  if (!programs.length) throw new Error('A projektben nincs program.');
  return { name: scrub(String(P.name || programs[0].name)), machine: scrub(P.machine), programs };
}

// a mappa utolsó négy tagja: ebből látszik, melyik gépé, de a felhasználó saját mappája nem kerül a fájlba
export const shortDir = s => { const p = String(s || '').split(/[\\/]+/).filter(Boolean); return (p.length > 4 ? '…/' : '') + p.slice(-4).join('/'); };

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
    const m = clone(this.machine()), missing = []; for (const k of ['subDirs', 'macroProfiles', 'macroProfile', 'projSubs', 'project', 'tools', 'latheTools']) delete m[k];
    const programs = this.activeSides().filter(s => this.docs[s].loaded).map(s => {
      const d = this.docs[s], text = this.docText(d), local = this.inFileNums(text), subs = [];
      for (const n of d.subCalls || []) { if (local.has(n)) continue; const t = this.subTextOf(s, n), i = (d.manualInfo && d.manualInfo.get(n)) || (d.subs && d.subs.get(n)) || {}; if (t) subs.push({ n: String(n), name: i.name || lbl(n), text: t }); else missing.push(lbl(n)); }
      return { side: s, name: d.name || 'program', text, from: d.ref ? shortDir(this.refDir(d.ref)) : d.from ? d.from.dir : '', subs, tooling: clone(this.ownTooling(s) || this.baseTooling(s)), blank: clone(this.projBlank(s) || null), sheet: clone(d.sheet || null) };
    });
    return { P: { format: FORMAT, v: 1, name: String((programs[0] || {}).name || 'projekt').replace(/\.[a-z0-9]{1,5}$/i, ''), machine: m, programs }, missing };
  },
  // a gép beállításaiban lévő egyszerű nyersdarab is a programhoz kerül
  projBlank(s) {
    if (this.blankDef) return s === this.activeSides()[0] ? this.blankDef(s).b : null; const m = this.machine(), q = m.stock || {}, z = m.mstock || {}; if (s !== this.activeSides()[0] || this.isMT()) return null;
    if (this.isMill()) { if (!z.shape || z.shape === 'none') return null; const { shape, ...o } = z; return { ...o, kind: shape }; } return q.on && +q.d > 0 && +q.l > 0 ? { kind: +q.di > 0 ? 'tube' : 'rod', d: +q.d, l: +q.l, di: +q.di || 0, z: +q.z || 0 } : null;
  },
  async saveProject() {
    if (!this.activeSides().some(s => this.docs[s].loaded)) return this.alert('Projekt mentése', 'Előbb nyiss meg egy programot.');
    const { P, missing } = this.buildProject(), m = P.machine, nM = ['macrosL', 'macrosR'].reduce((a, k) => a + Object.keys(m[k] || {}).length, 0), nT = P.programs.reduce((a, q) => a + Object.keys(q.tooling.lt || {}).length + (q.tooling.tools || []).length, 0), subs = P.programs.flatMap(q => q.subs);
    const ok = await new Promise(r => this.dialog({ title: 'Projekt mentése', buttons: [['Mégse', null], ['Mentés…', 'ok', true]], onClose: v => r(v === 'ok'), body: `<p>Egyetlen fájlba kerül minden, ami ehhez a megmunkáláshoz be van állítva. A kolléga megnyitja vagy behúzza, és ugyanezt látja.</p><ul class="pj">
      ${P.programs.map(q => `<li><b>${esc(q.name)}</b>${P.programs.length > 1 ? (q.side === 'L' ? ' (bal)' : ' (jobb)') : ''}</li>`).join('')}<li>${subs.length ? `${subs.length} alprogram: ${subs.slice(0, 8).map(q => esc(lbl(q.n))).join(', ')}${subs.length > 8 ? '…' : ''}` : 'nincs külön alprogram'}</li><li>${nM} makróérték</li><li>${nT} szerszám</li><li>${P.programs.some(q => q.blank && q.blank.kind !== 'none') ? 'nyersdarab' : 'nincs nyersdarab megadva'}</li><li>gép: ${esc(m.name)}, referenciaponttal és nézettel</li></ul>
      ${missing.length ? `<p class="pj-w"><b>Hiányzó alprogram: ${missing.map(esc).join(', ')}.</b> Nélküle a kollégánál is hiányozni fog.</p>` : ''}` }));
    if (!ok) return; const r = await this.platform.saveProgramAs(P.name.replace(/[^\p{L}\p{N}._ -]+/gu, '_') + '.cncproj', projectText(P), this.platform.kind === 'android' ? this.activeSides()[0] : undefined); if (r) this.status(`Projekt mentve: ${r.name}`);
  },
  async openProjectFile() {
    const r = await this.platform.openProgram(this.activeSides()[0]); if (!r) return; if (!isProject(r.text)) return this.alert('Projekt megnyitása', `A(z) ${esc(r.name)} nem projektfájl. Programot a Megnyitás menüponttal nyiss meg.`);
    return this.loadDoc(this.activeSides()[0], r.name, r.text, r.ref);
  },
  async openProject(text) {
    let P; try { P = parseProject(text); } catch (e) { return this.alert('Projekt megnyitása', esc(e.message)); }
    const S = this.settings, m0 = P.machine, base = m0.type === 'lathe' ? defaultMachine('x') : m0.kinType === 'millturn' ? defaultMillTurnMachine('x') : defaultMillMachine('x'), names = new Set(S.machines.map(m => m.id)), nT = P.programs.reduce((a, q) => a + q.subs.length, 0);
    let free = `Projekt ${P.name}`; const old = S.machines.find(m => m.project && m.id === free); if (!old) for (let i = 2; names.has(free); i++) free = `Projekt ${P.name} (${i})`;
    const v = await new Promise(r => this.dialog({ title: 'Projekt megnyitása', buttons: [['Mégse', null], ['Megnyitás', 'ok', true]], onClose: (x, f) => r(x === 'ok' ? f.elements.pn.value.trim() || free : null), body: `<p><b>${esc(P.name)}</b>: ${P.programs.map(q => esc(q.name)).join(' és ')}${nT ? `, ${nT} alprogrammal` : ''}, a makrókkal, szerszámokkal és a nyersdarabbal együtt.</p>
      <label class="row">Külön gépként kerül be, ezen a néven<input type="text" name="pn" value="${esc(free)}"></label><p class="hint">${old ? 'Ilyen nevű projekt már van nálad: ha marad a név, ez a frissebb kerül a helyére.' : 'A saját gépeid, makróid és szerszámaid nem változnak.'} Ha már nem kell, a Beállítások Gép fülén törölheted.</p>` }));
    if (!v) return; const name = scrub(v), had = S.machines.find(m => m.id === name);
    if (had && !had.project) return this.alert('Projekt megnyitása', `Már van ${esc(name)} nevű saját géped. Nyisd meg újra a projektet, és adj neki más nevet.`);
    const m = { ...base, ...m0, ...(base.mt ? { mt: { ...base.mt, ...(m0.mt || {}) } } : {}), ...(base.kin ? { kin: { ...base.kin, ...(m0.kin || {}) } } : {}), id: name, name, project: 1, macroProfiles: {}, macroProfile: null, projSubs: {}, tools: [], latheTools: {} }; for (const k of ['macrosL', 'macrosR', 'macroNames']) m[k] = m[k] && typeof m[k] === 'object' ? m[k] : {};
    if (m.type === 'mill') m.sides = 'L'; else if (!['dual', 'L', 'R'].includes(m.sides)) m.sides = 'dual';
    const act = this.activeSides(m), notes = []; for (const q of P.programs) if (q.subs.length) (m.projSubs[this.projSide(m, q.side)] = Object.fromEntries(q.subs.map(x => [x.n, { name: x.name, text: x.text }])));
    if (!this.blankDef) for (const q of P.programs) if (q.blank && q.blank.kind !== 'none') {   // itt a nyersdarab a gépé
      const b = q.blank; if (m.type === 'lathe' && (b.kind === 'rod' || b.kind === 'tube')) m.stock = { on: true, d: +b.d || 0, l: +b.l || 0, di: +b.di || 0, z: +b.z || 0 }; else if (m.type === 'mill' && m.kinType !== 'millturn' && (b.kind === 'box' || b.kind === 'cyl')) { const { kind, ...o } = b; m.mstock = { ...o, shape: kind }; } else if (m.kinType !== 'millturn') notes.push('A rajzolt vagy fekvő nyersdarabot csak a ChipLine tudja megjeleníteni.');
    }
    this.pause(); this.time = 0; if (had) S.machines[S.machines.indexOf(had)] = m; else S.machines.push(m); this._draft = null; const u = { L: null, R: null };
    for (const s of act) {
      const q = P.programs.find(x => x.side === s); if (!q) continue; const d = this.newDoc(s);
      Object.assign(d, { name: q.name, from: { project: P.name, dir: q.from || '' }, loaded: true, dirty: true, machineId: name, tooling: q.tooling && q.tooling.k ? { [name]: q.tooling } : null, blank: q.blank, sheet: q.sheet, dynCalls: new Set(), dynTried: new Set() }); d.state = d.editor.makeState(q.text.replace(/\r\n/g, '\n')); this.tabs[s].push(d); u[s] = d;
    }
    S.view.codeTab = act.includes(P.programs[0].side) ? P.programs[0].side : act[0]; if (S.view.hideCode && S.view.hideSim) S.view.hideCode = false;
    if (u.L && u.R) this.pairDocs(u.L, u.R); await this.showUnit(u, { force: 1, focus: S.view.codeTab }); this.setTime(0); this.saveSettings();
    this.status(`Projekt megnyitva: ${P.name}. ${notes.join(' ')} A programok még nincsenek fájlba mentve, a Program mentése kérdezi meg, hova kerüljenek.`);
  },
  projSide(m, s) { return m.type === 'mill' ? 'P' : s; },
  // a projekttel kapott alprogram; saját hivatkozása van, így szerkeszthető és visszamenthető a projektbe
  projSubRef(m, s, n) { const q = ((m.projSubs || {})[this.projSide(m, s)] || {})[String(n)]; return q ? { text: q.text, name: q.name || lbl(n), label: 'a projektből', ref: { type: 'proj', uri: `proj:${m.id}/${this.projSide(m, s)}/${n}`, m: m.id, s: this.projSide(m, s), n: String(n), name: q.name || lbl(n) } } : null; },
  saveProjSub(ref, text) { const m = this.settings.machines.find(x => x.id === ref.m), q = m && m.projSubs && m.projSubs[ref.s] && m.projSubs[ref.s][ref.n]; if (!q) return false; q.text = text; this.saveSettings(); return true; },
};
