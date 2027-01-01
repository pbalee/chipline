// A felület kerete: fejléc, menüsor, kereső, kártyák elrendezése, lejátszócsík, alsó panel,
// nézetkocka, helyi menük, színek, számológép, telefonos kezelés. A program logikája: app.js.
import { MOUSE } from './mouse.js';
import { stateAt, motionNow } from '../cnc/timeline.js';
import { techAt } from '../cnc/interp.js';
import { tilted } from '../cnc/findpivot.js';
import { describeStop } from '../cnc/stopcheck.js';
import { LatheTools, isTurning } from './lathetools.js';
import { STYLES, sysDark, themeFor, THEMES, THEME_GROUPS, COLOR_LABELS, COLOR_GROUPS, applyThemeCss, resolveTheme } from './themes.js';
import { VIEW_LABELS, MILL_PRESETS } from './millview.js';
import { fmt } from './simview.js';
import { toolSummary, fmtTime } from './toollist.js';
import { mountCutCalc } from './calc.js';
import { mountCalculator } from './calculator.js';
import { Keypad } from './keypad.js';
import { NumPad } from './numpad.js';
import { openGuide } from './guide.js';
import { openSearchPanel } from '@codemirror/search';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plain = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const icon = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const n3 = v => (Math.abs(v) < 5e-4 ? 0 : v).toFixed(3).replace('-', '−');
const num = v => String(+(+v).toFixed(4));
const shortT = t => t.replace(/^T(\d{1,2})(\d{2})$/, (_, a) => 'T' + a.padStart(2, '0'));
// a felület formája és a hozzá illő sötét / világos színvilág
const SPEEDS = [0.25, 0.5, 1, 2, 5, 10, 25, 50, 100];
const MODE_HU = { lathe: 'Eszterga', mill: 'Marógép', mt: 'Esztergamaró' };
const VIEWS = [['h', 'Vízszintes eszterga: Z jobbra, X fel'], ['v', 'Függőleges eszterga: Z fel, X oldalra'], ['face', 'Maró felülnézet: a homlok felől'], ['iso', 'Térben (3D)'], ['top', 'Felülről']];
import { recentFiles, openRecent, clearRecent } from './recent.js';
const clock = t => { t = Math.max(0, t); const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = (t % 60).toFixed(1).padStart(4, '0'); return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + s; };

// ki-be kapcsolható menüpontok: csúszókapcsolót kapnak, és a menü nyitva marad; a többi megjelölt pont választás, azokat pötty jelöli
const MENUS = ['Fájl', 'Szerkesztés', 'Nézet', 'Program', 'Eszközök', 'Súgó'];
const PROJ_D = 'program, alprogramok, szerszámok, nyersdarab';
const TOGGLES = /^(Szinkronkódok|Szerszámpálya elrejtése|Nyersdarab elrejtése|Áttetsző darab|Élek megjelenítése|Nullpontok elrejtése|Hátralévő pálya|Korrekciós pálya|Megmunkált darab testként|Kész kontúr|Segédrács$|A fájl helye|Megállás M0)/;
const SWITCHES = /^(Menüsor|Csak a (rajz|kód)$)/;   // ezek átrendezik a felületet, a menü bezárul
export class Shell {
  constructor(app) {
    this.app = app;
    this.touch = window.matchMedia('(pointer: coarse)').matches;
    this.lineTap = { side: null, line: -1 }; this.watchSystem();
  }
  get v() { return this.app.settings.view; }
  save() { this.app.saveSettings(); }
  get phone() { return document.body.classList.contains('phone'); }

  // ---------- Események ----------
  bind() {
    const A = this.app;
    this.keypad = new Keypad(A, $('#keypad')); if (this.touch) this.numpad = new NumPad();
    $('#btnLay').onclick = e => this.popup(e.currentTarget, this.phone ? this.layItems() : this.deskItems());
    $('#btnLay').oncontextmenu = e => { e.preventDefault(); const b = $('#btnLay'); this.closePopups(); this.popup(b, this.viewMenu()); };
    this.buildMenubar();
    $('#btnBurger').onclick = e => this.mainMenu(e.currentTarget);
    $('#btnSearch').onclick = () => this.palette();
    $('#btnLogo').onclick = e => this.logoMenu(e.currentTarget);
    this.bindTabs();
    $('#btnMachine').onclick = e => this.machineMenu(e.currentTarget);
    $('#btnSave').onclick = e => this.popup(e.currentTarget, this.saveItems());   // gépen és telefonon is a lista választ: program vagy projekt
    $('#btnUndo').onclick = () => A.editors[A.focusSide()].undo();
    $('#btnRedo').onclick = () => A.editors[A.focusSide()].redo();
    document.querySelectorAll('.tabsw button').forEach(b => b.onclick = () => { this.v.codeTab = b.dataset.tab; A.lastEdSide = b.dataset.tab; this.layout(); this.save(); });
    document.querySelectorAll('[data-more]').forEach(b => b.onclick = () => this.popup(b, this.progItems(b.dataset.more)));
    $('#btnPick').onclick = () => A.pe.togglePick();
    $('#btnEdit').onclick = () => A.setMode(A.mode === 'edit' ? 'info' : 'edit');
    $('#btnMeasure').onclick = e => {
      if (A.mode === 'measure' || A.mode === 'zero') return A.setMode('info');
      this.popup(e.currentTarget, [{ n: 'Két pont távolsága', run: () => A.setMode('measure') }, { n: 'Egy pont a nullponttól (G54)', run: () => A.setMode('zero') }]);
    };
    $('#btnFit').onclick = () => A.visibleViews().forEach(v => v.fit());
    $('#btnSplit').onclick = e => this.popup(e.currentTarget, this.sideItems());
    $('#btnTilt').onclick = e => this.popup(e.currentTarget, this.tiltItems());
    $('#btnCut').onclick = e => this.popup(e.currentTarget, this.app.isMill() ? this.app.mcut.items() : this.cutItems());
    $('#btnLabels').onclick = e => { if (this.v.hidePath) this.hidePath(false); this.popup(e.currentTarget, this.tipItems()); };
    $('#btnXray').onclick = () => this.xray();
    $('#btnPath').onclick = () => this.hidePath(false);
    $('#btnSync').onclick = () => { if (this.v.hidePath) { this.v.showSync = true; return this.hidePath(false); } this.flip('showSync'); };
    $('#btnRotL').onclick = () => this.roll(-90);
    $('#btnRotR').onclick = () => this.roll(90);
    // a fülek sávja a lejátszócsík tetejéhez igazodik, akkor is, ha az később nő meg (szerszámnév, elforgatás)
    new ResizeObserver(() => this.dockPos()).observe($('.transport'));
    $('#btnIso').onclick = () => this.setView(this.isFlat() ? 'iso' : 'home');
    $('#btnIso').oncontextmenu = e => { e.preventDefault(); this.closePopups(); this.popup($('#btnIso'), this.viewMenu()); };
    $('#btnSpeed').onclick = e => this.popup(e.currentTarget, this.speedItems(), { up: true });
    // alsó panel
    const T = [['block', 'Mondat'], ['tools', 'Szerszámok'], ['macro', 'Makrók'], ['ttab', 'Szerszámtábla'], ['sub', 'Alprogramok'], ['warn', 'Jelzések']];
    $('#dockTabs').innerHTML = T.map(([k, n]) => `<button type="button" data-k="${k}">${n}</button>`).join('') + `<span class="flex"></span><button type="button" class="ib" id="dockFold" aria-label="Panel összecsukása vagy kinyitása" title="Összecsukás / kinyitás">${icon('down')}</button>`;
    $('#dockTabs').querySelectorAll('[data-k]').forEach(b => b.onclick = () => (this.v.dock === b.dataset.k && this.dockOpen ? this.foldDock() : this.openDock(b.dataset.k)));
    $('#dockFold').onclick = () => (this.dockOpen ? this.foldDock() : this.openDock(this.v.dock || 'block'));
    // telefonon a panel fejléce: név és bezárás, lefelé húzva is záródik
    $('#dockClose').onclick = () => { this.dockMax = false; this.foldDock(); };
    $('#dockPop').onclick = () => { this.dockMax = false; this.v.dockFloat = !this.v.dockFloat; this.layout(); this.save(); }; $('#dockBig').onclick = () => { this.dockMax = !this.dockMax; this.layout(); };
    this.bindFloat();
    const H = $('#dockHead'), DK = $('#dock');
    H.addEventListener('pointerdown', e => {
      if (e.target.closest('button') || !this.phone || this.dockMax) return;
      const y0 = e.clientY; H.setPointerCapture(e.pointerId); let dy = 0;
      const mv = ev => { dy = Math.max(0, ev.clientY - y0); DK.style.transform = `translateY(${dy}px)`; };
      const up = () => { H.removeEventListener('pointermove', mv); DK.style.transform = ''; if (dy > 50) this.foldDock(); };
      H.addEventListener('pointermove', mv); H.addEventListener('pointerup', up, { once: true }); H.addEventListener('pointercancel', () => { dy = 0; up(); }, { once: true });
    });
    // számológép panel
    const P = $('#calcPanel');
    P.querySelectorAll('[data-calc]').forEach(b => b.onclick = () => this.openCalc(b.dataset.calc));
    P.querySelector('[data-close]').onclick = () => P.classList.add('hidden');
    this.draggable(P);
    // képernyőméret: telefon vagy asztali elrendezés
    const size = () => {
      const w = window.innerWidth, h = window.innerHeight, ph = w <= 820 || h <= 480, land = ph && w > h * 1.15;
      const c = document.body.classList, was = c.contains('phone') + '-' + c.contains('land');
      c.toggle('phone', ph); c.toggle('land', land);
      if (was !== ph + '-' + land && ph) this.dockUp = false;
      this.layout();
    };
    window.addEventListener('resize', size); size();
    // szerkesztő: helyi menü (gép), illetve saját billentyűzet (érintőképernyő)
    for (const s of ['L', 'R']) {
      const ed = A.editors[s];
      if (!this.touch) continue;
      ed.setInputMode('none');
      ed.view.dom.addEventListener('click', e => {
        if (e.target.closest('.cm-panels')) return;
        const pos = ed.view.posAtCoords({ x: e.clientX, y: e.clientY }); if (pos == null) return;
        const ln = ed.view.state.doc.lineAt(pos).number - 1, same = this.lineTap.side === s && this.lineTap.line === ln;
        this.lineTap = { side: s, line: ln };
        if (this.keypad.open) { this.keypad.ed = ed; return; }
        if (ed.inputMode === 'text') return;
        if (same) this.keypad.show(ed); else this.lineBar(s, ln);   // első érintés: műveletek a sorral; ugyanoda másodszor: írás
      });
      ed.view.contentDOM.addEventListener('blur', () => { if (ed.inputMode === 'text') ed.setInputMode('none'); });
    }
    document.addEventListener('pointerdown', e => { if (this.pop && !this.pop.contains(e.target) && !(this.popBtn && this.popBtn.contains(e.target))) this.closePopups(); }, true);
    this.updateMode(); this.updateSpeed();
  }
  draggable(P) {
    const head = P.querySelector('.mp-head'); head.classList.add('dragh');
    head.addEventListener('pointerdown', e => {
      if (e.target.closest('button') || this.phone) return;
      const r = P.getBoundingClientRect(), ox = e.clientX - r.left, oy = e.clientY - r.top;
      head.setPointerCapture(e.pointerId);
      const mv = ev => { P.style.left = Math.max(0, Math.min(innerWidth - 80, ev.clientX - ox)) + 'px'; P.style.top = Math.max(0, Math.min(innerHeight - 40, ev.clientY - oy)) + 'px'; P.style.right = 'auto'; if (P.classList.contains('side-panel')) { P.style.bottom = 'auto'; P.style.height = r.height + 'px'; } };
      const up = () => { head.removeEventListener('pointermove', mv); head.removeEventListener('pointerup', up); };
      head.addEventListener('pointermove', mv); head.addEventListener('pointerup', up);
    });
  }
  // kipattintott lenti panel: a fejlécénél húzható, a szélein méretezhető; a helyét megjegyzi
  get dockFloating() { return !this.phone && this.dockOpen && !!this.v.dockFloat; }
  bindFloat() {
    const D = $('#dock'), z = () => parseFloat(document.documentElement.style.zoom) || 1;
    const go = (e, f) => { e.preventDefault(); const t = e.currentTarget, r0 = { ...this.floatRect() }, x0 = e.clientX, y0 = e.clientY; t.setPointerCapture(e.pointerId); const mv = q => { this.v.dockRect = f(r0, (q.clientX - x0) / z(), (q.clientY - y0) / z()); this.placeDock(); }, up = () => { t.removeEventListener('pointermove', mv); this.save(); }; t.addEventListener('pointermove', mv); t.addEventListener('pointerup', up, { once: true }); t.addEventListener('pointercancel', up, { once: true }); };
    $('#dockHead').addEventListener('pointerdown', e => { if (!this.dockFloating || this.dockMax || e.button || e.target.closest('button')) return; go(e, (r, x, y) => ({ ...r, x: r.x + x, y: r.y + y })); });
    $('#dockHead').addEventListener('dblclick', e => { if (!this.phone && !e.target.closest('button')) $('#dockBig').click(); });
    for (const k of ['r', 'b', 'rb']) { const h = document.createElement('div'); h.className = 'dh dh-' + k; h.addEventListener('pointerdown', e => go(e, (r, x, y) => ({ ...r, w: r.w + (k[0] === 'r' ? x : 0), h: r.h + (k.includes('b') ? y : 0) }))); D.append(h); }
  }
  // az ablakban tartva, kisebb ablaknál összébb húzva
  floatRect() {
    const z = parseFloat(document.documentElement.style.zoom) || 1, W = innerWidth / z, H = innerHeight / z, q = this.v.dockRect || { w: Math.min(900, W * .6), h: Math.min(520, H * .6), x: W * .3, y: H * .22 }, w = Math.max(360, Math.min(W - 16, q.w)), h = Math.max(220, Math.min(H - 16, q.h));
    return { w, h, x: Math.max(8, Math.min(W - w - 8, q.x)), y: Math.max(8, Math.min(H - h - 8, q.y)) };
  }
  placeDock() {
    const s = $('#dock').style, on = this.dockFloating && !this.dockMax, r = on && this.floatRect(); for (const [k, v] of [['left', 'x'], ['top', 'y'], ['width', 'w'], ['height', 'h']]) s[k] = on ? Math.round(r[v]) + 'px' : '';
  }
  flip(k) { this.v[k] = this.v[k] === false || !this.v[k]; this.app.applyLayout(); this.renderLanes(); this.save(); }

