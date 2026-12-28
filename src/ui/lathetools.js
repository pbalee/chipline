// Szerszámtábla esztergán: szerszámonként a lapka alakja, mérete, állása és a szár – a rajzhoz.
import { toolingBar, bindToolingBar, refreshToolingBar } from './tooling.js';
import { SHAPES, POSES, hasZp, fullTool, toolShape, suggestTool, toolNum } from '../cnc/lathetool.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const T2 = n => 'T' + String(n).padStart(2, '0');
const sizeName = { R: 'Átmérő', G: 'Szélesség', F: 'Átmérő' };

// esztergamarón a T szám egyben a szerszám száma (nincs benne a korrekció)
export const turnToolNum = (app, t) => (app.isMT() ? parseInt(String(t || '').slice(1), 10) || null : toolNum(t));
// esztergamarón: a mondat esztergálás (nem hajtott szerszám)
export const isTurning = e => !!e.tool && !e.millMode && e.segs.some(q => (q.type === 'feed' || q.type === 'arc') && !q.mm);

export class LatheTools {
  constructor(app) { this.app = app; this.sel = null; }
  sides() { const A = this.app, tl = A.timeline; return A.isMT() ? (tl && Object.keys(tl.ch).length ? Object.keys(tl.ch) : ['L']) : A.activeSides(); }
  store(side) { return this.app.latheTools()[side] || {}; }
  // a programban használt és a már megadott szerszámok, oldalanként
  list() {
    const A = this.app, tl = A.timeline, out = [];
    for (const s of this.sides()) {
      const seen = new Map(), ch = tl && tl.ch[s];
      if (ch) for (const e of ch.res.trace) { if (A.isMT() && !isTurning(e)) continue; const n = turnToolNum(A, e.tool); if (n && !seen.has(n)) seen.set(n, ''); if (n && !seen.get(n) && e.toolName) seen.set(n, e.toolName.replace(/^T\d+\s*/i, '')); }
      const notes = A.docs[s] && A.docs[s].notes; if (notes) for (const [n, nm] of notes) if (seen.has(n) && (!A.isMT() || s === 'L')) seen.set(n, nm);   // a szerszámhívás sorában lévő szöveg a neve
      for (const n of Object.keys(A.rawLathe()[s] || {})) if (!seen.has(+n)) seen.set(+n, '');
      [...seen].sort((a, b) => a[0] - b[0]).forEach(([n, name]) => out.push({ s, n, name }));
    }
    return out;
  }
  // rajz: a kép iránya ugyanaz, mint a gép alapnézete
  svg(def, side, px) {
    const q = toolShape(def), v = this.app.isMT() ? !!(this.app.machine().mt && this.app.machine().mt.orient === 'v') : this.app.homeView ? this.app.homeView() === 'v' : this.app.latheNamed() !== 'h';
    const map = v ? ([r, z]) => [side === 'L' && !this.app.isMT() ? -r : r, -z] : ([r, z]) => [z, -r];
    if (!q) return `<svg viewBox="-20 -34 40 40" width="${px}" height="${px}" aria-hidden="true"><path d="M0 0L-7-16H7Z" class="lt-i"/><path d="M-7-32H7V-16H-7Z" class="lt-s"/></svg>`;
    const I = q.insert.map(map), xs = I.map(p => p[0]).concat(0), ys = I.map(p => p[1]).concat(0), w = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * 1.9;
    const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2, P = a => a.map(p => p.map(n => n.toFixed(3)).join(' ')).join('L'), k = w / px;
    return `<svg viewBox="${cx - w / 2} ${cy - w / 2} ${w} ${w}" width="${px}" height="${px}" aria-hidden="true">${q.shank ? `<path d="M${P(q.shank.map(map))}Z" class="lt-s"/>` : ''}<path d="M${P(I)}Z" class="lt-i"/>${px > 60 ? `<path d="M${-9 * k} 0H${9 * k}M0 ${-9 * k}V${9 * k}" class="lt-c" stroke-width="${1.6 * k}"/>` : ''}</svg>`;
  }
  render(root, force) {
    this.root = root; const L = this.list(), two = this.sides().length > 1, SD = this.app.isMT() ? { L: 'Felső ', R: 'Alsó ' } : { L: 'Bal ', R: 'Jobb ' };
    const sig = JSON.stringify([this.app.machine().id, L, this.sides().map(q => [this.app.toolDoc(q).id, !!this.app.ownTooling(q)])]);
    if (!force && sig === this.sig && root.firstChild) return;   // lejátszás, újraszámolás közben a mezők a helyükön maradnak
    if (!force && root.contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName) && this.sel && L.some(q => q.s === this.sel.s && q.n === this.sel.n)) return;
    this.sig = sig;
    if (!L.length) { root.innerHTML = this.app.isMT() && this.app.timeline ? '<p>Ebben a programban nincs esztergálás.</p>' : '<p>Nyiss meg egy programot, és itt megadhatod a benne lévő szerszámok alakját.</p>'; return; }
    if (!this.sel || !L.some(q => q.s === this.sel.s && q.n === this.sel.n)) this.sel = { s: L[0].s, n: L[0].n };
    const { s, n } = this.sel, cur = L.find(q => q.s === s && q.n === n), def = this.store(s)[n] || {}, f = fullTool(def), own = (this.app.rawLathe()[s] || {})[n], au = this.app.latheAuto(s, n), sg = !def.shape && !own && !au && suggestTool(cur.name);
    const poses = Object.entries(POSES).filter(([k]) => k !== 'hn' || ['V35', 'D55', 'T60', 'R', 'G'].includes(def.shape));
    const fld = (k, name, ph, unit) => `<label><span>${name}</span><span class="lt-f"><input type="text" inputmode="decimal" enterkeyhint="go" data-k="${k}" value="${esc(def[k] ?? '')}" placeholder="${ph}"><small>${unit}</small></span></label>`;
    const quad = f && POSES[f.pose].sr && POSES[f.pose].sz;
    root.innerHTML = `${toolingBar(this.app, s)}<div class="lt">
      <div class="lt-list">${L.map(q => `<button type="button" data-s="${q.s}" data-n="${q.n}" class="${q.s === s && q.n === n ? 'on' : ''}" aria-pressed="${q.s === s && q.n === n}">${this.svg(this.store(q.s)[q.n], q.s, 34)}<span><b>${two ? SD[q.s] : ''}${T2(q.n)}</b><small>${esc(q.name) || '&nbsp;'}</small></span></button>`).join('')}</div>
      <div class="lt-pre">${this.svg(def, s, 150)}<small>a kereszt a programozott pont</small></div>
      <div class="lt-form">
        ${au && !own ? `<div class="lt-sg"><span>A program megjegyzéséből: <b>${esc(SHAPES[au.shape].name)}</b>. Már csak a helyzetét nézd meg, a rajzon látszik.</span></div>` : ''}
        ${sg ? `<div class="lt-sg"><span>A megjegyzés alapján: <b>${esc(SHAPES[sg.shape].name)}${sg.shape === 'R' || sg.shape === 'F' ? `, Ø${sg.size ?? SHAPES[sg.shape].size}` : sg.shape === 'G' ? `, ${sg.size ?? 3} mm` : ''}${sg.re != null ? `, R${sg.re}` : ''}${sg.k ? `, ${sg.k}°-ban döntve` : ''}</b></span><button type="button" class="btn" data-sg>Elfogadom</button></div>` : ''}
        <label><span>Alak</span><select data-k="shape"><option value="">Egyszerű jelölő (háromszög)</option>${Object.entries(SHAPES).map(([k, q]) => `<option value="${k}" ${def.shape === k ? 'selected' : ''}>${q.name}</option>`).join('')}</select></label>
        ${f ? `${fld('size', sizeName[f.shape] || 'Élhossz', SHAPES[f.shape].size, 'mm')}
        ${'RF'.includes(f.shape) ? '' : fld('re', 'Csúcssugár', SHAPES[f.shape].re, 'mm')}
        ${f.shape === 'F' ? fld('k', 'Csúcsszög', 140, 'fok') : `<label><span>Helyzet</span><select data-k="pose">${poses.map(([k, q]) => `<option value="${k}" ${f.pose === k ? 'selected' : ''}>${q.name}</option>`).join('')}</select></label>`}
        ${hasZp(f) ? `<label><span>Bemérési pont ${f.pose === 'hn' ? 'X' : 'Z'}-ben</span><select data-k="zp">${(f.pose === 'hn' ? [['c', 'A csúcssugár közepe'], ['a', 'Elméleti csúcs, a tengely felől'], ['b', 'Elméleti csúcs, kívülről']] : [['c', 'A csúcssugár közepe'], ['a', 'Elméleti csúcs, a tokmány felől'], ['b', 'Elméleti csúcs, a szabad oldalról']]).map(([k, n]) => `<option value="${k}" ${f.zp === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>` : ''}
        ${(SHAPES[f.shape].eps && quad) || f.shape === 'G' ? `<label><span>${f.shape === 'G' ? 'Penge döntése (0 = X irányban áll)' : 'Állásszög'}</span><span class="lt-f"><button type="button" class="btn" data-rot="-5" aria-label="Forgatás 5 fokkal vissza">−5°</button><input type="text" inputmode="decimal" enterkeyhint="go" data-k="k" value="${esc(def.k ?? '')}" placeholder="${SHAPES[f.shape].k}"><button type="button" class="btn" data-rot="5" aria-label="Forgatás 5 fokkal előre">+5°</button></span></label>` : ''}
        <label><span>Szár iránya</span><select data-k="shank"><option value="X" ${f.shank === 'X' ? 'selected' : ''}>X irányban áll</option><option value="Z" ${f.shank === 'Z' ? 'selected' : ''}>Z irányban áll</option><option value="n" ${f.shank === 'n' ? 'selected' : ''}>Nem kell szár</option></select></label>
        ${f.shank === 'n' ? '' : fld('sw', 'Szár szélessége', f.shape === 'F' ? f.size : 25, 'mm') + fld('st', 'Szár döntése', 0, 'fok')}
        <button type="button" class="btn" data-del>Alaphelyzet</button>` : ''}
      </div></div>`;
    this.bind(root, s, n, sg);
  }
  bind(root, s, n, sg) {
    bindToolingBar(this.app, root, () => s, () => this.render(root, true));
    const bindSig = () => { const L = this.list(); this.sig = JSON.stringify([this.app.machine().id, L, this.sides().map(q => [this.app.toolDoc(q).id, !!this.app.ownTooling(q)])]); };
    const rd = () => this.store(s), wr = () => this.app.latheEdit(s), save = () => { this.app.saveTooling(s); refreshToolingBar(this.app, root, s); bindSig(); this.app.renderViews(); clearTimeout(this._t); this._t = setTimeout(() => { if (this.app.timeline) { this.app.rebuildTimeline(); this.app.renderViews(); } }, 350); };   // a darab alakja is a lapkát követi
    const set = (k, v) => { const st = wr(), auto = this.app.latheAuto(s, n), d = (st[n] ||= { ...(auto || {}) }); if (v === '') delete d[k]; else d[k] = v; if (k === 'shape' && !v && auto) st[n] = { none: 1 }; else { delete d.none; if (!Object.keys(d).length || (k === 'shape' && !v)) delete st[n]; } save(); };   // none: egyszerű jelölő, hiába van a megjegyzésben alak
   
    const pre = () => { root.querySelector('.lt-pre svg').outerHTML = this.svg(rd()[n], s, 150); root.querySelector('.lt-list .on svg').outerHTML = this.svg(rd()[n], s, 34); };
    root.querySelectorAll('.lt-list button').forEach(b => b.onclick = () => { this.sel = { s: b.dataset.s, n: +b.dataset.n }; const x = root.querySelector('.lt-list'), p = [x.scrollLeft, x.scrollTop]; this.render(root, true); const y = root.querySelector('.lt-list'); [y.scrollLeft, y.scrollTop] = p; });
    root.querySelectorAll('select').forEach(x => x.onchange = () => {
      if (x.dataset.k === 'shape') { const st = wr(), o = (st[n] ||= { ...(this.app.latheAuto(s, n) || {}) }); delete o.size; delete o.re; delete o.k; }   // más alaknál más méret illik
      set(x.dataset.k, x.value); this.render(root, true);
    });
    const I = [...root.querySelectorAll('input')];
    I.forEach((x, i) => {
      x.onfocus = () => x.select();
      x.oninput = () => { const t = x.value.trim(), ok = t === '' || (x.dataset.k === 'st' || (x.dataset.k === 'k' && (rd()[n] || {}).shape === 'G') ? /^-?\d*[.,]?\d*$/ : /^\d+([.,]\d*)?$|^[.,]\d+$/).test(t); x.classList.toggle('bad', !ok); if (ok) { set(x.dataset.k, t); pre(); } };
      x.onkeydown = e => { if (e.key !== 'Enter') return; e.preventDefault(); e.stopPropagation(); if (I[i + 1]) I[i + 1].focus(); else x.blur(); };
    });
    root.querySelectorAll('[data-rot]').forEach(b => b.onclick = e => { e.preventDefault(); const f = fullTool(rd()[n]), x = root.querySelector('[data-k=k]'); x.value = Math.max(f.shape === 'G' ? -90 : 0, Math.min(f.shape === 'G' ? 90 : 180, f.k + +b.dataset.rot)); x.oninput(); });
    const g = root.querySelector('[data-sg]'); if (g) g.onclick = () => { wr()[n] = { ...sg }; save(); this.render(root, true); };
    const d = root.querySelector('[data-del]'); if (d) d.onclick = () => { delete wr()[n]; save(); this.render(root, true); };
  }
}
