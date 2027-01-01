// Fülek: a nyitott programok egy közös sorban, legfelül. Két revolvernél az összetartozó bal és jobb program egy fül.
// A gép a program adata (d.machineId): fülváltáskor a gép, a rajz, a szerszámok és a nyersdarab együtt vált.
// Belül oldalanként külön lista van (this.tabs.L / R), a párt a közös d.pair jelöli; amelyik oldalon nincs program, ott egy üres lap áll.
import { meshRef } from '../cnc/feat3d.js';
import { guessProgMode, isPureTurning } from '../cnc/guessmode.js';
import { refKey as refKeyOf } from './tooling.js';

const SIDES = ['L', 'R'], $ = q => document.querySelector(q), other = s => (s === 'L' ? 'R' : 'L');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const has = d => !!d && (d.loaded || d.dirty);
const TAG = { lathe: 'eszt.', mill: 'maró', mt: 'eszt.-maró' }, SIDE = { L: 'bal', R: 'jobb' };
// a program megnevezése az első sorok valamelyikéből: O0101(TENGELY)
export const progTitle = text => { for (const l of String(text || '').split('\n', 6)) { const m = /^\s*(?:O\d+|<[^>]*>)?\s*\(([^()]+)\)/i.exec(l); if (m && !/^(OFFSET|MASOLAT) [\d.]|^EREDETI$/.test(m[1].trim())) return m[1].trim(); } return ''; };