  // ---------- Műveletek: a menüsor, a kereső és a helyi menük közös listája ----------
  // { m: menü, n: név, d: magyarázat, k: billentyű, run, on: be van-e kapcsolva, sep: elválasztás előtte }
  commands() {
    const A = this.app, v = this.v, side = A.focusSide(), sides = A.activeSides(), dual = sides.length === 2, mill = A.isMill(), mode = A.modeOf(A.machine());
    const a = x => () => A.action(x + side), L = [];
    const add = (m, n, run, o = {}) => L.push({ m, n, run, ...o });
    add('Fájl', 'Új program', a('new'), { k: 'Ctrl N', h: 'Program' });
    if (dual) { add('Fájl', 'Megnyitás a bal oldalra', () => A.action('openL')); add('Fájl', 'Megnyitás a jobb oldalra', () => A.action('openR')); } else add('Fájl', 'Megnyitás', a('open'), { k: 'Ctrl O' });
    add('Fájl', 'Legutóbbi fájlok', () => this.popup({ x: 8, y: 56 }, this.recentItems()), { sub: () => this.recentItems() });
    add('Fájl', 'Könyvtár', () => A.action('lib'), { d: 'a gép programjai az adatmappában' });
    const pj = A.projMain(A.docs[side]);   // projektből nyitott program
    if (pj) add('Fájl', 'Program kimentése külön fájlba', a('saveAs'), { k: 'Ctrl Shift S', sep: 1 }); else { add('Fájl', 'Program mentése', a('save'), { k: 'Ctrl Shift S', sep: 1, d: 'csak a programot, G-kódként' }); add('Fájl', 'Program mentése másként', a('saveAs')); } add('Fájl', 'Program mentése a gép könyvtárába', a('toLib'));
    add('Fájl', 'Újratöltés a lemezről', a('reload'), { sep: 1, d: 'ha a fájl közben megváltozott' }); add('Fájl', 'Szóljon, ha a fájl megváltozik', () => { A.settings.watchFiles = A.settings.watchFiles === false; A.saveSettings(); }, { on: A.settings.watchFiles !== false });
    add('Fájl', 'Projekt megnyitása', () => A.openProjectFile(), { sep: 1, h: 'Projekt: minden egy fájlban', d: 'kollégától kapott vagy saját projektfájl' }); add('Fájl', 'Projekt mentése', () => A.saveProject(), { k: 'Ctrl S', d: pj ? pj.name : (A.savedProj() || {}).name || PROJ_D }); if (pj || A.savedProj()) add('Fájl', 'Projekt mentése másként', () => A.saveProject(1)); add('Fájl', 'Főprogram behívása', () => A.addMainProgram(), { h: 'Főprogram behívása a mostani program fölé', d: 'a beállított program az alprogramja lesz' }); if (pj) add('Fájl', 'Termékek a projektben', () => A.productsDialog(), { h: 'Termékek: melyiknek mi a nyersdarabja és a szerszámozása', d: 'a kiválasztó makró váltja őket' });
    add('Fájl', 'Program beolvasása fényképről', () => A.action('ocr'), { g: 'Beolvasás', sep: 1, d: 'képernyőről vagy papírról' });
    add('Fájl', 'Programok szétválogatása egy fájlból', () => A.action('split'), { g: 'Beolvasás', d: 'a gépről egyben kimentett programok külön fájlokba' });
    add('Fájl', 'Példaprogram megnyitása', () => A.action('sample'), { g: 'Beolvasás' });
    add('Fájl', 'Beállítólap, szerszámlista nyomtatása', () => A.action('tools'));
    add('Fájl', 'Program bezárása', () => A.closeUnit(), { k: 'Ctrl W', sep: 1 }); add('Fájl', 'Minden program bezárása', () => A.closeAllPrograms(), { k: 'Ctrl Q' });
    if (A.platform.quit) add('Fájl', 'Kilépés', () => A.quit(), { sep: 1, ...(A.platform.kind === 'android' ? {} : { k: 'Alt F4' }) });

    add('Szerkesztés', 'Visszavonás', () => A.editors[side].undo(), { k: 'Ctrl Z' }); add('Szerkesztés', 'Újra', () => A.editors[side].redo(), { k: 'Ctrl Y' });
    add('Szerkesztés', 'Keresés és csere a kódban', () => { const ed = A.editors[side]; if (this.touch) ed.setInputMode('none'); openSearchPanel(ed.view); }, { k: 'Ctrl F', sep: 1 });
    add('Szerkesztés', 'Ugrás sorra vagy N számra', () => this.palette('N'), { k: 'Ctrl G' });
    add('Szerkesztés', 'Mondatszámok újraszámozása vagy törlése', a('renum'), { sep: 1, d: 'a GOTO és P/Q hivatkozásokat követi' });
    add('Szerkesztés', 'Pálya szerkesztése a rajzon', () => A.setMode(A.mode === 'edit' ? 'info' : 'edit'), { k: 'Ctrl E', d: 'vonalak húzása, törlése, letörés, lekerekítés' });
    add('Szerkesztés', 'Kontúr offsetje', () => A.action('pathOfs'), { d: 'párhuzamos kontúr: nagyobb vagy kisebb, az eredeti átírásával vagy megtartásával' });
    add('Szerkesztés', 'Kontúr eltolása', () => A.action('cof'), { d: 'ráhagyás a kijelölt sorokon' });
    add('Szerkesztés', 'Nagyobb betű a kódban', () => A.setFontSize(1), { k: 'Ctrl + görgő', sep: 1 }); add('Szerkesztés', 'Kisebb betű a kódban', () => A.setFontSize(-1), { k: 'Ctrl −' });

    this.viewItems().forEach(q => add('Nézet', q.n, q.run, { g: 'Nézet iránya', on: q.on, sep: q.sep }));
    if (mill) {
      if (mode === 'mt') { const o = (A.machine().mt || {}).orient === 'v'; add('Nézet', 'Vízszintes kivitel', () => this.setOrient('h'), { g: 'Nézet iránya', on: !o, sep: 1 }); add('Nézet', 'Függőleges kivitel', () => this.setOrient('v'), { g: 'Nézet iránya', on: o }); }
      const fr = v.millFrame || 'part';
      [['part', 'Koordináták: munkadarab'], ['prog', 'Koordináták: program (G54…)'], ['mach', 'Koordináták: gép']].forEach(([k, n], i) => add('Nézet', n, () => { v.millFrame = k; A.mview.clearOverlays(); A.mview.fit(); this.save(); }, { g: 'Koordináták', on: fr === k }));
      if (this.hasTilt()) add('Nézet', 'Forgáspont megkeresése a darabból', () => A.findPivotDialog(), { g: 'Koordináták', sep: 1, d: 'döntött asztalnál, ha a furatok nem a darabra esnek' });
    }
    if (dual) {
      this.sideItems().forEach((q, i) => add('Nézet', q.long, q.run, { g: 'Két revolver rajza', on: q.on, d: q.d }));
      if (this.phone) this.layItems().forEach(q => add('Nézet', q.n, q.run, { g: 'Elrendezés', on: q.on, sep: q.sep }));
    }
    if (!this.phone) this.deskItems().forEach(q => add('Nézet', q.n, q.run, { g: 'Elrendezés', on: q.on, sep: q.sep }));
    if (mill && A.mcut && A.mcut.can) A.mcut.items().forEach(q => add('Nézet', q.n, q.run, { g: 'Metszet', on: q.on, sep: q.sep }));
    if (!mill && A.stock()) this.cutItems().forEach(q => add('Nézet', q.n, q.run, { g: 'Metszet', on: q.on }));
    this.tipItems().forEach(q => add('Nézet', q.long, q.run, { g: 'Buborék', on: q.on }));
    const SHOW = 'Mi látsszon a rajzon';
    add('Nézet', 'Szinkronkódok', () => this.flip('showSync'), { g: SHOW, on: v.showSync !== false });
    add('Nézet', 'Szerszámpálya elrejtése', () => this.hidePath(!v.hidePath), { g: SHOW, on: !!v.hidePath, d: 'csak a darab látszik, buborék és szinkronjelölők nélkül' });
    if (this.hasStock()) add('Nézet', 'Nyersdarab elrejtése', () => this.hideStock(), { g: SHOW, on: !!v.hideStock });
    if (this.hasStock()) add('Nézet', 'Áttetsző darab', () => this.xray(), { g: SHOW, on: !!v.xray, d: 'a térbeli rajzon a belső furatok és falak is látszanak' });
    if (this.hasStock()) add('Nézet', 'Élek megjelenítése', () => this.flip('edges'), { g: SHOW, on: !!v.edges, d: 'a térbeli rajzon a darab élei feketével' });
    add('Nézet', 'Nullpontok elrejtése', () => this.flip('hideZero'), { g: SHOW, on: !!v.hideZero });
    add('Nézet', 'Hátralévő pálya halványan', () => this.flip('showFuture'), { g: SHOW, on: !!v.showFuture });
    add('Nézet', 'Korrekciós pálya (G41/G42)', () => this.flip('showComp'), { g: SHOW, on: v.showComp !== false, d: 'a szerszám tényleges, sugárral eltolt útja' });
    if (mill && !A.isMT()) add('Nézet', 'Megmunkált darab testként', () => { A.settings.view.solid = A.settings.view.solid === false; this.save(); A.renderViews(); }, { g: SHOW, on: A.settings.view.solid !== false, d: 'ha van megadva nyersdarab' });
    add('Nézet', 'Kész kontúr', () => A.toggleFinish(), { g: SHOW, on: !!v.showFinish, d: 'a programozott út a beállított lapka alakjával (eszterga)' });
    add('Nézet', 'Segédrács', () => A.setGrid(!v.grid), { g: SHOW, on: !!v.grid });
    if (v.grid) add('Nézet', 'Segédrács osztása', () => setTimeout(() => this.popup($('#btnFit'), [['auto', 'Automatikus'], ...[1, 5, 10, 25, 50, 100].map(x => [String(x), x + ' mm'])].map(([k, n]) => ({ n, on: String(v.gridStep || 'auto') === k, run: () => A.setGrid(true, k) })))), { g: SHOW, d: v.gridStep && v.gridStep !== 'auto' ? v.gridStep + ' mm' : 'automatikus' });
    if (this.phone && !dual) add('Nézet', 'Csak a rajz', () => { v.hideCode = !v.hideCode; v.hideSim = false; A.applyLayout(); this.save(); }, { g: 'Elrendezés', on: !!v.hideCode });
    if (this.phone && !dual) add('Nézet', 'Csak a kód', () => { v.hideSim = !v.hideSim; v.hideCode = false; A.applyLayout(); this.save(); }, { g: 'Elrendezés', on: !!v.hideSim });
    add('Nézet', 'A fájl helye a kód fölött', () => { v.showPath = v.showPath === false; this.layout(); this.save(); }, { g: 'Elrendezés', sep: 1, on: v.showPath !== false });
    if (!this.phone) add('Nézet', 'Menüsor', () => { v.menubar = !this.menubarOn; this.layout(); this.save(); }, { g: 'Elrendezés', on: this.menubarOn });
    for (const [v2, n] of MOUSE) add('Nézet', n, () => { A.settings.view.mouse = v2; this.save(); }, { g: 'Egér a rajzokon', on: (v.mouse || '') === v2 });
    add('Nézet', 'A darab és a kés színe', () => this.openColors('A darab és a kés színei'), { sep: 1, d: 'nyersdarab, most megmunkált felület, lapka, késszár' });
    add('Nézet', 'Stílus és színek', () => this.openColors(), { d: 'GNOME-os, KDE-s, Windows 11-es forma, színvilágok, saját színek' });

    add('Program', 'Lejátszás vagy megállítás', () => A.togglePlay(), { k: 'F5' });
    add('Program', 'Vissza a program elejére', () => A.toStart(), { k: 'Shift+F5', d: 'két revolvernél mindkét oldal' });
    add('Program', 'Ugrás a program végére', () => A.toEnd(), { d: 'két revolvernél mindkét oldal' });
    add('Program', 'Megállás M0 / M1-nél', () => { const s = A.settings.sim; s.optStop = !s.optStop; this.save(); }, { on: !!A.settings.sim.optStop });
    add('Program', 'Sor kiértékelése', () => A.showEval(side), { k: 'F9', sep: 1, d: 'képletek, makróértékek az aktuális helyen' });
    add('Program', 'Makrók', () => this.openDock('macro', side)); add('Program', 'Szerszámtábla', () => this.openDock('ttab'), { d: A.isMT() ? 'esztergakések, marók, fúrók' : mill ? 'hossz, átmérő, csúcs' : 'a rajzolt szerszám alakja, mérete, állása' }); add('Program', 'Alprogramok', a('sub')); add('Program', 'Szerszámok és ciklusidő', () => this.openDock('tools'));
    add('Program', 'Újraszámolás', a('refresh'), { d: 'a programot és az alprogramokat is újraolvassa' });
    add('Program', 'Összehasonlítás másik programmal', a('cmp'), { sep: 1 });
    add('Program', 'Átvitel másik üzemmódba vagy oldalra', () => A.action('moveMode'), { d: 'eszterga, marás, esztergamarás' });
    if (!mill) add('Program', 'Megállás-próba', () => A.action('stops'), { sep: 1, d: 'lapkaszámlálók: mi áll meg, és mit csinál közben a másik oldal' });
    if (!mill) add('Program', 'Referenciapont (G28) megadása', () => A.action('ref'));
    add('Program', 'Nyersdarab', () => A.editBlank(side), { sep: 1, d: A.isMT() ? 'rúd vagy cső' : mill ? 'tégla, henger, furattal, rajzolt vagy előző megmunkálásból' : 'rúd, cső, rajzolt alak vagy előző megmunkálásból' });
    if (mill && !A.isMT()) add('Program', 'Gravírozás', () => A.action('engrave'), { d: 'vonalak, szöveg vagy DXF a darab felülnézetén, ebből kész programrész' });
    if (!A.isMT()) add('Program', 'Kész darab (modell)', () => A.action('model'), { d: mill ? 'STEP fájlból: furatok és kontúrok kijelölése, összehasonlítás a megmunkált darabbal' : 'STEP fájlból: kontúr a programhoz, összehasonlítás a megmunkált darabbal' }); if (A.modelOf(side)) add('Program', 'Összehasonlítás a modellel', () => A.action('modelcmp'), { on: !!A.cmpOn, d: 'hol jó, hol maradt anyag, hol mart bele' });
    if (!mill) add('Program', 'Megmunkált darab mentése', () => A.saveRest(side), { d: 'nyersdarabnak a következő felfogáshoz' });

    add('Eszközök', 'Tervezőasztal', () => A.action('desk'), { d: 'rajzolás, méretezés, mérés, DXF, a programtól független lapon' }); add('Eszközök', 'Számológép', () => this.openCalc('calc'), { sep: 1 }); add('Eszközök', 'Vágósebesség, fordulat, előtolás', () => this.openCalc('cut'), { d: 'forgácsolási számoló' });
    add('Eszközök', 'Mérés: két pont távolsága', () => A.setMode('measure'), { sep: 1 }); add('Eszközök', 'Mérés a nullponttól', () => A.setMode('zero'));
    add('Eszközök', 'Beállítások', () => A.action('settings'), { sep: 1, d: 'gép, betűtípus, színek, adatmappa' });
    add('Súgó', 'Használati útmutató', () => openGuide(A), { d: 'képekkel: mit hogyan lehet megcsinálni' }); add('Súgó', 'Művelet keresése', () => this.palette(), { k: 'Ctrl K' }); add('Súgó', 'Billentyűk és mozdulatok', () => this.keysHelp()); add('Súgó', 'Biztonsági figyelmeztetés', () => A.safetyNotice()); add('Súgó', 'Névjegy', () => A.action('about'));
    return L;
  }
  // egy menü a közös listából: a g jelű elemek helyben kinyíló csoportba kerülnek, a csoport mellett látszik a mostani választás; h: cím az elem fölött
  menuItems(m, all = this.commands()) {
    const L = [], G = {}, sw = /^(Menüsor|A fájl helye)/, short = c => ({ ...c, d: c.m === 'Fájl' && /^(Program mentése$|Projekt)/.test(c.n) ? c.d : '' });
    for (const c of all) {
      if (c.m !== m) continue; if (!c.g) { if (c.h) L.push({ head: c.h, sep: c.sep }); L.push({ ...short(c), sep: c.h ? 0 : c.sep }); continue; }
      let g = G[c.g]; if (!g) { const list = []; g = G[c.g] = { n: c.g, list, sep: c.sep, sub: () => list }; L.push(g); if (m === 'Nézet') g.sep = c.g === 'Mi látsszon a rajzon'; }
      if (c.on && !sw.test(c.n) && c.g !== 'Mi látsszon a rajzon') g.cur = c.n.replace(/^(Buborék( helyett)?|Metszet:|Koordináták:|A két oldal) /, '').replace(/:.*| \(.*/, ''); g.list.push({ ...short(c), sep: g.list.length ? c.sep : 0 });
    }
    if (m === 'Nézet') { const i = L.findIndex(q => !q.sub); if (i > 0) L[i] = { ...L[i], sep: 1 }; } return L;
  }
  // ☰: ugyanaz a hat menü, egymás alatt, a nevükre nyomva kinyílnak
  mainMenu(btn) {
    const all = this.commands(), pick = n => all.filter(c => c.n === n).map(c => ({ ...c, d: '', k: '', sep: n === 'Beállítások' }));
    this.popup(btn, [...MENUS.map(m => ({ n: m, big: 1, sub: () => this.menuItems(m, all) })), ...pick('Beállítások'), ...pick('Kilépés')], { main: true });
  }
  // mentés: mi kerül a fájlba
  saveItems() {
    const A = this.app, s = A.focusSide(), d = A.docs[s], both = A.activeSides().filter(x => A.docs[x].loaded).length === 2, nm = d.name || 'névtelen', pj = A.projMain(d), sv = A.savedProj();
    if (pj) return [{ head: 'Projekt: minden egy fájlban' }, { n: 'Projekt mentése', d: pj.name, k: this.phone ? '' : 'Ctrl S', run: () => A.saveProject() }, { n: 'Projekt mentése másként', run: () => A.saveProject(1) }, { head: 'Program: csak a G-kód', sep: 1 }, { n: 'Program kimentése külön fájlba', d: both ? `${s === 'L' ? 'bal' : 'jobb'}: ${nm}` : nm, run: () => A.action('saveAs' + s) }, { n: 'Program mentése a gép könyvtárába', run: () => A.action('toLib' + s) }];
    return [{ head: 'Program: csak a G-kód' }, { n: 'Program mentése', d: both ? `${s === 'L' ? 'bal' : 'jobb'}: ${nm}` : nm, k: this.phone ? '' : 'Ctrl Shift S', run: () => A.action('save' + s) }, ...(both ? [{ n: 'Mindkét program mentése', run: async () => { for (const x of ['L', 'R']) await A.saveProgram(x); } }] : []),
      { n: 'Program mentése másként', run: () => A.action('saveAs' + s) }, { n: 'Program mentése a gép könyvtárába', run: () => A.action('toLib' + s) }, { head: 'Projekt: minden egy fájlban', sep: 1 }, { n: 'Projekt mentése', d: sv ? sv.name : PROJ_D, k: this.phone ? '' : 'Ctrl S', run: () => A.saveProject() }, ...(sv ? [{ n: 'Projekt mentése másként', run: () => A.saveProject(1) }] : [])];
  }
  progItems(side) {
    const A = this.app, a = x => () => { A.lastEdSide = side; A.action(x + side); };
    return [{ n: 'Megnyitás', run: a('open') }, ...(A.projMain(A.docs[side]) ? [{ n: 'Projekt mentése', run: () => A.saveProject() }, { n: 'Program kimentése külön fájlba', run: a('saveAs') }] : [{ n: 'Program mentése', run: a('save') }, { n: 'Program mentése másként', run: a('saveAs') }]), { n: 'Újratöltés a lemezről', run: a('reload') }, { n: 'Új program', run: a('new') },
      { n: 'A rajz ugorjon a kurzorhoz', run: a('jump'), sep: 1 }, { n: 'Sor kiértékelése', run: a('eval') }, { n: 'Makrók', run: a('macro') }, { n: 'Alprogramok', run: a('sub') },
      ...A.sideSubs(side).map((q, i) => ({ ...q, n: `Itt inkább: ${q.n}`, d: '', sep: i ? 0 : 1 })),
      { n: 'Mondatszámok', run: a('renum'), sep: 1 }, { n: 'Összehasonlítás', run: a('cmp') }, { n: 'Újraszámolás', run: a('refresh') }, { n: 'Bezárás', run: a('close'), sep: 1 }];
  }
  // a nyitott fül menüje. Párnál a közös dolgok; az egyes programoké a kártyájuk fejlécében van
  unitItems() {
    const A = this.app, u = A.curUnit(); if (!u) return [{ n: 'Megnyitás', run: () => A.action('open' + A.activeSides()[0]) }, { n: 'Új program', run: () => A.action('new' + A.activeSides()[0]) }];
    const [a, b] = A.unitDocs(u);
    if (b) return [{ n: 'Mindkettő mentése', run: async () => { for (const d of [a, b]) if (d.dirty) await A.saveProgram(d.side); } }, { n: 'Bal és jobb felcserélése', run: () => A.swapSide('L') }, { n: 'Szétválasztás két külön fülre', run: () => A.splitUnit(u) },
      ...[a, b].map((d, i) => ({ n: `Csak ${d.name || 'a program'} bezárása`, d: d.side === 'L' ? 'bal' : 'jobb', sep: i ? 0 : 1, run: () => A.closeDocs([d]) })), { n: 'Bezárás', run: () => A.closeUnit(u), sep: 1 }];
    const L = this.progItems(a.side), m = A.machine();
    if (m.type !== 'mill' && m.sides === 'dual') { const C = A.units().map(q => A.unitDocs(q)).filter(q => q.length === 1 && q[0] !== a && q[0].side !== a.side && q[0].machineId === m.id).slice(0, 8); C.forEach(([d], i) => L.splice(L.length - 1, 0, { n: `Egy fülre ezzel: ${d.name || 'Névtelen'}`, d: d.side === 'L' ? 'bal' : 'jobb', sep: i ? 0 : 1, run: () => A.joinDocs(a.side === 'L' ? a : d, a.side === 'L' ? d : a) })); }
    return L;
  }
  // kattintás az aktív fülre, jobb klikk vagy hosszú nyomás bármelyikre
  tabMenu() { const t = document.querySelector('#tabsAll .tab.on .tn'); if (t) this.popup(t, this.unitItems()); }
  bindTabs() {
    $('#btnAdd').onclick = () => this.app.openProgram(this.app.focusSide()); $('#btnTabs').onclick = e => this.popup(e.currentTarget, this.app.tabList()); new ResizeObserver(() => this.app.tabsFit()).observe($('#tabsAll'));
    $('#tabsAll').addEventListener('wheel', e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) $('#tabsAll').scrollLeft += e.deltaY; }, { passive: true });
    const hook = (head, at) => {
      let hold = 0, held = 0, x0 = 0, y0 = 0; const stop = () => { clearTimeout(hold); hold = 0; };
      head.addEventListener('contextmenu', e => { e.preventDefault(); stop(); if (Date.now() - held < 900) return; if (e.pointerType === 'touch') held = Date.now(); at(e.target, e.clientX, e.clientY); });
      head.addEventListener('pointerdown', e => { stop(); if (e.pointerType !== 'touch') return; const t = e.target; x0 = e.clientX; y0 = e.clientY; hold = setTimeout(() => { held = Date.now(); if (navigator.vibrate) try { navigator.vibrate(12); } catch { /* */ } at(t, x0, y0); }, 480); });
      head.addEventListener('pointermove', e => { if (hold && Math.hypot(e.clientX - x0, e.clientY - y0) > 9) stop(); });
      for (const k of ['pointerup', 'pointercancel', 'pointerleave']) head.addEventListener(k, stop);
      // a hosszú nyomás utáni felengedés nem kattintás, akkor sem, ha a menü épp az ujj alá nyílt
      window.addEventListener('click', e => { if (held) { held = 0; e.stopPropagation(); e.preventDefault(); } }, true);
      window.addEventListener('pointerdown', () => { held = 0; }, true);
    };
    hook($('#tabsTop'), async (el, x, y) => { const A = this.app, t = el.closest('.tab'), i = t ? +t.querySelector('.tn').dataset.u : -1; this.closePopups(); if (t && i !== A.unitIndex(A.curUnit())) await A.showUnit(A.units()[i]); if (t) this.tabMenu(); else this.popup({ x, y }, this.unitItems()); });
    for (const s of ['L', 'R']) hook($('#pn' + s).closest('.pane-head'), (el, x, y) => this.popup({ x, y }, this.progItems(s)));
  }
  // LemonNC felirat: a citromon a szerszám végigmegy egyszer, alatta a program saját menüje
  logoMenu(btn) {
    btn.classList.add('run'); clearTimeout(this.logoT); this.logoT = setTimeout(() => btn.classList.remove('run'), 2000);
    const C = this.commands(), pick = (n, o) => { const c = C.find(q => q.n === n); return c && { ...c, d: '', sep: 0, ...o }; };
    this.popup(btn, [pick('Stílus és színek'), pick('Beállítások'), pick('Használati útmutató', { sep: 1 }), pick('Billentyűk és mozdulatok'), pick('Biztonsági figyelmeztetés'), pick('Névjegy'), pick('Kilépés', { sep: 1 })].filter(Boolean));
  }
  buildMenubar() {
    const names = MENUS, bar = $('#menubar');
    bar.innerHTML = names.map(n => `<button type="button" aria-haspopup="menu">${n}</button>`).join('');
    const bs = [...bar.children], open = i => this.popup(bs[i], this.menuItems(names[i]), { menu: true, nav: d => open((i + d + bs.length) % bs.length) });
    bs.forEach((b, i) => {
      b.onclick = () => (this.popBtn === b ? this.closePopups() : open(i));
      b.onpointerenter = e => { if (e.pointerType === 'mouse' && this.pop && bs.includes(this.popBtn) && this.popBtn !== b) open(i); };
    });
  }

  // ---------- Felnyíló menü (menüsor, gomb, jobb klikk) ----------
  popup(at, items, o = {}) {
    if (this.popBtn && this.popBtn === at && !o.menu) return this.closePopups();
    this.closePopups();
    const P = document.createElement('div'); P.className = 'pop' + (o.main ? ' main' : ''); P.setAttribute('role', 'menu');
    const isSw = i => i.on !== undefined && (this.phone || i.n !== 'Csak a rajz') && (TOGGLES.test(i.n) || (i.m && SWITCHES.test(i.n))), anyOn = items.some(i => i.on !== undefined && !isSw(i));
    this.rows(P, items, isSw, anyOn, () => place());
    document.body.append(P); this.pop = P;
    const place = () => {
    const bs = getComputedStyle(document.body), T0 = (parseFloat(bs.paddingTop) || 0) + 8, z = parseFloat(document.documentElement.style.zoom) || 1, W = innerWidth / z, H = innerHeight / z - (this.phone ? parseFloat(bs.paddingBottom) || 0 : 0), w = P.offsetWidth, h = P.offsetHeight;
    let x, y;
    if (at instanceof Element) {
      this.popBtn = at; at.setAttribute('aria-expanded', 'true'); const r = at.getBoundingClientRect();
      x = r.left / z; y = !o.menu && !o.main && !o.below && (o.up || r.bottom / z + h > H - 8 && r.top / z > h) ? r.top / z - h - 6 : r.bottom / z + 6;
    } else { x = at.x / z; y = at.y / z; if (y + h > H - 8) y = Math.max(8, y - h); }
    if (o.menu || o.main || o.below) { P.style.maxHeight = Math.max(160, H - y - 8) + 'px'; P.style.left = Math.max(8, Math.min(x, W - w - 8)) + 'px'; P.style.top = y + 'px'; return; }   // a menüsort nem takarhatja el, inkább görgethető
    P.style.left = Math.max(8, Math.min(x, W - w - 8)) + 'px'; P.style.top = Math.max(T0, Math.min(y, H - h - 8)) + 'px';
    }; place();
    P.addEventListener('keydown', e => {
      const C = document.activeElement.closest && document.activeElement.closest('.pop-sub.fly') || P, bs = [...C.querySelectorAll('button, .pop-find')].filter(b => b.getClientRects().length && (b.closest('.pop-sub.fly') || P) === C), i = bs.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); bs[(i + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length].focus(); }
      else if (o.nav && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); o.nav(e.key === 'ArrowRight' ? 1 : -1); }
      else if (e.key === 'Escape') { e.stopPropagation(); const b = this.popBtn; this.closePopups(); b && b.focus(); }
    });
    if (!this.touch) { const f = P.querySelector('.pop-find') || P.querySelector('button'); f && f.focus({ preventScroll: true }); }
  }
  rows(P, items, isSw, anyOn, place) {
    for (const it of items) {
      if (it.find) {   // szűrő a hosszú listához: gépelésre csak a találatok maradnak, Enter az elsőt választja
        const f = document.createElement('input'); f.type = 'text'; f.className = 'pop-find'; f.placeholder = it.find; f.setAttribute('aria-label', it.find); f.autocomplete = 'off'; f.spellcheck = false; P.append(f);
        const norm = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        f.oninput = () => { const w = norm(f.value).split(/\s+/).filter(Boolean); let h = null; for (const e of P.querySelectorAll('[data-q]')) { if (e.classList.contains('pop-h')) { h = e; h.classList.toggle('off', !!w.length); continue; } const ok = w.every(x => norm(e.textContent).includes(x)); e.classList.toggle('off', !ok); if (ok && h) h.classList.remove('off'); } };
        f.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const b = P.querySelector('button[data-q]:not(.off)'); if (b) b.click(); } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') e.stopPropagation(); }); continue;
      }
      if (it.head) { const h = document.createElement('div'); h.className = 'pop-h' + (it.sep ? ' sep' : ''); h.textContent = it.head; if (it.q) h.dataset.q = ''; P.append(h); continue; }
      if (it.text) { const p = document.createElement('p'); p.textContent = it.text; P.append(p); continue; }
      const b = document.createElement('button'), sw = isSw(it); b.type = 'button'; b.setAttribute('role', sw ? 'menuitemcheckbox' : it.on !== undefined ? 'menuitemradio' : 'menuitem');
      if (it.on !== undefined) b.setAttribute('aria-checked', String(!!it.on));
      b.className = (it.sep ? 'sep ' : '') + (sw ? 'tg ' : '') + (it.big ? 'big ' : '') + (it.on ? 'on' : '');
      b.innerHTML = `${anyOn ? '<i class="chk"></i>' : ''}<span>${esc(it.n)}${it.d ? `<small title="${esc(it.d)}">${esc(it.d)}</small>` : ''}</span>${it.cur ? `<em>${esc(it.cur)}</em>` : ''}${it.k ? `<kbd>${esc(it.k)}</kbd>` : ''}${it.sub ? '<i class="arr"></i>' : ''}${sw ? '<i class="sw"></i>' : ''}`;
      b.onclick = () => { if (!sw || !TOGGLES.test(it.n)) { this.closePopups(); return it.run(); } it.run(); const on = b.classList.toggle('on'); b.setAttribute('aria-checked', String(on)); };
      if (it.q) b.dataset.q = ''; P.append(b); if (it.sub) this.subItems(b, it, isSw, place);
      // gépen az almenü oldalra nyílik, rámutatásra is; a kis késleltetés miatt ferdén is át lehet menni rá
      if (!this.phone) b.addEventListener('pointerenter', e => { if (e.pointerType !== 'mouse') return; clearTimeout(this.flyT); this.flyT = setTimeout(() => { if (!b.isConnected) return; for (const q of b.parentNode.children) if (q.fold && q !== b) q.fold(false); if (b.fold) b.fold(true); }, 170); });
    }
  }
  // helyben kinyíló csoport: kattintásra vagy a jobbra nyíllal; a mellette lévő közben becsukódik
  subItems(b, it, isSw, place) {
    const fly = !this.phone, box = document.createElement('div'); box.className = 'pop-sub off' + (fly ? ' fly' : ''); b.after(box); b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-haspopup', 'menu');
    const put = () => {   // a sor mellé, jobbra; ha ott nem fér el, balra
      const P = b.closest('.pop-sub.fly') || b.closest('.pop'), z = parseFloat(document.documentElement.style.zoom) || 1, r = b.getBoundingClientRect(), p = P.getBoundingClientRect(), W = innerWidth / z, H = innerHeight / z, T0 = (parseFloat(getComputedStyle(document.body).paddingTop) || 0) + 8;
      box.style.maxHeight = H - T0 - 8 + 'px'; const w = box.offsetWidth, h = box.offsetHeight; let x = p.right / z + 3; if (x + w > W - 6) x = p.left / z - w - 3; if (x < 6) x = W - w - 6; box.style.left = Math.max(6, x) + 'px'; box.style.top = Math.max(T0, Math.min(r.top / z - 6, H - h - 8)) + 'px';
    };
    const fold = on => {
      if (on === !box.classList.contains('off')) return; if (on && !box.firstChild) { const L = it.sub(); this.rows(box, L, isSw, L.some(q => q.on !== undefined && !isSw(q)), place); }
      if (on) for (const q of b.parentNode.children) if (q.fold && q !== b) q.fold(false);
      box.classList.toggle('off', !on); b.setAttribute('aria-expanded', String(on)); if (fly) return on && put(); place(); if (on) { box.scrollIntoView({ block: 'nearest' }); b.scrollIntoView({ block: 'nearest' }); }
    };
    b.fold = fold; b.onclick = () => fold(fly || box.classList.contains('off')); if (fly) box.addEventListener('pointerenter', () => clearTimeout(this.flyT));
    const isOn = () => !box.classList.contains('off');
    b.addEventListener('keydown', e => { if ((e.key === 'ArrowRight' && (fly || !isOn())) || (e.key === 'ArrowLeft' && isOn())) { e.preventDefault(); e.stopPropagation(); fold(e.key === 'ArrowRight'); if (fly && isOn()) { const f = box.querySelector('button'); f && f.focus(); } } });
    if (fly) box.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); fold(false); b.focus(); } });
  }
  recentItems() {
    const A = this.app, L = recentFiles(); if (!L.length) return [{ n: 'Még nincs', text: 'Még nincs. Amit megnyitsz vagy elmentesz, itt jelenik meg.', run() {} }];
    return [...L.map(q => ({ n: q.name, d: A.refDir(q.ref), run: () => openRecent(A, q).catch(e => A.alert('Hiba', esc(e.message || String(e)))) })), { n: 'Lista törlése', sep: 1, run: clearRecent }];
  }
  closePopups() { if (this.pop) { this.pop.remove(); this.pop = null; } if (this.popBtn) { this.popBtn.removeAttribute('aria-expanded'); this.popBtn = null; } }

  // ---------- Kereső ----------
  palette(q = '') {
    this.closePopups(); if (this.keypad && this.keypad.open) this.keypad.hide();
    document.querySelector('.palette')?.remove();
    const A = this.app, cmds = this.commands().filter(c => c.n !== 'Művelet keresése'), R = document.createElement('dialog'); R.className = 'palette'; R.tabIndex = -1; R.autofocus = true;   // a fókuszt mi adjuk a mezőnek, így telefonon a billentyűzet is feljön
    R.innerHTML = `<div class="pal-in">${icon('search')}<input type="text" enterkeyhint="go" aria-label="Művelet keresése" placeholder="Írd be, mit keresel" autocomplete="off" spellcheck="false"><button type="button" class="btn">Mégse</button></div><div class="pal-list"></div>`;
    document.body.append(R); R.showModal();
    const inp = R.querySelector('input'), list = R.querySelector('.pal-list'); let sel = 0, shown = [];
    const done = c => { R.close(); R.remove(); if (c) { if (c.m !== 'Ugrás') { this.v.lastCmds = [c.n, ...(this.v.lastCmds || []).filter(n => n !== c.n)].slice(0, 5); this.save(); } c.run(); } };
    const often = () => [...new Set([...(this.v.lastCmds || []), 'Program mentése', 'Szerszámtábla', 'Nyersdarab', 'Pálya szerkesztése a rajzon', 'Mérés: két pont távolsága', 'Vágósebesség, fordulat, előtolás', 'Összehasonlítás másik programmal'])].map(n => cmds.find(c => c.n === n)).filter(Boolean).slice(0, 8);
    const extra = () => {
      const X = [];
      for (const m of A.settings.machines) if (m.id !== A.settings.machine && (!m.project || A.projDocs(m).length)) X.push({ m: m.project ? 'Projekt' : 'Gép', n: m.name, d: MODE_HU[A.modeOf(m)], run: () => this.pickMachine(m.id) });
      X.push({ m: 'Stílus', n: 'Sötét vagy világos a rendszer szerint', d: 'követi a gép vagy a telefon beállítását', run: () => this.followSystem() });
      for (const [k, n] of STYLES) X.push({ m: 'Stílus', n: `${n} stílus`, d: 'a felület formája', run: () => this.setStyle(k) });
      for (const q of recentFiles()) X.push({ m: 'Fájl', n: q.name, d: A.refDir(q.ref), run: () => openRecent(A, q) });
      for (const k of THEME_GROUPS.flatMap(g => g[1])) X.push({ m: 'Színvilág', n: THEMES[k].name, d: 'színvilág', run: () => this.setTheme(k) });
      return X;
    };
    const jump = t => {
      const m = /^\s*(n?)\s*(\d+)\s*$/i.exec(t); if (!m) return [];
      const s = A.focusSide(), lines = A.docText(A.docs[s]).split('\n'), n = +m[2], out = [];
      const go = i => () => { A.jumpToLine(s, i); A.editors[s].setPickLine(i, true); };
      const i = lines.findIndex(l => { const x = /^\s*\/?\s*N\s*0*(\d+)/i.exec(l); return x && +x[1] === n; });
      if (i >= 0) out.push({ m: 'Ugrás', n: `N${n}`, d: lines[i].trim(), run: go(i) });
      if (!m[1] && n >= 1 && n <= lines.length) out.push({ m: 'Ugrás', n: `${n}. sor`, d: lines[n - 1].trim(), run: go(n - 1) });
      return out;
    };
    const draw = () => {
      const t = plain(inp.value.trim());
      if (!t || t === 'n') shown = t ? [] : often();
      else {
        const ws = t.split(/\s+/), score = c => { const n = plain(c.n), all = plain(`${c.n} ${c.d || ''} ${c.m}`); if (!ws.every(w => all.includes(w))) return 0; return n.startsWith(t) ? 4 : n.split(/[\s,]+/).some(x => x.startsWith(ws[0])) ? 3 : n.includes(ws[0]) ? 2 : 1; };
        shown = [...jump(inp.value), ...[...cmds, ...extra()].map(c => [score(c), c]).filter(x => x[0]).sort((x, y) => y[0] - x[0]).map(x => x[1]).slice(0, 14)];
      }
      sel = Math.min(sel, Math.max(0, shown.length - 1)); 
      list.innerHTML = t === 'n' ? '<p>Írd be a sor számát vagy az N számot, például: 45 vagy N200.</p>' : t ? '' : '<p>Minden menüpont megtalálható itt, sorszámra (45) vagy N számra (N200) is ugorhatsz. Gyakori műveletek:</p>';
      shown.forEach((c, i) => {
        const b = document.createElement('button'); b.type = 'button'; b.className = i === sel && !this.touch ? 'sel' : ''; b.tabIndex = -1;
        b.innerHTML = `<span>${esc(c.n)}${c.d ? `<small>${esc(c.d)}</small>` : ''}</span>${c.on ? '<em>be</em>' : ''}<i>${esc(c.m)}${c.g ? ` › ${esc(c.g)}` : ''}</i>${c.k ? `<kbd>${esc(c.k)}</kbd>` : ''}`;
        b.onclick = () => done(c); list.append(b);
      });
      if (!shown.length && t !== 'n') list.innerHTML = '<p>Nincs ilyen művelet. Próbáld más szóval, vagy nézd meg a menükben.</p>';
    };
    const mv = d => { sel = (sel + d + shown.length) % Math.max(1, shown.length); draw(); list.querySelector('.sel')?.scrollIntoView({ block: 'nearest' }); };
    inp.oninput = () => { sel = 0; draw(); };
    inp.onkeydown = e => { if (e.key === 'ArrowDown') { e.preventDefault(); mv(1); } else if (e.key === 'ArrowUp') { e.preventDefault(); mv(-1); } else if (e.key === 'Enter') { e.preventDefault(); const c = shown[sel]; if (c) done(c); } };
    R.querySelector('.btn').onclick = () => done(); R.oncancel = e => { e.preventDefault(); done(); }; R.onclick = e => { if (e.target === R) done(); };
    inp.value = q; draw(); const foc = () => { if (R.isConnected && document.activeElement !== inp) inp.focus(); }; foc(); inp.setSelectionRange(q.length, q.length); setTimeout(foc, 60); R.addEventListener('keydown', e => { if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) foc(); });
  }

  // ---------- Gép ----------
  updateMachine() {
    const A = this.app, m = A.machine(); if (!$('#machineLbl')) return;
    const tu = this.turretsOf(m); $('#machineLbl').innerHTML = esc(m.name) + (tu ? ` <small class="mt">${tu}</small>` : '');
    $('#btnMachine').title = 'Gép: ebből jön az üzemmód, a revolverek száma és a nézet';
  }
  // a gép neve bármi lehet, ezért a két revolver mindig ki van írva mellé
  turretsOf(m, long) {
    if (this.app.modeOf(m) !== 'lathe') return '';
    if (!long && /(két|kétt|2|dupla)\W*revolver/i.test(m.name)) return '';
    return m.sides === 'dual' ? '2 revolver' : m.turrets === 2 ? `2 revolverből a ${m.sides === 'R' ? 'jobb' : 'bal'}` : long ? '1 revolver' : '';
  }
  pickMachine(id) {
    if (this.app.probe) { this.app.probe = null; $('#banner').classList.add('hidden'); }
    return this.app.useMachine(id);
  }
  machineMenu(btn) {
    const A = this.app, cur = A.machine(), items = [], P = A.settings.machines.filter(m => m.project), open = P.filter(m => A.projDocs(m).length), old = P.filter(m => !open.includes(m)), own = A.settings.machines.filter(m => !m.project), many = own.length > 8;
    // projektek: csak ami nyitva van; a többi a fájljában van meg, a listát nem hizlalja
    items.push({ head: open.length ? 'Nyitott projektek' : 'Projekt' }); for (const m of open) items.push({ n: m.name, cur: m.projBase, on: m.id === cur.id, run: () => A.showProject(m) });
    items.push({ n: 'Projekt megnyitása', on: false, run: () => A.openProjectFile() });
    if (old.length) items.push({ n: 'Régi projektek a listában', on: false, cur: String(old.length), sub: () => [...old.map(m => ({ n: m.name, run: () => A.showProject(m) })), { n: 'Mind törlése a listából', sep: 1, run: async () => { if (await A.confirm('Régi projektek', `Kiveszem a listából: ${old.map(m => esc(m.name)).join(', ')}? A lemezre mentett projektfájljaid megmaradnak.`)) { if (old.includes(A.machine())) await A.showUnit(null, { machine: A.ownMachine() }); old.forEach(m => A.dropProject(m)); } } }] });
    if (many) items.push({ find: 'Gép keresése' });
    for (const mode of ['lathe', 'mill', 'mt']) {
      const L = own.filter(x => A.modeOf(x) === mode); if (!L.length) continue; items.push({ head: MODE_HU[mode], q: 1 });
      for (const m of L) items.push({ n: m.name, cur: this.turretsOf(m, true), q: 1, on: m.id === cur.id, run: () => this.pickMachine(m.id) });
    }
    if (A.modeOf(cur) === 'lathe') {
      const now = cur.sides === 'dual' ? 'D' : cur.turrets === 2 ? cur.sides : 'S', K = [['S', 'Egy revolver'], ['D', 'Két revolver'], ['L', 'Kettőből csak a bal'], ['R', 'Kettőből csak a jobb']];
      items.push({ n: 'Revolverek ezen a gépen', on: false, sep: 1, cur: K.find(q => q[0] === now)[1], sub: () => K.map(([k, n]) => ({ n, on: now === k, run: () => A.action('layout' + k) })) });
    }
    items.push({ n: 'Új gép a mostani beállításaival', on: false, sep: A.modeOf(cur) !== 'lathe', run: async () => { const n = await A.prompt('Új gép', 'A gép neve', ''); if (n && n.trim()) A.applyMachineName(n); } });
    if (!cur.project) items.push({ n: 'Gép átnevezése', on: false, run: async () => { const n = await A.prompt('Gép átnevezése', 'A gép neve (a könyvtárban a mappáját is ez jelöli)', cur.name); if (n && n.trim() && n.trim() !== cur.name) { cur.name = n.trim(); A.saveSettings(); A.fillMachineSel(); this.updateMachine(); } } });
    items.push({ n: 'Gép beállításai', on: false, run: () => A.action('settings') });
    this.popup(btn, items, { below: 1 });
  }
  setOrient(o) { const A = this.app, m = A.machine(); m.mt = { ...(m.mt || {}), orient: o }; A.mview.setPreset(m.viewPreset || (o === 'v' ? 'iso' : 'lathe')); A.afterMachineChange(); }

  // ---------- Nézet, nézetkocka ----------
  // asztali gép: hol legyenek a programok a rajzhoz képest
  deskItems() {
    const A = this.app, v = this.v, both = !v.hideSim && !v.hideCode, k0 = v.dualCode || 'below', set = (sim, code, k, under) => () => { v.hideSim = !sim; v.hideCode = !code; if (k) v.dualCode = k; if (under !== undefined) v.oneBelow = under; A.applyLayout(); this.save(); };
    if (A.activeSides().length < 2) return [{ n: 'Program a rajz mellett', on: both && !v.oneBelow, run: set(1, 1, null, false) }, { n: 'Program a rajz alatt', on: both && !!v.oneBelow, run: set(1, 1, null, true) }, { n: 'Csak a rajz', sep: 1, on: !!v.hideCode, run: set(1, 0) }, { n: 'Csak a program', on: !!v.hideSim, run: set(0, 1) }];
    return [...[['side', 'Programok a rajz két oldalán'], ['below', 'Programok a rajz alatt'], ['one', 'Egy program a rajz mellett, Bal / Jobb váltóval', false], ['one', 'Egy program a rajz alatt, Bal / Jobb váltóval', true]].map(([k, n, u]) => ({ n, on: both && k0 === k && (u === undefined || !!v.oneBelow === u), run: set(1, 1, k, u) })), { n: 'Csak a rajz', sep: 1, on: !!v.hideCode, run: set(1, 0) }, { n: 'Csak a programok', on: !!v.hideSim, run: set(0, 1) }];
  }
  // telefon: mi látszódjon; álló és fekvő helyzetben külön jegyzi meg, hogy egy vagy két program
  layItems() {
    const A = this.app, v = this.v, dual = A.activeSides().length === 2, key = document.body.classList.contains('land') ? 'landCode' : 'portCode', two = key === 'landCode' ? v.landCode !== 'one' : v.portCode === 'two', tab = v.codeTab === 'R' ? 'R' : 'L';
    const set = (sim, code, side) => () => { v.hideSim = !sim; v.hideCode = !code; if (dual && code) { v[key] = side === 2 ? (key === 'landCode' ? 'side' : 'two') : 'one'; if (side !== 2) v.codeTab = A.lastEdSide = side; } A.applyLayout(); this.save(); }, both = !v.hideSim && !v.hideCode;
    if (!dual) return [{ n: 'Rajz és program', on: both, run: set(1, 1) }, { n: 'Csak a rajz', on: !!v.hideCode, run: set(1, 0) }, { n: 'Csak a program', on: !!v.hideSim, run: set(0, 1) }];
    return [{ n: 'Rajz és mindkét program', on: both && two, run: set(1, 1, 2) }, { n: 'Rajz és a bal program', on: both && !two && tab === 'L', run: set(1, 1, 'L') }, { n: 'Rajz és a jobb program', on: both && !two && tab === 'R', run: set(1, 1, 'R') }, { n: 'Csak a rajz', sep: 1, on: !!v.hideCode, run: set(1, 0) }, { n: 'Két program rajz nélkül', on: !!v.hideSim && two, run: set(0, 1, 2) }, { n: 'Egy program rajz nélkül', on: !!v.hideSim && !two, run: set(0, 1, tab) }];
  }
  // két revolver rajza: két oldalt, egy oldalra tükrözve, vagy külön rajzon
  sideItems() {
    const A = this.app, v = this.v, cur = v.layout === 'split' || v.layout === 'fold' ? v.layout : 'common';
    return [['common', 'Két oldalon', 'A két oldal egy rajzon, összevonva'], ['fold', 'Egy oldalra tükrözve', 'A két oldal egy oldalra tükrözve', 'a két pálya külön színnel, ugyanazon a félen'], ['split', 'Külön rajzon', 'A két oldal külön, külön mozgathatóan']]
      .map(([k, n, long, d]) => ({ n, long, d, on: cur === k, run: () => { v.layout = k; A.applyLayout(); this.save(); } }));
  }
  // metszet: síkban csak a túlsó fél választható (metszet vagy kívülről), térben a negyed vagy a fél vehető el
  // döntött asztal: a darabhoz visszaforgatva, vagy ahogy a gép mozog
  hasTilt() { const A = this.app; return A.isMill() && !A.isMT() && tilted(A.docs.L.res); }
  tiltItems() {
    const A = this.app, v = this.v, set = k => () => { v.millFrame = k; A.mview.clearOverlays(); A.mview.fit(); this.updateCube(); this.save(); }, fr = v.millFrame || 'part';
    return [{ n: 'Döntés beleszámolva', d: 'a darab áll, minden furat a helyén látszik', on: fr === 'part', run: set('part') }, { n: 'Valós mozgás a gépen', d: 'az asztal dől, a szerszám végig függőleges', on: fr === 'mach', run: set('mach') }, { n: 'A program számai (G54…)', on: fr === 'prog', run: set('prog') }, { n: 'Forgáspont megkeresése a darabból', d: 'ha a döntött furatok nem a darabra esnek', sep: 1, run: () => A.findPivotDialog() }];
  }
  cutItems() {
    const A = this.app, v = this.v, flat = this.isFlat(), cur = v.cut === 'half' || v.cut === 'full' ? v.cut : 'none', set = k => () => { v.cut = k; A.renderViews(); this.updateCube(); this.save(); };
    if (flat) return A.views[0] && A.views[0].oneSided ? [{ n: 'Metszet mindkét felén', on: cur !== 'half', run: set(cur === 'half' ? 'none' : cur) }, { n: 'Félnézet, félmetszet', on: cur === 'half', run: set('half') }] : [];
    return [{ n: 'Egész darab', on: cur === 'none', run: set('none') }, { n: 'Félnézet, félmetszet', on: cur === 'half', run: set('half') }, { n: 'Teljes metszet', on: cur === 'full', run: set('full') }];
  }
  // elrejtett pálya: a rajz fölötti gomb jelzi, és azzal vissza is hozható; a buborék vagy a szinkron gombja is visszahozza
  hidePath(on) { this.v.hidePath = !!on; this.app.visibleViews().forEach(w => w.clearOverlays()); this.layout(); this.save(); }
  isFlat() { const A = this.app; return A.isMill() ? !/^(iso|free)/.test(A.mview.preset) : !A.machine().viewTilt; }
  setMillView(k) { const A = this.app; A.mview.setPreset(k); A.machine().viewPreset = k; this.updateCube(); this.save(); }
  setView(k) {
    const A = this.app;
    if (A.isMill()) return this.setMillView(k === 'h' || k === 'home' ? (A.isMT() ? 'lathe' : 'top') : k);
    A.setLatheView(k);   // 'home': a gép síkbeli alapnézete
  }
  // nézetek: elöl a három gépállás, minden üzemmódban; csak a rajz iránya változik, a program értelmezése nem
  viewItems() {
    const A = this.app, it = (k, n, on, run, sep) => ({ n, on, run, sep });
    if (!A.isMill()) { const cur = A.latheNamed(); return VIEWS.map(([k, n], i) => it(k, n, cur === k, () => this.setView(k), i === 3)); }
    const h = A.mview.mtH, lb = VIEW_LABELS[h ? 'mt' : 'std'], vert = h ? 'vert' : 'front', plan = h ? 'plan' : 'top', skip = h ? ['front'] : ['top', 'front'];
    return [['lathe', 'Vízszintes eszterga: Z jobbra, X fel'], [vert, 'Függőleges eszterga: Z fel, X jobbra'], [plan, 'Maró felülnézet: X jobbra, Y fel'], ['iso', 'Térben (3D)', 1], ...['top', 'front', 'side', 'left', 'back'].filter(k => !skip.includes(k)).map(k => [k, lb[k]])].map(([k, n, sep]) => it(k, n, A.mview.preset === k, () => this.setMillView(k), sep));
  }
  hasStock() { const A = this.app; return A.isMill() ? !!A.blankDef().b : !!A.stock(); }
  xray(on = !this.v.xray) { this.v.xray = !!on; this.app.renderViews(); this.layout(); this.save(); }
  hideStock() { const v = this.v; v.hideStock = !v.hideStock; this.app.renderViews(); this.updateCube(); this.save(); }
  // jobb klikk az elrendezés és a 3D gombon
  viewMenu() {
    const A = this.app, v = this.v, dual = A.activeSides().length === 2, cut = !A.isMill() && A.stock() && !v.hideStock ? this.cutItems() : [];
    return [...this.viewItems(), ...(dual ? this.sideItems().map((q, i) => ({ n: q.long, on: q.on, run: q.run, sep: !i })) : []), ...cut.map((q, i) => ({ n: q.n, on: q.on, run: q.run, sep: !i })),
      ...(this.hasStock() ? [{ n: 'Áttetsző darab', sep: 1, on: !!v.xray, run: () => this.xray() }, { n: 'Élek megjelenítése', on: !!v.edges, run: () => this.flip('edges') }, { n: 'Nyersdarab elrejtése', on: !!v.hideStock, run: () => this.hideStock() }] : []), { n: 'Szerszámpálya elrejtése', sep: !this.hasStock(), on: !!v.hidePath, run: () => this.hidePath(!v.hidePath) }, { n: 'Nullpontok elrejtése', on: !!v.hideZero, run: () => this.flip('hideZero') }];
  }
  // a kocka tengelyei [jobbra, lefelé, a néző felé]; két oldalnál a rajz tükrözött: a kocka mindig jobbsodrású rendszert mutasson
  cubeAxes() {
    const A = this.app, mill = A.isMill(); let { x, y, z } = (mill ? A.mview : A.views[0]).axes();
    if (!mill && (z[1] * x[2] - z[2] * x[1]) * y[0] + (z[2] * x[0] - z[0] * x[2]) * y[1] + (z[0] * x[1] - z[1] * x[0]) * y[2] > 0) x = x.map(c => -c);
    return { x, y, z };
  }
  // térbeli nézet a kocka egyik sarka felől; c: [±1, ±1, ±1] az X, Y, Z irányban. A mostani „felfelé” irány marad
  cornerView(c) {
    const A = this.app, near = () => { const q = this.cubeAxes(); return q.x[2] * c[0] + q.y[2] * c[1] + q.z[2] * c[2]; }; let best = null, m0 = -9;
    if (A.isMill()) {
      const w = A.mview, keep = [w.yaw, w.pitch, w.roll]; w.roll = 0;
      for (const k of ['iso', 'isoFL', 'isoBR', 'isoBL', 'isoDR', 'isoDL', 'isoDBR', 'isoDBL']) { w.yaw = MILL_PRESETS[k].yaw; w.pitch = MILL_PRESETS[k].pitch; const v = near(); if (v > m0) { m0 = v; best = k; } }
      [w.yaw, w.pitch, w.roll] = keep; return this.setMillView(best);
    }
    const m = A.machine(); m.viewRot = ((Math.round((m.viewRot || 0) / 90) * 90) % 360 + 360) % 360;
    for (const a of [-35, 35, -145, 145]) for (const b of [-28, 28]) { m.viewTilt = [a, b]; const v = near(); if (v > m0) { m0 = v; best = [a, b]; } }
    m.viewTilt = best; A.views.forEach(v => { v.fitted = false; }); A.afterMachineChange(); A.views.forEach(v => v.fit()); this.updateCube(); this.save();
  }
  roll(d) {
    const A = this.app, m = A.machine();
    if (A.isMill()) A.mview.rollBy(-d);
    else { m.viewRot = ((((m.viewRot || 0) + d) % 360) + 360) % 360; A.views.forEach(v => v.fit()); this.save(); }
    this.updateCube();
  }
  cubeWidth() { return this.phone ? 58 : 128; }
  updateCube() {
    const A = this.app, el = $('#cube'); if (!el || !A.views.length) return;
    const mill = A.isMill(), view = mill ? A.mview : A.views[0]; if (!view) return;
    if (A.mcut && A.mcut.on !== !!A.mcut.el) A.mcut.show();
    const cuts = mill ? (A.mcut && A.mcut.can ? A.mcut.items() : []) : A.stock() && !this.v.hideStock ? this.cutItems() : []; $('#btnCut').classList.toggle('off', !cuts.length); $('#btnCut').classList.toggle('on', cuts.some((q, i) => i && q.on));
    $('#btnTilt').classList.toggle('off', !this.hasTilt()); $('#btnTilt').classList.toggle('on', (this.v.millFrame || 'part') === 'part');
    const { x, y, z } = this.cubeAxes(), neg = v => v.map(c => -c);
    const lb = VIEW_LABELS[mill && A.mview.mtH ? 'mt' : 'std'];
    // lap: felirat, kifelé mutató irány, a felirat jobbra és felfelé iránya, a kattintás nézete
    const F = mill
      ? [[lb.top, z, x, y, 'top'], [lb.bottom, neg(z), x, neg(y), 'bottom'], [lb.front, neg(y), x, z, 'front'], [lb.back, y, neg(x), z, 'back'], [lb.side, x, y, z, 'side'], [lb.left, neg(x), neg(y), z, 'left']]
      : [['Elöl', y, z, x, 'home'], ['Hátul', neg(y), neg(z), x, 'back'], ['Homlok', z, neg(y), x, 'face'], ['Tokmány', neg(z), y, x, 'chuck'], ['Felül', x, z, neg(y), 'top'], ['Alul', neg(x), z, y, 'bottom']];
    // a felirat mindig olvasható irányban álljon
    for (const q of F) for (let i = 0; i < 3; i++) { const [, , u, v] = q, best = Math.max(u[0], -u[0], v[0], -v[0]); if (u[0] >= best - 1e-6) break; q[2] = v; q[3] = neg(u); }
    const f = v => v.toFixed(3), pt = (n, u, v, i, j) => f(n[0] + i * u[0] + j * v[0]) + ' ' + f(n[1] + i * u[1] + j * v[1]);
    // sarkok: amelyik látható laphoz tartozik, arra kattintva onnan nézi a darabot
    const corners = [-1, 1].flatMap(i => [-1, 1].flatMap(j => [-1, 1].map(k => [i, j, k]))).filter(c => [x, y, z].some((v, i) => v[2] * c[i] > 0.02)).map(c => `<circle class="cc" data-c="${c}" cx="${f(x[0] * c[0] + y[0] * c[1] + z[0] * c[2])}" cy="${f(x[1] * c[0] + y[1] * c[1] + z[1] * c[2])}" r="${this.phone ? 0.42 : 0.27}"><title>Térben, ebből a sarokból</title></circle>`).join('');
    el.innerHTML = `<svg viewBox="-1.85 -1.85 3.7 3.7" role="group" aria-label="Nézetkocka">${F.filter(q => q[1][2] > 0.02).map(([n, nn, u, v, k]) => `<g data-v="${k}"><title>${n}</title><path d="M${pt(nn, u, v, -1, -1)}L${pt(nn, u, v, 1, -1)}L${pt(nn, u, v, 1, 1)}L${pt(nn, u, v, -1, 1)}Z" fill="color-mix(in srgb, var(--c-uiRaise) ${Math.round(40 + 60 * nn[2])}%, var(--c-uiBg))"/><text transform="matrix(${f(u[0])} ${f(u[1])} ${f(-v[0])} ${f(-v[1])} ${f(nn[0])} ${f(nn[1])})" y=".13" font-size="${this.phone ? 0.95 : n.length > 6 ? 0.36 : 0.42}">${this.phone ? n.slice(0, 2) : n}</text></g>`).join('')}${corners}</svg>`;
    el.querySelectorAll('[data-v]').forEach(g => g.onclick = () => (mill ? this.setMillView(g.dataset.v) : this.setView(g.dataset.v)));
    el.querySelectorAll('[data-c]').forEach(g => g.onclick = () => this.cornerView(g.dataset.c.split(',').map(Number)));
    $('#btnIso').classList.toggle('on', !this.isFlat());
  }
  // jobb klikk vagy hosszú nyomás a rajzon
  simMenu(view, px, py, tol) {
    const A = this.app, r = view.cv.getBoundingClientRect(), mill = A.isMill(), items = [];
    const hit = mill ? view.nearest(px, py, tol) : view.nearestOnSegs(px, py, tol);
    if (hit) {
      const side = mill ? 'L' : hit.side, e = hit.e, idx = mill ? hit.i : hit.idx;
      view.tap(px, py, tol);
      items.push({ n: e.prog === 0 ? `Ugrás ide: ${e.line + 1}. sor${e.n != null ? `, N${e.n}` : ''}` : 'Ugrás ide', k: 'dupla katt.', run: () => A.jumpToTrace(side, idx) });
      if (e.prog === 0) {
        const cur = () => { const v = A.editors[side].view; v.dispatch({ selection: { anchor: v.state.doc.line(e.line + 1).from } }); A.lastEdSide = side; };
        items.push({ n: 'Sor kiértékelése', run: () => { cur(); A.showEval(side); } }, { n: 'Kontúr eltolása innen', run: () => { cur(); A.cof.open(side, e.line); } });
      }
      items.push({ n: 'Mérés innen', run: () => { A.setMode('measure'); view.tap(px, py, tol); } });
    } else items.push({ n: 'Két pont távolsága', run: () => A.setMode('measure') }, { n: 'Mérés a nullponttól', run: () => A.setMode('zero') });
    const skip = /^(A két oldal|Rajz és|Két program|Programo?k? a rajz|Egy program|Csak|A fájl|Menüsor|Stílus|Koordin|Vízszintes k|Függőleges k)/;
    this.commands().filter(c => c.m === 'Nézet' && !skip.test(c.n)).forEach((c, i) => items.push({ ...c, d: '', sep: !i || c.sep }));
    items.push({ n: 'Illesztés', on: undefined, sep: 1, run: () => A.visibleViews().forEach(v => v.fit()) });
    this.popup({ x: r.left + px, y: r.top + py }, items);
  }
  codeMenu(side, e, line) {
    const A = this.app, ed = A.editors[side], v = ed.view; A.lastEdSide = side;
    const s = v.state.selection.main, has = !s.empty, cut = async rm => { try { await navigator.clipboard.writeText(v.state.sliceDoc(s.from, s.to)); if (rm) v.dispatch({ changes: { from: s.from, to: s.to } }); } catch { this.toast('A vágólap nem érhető el, használd a Ctrl C-t.'); } v.focus(); };
    this.popup({ x: e.clientX, y: e.clientY }, [
      { n: 'Ugrás ide', k: 'dupla katt.', run: () => A.jumpToLine(side, line) }, { n: 'Sor kiértékelése', k: 'F9', run: () => A.showEval(side) }, { n: 'Kontúr eltolása', run: () => { const q = ed.selLines(); A.cof.open(side, q && q[1] > q[0] ? null : line); } },
      ...(has ? [{ n: 'Kivágás', k: 'Ctrl X', sep: 1, run: () => cut(true) }, { n: 'Másolás', k: 'Ctrl C', run: () => cut(false) }] : []),
      { n: 'Beillesztés', k: 'Ctrl V', sep: !has, run: async () => { try { const t = await navigator.clipboard.readText(); v.dispatch(v.state.replaceSelection(t)); } catch { this.toast('A vágólap innen nem olvasható, használd a Ctrl V-t.'); } v.focus(); } },
      { n: 'Keresés és csere', k: 'Ctrl F', sep: 1, run: () => openSearchPanel(v) }, { n: 'Mondatszámok', run: () => A.action('renum' + side) }, { n: 'Makrók', run: () => this.openDock('macro', side) }]);
  }
  // telefon: a megérintett sor műveletei
  lineBar(side, line) {
    const A = this.app, B = $('#lineBar'), ed = A.editors[side];
    B.innerHTML = `<span>${line + 1}. sor</span><button type="button" class="btn">Ugrás ide</button><button type="button" class="btn">Kiértékelés</button><button type="button" class="btn">Eltolás</button><button type="button" class="btn pri">Írás</button>`;
    const [j, k, o, w] = B.querySelectorAll('button'); A.lastEdSide = side;
    j.onclick = () => { A.jumpToLine(side, line); this.hideLineBar(); }; k.onclick = () => { this.hideLineBar(); A.showEval(side); }; o.onclick = () => { this.hideLineBar(); A.cof.open(side, line); }; w.onclick = () => this.keypad.show(ed);
    B.classList.remove('hidden'); this.layout();
  }
  hideLineBar() { const B = $('#lineBar'); if (!B.classList.contains('hidden')) { B.classList.add('hidden'); this.lineTap = { side: null, line: -1 }; this.layout(); } }

  // ---------- Elrendezés ----------
  get dockOpen() { return this.phone ? !!this.dockUp : this.v.dockOpen !== false; }
  layout() {
    const A = this.app, ws = $('#ws'), v = this.v, S = v.size || (v.size = {}), B = document.body, ph = this.phone, land = B.classList.contains('land'), kp = B.classList.contains('kp-open');
    if (!ws || !A.editors.L) return;
    // keskeny telefonon hat fülhöz rövidebb feliratok
    const mill = A.isMill(), short = ph && !land;
    for (const [k, n, r] of [['tools', 'Szerszámok', 'Szersz.'], ['macro', 'Makrók', 'Makrók'], ['ttab', 'Szerszámtábla', 'Sz.tábla'], ['sub', 'Alprogramok', 'Alprog.']]) { const b = $(`#dockTabs [data-k=${k}]`); b.textContent = short ? r : n; b.setAttribute('aria-label', n); }
    const dual = A.activeSides().length === 2, tab = (ph && kp ? A.lastEdSide : v.codeTab) === 'R' ? 'R' : 'L', single = A.activeSides()[0];
    if (kp) $('#lineBar').classList.add('hidden');
    const kind = !dual ? 'single' : ph ? (kp || v.hideCode || (land ? v.landCode === 'one' : v.portCode !== 'two') ? 'one' : land ? 'side' : 'below') : v.dualCode || 'below';
    const noSim = !!v.hideSim, noCode = !!v.hideCode || ph && !land && B.classList.contains('pe-on'), one = kind === 'single' || kind === 'one', cs = one ? (dual ? tab : single) : tab;
    B.classList.toggle('no-menubar', !this.menubarOn);
    B.classList.toggle('lb', !$('#lineBar').classList.contains('hidden'));
    B.dataset.kind = kind; B.classList.toggle('dock-open', this.dockOpen); if (!this.dockOpen) this.dockMax = false; const out = this.dockFloating || !ph && !!this.dockMax;
    B.classList.toggle('dock-float', this.dockFloating); B.classList.toggle('dock-max', !!this.dockMax); this.placeDock();
    $('#dockPop').title = this.v.dockFloat ? 'Vissza a helyére, alulra' : 'Kipattintás külön ablakba'; $('#dockPop span').textContent = this.v.dockFloat ? 'Vissza alulra' : 'Kipattintás'; $('#dockBig').title = this.dockMax ? 'Eredeti méret' : 'Teljes képernyő'; $('#dockBig').setAttribute('aria-pressed', String(!!this.dockMax));
    const show = (el, on) => el.classList.toggle('off', !on);
    show($('#paneL'), !noCode && (!one || cs === 'L')); show($('#paneR'), !noCode && (!one || cs === 'R'));
    show($('#paneSim'), !noSim); show($('#dock'), !(ph && kp));
    $('#paneL').style.gridArea = one ? 'C' : 'L'; $('#paneR').style.gridArea = one ? 'C' : 'R';
    let cols, rows, areas; const dh = out ? '0px' : this.dockOpen ? `${S.dock || (v.dock === 'macro' || (v.dock === 'ttab' && mill && !this.turnTab()) ? 368 : v.dock === 'ttab' ? 290 : kind === 'side' ? 274 : dual ? 206 : 216)}px` : 'auto';
    if (ph) {
      cols = land && !noSim && !noCode ? '1.2fr 1fr' : '1fr';
      if (kind === 'below' || kind === 'side' && noSim) { cols = 'minmax(0,1fr) minmax(0,1fr)'; rows = noSim ? 'minmax(0,1fr)' : 'minmax(0,1fr) minmax(0,1fr)'; areas = noSim ? '"L R"' : '"S S" "L R"'; }
      else if (kind === 'side') { cols = 'minmax(0,1fr) minmax(0,1.25fr) minmax(0,1fr)'; rows = 'minmax(0,1fr)'; areas = '"L S R"'; }
      else if (land) { rows = 'minmax(0,1fr)'; areas = noSim ? '"C"' : noCode ? '"S"' : '"S C"'; }
      else { rows = noSim || noCode ? 'minmax(0,1fr)' : kp ? 'minmax(0,.7fr) minmax(0,1fr)' : 'minmax(0,1fr) minmax(0,1fr)'; areas = noSim ? '"C"' : noCode ? '"S"' : '"S" "C"'; }
    } else if (noSim) { cols = one ? '1fr' : `${S.half ? S.half + 'fr ' + (1 - S.half) + 'fr' : '1fr 1fr'}`; rows = `minmax(0,1fr) ${dh}`; areas = one ? '"C" "D"' : '"L R" "D D"'; }
    else if (noCode) { cols = '1fr'; rows = `minmax(0,1fr) ${dh}`; areas = '"S" "D"'; }
    else if (kind === 'side') {   // kisebb ablakban a két kódkártya arányosan szűkül, hogy a rajznak is maradjon hely
      const l = S.sideL || 330, r = S.sideR || 330, f = Math.max(0.4, Math.min(1, (ws.clientWidth - 400) / (l + r)));
      cols = `${Math.round(l * f)}px minmax(200px,1fr) ${Math.round(r * f)}px`; rows = `minmax(0,1fr) ${dh}`; areas = '"L S R" "L D R"'; }
    else if (kind === 'below') { const h = S.half || 0.5; cols = `minmax(0,${h}fr) minmax(0,${1 - h}fr)`; rows = `${Math.round((S.sim || 0.52) * 100)}fr ${Math.round((1 - (S.sim || 0.52)) * 100)}fr ${dh}`; areas = '"S S" "L R" "D D"'; }
    else if (v.oneBelow) { cols = 'minmax(0,1fr)'; rows = `${Math.round((S.sim || 0.52) * 100)}fr ${Math.round((1 - (S.sim || 0.52)) * 100)}fr ${dh}`; areas = '"S" "C" "D"'; }
    else { cols = `${S.code || 390}px minmax(200px,1fr)`; rows = `minmax(0,1fr) ${dh}`; areas = '"C S" "C D"'; }
    ws.style.gridTemplateColumns = cols; ws.style.gridTemplateRows = rows; ws.style.gridTemplateAreas = areas;
    document.querySelectorAll('.tabsw').forEach(t => t.classList.toggle('off', kind !== 'one'));
    document.querySelectorAll('.tabsw button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    document.querySelectorAll('.side-tag').forEach(t => t.classList.toggle('off', !dual || kind === 'one'));
    B.classList.toggle('no-path', v.showPath === false || ph && kp);
    $('#btnPath').classList.toggle('off', !v.hidePath); { const b = $('#btnXray'); b.classList.toggle('off', !(v.xray || !v.hideModel && this.app.modelOf()) || !this.hasStock()); b.classList.toggle('on', !!v.xray); b.title = v.xray ? 'A darab a térbeli rajzon áttetsző. Kattints ide, hogy tömör legyen.' : 'A darab a térbeli rajzon tömör. Kattints ide, hogy átlátszódjon rajta a kész darab és a furatok.'; } $('#btnSplit').classList.toggle('off', !dual); $('#btnSplit').textContent = { common: 'Két oldalon', fold: 'Egy oldalon', split: 'Külön' }[v.layout] || 'Két oldalon';
    $('#btnLabels').classList.toggle('on', !!(v.showLabels || v.tipDock)); $('#btnLabels').textContent = v.tipDock && !v.showLabels && !this.phone ? 'Buborék lent' : 'Buborék'; B.classList.toggle('dock-block', (v.dock || 'block') === 'block'); $('#btnSync').classList.toggle('on', v.showSync !== false); $('#btnSync').classList.toggle('off', !dual && !A.isMT() && A.machine().turrets !== 2);
    for (const [k, id] of [['showSync', '#btnSync']]) $(id).setAttribute('aria-pressed', String(v[k] !== false && !!(v[k] ?? true)));
    $('#dockTabs').querySelectorAll('[data-k]').forEach(b => b.classList.toggle('on', this.dockOpen && b.dataset.k === (v.dock || 'block')));
    document.querySelectorAll('#dockBody > [data-dock]').forEach(d => d.classList.toggle('off', d.dataset.dock !== (v.dock === 'ttab' ? (this.turnTab() ? 'ltool' : 'macro') : v.dock || 'block')));
    $('#dockHead b').textContent = { block: 'Mondat', tools: 'Szerszámok', macro: 'Makrók', ttab: 'Szerszámtábla', sub: 'Alprogramok', warn: 'Jelzések' }[v.dock || 'block'];
    document.querySelectorAll('.pane-head').forEach(h => h.classList.toggle('off', !dual));   // egy programnál a neve úgyis a fülön van
    const row = $('#tabsTop'), slot = ph && land ? $('.top .flex') : null; if (slot ? row.parentElement !== slot : row.parentElement !== B) { if (slot) slot.append(row); else $('#banner').before(row); }   // fektetett telefonon a felső sávban van a helye
    this.updateMachine(); this.updateHist();
    this.dockPos();
    cancelAnimationFrame(this.gr); this.gr = requestAnimationFrame(() => { this.grips(); this.updateCube(); });
  }
  // telefonon a panel közvetlenül a lejátszó fölött ül
  dockPos() { if (this.phone) document.body.style.setProperty('--dockb', document.body.clientHeight - $('.transport').offsetTop + 6 + 'px'); }
  // húzható elválasztók a kártyák közti résekben; dupla kattintás: alapméret
  grips() {
    if (this.dragging) return;
    const ws = $('#ws'); ws.querySelectorAll('.grip').forEach(g => g.remove()); if (this.phone) return;
    const S = this.v.size, kind = document.body.dataset.kind, vis = id => { const e = $(id); return e && !e.classList.contains('off') ? e : null; };
    const box = e => ({ l: e.offsetLeft, t: e.offsetTop, r: e.offsetLeft + e.offsetWidth, b: e.offsetTop + e.offsetHeight });
    const W = ws.clientWidth, H = ws.clientHeight, L = vis('#paneL'), R = vis('#paneR'), M = vis('#paneSim'), D = vis('#dock');
    const mk = (dir, x, y, len, keys, set) => {
      const g = document.createElement('div'); g.className = 'grip ' + dir; g.title = 'Húzd a méretezéshez, dupla kattintás: alapméret';
      Object.assign(g.style, dir === 'v' ? { left: x - 2 + 'px', top: y + 'px', height: len + 'px' } : { left: x + 'px', top: y - 2 + 'px', width: len + 'px' });
      g.onpointerdown = e => {
        e.preventDefault(); g.setPointerCapture(e.pointerId); g.classList.add('drag');
        const r = ws.getBoundingClientRect(), k = ws.offsetWidth / (r.width || 1);
        this.dragging = true;
        const mv = ev => { const x = (ev.clientX - r.left) * k, y = (ev.clientY - r.top) * k; set(x, y); this.layout(); g.style[dir === 'v' ? 'left' : 'top'] = (dir === 'v' ? x : y) - 6 + 'px'; };
        const up = () => { this.dragging = false; g.removeEventListener('pointermove', mv); g.removeEventListener('pointerup', up); this.layout(); this.save(); };
        g.addEventListener('pointermove', mv); g.addEventListener('pointerup', up);
      };
      g.ondblclick = () => { keys.forEach(q => delete S[q]); this.layout(); this.save(); };
      ws.append(g);
    };
    const cl = (x, a, b) => Math.round(Math.max(a, Math.min(b, x)));
    if (M && (L || R) && (kind === 'single' || kind === 'one') && !this.v.oneBelow) { const c = box(L || R); mk('v', c.r, c.t, c.b - c.t, ['code'], x => { S.code = cl(x, 220, W - 320); }); }
    if (M && kind === 'side') { const a = box(L), b = box(R); mk('v', a.r, a.t, a.b - a.t, ['sideL'], x => { S.sideL = cl(x, 200, W - (S.sideR || 330) - 300); }); mk('v', b.l - 8, b.t, b.b - b.t, ['sideR'], x => { S.sideR = cl(W - x, 200, W - (S.sideL || 330) - 300); }); }
    if (L && R && kind !== 'side') { const a = box(L); mk('v', a.r, a.t, a.b - a.t, ['half'], x => { S.half = Math.max(0.2, Math.min(0.8, x / W)); }); }
    if (M && (L || R) && (kind === 'below' || this.v.oneBelow && kind !== 'side')) { const a = box(M), l = box(L || R); mk('h', a.l, a.b, a.r - a.l, ['sim'], (x, y) => { S.sim = Math.max(0.15, Math.min(0.8, y / l.b)); }); }
    if (D && this.dockOpen && !this.dockFloating && !this.dockMax) { const d = box(D); mk('h', d.l, d.t - 8, d.r - d.l, ['dock'], (x, y) => { S.dock = cl(H - y, 150, H - 220); }); }
  }

  // ---------- Lejátszó ----------
  playState(on) { const b = $('#btnPlay'); b.innerHTML = icon(on ? 'pause' : 'play'); b.setAttribute('aria-label', on ? 'Megállítás' : 'Lejátszás'); b.title = on ? 'Megállítás (F5, szóköz)' : 'Lejátszás (F5, szóköz)'; if (on) this.hideLineBar(); }
  updateSpeed() { const s = this.app.settings.sim.speed; $('#btnSpeed').textContent = `${s === 0.25 ? '¼' : s === 0.5 ? '½' : s}×`; }
  speedItems() {
    const sim = this.app.settings.sim;
    return [...SPEEDS.map(s => ({ n: `${s === 0.25 ? '¼' : s === 0.5 ? '½' : s}×${s === 1 ? '  (valós idő)' : ''}`, on: sim.speed === s, run: () => { sim.speed = s; this.updateSpeed(); this.save(); } })),
      { n: 'Megállás M0 / M1-nél', on: !!sim.optStop, sep: 1, run: () => { sim.optStop = !sim.optStop; this.save(); } }];
  }
  onTimeline(nWarn) {
    this.nWarn = nWarn;
    const w = $('#dockTabs [data-k=warn]'), n = nWarn + this.app.missingRefs().length;
    if (w) { w.textContent = n ? `${n} jelzés` : this.phone ? 'Jelzés' : 'Nincs jelzés'; w.classList.toggle('alert', n > 0); }
    this.renderLanes(); this.dockSig = null; this.renderDock(); if (this.app.isMill()) this.updateCube();
  }
  // a lejátszócsík: csatornánként a szerszámok, időarányosan, a várakozásokkal és a szinkronpontokkal
  renderLanes() {
    const A = this.app, tl = A.timeline, box = $('#lanes'); if (!box) return;
    const tot = tl ? tl.total : 0; $('#strip').classList.toggle('two', !!(tl && tl.sides.length > 1));
    if (!tot) { box.innerHTML = '<div class="lane empty">Nincs betöltött program</div>'; return; }
    const pc = t => (t / tot * 100).toFixed(3) + '%';
    box.innerHTML = tl.sides.map(s => {
      const ch = tl.ch[s], tr = ch.res.trace, seg = []; let g = null;
      tr.forEach((e, i) => {
        const end = ch.t1[i] - ch.wait[i], k = e.tool || '';
        if (end > ch.t0[i]) { if (g && g.k === k && !g.w) g.t1 = end; else seg.push(g = { k, name: e.toolName || '', t0: ch.t0[i], t1: end }); if (!g.name && e.toolName) g.name = e.toolName; }
        if (ch.wait[i] > 0.05) seg.push(g = { w: true, code: e.sync, t0: end, t1: ch.t1[i] });
      });
      const last = tr.length ? ch.t1[tr.length - 1] : 0; if (tl.dual && last < tot - 0.05) seg.push({ w: true, end: true, lab: tl.stop ? (tl.stop.alarms[s] ? 'kiállt' : tl.stop.held[s] ? `áll, M${tl.stop.held[s].code}` : 'kész') : 'kész', t0: last, t1: tot });
      const lbl = tl.sides.length > 1 ? `<span class="lane-n">${A.isMT() ? (s === 'L' ? 'Felső' : 'Alsó') : s === 'L' ? 'Bal' : 'Jobb'}<b></b></span>` : '';
      return `<div class="lane">${lbl}<div class="segs">${seg.map(q => q.w
        ? `<div class="seg wait" style="left:${pc(q.t0)};width:${pc(q.t1 - q.t0)}" title="${q.end ? (q.lab === 'kész' ? 'Kész, a másik oldal még dolgozik' : q.lab) : `Vár a másik oldalra, M${q.code}`}: ${fmtTime(q.t1 - q.t0)}"><span>${q.end ? q.lab : `vár ${fmtTime(q.t1 - q.t0)}, M${q.code}`}</span></div>`
        : `<div class="seg" style="left:${pc(q.t0)};width:${pc(q.t1 - q.t0)}" title="${esc(`${q.k} ${q.name}`)}: ${fmtTime(q.t1 - q.t0)}"><i data-t0="${q.t0}" data-t1="${q.t1}"></i><span><b>${esc(q.k ? shortT(q.k) : '—')}</b> ${esc(q.name.replace(/^T\d+\s*/i, ''))}</span></div>`).join('')}</div></div>`;
    }).join('') + (tl.dual && this.v.showSync !== false ? `<div class="syncs">${(() => { let prev = -99; const gap = 42 / Math.max(120, box.clientWidth - 48) * 100; return tl.syncs.map(s => { const p = s.t / tot * 100, r = p > 100 - gap, at = r ? p - gap : p, l = at - prev > gap; if (l) prev = at; return `<i style="left:${p.toFixed(3)}%" title="M${s.code}">${l ? `<b class="${r ? 'r' : ''}">M${s.code}</b>` : ''}</i>`; }).join(''); })()}</div>` : '');
    this.dockPos();
    this.nowSig = null;
    this.fills = [...box.querySelectorAll('.seg i')].map(i => [i, +i.dataset.t0, +i.dataset.t1]);
    this.onTime();
  }
  onTime() {
    const A = this.app, tl = A.timeline, tot = tl ? tl.total : 0, t = A.time;
    const L = $('#timeLbl'); L.children[0].textContent = clock(t); L.children[1].textContent = tot ? `/ ${clock(tot)}` : '';
    $('#scrub').value = tot > 0 ? Math.round(t / tot * 10000) : 0; $('#scrub').setAttribute('aria-valuetext', clock(t));
    const ph = $('#playhead'); ph.style.display = tot ? '' : 'none'; ph.style.setProperty('--p', tot ? t / tot : 0);
    for (const [i, a, b] of this.fills || []) i.style.width = Math.max(0, Math.min(100, (t - a) / (b - a) * 100)) + '%';
    this.renderNow(); this.renderBlock();
  }
  // melyik szerszám dolgozik most: a rövid szakaszokon a sávon nem férne el a neve
  renderNow() {
    { // megállás: riasztás (#3000) vagy párját váró szinkron, amikor a lejátszás odaér
      const tl = this.app.timeline, M = $('#stopMsg'), on = !!(tl && tl.stop && this.app.time >= Math.min(tl.stop.from, tl.total) - 1e-6 && tl.total > 0), k = on ? JSON.stringify(describeStop(tl)) : '';
      if (k !== this.stopSig) { this.stopSig = k; M.classList.toggle('off', !on); M.innerHTML = on ? describeStop(tl).map(q => `<div class="${q.stop ? 's' : q.bad ? 'b' : ''}">${esc(q.text)}</div>`).join('') : ''; }
    }
    const tl = this.app.timeline, N = $('#nowTools'), ln = document.querySelectorAll('#lanes .lane-n b');
    const now = tl && tl.total ? tl.sides.map(s => { const st = stateAt(tl.ch[s], this.app.time); return { s, t: st && st.e.tool ? shortT(st.e.tool) : '', name: st ? (st.e.toolName || '').replace(/^T\d+\s*/i, '') : '', wait: st && st.waiting ? st.e.sync : null }; }) : [];
    const sig = JSON.stringify(now); if (sig === this.nowSig && N.dataset.n === String(ln.length)) return; this.nowSig = sig; N.dataset.n = ln.length;
    now.forEach((q, i) => { if (ln[i]) { ln[i].textContent = q.t; ln[i].classList.toggle('w', q.wait != null); } });
    N.innerHTML = now.map(q => `<div>${now.length > 1 ? `<small>${this.app.isMT() ? (q.s === 'L' ? 'Felső' : 'Alsó') : q.s === 'L' ? 'Bal' : 'Jobb'}</small>` : ''}<b>${esc(q.t || '—')}</b><span>${q.wait != null ? `vár, M${q.wait}` : esc(q.name)}</span></div>`).join('');
  }

  // ---------- Alsó panel ----------
  openDock(k, side) {
    this.v.dock = k; if (this.phone) this.dockUp = true; else this.v.dockOpen = true;
    if (side && this.app.grid) this.app.grid.side = side;
    this.hideLineBar(); if (this.keypad.open) this.keypad.hide();
    this.layout(); this.dockSig = null; this.renderDock(); this.onTime(); this.save();
  }
  foldDock() { if (this.phone) this.dockUp = false; else this.v.dockOpen = false; if (this.v.dock === 'macro' || this.v.dock === 'ttab') this.app.grid.close(); this.layout(); this.save(); }
  // melyik szerszámtábla: esztergán a kések; esztergamarón választható, magától az, amelyik a programban van
  turnTab() {
    const A = this.app; if (!A.isMT()) return !A.isMill();
    if (this.mtTab && this.mtTab.m === A.machine().id) return this.mtTab.v === 'turn';
    const t = A.timeline && A.timeline.ch.L; return !t || !t.res.trace.length || t.res.trace.some(isTurning) || !t.res.trace.some(e => e.tool);
  }
  drawToolSwitch() {
    const sw = $('#ttSw'), on = this.app.isMT() && this.v.dock === 'ttab', tt = this.turnTab(); sw.classList.toggle('hidden', !on); if (!on) return;
    sw.innerHTML = [['turn', 'Esztergakések'], ['mill', 'Marók, fúrók']].map(([k, n]) => `<button type="button" class="chip ${(k === 'turn') === tt ? 'on' : ''}" aria-pressed="${(k === 'turn') === tt}" data-k="${k}">${n}</button>`).join('');
    sw.querySelectorAll('button').forEach(b => b.onclick = () => { this.mtTab = { m: this.app.machine().id, v: b.dataset.k }; this.layout(); this.renderDock(); });
    for (const [k, v] of [['ltool', tt], ['macro', !tt]]) $(`#dockBody > [data-dock=${k}]`).classList.toggle('off', !v);
  }
  renderDock() {
    const A = this.app, k = this.v.dock || 'block'; if (!this.dockOpen) return;
    this.drawToolSwitch(); const tt = k === 'ttab' && this.turnTab();
    if (tt) (this.lt ||= new LatheTools(A)).render($('#dockLtool'));
    if (k === 'macro' || (k === 'ttab' && !tt)) { A.grid.tab = k === 'ttab' ? 'tools' : 'vars'; A.grid.open(A.activeSides().includes(A.grid.side) ? A.grid.side : A.activeSides()[0]); } else if (A.grid && A.grid.visible()) A.grid.close();
    if (k === 'tools') {
      const sum = toolSummary(A);
      $('#dockTools').innerHTML = sum.length ? `<div class="cols">${sum.map(c => `<div>${sum.length > 1 ? `<h3>${esc(c.label)}</h3>` : ''}${c.groups.map(g => `<button type="button" class="row" data-t="${g.t0}"><b>${esc(g.tool)}</b><span>${esc(g.name.replace(/^T\d+\s*/i, ''))}</span><span class="mu">${esc([...g.S].join(', '))}</span><span class="num">${fmtTime(g.t1 - g.t0)}</span></button>`).join('')}</div>`).join('')}</div><button type="button" class="btn" id="dkList">Részletes lista, beállítólap</button>` : '<p>Nyiss meg egy programot, és itt látod, melyik szerszám mennyi ideig dolgozik.</p>';
      $('#dockTools').querySelectorAll('[data-t]').forEach(b => b.onclick = () => { A.pause(); A.focusLine = null; A.setTime(+b.dataset.t + 1e-6); });
      const l = $('#dkList'); if (l) l.onclick = () => A.action('tools');
    }
    if (k === 'sub') {
      $('#dockSub').innerHTML = `<div class="cols">${A.activeSides().map(s => {
        const d = A.docs[s], text = A.docText(d), loc = A.inFileNums(text), called = [...(d.subCalls || [])];
        return `<div>${A.activeSides().length > 1 ? `<h3>${s === 'L' ? 'Bal' : 'Jobb'}</h3>` : ''}${called.length ? called.map(n => { const m = d.manualSubs.get(n), f = d.subs && d.subs.get(n), ok = m || f || loc.has(n), nm = typeof n === 'string' ? `<${n}>` : 'O' + String(n).padStart(4, '0'); return `<button type="button" class="row" data-s="${s}" data-n="${esc(n)}"><b>${esc(nm)}</b><span class="${ok ? '' : 'bad'}">${m ? 'kézzel betöltve' : loc.has(n) ? 'ugyanebben a fájlban' : f ? esc(f.label || 'megvan') : 'hiányzik, a rajzból kimarad'}</span></button>`; }).join('') : `<p>${d.loaded ? 'Ez a program nem hív alprogramot.' : 'Nincs megnyitott program.'}</p>`}<button type="button" class="btn" data-m="${s}">Alprogramok kezelése</button></div>`;
      }).join('')}</div>`;
      $('#dockSub').querySelectorAll('[data-n]').forEach(b => b.onclick = () => { const n = /^\d+$/.test(b.dataset.n) ? +b.dataset.n : b.dataset.n, d = A.docs[b.dataset.s]; if (b.querySelector('.bad')) A.openSubPanel(b.dataset.s); else { void d; (this.phone && this.foldDock(), A).openSubForEdit(b.dataset.s, n); } });
      $('#dockSub').querySelectorAll('[data-m]').forEach(b => b.onclick = () => A.openSubPanel(b.dataset.m));
    }
    if (k === 'warn') {
      const W = A.warningList(), refs = A.missingRefs(), two = A.activeSides().length > 1;
      $('#dockWarn').innerHTML = (refs.length ? `<div class="need"><span><b>Nincs megadva a referenciapont (G28)${two ? `: ${refs.map(s => (s === 'L' ? 'bal' : 'jobb')).join(' és ')} oldal` : ''}.</b> Gépenként egyszer kell, addig a G28 mozgás nem látszik.</span><button type="button" class="btn pri" id="dkRef">Megadás</button></div>` : '')
        + W.map((w, i) => `<button type="button" class="row" data-i="${i}"><b>${two ? (w.s === 'L' ? 'Bal ' : 'Jobb ') : ''}${w.line + 1}. sor</b><span>${esc(w.msg)}</span></button>`).join('') + (W.length || refs.length ? '' : '<p>Nem találtam gyanús részt a programban. A gépen ettől még ellenőrizd.</p>');
      const r = $('#dkRef'); if (r) r.onclick = () => A.action('ref');
      $('#dockWarn').querySelectorAll('[data-i]').forEach(b => b.onclick = () => { const w = W[+b.dataset.i]; this.v.codeTab = w.s; if (this.phone) this.dockUp = false; this.layout(); A.editors[w.s].setPickLine(w.line, true); });
    }
  }
  // a futó mondat adatai: csatornánként { cím, mondat, mezők }
  blockData() {
    const A = this.app, tl = A.timeline; if (!tl) return [];
    return tl.sides.map(s => {
      const st = stateAt(tl.ch[s], A.time); if (!st) return null;
      const e = st.e, two = tl.sides.length > 1, title = two ? (A.isMT() ? (s === 'L' ? 'Felső fej' : 'Alsó revolver') : s === 'L' ? 'Bal' : 'Jobb') : '';
      const mv = motionNow(e, st), mot = ['Gyorsjárat', 'Előtolás', 'Ív (G2)', 'Ív (G3)'][mv] || '';
      let say = `${e.line + 1}. sor${e.n != null ? `, N${e.n}` : ''}: ${st.waiting ? `vár a másik oldalra, M${e.sync}` : e.segs.length ? mot.toLowerCase() : 'nincs mozgás'}`;
      if (e.tool) say += `, ${shortT(e.tool)} ${(e.toolName || '').replace(/^T\d+\s*/i, '')}`.trimEnd();
      if (e.warn) say += `. ${e.warn}`;
      if (e.alarm) say = `${e.line + 1}. sor: kiáll, #3000=${e.alarm.code ?? ''} ${e.alarm.msg}`;
      const hold = tl.stop && tl.stop.held[s]; if (hold && st.finished) say = `${e.line + 1}. sor: áll, a másik oldal M${hold.code} kódjára vár`;
      const F = [];
      if (!A.isMill()) {
        if (st.pos) F.push(['X', n3(2 * st.pos.r), 'mm, átmérő'], ['Z', n3(st.pos.z), 'mm']);
        const t = e.S && st.pos ? techAt(e, st.pos.r) : null;
        if (t) F.push(['Fordulat', Math.round(t.rpm), e.spMode === 96 && e.maxRpm ? `1/perc, legfeljebb ${e.maxRpm}` : '1/perc', 'n'], ['Vágósebesség', fmt(t.vc, 0), 'm/perc', 'Vc'], ['Előtolás', mv === 0 ? 'gyors' : num(e.F || 0), mv === 0 ? 'G0' : e.feedMode === 98 ? 'mm/perc' : `mm/ford, ${Math.round(t.fmin)} mm/perc`, 'F']);
      } else if (st.pos) {
        const w = A.millWork(st.pos, e.wcs, e), MT = A.isMT(), xs = MT ? e.xs || (A.docs.L.res && A.docs.L.res.xScale) || 0.5 : 1;
        F.push(['X', n3(w.x / xs), xs !== 1 ? 'mm, átmérő' : 'mm'], ['Y', n3(w.y), 'mm'], ['Z', n3(w.z), 'mm'], [MT ? 'B, C' : 'A, C', `${(MT ? w.b : w.a).toFixed(1)}° ${w.c.toFixed(1)}°`, A.wcsLabel(e.wcs)]);
        if (e.S) F.push(['Fordulat', fmt(e.S, 0), e.css ? 'Vc, m/perc' : '1/perc', 'S']); if (e.F) F.push(['Előtolás', e.motion === 0 ? 'gyors' : num(e.F), 'F', 'F']);
      }
      return { s, title, say, F, warn: !!e.warn || st.waiting };
    }).filter(Boolean);
  }
  // a futó mondat adatai (buborék): a szerszám mellett, lent a Mondat fülön, vagy sehol
  tipItems() {
    const v = this.v, now = v.showLabels ? (v.boxFix ? 'fix' : 'tool') : v.tipDock ? 'dock' : 'off';
    const set = k => () => {
      v.showLabels = k === 'tool' || k === 'fix'; v.boxFix = k === 'fix'; v.tipDock = k === 'dock';
      if (k === 'dock') this.openDock('block'); else this.layout();
      this.app.renderViews(); this.save();
    };
    return [['tool', 'A szerszám mellett', 'Buborék a szerszám mellett'], ['fix', 'Rögzítve a rajzon (húzható)', 'Buborék rögzítve a rajzon, húzható'], ['dock', 'Lent, a Mondat fülön', 'Buborék helyett lent, a Mondat fülön'], ['off', 'Kikapcsolva', 'Buborék kikapcsolva']].map(([k, n, long]) => ({ n, long, on: now === k, run: set(k) }));
  }
  renderBlock() {
    const mini = $('#miniDro'), ph = this.phone, big = this.dockOpen && (this.v.dock || 'block') === 'block'; if (!ph && !big) return;
    const D = this.blockData();
    if (ph) mini.innerHTML = D.map(d => `<div>${d.title ? `<b class="t">${d.title}</b>` : ''}${d.F.filter(f => f[0] !== 'Vágósebesség').slice(0, 4).map(f => `<span><small>${f[3] || f[0]}</small>${f[1]}</span>`).join('')}</div>`).join('');
    if (big) $('#dockBlock').innerHTML = D.length ? D.map(d => `<div class="blk"><div class="say">${d.title ? `<b>${d.title}</b> ` : ''}${esc(d.say)}</div><div class="dro">${d.F.map(f => `<div><small>${f[0]}</small><b>${f[1]}</b><small>${f[2]}</small></div>`).join('')}</div></div>`).join('') : `<div class="start"><p>Nyiss meg egy programot, vagy húzd ide a fájlt. A gépet fent választod ki, abból jön a nézet és a revolverek száma.</p><button type="button" class="btn pri" data-a="open">Program megnyitása</button><button type="button" class="btn" data-a="sample">Példaprogram</button></div>`;
    if (big && !D.length) { const A = this.app; $('#dockBlock [data-a=open]').onclick = () => A.action('open' + A.focusSide()); $('#dockBlock [data-a=sample]').onclick = () => A.action('sample'); }
  }

  // ---------- Apróságok ----------
  updateMode() { const A = this.app, b = $('#btnMeasure'); const m = A.mode === 'measure' || A.mode === 'zero', d = $('#btnEdit'); if (b) { b.classList.toggle('on', m); b.textContent = m ? 'Mérés vége' : 'Mérés'; } if (d) { d.classList.toggle('on', A.mode === 'edit'); d.setAttribute('aria-pressed', A.mode === 'edit'); } }
  updateHist() { const A = this.app, ed = A.editors && A.editors[A.activeSides().includes(A.lastEdSide) ? A.lastEdSide : A.activeSides()[0]]; if (!ed || !$('#btnUndo')) return; $('#btnUndo').disabled = !ed.canUndo(); $('#btnRedo').disabled = !ed.canRedo(); }
  hideToast() { const T = $('#toast'); if (T) T.classList.remove('show', 'on'); }
  toast(t) {
    const T = $('#toast'); if (!t || t === '—' || !T) return;
    T.textContent = t; T.classList.add('on'); clearTimeout(this.tt); this.tt = setTimeout(() => T.classList.remove('on'), Math.min(9000, 2600 + t.length * 45));
  }
  banner(text, btns) {
    const B = $('#banner'); B.innerHTML = `<span>${esc(text)}</span>`; B.classList.remove('hidden');
    btns.forEach(([n, f], i) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn' + (i === btns.length - 1 ? ' pri' : ''); b.textContent = n; b.onclick = () => { f(); if (i === btns.length - 1) B.classList.add('hidden'); }; B.append(b); });
  }
  keysHelp() {
    const R = [['F5 vagy szóköz', 'lejátszás, megállítás (a szóköz akkor, ha épp nem a kódba írsz)'], ['Shift+F5', 'vissza a program legelejére'], ['F10, Shift+F10', 'következő, előző mondat'], ['F9', 'a kurzor sorának kiértékelése'], ['Ctrl+K', 'művelet keresése'], ['Ctrl+G', 'ugrás sorra vagy N számra'], ['Ctrl+S', 'a projekt mentése'], ['Ctrl+Shift+S', 'csak a program mentése'], ['Ctrl+O, Ctrl+N', 'megnyitás, új program'], ['Ctrl+Z, Ctrl+Y', 'visszavonás, újra'], ['Ctrl+F', 'keresés és csere a kódban'], ['Ctrl+E', 'a pálya szerkesztése a rajzon'], ['K', 'szerkesztés közben: kijelölés be / ki (kikapcsolva rögzítve van)'], ['Ctrl+A, Ctrl + kattintás, F', 'a nyersdarab rajzolójában: minden pont, több pont kijelölése, teljes képernyő'], ['O', 'szerkesztés közben: offset, nagyobb vagy kisebb kontúr'], ['X, Y, Z', 'szerkesztés közben: a kijelölt rész eltolása számmal'], ['Ctrl+Tab', 'következő fül'], ['Ctrl+W, Ctrl+Q', 'a program, minden program bezárása'], ['Ctrl + és Ctrl −', 'betűméret a kódban'], ['Esc', 'mérés vége, kijelölés törlése']];
    const M = [['Húzás', 'mozgatás'], ['Görgő, két ujj széthúzása', 'nagyítás'], ...(this.app.settings.view.mouse === 'cad' ? [['Jobb gombbal húzás', 'mozgatás'], ['Lenyomott görgővel húzás, két ujjal húzás', 'térbeli forgatás'], ['Shift + lenyomott görgővel húzás', 'forgatás a síkban']] : [['Jobb gombbal húzás, két ujjal húzás', 'térbeli forgatás'], ['Shift + jobb gombbal húzás', 'forgatás a síkban']]), ['Kattintás a pályán', 'kijelöli a sort a kódban'], ['Dupla kattintás a pályán', 'a szimuláció és a kód is odaugrik'], ['Dupla kattintás máshol', 'illesztés'], ['Dupla kattintás szerkesztés közben', 'az egész összefüggő kontúr kijelölése'], ['Jobb klikk, hosszú nyomás', 'menü'], ['Dupla kattintás a kódban', 'a szimuláció odaugrik'], ['Két ujj a kódban', 'betűméret'], ['Fájl behúzása az ablakba', 'megnyitás új fülön']];
    const tb = r => `<table class="kbd">${r.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table>`;
    this.app.dialog({ title: 'Billentyűk és mozdulatok', body: `<h4>Billentyűk</h4>${tb(R)}<h4>A rajzon és a kódban</h4>${tb(M)}`, buttons: [['Bezár', 'ok', true]] });
  }

  // ---------- Számológép ----------
  openCalc(k) {
    const P = $('#calcPanel'), A = this.app; P.classList.remove('hidden'); $('#colorPanel').classList.add('hidden');
    P.querySelectorAll('[data-calc]').forEach(b => b.classList.toggle('on', b.dataset.calc === k));
    const box = document.createElement('div'); P.querySelector('.ev-body').replaceChildren(box);
    if (k === 'cut') mountCutCalc(box, A);
    else mountCalculator(box, A, t => { const ed = A.editors[A.focusSide()], v = ed.view, s = v.state.selection.main; v.dispatch({ changes: { from: s.from, to: s.to, insert: t }, selection: { anchor: s.from + t.length } }); this.toast(`Beszúrva: ${t}`); this.closeCalcOnPhone(); }).focus();
  }
  closeCalcOnPhone() { if (this.phone) $('#calcPanel').classList.add('hidden'); }

  // ---------- Színek: élő oldalsó panel ----------
  setTheme(k, sys = false) { const S = this.app.settings; S.sys = sys; S.theme = k; S.lineMode = null; S.font = null; this.applyColors(); this.save(); }
  // stílus: forma, betű, fejléc; a hozzá illő színvilággal együtt vált, utána a színek külön is cserélhetők
  setStyle(k, light) { const S = this.app.settings; S.uiStyle = k; this.setTheme(themeFor(k, S.sys ? sysDark() : !light), S.sys); this.layout(); this.app.views.forEach(v => v.resize()); }
  // a rendszer sötét vagy világos beállítását követi
  followSystem() { const S = this.app.settings; if (S.theme && THEMES[S.theme] && THEMES[S.theme].xp === 'klasszik') S.uiStyle = 'xp'; this.setTheme(themeFor(S.uiStyle, sysDark()), true); this.layout(); this.app.views.forEach(v => v.resize()); }
  get menubarOn() { return this.v.menubar !== false; }
  watchSystem() { const m = matchMedia('(prefers-color-scheme: dark)'); m.addEventListener('change', () => { if (this.app.settings.sys) this.applyColors(); }); }
  applyColors() { const A = this.app; A.theme = applyThemeCss(A.settings); A.renderViews(); A.editors.L.refresh(); A.editors.R.refresh(); this.updateCube(); }
  openColors(only = '') {
    const P = $('#colorPanel'), A = this.app, S = A.settings; P.classList.remove('hidden'); $('#calcPanel').classList.add('hidden');
    const draw = () => {
      const top = P.querySelector('.sp-body')?.scrollTop || 0, open = only ? [only] : [...P.querySelectorAll('details[open]')].map(d => d.dataset.g), cur = resolveTheme(S), st = cur.xp === 'klasszik' ? 'xp' : cur.ui || S.uiStyle === 'xp' ? '' : S.uiStyle || 'chipline', dk = document.documentElement.style.colorScheme === 'dark', user = Object.entries(S.userThemes || {}), n = Object.keys(S.colors || {}).length;
      const card = (k, t) => { const c = resolveTheme({ ...S, theme: k, colors: {} }).colors; return `<button type="button" class="th ${k === S.theme ? 'on' : ''}" data-th="${esc(k)}" style="background:${c.uiPanel};color:${c.uiText}"><i style="background:${c.simBg1}"><u style="background:${c.feed}"></u><u style="background:${c.rapid}"></u><u style="background:${c.uiAccent}"></u></i><span>${esc(t.name)}</span></button>`; };
      const grp = (g, inner, on) => `<details data-g="${esc(g)}" ${on ? 'open' : ''}><summary>${esc(g)}</summary>${inner}</details>`, isOpen = g => (P.dataset.ready || only ? open.includes(g) : /^(LemonNC|Asztali környezetek|Saját színvilágok)$/.test(g));
      P.innerHTML = `<div class="mp-head"><b>Stílus és színek</b><span class="flex"></span><button type="button" class="ib" data-close aria-label="Bezárás">${icon('close')}</button></div><div class="sp-body">
        <h3>Stílus</h3><div class="sts">${STYLES.map(([k, n, d, l]) => { const c = THEMES[dk ? d : l].colors; return `<button type="button" class="st st-${k} ${st === k ? 'on' : ''}" data-st="${k}" aria-pressed="${st === k}"><i style="background:${c.uiBg};--p:${c.uiPanel};--a:${c.uiAccent};--b:${c.uiBorder}"><u></u><u></u><u></u></i><span>${n}</span></button>`; }).join('')}</div>
        <div class="st-l"><button type="button" class="btn ${S.sys ? 'on' : ''}" data-sl="sys" aria-pressed="${!!S.sys}" title="Sötét vagy világos, ahogy a gépeden vagy a telefonodon be van állítva">Rendszer szerint</button><button type="button" class="btn ${!S.sys && dk ? 'on' : ''}" data-sl="">Sötét</button><button type="button" class="btn ${!S.sys && !dk ? 'on' : ''}" data-sl="1">Világos</button></div>
        <h3>Színvilág</h3>
        ${user.length ? grp('Saját színvilágok', `<div class="ths">${user.map(([k, t]) => card(k, t)).join('')}</div>`, isOpen('Saját színvilágok')) : ''}
        ${THEME_GROUPS.map(([g, ks]) => grp(g, `<div class="ths">${ks.filter(k => THEMES[k]).map(k => card(k, THEMES[k])).join('')}</div>`, isOpen(g))).join('')}
        <h3>Minden szín külön</h3><p>${n ? `${n} szín saját értéken van. Ezek színvilág-váltáskor is megmaradnak.` : 'Bármelyik színt átírhatod, azonnal látszik az eredmény.'}</p>
        ${Object.entries(COLOR_GROUPS).map(([g, ks]) => grp(g + ' színei', ks.map(k => `<div class="cr ${S.colors[k] ? 'own' : ''}"><label><input type="color" data-c="${k}" value="${/^#[0-9a-f]{6}$/i.test(cur.colors[k]) ? cur.colors[k] : '#808080'}"><span>${esc(COLOR_LABELS[k] || k)}</span></label>${S.colors[k] ? `<button type="button" class="ib" data-r="${k}" aria-label="${esc(COLOR_LABELS[k] || k)} visszaállítása" title="Vissza a színvilág színére">${icon('undo')}</button>` : ''}</div>`).join('') + (ks.includes('simNew') ? `<label class="cr-f"><input type="checkbox" data-fresh ${S.view.freshAll ? 'checked' : ''}><span>A most megmunkált felület mindig kapjon külön színt. Kikapcsolva csak akkor, ha a nyersdarab előző megmunkálásból való.</span></label>` : ''), isOpen(g + ' színei'))).join('')}
        <label class="cr-l">A kód színezése<select data-lm>${[['', 'A színvilág szerint'], ['motion', 'Teljes sor a mozgás színével'], ['token', 'Kódonként külön']].map(([k, t]) => `<option value="${k}" ${(S.lineMode || '') === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        </div><div class="mp-foot"><button type="button" class="btn pri" data-save>Mentés saját színvilágként</button>${n ? '<button type="button" class="btn" data-reset>Saját színek törlése</button>' : ''}${(S.userThemes || {})[S.theme] ? '<button type="button" class="btn" data-del>Ez a színvilág törlése</button>' : ''}</div>`;
      P.dataset.ready = '1'; P.querySelector('.sp-body').scrollTop = top; if (only) { const d = [...P.querySelectorAll('details')].find(q => q.dataset.g === only); if (d) d.scrollIntoView({ block: 'start' }); only = ''; }
      P.querySelector('[data-fresh]').onchange = e => { S.view.freshAll = e.target.checked; this.save(); A.renderViews(); };
      this.draggable(P);
      P.querySelector('[data-close]').onclick = () => { P.classList.add('hidden'); delete P.dataset.ready; };
      P.querySelectorAll('[data-st]').forEach(b => b.onclick = () => { this.setStyle(b.dataset.st, document.documentElement.style.colorScheme === 'light'); draw(); });
      P.querySelectorAll('[data-sl]').forEach(b => b.onclick = () => { const v = b.dataset.sl; if (v === 'sys') this.followSystem(); else this.setTheme(themeFor(st || (cur.xp ? 'xp' : 'chipline'), !v)); draw(); });
      P.querySelectorAll('[data-th]').forEach(b => b.onclick = () => { this.setTheme(b.dataset.th); draw(); });
      P.querySelectorAll('[data-c]').forEach(i => { i.oninput = () => { S.colors[i.dataset.c] = i.value; this.applyColors(); }; i.onchange = () => { this.save(); draw(); }; });
      P.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { delete S.colors[b.dataset.r]; this.applyColors(); this.save(); draw(); });
      P.querySelector('[data-lm]').onchange = e => { S.lineMode = e.target.value || null; this.applyColors(); this.save(); };
      const q = s => P.querySelector(s);
      q('[data-save]').onclick = async () => {
        const name = await A.prompt('Saját színvilág', 'A színvilág neve', ''); if (!name || !name.trim()) return;
        const t = resolveTheme(S), k = 'sajat-' + Date.now().toString(36); S.userThemes = { ...(S.userThemes || {}), [k]: { name: name.trim(), lineMode: t.lineMode, font: t.font, colors: { ...t.colors }, ui: t.ui, xp: t.xp, simLineText: t.simLineText } };
        S.sys = false; S.theme = k; S.colors = {}; this.applyColors(); this.save(); draw(); this.toast(`Elmentve: ${name.trim()}`);
      };
      if (q('[data-reset]')) q('[data-reset]').onclick = () => { S.colors = {}; this.applyColors(); this.save(); draw(); };
      if (q('[data-del]')) q('[data-del]').onclick = async () => { if (!(await A.confirm('Színvilág törlése', `Törlöd ezt a saját színvilágot: <b>${esc(S.userThemes[S.theme].name)}</b>?`))) return; delete S.userThemes[S.theme]; S.theme = 'acel'; this.applyColors(); this.save(); draw(); };
    };
    draw();
  }
}
