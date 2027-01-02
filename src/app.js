// LemonNC – fő alkalmazás (programok, értelmezés, lejátszás); a felület kerete: ui/shell.js
import { MOUSE } from './ui/mouse.js';
import { commaDecimals } from './ui/decimal.js';
import { interpret } from './cnc/interp.js';
import { buildTimeline, stateAt, nextBoundary, prevBoundary } from './cnc/timeline.js';
import { NcEditor } from './ui/editor.js';
import { SimView, fmt } from './ui/simview.js';
import { THEMES, THEME_GROUPS, COLOR_LABELS, COLOR_GROUPS, defaultSettings, defaultMachine, defaultMillMachine, defaultMillTurnMachine, applyThemeCss, resolveTheme, styleUpgrade } from './ui/themes.js';
import { interpretMill, STOP_M } from './cnc/mill.js';
import { openStopCheck } from './ui/stopview.js';
import { MillView, MILL_PRESETS, tipLength, VIEW_LABELS, MT_NAMES } from './ui/millview.js';
import { MacroGrid } from './ui/macrogrid.js';
import { openCutCalc } from './ui/calc.js';
import { Shell } from './ui/shell.js';
import { createPlatform, bindTauriWindow, isTauri } from './platform/index.js';
import { progNumOf } from './platform/common.js';
import { SAMPLES } from './samples.gen.js';
import { diffLines, inlineDiff } from './ui/diff.js';
import { CompareView } from './ui/cmpview.js';
import { dragWindow, closeTop } from './ui/windows.js';
import { toolShape, toolKey, defAt, defOf, noseOf } from './cnc/lathetool.js';
import { compLathe, compMill } from './cnc/comp.js';
import { finishContour } from './cnc/finish.js';
import { evalExpr, exprToString, subExprs } from './cnc/expr.js';
import { buildSurface } from './cnc/surface.js';
import { blankStock, parseBlank, blankText, blankFromOutline, latheDef, millDef, isDrawn } from './cnc/blank.js';
import { millBase, millRemoval, guessMillTool, parseProfile, toolBase } from './cnc/millstock.js';
import { MillCut } from './ui/millcut.js';
import { findPivot, findPivotModel, pivotHits, tilted } from './cnc/findpivot.js';
import { meshOf } from './cnc/feat3d.js';
import { openBlankEditor } from './ui/blankedit.js';
import { useBrowser } from './ui/filebrowser.js';
import { addRecent } from './ui/recent.js';
import { toolingMixin, refKey } from './ui/tooling.js';
import { toolNotes } from './cnc/toolnames.js';
import { openInsert } from './ui/insertdraw.js';
import { tabsMixin, has as hasDoc } from './ui/tabs.js';
import { sheetMixin } from './ui/sketch.js';
import { diskMixin, print as diskPrint } from './ui/diskwatch.js';
import { modelMixin, openModel } from './ui/model.js';
import { projectMixin, isProject } from './ui/project.js';
import { resetMixin } from './ui/reset.js';
import { stockOf, stockFromText, simulateStock, rapidWarnings } from './cnc/stock.js';
import { openToolList } from './ui/toollist.js';
import { openEngrave } from './ui/engrave.js';
import { openDesk } from './ui/desk.js';
import { cleanModel } from './cnc/model.js';
import { isDraw } from './cnc/drawio.js';
import { renumber } from './cnc/renumber.js';
import { openSplit } from './ui/splitfile.js';
import { openPhotoImport } from './ui/ocr.js';
import { PathEdit } from './ui/pathedit.js';
import { onRedraw } from './ui/revolve.js';
import { onSolidRedraw } from './ui/solid.js';
import { ContourPanel } from './ui/contourpanel.js';

const SESSION_KEY = 'chipline-session';
let UID = 1;

const $ = s => document.querySelector(s);
const SIDES = ['L', 'R'];
const SIDE_HU = { L: 'Bal', R: 'Jobb' };
// fájlhivatkozás azonosítója (ugyanaz a fájl, akárhonnan nyitották)
// program címke: szám → O0012, név → <O77>
const progLabel = n => (typeof n === 'string' ? `<${n}>` : 'O' + String(n).padStart(4, '0'));
const refKeyOf = r => (r && ((r.tree && r.tree + '|' + r.path) || r.path || r.uri)) || null;
const VERSION = '0.81.0';

class App {
  constructor() {
    this.platform = createPlatform(); useBrowser(this); this.platform.hintDir = s => this.dirHint(s); this.platform.onDir = p => { if (p && this.settings.lastDir !== p) { this.settings.lastDir = p; this.saveSettings(); } };
    this.settings = defaultSettings();
    // fülek oldalanként; this.docs.L / this.docs.R mindig az aktív fül
    this.editors = {}; this.subEd = {}; this.subView = {};
    this.tabs = { L: [], R: [] };
    this.active = { L: 0, R: 0 };
    this.docs = {};
    for (const s of SIDES) Object.defineProperty(this.docs, s, { get: () => this.tabs[s][this.active[s]], enumerable: true });
    this.timeline = null; this.time = 0; this.playing = false;
    this.mode = 'info';
    this.selection = { L: null, R: null };
    this.recalcTimers = {};
    this.views = [];
  }

  async init() {
    try { if (this.platform.init) await this.platform.init(); } catch (e) { console.warn(e); }
    const saved = await this.platform.loadSettings().catch(() => null);
    if (saved) this.settings = mergeSettings(defaultSettings(), saved);
    this.settings.view.mcut = null; this.settings.view.hidePath = this.settings.view.hideStock = false;   // induláskor a pálya és a darab mindig látszik
    this.shell = new Shell(this);
    this.theme = applyThemeCss(this.settings);
    this.bindPaths();

    // szerkesztők
    for (const s of SIDES) {
      this.editors[s] = new NcEditor($('#ed' + s), {
        onChange: () => this.onEdit(s),
        onCursorLine: (ln) => this.onCursorLine(s, ln),
        onJumpLine: (ln) => this.jumpToLine(s, ln),
        onDropFiles: (files, uris) => this.openDropped(s, files, uris),
        getSync: () => { const m = this.machine(); return { min: m.syncMin, max: m.syncMax }; },
        onHistory: () => this.updateHistBtns(s),
        onContext: this.shell.touch ? null : (e, ln) => this.shell.codeMenu(s, e, ln),
      });
      this.editors[s].view.dom.addEventListener('focusin', () => { this.lastEdSide = s; });
      // futó alprogram nézete (csak olvasható)
      this.subEd[s] = new NcEditor($('#subvE' + s), { readOnly: true, getSync: () => { const m = this.machine(); return { min: m.syncMin, max: m.syncMax }; } });
      this.subView[s] = { prog: null, hidden: null };
      $('#subv' + s).querySelectorAll('[data-sv]').forEach(b => b.onclick = () => this.subViewAct(s, b.dataset.sv));
      this.tabs[s] = [this.newDoc(s)];
    }
    // vásznak
    this.views = [new SimView($('#cvA'), this, ['L', 'R']), new SimView($('#cvB'), this, ['R'])];
    this.mview = new MillView($('#cvM'), this);
    this.grid = new MacroGrid(this, $('#macroPanel'));

    this.bindUi();
    this.fillMachineSel();
    this.applyLayout();
    this.bindDrop();
    this.bindFontZoom(); this.bindUndoKeys();
    // mobilon a billentyűzet ne takarja el a szerkesztett mezőt (makró táblázat, párbeszédablakok)
    document.addEventListener('focusin', e => {
      const el = e.target; if (!el.matches || !el.matches('input, textarea, select')) return;
      if (!el.closest('.macro-panel, dialog, .ev-panel')) return;
      setTimeout(() => { try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch { /* */ } }, 350);
    });
    window.addEventListener('beforeunload', e => { if (this.wiped) return; this.saveSessionNow(); if (SIDES.some(s => this.tabs[s].some(d => d.dirty))) { e.preventDefault(); e.returnValue = ''; } });
    window.addEventListener('pagehide', () => this.saveSessionNow());
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') this.saveSessionNow(); });
    const restored = await this.restoreSession(); this.startDiskWatch();
    if (location.hash === '#demo' && !restored) this.loadSample();
    if (!this.settings.safetyAck && location.hash !== '#demo') setTimeout(() => this.shell.banner('A szimuláció tájékoztató jellegű, nem helyettesíti a gépen való szakmai ellenőrzést.', [['Részletek', () => this.safetyNotice()], ['Megértettem', () => { this.settings.safetyAck = VERSION; this.saveSettings(); }]]), 300);
    if (isTauri()) bindTauriWindow(this);
  }
  // CNC-biztonsági figyelmeztetés (első indításkor egyszer, és a Névjegyben)
  static SAFETY_HTML = `<p><b>FIGYELMEZTETÉS – A szimuláció kizárólag tájékoztató jellegű.</b></p>
    <p>Nem garantálja a CNC-program tényleges gépi végrehajtásának helyességét vagy biztonságosságát. A szimuláció nem helyettesíti a gépgyártói dokumentációt, a vezérlő tényleges viselkedésének ellenőrzését, az ütközésvizsgálatot, valamint a megfelelő biztonsági eljárásokat. Az anyagleválasztást esztergán és marón egyszerűsítve mutatja, esztergamarón nem. Ütközést csak a gyorsjárat és a nyersdarab között vizsgál, a szárat, a befogót és a gép részeit nem. Egyes ciklusokat és funkciókat nem vagy csak egyszerűsítve szimulál.</p>
    <p>A programot a gépen kizárólag megfelelő szakmai ellenőrzés után futtasd (próbafutás csökkentett előtolással, egyes mondatos léptetés, biztonságos távolság).</p>`;
  safetyNotice(first) {
    this.dialog({ title: 'Biztonsági figyelmeztetés', body: App.SAFETY_HTML + (first ? '<p class="hint">Ez az ablak csak egyszer jelenik meg; később a Súgó → Névjegy alatt is elolvasható.</p>' : ''),
      buttons: [['Megértettem', 'ok', true]], onClose: () => { if (!this.settings.safetyAck) { this.settings.safetyAck = VERSION; this.saveSettings(); } } });
  }
  // a programmal szállított licencjegyzék megjelenítése
  async showNotices() {
    let txt = null;
    try { const r = await fetch('THIRD-PARTY-NOTICES.txt'); if (r.ok) txt = await r.text(); } catch { /* */ }
    if (!txt && window.cncNative && window.cncNative.readAppFile) { try { txt = await window.cncNative.readAppFile('THIRD-PARTY-NOTICES.txt'); } catch { /* */ } }
    if (txt) { try { const r = await fetch('THIRD-PARTY-ANDROID.txt'); if (r.ok) txt += '\n\n' + await r.text(); } catch { /* */ } }
    if (txt && isTauri()) { try { const r = await fetch('THIRD-PARTY-WINDOWS.txt'); if (r.ok) txt += '\n\n' + await r.text(); } catch { /* */ } }
    if (!txt) { try { const x = new XMLHttpRequest(); x.open('GET', 'THIRD-PARTY-NOTICES.txt', false); x.send(); if (x.responseText) txt = x.responseText; } catch { /* */ } }
    const d = this.dialog({ title: 'Külső komponensek és licencek', body: txt ? `<pre class="notices">${esc(txt)}</pre>` : '<p>A licencjegyzék itt nem olvasható be. Megtalálod a program mappájában (THIRD-PARTY-NOTICES.md) és a GitHubon: github.com/pbalee/chipline/blob/main/THIRD-PARTY-NOTICES.md</p>', buttons: [['Bezár', 'ok', true]] });
    d.classList.add('wide');
  }

  // ---------- Dokumentumok / fülek ----------
  newDoc(side) {
    const id = UID++; return { id, ord: id, pair: null, side, name: null, ref: null, loaded: false, dirty: false, res: null, editor: this.editors[side], subs: null, manualSubs: new Map(), manualInfo: new Map(), state: null };
  }
  docText(d) {
    if (d === this.docs[d.side]) return d.editor.getText();
    return d.state ? d.state.doc.toString() : '';
  }
  // ---------- Munkamenet (bezárás után is megmarad) ----------
  serRef(ref) {
    if (!ref) return null;
    if (ref.type === 'fsa' || ref.type === 'dir') return { type: 'blob', name: ref.name || (ref.handle && ref.handle.name) || 'program' };
    return ref;
  }
  saveSessionSoon() { clearTimeout(this.sessTimer); this.sessTimer = setTimeout(() => this.saveSessionNow(), 1200); }
  saveSessionNow() {
    if (!this.restoredDone || this.wiped) return;
    clearTimeout(this.sessTimer);
    try {
      // minden üzemmód programja egy közös listában van, a fülek a gépüket jegyzik meg
      localStorage.setItem(SESSION_KEY, JSON.stringify({ v: 4, time: this.time, modes: { all: this.serTabs() } }));
    } catch (e) { console.warn('munkamenet mentése sikertelen', e); }
  }
  // egy elmentett program visszaállítása
  async docFrom(s, t) {
    const d = this.newDoc(s);
    d.name = t.name; d.ref = t.ref; d.loaded = true; d.dirty = !!t.dirty; d.machineId = t.machine || null; d.tooling = this.toolingFor(t.ref) || t.tooling || null; d.sheet = t.sheet || this.sheetFor(t.ref); d.blank = t.blank || null; d.model = cleanModel(t.model); this.wakeModel(d); d.from = t.from || null; d.proj = t.proj || null;
    d.pair = t.pair || null; d.subOf = t.subOf || null; d.ord = t.ord ?? d.ord; d.homeSide = t.home || null; d.manualSubs = new Map(t.subs || []); d.manualInfo = new Map(t.subInfo || []);
    let text = t.text || '';
    // nem módosított fájl: friss tartalom a lemezről, ha elérhető
    if (!d.dirty && d.ref && ['path', 'uri', 'tree'].includes(d.ref.type) && this.platform.readRef) {
      try { const fresh = await this.platform.readRef(d.ref); if (typeof fresh === 'string') { text = fresh.replace(/\r\n/g, '\n'); d.disk = diskPrint(fresh); } } catch { /* */ }
    }
    d.disk = d.disk || t.disk || null; if (!d.disk && this.canReload(d)) { if (d.dirty) this.markDisk(d); else d.disk = diskPrint(text); }
    d.state = d.editor.makeState(text); return d;
  }

  // ---------- Gép, oldalak, elrendezés ----------
  machine() {
    let m = this.settings.machines.find(x => x.id === this.settings.machine);
    if (!m) { m = this.settings.machines[0] || defaultMachine('Eszterga 1'); this.settings.machine = m.id; }
    return m;
  }
  isMill() { return this.machine().type === 'mill'; }
  activeSides(m = this.machine()) { if (m.type === 'mill') return ['L']; return m.sides === 'dual' ? ['L', 'R'] : [m.sides]; }
  allViews() { return [...this.views, this.mview]; }
  libSide(side) { return this.isMill() ? 'P' : side; }
  refFor(side) { const m = this.machine(); return side === 'L' ? m.refL : m.refR; }