export const tabsMixin = {
  // ---- a fülek ----
  mate(d) { return (d && d.pair && this.tabs[other(d.side)].find(x => x.pair === d.pair && has(x))) || null; },
  unitOf(d) { const u = { L: null, R: null }, p = this.mate(d); u[d.side] = d; if (p) u[p.side] = p; return u; },
  units() {
    const seen = new Set(), out = [];
    for (const d of SIDES.flatMap(s => this.tabs[s]).filter(has).sort((a, b) => a.ord - b.ord)) { if (seen.has(d)) continue; const u = this.unitOf(d); for (const s of SIDES) if (u[s]) seen.add(u[s]); out.push(u); }
    return out;
  },
  curUnit() { const d = [...this.activeSides(), ...SIDES].map(s => this.docs[s]).find(has); return d ? this.unitOf(d) : null; },
  unitDocs(u) { return u ? SIDES.map(s => u[s]).filter(Boolean) : []; },
  unitIndex(u) { const d = this.unitDocs(u)[0]; return d ? this.units().findIndex(q => q[d.side] === d) : -1; },
  machineOf(d) { return (d && this.settings.machines.find(x => x.id === d.machineId)) || null; },

  // ---- alapműveletek: mindig van érvényes lap mindkét oldalon ----
  emptyDoc(s) { let d = this.tabs[s].find(x => !has(x)); if (!d) this.tabs[s].push(d = this.newDoc(s)); return d; },
  place(s, d) {
    const cur = this.docs[s]; if (cur === d) return;
    if (cur) { cur.state = cur.editor.view.state; if (cur.dirty) cur.res = null; }   // a még ki nem számolt módosítás se vesszen el
    clearTimeout(this.recalcTimers[s]); this.active[s] = this.tabs[s].indexOf(d); d.editor.setState(d.state || d.editor.makeState('')); this.selection[s] = null;
    if (!has(d)) { d.editor.setPickLine(null, false); d.editor.setSimLine(null, false); d.editor.setDiagnostics({ sync: [], warnings: [] }); }
  },
  removeDoc(d) {
    const s = d.side, T = this.tabs[s]; if (this.docs[s] === d) this.place(s, this.emptyDoc(s));
    const cur = this.docs[s]; T.splice(T.indexOf(d), 1); this.active[s] = T.indexOf(cur);
  },
  // a másik oldalra (revolverre) teszi át a programot; a nem mentett módosítás és a betallózott alprogramok is mennek vele
  moveDoc(d, to) {
    if (d.side === to) return; const text = this.docText(d); this.removeDoc(d);
    d.side = to; d.editor = this.editors[to]; d.res = null; d.state = d.editor.makeState(text); this.tabs[to].push(d);
  },
  pairDocs(a, b) { a.pair = b.pair = `${Date.now().toString(36)}-${a.id}-${b.id}`; b.machineId = a.machineId; },

  // egy fül megjelenítése mindenestül; u = null: üres lap (machine: ezen a gépen)
  async showUnit(u, o = {}) {
    const S = this.settings, D = this.unitDocs(u), d0 = D[0], same = SIDES.every(s => (u && u[s] ? this.docs[s] === u[s] : !has(this.docs[s])));
    if (!same) { this.pause(); const c = this.unitDocs(this.curUnit())[0]; if (c) c.t = this.time; }
    const mm = o.machine || this.machineOf(d0) || this.machine();
    if (d0 && !this.activeSides(mm).some(s => u[s])) {   // egy program, ami a gépnek ezen az oldalán nem látszana
      if (mm.type !== 'mill' && mm.turrets === 2) mm.sides = d0.side; else { this.moveDoc(d0, this.activeSides(mm)[0]); u = this.unitOf(d0); }
    }
    for (const s of SIDES) this.place(s, (u && u[s]) || this.emptyDoc(s));
    this.views.forEach(v => v.clearOverlays());
    const f = o.focus && u && u[o.focus] ? o.focus : D.length === 1 ? d0.side : null; if (f) { S.view.codeTab = f; this.lastEdSide = f; }
    for (const d of D) { d.cameFrom = null; if (!this.machineOf(d)) d.machineId = mm.id; }
    const t = same ? this.time : (d0 && d0.t) || 0;
    if (o.force || mm.id !== S.machine) { this.enterMachine(mm); await this.afterMachineChange(); }
    else { this.applyLayout(); let n = 0; for (const s of this.activeSides()) if (this.docs[s].loaded && !this.docs[s].res) { n++; await this.recalc(s, true); } if (!n) this.rebuildTimeline(); }
    for (const s of SIDES) this.updateName(s);
    this.setTime(t); this.visibleViews().forEach(v => v.fit()); this.shell.renderDock(); this.saveSessionSoon();
  },
  async switchTab(side, idx) { const d = this.tabs[side][idx]; if (d) await this.showUnit(has(d) ? this.unitOf(d) : null, { focus: side }); },
  // Ctrl+Tab / Ctrl+Shift+Tab: következő / előző fül
  async cycleTab(dir) {
    const U = this.units(), n = U.length; if (n < 2) return this.status(n ? 'Csak egy fül van nyitva.' : 'Nincs nyitott program.');
    const u = U[(this.unitIndex(this.curUnit()) + dir + n) % n]; await this.showUnit(u); const s = this.focusSide(); setTimeout(() => this.editors[s].view.focus(), 0);
  },

  // ---- bezárás ----
  async closeDocs(L) {
    L = L.filter(has); if (!L.length) return;
    // a projekt egy egység: ha a programja bezárul, vele megy minden, ami hozzá tartozik
    const PM = [...new Set(L.map(d => this.projMain(d)).filter(Boolean))]; for (const m of PM) L = [...new Set([...this.projDocs(m).filter(d => d.ref), ...L, ...this.projDocs(m)])];
    for (const d of L) if (d.dirty && !this.projMain(d)) {   // Enter: bezárás mentés nélkül; elvetett mentésnél nyitva marad
      if (this.docs[d.side] !== d) await this.showUnit(this.unitOf(d), { focus: d.side });
      const v = await this.askClose(d); if (!v) return;
      if (v !== 'drop') { try { await (v === 'as' ? this.saveProgramAs(d.side) : this.saveProgram(d.side)); } catch (e) { return this.alert('A mentés nem sikerült', esc(e.message || String(e)) + ' A program nyitva maradt.'); } if (d.dirty) return; }
    }
    for (const m of PM) if (this.projChanged(m)) {
      await this.showProject(m); const v = await this.askClose({ name: m.name }, 1); if (!v || (v !== 'drop' && !(await this.saveProject(v === 'as')))) return;
    }
    const front = L.some(d => this.docs[d.side] === d), at = this.unitIndex(this.unitOf(L[0])), rest = L.map(d => this.mate(d)).find(d => d && !L.includes(d));
    if (front) this.pause(); for (const d of L) { this.removeDoc(d); d.dirty = false; } if (rest) rest.pair = null;
    this.subVer = (this.subVer || 0) + 1;
    if (front) { const U = this.units(); const q = rest ? this.unitOf(rest) : U[Math.min(at, U.length - 1)] || null; await this.showUnit(q, q ? {} : { machine: this.ownMachine() }); }
    PM.forEach(m => this.dropProject(m));
    for (const s of this.activeSides()) if (this.docs[s].loaded) await this.recalc(s, false);   // ha a bezárt fül egy alprogram volt, a lemezen lévő szövege érvényes
    for (const s of SIDES) this.updateName(s);
    this.status(PM.length ? `${PM.map(m => m.name).join(', ')} projekt bezárva.` : `${L.map(d => d.name || 'program').join(' és ')} bezárva.`);
  },
  closeProgram(side) { return this.closeDocs([this.docs[side]]); },
  closeUnit(u = this.curUnit()) { return this.closeDocs(this.unitDocs(u)); },
  // Ctrl+Q: minden nyitott program bezárása (nem mentettnél egyszer kérdez)
  async closeAllPrograms() {
    const open = SIDES.flatMap(s => this.tabs[s]).filter(has); if (!open.length) return this.status('Nincs nyitott program.');
    const PM = this.settings.machines.filter(m => m.project && this.projDocs(m).length), dirty = [...open.filter(d => d.dirty && !this.projMain(d)), ...PM.filter(m => this.projChanged(m))];
    if (dirty.length && !(await this.confirm('Nem mentett változás', `Nem mentett: ${dirty.map(d => esc(d.name || 'program')).join(', ')}. Mindent bezársz mentés nélkül?`))) return;
    if (!dirty.length && !(await this.confirm('Minden bezárása', `Bezárod mind a(z) ${open.length} nyitott programot?`))) return;
    this.pause(); for (const d of open) { this.removeDoc(d); d.dirty = false; } await this.showUnit(null, { machine: this.ownMachine() }); PM.forEach(m => this.dropProject(m)); this.status(`Minden program bezárva (${open.length}).`);
  },

  // ---- párok ----
  async splitUnit(u) { const [a, b] = this.unitDocs(u); if (!b) return; a.pair = b.pair = null; await this.showUnit(this.unitOf(this.docs[this.focusSide()]), {}); this.status(`${a.name} és ${b.name}: külön fülön.`); },
  async joinDocs(a, b) { this.pairDocs(a, b); await this.showUnit(this.unitOf(a), { force: 1 }); this.status(`${a.name} és ${b.name}: egy fülön.`); },
  // két revolvernél: a program áttétele a másik oldalra; párnál a kettő helyet cserél
  async swapSide(side) {
    const to = other(side), d = this.docs[side], p = this.mate(d); if (!has(d) || !this.activeSides().includes(to)) return;
    this.pause(); this.moveDoc(d, to); if (p) this.moveDoc(p, side); d.homeSide = null; await this.showUnit(this.unitOf(d), { focus: to });
    this.status(p ? 'A bal és a jobb program helyet cserélt.' : `${d.name || 'Program'}: ${SIDE[to]} oldal`);
  },

  // ---- gép ----
  // a gép kiválasztása: csak annak a fülnek a gépe változik, amelyik elöl van
  async useMachine(id, side) {
    const cur = this.machine(), next = this.settings.machines.find(x => x.id === id), u = this.curUnit(); if (!next) return; if (next.project) return this.showProject(next);
    if (cur.project && next.id !== cur.id) {   // a projekt a sajátja marad: a másik gép legutóbbi füle vagy üres lapja jön
      const d = [...this.units()].reverse().flatMap(q => this.unitDocs(q)).find(q => q.machineId === next.id); await this.showUnit(d ? this.unitOf(d) : null, { machine: next }); return this.status(`${next.name}. A(z) ${cur.name} projekt a saját fülén nyitva maradt.`);
    }
    if (!u) { if (next.id !== cur.id) await this.showUnit(null, { machine: next }); else this.fillMachineSel(); return; }
    const d = u[side || this.focusSide()] || u.L || u.R, k = this.modeOf(next), cross = k !== this.modeOf(cur), g = cross && k !== 'mt' ? guessProgMode(this.docText(d)) : null;
    if (g && g.mode !== k) {
      const v = await new Promise(res => this.dialog({
        title: 'Biztosan ezt a programot?', body: `<p>A(z) <b>${esc(d.name || 'program')}</b> ${g.mode === 'mill' ? 'marógépes programnak' : 'esztergaprogramnak'} látszik (${esc(g.why)}), a(z) <b>${esc(next.name)}</b> viszont ${k === 'mill' ? 'marógép' : 'eszterga'}.</p><p>Üres lapot is nyithatok ezen a gépen. Ilyenkor a nyitott programok a saját gépükön maradnak.</p>`,
        buttons: [['Mégse', null], ['Ez a program kerüljön oda', 'move'], ['Üres lap', 'empty', true]], onClose: res }));
      if (v === 'empty') { await this.showUnit(null, { machine: next }); return this.status(`${next.name}: üres lap. A többi program a saját gépén maradt.`); }
      if (v !== 'move') return this.fillMachineSel();
    }
    if (cross) {
      const p = this.mate(d); if (p) d.pair = p.pair = null;
      const to = this.activeSides(next), want = d.homeSide && to.includes(d.homeSide) ? d.homeSide : to.includes(d.side) ? d.side : to[0];
      d.t = 0; d.machineId = id; if (want !== d.side) { d.homeSide = d.homeSide || d.side; this.pause(); this.moveDoc(d, want); }
      this.keepMachine(d); await this.showUnit(this.unitOf(d), { focus: d.side });
    } else { for (const x of this.unitDocs(u)) { x.machineId = id; this.keepMachine(x); } if (id !== cur.id) await this.showUnit(u); else this.fillMachineSel(); }
    this.status(`${this.unitDocs(this.curUnit()).map(x => x.name).join(' és ')}: ${next.name}`);
  },
  // amit te választottál, azt a program legközelebbi megnyitásakor is tudja
  keepMachine(d) { const k = refKeyOf(d.ref); if (!k) return; const m = { ...(this.settings.progMachine || {}) }; delete m[k]; m[k] = d.machineId; const K = Object.keys(m); while (K.length > 300) delete m[K.shift()]; this.settings.progMachine = m; this.saveSettings(); },
  // melyik gépen nyíljon meg a program: { m, why }
  machineFor(side, text, ref) {
    const S = this.settings, now = ref && ref.type === 'proj' ? this.machine() : this.ownMachine(), cur = this.modeOf(now), kept = ref && S.machines.find(x => x.id === (S.progMachine || {})[refKeyOf(ref)]);
    if (kept) return { m: kept }; if (!ref || ref.type === 'sample') return { m: now };
    const g = guessProgMode(text); if (!g || g.mode === cur || cur === 'mt' && (g.mode !== 'lathe' || !isPureTurning(text, now))) return { m: now };
    return { m: this.machineOfMode(g.mode, { side, text, loaded: true }), why: g.mode === 'mill' ? 'marógépes programnak' : 'esztergaprogramnak' };
  },

  // ---- a sor kirajzolása ----
  // azonos nevű füleknél, amiben eltérnek: az útvonaluk különböző mappái (melyik gépé), ha ez nem dönti el, a program megnevezése
  tellApart(U) {
    const out = U.map(() => ''), G = new Map(), nm = d => String(d.name || '').replace(/\.[^.]*$/, '').toUpperCase(); U.forEach((u, i) => { for (const n of new Set(this.unitDocs(u).map(nm))) G.set(n, [...(G.get(n) || []), i]); });
    for (const L of G.values()) {
      if (L.length < 2) continue;
      const segs = L.map(i => { const w = this.unitDocs(U[i]).map(d => this.whereOf(d).dir).find(Boolean); return w ? w.split(/[\\/]+/).filter(q => q && q !== '…' && !/^(bal|jobb|left|right)$/i.test(q)) : null; }), S = segs.filter(Boolean);
      // hátulról az első eltérő mappa; a projektből nyitott programnál csak az út vége ismert, ezért nem elölről számol
      let b = 0; const min = Math.min(...S.map(q => q.length)); if (S.length > 1) while (b < min && S.every(q => q[q.length - 1 - b] === S[0][S[0].length - 1 - b])) b++;
      const of = n => segs.map(q => (q && S.length > 1 ? q.slice(0, q.length - b).slice(-n).join('/') : '')), one = of(1), two = of(2), lab = new Set(two).size > new Set(one).size ? two : one, ok = lab.every(Boolean) && new Set(lab).size > 1;
      L.forEach((i, k) => { if (!out[i]) out[i] = ok ? lab[k] : progTitle(this.docText(this.unitDocs(U[i])[0])) || lab[k]; if (this.unitDocs(U[i]).every(d => !d.ref && d.from)) out[i] += out[i] ? ', projekt' : 'projekt'; });
    }
    return out;
  },
  unitLabel(u) {
    const [a, b] = this.unitDocs(u), m = this.machineOf(a), two = m && m.type !== 'mill' && (m.sides === 'dual' || m.turrets === 2), n = d => esc(d.name || 'Névtelen');
    if (b) return (a.name === b.name ? `${n(a)} <small class="tm">bal + jobb</small>` : `${n(a)} + ${n(b)}`); return n(a) + (two ? ` <small class="tm">${SIDE[a.side]}</small>` : '');
  },
  renderTabs() {
    if (!this.docs || !this.docs.L || !this.docs.R) return; this.diskBars();
    const row = $('#tabsTop'), bar = $('#tabsAll'); if (!bar) return;
    const U = this.units(), at = this.unitIndex(this.curUnit()), md = u => { const m = this.machineOf(this.unitDocs(u)[0]); return m ? this.modeOf(m) : ''; }, mix = new Set(U.map(md)).size > 1;
    const tip = u => this.unitDocs(u).map(d => { const t = progTitle(this.docText(d)); return this.whereOf(d).txt + (t ? ` (${t})` : ''); }).concat((this.machineOf(this.unitDocs(u)[0]) || {}).name || []).join('\n');
    const TW = this.tellApart(U), html = U.map((u, i) => `<span class="tab ${i === at ? 'on' : ''}"><button type="button" class="tn" data-u="${i}" ${i === at ? 'aria-current="true"' : ''} title="${esc(tip(u))}">${this.unitLabel(u)}${TW[i] ? `<small class="tm tw">${esc(TW[i])}</small>` : ''}${mix ? `<small class="tm">${TAG[md(u)] || ''}</small>` : ''}${this.unitDocs(u).some(d => d.dirty) ? '<i class="dot" title="Nem mentett változás"></i>' : ''}</button><button type="button" class="tx" data-x="${i}" aria-label="${esc(this.unitDocs(u).map(d => d.name).join(' és '))} bezárása" title="Bezárás">×</button></span>`).join('');
    if (bar._h !== html) {
      bar._h = html; bar.innerHTML = html;
      bar.querySelectorAll('.tn').forEach(b => b.onclick = () => { const u = this.units()[+b.dataset.u]; if (this.unitIndex(this.curUnit()) === +b.dataset.u) this.shell.tabMenu(); else this.showUnit(u); });
      bar.querySelectorAll('.tx').forEach(b => b.onclick = () => this.closeUnit(this.units()[+b.dataset.x]));
    }
    row.classList.toggle('none', !U.length); this.tabsFit();
    for (const s of SIDES) {   // két revolvernél a kártya fejlécében csak az oldal programja
      const d = this.docs[s], el = $('#pn' + s), h = has(d) ? `<span>${esc(d.name || 'Névtelen')}</span>${d.dirty ? '<i class="dot" title="Nem mentett változás"></i>' : ''}` : `<button type="button" class="btn" data-o>Megnyitás</button>${this.sideSubs(s).length ? '<button type="button" class="btn" data-s>Alprogram…</button>' : ''}`; if (!el || el._h === h) continue;
      el._h = h; el.innerHTML = h; const b = el.querySelector('[data-o]'), c = el.querySelector('[data-s]'); if (b) b.onclick = () => this.openProgram(s); if (c) c.onclick = () => this.shell.popup(c, [{ head: s === 'L' ? 'A bal program alprogramjai' : 'A jobb program alprogramjai' }, ...this.sideSubs(s)]);
    }
  },
  tabsFit() { const b = $('#tabsAll'); if (!b) return; $('#btnTabs').classList.toggle('off', b.scrollWidth <= b.clientWidth + 2); const on = b.querySelector('.tab.on'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'nearest' }); },
  tabList() {
    const at = this.unitIndex(this.curUnit());
    return this.units().map((u, i) => { const D = this.unitDocs(u), t = progTitle(this.docText(D[0])); return { n: D.map(d => d.name || 'Névtelen').join(' + '), d: [t, (this.machineOf(D[0]) || {}).name, this.whereOf(D[0]).txt].filter(Boolean).join(' · '), on: i === at, run: () => this.showUnit(u) }; });
  },

  // ---- munkamenet ----
  serTabs() {
    const out = {};
    for (const s of SIDES) out[s] = { tabs: this.tabs[s].filter(has).map(d => ({ name: d.name, ref: this.serRef(d.ref), text: this.docText(d), dirty: !!d.dirty, disk: d.disk || undefined, blank: d.blank || undefined, model: meshRef(d.model) || undefined, from: d.from || undefined, proj: d.proj && d.proj.ref.type !== 'fsa' ? d.proj : undefined, subOf: d.subOf || undefined, tooling: d.tooling || undefined, sheet: d.sheet || undefined, subs: [...(d.manualSubs || new Map())], subInfo: [...(d.manualInfo || new Map())].map(([n, i]) => [n, { name: i.name, ref: this.serRef(i.ref) }]), machine: d.machineId || null, pair: this.mate(d) ? d.pair : undefined, ord: d.ord, on: d === this.docs[s] || undefined, home: d.homeSide || undefined })) };
    return out;
  },
  async restoreSession() {
    let ses = null; try { ses = JSON.parse(localStorage.getItem('chipline-session') || 'null'); } catch { /* */ }
    let any = false; const S = this.settings;
    if (ses) {
      const src = Object.values(ses.modes || { all: ses.sides }).filter(Boolean), all = []; this.tabs = { L: [], R: [] }; this.active = { L: 0, R: 0 };
      for (const sd of src) for (const s of SIDES) for (const [i, t] of ((sd[s] || {}).tabs || []).entries()) { const d = await this.docFrom(s, t); d.on = t.on ?? (sd[s].active === i); this.tabs[s].push(d); all.push(d); }
      for (const s of SIDES) { if (!this.tabs[s].length) this.tabs[s].push(this.newDoc(s)); this.docs[s].editor.setState(this.docs[s].state || this.docs[s].editor.makeState('')); }
      all.sort((a, b) => a.ord - b.ord).forEach((d, i) => { d.ord = i - 1e6; if (!this.machineOf(d)) d.machineId = S.machine; });
      if (!(ses.v >= 4)) this.pairOld(all);
      any = all.length > 0;
      if (any) {
        const d = all.find(x => x.on && x.machineId === S.machine) || all.find(x => x.on) || all[0];
        await this.showUnit(this.unitOf(d), { force: 1 }); this.setTime(ses.time || 0); this.status('Előző munkamenet visszaállítva.');
      } else for (const s of SIDES) this.updateName(s);
    } else for (const s of SIDES) this.updateName(s);
    this.restoredDone = true; return any;
  },
  // régi munkamenet: ott még nem volt feljegyezve, mi tartozik össze
  pairOld(all) {
    const two = d => { const m = this.machineOf(d); return m && m.type !== 'mill' && (m.sides === 'dual' || m.turrets === 2); }, num = d => +(/\d+/.exec(d.name || '') || [NaN])[0], R = all.filter(d => d.side === 'R' && two(d));
    for (const ok of [(a, b) => a.on && b.on, (a, b) => a.name === b.name, (a, b) => num(b) === num(a) + 1]) for (const a of all) { if (a.side !== 'L' || a.pair || !two(a)) continue; const b = R.find(x => !x.pair && x.machineId === a.machineId && ok(a, x)); if (b) this.pairDocs(a, b); }
  },
};
