// CNC-billentyűzet érintőképernyőre: a telefon billentyűzete helyett a G-kódhoz szabott gombok.
import { deleteCharBackward, cursorCharLeft, cursorCharRight, cursorLineUp, cursorLineDown } from '@codemirror/commands';

// 7 oszlop: bal oldalt címek, jobbra számok
const LATHE = [
  ['G', 'M', 'X', 'Z', '7', '8', '9'],
  ['T', 'S', 'U', 'W', '4', '5', '6'],
  ['F', 'R', 'I', 'K', '1', '2', '3'],
  ['N', 'P', 'Q', '#', '-', '0', '.'],
];
const MILL = [
  ['G', 'M', 'X', 'Y', '7', '8', '9'],
  ['T', 'S', 'Z', 'R', '4', '5', '6'],
  ['F', 'H', 'I', 'J', '1', '2', '3'],
  ['N', 'P', '#', 'C', '-', '0', '.'],
];
const MORE = [
  ['A', 'B', 'C', 'D', 'E', 'H', 'J'],
  ['K', 'L', 'O', 'Q', 'V', 'Y', '%'],
  ['(', ')', '[', ']', '=', '+', '*'],
  ['/', ';', '<', '>', ',', 'IF', 'GOTO'],
];
const ICON = {
  del: '<path d="M9 5h11v14H9l-6-7zM12 9l5 6M17 9l-5 6"/>', enter: '<path d="M20 5v8H5M9 9l-4 4 4 4"/>',
  left: '<path d="M15 5l-7 7 7 7"/>', right: '<path d="M9 5l7 7-7 7"/>', up: '<path d="M5 15l7-7 7 7"/>', down: '<path d="M5 9l7 7 7-7"/>',
  undo: '<path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/>',
};
const svg = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg>`;

export class Keypad {
  constructor(app, root) {
    this.app = app; this.root = root; this.more = false; this.ed = null; this.os = false;
    // a gomb ne vegye el a fókuszt a szerkesztőtől
    root.addEventListener('pointerdown', e => {
      const b = e.target.closest('button'); if (!b) return;
      e.preventDefault(); this.press(b.dataset.k); if (navigator.vibrate) navigator.vibrate(6);
      if (/^(del|left|right|up|down)$/.test(b.dataset.k)) { this.stop(); this.t = setTimeout(() => { this.iv = setInterval(() => this.press(b.dataset.k), 55); }, 380); }
    });
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) root.addEventListener(ev, () => this.stop());
    // képernyőolvasó, billentyűzet: valódi kattintás is működjön (érintésnél a pointerdown már lefutott)
    root.addEventListener('click', e => { const b = e.target.closest('button'); if (b && e.detail === 0) this.press(b.dataset.k); });
  }
  stop() { clearTimeout(this.t); clearInterval(this.iv); }
  get open() { return !this.root.classList.contains('hidden'); }
  show(ed) {
    this.ed = ed; this.os = false; this.mode(ed, 'none'); this.render();
    this.root.classList.remove('hidden'); document.body.classList.add('kp-open'); this.app.shell.layout();
    ed.view.focus(); setTimeout(() => ed.scrollToLine(ed.currentLine(), false), 60);
  }
  hide() {
    if (!this.open) return;
    this.stop(); this.root.classList.add('hidden'); document.body.classList.remove('kp-open'); this.app.shell.layout();
  }
  // a rendszer billentyűzete csak kérésre jöjjön elő
  mode(ed, m) { ed.setInputMode(m); }
  render() {
    const rows = this.more ? MORE : this.app.isMill() ? MILL : LATHE;
    const key = k => `<button type="button" data-k="${k.replace('<', '&lt;').replace('>', '&gt;')}" class="${/^[\d.\-]$/.test(k) ? 'num' : k.length > 2 ? 'long' : ''}">${k.replace('<', '&lt;').replace('>', '&gt;')}</button>`;
    this.root.innerHTML = `<div class="kp-bar"><button type="button" data-k="undo" aria-label="Visszavonás">${svg('undo')}</button><button type="button" data-k="up" aria-label="Fel">${svg('up')}</button><button type="button" data-k="down" aria-label="Le">${svg('down')}</button><button type="button" data-k="left" aria-label="Balra">${svg('left')}</button><button type="button" data-k="right" aria-label="Jobbra">${svg('right')}</button><button type="button" data-k="os" class="txt">Telefoné</button><button type="button" data-k="done" class="txt pri">Kész</button></div>
      <div class="kp-grid">${rows.flat().map(key).join('')}
      <button type="button" data-k="more" class="w2">${this.more ? 'G X Z' : 'A–Z ( )'}</button><button type="button" data-k=" " class="w2">szóköz</button><button type="button" data-k="enter" class="w2" aria-label="Új sor">${svg('enter')}</button><button type="button" data-k="del" aria-label="Törlés">${svg('del')}</button></div>`;
  }
  press(k) {
    const ed = this.ed, v = ed && ed.view; if (!v) return;
    if (k === 'more') { this.more = !this.more; return this.render(); }
    if (k === 'done') { this.hide(); v.contentDOM.blur(); return; }
    if (k === 'os') { this.hide(); this.mode(ed, 'text'); v.contentDOM.blur(); setTimeout(() => v.focus(), 40); return; }
    if (k === 'undo') return ed.undo();
    const cmd = { del: deleteCharBackward, left: cursorCharLeft, right: cursorCharRight, up: cursorLineUp, down: cursorLineDown }[k];
    if (cmd) { cmd(v); return; }
    const t = k === 'enter' ? '\n' : k, s = v.state.selection.main;
    v.dispatch({ changes: { from: s.from, to: s.to, insert: t }, selection: { anchor: s.from + t.length }, scrollIntoView: true, userEvent: 'input.type' });
    if (this.more && !/^[ ()[\]=+*/]$/.test(t)) { this.more = false; this.render(); }
  }
}
