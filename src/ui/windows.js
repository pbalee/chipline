// Ablakok közös viselkedése: vonszolás a fejlécnél fogva, és a telefon Vissza gombja (mindig a legfelső dolgot zárja be).
const place = new Map();   // hova húzta a felhasználó az azonos nevű ablakot (a program bezárásáig)

export function dragWindow(win, head, key) {
  const wide = () => window.innerWidth >= 600;            // telefonon az ablak a teljes szélességet kitölti
  const put = (x, y) => {
    const z = parseFloat(document.documentElement.style.zoom) || 1, W = innerWidth / z, H = innerHeight / z, w = win.offsetWidth;
    x = Math.max(120 - w, Math.min(W - 120, x)); y = Math.max(0, Math.min(H - 44, y));   // a fejlécből mindig marad elérhető rész
    Object.assign(win.style, { inset: 'auto', left: x + 'px', top: y + 'px', margin: '0' }); if (key) place.set(key, [x, y]);
  };
  head.classList.add('dragh');
  head.addEventListener('pointerdown', e => {
    if (!wide() || e.button || e.target.closest('button, input, select, textarea, a, label')) return;
    const z = parseFloat(document.documentElement.style.zoom) || 1, r = win.getBoundingClientRect(), ox = e.clientX / z - r.left / z, oy = e.clientY / z - r.top / z;
    head.setPointerCapture(e.pointerId);
    const mv = ev => put(ev.clientX / z - ox, ev.clientY / z - oy);
    const up = () => { head.removeEventListener('pointermove', mv); head.removeEventListener('pointerup', up); head.removeEventListener('pointercancel', up); };
    head.addEventListener('pointermove', mv); head.addEventListener('pointerup', up); head.addEventListener('pointercancel', up);
  });
  // dupla kattintás a fejlécen: vissza az eredeti helyére
  head.addEventListener('dblclick', e => { if (e.target.closest('button, input, select')) return; for (const k of ['inset', 'left', 'top', 'margin']) win.style[k] = ''; if (key) place.delete(key); });
  const p = key && place.get(key); if (p && wide()) put(...p);
}

const seen = el => el && !el.classList.contains('hidden') && el.getClientRects().length > 0;
// a legfelső nyitott dolog bezárása; igaz, ha volt mit
export function closeTop(app) {
  if (app.shell && app.shell.numpad && app.shell.numpad.open) { app.shell.numpad.press('ok'); return true; }
  const dl = [...document.querySelectorAll('dialog[open]')].pop();
  if (dl) { if (dl.dispatchEvent(new Event('cancel', { cancelable: true })) && dl.open) dl.close(); return true; }
  const sh = app.shell;
  if (sh && sh.pop) { sh.closePopups(); return true; }
  for (const id of ['machineList', 'menu']) { const m = document.getElementById(id); if (seen(m)) { m.classList.add('hidden'); return true; } }
  if (app.cmpView) { app.cmpView.close(); return true; }
  if (app.cof && app.cof.cancelPick()) return true;
  for (const [id, btn] of [['cofPanel', '#cofClose'], ['evalPanel', '#evClose'], ['calcPanel', '[data-close]'], ['colorPanel', '[data-close]'], ['macroPanel', '[data-a=close]']]) {
    const p = document.getElementById(id); if (!seen(p) || p.closest('#dock')) continue;
    const b = p.querySelector(btn); if (b) b.click(); else p.classList.add('hidden'); return true;
  }
  if (sh && sh.keypad && sh.keypad.open) { sh.keypad.hide(); return true; }
  if (sh && sh.phone && sh.dockOpen) { sh.foldDock(); return true; }
  if (app.mode !== 'info') { app.setMode('info'); return true; }
  return false;
}
