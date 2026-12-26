import { openPhotoImport } from '../ui/ocr.js';
// Fejlesztői önteszt a Windows-változathoz (csak CHIPLINE_SELFTEST=1 környezeti változóval fut).
// felület: tiltott betöltés (CSP), betűk, licencjegyzék, fényképes beolvasás mindkét felismerővel
const csp = []; document.addEventListener('securitypolicyviolation', e => csp.push(`${e.effectiveDirective} ${e.blockedURI}`));
export async function uiTest(app) {
  const out = [], warn = [], w0 = console.warn; console.warn = (...a) => { warn.push(a.map(x => (x && x.message) || String(x)).join(' ')); w0.apply(console, a); };
  const wait = async (fn, ms) => { const t = Date.now(); while (Date.now() - t < ms) { const v = fn(); if (v) return v; await new Promise(r => setTimeout(r, 200)); } return null; };
  const cv = document.createElement('canvas'); cv.width = 900; cv.height = 330; const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, 900, 330); c.fillStyle = '#000'; c.font = 'bold 44px monospace'; ['G0 X60. Z2.', 'G1 X40. F0.25', 'Z-35.5', 'M30'].forEach((t, i) => c.fillText(t, 40, 70 + i * 70));
  document.querySelectorAll('dialog[open]').forEach(d => d.close()); openPhotoImport(app);
  const d = document.querySelector('.ocr-dlg'), inp = d.querySelector('[data-pick]'), dt = new DataTransfer(); dt.items.add(new File([await new Promise(r => cv.toBlob(r))], 'proba.png', { type: 'image/png' })); inp.files = dt.files; inp.dispatchEvent(new Event('change'));
  [...d.querySelectorAll('.dlg-foot button')].find(b => b.value === 'go').click();
  const L = await wait(() => { const q = document.querySelectorAll('.ocr-lines input'); return q.length ? [...q].map(x => x.value) : null; }, 150000);
  out.push('beolvasás: ' + (L ? L.join(' | ') : 'NEM SIKERÜLT ' + (d.querySelector('[data-prog] span') || {}).textContent), 'második olvasat: ' + (document.querySelector('.ocr-lines input') || {}).title);
  document.querySelectorAll('dialog[open]').forEach(q => q.close()); console.warn = w0;
  out.push('figyelmeztetés: ' + (warn.join(' / ') || 'nincs'), 'tiltott betöltés: ' + (csp.join(' / ') || 'nincs')); return out;
}
export async function run(app) {
  const n = window.cncNative, out = [];
  const t = async (name, fn) => { try { const v = await fn(); out.push(`${name}: ENGEDVE ${JSON.stringify(v).slice(0, 60)}`); } catch (e) { out.push(`${name}: tiltva (${String(e).slice(0, 70)})`); } };
  out.push('platform: ' + app.platform.constructor.name + ' / ' + n.kind);
  const def = await n.defaultFolder(); out.push('alapmappa: ' + def);
  const own = n.join(def, 'CNC-Editor', 'teszt');
  await t('saját mappa írás+olvasás (latin1 ő ű Ø)', async () => { await n.mkdirp(own); await n.writeFile(n.join(own, 'a.nc'), 'O1 (Ø50 ÁÉ)\n'); return n.readFile(n.join(own, 'a.nc')); });
  await t('listDir', () => n.listDir(own));
  await t('settings utf8', async () => { await n.writeFile(n.join(def, 'CNC-Editor', 's.json'), '{"a":"őű"}', 'utf8'); return n.readFile(n.join(def, 'CNC-Editor', 's.json'), 'utf8'); });
  await t('/etc/passwd', () => n.readFile('/etc/passwd'));
  await t('.. kiszökés', () => n.readFile(n.join(def, 'CNC-Editor') + '/../../../etc/passwd'));
  await t('home más része', () => n.writeFile(n.join(def, 'kint.txt'), 'x'));
  await t('config', async () => { await n.setConfig({ x: 1 }); return n.getConfig(); });
  await t('licencjegyzék', async () => (await n.readAppFile('THIRD-PARTY-NOTICES.txt')).slice(0, 25));
  out.push('join/dirname: ' + n.join('/a/b', '../c', 'd') + ' ' + n.dirname('/x/y/z.nc') + ' ' + n.basename('/x/y/z.nc'));
  out.push('szerkesztő: ' + (app.editors.L ? 'van' : 'nincs') + ', fülek: ' + app.tabs.L.length);
  try { out.push(...await uiTest(app)); } catch (e) { out.push('FELÜLETTESZT HIBA: ' + (e && e.message || e)); }
  await window.__TAURI__.core.invoke('selftest_report', { text: out.join('\n') });
}
