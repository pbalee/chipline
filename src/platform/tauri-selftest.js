// Fejlesztői önteszt a Windows-változathoz (csak CHIPLINE_SELFTEST=1 környezeti változóval fut).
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
  await window.__TAURI__.core.invoke('selftest_report', { text: out.join('\n') });
}
