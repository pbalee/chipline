// Saját fájltallózó Androidra: az engedélyezett mappákban lapoz, egy érintéssel bezárható, és megjegyzi, hol járt.
// A rendszer tallózójában a Vissza gomb mappánként lépked felfelé, onnan nehéz kiszállni; az innen is elérhető tartaléknak.
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ico = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const DIR = ico('<path d="M3 6.500h6l2 2.500h10v10.500H3z"/>'), FILE = ico('<path d="M6 3h8l4 4v14H6zM14 3v4h4"/>'), UP = ico('<path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/>');
const plain = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const size = n => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : n > 1023 ? Math.round(n / 1024) + ' KB' : n + ' B');
const date = t => { const d = new Date(t), p = v => String(v).padStart(2, '0'); return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}. ${p(d.getHours())}:${p(d.getMinutes())}`; };

/** o: { trees: () => [{ id, label }], list(tree, path) -> [{ name, dir, size, time }], add() -> { id, label } | null, last, onLast(pos), save: javasolt név mentéshez, multi }
 *  -> null (mégse) | 'system' (a telefon tallózója kell) | { tree, path, dir, name } | ezek tömbje, ha multi */
export function browseFiles(app, o) {
  return new Promise(done => {
    let pos = null, items = [], res = null, run = 0; const picked = new Map(), save = o.save != null;
    const dlg = app.dialog({
      title: save ? 'Mentés másként' : 'Megnyitás', buttons: [['A telefon tallózója', 'system'], ['Mégse', 'cancel']],
      body: `<div class="fb"><div class="fb-top"><button type="button" class="fb-up" aria-label="Egy mappával feljebb">${UP}<span>Feljebb</span></button><div class="fb-path"></div></div>
        <input type="search" class="fb-find" placeholder="Szűrés névre" autocomplete="off" spellcheck="false"><div class="fb-list"></div>
        ${save ? '<div class="fb-save"><input type="text" class="fb-name" aria-label="Fájlnév" autocomplete="off" spellcheck="false"><button type="button" class="primary fb-ok">Mentés ide</button></div>' : o.multi ? '<button type="button" class="primary fb-ok" disabled>Megnyitás</button>' : ''}</div>`,
      onClose: v => done(res || (v === 'system' ? 'system' : null)),
    });
    dlg.classList.add('wide', 'fbdlg');
    const $ = q => dlg.querySelector(q), L = $('.fb-list'), F = $('.fb-find'), ok = $('.fb-ok'), full = n => (pos.path ? pos.path + '/' : '') + n, end = r => { res = r; dlg.close('ok'); }, ref = n => ({ tree: pos.tree, path: full(n), dir: pos.path, name: n });
    if (save) $('.fb-name').value = o.save;
    dlg.querySelector('form').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); e.stopPropagation(); if (e.target.matches('.fb-name')) ok.click(); else e.target.blur(); } }, true);
    const row = (icon, name, sub, fn, on) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'fb-row' + (on ? ' on' : ''); b.innerHTML = `${icon}<span><b>${esc(name)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>`; b.onclick = fn; L.append(b); return b; };
    const note = t => { const p = document.createElement('p'); p.className = 'hint'; p.textContent = t; L.append(p); };
    const draw = () => {
      L.replaceChildren(); $('.fb-up').disabled = !pos; F.classList.toggle('hidden', !pos || items.length < 9); if (ok && save) ok.disabled = !pos;
      const T = o.trees(), t = pos && T.find(x => x.id === pos.tree); $('.fb-path').textContent = pos ? [t ? t.label : '', ...pos.path.split('/')].filter(Boolean).join(' / ') : save ? 'Hova mentsem?' : 'Mappáim';
      if (!pos) {
        for (const x of T) row(DIR, x.label || 'mappa', '', () => go({ tree: x.id, path: '' }));
        if (!T.length) note('Add meg egyszer azt a mappát, amelyikben a programjaid vannak. Utána itt lapozhatsz benne, és mindig oda nyílik, ahol legutóbb jártál.');
        row(ico('<path d="M12 5v14M5 12h14"/>'), 'Mappa hozzáadása', 'a telefon kérdezi meg, melyik legyen', async () => { const x = await o.add(); if (x) go({ tree: x.id, path: '' }); }); return;
      }
      const w = plain(F.value.trim()), S = items.filter(i => !w || plain(i.name).includes(w));
      for (const i of S) row(i.dir ? DIR : FILE, i.name, i.dir ? '' : [i.time ? date(i.time) : '', i.size != null ? size(i.size) : ''].filter(Boolean).join(' · '), () => {
        if (i.dir) return go({ tree: pos.tree, path: full(i.name) }); if (save) { $('.fb-name').value = i.name; return; }
        if (!o.multi) return end(ref(i.name)); const k = pos.tree + '|' + full(i.name); if (picked.has(k)) picked.delete(k); else picked.set(k, ref(i.name)); const y = L.scrollTop; draw(); L.scrollTop = y; ok.disabled = !picked.size; ok.textContent = picked.size ? `Megnyitás (${picked.size})` : 'Megnyitás';
      }, picked.has(pos.tree + '|' + full(i.name)));
      if (!S.length) note(items.length ? 'Nincs ilyen nevű.' : 'Ez a mappa üres.');
    };
    const go = async p => {
      const my = ++run; F.value = ''; if (!p) { pos = null; items = []; return draw(); }
      L.replaceChildren(); note('Betöltés…');
      try { const l = await o.list(p.tree, p.path); if (my !== run) return; pos = p; items = l.filter(i => i.name && i.name[0] !== '.').sort((a, b) => (b.dir ? 1 : 0) - (a.dir ? 1 : 0) || a.name.localeCompare(b.name, 'hu', { numeric: true })); if (o.onLast) o.onLast(p); draw(); L.scrollTop = 0; }
      catch { if (my !== run) return; pos = null; items = []; draw(); const n = document.createElement('p'); n.className = 'hint'; n.textContent = 'Az a mappa most nem érhető el (átnevezték, vagy nincs benne a kártya).'; L.prepend(n); }
    };
    $('.fb-up').onclick = () => { if (pos) go(pos.path ? { tree: pos.tree, path: pos.path.split('/').slice(0, -1).join('/') } : null); };
    F.oninput = draw;
    if (ok) ok.onclick = async () => {
      if (!save) return end([...picked.values()]); const n = $('.fb-name').value.trim(); if (!pos || !n || /[\\/:*?"<>|]/.test(n)) return $('.fb-name').classList.add('bad');
      if (items.some(i => !i.dir && i.name === n) && !(await app.confirm('Mentés másként', `Már van itt <b>${esc(n)}</b> nevű fájl. Felülírod?`))) return; end(ref(n));
    };
    const T = o.trees(), l = o.last; go(l && T.some(t => t.id === l.tree) ? l : T.length === 1 ? { tree: T[0].id, path: '' } : null); setTimeout(() => { if (document.activeElement) document.activeElement.blur(); }, 0);
  });
}
// a platform tallózásának bekötése: ha nincs ilyen (asztali gép, böngésző), nem csinál semmit
export function useBrowser(app) {
  const P = app.platform, S = () => app.settings; if (P.kind !== 'android') return;
  const trees = () => { const o = [], add = (id, label) => { if (id && !o.some(t => t.id === id)) o.push({ id, label }); }; for (const t of S().accessTrees || []) add(t.id, t.label); add(P.tree, P.treeName || 'adatmappa'); return o; };
  P.browse = q => browseFiles(app, { ...q, trees, last: (S().lastDirs || {})[q.side] || (S().lastDirs || {}).any, onLast: p => { S().lastDirs = { ...(S().lastDirs || {}), any: p, ...(q.side ? { [q.side]: p } : {}) }; app.saveSettings(); }, list: async (tree, path) => (await P.fs.listDir({ tree, path })).items || [], add: async () => { const x = await P.pickSubFolder(); if (!x) return null; S().accessTrees = (S().accessTrees || []).filter(t => t.id !== x.id).concat([x]); app.saveSettings(); return x; } });
}