  // ---------- Üzemmód: eszterga / marás ----------
  modeOf(m) { return m.type === 'mill' ? (m.kinType === 'millturn' ? 'mt' : 'mill') : 'lathe'; }
  // egyrevolveres (sima) eszterga: nincs bal / jobb, a program csak „program”
  isSingle() { const m = this.machine(); return !!m && this.modeOf(m) === 'lathe' && m.sides !== 'dual' && m.turrets !== 2; }
  // bal / jobb csak ott szerepel a feliratokban, ahol tényleg két oldal van
  lone() { return this.isMill() || this.isSingle(); }
  sideLbl(s) { return this.lone() ? 'Program' : SIDE_HU[s]; }
  sideProg(s) { return this.lone() ? 'Program' : SIDE_HU[s] + ' program'; }
  sidePre(s) { return this.lone() ? '' : SIDE_HU[s] + ' · '; }
  isMT() { const m = this.machine(); return m.type === 'mill' && m.kinType === 'millturn'; }
  // sima (egy revolveres) eszterga: ez az alap; ha nincs a gépek között, létrejön
  plainLathe() {
    const S = this.settings, one = S.machines.filter(x => !x.project && isPlainLathe(x)), last = one.find(x => x.id === (S.lastMachine || {}).lathe);
    let m = last || one.find(x => x.orient === 'h') || one[0]; if (!m) { m = newPlainLathe(S.machines); S.machines.unshift(m); }
    return m;
  }
  // melyik esztergára való a program: szinkronkóddal (vagy ha a jobb oldalról jött) két revolveresre; egyébként a sima esztergára
  latheFor(d) {
    const S = this.settings, L = S.machines.filter(x => !x.project && this.modeOf(x) === 'lathe'), last = L.find(x => x.id === (S.lastMachine || {}).lathe);
    const codes = [...String(d.text ?? this.docText(d)).replace(/\([^)]*\)?/g, ' ').matchAll(/M(\d{3})(?!\d)/gi)].map(q => +q[1]);
    const dual = [last, ...L].find(m => m && m.sides === 'dual' && (d.homeSide === 'R' || codes.some(c => c >= (m.syncMin ?? 500) && c <= (m.syncMax ?? 599))));
    return dual || this.plainLathe();
  }
  // az üzemmód legutóbb használt gépe; ha még nincs ilyen gép, létrejön
  machineOfMode(mode, d) {
    const S = this.settings, L = S.machines.filter(x => !x.project && this.modeOf(x) === mode); let m = mode === 'lathe' && d ? this.latheFor(d) : L.find(x => x.id === (S.lastMachine || {})[mode]) || L[0];
    if (!m) { m = mode === 'mt' ? defaultMillTurnMachine('Esztergamaró') : mode === 'mill' ? defaultMillMachine('Marógép') : defaultMachine('Eszterga'); S.machines.push(m); }
    return m;
  }
  setMachineMode(mode, side) { if (this.modeOf(this.machine()) !== mode) return this.useMachine(this.machineOfMode(mode, this.docs[side || this.focusSide()]).id, side); }
  // átállás egy (akár más üzemmódú) gépre; a nyitott programok maradnak
  enterMachine(next) {
    const cur = this.machine(), S = this.settings, cross = this.modeOf(cur) !== this.modeOf(next);
    if (cross) {
      this.pause(); this.time = 0; this.timeline = null; this.stockSim = null; this.millSim = null;   // a régi pálya nem az új nézetbe való
      if (this.probe) { this.probe = null; const b = $('#banner'); if (b) b.classList.add('hidden'); }
      S.lastMachine = { ...(S.lastMachine || {}), [this.modeOf(cur)]: cur.id, [this.modeOf(next)]: next.id };
      for (const s of SIDES) { this.selection[s] = null; for (const d of this.tabs[s]) d.res = null; }
      this.allViews().forEach(v => { v.fitted = false; });
    }
    S.machine = next.id;
    return cross;
  }
  fillMachineSel() {
    document.body.dataset.mtype = this.isMill() ? 'mill' : 'lathe'; document.body.classList.toggle('is-mt', this.isMT());
    this.shell.updateMachine(); this.fillViewLbl();
  }
  fillViewLbl() { this.shell.updateCube(); }
  // segédrács a szimuláción: be / ki és osztás ('auto' vagy mm)
  setGrid(on, step) {
    const v = this.settings.view;
    v.grid = !!on; if (step !== undefined) v.gridStep = step;
    this.saveSettings(); this.fillViewLbl(); this.renderViews();
    this.status(v.grid ? `Segédrács: ${v.gridStep && v.gridStep !== 'auto' ? v.gridStep + ' mm' : 'automatikus osztás'}` : 'Segédrács kikapcsolva');
  }
  // eszterga – nevezetes nézetek: a kép iránya (vízszintes / függőleges), elforgatás és térbeli billentés együtt
  // két revolvernél a kép alapból függőleges; a vízszinteshez 90°-kal elforgatja (Z jobbra)
  latheNamed() {
    const m = this.machine(), dual = m.sides === 'dual', rot = ((m.viewRot || 0) % 360 + 360) % 360, t = m.viewTilt;
    const horiz = dual ? rot === this.dualHorizRot() : (m.orient === 'h' && rot === 0);
    const vert = dual ? rot === 0 : (m.orient !== 'h' && rot === 0);
    if (!t) return horiz ? 'h' : vert ? 'v' : null;
    if (vert && t[0] === ISO_UP[0] && t[1] === ISO_UP[1]) return 'iso';
    if (!horiz) return null;
    for (const k in LATHE_TILT) if (t[0] === LATHE_TILT[k][0] && t[1] === LATHE_TILT[k][1]) return k;
    return null;
  }
  dualHorizRot() {   // melyik 90°-os forgatásnál mutat a Z jobbra a két revolveres (függőleges) képen
    const v = this.views[0]; if (!v) return 90;
    const m = this.machine(), r0 = m.viewRot, t0 = m.viewTilt; delete m.viewTilt;
    m.viewRot = 90; const b = v.M[1]; m.viewRot = r0; if (t0) m.viewTilt = t0;
    return b > 0 ? 90 : 270;
  }
  // a gép alapnézete: amit utoljára síkbeli nézetnek választott; két revolveres gépnél magától a függőleges, akkor is, ha csak az egyik oldal látszik
  homeView() { const m = this.machine(); return m.homeView || (m.sides === 'dual' || m.turrets === 2 ? 'v' : m.orient === 'h' ? 'h' : 'v'); }
  // auto: a program vált (3D-ből vissza, oldalváltás), nem a felhasználó választott új alapnézetet
  setLatheView(k, auto = false) {
    const m = this.machine(), dual = m.sides === 'dual';
    if (k === 'home') { k = this.homeView(); auto = true; }
    if (!auto && (k === 'h' || k === 'v')) m.homeView = k; else if (!m.homeView) m.homeView = this.homeView();
    delete m.viewTilt; m.viewRot = 0;
    if (dual) m.orient = 'v';
    const up = k === 'iso' && this.homeView() === 'v';   // függőleges eszterga térben is állva
    if (k === 'v' || up) { if (!dual) m.orient = 'v'; }
    else { if (dual) m.viewRot = this.dualHorizRot(); else m.orient = 'h'; }
    if (LATHE_TILT[k]) m.viewTilt = [...(up ? ISO_UP : LATHE_TILT[k])];
    this.views.forEach(v => { v.fitted = false; });
    this.afterMachineChange();
    this.views.forEach(v => v.fit());
  }
  // eszterga – revolverek: csak bal / csak jobb / két revolver (a kép iránya marad)
  setLatheLayout(sides, turrets) {
    const m = this.machine(); if (this.modeOf(m) !== 'lathe') return;
    const was = this.latheNamed();
    m.sides = sides; m.turrets = turrets;
    if (sides !== 'dual' && !m.orient) m.orient = 'h';
    this.setLatheView(was || 'home', true);
    this.saveSettings();
    this.status(turrets === 1 ? 'Egy revolveres (sima) eszterga' : sides === 'dual' ? 'Két revolver' : sides === 'L' ? 'Két revolverből csak a bal' : 'Két revolverből csak a jobb');
  }
  // a beírt gépnév: meglévő gép, vagy új gép a mostani beállításaival
  applyMachineName(name) {
    name = name.trim();
    const cur = this.machine();
    if (!name || name === cur.name) { this.fillMachineSel(); return; }
    const mode = this.modeOf(cur);
    let m = this.settings.machines.find(x => !x.project && this.modeOf(x) === mode && x.name.toLowerCase() === name.toLowerCase());
    if (!m) {
      let id = name.replace(/[\\/:*?"<>|]/g, '_'); let k = 2;
      while (this.settings.machines.some(x => x.id === id)) id = name.replace(/[\\/:*?"<>|]/g, '_') + '-' + k++;
      m = JSON.parse(JSON.stringify(cur)); m.id = id; m.name = name; m.macroProfile = null; for (const k of ['project', 'projRef', 'projPrev', 'projBase', 'projSig', 'projSubs', 'prod', 'prodVar']) delete m[k];
      this.settings.machines.push(m);
      this.status(`Új gép: „${name}” – a(z) ${cur.name} beállításait (referenciapontok, makrók, szerszámok) átvette. A ⚙ Beállításokban módosítható.`);
    }
    this.useMachine(m.id);
  }
  machineName(id) { const m = this.settings.machines.find(x => x.id === id); return m ? m.name : null; }
  applyLayout() {
    const sides = this.activeSides(), v = this.settings.view, mill = this.isMill(), single = this.isSingle(), B = document.body;
    B.dataset.sides = mill ? 'L' : this.machine().sides;
    B.dataset.mtype = mill ? 'mill' : 'lathe';
    B.dataset.single = single ? '1' : '0';
    B.dataset.codetab = v.codeTab || 'L';
    $('#wrapM').classList.toggle('hidden', !mill);
    $('#wrapA').classList.toggle('hidden', mill);
    const split = sides.length === 2 && v.layout === 'split';
    $('#wrapB').classList.toggle('hidden', !split || mill);
    if (!mill) { if (split) { this.views[0].setSides(['L']); this.views[1].setSides(['R']); } else this.views[0].setSides(sides); }
    this.updateMillPresetUi();
    this.shell.layout();
    this.rebuildTimeline();
    requestAnimationFrame(() => { if (mill) this.mview.resize(); else this.views.forEach(w => w.resize()); });
  }
  visibleViews() { if (this.isMill()) return [this.mview]; return $('#wrapB').classList.contains('hidden') ? [this.views[0]] : this.views; }
  updateMillPresetUi() { this.fillViewLbl(); }

  // ---------- Felület események ----------
  bindUi() {
    document.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => this.action(b.dataset.act)));
    this.shell.bind();
    $('#btnPlay').onclick = () => this.togglePlay();
    $('#btnNext').onclick = () => this.step(1);
    $('#btnPrev').onclick = () => this.step(-1);
    $('#btnStart').onclick = () => this.toStart();
    $('#btnEnd').onclick = () => this.toEnd();
    $('#scrub').oninput = e => { this.pause(); this.setTime((this.timeline?.total || 0) * e.target.value / 10000); };
    this.bindMacroPanel();
    this.cof = new ContourPanel(this); this.pe = new PathEdit(this); this.mcut = new MillCut(this); for (const f of [onRedraw, onSolidRedraw]) f(() => this.allViews().forEach(v => v.w && v.render()));
    window.addEventListener('wheel', e => this.fontWheel(e), { passive: false, capture: true });
    window.cncBack = () => closeTop(this);   // Android Vissza gomb (MainActivity)
    $('#evClose').onclick = () => $('#evalPanel').classList.add('hidden');
    { // húzható kiértékelő ablak
      const P = $('#evalPanel'), head = P.querySelector('.mp-head');
      head.style.cursor = 'move'; head.style.touchAction = 'none';
      head.addEventListener('pointerdown', e => {
        if (e.target.closest('button')) return;
        const r = P.getBoundingClientRect(); const ox = e.clientX - r.left, oy = e.clientY - r.top;
        head.setPointerCapture(e.pointerId);
        const mv = ev => { P.style.left = Math.max(0, Math.min(window.innerWidth - 80, ev.clientX - ox)) + 'px'; P.style.top = Math.max(0, Math.min(window.innerHeight - 40, ev.clientY - oy)) + 'px'; };
        const up = () => { head.removeEventListener('pointermove', mv); head.removeEventListener('pointerup', up); };
        head.addEventListener('pointermove', mv); head.addEventListener('pointerup', up);
      });
    }
    $('#evRefresh').onclick = () => this.showEval(this.evalSide || this.activeSides()[0]);
    window.addEventListener('keydown', e => {
      const mod = (e.ctrlKey || e.metaKey) && !e.altKey, k = (e.key || '').toLowerCase();
      if (mod && document.querySelector('dialog[open]')) return;        // párbeszédablak közben ne
      if (mod && k === 'k') { e.preventDefault(); this.shell.palette(); }
      else if (mod && k === 'g') { e.preventDefault(); this.shell.palette('N'); }
      else if (mod && k === 's') { e.preventDefault(); const s = this.focusSide(), d = this.docs[s]; if (e.shiftKey) this.action((this.projMain(d) ? 'saveAs' : 'save') + s); else if (this.activeSides().some(x => this.docs[x].loaded)) this.saveProject(); else this.action('save' + s); }
      else if (mod && (k === 'tab' || e.code === 'Tab')) { e.preventDefault(); this.cycleTab(e.shiftKey ? -1 : 1); }
      else if (mod && k === 'w') { e.preventDefault(); this.closeUnit(); }
      else if (mod && k === 'e') { e.preventDefault(); this.setMode(this.mode === 'edit' ? 'info' : 'edit'); }
      else if (mod && k === 'q') { e.preventDefault(); this.closeAllPrograms(); }
      else if (mod && k === 'n') { e.preventDefault(); this.newProgram(this.focusSide()); }
      else if (mod && k === 'o') { e.preventDefault(); this.action('open' + this.focusSide()); }
      else if (e.key === 'F5') { e.preventDefault(); e.shiftKey ? this.toStart() : this.togglePlay(); }
      // szóköz: lejátszás / megállítás, ha épp nem írsz valahová
      else if (e.code === 'Space' && !mod && !e.altKey && !e.shiftKey && !(e.target.closest && e.target.closest('input, textarea, select, [contenteditable=true], dialog, [role=menu]'))) { e.preventDefault(); if (!e.repeat) this.togglePlay(); }
      else if (e.key === 'F9') { e.preventDefault(); this.showEval(this.focusSide()); }
      else if (e.key === 'F10') { e.preventDefault(); this.step(e.shiftKey ? -1 : 1); }
      else if (e.key === 'Escape') { if (this.cof.cancelPick()) return; this.shell.closePopups(); if (this.mode !== 'info') this.setMode('info'); this.allViews().forEach(v => v.clearOverlays()); this.selection = { L: null, R: null }; SIDES.forEach(s => this.docs[s].editor.setPickLine(null, false)); this.renderViews(); }
    });
  }
  // N mondatszámok újraszámozása / törlése (visszavonható, Ctrl+Z)
  renumberDialog(side) {
    const d = this.docs[side]; if (!d || !d.editor) return;
    const two = this.activeSides().length === 2;
    const dlg = this.dialog({
      title: 'N mondatszámok',
      body: `${two ? `<label class="row">Program <select name="rSide"><option value="L"${side === 'L' ? ' selected' : ''}>Bal</option><option value="R"${side === 'R' ? ' selected' : ''}>Jobb</option></select></label>` : ''}
        <label class="row">Művelet <select name="rMode"><option value="all">Újraszámozás – minden mondat</option><option value="existing">Újraszámozás – csak ahol már van N</option><option value="remove">N-ek törlése</option></select></label>
        <label class="row">Kezdő szám <input type="number" name="rStart" value="10" min="0"></label>
        <label class="row">Lépés <input type="number" name="rStep" value="10" min="1"></label>
        <p class="hint">A hivatkozások (GOTO, G70–G73 P/Q, M99 P) együtt változnak; törlésnél a hivatkozott N-ek megmaradnak. A program fejléce (O…), a megjegyzések és a % sorok nem kapnak számot. Visszavonható: Ctrl+Z.</p>`,
      buttons: [['Mégse', null], ['Végrehajtás', 'ok', true]],
      onClose: (v, f) => {
        if (v !== 'ok') return;
        const E = f.elements; const s = two ? E.rSide.value : side; const dd = this.docs[s];
        const r = renumber(dd.editor.getText(), { mode: E.rMode.value, start: Math.max(0, parseInt(E.rStart.value, 10) || 10), step: Math.max(1, parseInt(E.rStep.value, 10) || 10) });
        if (!r.changed) { this.status('Nincs változás.'); return; }
        const v2 = dd.editor.view; v2.dispatch({ changes: { from: 0, to: v2.state.doc.length, insert: r.text } });
        this.onEdit(s);
        this.status(`${r.changed} mondat módosítva.` + (r.missing.length ? ` Figyelem: nem létező N-re mutató hivatkozás: ${r.missing.join(', ')}` : ''));
      },
    });
    return dlg;
  }
  focusSide() {
    const a = document.activeElement;
    if (a && $('#paneR').contains(a)) return 'R';
    if (a && $('#paneL').contains(a)) return 'L';
    return this.activeSides().includes(this.lastEdSide) ? this.lastEdSide : this.activeSides()[0];
  }
  setMode(m) {
    this.mode = m;
    this.shell.updateMode();
    this.allViews().forEach(v => v.clearOverlays());
    if (this.pe) this.pe.modeChanged();
    this.status({ edit: this.pe && this.pe.coarse ? 'Pálya szerkesztése' : 'Pálya szerkesztése: jelölj ki vonalat vagy sarkot. Húzással vagy X, Y, Z billentyűvel és számmal mozdíthatod, Delete töröl, Esc kilép.', info: 'Kattints egy pályaszakaszra a technológiához.', measure: 'Mérés: jelölj ki két pontot. A jelölt pontra ugrik, Shifttel nem; görgővel nagyíthatsz, Esc: vége.', zero: 'Nullpont mérés: jelölj ki egy pontot – X/Z a G54 nullponttól.' }[m]);
  }
  async afterMachineChange() {
    const t = this.time;
    // marón / esztergamarón a géphez megjegyzett nézet
    const mm = this.machine();
    if (this.mview && this.isMill() && this._viewMachine !== mm.id) {
      const want = mm.viewPreset || (mm.kinType === 'millturn' && !(mm.mt && mm.mt.orient === 'v') ? 'lathe' : 'iso');
      if (this.mview.preset !== want) { this.mview.setPreset(want); this.updateMillPresetUi(); }
    }
    this._viewMachine = mm.id;
    this.fillMachineSel();
    for (const s of SIDES) if (!this.activeSides().includes(s)) this.docs[s].res = null;
    this.applyLayout();
    for (const s of this.activeSides()) if (this.docs[s].loaded) await this.recalc(s, true);
    this.setTime(t);
    this.saveSettings();
  }

  async action(a) {
    try {
      const side = a.slice(-1);
      if (a === 'openL' || a === 'openR') return this.openProgram(side);
      if (a === 'saveL' || a === 'saveR') return this.saveProgram(side);
      if (a === 'newL' || a === 'newR') return this.newProgram(side);
      if (a === 'refreshL' || a === 'refreshR') return this.refreshAll();
      if (a === 'reloadL' || a === 'reloadR') return this.reloadDisk(side);
      if (a === 'undoL' || a === 'undoR') return this.editors[side].undo();
      if (a === 'redoL' || a === 'redoR') return this.editors[side].redo();
      if (a === 'saveAsL' || a === 'saveAsR') return this.saveProgramAs(side);
      if (a === 'toLibL' || a === 'toLibR') return this.saveToLibrary(side);
      if (a === 'evalL' || a === 'evalR') return this.showEval(this.activeSides().includes(side) ? side : this.activeSides()[0]);
      if (a === 'macroL' || a === 'macroR') return this.openMacroPanel(this.activeSides().includes(side) ? side : this.activeSides()[0]);
      if (a === 'subL' || a === 'subR') return this.openSubPanel(side);
      if (a === 'closeL' || a === 'closeR') return this.closeProgram(side);
      if (a === 'closeTab') return this.closeUnit();
      if (a === 'cmpL' || a === 'cmpR') return this.compare(side);
      if (a === 'jumpL' || a === 'jumpR') return this.jumpToLine(side, this.docs[side].editor.currentLine());
      if (a === 'lib') return this.browseLibrary();
      if (a === 'settings') return this.openSettings();
      if (a === 'ref') return this.openRefDialog();
      if (a === 'stops') return openStopCheck(this);
      if (a === 'sample') return this.loadSample();
      if (a === 'calc') return openCutCalc(this);
      if (a === 'tools') return openToolList(this);
      if (a === 'engrave') return openEngrave(this);
      if (a === 'desk') return openDesk(this); if (a === 'model') return openModel(this); if (a === 'modelcmp') return this.cmpOn ? this.setCompare(false) : this.startCompare();
      if (a === 'cof') return this.cof.open();
      if (a === 'pathOfs') { if (this.mode !== 'edit') this.setMode('edit'); return this.pe.act('offset'); }
      if (a === 'moveMode') return this.moveDialog();
      if (a === 'quit') return this.quit();
      if (a === 'ocr') return openPhotoImport(this);
      if (a === 'split') return await openSplit(this);
      if (a === 'renumL' || a === 'renumR') return this.renumberDialog(side);
      if (a === 'renum') return this.renumberDialog(this.focusSide());
      if (a === 'layoutS') return this.setLatheLayout('L', 1);
      if (a === 'layoutL' || a === 'layoutR' || a === 'layoutD') return this.setLatheLayout(a === 'layoutD' ? 'dual' : a.slice(-1), 2);
      if (a === 'about') return this.about();
      if (a === 'fontDown') return this.setFontSize(-1);
      if (a === 'fontUp') return this.setFontSize(+1);
    } catch (e) {
      console.error(e); this.alert('Hiba', esc(e.message || String(e)));
    }
  }

  // ---------- Fájlok ----------
  // a tallózás ott kezdődik, ahol a mostani program van; két revolvernél a másik oldal programja mellett
  dirHint(side) { const p = s => { const d = this.docs[s]; return d && d.loaded && d.ref && d.ref.type === 'path' && d.ref.path ? this.refDir(d.ref) : ''; }; const m = this.machine(), r = m.project && this.projRefOf(m); return p(side) || p(side === 'L' ? 'R' : 'L') || (r && r.type === 'path' && this.refDir(r)) || this.settings.lastDir || undefined; }
  async openProgram(side) {
    if (!this.activeSides().includes(side)) side = this.activeSides()[0];
    const r = await this.platform.openProgram(side, this.dirHint(side));
    if (!r) return;
    this.loadDoc(side, r.name, r.text, r.ref);
  }
  // szerkesztő betűmérete: menü, Ctrl +/−, két ujjas csippentés
  // Ctrl + görgő bármelyik szerkesztő fölött: betűméret (tapipadon is, a kis lépéseket összegyűjti)
  fontWheel(e) {
    if (!(e.ctrlKey || e.metaKey) || !(e.target instanceof Element) || !e.target.closest('.cm-editor')) return;
    e.preventDefault(); e.stopPropagation(); this._fw = (this._fw || 0) + (e.deltaMode ? e.deltaY * 30 : e.deltaY);
    if (Math.abs(this._fw) >= 30) { this.setFontSize(this._fw < 0 ? 1 : -1); this._fw = 0; }
  }
  setFontSize(d, abs) {
    const S = this.settings; const cur = S.fontSize || 14;
    const v = Math.min(32, Math.max(7, abs != null ? abs : cur + d));
    if (v === S.fontSize) return;
    S.fontSize = v; this.theme = applyThemeCss(S);
    SIDES.forEach(s => this.docs[s].editor.refresh());
    this.status(`Betűméret: ${v} px`);
    clearTimeout(this._fsT); this._fsT = setTimeout(() => this.saveSettings(), 600);
  }
  bindFontZoom() {
    window.addEventListener('keydown', e => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      if (e.key === '+' || e.key === '=') { e.preventDefault(); this.setFontSize(+1); }
      else if (e.key === '-') { e.preventDefault(); this.setFontSize(-1); }
      else if (e.key === '0') { e.preventDefault(); this.setFontSize(0, 14); }
    });
    for (const s of SIDES) {
      const el = this.editors[s].view.dom; let d0 = 0, f0 = 14;
      const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
      el.addEventListener('touchstart', e => { if (e.touches.length === 2) { d0 = dist(e.touches); f0 = this.settings.fontSize || 14; } }, { passive: true });
      el.addEventListener('touchmove', e => {
        if (e.touches.length !== 2 || !d0) return;
        e.preventDefault();
        this.setFontSize(0, Math.round(f0 * dist(e.touches) / d0));
      }, { passive: false });
      el.addEventListener('touchend', e => { if (e.touches.length < 2) d0 = 0; });
    }
  }
  // Fájlok behúzása egérrel: mindig új fülön nyílik (a kódpanelre húzva arra az oldalra)
  bindDrop() {
    const isFiles = e => { const t = e.dataTransfer ? [...(e.dataTransfer.types || [])] : []; return t.includes('Files') || t.includes('text/uri-list') || t.includes('application/x-moz-file'); };
    // a böngésző / Electron alapból megnyitná a fájlt az ablakban: ezt mindig letiltjuk
    window.addEventListener('dragover', e => { if (isFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
    window.addEventListener('drop', e => {
      const inEditor = e.target.closest && e.target.closest('.cm-editor');
      if (!isFiles(e)) { if (!inEditor) e.preventDefault(); return; }
      e.preventDefault();
      if (document.querySelector('dialog[open]')) return this.status('Zárd be a nyitott ablakot, utána húzd be újra a fájlt.');
      const pane = e.target.closest && e.target.closest('.pane.code');
      let side = pane && pane.dataset.side;
      if (!side) {
        const act = this.activeSides();
        side = act.length > 1 ? (e.clientX < window.innerWidth / 2 ? 'L' : 'R') : act[0];
      }
      this.openDropped(side, [...e.dataTransfer.files], e.dataTransfer.getData('text/uri-list') || '');
    });
  }
  async openDropped(side, files, uris = '') {
    if (!this.activeSides().includes(side)) side = this.activeSides()[0];
    let n = 0; const names = [];
    const nat = window.cncNative;
    // csak hivatkozás jött (pl. egyes Linux fájlkezelők): file:// -> elérési út
    if (!files.length && uris && nat) {
      for (const u of uris.split(/\r?\n/).map(x => x.trim()).filter(x => x && !x.startsWith('#'))) {
        if (!/^file:/i.test(u)) continue;
        let p = decodeURIComponent(u.replace(/^file:\/\/(localhost)?/i, ''));
        if (/^\/[A-Za-z]:\//.test(p)) p = p.slice(1);           // Windows: /C:/… -> C:/…
        try { const text = await nat.readFile(p); const nm = p.split(/[\\/]/).pop(); await this.loadDoc(side, nm, text, { type: 'path', path: p }); n++; names.push(nm); }
        catch (err) { this.status(`${p}: nem sikerült megnyitni (${err.message || err}).`); }
      }
      if (n) this.status(n > 1 ? `${n} program megnyitva új fülön.` : `Megnyitva: ${names[0]}`);
      else if (!files.length) this.status('A behúzott elem nem fájl – nem nyitható meg.');
      return;
    }
    if (!files.length) return this.status('A behúzott elem nem fájl – nem nyitható meg.');
    for (const f of files) {
      try {
        if (f.size > 20e6) { this.status(`${f.name}: túl nagy fájl (${Math.round(f.size / 1e6)} MB) – kihagyva.`); continue; }
        const nat = window.cncNative;
        const p = nat && nat.pathForFile ? nat.pathForFile(f) : '';
        let text, ref;
        if (p) { text = await nat.readFile(p); ref = { type: 'path', path: p }; }
        else { text = new TextDecoder('latin1').decode(await f.arrayBuffer()); ref = { type: 'blob', name: f.name }; }
        if (!f.size && !text) { this.status(`${f.name}: üres fájl vagy mappa – kihagyva.`); continue; }
        await this.loadDoc(side, f.name, text, ref); n++; names.push(f.name);
      } catch (err) { console.error(err); this.status(`${f.name}: nem sikerült megnyitni (${err.message || err}). Mappát nem lehet behúzni, csak fájlt.`); }
    }
    if (n > 1) this.status(`${n} program megnyitva új fülön.`); else if (n === 1 && !this._lastLoadMsg) this.status(`Megnyitva: ${names[0]}`);
    this._lastLoadMsg = null;
  }
  // Megnyitás új fülön (az üres fület újrahasznosítja; ugyanaz a fájl már nyitva: oda vált)
  // A gépet a program tartalma vagy a legutóbbi választásod adja; két revolvernél a szomszéd oldalra nyitott program a mostani párja lesz
  async loadDoc(side, name, text, ref, opt = {}) {
    if (isProject(text)) { addRecent(name, ref, side); this._lastLoadMsg = true; return this.openProject(text, ref, name); }
    if (/\.(stp|step|p21)$/i.test(name || '')) { if (!this.activeSides().includes(side)) side = this.activeSides()[0]; this._lastLoadMsg = true; const f = { name, bytes: new TextEncoder().encode(text) }, v = this.isMT() ? 'blank' : await this.stepFor(side, f); return void (v === 'model' ? this.loadModel(side, f) : v && openBlankEditor(this, side, f)); }   // STEP test: a nyitott program nyersdarabja
    if (isDraw(text)) { addRecent(name, ref, side); this._lastLoadMsg = true; return void openDesk(this, { text, name, ref }); }   // a tervezőasztal rajza
    if (/\.alak$/i.test(name || '')) return this.loadBlank(side, text, name);   // nyersdarab-alak: a nyitott programhoz
    addRecent(name, ref, side);
    const pick = opt.machine ? { m: opt.machine, why: opt.why } : this.machineFor(side, text, ref), M = pick.m, ok = this.activeSides(M); if (!ok.includes(side)) side = ok[0];
    const k = refKeyOf(ref), same = k && (this.tabs[side].find(t => refKeyOf(t.ref) === k) || (ok.length < 2 && SIDES.flatMap(s => this.tabs[s]).find(t => refKeyOf(t.ref) === k)));
    let d = same || null, moved = false;
    if (same) {
      await this.showUnit(this.unitOf(same), { focus: same.side }); side = same.side;
      if (same.dirty && !(await this.confirm('A fájl már nyitva van', `A(z) ${esc(name)} már nyitva van, és módosítottad. Betöltöd újra a lemezről (a módosítás elvész)?`))) {
        this._lastLoadMsg = true;
        return this.status('Ez a fájl már nyitva van (módosítva) – átváltottam rá, a módosítás megmaradt.');
      }
    } else {
      const cu = this.curUnit(), here = M.id === this.settings.machine, free = here && !hasDoc(this.docs[side]); moved = !here;
      if (free && (!cu || ok.length === 2)) { d = this.docs[side]; d.ord = UID++; d.pair = null; if (cu) this.pairDocs(this.unitDocs(cu)[0], d); }
      else this.tabs[side].push(d = this.newDoc(side));
    }
    if (d.model && !d.loaded) d.modelFirst = d.model; if (d.blank && !d.loaded) d.blankFirst = d.blank;   // előbb a nyersdarab, aztán a program: a darab megmarad
    if (refKeyOf(d.ref) !== refKeyOf(ref)) d.proj = null;
    d.name = name; d.ref = ref; d.tooling = this.toolingFor(ref); d.sheet = this.sheetFor(ref); d.blank = (this.settings.blanks || {})[this.blankKey(ref)] || (ref && ref.tree && (this.settings.blanks || {})[ref.path]) || null; d.model = this.modelFor(ref) || d.modelFirst || null; this.wakeModel(d); if (d.modelFirst) { this.keepModel(d, d.model); d.modelFirst = null; } if (!d.blank && d.blankFirst) this.keepBlank(d, d.blankFirst); d.blankFirst = null; d.loaded = true; d.dirty = false; d.subs = null; d.manualSubs = new Map(); d.manualInfo = new Map(); d.res = null; d.dynCalls = new Set(); d.dynTried = new Set();
    const nRest = await this.restoreSubs(d, side);
    if (nRest) setTimeout(() => this.status(`${name}: ${nRest} megjegyzett alprogram újra betöltve.`), 600);
    if (!same) d.machineId = M.id;
    d.state = d.editor.makeState(text.replace(/\r\n/g, '\n')); if (this.docs[side] === d) { d.editor.setState(d.state); this.selection[side] = null; }
    d.freshSubs = []; this.markDisk(d);
    this.pause(); this.time = 0; d.t = 0;
    if (this.settings.view.hideCode && this.settings.view.hideSim) this.settings.view.hideCode = false;
    await this.showUnit(this.unitOf(d), { focus: side });
    if (moved) { this._lastLoadMsg = true; this.status(pick.why ? `${name}: ${pick.why} látszik, ezért ezen a gépen nyílt meg: ${M.name}` : `${name}: ${M.name}`); }
  }
  // a fül programját egy másik üzemmódba viszi (az ott utoljára használt gépre); a fájlhivatkozás és a módosítás megmarad
  async moveToMode(side, mode) {
    const d = this.docs[side];
    if (!d || (!d.loaded && !d.dirty)) return this.status('Nincs megnyitott program.');
    if (this.modeOf(this.machine()) === mode) return this.status('Már ebben az üzemmódban van.');
    await this.setMachineMode(mode, side);
  }
  moveDialog() {
    const side = this.focusSide(), d = this.docs[side], cur = this.modeOf(this.machine());
    if (!d || (!d.loaded && !d.dirty)) return this.status('Nincs megnyitott program.');
    const names = { lathe: 'Eszterga', mill: 'Marás', mt: 'Eszt.-marás' };
    const others = ['lathe', 'mill', 'mt'].filter(m => m !== cur);
    this.dialog({
      title: 'Program átvitele másik üzemmódba',
      body: `<p>A(z) <b>${esc(d.name || 'program')}</b> most <b>${names[cur]}</b> üzemmódban van nyitva. Hová vigyem? (A fájl és a nem mentett módosítás megmarad. Ugyanez történik, ha egyszerűen másik gépet választasz.)</p>`,
      buttons: [['Mégse', null], ...(this.activeSides().length > 1 ? [[side === 'L' ? 'Jobb oldalra' : 'Bal oldalra', 'side']] : []), ...others.map(m => [names[m], m])],
      onClose: (v) => { if (v === 'side') this.swapSide(side); else if (v) this.moveToMode(side, v); },
    });
  }
  askClose(d, proj) {
    return new Promise(r => {
      const g = this.dialog({ title: 'Nem mentett változás', body: `<p>A(z) ${esc(d.name || 'program')} ${proj ? 'projekt ' : ''}módosult.</p>`, buttons: [['Mentés', 'save'], ['Mentés másként…', 'as'], ['Mégse', null], ['Bezárás mentés nélkül', 'drop', true]], onClose: v => r(v) });
      g.classList.add('askclose'); g.querySelector('button.primary').focus();
    });
  }
  updateName(side) {
    const d = this.docs[side], pb = $('#path' + side);
    if (pb) { const { txt } = this.whereOf(d), n = d.ref && txt.endsWith('/' + d.name) ? d.name.length : 0; const fold = this.platform.showInFolder && d.ref && d.ref.type === 'path'; pb.innerHTML = txt ? `<span class="pb-t"><span>${esc(n ? txt.slice(0, -n) : txt)}${n ? `<b>${esc(d.name)}</b>` : ''}</span></span>${fold ? '<button type="button" class="pb-dir" title="A mappa megnyitása a fájlkezelőben" aria-label="A mappa megnyitása a fájlkezelőben"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 6.5h6l2 2.5h10v10H3z"/></svg></button>' : ''}` : ''; pb.title = txt && this.whereOf(d).dir ? `${txt}\nDupla kattintás: a mappa útvonala a vágólapra` : txt; }
    this.renderTabs(side);
    this.shell.updateMachine();
    this.saveSessionSoon();
  }
  // új, üres program (vagy alprogram) új fülön; az első mentéskor kérdez helyet és nevet
  async newProgram(side) {
    if (!this.activeSides().includes(side)) side = this.activeSides()[0];
    const used = new Set(SIDES.flatMap(s => this.tabs[s].map(d => d.name)).filter(Boolean));
    let num = 1; while (used.has('O' + String(num).padStart(4, '0'))) num++;
    const S = this.settings, now = this.ownMachine(), mode0 = this.modeOf(now), of = m => S.machines.filter(x => !x.project && this.modeOf(x) === m), names = { lathe: 'Eszterga', mill: 'Maró', mt: 'Esztergamaró' };
    const body = `<div class="row np-row np-mode">${['lathe', 'mill', 'mt'].filter(m => of(m).length).map(m => `<label><input type="radio" name="mode" value="${m}" ${m === mode0 ? 'checked' : ''}> ${names[m]}</label>`).join('')}</div>
      <label class="row">Gép <select name="mach"></select></label>
      <div class="row np-row np-side"><label><input type="radio" name="side" value="L" ${side === 'L' ? 'checked' : ''}> Bal revolver</label><label><input type="radio" name="side" value="R" ${side === 'R' ? 'checked' : ''}> Jobb revolver</label></div>
      <label class="row">Programszám / név <input type="text" name="nm" value="O${String(num).padStart(4, '0')}" autocomplete="off"></label>
      <label class="row">Megjegyzés (a fejlécbe) <input type="text" name="cm" value="" placeholder="pl. KULSO NAGYOLAS" autocomplete="off"></label>
      <div class="row np-row"><label><input type="radio" name="kind" value="main" checked> Főprogram (M30)</label><label><input type="radio" name="kind" value="sub"> Alprogram (M99)</label></div>
      <p class="hint">Új fülön nyílik meg. Az első mentéskor választod ki a helyét – alprogramot a főprogram mappájába (vagy a gép alprogram-mappájába) mentve a főprogram a Program menü Újraszámolás pontja után megtalálja.</p>`;
    const r = await new Promise(res => {
      const d = this.dialog({ title: 'Új program', body, buttons: [['Mégse', null], ['Létrehozás', 'ok', true]],
        onClose: (v, f) => res(v === 'ok' ? { nm: f.elements.nm.value.trim(), cm: f.elements.cm.value.trim(), kind: f.elements.kind.value, mach: f.elements.mach.value, side: f.elements.side.value } : null) });
      const E = d.querySelector('form').elements, mach = () => S.machines.find(x => x.id === E.mach.value);
      const sides = () => d.querySelector('.np-side').classList.toggle('hidden', this.activeSides(mach()).length < 2);
      const fill = () => { const L = of(E.mode.value), last = (S.lastMachine || {})[E.mode.value], on = L.find(x => x.id === now.id) || (E.mode.value === 'lathe' && L.find(isPlainLathe)) || L.find(x => x.id === last) || L[0]; E.mach.innerHTML = L.map(x => `<option value="${esc(x.id)}" ${x === on ? 'selected' : ''}>${esc(x.name)}</option>`).join(''); sides(); };
      d.querySelectorAll('input[name=mode]').forEach(b => b.onchange = fill); E.mach.onchange = sides; fill();
      setTimeout(() => { const i = d.querySelector('input[name=nm]'); i.focus(); i.select(); }, 50);
    });
    if (!r) return;
    const M = S.machines.find(x => x.id === r.mach) || now, ok = this.activeSides(M); side = ok.includes(r.side) ? r.side : ok[0];
    let name = r.nm || ('O' + String(num).padStart(4, '0'));
    const m = /^O?(\d{1,5})$/i.exec(name);
    if (m) name = 'O' + m[1].padStart(4, '0');
    const oLine = m ? name : (/^O\d+/i.test(name) ? name.toUpperCase() : 'O' + String(num).padStart(4, '0'));
    const cm = r.cm ? ` (${r.cm.toUpperCase().replace(/[()]/g, '')})` : '';
    const text = `%\n${oLine}${cm}\n\n${r.kind === 'sub' ? 'M99' : 'M30'}\n%\n`;
    await this.loadDoc(side, name, text, null, { machine: M });
    const d = this.docs[side]; d.dirty = true; this.updateName(side);
    // a kurzor az üres sorba kerül
    const v = d.editor.view, pos = v.state.doc.line(3).from;
    v.dispatch({ selection: { anchor: pos }, scrollIntoView: true });
    setTimeout(() => v.focus(), 60);   // a párbeszédablak bezárása után kapja meg a fókuszt
    this.status(`Új ${r.kind === 'sub' ? 'alprogram' : 'program'}: ${name} – az első mentéskor kér helyet és nevet.`);
  }
  // Fájl → Kilépés. Nem mentett programnál az asztali változat az ablak bezárásakor kérdez, Androidon itt.
  async quit() {
    if (!this.platform.quit) return;
    if (this.platform.kind === 'android' && SIDES.some(x => this.tabs[x].some(d => d.dirty)) && !(await this.confirm('Nem mentett változás', 'Van nem mentett program. A munkamenet (a nem mentett módosításokkal együtt) megmarad, következő indításkor folytathatod. Kilépsz?'))) return;
    this.pause(); this.saveSessionNow();
    return this.platform.quit();
  }
  async saveProgram(side) {
    const d = this.docs[side];
    if (!d.loaded) return; if (this.projMain(d)) return this.saveProject();   // projektből nyitott program: a projekt fájlja a helye
    if (!d.ref || d.ref.type === 'blob' || d.ref.type === 'sample') return this.saveProgramAs(side);
    const txt = d.editor.getText(); if (!(await this.maySave(d, txt))) return this.status('Nem mentettem: a lemezen újabb változat van.');
    d._saving = true; try {
    if (d.ref.type === 'proj') { if (!this.saveProjSub(d.ref, txt)) return this.saveProgramAs(side); } else d.ref = await this.platform.saveProgram(d.ref, txt);
    } finally { d._saving = false; }
    d.dirty = false; this.updateName(side); this.markDisk(d);
    this.syncSubText(d, txt);
    this.status(`${this.sideProg(side)} mentve: ${d.name}`);
  }
  async saveProgramAs(side) {
    const d = this.docs[side]; if (!d.loaded) return;
    const r = await this.platform.saveProgramAs(d.name || 'O0001', d.editor.getText(), side);
    if (!r) return; if (this.projMain(d)) { addRecent(r.name, r.ref, side); return this.status(`Kimentve külön fájlba: ${r.name}. A program itt továbbra is a projekt része.`); }
    d.name = r.name; d.ref = r.ref; d.dirty = false; this.updateName(side); this.markDisk(d); addRecent(d.name, d.ref, side); this.keepTooling(d); this.keepSheet(d); if (d.blank) this.keepBlank(d, d.blank); this.saveSettings();
    this.syncSubText(d, d.editor.getText());
    this.status(`${this.sideProg(side)} mentve: ${d.name}`);
  }
  async saveToLibrary(side) {
    const d = this.docs[side]; if (!d.loaded) return;
    const m = this.projMain(d) ? this.ownMachine() : this.machine();
    if (this.projMain(d)) { await this.platform.saveToLibrary(m.id, this.libSide(side), d.name || 'O0001', d.editor.getText()); return this.status(`Kimentve a könyvtárba: ${m.name}/${d.name}. A program itt továbbra is a projekt része.`); }
    d.ref = await this.platform.saveToLibrary(m.id, this.libSide(side), d.name || 'O0001', d.editor.getText());
    d.dirty = false; this.markDisk(d); this.keepTooling(d); this.keepSheet(d); if (d.blank) this.keepBlank(d, d.blank); this.saveSettings(); this.updateName(side);
    this.status(`Mentve a könyvtárba: ${m.name}${this.lone() ? '' : side === 'L' ? '/bal' : '/jobb'}/${d.name}`);
  }
  async loadSample() {
    if (this.isMT()) {
      return this.loadDoc('L', 'O2000 (példa, esztergamaró)', SAMPLES.MT, { type: 'sample', name: 'O2000' });
    }
    if (this.isMill()) {   // marón marós példa, a saját nyersdarabjával; a gép beállítása nem változik
      await this.loadDoc('L', 'O3000 (példa, maró)', SAMPLES.M, { type: 'sample', name: 'O3000' });
      if (!this.docs.L.blank) { this.setBlank('L', { kind: 'box', x0: -50, x1: 50, y0: -35, y1: 35, z: 0, h: 20 }); this.status('Példaprogram betöltve, a nyersdarabjával együtt.'); } return;
    }
    const m = this.machine();
    // egyrevolveres gépen egy tengely-mintaprogram, a gép beállítása nem változik
    if (m.sides !== 'dual') { this.applyLayout(); const sd = this.activeSides()[0]; return this.loadDoc(sd, 'O1100 (példa, tengely)', SAMPLES.H, { type: 'sample', name: 'O1100' }); }
    this.applyLayout();
    await this.showUnit(null); await this.loadDoc('L', 'O1000 (példa, bal)', SAMPLES.L, { type: 'sample', name: 'O1000' });
    await this.loadDoc('R', 'O1000 (példa, jobb)', SAMPLES.R, { type: 'sample', name: 'O1000' });
  }

  // ---------- Értelmezés ----------
  onEdit(side) {
    const d = this.docs[side];
    if (!d.loaded) { d.loaded = true; d.name = 'új program'; }
    if (!d.dirty) { d.dirty = true; this.updateName(side); }
    this.saveSessionSoon();
    clearTimeout(this.recalcTimers[side]);
    this.recalcTimers[side] = setTimeout(() => this.recalc(side, false), 450);
  }
  // újraszámolás; a futás közben kiderülő alprogram-számokat (pl. M98 P#501) is megkeresi, és még egyszer lefut
  async recalc(side, fresh) {
    const d = this.docs[side];
    if (fresh) d.dynTried = new Set();
    const r = await this.recalcOnce(side, fresh);
    const miss = [...((d.res && d.res.subsMissing) || []), ...((d.res2 && d.res2.subsMissing) || [])];
    d.dynTried = d.dynTried || new Set(); d.dynCalls = d.dynCalls || new Set();
    const nw = miss.filter(n => !d.dynTried.has(n));
    if (nw.length) {
      nw.forEach(n => { d.dynTried.add(n); d.dynCalls.add(n); });
      await this.recalcOnce(side, false);
    }
    if (!d._prodRun && this.syncProduct(side)) { d.subs = null; d.dynCalls = new Set(); d._prodRun = true; try { await this.recalc(side, true); } finally { d._prodRun = false; } }   // másik termék: a saját nyersdarabjával és szerszámaival számol újra
    return r;
  }
  // a betöltött alprogramok szövege; ami nyitva van egy fülön, annak a szerkesztett változata
  subTexts(d) {
    const live = (ref, t) => { const k = refKeyOf(ref); if (!k) return t; for (const sd of SIDES) for (const x of this.tabs[sd]) if (x !== d && refKeyOf(x.ref) === k) return this.docText(x); return t; };
    return new Map([...[...(d.subs || new Map())].map(([n, v]) => [n, live(v.ref, v.text)]), ...[...(d.manualSubs || new Map())].map(([n, t]) => [n, live((d.manualInfo.get(n) || {}).ref, t)])]);
  }
  latheOpts(side) {
    const m = this.machine();
    return { ref: this.refFor(side), rapid: m.rapid, toolChange: m.toolChange, syncMin: m.syncMin, syncMax: m.syncMax, arcFlip: side === 'L' ? m.arcFlipL : m.arcFlipR, vars: (side === 'L' ? m.macrosL : m.macrosR) || {} };
  }
  async recalcOnce(side, fresh) {
    this.subVer = (this.subVer || 0) + 1;
    const d = this.docs[side]; const m = this.machine();
    const text = this.docText(d);
    // alprogramok előtöltése
    await this.resolveSubsFor(d, side, text, fresh);
    // ha az alprogram fájlja nyitva van egy fülön, a fül (esetleg módosított) szövege számít
    Object.assign(d, this.runText(side, text)); this.rebuildTimeline();
  }
  // egy programszöveg lefuttatása a gép beállításaival, a már betöltött alprogramokkal
  runText(side, text) {
    const d = this.docs[side], m = this.machine();
    const subs = this.subTexts(d);
    { const n = toolNotes([text, ...subs.values()], this.modeOf(m)), k = JSON.stringify([...n]); if (d._nk !== k) { d._nk = k; d.notes = n; } }   // szerszámnevek a megjegyzésekből
    if (m.type === 'mill') {
      let r1, r2 = null;
      const mopt = {
        control: m.control, rapid: m.rapid, rapidRot: m.rapidRot, toolChange: m.toolChange,
        ref1: m.ref1, ref2: m.ref2, toolLenBase: m.toolLenBase, toolDiaBase: m.toolDiaBase, curToolVar: m.curToolVar, stopM: m.stopM,
        kin: m.kin, tools: this.millTools(), vars: m.macrosL || {},
        kinType: m.kinType || 'mill', mt: m.mt ? { ...m.mt, subWcs: String(m.mt.subWcs || '').split(/[,;\s]+/).filter(Boolean) } : undefined,
        resolveSub: n => subs.get(n) || null,
      };
      // esztergamaró: G109 L1 (felső fej) és G109 L2 (alsó revolver) külön csatorna, M950… szinkronnal
      const lines = text.split('\n');
      const i2 = m.kinType === 'millturn' ? lines.findIndex(l => /^\s*G109\s*L2\b/i.test(l.replace(/\([^)]*\)/g, ''))) : -1;
      if (i2 > 0) {
        r1 = interpretMill(lines.map((l, i) => (i < i2 ? l : '')).join('\n'), mopt);
        r2 = interpretMill(lines.map((l, i) => (i >= i2 ? l : '')).join('\n'), { ...mopt, lower: true });
      } else { r1 = interpretMill(text, mopt);  }
      return { res: r1, res2: r2 };
    }
    const lo = this.latheOpts(side);
    if (this.probe) lo.vars = { ...lo.vars, ...(this.probe.over[side] || {}) };   // megállás-próba: ideiglenes makróértékek
    return { res: interpret(text, { ...lo, resolveSub: n => subs.get(n) || null }), res2: d.res2 };
  }
  // a szerszámtáblában megadott lapka körvonala az anyagleválasztáshoz: (oldal, mondat) -> sokszög | null
  // kész kontúr a lapkák szerint; csak bekapcsolva számol, és az eredményt a következő újraszámolásig megőrzi
  finish() {
    if (!this.settings.view.showFinish || this.isMill() || !this.timeline) return null;
    if (!this._fin) this._fin = finishContour(this.activeSides().filter(s => this.timeline.ch[s]).map(s => ({ side: s, trace: this.timeline.ch[s].res.trace })), this.insertOf());
    return this._fin;
  }
  toggleFinish() {
    const v = this.settings.view; v.showFinish = !v.showFinish; this.saveSettings(); this.renderViews();
    if (!v.showFinish) return this.status('Kész kontúr elrejtve');
    if (this.isMill()) return this.status('A kész kontúr csak esztergán látszik.');
    const f = this.finish(), m = f ? f.missing : [], any = f && (f.L.length || f.R.length);
    this.status(m.length ? `Kész kontúr${any ? '' : ' nem rajzolható'}: nincs lapkája a Szerszámtáblában: ${m.join(', ')}` : 'Kész kontúr: a programozott út a lapka alakjával');
  }
  drawInsert(o) { openInsert(this, o); }   // alakos esztergalapka rajzolása
  insertOf() {
    const all = this.latheTools(), memo = new Map();
    return (side, e) => { const n = toolKey(e.tool), k = side + n; if (!memo.has(k)) { const f = defAt(all[side], n), q = f && toolShape(f); memo.set(k, q ? q.insert : null); } return memo.get(k); };
  }
  // G41/G42: az eltolt pálya a szakaszokra kerül (sg.co); a sugár a szerszámtáblából jön
  applyComp(sides) {
    const all = this.latheTools();
    for (const s of SIDES) {
      const d = this.docs[s]; d.compWarn = []; if (!d.res || !sides.includes(s)) continue;
      if (this.isMill()) { const rad = e => this.compRad(e); for (const r of [d.res, d.res2]) if (r) d.compWarn.push(...compMill(r, rad)); }
      else d.compWarn = compLathe(d.res.trace, e => { const def = defOf(all[s], e.tool); return def ? noseOf(def) : null; });
    }
  }
  rebuildTimeline() {
    const sides = this.activeSides();
    const chans = {};
    for (const s of sides) if (this.docs[s].res) chans[s] = this.docs[s].res;
    if (this.isMT() && this.docs.L.res && this.docs.L.res2) chans.R = this.docs.L.res2;
    this.timeline = Object.keys(chans).length ? buildTimeline(chans, { strict: !!this.probe }) : null;
    if (this.cof && this.cof.open_) setTimeout(() => this.cof.render(), 0);
    const tot = this.timeline ? this.timeline.total : 0;
    if (this.time > tot) this.time = tot;
    // diagnosztika a szerkesztőkbe
    const dual = sides.length === 2 && this.timeline && this.timeline.dual;
    this.zeroIssues = dual && !this.timeline.stop ? this.checkZero(this.docs.L.res, this.docs.R.res) : [];
    // opcionális nyersdarab: gyorsjárat az anyagba (csak esztergán)
    const stk = this.stock();
    for (const s of SIDES) {
      const d = this.docs[s]; d.stockWarn = [];
      if (d.res) for (const e of d.res.trace) for (const sg of e.segs) if (sg.crash) delete sg.crash;
    }
    this.applyComp(sides); this._fin = null;
    if (!this.isMill()) for (const s of sides) this.docs[s].rest = null;
    this.stockSim = null; this.millSim = this.millStockSim();
    if (stk && this.timeline) {
      const chs = sides.filter(s => this.docs[s].res && this.timeline.ch[s]).map(s => ({ side: s, trace: this.timeline.ch[s].res.trace, t0: this.timeline.ch[s].t0 }));
      this.stockSim = simulateStock(chs, stk, { shape: this.insertOf(), ...stockDetail(this.settings) });
      if (this.stockSim) {
        const sim = this.stockSim, shape = this.insertOf(), total = this.timeline.total; let sf; Object.defineProperty(sim, 'surface', { get: () => (sf ||= buildSurface(sim, chs, shape)) });
        const name = this.docs[chs[0].side].name || 'program', rest = { name, get: () => blankFromOutline(sim.surface.outline(total + 1), name.replace(/\.[^.]*$/, '') + '_megmunkalt') }; for (const c of chs) this.docs[c.side].rest = rest;
      }
      const hits = this.stockSim ? this.stockSim.hits : [];
      for (const h of hits) h.e.segs[h.seg].crash = true;
      for (const s of sides) this.docs[s].stockWarn = rapidWarnings(hits.filter(h => h.side === s));
    }
    let nWarn = 0;
    for (const s of SIDES) {
      const d = this.docs[s];
      if (!d.res || !sides.includes(s)) { d.editor.setDiagnostics({ sync: [], warnings: [] }); continue; }
      const two = s === 'L' && d.res2 && this.isMT();
      const dl = dual || (two && this.timeline && this.timeline.dual);
      const sync = [...d.res.trace, ...(two ? d.res2.trace : [])].filter(e => e.sync != null && e.prog === 0).map(e => {
        if (two) return e.syncOrphan || e.syncMismatch ? { line: e.line, cls: 'ln-sync-bad', msg: `M${e.sync}: nincs párja a másik csatornában` } : { line: e.line, cls: 'ln-sync', msg: `M${e.sync} szinkron: felső fej ↔ alsó revolver` };
        if (!dl) return { line: e.line, cls: 'ln-sync-skip', msg: `M${e.sync} szinkronkód – egy program fut, ezért átugorva` };
        if (e.syncHeld) return { line: e.line, cls: 'ln-sync-bad', msg: `M${e.sync}: itt ragad, a másik oldal nem ér ehhez a kódhoz` };
        if (e.syncOrphan || e.syncMismatch) return { line: e.line, cls: 'ln-sync-bad', msg: `M${e.sync}: ${e.syncOrphan ? 'nincs párja a másik oldalon' : 'a másik oldalon más szinkronkód áll'}` };
        return { line: e.line, cls: 'ln-sync', msg: `M${e.sync} szinkron a másik revolverrel` };
      });
      const tw = (this.timeline?.warnings || []).filter(w => w['line' + s] != null || (two && w.lineR != null)).map(w => ({ line: w['line' + s] ?? w.lineR, msg: w.msg, kind: 'error' }));
      const zw = this.zeroIssues.filter(z => z['line' + s] != null).map(z => ({ line: z['line' + s], msg: z.msg, kind: 'error' }));
      const warnings = [...d.res.warnings, ...(two ? d.res2.warnings : []), ...tw, ...zw, ...(d.stockWarn || []), ...(d.compWarn || [])];
      nWarn += warnings.length;
      d.editor.setDiagnostics({ sync, warnings });
    }
    this.shell.onTimeline(nWarn);
    if (this.isMill()) { if (!this.mview.fitted || !this.mview.userMoved) this.mview.fit(); }
    else this.views.forEach(v => { if (!v.fitted) v.fit(); });
    this.refreshPlayback(false);
    this.renderMacroPanel(true);
    // nullpont eltérés: nem ugrik fel ablak (pl. típusváltásnál az egyik oldal átírása után még eltér) –
    // pár másodperc múlva, ha még mindig fennáll, csak az állapotsorban jelez; a részletek a ⚠ listában
    const sig = this.zeroIssues.map(z => z.msg).join('|');
    clearTimeout(this._zeroT);
    if (sig && sig !== this.zeroSig) this._zeroT = setTimeout(() => { if (this.zeroIssues.length) this.status(`⚠ Nullpont eltérés a két oldal között – ${this.zeroIssues[0].msg}`); }, 4000);
    this.zeroSig = sig;
  }

  // nyersdarab: a gép beállítása, ennek híján a program fejlécében lévő (NYERS D… X …) megjegyzés; csak esztergán
  // marós darab: a programhoz rajzolt (vagy esztergált) alak, ha nincs, a gépnél beállított téglatest vagy henger
  // az A forgáspont a munkadarab nullpontjához képest, akkor is, ha gépkoordinátában van megadva
  kinRel() { const k = this.machine().kin; if (!k || !k.pivotAbs) return k; const r = this.docs.L.res; return { ...k, pivotAbs: false, pivotY: 0, pivotZ: 0, ...(r && r.pivotRel) }; }
  // a döntött furatok és a darab alakja alapján megkeresi, hol a forgáspont
  findPivotDialog() {
    const res = this.docs.L.res, b = this.blankDef().b, base = isDrawn(b) ? millBase(blankStock(b)) : millBase(null, millDef(b, this.kinRel())), T = 'Forgáspont megkeresése', m = this.machine(), k = m.kin || {};
    if (!tilted(res)) return this.alert(T, '<p>Ebben a programban nincs döntött asztallal végzett megmunkálás.</p>');
    if (!base) return this.alert(T, '<p>Ehhez a darab alakja is kell. Add meg a <b>Program → Nyersdarab</b> menüben, például STEP fájlból.</p>');
    const M = this.modelOf('L'), mesh = M && M.S ? meshOf(M) : null, G = mesh ? findPivotModel(res, base, mesh, e => this.toolInfo(e), k) : { fits: [] }, F = G.fits.length ? G : findPivot(res, base, k), hand = 'Kézzel is megadhatod: <b>Beállítások → Gép → A forgáspont</b>.';
    if (!F.fits.length) return this.alert(T, `<p>Nem találtam olyan forgáspontot, amelyiknél minden döntött furat a darab felületén kezdődne. Nézd meg, hogy a darab és a program nullpontja (Z0) ugyanott van-e.</p><p class="hint">${hand}</p>`);
    const n = v => String(Math.round(v * 10) / 10).replace('.', ','), L = F.fits.slice(0, 5), o = res.offOf(res.refWcs), abs = !!(o.y || o.z), sure = L.length === 1 && F.n > 1, by = !!F.model;
    this.dialog({
      title: T, body: `<p>${sure && by ? `Megvan. A kész darab furataiból számoltam, ${F.n} különböző döntésből: a program furatai a modell furataiba esnek.` : sure ? `Megvan. ${F.n} különböző döntésből számoltam, mindegyik furat a darab felületére esik.` : L.length > 1 ? 'Több hely is lehetséges. Válaszd ki az egyiket, és nézd meg, hogy a furatok jó helyen vannak-e.' : 'Egyetlen döntésből számoltam, ezért ellenőrizd, hogy a furatok jó helyen vannak-e.'}</p>
        ${L.map((f, i) => `<label class="row"><span>A tengely ${n(Math.abs(f.z))} mm-rel a Z0 ${f.z < 0 ? 'alatt' : 'fölött'}${f.aSign < 0 ? ', az A iránya megfordítva' : ''}${Math.abs(f.y) >= .05 ? `, Y ${n(f.y)}` : ''} <small>(${by ? 'a modell furataiból' : `átlagos eltérés ${n(f.err)} mm`})</small></span><input type="radio" name="fit" value="${i}" ${i ? '' : 'checked'} ${L.length > 1 ? '' : 'hidden'}></label>`).join('')}
        <p class="hint">A beállítás ehhez a géphez kerül: <b>${esc(m.name)}</b>. ${abs ? 'Gépkoordinátában teszem el, ezért a gép többi programjánál is jó.' : 'A program nem írja be a nullpontokat, ezért csak ehhez a felfogáshoz jó.'}${by ? '' : ' A számolás azt veszi alapul, hogy a C tengely a nullponton megy át, és metszi az A tengelyt. Pontosabb, ha a kész darab STEP fájlját is betöltöd (<b>Program → Kész darab</b>): akkor a furatai helyéből számol.'}</p>`,
      buttons: [['Mégse', null], ['Beállítás', 'ok', true]],
      onClose: (v, f) => { if (v !== 'ok') return; const q = L[+(f.elements.fit.value || 0)], r = x => Math.round(x * 100) / 100; m.kin = { ...k, aSign: q.aSign, pivotY: r(abs ? o.y + q.y : q.y), pivotZ: r(abs ? o.z + q.z : q.z), pivotAbs: abs || undefined }; this.settings.view.millFrame = 'part'; this.saveSettings(); this.recalc('L').then(() => this.mview.fit()); this.status('A forgáspont beállítva.'); },
    });
  }
  // program nélkül is látszik a megadott darab
  millSolid() { return this.millSim || (this.timeline ? null : this.millStockSim()); }
  millStockSim() {
    const m = this.machine(); if (this.modeOf(m) !== 'mill') return null;
    const d = this.docs.L, b = this.blankDef().b, base = isDrawn(b) ? millBase(blankStock(b)) : millBase(null, millDef(b, this.kinRel())); if (!base) return null;
    const ch = this.timeline && this.timeline.ch.L; if (!ch) return { base, items: [], missing: [], hits: [] };
    if (tilted(ch.res)) { const h = pivotHits(ch.res, base); if (h.n && h.ok < h.n) d.stockWarn.push({ line: h.e.prog === 0 ? h.e.line : (h.e.callLine ?? h.e.line), kind: 'warn', msg: `${h.n - h.ok} döntött furat nem a darabot éri: add meg az A tengely forgáspontját (Döntés gomb → Forgáspont megkeresése a darabból)` }); }
    const sim = millRemoval(ch.res, ch.t0, base, e => this.toolInfo(e)), line = e => (e.prog === 0 ? e.line : (e.callLine ?? e.line)), seen = new Set();
    for (const q of sim.missing) d.stockWarn.push({ line: q.line, kind: 'warn', msg: `${q.tool}: nincs átmérő a szerszámtáblában, ezért nem vesz le anyagot a rajzon` });
    {   // ugyanahhoz a szerszámhoz másik H is tartozik (csúcs és váll külön bemérve), de a két hossz nincs megadva
      const lens = new Map(this.millTools().map(t => [+t.t, parseFloat(t.len) || 0])), W = new Map(); let at = null;
      for (const e of ch.res.trace) { const n = e.tool ? +e.tool.slice(1) : 0; if (!n || !e.Hl || e.Hl === n || !e.segs.some(s => s.type === 'feed' || s.type === 'arc') || (lens.get(n) > 0 && lens.get(e.Hl) > 0)) continue; at ||= e; W.set(n, new Set([...(W.get(n) || []), e.Hl])); }
      if (at) d.stockWarn.push({ line: line(at), kind: 'warn', msg: `Másik hosszkorrekcióval is dolgozik: ${[...W].map(([n, h]) => `T${n} (${[...h].map(v => 'H' + v).join(', ')})`).join(', ')}. A szerszámtáblában add meg mindkét sor hosszát, különben a rajzon nem a helyén áll a szerszám` });
    }
    for (const t of sim.idle || []) { const e = ch.res.trace.find(q => q.tool === t); d.stockWarn.push({ line: line(e), kind: 'warn', msg: `${t}: egyélű szerszám, de nem indul el vele a főorsó (M3, M4), ezért nem vesz le anyagot a rajzon` }); }
    for (const h of sim.hits) { h.e.segs[h.seg].crash = true; const l = line(h.e); if (seen.has(l)) continue; seen.add(l); d.stockWarn.push({ line: l, kind: 'error', msg: `${h.still ? 'Az álló, egyélű szerszám a darabba ér' : 'Gyorsjárat (G0) a darabba'}: ${h.e.tool || ''} a munkadarabon X${h.at[0].toFixed(1)} Y${h.at[1].toFixed(1)} Z${h.at[2].toFixed(1)} körül` }); }
    return sim;
  }
  // ---- alakos nyersdarab: a programhoz tartozik, és a fájljához is megjegyzi ----
  blankKey(ref) { return refKeyOf(ref); }
  blankOf(side) { if (this.docs[side].blank) return this.docs[side].blank; for (const s of this.activeSides()) if (this.docs[s].blank) return this.docs[s].blank; return null; }
  // az érvényes nyersdarab és honnan jön: 'prog' (ehhez a programhoz adva), 'gep' (a gép alapértelmezettje), 'cmt' (a program megjegyzése)
  blankDef(side = this.activeSides()[0]) {
    const own = this.blankOf(side); if (own) return { b: own, src: 'prog' };
    const m = this.machine(), t = m.mt || {}, S = m.stock || {}, M = m.mstock || {}, simple = (d, l, di, z) => ({ kind: +di > 0 ? 'tube' : 'rod', d: +d, l: +l, di: +di || 0, z: +z || 0 }), mt = this.isMT();
    if (mt ? +t.stockD > 0 && +t.stockL > 0 : false) return { b: simple(t.stockD, t.stockL, t.stockDi, t.stockZ), src: 'gep' };
    if (!mt && m.type === 'mill' && M.shape && M.shape !== 'none') { const { shape, ...q } = M; return { b: { ...q, kind: shape }, src: 'gep' }; }
    if (m.type !== 'mill' && stockOf(m)) return { b: simple(S.d, S.l, S.di, S.z), src: 'gep' };
    if (m.type !== 'mill' || mt) for (const s of this.activeSides()) { const d = this.docs[s]; if (d && d.loaded) { const x = stockFromText(this.docText(d)); if (x) return { b: simple(2 * x.R, x.z1 - x.z0, 2 * x.Ri, x.z1), src: 'cmt' }; } }
    return { b: null, src: null };
  }
  // külön színű-e, amit ez a program munkál meg: ha a nyersdarabnak már van megmunkált felülete, vagy ha mindig kérik
  freshOn(loops) { return !!this.settings.view.freshAll || !!loops && loops.some(P => P.some(p => p[2])); }
  // a gép alapértelmezett nyersdarabja (minden programhoz, amelyiknek nincs sajátja)
  setMachineBlank(b) {
    const m = this.machine(), q = latheDef(b);
    if (this.isMT()) m.mt = { ...(m.mt || {}), stockD: q ? q.d : 0, stockL: q ? q.l : 0, stockDi: q ? q.di : 0, stockZ: q ? q.z : 0 };
    else if (m.type === 'mill') m.mstock = millDef(b) || { ...(m.mstock || {}), shape: 'none' };
    else m.stock = q || { ...(m.stock || {}), on: false };
  }
  // a többi megnyitott esztergaprogram kész darabja, átvételhez
  restList(not) { const o = []; for (const s of SIDES) for (const d of this.tabs[s]) if (d.rest && d !== not && !o.some(q => q.get === d.rest.get)) o.push(d.rest); return o; }
  setBlank(side, b) {
    for (const s of this.activeSides()) if (s !== side) this.keepBlank(this.docs[s], null);   // két revolvernél is egy darab van
    this.keepBlank(this.docs[side], b); if (b && b.kind !== 'none') this.settings.view.hideStock = false; this.saveSettings(); this.saveSessionSoon();
    this.pause(); if (this.timeline) this.rebuildTimeline(); else if (this.isMill()) this.mview.fit(); this.shell.layout(); this.renderViews(); this.shell.renderDock();
    this.status(b && b.kind !== 'none' ? 'A nyersdarab beállítva.' : 'Nincs nyersdarab.');
  }
  keepBlank(d, b) {
    d.blank = b || null; const k = this.blankKey(d.ref), S = this.settings; if (!k) return;
    const m = { ...(S.blanks || {}) }; delete m[k]; if (b) m[k] = b; const K = Object.keys(m); while (K.length > 40) delete m[K.shift()]; S.blanks = m;
  }
  editBlank(side = this.focusSide()) {
    if (!this.activeSides().includes(side)) side = this.activeSides()[0];
    return openBlankEditor(this, side);
  }
  loadBlank(side, text, name) {
    let b; try { b = parseBlank(text); } catch (e) { return this.status(`${name}: ${e.message}.`); }
    if (this.isMT()) return this.status(`${name}: nyersdarab-alak, esztergamarón még nem használható.`);
    if (b.kind === 'plan' && !this.isMill()) return this.status(`${name}: felülnézetben rajzolt alak, csak marógépnél használható.`);
    this.setBlank(this.activeSides().includes(side) ? side : this.activeSides()[0], { ...b, name: b.name || String(name).replace(/\.alak$/i, '') }); this.visibleViews().forEach(v => v.fit());
  }
  // ami a program végén a darabból megmarad, alakként elmentve: a következő felfogás nyersdarabja
  async saveRest(side = this.focusSide()) {
    if (!this.stockSim) return this.status('Ehhez nyersdarab kell: add meg az alakját vagy a hengert, és nyiss meg egy programot.');
    const base = (this.docs[side].name || 'darab').replace(/\.[^.]*$/, '') + '_megmunkalt', b = blankFromOutline(this.stockSim.surface.outline(this.timeline.total + 1), base);
    if (!b.loops.length) return this.status('A darabból nem maradt semmi.');
    try { const r = await this.platform.saveProgramAs(base + '.alak', blankText(b)); if (r) this.status(`Megmunkált darab mentve: ${r.name}. A következő programnál nyisd meg nyersdarabnak.`); } catch (e) { this.status('Mentési hiba: ' + (e.message || e)); }
  }
  stock() {
    if (this.isMill()) return null;
    const { b } = this.blankDef(); return isDrawn(b) ? blankStock(b) : b ? stockOf({ stock: latheDef(b) }) : null;
  }
  // A két oldal munkadarab-nullpontjának összevetése (G54… és #52x1/#52x2 vagy G10)
  checkZero(L, R) {
    const out = [];
    if (!L || !R || !L.zero || !R.zero) return out;
    const wl = Object.keys(L.zero).map(Number), wr = Object.keys(R.zero).map(Number);
    const fmtW = a => a.map(w => 'G' + w).join(', ') || '—';
    // önmagában megnyitott alprogram (M99, nincs M30): a nullpont a főprogramban van, a hiánya nem hiba
    const alone = s => { const t = this.docText(this.docs[s]).replace(/\([^)]*\)/g, ''); return /M99(?!\d)/i.test(t) && !/M(30|0?2)(?!\d)/i.test(t); };
    if (wl.join() !== wr.join() && !(!wl.length && alone('L') || !wr.length && alone('R'))) {
      out.push({ msg: `Eltérő koordináta-rendszer: bal ${fmtW(wl)}, jobb ${fmtW(wr)}`, lineL: wl.length ? L.zero[wl[0]].line : null, lineR: wr.length ? R.zero[wr[0]].line : null });
    }
    const srcLine = (ax, z) => ax.src && ax.src.prog === 0 ? ax.src.line : z.line;
    const show = ax => ax.v == null ? 'nincs megadva' : ax.v.toFixed(3) + (ax.preset && !ax.src ? ' (makró táblázat)' : '');
    for (const w of wl.filter(x => wr.includes(x))) {
      for (const a of ['X', 'Z']) {
        const l = L.zero[w][a], r = R.zero[w][a];
        const same = (l.v == null && r.v == null) || (l.v != null && r.v != null && Math.abs(l.v - r.v) < 0.0005);
        if (!same) out.push({ msg: `G${w} ${a} nullpont eltér: bal ${show(l)} ↔ jobb ${show(r)}  (#${5201 + (w - 53) * 20 + (a === 'Z' ? 1 : 0)})`, lineL: srcLine(l, L.zero[w]), lineR: srcLine(r, R.zero[w]) });
      }
    }
    return out;
  }

  // ---------- Összehasonlítás ----------
  async compare(side) {
    if (!this.activeSides().includes(side)) side = this.activeSides()[0];
    const A = this.docs[side];
    if (!A.loaded) return this.alert('Összehasonlítás', 'Előbb nyiss meg egy programot ezen az oldalon.');
    const base = n => String(n || '').replace(/\s*\(.*\)\s*$/, '').replace(/\.[^.]*$/, '').toUpperCase();
    const cands = [];
    for (const s of SIDES) this.tabs[s].forEach((d, i) => { if (d !== A && d.loaded) cands.push({ s, i, d }); });
    if (!cands.length) {
      return this.alert('Összehasonlítás', `<p>Nyiss meg egy másik programot is (pl. ugyanazt a nevűt egy másik mappából) a + gombbal – az új fülön nyílik meg, a mostani megmarad.</p>`);
    }
    const sameName = cands.filter(c => c.s === side && base(c.d.name) === base(A.name));
    let pick = sameName.length === 1 ? sameName[0] : cands.length === 1 ? cands[0] : null;
    if (!pick) {
      pick = await new Promise(res => {
        const dlg = this.dialog({
          title: `Összehasonlítás: ${A.name}`,
          body: `<p>Mivel hasonlítsam össze?</p><div class="filelist">${cands.map((c, k) => `<button type="button" data-k="${k}">${this.sidePre(c.s)}${esc(c.d.name)}${c.d.machineId && this.machineName(c.d.machineId) ? ' [' + esc(this.machineName(c.d.machineId)) + ']' : ''}${base(c.d.name) === base(A.name) ? ' ✓ azonos név' : ''}<small class="fwhere">${esc(this.whereOf(c.d).txt)}</small></button>`).join('')}</div>`,
          buttons: [['Mégse', null]], onClose: () => res(null),
        });
        dlg.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { res(cands[+b.dataset.k]); dlg.close(); });
      });
      if (!pick) return;
    }
    if (this.settings.view.cmpOne || document.body.classList.contains('phone')) this.showDiff({ s: side, d: A }, pick);
    else this.openCompareView({ s: side, d: A }, pick);
  }
  diffOpts() {
    const o = this.settings.diff || (this.settings.diff = { ignoreSpace: true, ignoreN: false, ignoreComments: false, ignoreEmpty: true, onlyDiff: true });
    if (o.syncScroll === undefined) o.syncScroll = true;
    return o;
  }
  // Egymás melletti, szerkeszthető összehasonlító nézet
  openCompareView(X, Y) {
    if (this.cmpView) this.cmpView.close();
    this.pause();
    const side = o => {
      const mn = o.d.machineId && this.machineName(o.d.machineId);
      return {
        title: `<b>${esc(o.d.name || 'program')}</b>${mn ? ` <span class="fmach">${esc(mn)}</span>` : ''}${this.machine().sides === 'dual' ? ' · ' + SIDE_HU[o.s] : ''}`,
        sub: esc(this.whereOf(o.d).txt),
        text: this.docText(o.d),
        onText: t => this.applyDocText(o, t),
      };
    };
    this.cmpView = new CompareView(this, side(X), side(Y), this.diffOpts(), {
      onClose: () => { this.cmpView = null; },
      onTable: () => { this.settings.view.cmpOne = true; this.saveSettings(); this.cmpView.close(); this.showDiff(X, Y); },
    });
  }
  // Szöveg visszaírása egy fülre (csak a megváltozott részt cseréli, a visszavonás megmarad)
  applyDocText(o, text) {
    const d = o.d, old = this.docText(d);
    if (old === text) return;
    let p = 0; const m = Math.min(old.length, text.length);
    while (p < m && old.charCodeAt(p) === text.charCodeAt(p)) p++;
    let q = 0; while (q < m - p && old.charCodeAt(old.length - 1 - q) === text.charCodeAt(text.length - 1 - q)) q++;
    const changes = { from: p, to: old.length - q, insert: text.slice(p, text.length - q) };
    if (d === this.docs[o.s]) { this.editors[o.s].view.dispatch({ changes }); return; }
    d.state = (d.state || d.editor.makeState('')).update({ changes }).state;
    d.loaded = true;
    if (!d.dirty) { d.dirty = true; this.renderTabs(o.s); }
    this.saveSessionSoon();
  }
  showDiff(X, Y) {
    const opts = this.diffOpts();
    const ta = this.docText(X.d), tb = this.docText(Y.d);
    const label = o => `${this.sidePre(o.s)}${esc(o.d.name)}${o.d.machineId && this.machineName(o.d.machineId) ? ' · <b>' + esc(this.machineName(o.d.machineId)) + '</b>' : ''}<br><span class="hint">${esc(this.whereOf(o.d).txt)}</span>`;
    const dlg = this.dialog({
      title: 'Programok összehasonlítása',
      body: `<details class="diff-more"><summary>Mi ne számítson eltérésnek?</summary><div class="diff-opts">
          <label><input type="checkbox" data-o="ignoreSpace"> szóközök, kis/nagybetű nem számít</label>
          <label><input type="checkbox" data-o="ignoreN"> N mondatszámok nem számítanak</label>
          <label><input type="checkbox" data-o="ignoreComments"> megjegyzések nem számítanak</label>
          <label><input type="checkbox" data-o="ignoreEmpty"> üres sorok nem számítanak</label>
          <label><input type="checkbox" data-o="onlyDiff"> csak az eltérések (± 3 sor)</label>
        </div></details>
        <div class="diff-sum" id="dfSum"></div>
        <div class="diff-wrap" id="dfWrap"></div>`,
      buttons: [...(document.body.classList.contains('phone') ? [] : [['Egymás mellett, szerkeszthetően', 'two']]), ['Előző', 'prev'], ['Következő', 'next'], ['Bezár', null, true]],
      onClose: v => { if (v === 'two') { this.settings.view.cmpOne = false; this.saveSettings(); this.openCompareView(X, Y); } },
    });
    dlg.classList.add('wide', 'diffdlg');
    const form = dlg.querySelector('form');
    // a navigáló gombok ne zárják be az ablakot
    let cur = -1;
    const go = dir => {
      const hs = [...dlg.querySelectorAll('tr.dh')]; if (!hs.length) return;
      cur = (cur + dir + hs.length) % hs.length;
      hs.forEach(h => h.classList.remove('dcur')); hs[cur].classList.add('dcur');
      hs[cur].scrollIntoView({ block: 'center' });
    };
    dlg.querySelector('button[value=prev]').addEventListener('click', e => { e.preventDefault(); go(-1); });
    dlg.querySelector('button[value=next]').addEventListener('click', e => { e.preventDefault(); go(1); });
    const narrow = true;   // egy oszlop: fele annyi hely, mint a két egymás melletti
    const render = () => {
      cur = -1;
      const r = diffLines(ta, tb, opts);
      const st = r.stats;
      dlg.querySelector('#dfSum').innerHTML = `<div class="diff-head"><div>A: ${label(X)}</div><div>B: ${label(Y)}</div></div>` + (r.same
        ? `<p class="diff-ok">✓ A két program azonos${opts.ignoreSpace || opts.ignoreN || opts.ignoreComments || opts.ignoreEmpty ? ' (a bekapcsolt kivételekkel)' : ''}.</p>`
        : `<p class="diff-bad">⚠ Eltérés: ${st.chg} módosított, ${st.del} csak A-ban, ${st.ins} csak B-ben lévő sor.</p>`);
      // megjelenítendő sorok (környezettel)
      const show = new Array(r.rows.length).fill(!opts.onlyDiff);
      if (opts.onlyDiff) r.rows.forEach((row, k) => { if (row.type !== 'eq') for (let q = Math.max(0, k - 3); q <= Math.min(r.rows.length - 1, k + 3); q++) show[q] = true; });
      let html = '<table class="diff">'; let gap = false; let prevType = 'eq';
      r.rows.forEach((row, k) => {
        if (!show[k]) { gap = true; return; }
        if (gap) { html += `<tr class="dgap"><td colspan="${narrow ? 3 : 4}">⋯</td></tr>`; gap = false; }
        const xa = row.a != null ? r.A[row.a] : '', xb = row.b != null ? r.B[row.b] : '';
        let ha = esc(xa), hb = esc(xb);
        if (row.type === 'chg') { const d = inlineDiff(xa, xb); ha = esc(d.a[0]) + '<mark>' + esc(d.a[1]) + '</mark>' + esc(d.a[2]); hb = esc(d.b[0]) + '<mark>' + esc(d.b[1]) + '</mark>' + esc(d.b[2]); }
        const head = row.type !== 'eq' && prevType === 'eq' ? ' dh' : '';
        prevType = row.type;
        const na = row.a != null ? row.a + 1 : '', nb = row.b != null ? row.b + 1 : '';
        if (narrow) {
          if (row.type === 'eq') html += `<tr class="d-eq${head}"><td class="ln" data-a="${row.a}">${na}</td><td class="ln" data-b="${row.b}">${nb}</td><td>${ha}</td></tr>`;
          else {
            if (row.a != null) html += `<tr class="d-del${head}"><td class="ln" data-a="${row.a}">${na}</td><td class="ln"></td><td>− ${ha}</td></tr>`;
            if (row.b != null) html += `<tr class="d-ins${row.a == null ? head : ''}"><td class="ln"></td><td class="ln" data-b="${row.b}">${nb}</td><td>+ ${hb}</td></tr>`;
          }
        } else {
          html += `<tr class="d-${row.type}${head}"><td class="ln" data-a="${row.a}">${na}</td><td class="ca">${ha}</td><td class="ln" data-b="${row.b}">${nb}</td><td class="cb">${hb}</td></tr>`;
        }
      });
      html += '</table>';
      dlg.querySelector('#dfWrap').innerHTML = html;
      dlg.querySelectorAll('td.ln[data-a]').forEach(td => { if (td.dataset.a !== 'null') td.onclick = () => { dlg.close(); this.gotoDocLine(X, +td.dataset.a); }; });
      dlg.querySelectorAll('td.ln[data-b]').forEach(td => { if (td.dataset.b !== 'null') td.onclick = () => { dlg.close(); this.gotoDocLine(Y, +td.dataset.b); }; });
    };
    form.querySelectorAll('[data-o]').forEach(cb => {
      cb.checked = !!opts[cb.dataset.o];
      cb.onchange = () => { opts[cb.dataset.o] = cb.checked; this.saveSettings(); render(); };
    });
    render();
  }
  async gotoDocLine(o, line) {
    const idx = this.tabs[o.s].indexOf(o.d); if (idx < 0) return;
    await this.switchTab(o.s, idx);
    this.settings.view.codeTab = o.s; this.applyLayout();
    this.editors[o.s].setPickLine(line, true);
  }

  // ---------- Alprogramok ----------
  // hívott programszámok egy szövegben (M98 P…, G65 P…; M98 P30004 = 3× O0004)
  callNums(text) {
    const nums = new Set();
    const t = String(text || '').toUpperCase().replace(/\([^)]*\)/g, '');
    for (const mm of t.matchAll(/(?:M98|G65)\s*P\s*0*(\d+)/g)) { let n = parseInt(mm[1], 10); if (n > 9999) n = n % 10000; nums.add(n); }
    for (const mm of t.matchAll(/(?:M98|G65)\s*<\s*([^<>]*?)\s*>/g)) nums.add(mm[1]);   // Mazak: M98<O77>
    return nums;
  }
  // az adott szövegben O-számmal szereplő programok (ugyanabban a fájlban)
  inFileNums(text) {
    const s = new Set();
    for (const mm of String(text || '').matchAll(/^[ \t]*%?[ \t]*(?:<\s*O?0*(\d+)[^>]*>|[O:]0*(\d+))/gim)) s.add(parseInt(mm[1] ?? mm[2], 10));
    for (const mm of String(text || '').matchAll(/^[ \t]*%?[ \t]*<\s*([^<>]*?)\s*>/gim)) s.add(mm[1].toUpperCase());
    return s;
  }
  // alprogram-mappák: kétrevolveres gépen oldalanként (BAL / JOBB), egyébként közös
  subDirsOf(m, side) {
    // régebben felvett mappa oldal nélkül: a BAL / JOBB nevűt az adott oldalhoz soroljuk
    const sideOf = d => d.side || (m.sides === 'dual' ? (/(^|[\/\s_-])bal$/i.test(d.label || '') ? 'L' : /(^|[\/\s_-])jobb$/i.test(d.label || '') ? 'R' : null) : null);
    return (m.subDirs || []).filter(d => d && d.id && (!side || !sideOf(d) || sideOf(d) === side));
  }
  // keresés a mappákban, az alprogramok által hívottakat is (legfeljebb 6 szint)
  async resolveSubsFor(d, side, text, fresh) {
    const m = this.machine();
    if (fresh || !d.subs) d.subs = new Map();
    const local = this.inFileNums(text);
    let want = [...this.callNums(text), ...(d.dynCalls || [])];
    const seen = new Set();
    for (let depth = 0; depth < 6 && want.length; depth++) {
      want = want.filter(n => !seen.has(n)); want.forEach(n => seen.add(n));
      for (const n of want) { const q = !local.has(n) && !(d.manualSubs && d.manualSubs.has(n)) && !d.subs.has(n) && this.projSubRef(m, side, n); if (q) d.subs.set(n, q); }
      const need = want.filter(n => !local.has(n) && !(d.manualSubs && d.manualSubs.has(n)) && !d.subs.has(n));
      if (need.length && this.platform.resolveSubs) {
        const got = await this.platform.resolveSubs(d.ref, need, { machine: m.id, side: this.libSide(side), dirs: this.subDirsOf(m, side), trees: this.settings.accessTrees || [] }).catch(() => new Map());
        if (this.platform.kind === 'android' && (this.platform.lastSearch || []).some(x => x.noAccess) && need.some(n => !got.has(n)) && !this._askedTree) {
          this._askedTree = true; setTimeout(() => this.askTreeAccess(side), 400);
        }
        for (const [n, v] of got) d.subs.set(n, typeof v === 'string' ? { text: v, label: 'a főprogram mappája' } : v);
      }
      const next = [];
      for (const n of want) { const t = (d.manualSubs && d.manualSubs.get(n)) || (d.subs.get(n) || {}).text; if (t) for (const k of this.callNums(t)) next.push(k); }
      want = next;
    }
    d.subCalls = seen;
  }
  // Android: tallózott programnál a mappához külön engedély kell – egyszer, egy felsőbb mappára
  async askTreeAccess(side) {
    const d = this.docs[side];
    const miss = [...(d.subCalls || [])].filter(n => !d.manualSubs.has(n) && !(d.subs && d.subs.has(n)) && !this.inFileNums(this.docText(d)).has(n));
    if (!miss.length) return;
    const ok = await this.confirm('Alprogramok – mappa-engedély',
      `A(z) <b>${esc(d.name || 'program')}</b> alprogramokat hív (${miss.map(progLabel).join(', ')}), de a tallózással megnyitott fájl mappáját az Android csak külön engedéllyel adja ki.<br><br>Válassz egy <b>felsőbb mappát</b> (pl. azt, amelyikben a gépek könyvtárai vannak) – ezt <b>egyszer</b> kell megadni, utána minden onnan megnyitott programnál a saját mappájában (BAL / JOBB) keresi az alprogramokat.`);
    if (ok) await this.addAccessTree(side);
  }
  async addAccessTree(side) {
    const d = this.docs[side];
    const x = this.platform.grantTree ? await this.platform.grantTree(d.ref && d.ref.uri) : null;
    if (!x) return false;
    const S = this.settings; S.accessTrees = (S.accessTrees || []).filter(t => t.id !== x.id).concat([x]); this.saveSettings();
    for (const sd of this.activeSides()) { this.docs[sd].subs = null; await this.recalc(sd, true); }
    const miss = [...(d.subCalls || [])].filter(n => !d.manualSubs.has(n) && !(d.subs && d.subs.has(n)) && !this.inFileNums(this.docText(d)).has(n));
    this.status(miss.length ? `Engedély megadva (${x.label}), de még hiányzik: ${miss.map(progLabel).join(', ')} – a főprogram ezen a mappán belül van?` : `Engedély megadva (${x.label}) – az alprogramok megvannak.`);
    return true;
  }
  // fülhöz tartozó kézi alprogramok megjegyzése (főprogramonként, a beállításokban)
  subMemKey(d) { const r = d.ref; return r && (r.path || r.uri || (r.tree && r.tree + '|' + r.path)) || (d.name ? 'név:' + d.name : null); }
  rememberSubs(d) {
    const k = this.subMemKey(d); if (!k) return;
    const S = this.settings; S.subMemory = S.subMemory || {};
    const list = [...(d.manualInfo || new Map())].map(([n, i]) => ({ n, name: i.name, ref: i.ref && i.ref.type !== 'blob' && i.ref.type !== 'fsa' ? i.ref : null })).filter(x => x.ref);
    if (list.length) S.subMemory[k] = { t: Date.now(), list }; else delete S.subMemory[k];
    const keys = Object.keys(S.subMemory); if (keys.length > 300) keys.sort((a, b) => S.subMemory[a].t - S.subMemory[b].t).slice(0, keys.length - 300).forEach(x => delete S.subMemory[x]);
    this.saveSettings();
  }
  async restoreSubs(d, side) {
    const k = this.subMemKey(d); const mem = k && this.settings.subMemory && this.settings.subMemory[k];
    if (!mem || !this.platform.readRef) return 0;
    let n = 0;
    for (const x of mem.list) {
      if (d.manualSubs.has(x.n)) continue;
      try { const t = await this.platform.readRef(x.ref); d.manualSubs.set(x.n, t); d.manualInfo.set(x.n, { name: x.name, ref: x.ref, remembered: true }); n++; } catch { /* a fájl már nincs meg */ }
    }
    return n;
  }
  // kézzel betöltött fájlok hozzárendelése az O-szám szerint
  async addSubFiles(side, files, forceNum) {
    const d = this.docs[side]; const done = []; const skipped = [];
    const called = d.subCalls || this.callNums(this.docText(d));
    for (const f of files) {
      let n = forceNum != null ? forceNum : progNumOf(f.text, f.name);
      if (n == null || !isFinite(n)) {
        const ans = await this.prompt('Alprogram száma', `${esc(f.name)}: melyik programszámként fusson?`, '');
        n = parseInt(String(ans ?? '').replace(/\D/g, ''), 10);
        if (!isFinite(n)) { skipped.push(f.name); continue; }
      }
      d.manualSubs.set(n, f.text); d.manualInfo.set(n, { name: f.name, ref: f.ref || null });
      done.push(progLabel(n) + (called.has(n) ? '' : ' (nem hívott)'));
    }
    this.rememberSubs(d);
    await this.recalc(side, false);
    this.saveSessionSoon();
    if (done.length) this.status(`${this.sideLbl(side)}: alprogram betöltve – ${done.join(', ')}${skipped.length ? ' · kihagyva: ' + skipped.join(', ') : ''}`);
    return done.length;
  }
  // Alprogramok panel
  async openSubPanel(side) {
    if (!this.activeSides().includes(side)) side = this.activeSides()[0];
    const d = this.docs[side];
    if (!d.loaded) return this.alert('Alprogramok', 'Előbb nyisd meg a főprogramot.');
    await this.resolveSubsFor(d, side, this.docText(d), false);
    const m = this.machine();
    const pn = progLabel;
    const dlg = this.dialog({ title: `Alprogramok – ${d.name || 'program'}`, body: '<div id="spBody"></div>', buttons: [['Több fájl betöltése…', 'more'], ['Bezár', null, true]] });
    dlg.classList.add('wide');
    const more = dlg.querySelector('button[value=more]');
    more.addEventListener('click', async e => { e.preventDefault(); const fs = this.platform.openPrograms ? await this.platform.openPrograms() : []; if (fs.length) { await this.addSubFiles(side, fs); render(); } });
    const render = () => {
      const text = this.docText(d); const local = this.inFileNums(text);
      const called = [...(d.subCalls || new Set())].sort((a, b) => a - b);
      const extra = [...d.manualSubs.keys()].filter(n => !called.includes(n)).sort((a, b) => a - b);
      const row = (n, isCalled) => {
        const man = d.manualSubs.has(n), inf = d.manualInfo.get(n) || {}, fnd = d.subs && d.subs.get(n);
        let st, cls;
        if (man) { st = `✓ kézzel: ${esc(inf.name || 'betöltve')}${inf.remembered ? ' (megjegyzett)' : ''}`; cls = 'ok'; }
        else if (local.has(n)) { st = '✓ ugyanebben a fájlban'; cls = 'ok'; }
        else if (fnd) { st = `✓ ${esc(fnd.label || 'mappából')}: ${esc(fnd.name || '')}`; cls = 'ok'; }
        else { st = '✗ hiányzik – kihagyva'; cls = 'bad'; }
        if (!isCalled) st += ' · a program nem hívja';
        return `<tr class="${cls}"><td><b>${pn(n)}</b></td><td>${st}</td><td class="sp-act">
          ${man || fnd || local.has(n) ? `<button type="button" data-open="${n}" title="Megnyitás új fülön szerkesztésre">Megnyitás</button>` : ''}
          <button type="button" data-load="${n}" title="Fájl kiválasztása ehhez a számhoz">${man || fnd ? 'Csere…' : 'Betöltés…'}</button>
          ${man ? `<button type="button" data-del="${n}" title="Kézi betöltés törlése">✕</button>` : ''}</td></tr>`;
      };
      const dirs = this.subDirsOf(m, side); const allDirs = this.subDirsOf(m);
      const noAcc = this.platform.kind === 'android' && (this.platform.lastSearch || []).some(x => x.noAccess);
      const trees = this.settings.accessTrees || [];
      dlg.querySelector('#spBody').innerHTML = `
        ${noAcc ? `<div class="sp-diag"><b>A főprogram mappája nem elérhető</b> – tallózással nyitottad meg, ehhez az Android külön engedélyt kér.<br><button type="button" id="spGrant">Mappa-engedély megadása…</button><p class="hint">Válassz egy felsőbb mappát (pl. ahol a gépek könyvtárai vannak). Egyszer kell, utána minden innen megnyitott program a saját mappájában (BAL / JOBB) keresi az alprogramjait.</p></div>` : ''}`+`
        ${called.length || extra.length ? `<table class="sp-tab">${called.map(n => row(n, true)).join('')}${extra.map(n => row(n, false)).join('')}</table>` : '<p class="hint">A program nem hív alprogramot (M98 P… / G65 P…).</p>'}
        <div class="sp-drop" id="spDrop">Ide húzhatod az alprogram-fájlokat (többet is) – a fájlban lévő O-szám szerint kerülnek a helyükre.</div>
        ${(() => {
          const ls = this.platform.lastSearch || []; const miss = called.filter(n => !d.manualSubs.has(n) && !local.has(n) && !(d.subs && d.subs.get(n)));
          if (!miss.length) return '';
          const pick = d.ref && (d.ref.type === 'uri' || d.ref.type === 'blob' || d.ref.type === 'fsa' || d.ref.type === 'sample');
          return `<div class="sp-diag"><b>Hol kerestem a hiányzókat:</b>${ls.length ? `<ul>${ls.map(x => `<li>${esc(x.label)}: <code>${esc(x.dir)}</code> – ${x.files} fájl</li>`).join('')}</ul>` : ' <i>sehol – a főprogram mappája nem elérhető</i>'}
            ${pick ? `<p class="hint">A főprogramot tallózással nyitottad meg${this.platform.kind === 'android' ? ' – Androidon ilyenkor a rendszer csak azt az egy fájlt engedi elérni, a mappáját nem' : ''}. Add hozzá a mappát (pl. a <b>BAL</b> vagy <b>JOBB</b> könyvtárat) lent az <b>＋ Alprogram-mappa hozzáadása…</b> gombbal, vagy húzd be ide az alprogramokat.</p>` : '<p class="hint">A fájlnévben vagy a fájl elején lévő O-szám alapján keresek (pl. O0002, O0002.NC, 0002_bal.txt, vagy bármilyen nevű fájl, amelynek az első sora O0002). Ha a fájl máshol van, add hozzá a mappáját lent.</p>'}</div>`;
        })()}
        <h4>Keresési sorrend (${esc(m.name)})</h4>
        <ol class="sp-dirs">
          <li>ugyanebben a fájlban (O… / M99)</li>
          <li>a főprogram mappája${this.platform.kind === 'android' ? ' (ha a CNC-Editor könyvtárból nyitottad meg)' : ''}</li>
          <li>a gép könyvtára (CNC-Editor/${esc(m.id)}/…)</li>
          ${dirs.map(x => `<li>${esc(x.label)}${x.side || m.sides === 'dual' ? ` <i>(${(x.side || (/jobb$/i.test(x.label) ? 'R' : 'L')) === 'R' ? 'jobb' : 'bal'} oldal)</i>` : ''} <button type="button" data-rmdir="${allDirs.indexOf(x)}" title="Eltávolítás">✕</button></li>`).join('')}
        </ol>
        ${trees.length ? `<p class="hint">Engedélyezett tárhely-mappák (Android): ${trees.map((t, i) => `${esc(t.label)} <button type="button" data-rmtree="${i}" title="Eltávolítás">✕</button>`).join(' · ')}</p>` : ''}
        ${this.platform.pickSubFolder ? '<button type="button" id="spAddDir">＋ Alprogram-mappa hozzáadása…</button>' : '<p class="hint">Böngészőben mappát nem lehet megadni – használd a „Több fájl betöltése…” gombot.</p>'}
        <p class="hint">A kézzel betöltött alprogramokat főprogramonként megjegyzi: legközelebb a főprogram megnyitásakor magától újra betölti őket (ha a fájl még megvan).</p>`;
      const B = dlg.querySelector('#spBody');
      B.querySelectorAll('[data-open]').forEach(b => b.onclick = () => { const n = +b.dataset.open; dlg.close(); this.openSubForEdit(side, n); });
      B.querySelectorAll('[data-load]').forEach(b => b.onclick = async () => {
        const n = +b.dataset.load;
        const fs = this.platform.openPrograms ? await this.platform.openPrograms() : [];
        if (fs.length) { await this.addSubFiles(side, [fs[0]], n); render(); }
      });
      B.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { const n = +b.dataset.del; d.manualSubs.delete(n); d.manualInfo.delete(n); this.rememberSubs(d); await this.recalc(side, true); render(); });
      B.querySelectorAll('[data-rmdir]').forEach(b => b.onclick = async () => { m.subDirs = this.subDirsOf(m).filter((_, i) => i !== +b.dataset.rmdir); this.saveSettings(); d.subs = null; await this.recalc(side, true); render(); });
      const gr = B.querySelector('#spGrant');
      if (gr) gr.onclick = async () => { if (await this.addAccessTree(side)) render(); };
      B.querySelectorAll('[data-rmtree]').forEach(b => b.onclick = async () => { this.settings.accessTrees = (this.settings.accessTrees || []).filter((_, i) => i !== +b.dataset.rmtree); this.saveSettings(); d.subs = null; await this.recalc(side, true); render(); });
      const add = B.querySelector('#spAddDir');
      if (add) add.onclick = async () => {
        const x = await this.platform.pickSubFolder(d.ref && d.ref.uri); if (!x) return;
        if (m.sides === 'dual') x.side = side;
        m.subDirs = this.subDirsOf(m).filter(q => !(q.id === x.id && q.side === x.side)).concat([x]); this.saveSettings();
        await this.recalc(side, true); render();
      };
      const dz = B.querySelector('#spDrop');
      dz.addEventListener('dragover', e => { e.preventDefault(); e.stopPropagation(); dz.classList.add('over'); });
      dz.addEventListener('dragleave', () => dz.classList.remove('over'));
      dz.addEventListener('drop', async e => {
        e.preventDefault(); e.stopPropagation(); dz.classList.remove('over');
        const nat = window.cncNative; const fs = [];
        for (const f of e.dataTransfer.files) {
          const p = nat && nat.pathForFile ? nat.pathForFile(f) : '';
          const t = p ? await nat.readFile(p) : new TextDecoder('latin1').decode(await f.arrayBuffer());
          fs.push({ name: f.name, text: t, ref: p ? { type: 'path', path: p } : { type: 'blob', name: f.name } });
        }
        if (fs.length) { await this.addSubFiles(side, fs); render(); }
      });
    };
    render();
  }
  // egy hívott alprogram szövege és helye; null: ugyanabban a fájlban van, vagy hiányzik
  subFile(d, n) {
    const pn = progLabel(n), inf = d.manualInfo.get(n), f = d.subs && d.subs.get(n);
    if (d.manualSubs.has(n)) return { name: (inf && inf.name) || pn, text: d.manualSubs.get(n), ref: inf && inf.ref && inf.ref.type !== 'blob' ? inf.ref : { type: 'blob', name: pn } };
    return f ? { name: f.name || pn, text: f.text, ref: f.ref || { type: 'blob', name: pn } } : null;
  }
  // alprogram megnyitása szerkesztésre (új fülön; ha fájlból jött, oda menthető). Két revolvernél a másik oldal azonos számú alprogramja is vele nyílik, így a szinkronjuk együtt látszik
  async openSubForEdit(side, n) {
    const d = this.docs[side], o = side === 'L' ? 'R' : 'L', q = this.subFile(d, n);
    if (!q) {   // ugyanabban a fájlban: ugrás a sorára
      const idx = this.docText(d).split('\n').findIndex(l => this.inFileNums(l).has(n));
      if (idx >= 0) { this.settings.view.codeTab = side; this.applyLayout(); this.editors[side].setPickLine(idx, true); } return;
    }
    const p = this.mate(d), of = d.pair, two = !!p, mm = this.machine(), w = p && this.subFile(p, n), twin = w && !(w.ref.path && w.ref.path === q.ref.path) ? w : null;
    await this.loadDoc(side, q.name, q.text, q.ref, { machine: mm }); const a = this.docs[side]; if (two) { a.subOf = of; this.renderTabs(); } if (!twin || this.mate(a)) return;
    const b = await this.loadBeside(a, twin, of); this._lastLoadMsg = true; this.settings.view.codeTab = this.lastEdSide = side; this.applyLayout();
    this.status(b ? `${a.name}: a bal és a jobb oldali alprogram együtt nyílt meg.` : `${a.name}: a jobb és a bal oldali közül csak az egyik nyílt meg.`);
  }
  // q megnyitása az a program párjaként, a másik oldalon
  async loadBeside(a, q, of) {
    const s = a.side === 'L' ? 'R' : 'L', k = refKey(q.ref); let b = k && this.tabs[s].find(x => x.loaded && refKey(x.ref) === k);
    if (b) { const m = this.mate(b); if (m) m.pair = null; b.pair = null; this.pairDocs(a, b); await this.showUnit(this.unitOf(a), { focus: s }); }
    else { if (this.docs[a.side] !== a) await this.showUnit(this.unitOf(a)); await this.loadDoc(s, q.name, q.text, q.ref, { machine: this.machine() }); b = this.docs[s]; }
    if (this.mate(a) !== b) return null; b.subOf = of; this.renderTabs(); return b;
  }
  // az s oldalon megnyitható alprogramok, ha a szomszéd egy két revolveres program alprogramja: [{ n, name, run }]
  sideSubs(s) {
    const a = this.docs[s === 'L' ? 'R' : 'L'], here = this.docs[s], of = a && a.loaded ? a.subOf : null, par = of && this.tabs[s].find(x => x.loaded && x.pair === of); if (!par || here === par || here.loaded && here.subOf !== of) return [];
    if (!par.subCalls && !par._subLoad) { par._subLoad = true; Promise.resolve(this.resolveSubsFor(par, s, this.docText(par), false)).catch(() => {}).then(() => this.renderTabs()); }   // visszaállított munkamenet: a főprogram még nem futott le
    return [...(par.subCalls || [])].map(n => ({ n, q: this.subFile(par, n) })).filter(x => x.q && !(here.loaded && refKey(here.ref) === refKey(x.q.ref))).map(({ n, q }) => ({ n: progLabel(n), d: this.whereOf({ loaded: true, ref: q.ref, name: q.name }).txt, run: async () => {
      if (here.loaded) { here.pair = a.pair = null; if (!here.dirty) this.removeDoc(here); await this.showUnit(this.unitOf(a)); } await this.loadBeside(a, q, of);
    } }));
  }

  // ---------- Alprogram kézi betöltése ----------
  async loadSubprogram(side) {
    if (!this.activeSides().includes(side)) side = this.activeSides()[0];
    const d = this.docs[side];
    if (!d.loaded) return this.alert('Alprogram', 'Előbb nyisd meg a főprogramot ezen az oldalon.');
    const r = await this.platform.openProgram();
    if (!r) return;
    let num = null;
    const m1 = /^\s*%?\s*[O:](\d+)/m.exec(r.text);
    if (m1) num = parseInt(m1[1], 10);
    else { const m2 = /(\d+)/.exec(r.name); if (m2) num = parseInt(m2[1], 10); }
    const missing = (d.res?.subsCalled || []);
    const ans = await this.prompt('Alprogram száma', `Melyik programszámként fusson? (hívott: ${missing.map(progLabel).join(', ') || '—'})`, num != null ? String(num) : '');
    if (ans == null) return;
    const n = parseInt(String(ans).replace(/\D/g, ''), 10);
    if (!isFinite(n)) return;
    d.manualSubs = d.manualSubs || new Map();
    d.manualSubs.set(n, r.text);
    await this.recalc(side, false);
    this.status(`${this.sideLbl(side)}: O${String(n).padStart(4, '0')} alprogram betöltve (${r.name})`);
  }

  // ---------- Makró táblázat ----------
  bindMacroPanel() { /* a MacroGrid kezeli */ }
  openMacroPanel(side) { this.shell.openDock('macro', side); }
  // változók értéke T időpontban (a program futása szerint)
  macroValuesAt(side, T) {
    const d = this.docs[side]; const res = d.res;
    const vals = new Map(); const src = new Map();
    const m = this.machine(); const pre = { ...((side === 'L' ? m.macrosL : m.macrosR) || {}), ...((this.probe && this.probe.over[side]) || {}) };
    for (const [k, v] of Object.entries(pre)) vals.set(+k, v);
    if (!res || !this.timeline || !this.timeline.ch[side]) return { vals, src };
    const ch = this.timeline.ch[side];
    for (let i = 0; i < res.trace.length; i++) {
      if (ch.t0[i] > T + 1e-9) break;
      const e = res.trace[i];
      if (e.assigns) for (const a of e.assigns) { vals.set(a.n, a.v); src.set(a.n, e); }
    }
    return { vals, src };
  }
  renderMacroPanel(full) { if (this.grid) this.grid.render(full); }

  // ---------- Sor kiértékelése (fx) ----------
  // változóértékek egy adott végrehajtás ELŐTT
  snapshotBefore(side, idx) {
    const res = this.docs[side].res; const m = this.machine();
    const vals = new Map();
    for (const [k, v] of Object.entries(res.initialVars || {})) vals.set(+k, v);
    for (const [k, v] of Object.entries({ ...((side === 'L' ? m.macrosL : m.macrosR) || {}), ...((this.probe && this.probe.over[side]) || {}) })) vals.set(+k, v);
    for (let i = 0; i < idx && i < res.trace.length; i++) { const e = res.trace[i]; if (e.assigns) for (const a of e.assigns) vals.set(a.n, a.v); }
    return vals;
  }
  showEval(side) {
    this.evalSide = side;
    const P = $('#evalPanel'), B = $('#evBody');
    P.classList.remove('hidden');
    const d = this.docs[side]; const res = d.res;
    $('#evSide').textContent = this.isMill() || this.isSingle() ? '' : `· ${SIDE_HU[side]}`;
    if (!res) { B.innerHTML = '<p>Nincs betöltött program ezen az oldalon.</p>'; return; }
    const line = this.editors[side].currentLine();
    const p = res.parsed && res.parsed[line];
    const raw = esc((p && p.raw || '').trim());
    const idxs = []; res.trace.forEach((e, i) => { if (e.prog === 0 && e.line === line) idxs.push(i); });
    if (!idxs.length) { B.innerHTML = `<div class="ev-code">${raw || '(üres sor)'}</div><p class="note">Ezt a sort a program nem hajtja végre (megjegyzés, kihagyott ág, vagy a program előtte véget ért).</p>`; return; }
    const ch = this.timeline && this.timeline.ch[side];
    let k = -1; for (let j = 0; j < idxs.length; j++) if (ch && ch.t0[idxs[j]] <= this.time + 1e-9) k = j;
    const future = k < 0; if (future) k = 0;
    const idx = idxs[k]; const e = res.trace[idx];
    const snap = this.snapshotBefore(side, idx);
    const m = this.machine();
    const vars = { get: (n) => {
      if (snap.has(n)) return snap.get(n);
      if (this.isMill() && m.curToolVar && n === m.curToolVar && e.tool) return +e.tool.slice(1);
      const modal = { 4001: e.motion, 4005: e.feedMode, 4109: e.F, 4119: e.S, 4120: e.tool ? +e.tool.slice(1) : null };
      if (modal[n] !== undefined) return modal[n];
      return null;
    } };
    const fv = v => v == null ? '<i>üres</i>' : (Math.round(v * 1e6) / 1e6).toString();
    const ev = x => { try { return evalExpr(x, vars); } catch (err) { return 'hiba: ' + err.message; } };
    // a sorban olvasott változók
    const used = new Map();
    const walk = x => { if (!x) return; if (x.v) { const n = x.v.num !== undefined ? x.v.num : ev(x.v); if (typeof n === 'number') used.set(Math.round(n), true); walk(x.v); } walk(x.a); walk(x.b); };
    const asts = [];
    if (p.stmt) { const st = p.stmt; for (const key of ['cond', 'value', 'target']) if (st[key]) asts.push([key, st[key]]); if (st.then) for (const key of ['value', 'target']) if (st.then[key]) asts.push([key, st.then[key]]); }
    for (const wd of p.words || []) if (wd.e.num === undefined) asts.push([wd.a, wd.e]);
    asts.forEach(([, x]) => walk(x));
    const info = this.grid ? this.grid.info() : new Map();
    const names = m.macroNames || {};
    let h = `<div class="note"><b>Sor ${line + 1}</b> · ${idxs.length > 1 ? `${k + 1}. végrehajtás / ${idxs.length}` : 'egyszer fut'} · ${ch ? ch.t0[idx].toFixed(1) + ' s' : ''}${future ? ' · <span class="no">még nem futott – az első végrehajtás szerint</span>' : ''}</div><div class="ev-code">${raw}</div>`;
    if (used.size) {
      h += `<table><tr><th>Változó</th><th>Név</th><th style="text-align:right">Értéke itt</th></tr>${[...used.keys()].sort((a, b) => a - b).map(n => `<tr><td>#${n}</td><td>${esc(names[n] || info.get(n)?.name || '')}</td><td class="v">${fv(vars.get(n))}</td></tr>`).join('')}</table>`;
    }
    const rows = [];
    for (const [key, x] of asts) {
      const subs = subExprs(x).filter(s => !(s.e.v));
      for (const s of subs) rows.push([exprToString(s.e), ev(s.e)]);
    }
    if (rows.length) h += `<table><tr><th>Képlet / részeredmény</th><th style="text-align:right">=</th></tr>${rows.map(([t, v]) => `<tr><td>${esc(t)}</td><td class="v">${typeof v === 'number' ? fv(v) : esc(String(v))}</td></tr>`).join('')}</table>`;
    // eredmény
    const out = [];
    if (p.stmt) {
      const st = p.stmt;
      if (e.assigns) for (const a of e.assigns) out.push([`#${a.n} =`, fv(a.v)]);
      if (st.type === 'if-goto') out.push(['Feltétel', e.cond ? `<span class="ok">IGAZ</span> → ugrik: GOTO ${fv(ev(st.target))}` : '<span class="no">HAMIS</span> → nem ugrik, a következő sorral folytatja']);
      if (st.type === 'if-then') out.push(['Feltétel', e.cond ? '<span class="ok">IGAZ</span> → az értékadás megtörtént' : '<span class="no">HAMIS</span> → az értékadás elmaradt']);
      if (st.type === 'while') out.push(['Feltétel', e.cond ? `<span class="ok">IGAZ</span> → a ciklus (DO${st.id}) fut` : `<span class="no">HAMIS</span> → kilép az END${st.id} után`]);
      if (st.type === 'goto') out.push(['Ugrás', 'GOTO ' + fv(ev(st.target))]);
    } else if (e.wv) {
      for (const [a, v] of Object.entries(e.wv)) out.push([a, fv(v)]);
      if (e.gcodes && e.gcodes.length) out.push(['G', e.gcodes.join(' ')]);
      if (e.mcodes && e.mcodes.length) out.push(['M', e.mcodes.join(' ')]);
    }
    if (e.alarm) out.push(['RIASZTÁS', `#3000=${e.alarm.code} ${esc(e.alarm.msg || '')}`]);
    if (out.length) h += `<table class="res"><tr><th colspan="2">Eredmény</th></tr>${out.map(([a, v]) => `<tr class="res"><td>${esc(a)}</td><td class="v">${v}</td></tr>`).join('')}</table>`;
    if (!used.size && !rows.length) h += '<p class="note">Ebben a sorban nincs makróváltozó vagy képlet.</p>';
    h += `<p class="hint">A szimuláció mostani helyén (${this.time.toFixed(1)} s) érvényes értékekkel. Lépés, lejátszás után F9-cel frissül; más sorra kattintva magától.</p>`;
    B.innerHTML = h;
  }

  // ---------- Referenciapont ----------
  // hiányzó referenciapont: nem ugrik fel ablak, a Jelzések fülön szerepel, onnan adható meg
  missingRefs() { return this.isMill() ? [] : this.activeSides().filter(s => this.docs[s].loaded && !this.refFor(s)); }
  suggestRef(side) {
    const b = this.docs[side].res && (this.docs[side].res.fullBounds || this.docs[side].res.bounds);
    if (!b) return { x: 700, z: 150 };
    return { x: Math.ceil((2 * b.rMax + 100) / 50) * 50, z: Math.ceil((b.zMax + 100) / 50) * 50 };
  }
  openRefDialog(onlySide = null, first = false) {
    const m = this.machine();
    const sides = onlySide ? [onlySide] : this.activeSides();
    const rows = sides.map(s => {
      const r = this.refFor(s) || this.suggestRef(s);
      return `<h4>${this.isSingle() ? 'A revolver' : SIDE_HU[s] + ' revolver'} referenciapontja (G28)</h4>
        <div class="xz"><span>X Ø</span><input type="number" step="0.001" name="x${s}" value="${r.x}"><span>Z</span><input type="number" step="0.001" name="z${s}" value="${r.z}"></div>`;
    }).join('');
    this.refDlgOpen = true;
    this.dialog({
      title: 'Referenciapont (G28)',
      body: `<p class="hint">A G28 (U0 W0) mozgások ide futnak, és a program innen indul. Munkadarab koordinátában add meg (G54 nullponthoz képest, X átmérőben, Z+ felfelé). Gépenként egyszer kell beállítani: <b>${esc(m.name)}</b>.</p>${rows}`,
      buttons: [['Mégse', null], ['Mentés', 'ok', true]],
      onClose: (v, form) => {
        this.refDlgOpen = false;
        if (v !== 'ok') return;
        for (const s of sides) {
          const x = parseFloat(form.elements['x' + s].value), z = parseFloat(form.elements['z' + s].value);
          if (isFinite(x) && isFinite(z)) m[s === 'L' ? 'refL' : 'refR'] = { x, z };
        }
        this.saveSettings();
        for (const s of this.activeSides()) if (this.docs[s].loaded) this.recalc(s, false);
      },
    });
  }

  // ---------- Lejátszás ----------
  togglePlay() { this.playing ? this.pause() : this.play(); }
  play() {
    if (!this.timeline) return;
    if (this.time >= this.timeline.total) this.time = 0;
    this.playing = true; this.shell.playState(true);
    this.focusLine = null;
    let last = performance.now();
    const tick = (now) => {
      if (!this.playing) return;
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      const prevT = this.time;
      this.time = Math.min(this.timeline.total, this.time + dt * this.settings.sim.speed);
      if (this.settings.sim.optStop) {
        const st = this.findStop(prevT, this.time);
        if (st) {
          this.time = st.t; this.refreshPlayback(true); this.pause();
          this.status(`⏸ M${st.code === 0 ? '00 programozott' : '01 opcionális'} stop – ${this.sideLbl(st.side)} sor ${st.line + 1}. Folytatás: ▶`);
          return;
        }
      }
      this.refreshPlayback(true);
      if (this.time >= this.timeline.total) { this.pause(); return; }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  // M0/M1 a (t0, t1] intervallumban
  findStop(t0, t1) {
    let best = null;
    for (const s of this.timeline.sides) {
      const ch = this.timeline.ch[s]; const tr = ch.res.trace;
      for (let i = 0; i < tr.length; i++) {
        if (tr[i].stop == null) continue;
        const t = ch.t0[i] + tr[i].dur;
        if (t > t0 + 1e-9 && t <= t1 + 1e-9 && (!best || t < best.t)) best = { t, side: s, line: tr[i].prog === 0 ? tr[i].line : (tr[i].callLine ?? tr[i].line), code: tr[i].stop };
      }
    }
    return best;
  }
  pause() { if (this.playing) this.saveSessionSoon(); this.playing = false; this.shell.playState(false); }
  step(dir) {
    if (!this.timeline) return;
    this.pause(); this.focusLine = null;
    this.setTime(dir > 0 ? nextBoundary(this.timeline, this.time) : prevBoundary(this.timeline, this.time));
  }
  // a program legeleje: idő nulla, és minden oldalon a kód teteje
  toStart() {
    this.pause(); this.setTime(0);
    for (const s of this.activeSides()) { const v = this.docs[s].editor.view; requestAnimationFrame(() => requestAnimationFrame(() => { v.scrollDOM.scrollTop = 0; })); }
  }
  toEnd() { this.pause(); this.setTime(this.timeline ? this.timeline.total : 0); }
  setTime(t) { this.focusLine = null; this.time = Math.max(0, Math.min(t, this.timeline ? this.timeline.total : 0)); this.refreshPlayback(true); }
  jumpToLine(side, line) {
    const d = this.docs[side];
    if (!d.res || !this.timeline || !this.timeline.ch[side]) return;
    let i = d.res.lineFirst.get(line);
    if (i == null) { // a következő végrehajtott sor
      let best = null;
      for (const [ln, idx] of d.res.lineFirst) if (ln > line && (best == null || ln < best[0])) best = [ln, idx];
      if (!best) return; i = best[1];
    }
    this.pause();
    const ch = this.timeline.ch[side];
    this.focusLine = { side, line: d.res.trace[i].line };
    if (!isFinite(ch.t0[i])) return this.status('Ez a sor nem fut le: a program előbb megáll.');
    this.time = ch.t0[i] + d.res.trace[i].dur; // a mondat végére állunk
    this.refreshPlayback(true);
  }
  // a pálya egy mondatára: idő, kód és kijelölés együtt (dupla kattintás a pályán)
  jumpToTrace(side, i) {
    const ch = this.timeline && this.timeline.ch[side]; if (!ch) return;
    const e = ch.res.trace[i]; this.pause(); this.focusLine = null;
    this.setTime(ch.t0[i] + e.dur);
    if (e.prog === 0) { if (this.settings.view.codeTab !== side && this.activeSides().length === 2) { this.settings.view.codeTab = side; this.shell.layout(); } this.docs[this.isMill() ? 'L' : side].editor.setPickLine(e.line, true); }
  }
  // ---------- visszavonás ----------
  updateHistBtns() { this.shell && this.shell.updateHist(); }
  // Ctrl+Z / Ctrl+Y akkor is, ha épp nem a szerkesztőben van a fókusz (pl. gombra, szimulációra kattintás után)
  bindUndoKeys() {
    window.addEventListener('keydown', e => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = (e.key || '').toLowerCase();
      const isZ = k === 'z' || (k.length !== 1 && e.code === 'KeyZ'), isY = k === 'y' || (k.length !== 1 && e.code === 'KeyY');
      if (!isZ && !isY) return;
      const t = e.target;
      if (t && (t.closest('.cm-editor') || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;   // ott a saját kezelése fut
      if (document.querySelector('dialog[open]')) return;
      const s = this.lastEdSide || this.activeSides()[0];
      e.preventDefault();
      if (isZ && !e.shiftKey) this.editors[s].undo(); else this.editors[s].redo();
    });
  }
  // ---------- mappa (útvonal) olvasható alakban ----------
  // Androidon a tárhely-azonosítót (primary:, 1A2B-3C4D:) „Belső tár” / „SD / USB” névre cseréli
  refDir(ref) {
    if (!ref) return '';
    const vol = (s) => s.replace(/^primary:?/, 'Belső tár/').replace(/^([0-9A-F]{4}-[0-9A-F]{4}):?/i, 'SD / USB ($1)/').replace(/^home:/, 'Dokumentumok/').replace(/\/+$/, '').replace(/\/{2,}/g, '/');
    const dirOf = (p) => { const i = Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\')); return i > 0 ? p.slice(0, i) : (i === 0 ? p.slice(0, 1) : ''); };
    try {
      if (ref.type === 'path' && ref.path) return dirOf(ref.path);
      if (ref.type === 'tree') {
        const m = /\/tree\/([^/]+)/.exec(ref.tree || ''); const base = m ? vol(decodeURIComponent(m[1])) : 'mappa';
        const dir = ref.dir != null ? ref.dir : dirOf(ref.path || '');
        return (base + '/' + String(dir || '').replace(/^\/+/, '')).replace(/\/+$/, '');
      }
      if (ref.type === 'uri' && ref.uri) {
        const u = String(ref.uri);
        const m = /\/document\/([^/?#]+)/.exec(u);
        if (m) {
          const id = decodeURIComponent(m[1]);
          if (/^(raw:)/.test(id)) return dirOf(id.slice(4));
          if (/^(msf|msd|downloads?)[:/]/i.test(id) || /downloads\.documents/.test(u)) return 'Letöltések';
          if (/media\.documents/.test(u)) return 'Média (galéria / fájlkezelő)';
          if (id.includes(':')) return dirOf(vol(id));
        }
        return /externalstorage/.test(u) ? 'Belső tár' : '(a rendszer fájlválasztójából – mappa nem ismert)';
      }
      if (ref.type === 'sample') return 'beépített mintaprogram';
      if (ref.type === 'proj') return 'a projektben';
      if (ref.type === 'dir' || ref.type === 'fsa' || ref.type === 'blob') return '(böngésző – a mappa nem látható)';
    } catch { /* */ }
    return '';
  }
  subWhere(s, n) {
    const d = this.docs[s];
    const inf = d.manualInfo && d.manualInfo.get(n), fnd = d.subs && d.subs.get(n);
    const ref = (d.manualSubs && d.manualSubs.has(n) ? inf && inf.ref : null) || (fnd && fnd.ref) || (inf && inf.ref);
    const name = (ref && (ref.name || (ref.path && ref.path.split(/[\\/]/).pop()))) || (fnd && fnd.name) || '';
    const dir = this.refDir(ref);
    return dir ? dir + '/' + name : (fnd && fnd.label) || '';
  }
  // Elmentett fájl: minden olyan nyitott főprogramnál, amely ezt alprogramként használja, az új szöveg legyen érvényes
  syncSubText(saved, text) {
    const k = refKeyOf(saved.ref); if (!k) return;
    let any = false;
    for (const sd of SIDES) for (const x of this.tabs[sd]) {
      if (x === saved) continue;
      let ch = false;
      for (const [, v] of (x.subs || new Map())) if (v && refKeyOf(v.ref) === k && v.text !== text) { v.text = text; ch = true; }
      for (const [n, inf] of (x.manualInfo || new Map())) if (inf && refKeyOf(inf.ref) === k) { x.manualSubs.set(n, text); ch = true; }
      if (ch) { any = true; if (x === this.docs[sd]) this.recalc(sd, false); else x.res = null; }
    }
    if (any) this.subVer = (this.subVer || 0) + 1;
  }
  // kézi frissítés: a program és az alprogramok újraolvasása a lemezről, makrók és szimuláció újraszámolása
  async refreshAll() {
    this.status('Frissítés…'); let nw = 0; for (const s of this.activeSides()) if (await this.reloadDisk(s, true)) nw++;
    for (const s of this.activeSides()) {
      const d = this.docs[s]; if (!d.loaded) continue;
      // kézzel betöltött alprogramok újraolvasása az eredeti fájlból (ha nincs nyitva szerkesztésre)
      for (const [n, inf] of (d.manualInfo || new Map())) {
        if (!inf || !inf.ref || inf.ref.type === 'blob') continue;
        try { const t = await this.platform.readRef(inf.ref); if (typeof t === 'string') d.manualSubs.set(n, t.replace(/\r\n/g, '\n')); } catch { /* a fájl már nincs meg – marad a régi szöveg */ }
      }
      d.subs = null; await this.recalc(s, true);
    }
    this.renderMacroPanel(true);
    this.refreshPlayback(false);
    this.status(nw ? 'Frissítve: a program új változata betöltve a lemezről, alprogramok, makrók és szimuláció is.' : 'Frissítve: a program és az alprogramok újraolvasva, makrók és szimuláció újraszámolva.');
  }
  // ---------- futó alprogram sávja ----------
  subTextOf(s, n) {
    const d = this.docs[s];
    // ha az alprogram nyitva van egy fülön, annak (akár még nem mentett) szövege
    const inf = d.manualInfo && d.manualInfo.get(n), fnd = d.subs && d.subs.get(n);
    const k = refKeyOf((d.manualSubs && d.manualSubs.has(n) && inf && inf.ref) || (fnd && fnd.ref) || (inf && inf.ref));
    if (k) for (const sd of SIDES) for (const x of this.tabs[sd]) if (x !== d && refKeyOf(x.ref) === k) return this.docText(x);
    const m = d.manualSubs && d.manualSubs.get(n);
    if (m) return m;
    const f = d.subs && d.subs.get(n);
    return f ? (typeof f === 'string' ? f : f.text) : null;
  }
  showSubView(s, e, scroll) {
    const box = $('#subv' + s), sv = this.subView[s]; if (!box || !sv) return;
    if (!e) { if (!box.classList.contains('hidden')) box.classList.add('hidden'); sv.prog = null; sv.hidden = null; return; }
    if (sv.hidden === e.prog) return;                     // a felhasználó erre a hívásra elrejtette
    const name = progLabel(e.prog);
    const ver = this.subVer || 0;
    if (sv.prog !== e.prog || sv.ver !== ver) {
      const txt = this.subTextOf(s, e.prog);
      const shown = txt != null ? txt : `(${name}: az alprogram szövege nem érhető el)`;
      if (sv.prog !== e.prog) sv.hidden = null;
      sv.prog = e.prog; sv.ver = ver;
      if (shown !== this.subEd[s].getText()) { this.subEd[s].info.simLine = null; this.subEd[s].setText(shown); }
    }
    const wh = this.subWhere(s, e.prog); const pe = $('#subvP' + s);
    if (pe) { pe.innerHTML = wh ? `<span>📁 ${esc(wh)}</span>` : ''; pe.title = wh; }
    $('#subvT' + s).innerHTML = `▶ <b>${esc(name)}</b> – alprogram, ${e.line + 1}. sor` + (e.callLine != null ? ` · hívás: ${e.callLine + 1}. sor` : '') + (e.depth > 1 ? ` · ${e.depth}. szint` : '');
    if (box.classList.contains('hidden')) {
      box.classList.remove('hidden'); this.subEd[s].view.requestMeasure();
      // a sáv megjelenése után, amikor már van mérete, görgessen a futó sorhoz
      requestAnimationFrame(() => requestAnimationFrame(() => { const l = this.subEd[s].info.simLine; if (l != null) this.subEd[s].scrollToLine(l, false); }));
    }
    this.subEd[s].setSimLine(e.line, true);
  }
  subViewAct(s, a) {
    const box = $('#subv' + s), sv = this.subView[s];
    if (a === 'hide') { sv.hidden = sv.prog; box.classList.add('hidden'); }
    else if (a === 'big') { box.classList.toggle('big'); this.subEd[s].view.requestMeasure(); }
    else if (a === 'open' && sv.prog != null) this.openSubForEdit(s, sv.prog);
  }
  refreshPlayback(scroll) {
    const tl = this.timeline;
    const tot = tl ? tl.total : 0;
    this.shell.onTime();
    for (const s of SIDES) {
      const ed = this.docs[s].editor;
      if (!tl || !tl.ch[s]) { ed.setSimLine(null, false); continue; }
      if (this.focusLine && this.focusLine.side === s) { ed.setSimLine(this.focusLine.line, scroll); continue; }
      const st = stateAt(tl.ch[s], this.time);
      if (!st) { ed.setSimLine(null, false); continue; }
      // alprogramban: ugyanabban a fájlban lévő alprogramnál a valódi sor, külső alprogramnál a hívó (M98/G65) sor
      // világít, a külső alprogram pedig a szerkesztő alatti sávban látszik, a futó sorral
      const e = this.time === 0 ? tl.ch[s].res.trace[0] : st.e, inSub = e.prog !== 0, ext = inSub && !e.subLocal;
      ed.setSimLine(!inSub || e.subLocal ? e.line : e.callLine, scroll && !this.editorHasFocus(s));
      this.showSubView(s, ext ? e : null, scroll);
    }
    for (const s of SIDES) if (!tl || !tl.ch[s]) this.showSubView(s, null);
    this.renderViews();
    this.renderMacroPanel(false);
  }
  editorHasFocus(s) { const a = document.activeElement; return a && $('#ed' + s).contains(a) && !this.playing; }
  renderViews() { if (this.isMill()) this.mview.render(); else this.views.forEach(v => v.render()); }
  // ---------- Kódkattintás / pályaérintés ----------
  onCursorLine(side, line) {
    if (!$('#evalPanel').classList.contains('hidden')) setTimeout(() => this.showEval(side), 0);
    const d = this.docs[side];
    if (!d.res) return;
    const idxs = [];
    d.res.trace.forEach((e, i) => { if (e.prog === 0 && e.line === line) idxs.push(i); });
    const withMove = idxs.filter(i => d.res.trace[i].segs.length);
    this.selection[side] = withMove.length ? { line, idxs: [withMove[0]] } : null;
    this.renderViews();
  }
  techText(e, pos) {
    if (this.isMill()) return this.millTechLines(e, pos).join('  ');
    const parts = [];
    if (e.tool) parts.push(e.tool + (e.toolName ? ` (${e.toolName})` : ''));
    parts.push(`X${(2 * pos.r).toFixed(3)} Z${pos.z.toFixed(3)}`);
    if (e.S) {
      const d = 2 * Math.abs(pos.r);
      if (e.spMode === 96) { let n = e.S * 1000 / (Math.PI * Math.max(d, 0.001)); if (e.maxRpm) n = Math.min(n, e.maxRpm); parts.push(`G96 Vc${fmt(e.S, 1)} → n${Math.round(n)}`); }
      else parts.push(`S${fmt(e.S, 1)} → Vc ${fmt(Math.PI * d * e.S / 1000, 1)} m/p`);
    }
    if (e.F) parts.push(`F${fmt(e.F)}${e.feedMode === 98 ? ' mm/p' : ' mm/ford'}`);
    return parts.join('  ');
  }
  onPathPick(side, idx, pt) {
    if (side && this.cof && this.cof.onPick(side, idx)) return;
    for (const s of SIDES) this.docs[s].editor.setPickLine(null, false);
    if (!side) { this.status('—'); return; }
    const e = this.timeline.ch[side].res.trace[idx];
    if (e.prog === 0) {
      if (this.settings.view.codeTab !== side && this.machine().sides === 'dual' ) { this.settings.view.codeTab = side; this.shell.layout(); }
      this.docs[side].editor.setPickLine(e.line, true);
    }
  }
  setCursorCoords(side, wx, wy) {
    const r = side === 'L' ? -wx : wx;
    $('#stCursor').textContent = `${this.isSingle() ? '' : !side ? '' : side === 'L' ? 'B ' : 'J '}X${(2 * r).toFixed(2)} Z${wy.toFixed(2)}`;
  }
  // ---------- Maró segédek ----------
  wcsLabel(w) { return typeof w === 'number' ? 'G' + w : 'G54.1P' + w.p; }
  millWork(m, wcs, e) {
    const r = e && e.ch === 'R' && this.docs.L.res2 ? this.docs.L.res2 : this.docs.L.res; const f = r && r.offOf ? r.offOf(wcs) : {};
    const o = {}; for (const k of ['x', 'y', 'z', 'a', 'b', 'c']) o[k] = (m[k] || 0) - (f[k] || 0);
    return o;
  }
  // szerszámadatok a táblából: átmérő, látható hossz, csúcs alak
  // a G41/G42 sugara: a D szám szerinti sor (D0: nincs eltolás), D nélkül a szerszám saját sora
  compRad(e) {
    if (e.dn === 0) return 0;
    const n = e.dn != null ? e.dn : e.tool ? +e.tool.slice(1) : NaN, t = this.millTools().find(x => +x.t === n); if (!t) return null;
    const f = v => parseFloat(String(v ?? '').replace(',', '.')), r = f(t.drad), d = f(t.dia);
    return isFinite(r) ? r : d > 0 ? d / 2 : null;
  }
  toolInfo(e) {
    if (!e || !e.tool) return null;
    const t = this.millTools().find(x => +x.t === +e.tool.slice(1)), P = t && t.shape === 'form' && parseProfile(t.param);
    let dia = P ? 2 * Math.max(...P.map(q => q[1])) : t ? parseFloat(t.dia) : 0, g = null;
    if (!(dia > 0)) { g = this.modeOf(this.machine()) === 'mill' ? guessMillTool((t && t.name) || e.toolName) : null; if (!g) return null; dia = g.dia; }   // nincs megadva: a megjegyzésből, pl. (FURO D8.5)
    let len = t ? parseFloat(t.vis) || parseFloat(t.len) : 0;
    // a teljes szerszámhossz (befogóval) helyett ésszerű kinyúlás, ha nagyon hosszú
    if (!(len > 0)) len = Math.max(30, dia * 3);
    // másik H-val hívott hosszkorrekció (pl. T7 mellett H47): ennyivel van lejjebb vagy feljebb a szerszám, ha mindkét hossz meg van adva
    const lenOf = n => { const q = this.millTools().find(x => +x.t === n); return q ? parseFloat(q.len) || 0 : 0; }, Tn = +e.tool.slice(1), Lt = lenOf(Tn), dzOf = h => { const Lh = h && h !== Tn ? lenOf(h) : 0; return Lt > 0 && Lh > 0 ? Lh - Lt : 0; }, dz = dzOf(e.Hl), dz0 = e.Hp ? dzOf(e.Hp) : dz;
    return { dz, dz0, dia, len, shape: g && (!t || !t.shape || t.shape === 'flat') ? g.shape : (t && t.shape) || 'flat', param: g && !(t && t.param) ? g.param : t && t.param, tipDia: (t && parseFloat(t.tipDia)) || 0, name: (t && t.name) || e.toolName };
  }
  millTechLines(e, m, st) {
    const L = [];
    const mot = ['G0 gyorsjárat', 'G1', 'G2', 'G3'][e.motion] || '';
    const sub = e.subProg ? progLabel(e.subProg) + ' ' : '';
    L.push(`${sub}sor ${e.line + 1}${e.n != null ? '  N' + e.n : ''}  ${mot}  ${e.tool || ''}`);
    const tool = this.millTools().find(t => e.tool && +t.t === +e.tool.slice(1));
    const tn = (tool && tool.name) || e.toolName;
    if (tn) L.push(tn.slice(0, 34));
    const MT = this.isMT();
    if (m && MT) {
      const w = this.millWork(m, e.wcs, e); const xs = e.xs || (this.docs.L.res && this.docs.L.res.xScale) || 0.5;
      if (e.ch === 'R') L[0] = 'ALSÓ REVOLVER · ' + L[0];
      L.push(`${this.wcsLabel(e.wcs)}${e.sub ? ' (ellenorsó)' : ''} X${(w.x / xs).toFixed(3)}${xs !== 1 ? ' (Ø)' : ''} Y${w.y.toFixed(3)} Z${w.z.toFixed(3)}`);
      L.push(`B${w.b.toFixed(2)} C${w.c.toFixed(2)}  ${e.millMode ? 'marás' : 'esztergálás'}${e.polar ? ' · G12.1 polár' : ''}`);
    } else if (m) {
      const w = this.millWork(m, e.wcs, e);
      L.push(`${this.wcsLabel(e.wcs)} X${w.x.toFixed(3)} Y${w.y.toFixed(3)} Z${w.z.toFixed(3)}`);
      if (Math.abs(m.a) > 1e-6 || Math.abs(m.c) > 1e-6 || Math.abs(w.a) > 1e-6 || Math.abs(w.c) > 1e-6) L.push(`A${w.a.toFixed(3)} C${w.c.toFixed(3)}   (gép A${m.a.toFixed(2)} C${m.c.toFixed(2)})`);
    }
    let n = e.S || 0;
    if (MT && !e.millMode && e.S && m) {
      // esztergálás: a munkadarab átmérőjén
      const D = 2 * Math.abs(this.millWork(m, e.wcs, e).x);
      if (e.css) { n = D > 0.5 ? e.S * 1000 / (Math.PI * D) : 0; if (e.maxS > 0) n = Math.min(n, e.maxS); L.push(`G96 Vc ${e.S} m/p → n ${Math.round(n)} 1/p (Ø${D.toFixed(2)})${e.maxS > 0 && n >= e.maxS ? ' – G50 korlát' : ''}`); }
      else L.push(`G97 n ${e.S} 1/p → Vc ${(Math.PI * D * e.S / 1000).toFixed(0)} m/p (Ø${D.toFixed(2)})`);
    } else if (e.S) {
      const d = tool && parseFloat(tool.dia);
      L.push(`S${e.S}${d ? `  Vc ${(Math.PI * d * e.S / 1000).toFixed(0)} m/p (Ø${d})` : ''}`);
    }
    if (e.F) L.push(e.feedMode === 95 ? `F${e.F} mm/ford → ${Math.round(e.F * n)} mm/p` : `F${e.F} mm/p`);
    const ti = this.toolInfo(e);
    if (ti) {
      // körinterpolációval készülő furat / csap átmérője (sugárkorrekció nélkül számolva)
      const arc = e.segs.find(s => s.type === 'arc' && Math.abs(s.arc.sweep) > Math.PI * 1.5);
      if (arc) L.push(`Kör: pálya Ø${(2 * arc.arc.rad).toFixed(3)} → furat Ø${(2 * arc.arc.rad + ti.dia).toFixed(3)} / csap Ø${Math.max(0, 2 * arc.arc.rad - ti.dia).toFixed(3)}`);
      const tl = tipLength(ti);
      if (tl > 0.001 && m) { const w = this.millWork(m, e.wcs, e); const z = w.z + toolBase(ti); L.push(`Csúcs Z${z.toFixed(3)} → teljes Ø${ti.dia} Z${(z + tl).toFixed(3)} (+${tl.toFixed(3)})`); }
    }
    if (e.alarm) L.push(`RIASZTÁS #3000=${e.alarm.code} ${e.alarm.msg || ''}`);
    if (e.warn) L.push('⚠ ' + e.warn);
    if (st && st.segIdx >= 0 && e.segs[st.segIdx] && e.segs[st.segIdx].co) { const g = e.segs[st.segIdx].cc; L.push(g === 40 ? 'G40 leállás' : `G${g}${e.dn != null ? ' D' + e.dn : ''} R${+(this.compRad(e) || 0).toFixed(3)}: a szerszám az eltolt pályán`); }
    return L;
  }
  millMeasureLines(pts, mode) {
    if (!pts.length) return [];
    const fr = { part: 'munkadarab', mach: 'gép', prog: 'program' }[this.settings.view.millFrame || 'part'];
    const a = pts[0].w;
    if (mode === 'zero' || pts.length === 1) {
      const L = [`Pont (${pts[0].label}) · ${fr} koord.`, `X${a[0].toFixed(3)}  Y${a[1].toFixed(3)}  Z${a[2].toFixed(3)}`];
      if (this.isMT()) L.push(`Átmérő (a forgástengelytől): Ø${(2 * Math.hypot(a[0], a[1])).toFixed(3)}`);
      if (mode === 'zero') { L.push(`Távolság a nullponttól: ${Math.hypot(...a).toFixed(3)}`); L.push(`Sugár (XY): ${Math.hypot(a[0], a[1]).toFixed(3)}  szög: ${(Math.atan2(a[1], a[0]) * 180 / Math.PI).toFixed(2)}°`); }
      else L.push('Jelöld ki a második pontot…');
      return L;
    }
    const b = pts[1].w; const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    if (this.isMT()) return [`Távolság: ${Math.hypot(...d).toFixed(3)} mm`, `ΔX ${d[0].toFixed(3)} (Ø ${(2 * d[0]).toFixed(3)})  ΔY ${d[1].toFixed(3)}  ΔZ ${d[2].toFixed(3)}`, `Átmérők: Ø${(2 * Math.hypot(a[0], a[1])).toFixed(3)} → Ø${(2 * Math.hypot(b[0], b[1])).toFixed(3)}`];
    return [`Távolság: ${Math.hypot(...d).toFixed(3)} mm`, `ΔX ${d[0].toFixed(3)}  ΔY ${d[1].toFixed(3)}  ΔZ ${d[2].toFixed(3)}`, `Vízszintes (XY): ${Math.hypot(d[0], d[1]).toFixed(3)}`];
  }
  reportMillMeasure() { this.shell.hideToast && this.shell.hideToast(); }   // az eredmény a rajzon, a pontnál látszik
  setMillCursor(w, planar) { $('#stCursor').textContent = planar ? (this.isMT() ? `X Ø${(2 * w[0]).toFixed(2)} Y${w[1].toFixed(2)} Z${w[2].toFixed(2)}` : `X${w[0].toFixed(2)} Y${w[1].toFixed(2)} Z${w[2].toFixed(2)}`) : ''; }

  measureLines(pts, mode) {
    if (!pts.length) return [];
    const a = pts[0];
    if (mode === 'zero' || pts.length === 1) {
      const lines = [`${this.lone() ? 'Pont' : a.side === 'L' ? 'BAL pont' : 'JOBB pont'} (${a.label})`, `X Ø${(2 * a.r).toFixed(3)}  (sugár ${a.r.toFixed(3)})`, `Z ${a.z.toFixed(3)}`];
      if (mode === 'zero') lines.push(`Távolság G54-től: ${Math.hypot(a.r, a.z).toFixed(3)}`);
      else lines.push('Jelöld ki a második pontot…');
      return lines;
    }
    const b = pts[1];
    const dz = b.z - a.z, dr = b.r - a.r;
    const same = a.side === b.side;
    const dist = same ? Math.hypot(dr, dz) : Math.hypot(b.wx - a.wx, b.wy - a.wy);
    const ang = Math.atan2(Math.abs(dz), Math.abs(same ? dr : b.wx - a.wx)) * 180 / Math.PI;
    const l = [`Távolság: ${dist.toFixed(3)} mm`, same ? `ΔX Ø${(2 * dr).toFixed(3)}  (sugár ${dr.toFixed(3)})` : 'Két oldal között (képernyő szerint)', `ΔZ ${dz.toFixed(3)}`, `Szög a vízszinteshez: ${ang.toFixed(2)}°`];
    return l;
  }
  reportMeasure() { this.shell.hideToast && this.shell.hideToast(); }

  // ---------- Könyvtár ----------
  async browseLibrary() {
    const m = this.machine();
    const lists = {};
    const mill = this.isMill();
    for (const s of this.activeSides()) lists[s] = await this.platform.listLibrary(m.id, this.libSide(s)).catch(() => []);
    const body = `<p class="hint">Adatmappa: <b>${esc(this.platform.dataFolderLabel())}</b><br>Mappák: ${mill ? esc(m.name) + '/programok' : esc(m.name) + '/bal és ' + esc(m.name) + '/jobb'}</p>` +
      this.activeSides().map(s => `<h4>${mill ? 'Programok (' + esc(m.name) + '/programok)' : (this.isSingle() ? 'Programok' : SIDE_HU[s] + ' revolver') + ' (' + esc(m.name) + (this.lone() ? '' : s === 'L' ? '/bal' : '/jobb') + ')'}</h4><div class="filelist">${lists[s].length ? lists[s].map((f, i) => `<button type="button" data-side="${s}" data-i="${i}">${esc(f.name)}</button>`).join('') : '<span class="hint">(üres)</span>'}</div>`).join('');
    const dlg = this.dialog({ title: 'CNC-Editor könyvtár', body, buttons: [['Adatmappa…', 'folder'], ['Bezár', null]], onClose: (v) => { if (v === 'folder') this.chooseFolder(); } });
    dlg.querySelectorAll('.filelist button').forEach(b => b.onclick = async () => {
      const s = b.dataset.side, f = lists[s][+b.dataset.i];
      dlg.close();
      try {
        if (this.docs[s].dirty && !(await this.confirm('Nem mentett változás', 'Eldobod a változásokat?'))) return;
        this.loadDoc(s, f.name, await this.platform.readRef(f.ref), f.ref);
      } catch (e) { this.alert('Hiba', esc(e.message)); }
    });
  }
  async chooseFolder() {
    try {
      const l = await this.platform.chooseDataFolder();
      if (l) {
        // ha ott már van beállítás, azt töltjük be
        const s = await this.platform.loadSettings().catch(() => null);
        if (s) { this.settings = mergeSettings(defaultSettings(), s); this.theme = applyThemeCss(this.settings); this.fillMachineSel(); this.applyLayout(); this.docs.L.editor.refresh(); this.docs.R.editor.refresh(); }
        else await this.saveSettings();
        this.status(s ? 'Beállítások betöltve innen: ' + l : 'Adatmappa: ' + l);
        return !!s;
      }
    } catch (e) { this.alert('Adatmappa', esc(e.message)); }
  }


  // ---------- Beállítások ----------
  async saveSettings() { if (this.wiped) return; try { await this.platform.saveSettings(this.settings); } catch (e) { console.warn(e); } }
  openSettings() {
    const S = this.settings; const m = this.machine();
    const th = resolveTheme(S);
    const opt = (v, cur, label) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(label)}</option>`;
    const colorInputs = Object.entries(COLOR_GROUPS).map(([g, keys]) => `<h4>${g}</h4><div class="colors">${keys.map(k =>
      `<label class="${S.colors[k] ? 'custom' : ''}"><input type="color" data-color="${k}" value="${toHex(th.colors[k])}"><span>${esc(COLOR_LABELS[k] || k)}</span></label>`).join('')}</div>`).join('');
    const body = `
      <div class="tabs">
        <button type="button" data-tab="gep" class="on">Gép</button>
        <button type="button" data-tab="megj">Megjelenés</button>
        <button type="button" data-tab="szin">Színek</button>
        <button type="button" data-tab="mappa">Adatmappa</button>
      </div>
      <div class="tabpage on" data-page="gep">
        <label class="row">Gép <span style="display:flex;gap:4px"><select name="machine">${S.machines.filter(x => !x.project || x === m).map(x => opt(x.id, m.id, x.project ? `Projekt: ${x.name}` : x.name)).join('')}</select><button type="button" id="mAdd">Új</button><button type="button" id="mDel">Töröl</button></span></label>
        <label class="row">Gép neve (mappanév is)<input type="text" name="mName" value="${esc(m.name)}"></label>
        <label class="row">Gép típusa <select name="mType">${opt('lathe', this.modeOf(m), 'Eszterga (1 vagy 2 revolver)')}${opt('mill', this.modeOf(m), 'Marógép / megmunkálóközpont (5 tengely, A/C)')}${opt('mt', this.modeOf(m), 'Esztergamaró (X Y Z, B fej, C orsó)')}</select></label>
        ${m.type === 'mill' ? this.millSettingsHtml(m, opt) : `
        <label class="row">Revolverek <select name="mSides">${(() => { const cur = m.sides === 'dual' ? 'dual' : m.turrets === 2 ? 'd' + m.sides : 'S' + m.sides; return opt('S' + (m.sides === 'R' && m.turrets !== 2 ? 'R' : 'L'), cur, 'Egy revolver (sima eszterga)') + opt('dual', cur, 'Két revolver (bal + jobb)') + opt('dL', cur, 'Két revolverből csak a bal') + opt('dR', cur, 'Két revolverből csak a jobb'); })()}</select></label>
        <label class="row">Nézet <select name="mOrient">${opt('h', this.homeView(), 'Vízszintes: Z jobbra, X felfelé')}${opt('v', this.homeView(), 'Függőleges: X oldalra, Z felfelé')}</select></label>
        <h4>Referenciapontok (G28) – munkadarab koordinátában</h4>
        <div class="xz"><span>Bal X Ø</span><input type="number" step="0.001" name="refLx" value="${m.refL ? m.refL.x : ''}"><span>Z</span><input type="number" step="0.001" name="refLz" value="${m.refL ? m.refL.z : ''}"></div>
        <div class="xz" style="margin-top:4px"><span>Jobb X Ø</span><input type="number" step="0.001" name="refRx" value="${m.refR ? m.refR.x : ''}"><span>Z</span><input type="number" step="0.001" name="refRz" value="${m.refR ? m.refR.z : ''}"></div>
        <h4>Szimuláció</h4>
        <label class="row">Gyorsjárat (mm/perc)<input type="number" name="rapid" value="${m.rapid}"></label>
        <label class="row">Szerszámcsere ideje (s)<input type="number" step="0.1" name="toolChange" value="${m.toolChange}"></label>
        <label class="row">Szinkron M-kódok tartománya<span class="xz"><span>M</span><input type="number" name="syncMin" value="${m.syncMin}"><span>– M</span><input type="number" name="syncMax" value="${m.syncMax}"></span></label>
        <label class="row">G2/G3 irány felcserélése – bal<input type="checkbox" name="arcFlipL" ${m.arcFlipL ? 'checked' : ''}></label>
        <label class="row">G2/G3 irány felcserélése – jobb<input type="checkbox" name="arcFlipR" ${m.arcFlipR ? 'checked' : ''}></label>`}
      </div>
      <div class="tabpage" data-page="megj">
        <label class="row">Téma <select name="theme">${[...THEME_GROUPS.flatMap(g => g[1]), ...Object.keys(S.userThemes || {})].map(k => opt(k, S.theme, (THEMES[k] || S.userThemes[k]).name)).join('')}</select></label>
        <label class="row">Kódszínezés <select name="lineMode">${opt('', S.lineMode || '', 'A téma szerint')}${opt('motion', S.lineMode || '', 'Teljes sor a mozgás színével')}${opt('token', S.lineMode || '', 'Kódonként (Notepad++)')}</select></label>
        <label class="row">Betűtípus (CSS) <input type="text" name="font" value="${esc(S.font || '')}" placeholder="${esc(THEMES[S.theme]?.font || '')}"></label>
        <label class="row">Betűméret a szerkesztőben (px) <input type="number" name="fontSize" min="7" max="32" value="${S.fontSize}"></label>
        <label class="row">Egér a rajzokon <select name="mouse">${MOUSE.map(([v, n]) => opt(v, S.view.mouse || '', n)).join('')}</select></label>
        <label class="row">A megmunkált darab rajza <select name="simDetail">${opt(0, S.sim.detail ?? 1, 'Gyors (gyengébb gépre)')}${opt(1, S.sim.detail ?? 1, 'Normál')}${opt(2, S.sim.detail ?? 1, 'Finom (részletes, lassabban számol)')}</select></label>
        <label class="row">Felület mérete (%) <input type="number" name="uiScale" min="60" max="150" step="5" value="${S.uiScale || 100}"></label>
        <p class="hint">A szerkesztő betűmérete gyorsan is állítható: Szerkesztés menü, Ctrl + / Ctrl −, vagy érintőképernyőn két ujjal csippentve a kódban.</p>
        <p class="hint">A szerkesztő és a szimuláció közti szélesség az elválasztó csík húzásával állítható, dupla kattintás visszaállítja.</p>
        <label class="row">Két revolver nézete <select name="layout">${opt('split', S.view.layout, 'Osztott (bal | jobb külön ablak)')}${opt('common', S.view.layout, 'Közös (tengely középen)')}${opt('fold', S.view.layout, 'Egy oldalra tükrözve (külön színnel)')}</select></label>
      </div>
      <div class="tabpage" data-page="szin">
        <p class="hint">A félkövér nevűek egyedileg beállított színek. A téma váltása megtartja az egyedi színeket.</p>
        <button type="button" id="colReset">Egyedi színek törlése (vissza a témára)</button>
        ${colorInputs}
      </div>
      <div class="tabpage" data-page="mappa">
        <p>Jelenlegi adatmappa:<br><b id="folderLbl">${esc(this.platform.dataFolderLabel())}</b></p>
        <p class="hint">A kiválasztott mappában létrejön a <b>CNC-Editor</b> mappa: benne a <b>chipline.json</b> (beállítások, referenciapontok, színek). A gépenkénti könyvtár (<b>&lt;gép&gt;/bal</b>, <b>&lt;gép&gt;/jobb</b>, marógépnél <b>&lt;gép&gt;/programok</b>) csak akkor jön létre, amikor először mentesz bele. Androidon válaszd a memóriakártyát.</p>
        <button type="button" id="folderBtn">Mappa kiválasztása…</button>
        <h4>Tiszta lap</h4>
        <p class="hint">Minden beállítás, gép, makró és szerszám alaphelyzetbe kerül, mint az első indításkor. A programfájljaid megmaradnak, és a mostani állapot visszatölthető.</p>
        <button type="button" id="resetBtn">Minden visszaállítása…</button> <button type="button" id="undoResetBtn" style="display:none">Előző állapot visszatöltése…</button>
      </div>`;
    const before = JSON.stringify(S);
    const dlg = this.dialog({
      title: 'Beállítások', body, buttons: [['Mégse', 'cancel'], ['Mentés', 'ok', true]],
      onClose: (v, form) => {
        if (v !== 'ok') { this.settings = JSON.parse(before); this.theme = applyThemeCss(this.settings); this.fillMachineSel(); this.applyLayout(); this.docs.L.editor.refresh(); this.docs.R.editor.refresh(); return; }
        this.readMachineForm(form); this.settings.view.mouse = form.elements.mouse.value;
        this.saveSettings();
        this.afterMachineChange();
      },
    });
    const form = dlg.querySelector('form');
    dlg.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
      dlg.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b));
      dlg.querySelectorAll('.tabpage').forEach(p => p.classList.toggle('on', p.dataset.page === b.dataset.tab));
    });
    const liveLook = () => {
      if (S.theme !== form.elements.theme.value) S.sys = false; S.theme = form.elements.theme.value; S.lineMode = form.elements.lineMode.value || null;
      S.font = form.elements.font.value.trim() || null; S.fontSize = parseInt(form.elements.fontSize.value, 10) || 14;
      S.uiScale = Math.min(150, Math.max(60, parseInt(form.elements.uiScale.value, 10) || 100));
      S.view.layout = form.elements.layout.value;
      this.theme = applyThemeCss(S); this.renderViews();
      const t = resolveTheme(S);
      dlg.querySelectorAll('[data-color]').forEach(inp => { inp.value = toHex(t.colors[inp.dataset.color]); });
    };
    form.elements.simDetail.onchange = e => { S.sim.detail = +e.target.value; };   // mentéskor az afterMachineChange újraszámol
    ['theme', 'lineMode', 'font', 'fontSize', 'uiScale', 'layout'].forEach(n => form.elements[n] && form.elements[n].addEventListener('change', liveLook));
    dlg.querySelectorAll('[data-color]').forEach(inp => inp.addEventListener('input', () => {
      S.colors[inp.dataset.color] = inp.value; inp.parentElement.classList.add('custom');
      this.theme = applyThemeCss(S); this.renderViews();
    }));
    dlg.querySelector('#colReset').onclick = () => { S.colors = {}; dlg.querySelectorAll('.colors label').forEach(l => l.classList.remove('custom')); liveLook(); };
    this.bindReset(dlg, () => { this.settings = JSON.parse(before); this.theme = applyThemeCss(this.settings); this.applyLayout(); });
    dlg.querySelector('#folderBtn').onclick = async () => { if (await this.chooseFolder()) return dlg.close('reopen');   // a mappából betöltött beállításokat ez az ablak már nem írhatja felül
      dlg.querySelector('#folderLbl').textContent = this.platform.dataFolderLabel(); };
    form.elements.mType.onchange = () => {
      this.readMachineForm(form, true);
      const nt = form.elements.mType.value;
      if (nt === 'mill' && m.type !== 'mill') { Object.assign(m, { ...defaultMillMachine(m.id), ...m, type: 'mill', sides: 'L', control: m.control || 'fanuc' }); }
      if (nt === 'mt') { Object.assign(m, { ...defaultMillTurnMachine(m.id), ...m, type: 'mill', sides: 'L', kinType: 'millturn', control: 'mazak' }); m.mt = { ...defaultMillTurnMachine(m.id).mt, ...(m.mt || {}) }; }
      if (nt === 'mill') m.kinType = 'mill';
      if (nt === 'lathe' && m.type === 'mill') { m.type = 'lathe'; m.sides = 'dual'; }
      // az üzemmód is a gép típusához igazodik
      if (this.modeOf(m) !== (this._settingsMode || this.modeOf(m))) { /* */ }
      dlg.close('reopen'); this.openSettings();
    };
    form.elements.machine.onchange = () => {
      this.readMachineForm(form, true);
      S.machine = form.elements.machine.value; dlg.close('reopen'); this.fillMachineSel(); this.openSettings();
    };
    dlg.querySelector('#mAdd').onclick = async () => {
      const name = await this.prompt('Új gép', 'A gép neve (ez lesz a mappa neve is):', '');
      if (!name) return;
      this.readMachineForm(form, true);
      const id = name.trim().replace(/[\\/:*?"<>|]/g, '_');
      if (S.machines.some(x => x.id === id)) return this.alert('Új gép', 'Ilyen nevű gép már van.');
      const t = form.elements.mType.value;
      S.machines.push(t === 'mt' ? defaultMillTurnMachine(id) : t === 'mill' ? defaultMillMachine(id) : defaultMachine(id)); S.machine = id;
      dlg.close('reopen'); this.fillMachineSel(); this.openSettings();
    };
    dlg.querySelector('#mDel').onclick = async () => {
      if (S.machines.filter(x => !x.project).length < (m.project ? 1 : 2)) return;
      if (!(await this.confirm('Gép törlése', `Törlöd a(z) ${esc(m.name)} gép beállításait? (A programfájlok megmaradnak.)`))) return;
      S.machines = S.machines.filter(x => x.id !== m.id); S.machine = (S.machines.find(x => !x.project) || S.machines[0]).id;
      dlg.close('reopen'); this.fillMachineSel(); this.openSettings();
    };
  }
  millSettingsHtml(m, opt) {
    if (m.kinType === 'millturn') return this.mtSettingsHtml(m, opt);
    const r1 = m.ref1 || {}, r2 = m.ref2 || {}, k = m.kin || {};
    const xyz = (pre, r) => ['x', 'y', 'z', 'a', 'c'].map(a => `<span>${a.toUpperCase()}</span><input type="number" step="0.001" name="${pre}${a}" value="${r[a] ?? 0}">`).join('');
    return `
        <label class="row">Vezérlés <select name="mControl">${opt('fanuc', m.control, 'Fanuc (pl. 31i)')}${opt('mazak', m.control, 'Mazak EIA')}</select></label>
        <h4>Referenciapontok – gépkoordinátában</h4>
        <div class="xyz"><b>G28</b>${xyz('r1', r1)}</div>
        <div class="xyz"><b>G30 P2</b>${xyz('r2', r2)}</div>
        <h4>Munkadarab nézet (A/C visszaforgatás)</h4>
        <p class="hint">A munkadarab nézet a G54 nullpontot veszi a C tengely közepének. Az A tengely forgáspontja a G54 nullponthoz (ha a program nem használ G54-et: az első használt nullponthoz) képest, gép Y, Z eltolás. Osztófejnél: ha a nullpont a rúd közepén van, 0; ha a forgástengely a Z0 fölött van, annyi, amennyivel feljebb – ha a gép paramétereiből tudod, írd be, akkor a G55/G56 (döntött) furatok is a helyükre kerülnek. Fanucon a 19701 (Y) és a 19702 (Z) paraméter, gépkoordinátában.</p>
        <label class="row">A forgáspont megadása <select name="kAbs">${opt('', k.pivotAbs ? '1' : '', 'A nullponthoz képest')}${opt('1', k.pivotAbs ? '1' : '', 'Gépkoordinátában (minden G54-hez jó)')}</select></label>
        <div class="xz"><span>A forgáspont Y</span><input type="number" step="0.001" name="kPy" value="${k.pivotY ?? 0}"><span>Z</span><input type="number" step="0.001" name="kPz" value="${k.pivotZ ?? 0}"></div>
        <label class="row">A forgásirány megfordítása<input type="checkbox" name="kAs" ${k.aSign === -1 ? 'checked' : ''}></label>
        <label class="row">C forgásirány megfordítása<input type="checkbox" name="kCs" ${k.cSign === -1 ? 'checked' : ''}></label>
        <h4>Szerszámtábla változói</h4>
        <label class="row">Hossz: #alap + T<input type="number" name="tLen" value="${m.toolLenBase ?? 11000}"></label>
        <label class="row">Átmérő: #alap + T<input type="number" name="tDia" value="${m.toolDiaBase ?? 13000}"></label>
        <label class="row">Aktuális szerszám száma (#, 0 = nincs)<input type="number" name="tCur" value="${m.curToolVar ?? 0}"></label>
        <h4>Szimuláció</h4>
        <label class="row">Gyorsjárat (mm/perc)<input type="number" name="rapid" value="${m.rapid}"></label>
        <label class="row">Forgó tengely gyorsjárat (fok/perc)<input type="number" name="rapidRot" value="${m.rapidRot ?? 10000}"></label>
        <label class="row">Szerszámcsere ideje (s)<input type="number" step="0.1" name="toolChange" value="${m.toolChange}"></label>
        <label class="row">Álló főorsó M-kódjai (egyélű szerszámhoz)<input type="text" name="stopM" value="${esc(m.stopM ?? STOP_M)}"></label>`;
  }
  mtSettingsHtml(m, opt) {
    const r1 = m.ref1 || {}, r2 = m.ref2 || {}, t = { ...defaultMillTurnMachine(m.id).mt, ...(m.mt || {}) };
    const xyz = (pre, r) => ['x', 'y', 'z', 'b', 'c'].map(a => `<span>${a === 'x' ? 'X Ø' : a.toUpperCase()}</span><input type="number" step="0.001" name="${pre}${a}" value="${r[a] ?? 0}">`).join('');
    const ck = (n, v) => `<input type="checkbox" name="${n}" ${v ? 'checked' : ''}>`;
    return `
        <p class="hint">Esztergamaró központ: X (átmérőben) Y Z, B – marófej döntés, C – főorsó. EIA/ISO programokhoz (Mazatrol nem).</p>
        <label class="row">Vezérlés <select name="mControl">${opt('mazak', m.control, 'Mazak EIA')}${opt('fanuc', m.control, 'Fanuc')}</select></label>
        <label class="row">Kivitel <select name="mtOr">${opt('h', t.orient || 'h', 'Vízszintes (Z vízszintes; fő-/ellenorsó, alsó revolver)')}${opt('v', t.orient || 'h', 'Függőleges (Z felfelé, X jobbra, Y befelé; forgóasztal)')}</select></label>
        <h4>Referenciapontok – gépkoordinátában</h4>
        <div class="xyz"><b>G28</b>${xyz('r1', r1)}</div>
        <div class="xyz"><b>G30 P2</b>${xyz('r2', r2)}</div>
        <h4>Kódok és tengelyek</h4>
        <label class="row">X átmérőben programozva (G10.9 X1 / X0 a programban átállítja)${ck('mtXd', t.xDiam)}</label>
        <label class="row">Marómód BE – M (vesszővel)<input type="text" name="mtOn" value="${esc(String(t.millOn))}"></label>
        <label class="row">Esztergamód – M (vesszővel)<input type="text" name="mtOff" value="${esc(String(t.millOff))}"></label>
        <label class="row">Főorsó / ellenorsó kiválasztása<span class="xz"><span>M</span><input type="number" name="mtSp1" value="${t.spMain}"><span>M</span><input type="number" name="mtSp2" value="${t.spSub}"></span></label>
        <label class="row">B0 helyzetben a szerszám <select name="mtB0">${opt('z', t.b0, 'Z irányú (vízszintes, a főorsó felé)')}${opt('x', t.b0, 'X irányú (függőleges, felülről)')}</select></label>
        <label class="row">W = ellenorsó tengely (nem növekményes Z)${ck('mtW', t.wSub !== false)}</label>
        <label class="row">Szinkron M-kódok (G109 L1 ↔ L2)<span class="xz"><span>M</span><input type="number" name="mtSyMin" value="${t.syncMin}"><span>– M</span><input type="number" name="mtSyMax" value="${t.syncMax}"></span></label>
        <h4>G53 nullpont (szerszámcsere-hely) a G54-hez képest</h4>
        <p class="hint">Ha a program nem adja meg a nullpont-eltolást, a G53 X0 Y0 Z0 ide kerül (munkadarab-koordinátában). Csak a rajzot befolyásolja.</p>
        <div class="xz"><span>Felső X Ø</span><input type="number" step="0.1" name="mtHx" value="${t.home?.x ?? 500}"><span>Z</span><input type="number" step="0.1" name="mtHz" value="${t.home?.z ?? 400}"></div>
        <div class="xz" style="margin-top:4px"><span>Alsó X Ø</span><input type="number" step="0.1" name="mtH2x" value="${t.home2?.x ?? 400}"><span>Z</span><input type="number" step="0.1" name="mtH2z" value="${t.home2?.z ?? 600}"></div>
        <label class="row">B forgásirány megfordítása${ck('mtBs', t.bSign === -1)}</label>
        <label class="row">C forgásirány megfordítása${ck('mtCs', t.cSign === -1)}</label>
        <label class="row">G2/G3 felcserélése esztergáláskor (G18)${ck('mtArc', t.arcFlip)}</label>
        <label class="row">Fordulatkorlát G50 nélkül (1/perc, 0 = nincs)<input type="number" name="mtMaxS" value="${t.maxS || 0}"></label>
        <h4>Ellenorsó (2. oldal)</h4>
        <p class="hint">Melyik koordinátarendszer(ek) tartoznak az ellenorsóhoz (pl. <b>G55</b> vagy <b>G54.1P2</b>, vesszővel). Ezek pályája a munkadarab nézetben tükrözve (Z), a darab hosszával eltolva kerül a helyére.</p>
        <label class="row">Ellenorsó koordinátarendszerei<input type="text" name="mtSub" value="${esc(Array.isArray(t.subWcs) ? t.subWcs.join(', ') : t.subWcs || '')}" placeholder="pl. G55"></label>
        <label class="row">Kész darab hossza (mm, 0 = a leszúrásból)<input type="number" step="0.01" name="mtSubLen" value="${t.subLen || 0}"></label>
        <h4>Szerszámtábla változói</h4>
        <label class="row">Hossz: #alap + T<input type="number" name="tLen" value="${m.toolLenBase ?? 60000}"></label>
        <label class="row">Átmérő: #alap + T<input type="number" name="tDia" value="${m.toolDiaBase ?? 61000}"></label>
        <label class="row">Aktuális szerszám száma (#, 0 = nincs)<input type="number" name="tCur" value="${m.curToolVar ?? 0}"></label>
        <h4>Szimuláció</h4>
        <label class="row">Gyorsjárat (mm/perc)<input type="number" name="rapid" value="${m.rapid}"></label>
        <label class="row">Forgó tengely gyorsjárat (fok/perc)<input type="number" name="rapidRot" value="${m.rapidRot ?? 20000}"></label>
        <label class="row">Szerszámcsere ideje (s)<input type="number" step="0.1" name="toolChange" value="${m.toolChange}"></label>
        <label class="row">Álló főorsó M-kódjai (egyélű szerszámhoz)<input type="text" name="stopM" value="${esc(m.stopM ?? STOP_M)}"></label>`;
  }
  readMachineForm(form, keepOpen) {
    const m = this.machine(); const E = form.elements;
    m.name = E.mName.value.trim() || m.name;
    if (m.type === 'mill' && m.kinType === 'millturn') {
      const num = (n, d = 0) => { const v = parseFloat(E[n]?.value); return isFinite(v) ? v : d; };
      if (E.mControl) m.control = E.mControl.value;
      m.ref1 = {}; m.ref2 = {}; for (const a of ['x', 'y', 'z', 'b', 'c']) { m.ref1[a] = num('r1' + a); m.ref2[a] = num('r2' + a); }
      m.ref1.a = 0; m.ref2.a = 0;
      m.mt = {
        ...(m.mt || {}),
        xDiam: !!E.mtXd?.checked, millOn: E.mtOn?.value || '200, 300', millOff: E.mtOff?.value || '202, 302', b0: E.mtB0?.value || 'z',
        spMain: num('mtSp1', 901), spSub: num('mtSp2', 902), wSub: !!E.mtW?.checked, syncMin: num('mtSyMin', 950), syncMax: num('mtSyMax', 999),
        orient: E.mtOr?.value || 'h',
        home: { x: num('mtHx', 500), y: 0, z: num('mtHz', 400) }, home2: { x: num('mtH2x', 400), y: 0, z: num('mtH2z', 600) }, ver: 2,
        bSign: E.mtBs?.checked ? -1 : 1, cSign: E.mtCs?.checked ? -1 : 1, arcFlip: !!E.mtArc?.checked, maxS: num('mtMaxS', 0),
        subWcs: (E.mtSub?.value || '').trim(), subLen: num('mtSubLen', 0),
      };
      m.toolLenBase = num('tLen', 60000); m.toolDiaBase = num('tDia', 61000); m.curToolVar = num('tCur', 0); m.stopM = E.stopM.value.trim();
      m.rapid = num('rapid', 30000); m.rapidRot = num('rapidRot', 20000); m.toolChange = num('toolChange', 3);
      m.sides = 'L';
      return;
    }
    if (m.type === 'mill') {
      const num = (n, d = 0) => { const v = parseFloat(E[n]?.value); return isFinite(v) ? v : d; };
      if (E.mControl) m.control = E.mControl.value;
      m.ref1 = {}; m.ref2 = {}; for (const a of ['x', 'y', 'z', 'a', 'c']) { m.ref1[a] = num('r1' + a); m.ref2[a] = num('r2' + a); }
      m.kin = { pivotY: num('kPy'), pivotZ: num('kPz'), ...(E.kAbs?.value ? { pivotAbs: true } : {}), aSign: E.kAs?.checked ? -1 : 1, cSign: E.kCs?.checked ? -1 : 1 };
      m.toolLenBase = num('tLen', 11000); m.toolDiaBase = num('tDia', 13000); m.curToolVar = num('tCur', 0); m.stopM = E.stopM.value.trim();
      m.rapid = num('rapid', 30000); m.rapidRot = num('rapidRot', 10000); m.toolChange = num('toolChange', 4);
      m.sides = 'L';
      return;
    }
    { const v = E.mSides.value; m.sides = v === 'dual' ? 'dual' : v.slice(1); m.turrets = v[0] === 'S' ? 1 : 2; }
    if (E.mOrient && E.mOrient.value !== this.homeView()) { m.homeView = E.mOrient.value; delete m.viewTilt; m.viewRot = 0; if (m.sides === 'dual') { m.orient = 'v'; if (m.homeView === 'h') m.viewRot = this.dualHorizRot(); } else m.orient = m.homeView; }
    const ref = (x, z) => { const a = parseFloat(E[x].value), b = parseFloat(E[z].value); return isFinite(a) && isFinite(b) ? { x: a, z: b } : null; };
    m.refL = ref('refLx', 'refLz'); m.refR = ref('refRx', 'refRz');
    m.rapid = parseFloat(E.rapid.value) || 20000; m.toolChange = parseFloat(E.toolChange.value) || 0;
    m.syncMin = parseInt(E.syncMin.value, 10) || 500; m.syncMax = parseInt(E.syncMax.value, 10) || 599;
    m.arcFlipL = E.arcFlipL.checked; m.arcFlipR = E.arcFlipR.checked;
  }

  themePicker() { this.shell.openColors(); }
  warningList() {
    const items = [];
    for (const s of this.activeSides()) {
      const d = this.docs[s]; if (!d.res) continue;
      for (const w of d.res.warnings) items.push({ s, line: w.line, msg: w.msg });
      for (const w of d.stockWarn || []) items.push({ s, line: w.line, msg: w.msg });
    }
    for (const w of this.timeline?.warnings || []) items.push({ s: w.lineL != null ? 'L' : 'R', line: w.lineL ?? w.lineR, msg: w.msg });
    return items;
  }
  about() {
    this.alert('Névjegy', `<div class="ab-head"><button type="button" class="ab-logo" id="aboutLogo" aria-label="LemonNC logó, megnyomva mozog">${[...document.querySelectorAll('#btnLogo .mark')].map(m => m.outerHTML).join('').replaceAll('lemon-clip', 'lemon-clip2')}</button><div><h3>LemonNC</h3><p><b>Verzió ${VERSION}</b> · platform: ${esc(this.platform.label())}</p></div></div>
      <p class="ab-five">${['Lapka', 'Eszterga', 'Maró', 'Orsó', 'Nullpont'].map(w => `<b><i>${w[0]}</i>${w.slice(1)}</b>`).join(' · ')}</p>
      <p class="ab-by"><img src="avatar.webp" width="56" height="56" alt=""><span>Készítő: <b>pbalee</b></span></p>
      <p>CNC program szerkesztő és szerszámpálya-szimulátor esztergákhoz (egy vagy két revolver, M5xx szinkron), 5 tengelyes marógépekhez (A/C, Fanuc és Mazak EIA) és esztergamaró központokhoz (X Y Z, B fej, C orsó; vízszintes és függőleges kivitel, alsó revolver, ellenorsó). Makró táblázat, szerszámtábla, sorkiértékelés, összehasonlítás.</p>
      <p class="hint">Leírás, letöltés: github.com/pbalee/chipline</p>
      <details><summary><b>⚠ Biztonsági figyelmeztetés</b></summary>${App.SAFETY_HTML}</details>
      <p class="hint"><b>Függetlenségi nyilatkozat:</b> Ez a szoftver független fejlesztésű termék. Nem áll kapcsolatban, nem áll partnerségben és nem áll jóváhagyási kapcsolatban a benne megnevezett CNC-vezérlő- és gépgyártókkal. A gyártónevek és védjegyek az adott jogtulajdonosok tulajdonát képezik; a programban csak a programformátum (pl. Fanuc, Mazak EIA) megjelölésére szerepelnek. A témák színvilága csak hangulatában idéz egyes vezérlőket és szerkesztőket.</p>
      <p class="hint">Licenc: MIT, Copyright (c) 2026-2027 pbalee. A program „ahogy van” (AS IS) kerül átadásra, mindennemű garancia nélkül – a részletek a LICENSE fájlban.</p>
      <p class="hint">Felhasznált nyílt forrású komponensek: CodeMirror 6 (MIT); Tauri (MIT / Apache 2.0) a Windows-, Electron (MIT; Chromium: BSD és mások) a Linux-, Capacitor (MIT) és AndroidX (Apache 2.0) az Android-változatban; PaddleOCR-modellek és Tesseract (Apache 2.0), ONNX Runtime (MIT) a fényképes beolvasáshoz; Open CASCADE Technology (LGPL 2.1) a STEP fájlokhoz; PDF.js (Apache 2.0); Barlow, Inter, JetBrains Mono, Caveat, Dancing Script, Great Vibes betűk (OFL 1.1); és ezek függőségei – <a href="#" id="aboutNotices">teljes licencjegyzék</a>.</p>`);
    setTimeout(() => { const l = document.getElementById('aboutLogo'); if (l) l.onclick = () => l.classList.toggle('run'); const a = document.getElementById('aboutNotices'); if (a) a.onclick = e => { e.preventDefault(); this.showNotices(); }; }, 0);
  }

  // ---------- Párbeszédablakok ----------
  dialog({ title, body, buttons = [['OK', 'ok', true]], onClose }) {
    const dlg = document.createElement('dialog');
    dlg.innerHTML = `<form method="dialog"><div class="dlg-head">${esc(title)}</div><div class="dlg-body">${body}</div>
      <div class="dlg-foot">${buttons.map(([l, v, p]) => `<button value="${v ?? 'cancel'}" class="${p ? 'primary' : ''}">${esc(l)}</button>`).join('')}</div></form>`;
    document.body.appendChild(dlg);
    const form = dlg.querySelector('form');
    // Enter egy szövegmezőben = a fő gomb (és nem az első, ami gyakran a „Mégse”)
    form.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || e.shiftKey || !(e.target instanceof HTMLInputElement) || /^(button|submit|checkbox|radio)$/.test(e.target.type)) return;
      const p = form.querySelector('.dlg-foot button.primary'); if (p) { e.preventDefault(); p.click(); }
    });
    dlg.addEventListener('close', () => {
      const v = dlg.returnValue;
      if (v !== 'reopen' && onClose) onClose(v === 'cancel' ? null : v, form);
      dlg.remove();
    });
    dlg.showModal();
    dragWindow(dlg, dlg.querySelector('.dlg-head'), title);
    return dlg;
  }
  alert(title, html) { return new Promise(r => this.dialog({ title, body: html, onClose: () => r() })); }
  confirm(title, html) { return new Promise(r => this.dialog({ title, body: `<p>${html}</p>`, buttons: [['Nem', null], ['Igen', 'ok', true]], onClose: v => r(v === 'ok') })); }
  promptArea(title, label) {
    return new Promise(r => {
      const d = this.dialog({ title, body: `<p>${esc(label)}</p><textarea name="v" rows="10" style="width:100%;font-family:var(--code-font)"></textarea>`, buttons: [['Mégse', null], ['OK', 'ok', true]], onClose: (v, f) => r(v === 'ok' ? f.elements.v.value : null) });
      setTimeout(() => d.querySelector('textarea').focus(), 50);
    });
  }
  prompt(title, label, val) {
    return new Promise(r => {
      const d = this.dialog({ title, body: `<label class="row">${esc(label)}<input type="text" name="v" value="${esc(val)}"></label>`, buttons: [['Mégse', null], ['OK', 'ok', true]], onClose: (v, f) => r(v === 'ok' ? f.elements.v.value : null) });
      setTimeout(() => d.querySelector('input').focus(), 50);
    });
  }
  status(t) { this.shell.toast(t); }
}

function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function toHex(c) {
  if (/^#[0-9a-f]{6}$/i.test(c)) return c;
  const ctx = document.createElement('canvas').getContext('2d'); ctx.fillStyle = c; return ctx.fillStyle;
}
// revolverek + nézet választó: sima (vízszintes) eszterga vagy két revolveres (függőleges) gép
// térbeli billentés: [függőleges, vízszintes tengely körül], a vízszintes (Z jobbra, X fel) képhez képest
const ISO_UP = [-20, -28];   // függőleges eszterga térbeli nézete
export const LATHE_TILT = { top: [0, -90], bottom: [0, 90], face: [-90, 0], chuck: [90, 0], back: [180, 0], iso: [-38, -26] };
// a darab rajzának részletessége: a számolás rácsa
const stockDetail = S => [{ div: 300, max: 150000 }, {}, { div: 1200, max: 2400000 }][S.sim.detail ?? 1] || {};
// sima eszterga: egy revolver, nem egy két revolveres gép egyik oldala
const isPlainLathe = m => m.type !== 'mill' && m.sides !== 'dual' && m.turrets !== 2;
function newPlainLathe(list) {
  const base = 'Vízszintes eszterga', used = n => list.some(x => x.id === n || x.name === n); let n = base, k = 2; while (used(n)) n = `${base} ${k++}`;
  return defaultMachine(n, 'L', 'h');
}

function mergeSettings(def, s) {
  const out = styleUpgrade({ ...def, ...s }, s);
  out.view = { ...def.view, ...(s.view || {}) }; if (!(s.look >= 2)) delete out.view.menubar;   // egyszer mindenkinél visszajön a menüsor
  out.sim = { ...def.sim, ...(s.sim || {}) };
  out.colors = { ...(s.colors || {}) }; out.userThemes = { ...(s.userThemes || {}) };
  out.machines = (s.machines && s.machines.length ? s.machines : def.machines).map(m => (m.type === 'mill' ? (m.kinType === 'millturn' ? { ...defaultMillTurnMachine(m.id), ...m, mt: { ...defaultMillTurnMachine(m.id).mt, ...(m.mt || {}) } } : { ...defaultMillMachine(m.id, m.control), ...m }) : { ...defaultMachine(m.id), ...m }));
  // 0.4.x esztergamaró beállítások frissítése (valós program alapján): B0 = Z irányú, M300/M302, G53 nullpont
  for (const m of out.machines) if (m.kinType === 'millturn' && !(m.mt && m.mt.ver >= 2)) {
    const t = m.mt || {};
    if (t.b0 === 'x') t.b0 = 'z';
    if (String(t.millOn) === '200') t.millOn = '200, 300';
    if (String(t.millOff) === '202') t.millOff = '202, 302';
    if (Array.isArray(t.subWcs)) t.subWcs = t.subWcs.join(', ');
    const r1 = m.ref1 || {}; if (r1.x === 500 && r1.z === 400) { m.ref1 = { x: 0, y: 0, z: 0, a: 0, b: 0, c: 0 }; m.ref2 = { ...m.ref1 }; }
    m.mt = { ...defaultMillTurnMachine(m.id).mt, ...t, ver: 2 };
  }
  // a korábbi, típusnévvel elnevezett gyári gépek semleges nevet kapnak (csak ha a felhasználó nem nevezte át)
  const RENAME = { 'Maró Mazak': 'Maró EIA' };
  for (const m of out.machines) {
    const nn = RENAME[m.id];
    if (!nn || m.name !== m.id || out.machines.some(x => x.id === nn)) continue;
    m.id = nn; m.name = nn;
    if (out.machine === Object.keys(RENAME).find(k => RENAME[k] === nn)) out.machine = nn;
    for (const k in (out.lastMachine || {})) if (RENAME[out.lastMachine[k]] === nn) out.lastMachine[k] = nn;
  }
  // korábbi hiba: a beállítások mentése a két revolveres gépet fekvőre állíthatta; egyszer visszaáll függőlegesre
  if (!s.dualUp) { for (const m of out.machines) if (m.type !== 'mill' && (m.sides === 'dual' || m.turrets === 2)) { delete m.homeView; delete m.viewTilt; m.viewRot = 0; m.orient = 'v'; } out.dualUp = true; }
  // régebbi beállításfájl: a vízszintes (egyrevolveres) eszterga a lista elejére; a kiválasztott gép nem változik
  if (!s.hLatheAdded) { const h = def.machines.find(m => m.type === 'lathe' && m.orient === 'h'); if (h && !out.machines.some(x => x.id === h.id)) out.machines.unshift(h); out.hLatheAdded = true; }
  // sima eszterga mindig legyen: ha közben átalakult két revolveressé vagy törlődött, egyszer visszakerül a lista elejére
  if (!s.plainLathe) { if (!out.machines.some(isPlainLathe)) out.machines.unshift(newPlainLathe(out.machines)); out.plainLathe = true; }
  // régebbi beállításfájl: a függőleges esztergamaró hozzáadása egyszer
  if (!s.mtvAdded) { for (const m of def.machines) if (m.kinType === 'millturn' && m.mt.orient === 'v' && !out.machines.some(x => x.id === m.id)) out.machines.push(m); out.mtvAdded = true; }
  // régebbi beállításfájl: az esztergamaró hozzáadása egyszer
  if (!s.mtAdded) { for (const m of def.machines) if (m.kinType === 'millturn' && !out.machines.some(x => x.id === m.id)) out.machines.push(m); out.mtAdded = true; }
  // régebbi beállításfájl: a két marógép hozzáadása egyszer
  if (!s.millAdded) { for (const m of def.machines) if (m.type === 'mill' && !out.machines.some(x => x.id === m.id)) out.machines.push(m); out.millAdded = true; }
  return out;
}

Object.assign(App.prototype, tabsMixin, toolingMixin, sheetMixin, diskMixin, projectMixin, resetMixin, modelMixin);
commaDecimals();
const app = new App();
window.cncApp = app;
app.init();
