// Fájl → Programok szétválogatása: egy fájlba kimentett programok külön fájlokba, az eredeti mellé.
import { splitPrograms } from '../cnc/splitprog.js';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// a célmappa: az eredeti fájlé; ahol ahhoz nincs engedély (telefon tallózója, böngésző), ott a felhasználó választ mappát
async function target(P, ref) {
  if (P.kind === 'electron') {
    const n = P.n, dir = n.dirname(ref.path), at = x => n.join(dir, x);
    return { label: dir, own: n.basename(ref.path), list: () => P.withAccess(ref.path, () => n.listDir(dir)), read: x => n.readFile(at(x)), write: (x, t) => n.writeFile(at(x), t) };
  }
  if (P.kind === 'android') {
    let tree = ref.tree, dir = ref.dir || '', own = ref.type === 'tree' ? ref.name : null, label = dir || 'a kiválasztott mappa';
    if (ref.type !== 'tree') { const f = await P.pickSubFolder(ref.uri); if (!f) return null; tree = f.id; dir = ''; own = ref.name; label = f.label; }
    const at = x => (dir ? dir + '/' : '') + x;
    return { label, own, list: async () => (await P.fs.listDir({ tree, path: dir })).items || [], read: async x => (await P.fs.readPath({ tree, path: at(x) })).text, write: (x, text) => P.fs.writePath({ tree, path: at(x), text }) };
  }
  if (!window.showDirectoryPicker) throw new Error('Ez a böngésző nem enged mappába menteni. Használd az asztali vagy az androidos programot, vagy a Chrome-ot.');
  let h; try { h = await window.showDirectoryPicker({ mode: 'readwrite' }); } catch (e) { if (e.name === 'AbortError') return null; throw e; }
  return {
    label: h.name, own: ref.handle ? ref.handle.name : ref.name,
    list: async () => { const o = []; for await (const [name, x] of h.entries()) o.push({ name, dir: x.kind !== 'file' }); return o; },
    read: async x => new TextDecoder('latin1').decode(await (await (await h.getFileHandle(x)).getFile()).arrayBuffer()),
    write: async (x, t) => { const w = await (await h.getFileHandle(x, { create: true })).createWritable(); await w.write(Uint8Array.from(t, c => c.charCodeAt(0))); await w.close(); },
  };
}

export async function openSplit(app) {
  const P = app.platform, r = P.kind === 'browser' ? (await P.openPrograms())[0] : await P.openProgram(app.focusSide());
  if (!r) return;
  const S = splitPrograms(r.text);
  if (!S.programs.length) return app.alert('Programok szétválogatása', `<p>A(z) <b>${esc(r.name)}</b> fájlban nincs O-számmal kezdődő sor.</p>`);
  const T = await target(P, r.ref); if (!T) return;
  // mi van már a mappában: azonosat nem ír újra, eltérőt csak kérésre, az eredeti fájlt soha
  const there = new Map((await T.list()).map(i => [i.name.toUpperCase(), i])), own = String(T.own || '').toUpperCase();
  const names = new Set(S.programs.map(p => p.name.toUpperCase()));
  for (const p of S.programs) {
    if (p.name.toUpperCase() === own) { const b = p.name; let k = 2; do p.name = `${b}_${k++}`; while (names.has(p.name.toUpperCase()) || there.has(p.name.toUpperCase())); names.add(p.name.toUpperCase()); }
    const x = there.get(p.name.toUpperCase());
    if (!x) p.state = 'new'; else if (x.dir) p.state = 'dir';
    else { let old = null; try { old = await T.read(x.name); } catch { /* olvashatatlan: eltérőnek számít */ } p.state = old === p.text ? 'same' : 'diff'; p.real = x.name; }
  }
  const cnt = s => S.programs.filter(p => p.state === s).length, diff = cnt('diff'), dups = S.programs.filter(p => p.dup).length;
  const ST = { new: 'új', same: 'már megvan, azonos', diff: 'már megvan, eltér', dir: 'ilyen nevű mappa van, kimarad' };
  const warn = t => `<p style="color:var(--c-err)">${t}</p>`;
  app.dialog({
    title: 'Programok szétválogatása',
    body: `<p><b>${S.programs.length}</b> program van a(z) <b>${esc(r.name)}</b> fájlban. Mindegyik külön, kiterjesztés nélküli fájlba kerül ide: <b style="overflow-wrap:anywhere">${esc(T.label)}</b></p>
      ${S.cut ? warn('A fájl végén nincs záró % jel: lehet, hogy a kimentés félbeszakadt, és az utolsó program hiányos. Hasonlítsd össze a gépen lévővel.') : ''}
      ${dups ? warn(`${dups} program száma többször szerepel, ezek neve végére sorszám került (például _2).`) : ''}
      ${S.stray ? warn(`${S.stray} sor egyik programhoz sem tartozik, ezek kimaradnak.`) : ''}
      <div class="fb-list split-list">${S.programs.map(p => `<label class="split-row"><input type="checkbox" data-n="${esc(p.name)}"${p.state === 'dir' ? ' disabled' : ' checked'}><b>${esc(p.name)}</b><span>${esc(p.title)}</span><small>${p.lines} sor, ${ST[p.state]}</small></label>`).join('')}</div>
      ${diff ? `<label class="split-over"><input type="checkbox" name="over"> A már meglévő, eltérő fájlok felülírása (${diff})</label>` : ''}`,
    buttons: [['Mégse', null], ['Szétválogatás', 'ok', true]],
    onClose: async (v, f) => {
      if (v !== 'ok') return;
      const on = new Set([...f.querySelectorAll('[data-n]:checked')].map(i => i.dataset.n)), over = !!(f.elements.over && f.elements.over.checked);
      const sel = S.programs.filter(p => on.has(p.name)), todo = sel.filter(p => p.state === 'new' || (p.state === 'diff' && over)), bad = []; let ok = 0;
      for (const p of todo) { app.status(`Mentés: ${p.name} (${ok + bad.length + 1}/${todo.length})`); try { await T.write(p.real || p.name, p.text); ok++; } catch (e) { bad.push(`${p.name}: ${e.message || e}`); } }
      const same = sel.filter(p => p.state === 'same').length, left = over ? 0 : sel.filter(p => p.state === 'diff').length;
      app.status(`${ok} program mentve külön fájlba.`);
      app.alert('Programok szétválogatása', `<p><b>${ok}</b> program mentve ide: <b style="overflow-wrap:anywhere">${esc(T.label)}</b></p>${same ? `<p>${same} már megvolt, ugyanezzel a tartalommal.</p>` : ''}${left ? `<p>${left} kimaradt, mert ilyen nevű, eltérő fájl már van a mappában.</p>` : ''}${bad.length ? warn('Nem sikerült menteni:<br>' + bad.map(esc).join('<br>')) : ''}`);
    },
  });
}
