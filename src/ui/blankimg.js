// Háttérkép a nyersdarab rajzolója alatt: elhelyezés, forgatás, méretre állítás két ismert pontból, majd körberajzolás.
// A kép a rajz (Z, sugár) koordinátáihoz van kötve, ezért nagyításkor és mozgatáskor a pontokkal együtt megy. Csak a memóriában él, fájlba nem kerül.
import { isPdf, pickPdf } from './pdfpick.js';
const MAX = 2600, D = Math.PI / 180, kept = new WeakMap();   // programonként az utolsó kép, hogy az ablak újranyitásakor is meglegyen
const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const inv = m => { const d = m[0] * m[3] - m[1] * m[2]; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]; };
const ap = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const about = (x, y, a, s = 1) => { const c = Math.cos(a) * s, q = Math.sin(a) * s; return [c, q, -q, c, x - c * x + q * y, y - q * x - c * y]; };
const num = s => { const t = String(s).trim().replace(',', '.'); return /^-?(\d+\.?\d*|\.\d+)$/.test(t) ? parseFloat(t) : NaN; };
const near90 = a => a - Math.round(a / (Math.PI / 2)) * (Math.PI / 2);
const TOOLS = {
  line: { n: 2, hint: 'Kattints egy olyan él két végére, aminek vízszintesnek vagy függőlegesnek kell lennie. A pontok utána húzhatók.', html: '' },
  size: { n: 2, hint: 'Kattints két pontra, aminek ismered a távolságát, például a külső átmérő két szélére. A pontok utána húzhatók.', html: '<label>Távolság (mm) <input type="text" inputmode="decimal" data-t="a"></label>' },
  spot: { n: 1, hint: 'Kattints egy ismert pontra, például a homlok és a középvonal metszésére.', html: '<label>Ø <input type="text" inputmode="decimal" data-t="a" value="0"></label><label>Z <input type="text" inputmode="decimal" data-t="b" value="0"></label>' },
};

async function load(file) {
  const url = URL.createObjectURL(file);
  try {
    const im = new Image(); im.src = url; await im.decode(); const w = im.naturalWidth, h = im.naturalHeight; if (!w || !h) throw 0;
    const f = Math.min(1, MAX / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * f)); c.height = Math.max(1, Math.round(h * f)); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); return c;
  } catch { throw new Error('Ezt a képet nem tudom megnyitni. JPG, PNG, WebP vagy PDF fájl kell.'); } finally { URL.revokeObjectURL(url); }
}
const negative = c => { const n = document.createElement('canvas'); n.width = c.width; n.height = c.height; const x = n.getContext('2d'); x.drawImage(c, 0, 0); x.globalCompositeOperation = 'difference'; x.fillStyle = '#fff'; x.fillRect(0, 0, n.width, n.height); x.globalCompositeOperation = 'destination-in'; x.drawImage(c, 0, 0); return n; };

// h: { doc, slot, dlg, bar, S, size(): [w, h], draw(), fit(), changed(on), colors(), err(szöveg), wake(), spot }
// slot: egy programhoz több kép is tartozhat (nyersdarab, szerszámonként egy). spot: a Helyére eszköz más koordinátákkal { html, hint, at(a, b) -> rajzpont }
const getKept = h => (kept.get(h.doc) || {})[h.slot || ''] || null, setKept = (h, p) => { const o = kept.get(h.doc) || {}; o[h.slot || ''] = p; kept.set(h.doc, o); };
const lists = new WeakMap(), getAll = h => { const o = lists.get(h.doc) || {}; lists.set(h.doc, o); return (o[h.slot || ''] ||= []); };   // több kép egy rajz alatt
export class BlankImage {
  constructor(h) { this.h = h; this.p = getKept(h); this.all = h.multi ? getAll(h) : null; if (this.all && this.p && !this.all.includes(this.p)) this.all.push(this.p); this.on = false; this.tool = null; this.pts = []; this.u = []; this.r = []; this.ui(); }
  get shown() { return this.all && !this._one ? this.all.some(p => !p.hide) : !!this.p && !this.p.hide; }
  // rajz → képernyő
  T() { const { S } = this.h; return S.up ? [0, -S.k, S.k, 0, S.ox, S.oy] : [S.k, 0, 0, -S.k, S.ox, S.oy]; }
  sm() { return mul(this.T(), this.p.m); }
  corners(m) { const a = this.p.img.width / 2, b = this.p.img.height / 2; return [[-a, -b], [a, -b], [a, b], [-a, b]].map(q => ap(m, q[0], q[1])); }
  bounds() { if (this.all) return this.all.filter(p => !p.hide).flatMap(p => this.with(p, () => this.corners(p.m).map(q => [q[1], q[0]]))); return this.shown ? this.corners(this.p.m).map(q => [q[1], q[0]]) : []; }
  with(p, f) { const o = this.p; this.p = p; try { return f(); } finally { this.p = o; } }
  choose(p) { if (!p || p === this.p) return; this.p = p; setKept(this.h, p); this.u = this.u.filter(q => q.del); this.r = []; this.tool = null; this.pts = []; this.sync(); this.h.changed(this.on); }
  drop(p) { const i = this.all.indexOf(p); if (i < 0) return; this.all.splice(i, 1); this.u.push({ del: p, i }); this.r = []; this.p = this.all[Math.min(i, this.all.length - 1)] || null; setKept(this.h, this.p); this.tool = null; this.pts = []; if (!this.p) return this.mode(false); this.sync(); this.h.changed(this.on); }   // [sugár, Z] párok az illesztéshez
  keep() { this.u.push(this.p.m); if (this.u.length > 100) this.u.shift(); this.r = []; }
  undo(back) { const a = back ? this.r : this.u, b = back ? this.u : this.r; if (!a.length) return; if (a.at(-1).del) { const q = a.pop(); this.all.splice(q.i, 0, q.del); this.u = this.u.filter(z => z.del); this.r = []; this.p = q.del; setKept(this.h, this.p); this.sync(); return this.h.draw(); } b.push(this.p.m); this.p.m = a.pop(); this.sync(); this.h.draw(); }
  turn(G) { const T = this.T(); this.p.m = mul(mul(inv(T), G), this.sm()); }   // képernyőn mért mozgatás, forgatás, nagyítás
  mid() { const m = this.sm(); return [m[4], m[5]]; }
  angle() { const m = this.sm(), f = m[0] * m[3] - m[1] * m[2] < 0 ? -1 : 1; return Math.atan2(f * m[1], f * m[0]) / D; }
  swap() { if (this.p) { this.p.m = mul([0, 1, 1, 0, 0, 0], this.p.m); this.u = []; this.r = []; } }   // álló és fekvő nézet cseréje, amíg nincs rajz: a kép ne tükröződjön

  async open(file) {
    let img, mm = 0; try { if (isPdf(file)) { const p = await pickPdf(this.h.app, file); if (!p) return; img = p.img; mm = p.k; } else img = await load(file); } catch (e) { return this.h.err(e.message); } if (!this.h.dlg.isConnected) return; this.h.err('');
    const [W, H] = this.h.size(), k = mm ? mm * this.h.S.k : Math.min(W * .8 / img.width, H * .8 / img.height), old = this.p;
    this.p = { img, name: String(file.name || '').slice(0, 80), neg: null, inv: old ? old.inv : false, op: old ? old.op : .45, hide: false, m: null, mm: !!mm }; if (this.p.inv) this.p.neg = negative(img);
    this.p.m = mul(inv(this.T()), [k, 0, 0, k, W / 2, H / 2]); setKept(this.h, this.p); if (this.all) this.all.push(this.p); this.u = []; this.r = []; this.tool = null; this.pts = []; this.h.wake(); this.mode(true); if (mm) this.h.fit();   // PDF: valódi méretben kerül be
  }
  pick(photo) { const i = document.createElement('input'); i.type = 'file'; i.accept = photo ? 'image/*' : 'image/*,application/pdf,.pdf'; if (photo) i.capture = 'environment'; i.onchange = () => i.files[0] && this.open(i.files[0]); i.click(); }
  mode(on) { this.on = on && !!this.p; this.tool = null; this.pts = []; this.sync(); this.h.changed(this.on); }

  // ---- kezelősáv ----
  ui() {
    const b = this.h.bar;
    b.innerHTML = `<div class="be-bar"><button type="button" data-i="line" title="Ferde fotó vagy rajz kiegyenesítése két pontból">Egyenesbe</button><button type="button" data-i="size" title="Két pont ismert távolságából">Méretre</button><button type="button" data-i="spot" title="Egy ismert pont a megadott Ø-re és Z-re">Helyére</button>
      <button type="button" data-i="r90" title="Forgatás negyed fordulattal">90°</button><button type="button" data-i="flip" title="Tükrözés vízszintesen">Tükrözés</button><label>Forgatás ° <input type="text" inputmode="decimal" data-i="ang"></label>
      <label>Erősség <input type="range" min="5" max="100" data-i="op"></label><label title="Fehér lapra készült rajzhoz sötét felületen"><input type="checkbox" data-i="inv"> Negatív</label>
      <button type="button" data-i="new" title="Kép vagy PDF">${this.all ? 'Új kép hozzáadása' : 'Másik kép'}</button><button type="button" data-i="photo" class="be-photo">Fotó</button><button type="button" data-i="del">Kép törlése</button></div>`;
    const t = this.h.dlg.querySelector('.be-tool'), q = s => b.querySelector(s) || t.querySelector(s); this.q = q; this.bt = t; t.innerHTML = '<span></span><button type="button" data-i="ok" class="primary">Alkalmaz</button><button type="button" data-i="no">Mégse</button>';
    [...b.querySelectorAll('button'), ...t.querySelectorAll('button')].forEach(x => { x.onclick = () => this.act(x.dataset.i); });
    q('[data-i=op]').oninput = e => { this.p.op = e.target.value / 100; this.p.hide = false; this.h.draw(); }; q('[data-i=inv]').onchange = e => { this.p.inv = e.target.checked; if (this.p.inv && !this.p.neg) this.p.neg = negative(this.p.img); this.h.draw(); };
    const a = q('[data-i=ang]'), set = () => { const v = num(a.value); a.classList.toggle('bad', Number.isNaN(v)); if (Number.isNaN(v) || Math.abs(v - this.angle()) < .005) return; this.keep(); const c = this.mid(); this.turn(about(c[0], c[1], (v - this.angle()) * D)); this.sync(); this.h.changed(true); };
    a.onchange = set; a.onfocus = () => a.select(); this.set = set;
    this.sync();
  }
  enter(el) { if (el.dataset.t) this.act('ok'); else if (el.dataset.i === 'ang') this.set(); }
  sync() {
    const { bar, dlg } = this.h, q = this.q, p = this.p, t = TOOLS[this.tool]; bar.hidden = !this.on; dlg.classList.toggle('imgmode', this.on);
    const s = dlg.querySelector('[data-a=img]'), v = dlg.querySelector('[data-a=eye]'); s.textContent = !p ? 'Háttérkép' : this.on ? 'Vissza a rajzoláshoz' : 'Kép igazítása'; s.classList.toggle('on', this.on); v.classList.toggle('hidden', !p || this.on); v.textContent = p && p.hide ? 'Kép mutatása' : 'Kép elrejtése';
    if (this.all) { if (this.all.length > 1) v.textContent = this.all.every(z => z.hide) ? 'Képek mutatása' : 'Képek elrejtése'; this.picker(); }
    if (!p) return void (this.bt.hidden = true); q('[data-i=op]').value = p.op * 100; q('[data-i=inv]').checked = p.inv; const a = q('[data-i=ang]'); if (document.activeElement !== a) a.value = +this.angle().toFixed(2) || 0;
    for (const k of Object.keys(TOOLS)) q(`[data-i=${k}]`).classList.toggle('on', this.tool === k); this.bt.hidden = !this.on || !t || this.pts.length < t.n;
  }
  // lenyíló képlista, betöltési sorrendben: kiválasztás, mutatás, törlés
  picker() {
    const b = this.h.dlg.querySelector('[data-a=pics]'); if (!b) return; const n = this.all.indexOf(this.p); b.classList.toggle('hidden', n < 0); if (n >= 0) b.querySelector('span').textContent = this.label(n); if (this.menu) this.all.length ? this.fill() : this.shut();
  }
  label(n) { const p = this.all[n]; return `${n + 1}. ${(p.name || 'kép').replace(/\.[^.]{1,5}$/, '')}`; }
  shut() { if (!this.menu) return; this.menu.remove(); this.menu = null; document.removeEventListener('pointerdown', this.away, true); const b = this.h.dlg.querySelector('[data-a=pics]'); b.setAttribute('aria-expanded', 'false'); }
  list() {
    if (this.menu) return this.shut(); const b = this.h.dlg.querySelector('[data-a=pics]'), m = this.menu = document.createElement('div'); m.className = 'be-menu'; m.setAttribute('role', 'group'); m.setAttribute('aria-label', 'Háttérképek'); this.h.dlg.append(m); b.setAttribute('aria-expanded', 'true');
    this.away = e => { if (!m.contains(e.target) && !b.contains(e.target)) this.shut(); }; document.addEventListener('pointerdown', this.away, true); m.onkeydown = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.shut(); b.focus(); } };
    this.fill(); const r = b.getBoundingClientRect(), d = this.h.dlg.getBoundingClientRect(), w = m.offsetWidth; m.style.left = Math.max(8, Math.min(d.width - w - 8, r.left - d.left)) + 'px'; m.style.top = r.bottom - d.top + 6 + 'px'; const f = m.querySelector('button'); if (f) f.focus({ preventScroll: true });
  }
  fill() {
    const mk = (c, t, f, l) => { const x = document.createElement('button'); x.type = 'button'; x.className = c; x.textContent = t; if (l) { x.title = l; x.setAttribute('aria-label', l); } x.onclick = f; return x; };
    this.menu.replaceChildren(...this.all.map((p, n) => {
      p.th ||= (() => { const c = document.createElement('canvas'), k = Math.min(56 / p.img.width, 40 / p.img.height); c.width = Math.max(1, Math.round(p.img.width * k)); c.height = Math.max(1, Math.round(p.img.height * k)); c.getContext('2d').drawImage(p.img, 0, 0, c.width, c.height); return c; })();
      const d = document.createElement('div'), s = mk('pk' + (p === this.p ? ' on' : ''), '', () => { this.choose(p); p.hide = false; this.shut(); this.mode(true); }, `Ezzel a képpel dolgozom: ${this.label(n)}`), i = document.createElement('span'), t = document.createElement('span'); i.className = 'th'; i.append(p.th); t.textContent = this.label(n); s.append(i, t); s.setAttribute('aria-pressed', String(p === this.p));
      d.append(s, mk('', p.hide ? 'Mutatás' : 'Elrejtés', () => { p.hide = !p.hide; this.sync(); this.h.draw(); }, `${n + 1}. kép ${p.hide ? 'mutatása' : 'elrejtése'}`), mk('del', 'Törlés', () => this.drop(p), `${n + 1}. kép törlése`)); return d;
    }), mk('new', 'Új kép hozzáadása', () => { this.shut(); this.pick(); }));
  }
  def(k) { return k === 'spot' && this.h.spot ? { ...TOOLS.spot, ...this.h.spot } : TOOLS[k]; }
  hint() { const t = this.def(this.tool); return t ? this.pts.length < t.n ? (this.pts.length ? 'Most a másik pontra kattints.' : t.hint) : this.tool === 'size' ? 'Írd be a két pont valódi távolságát. A pontok húzhatók.' : this.tool === 'spot' ? 'Írd be, hol van ez a pont a darabon.' : 'Ha jó helyen vannak a pontok, nyomd meg az Alkalmaz gombot.' : matchMedia('(pointer: coarse)').matches ? 'Egy ujjal húzd, kettővel méretezd és forgasd.' : 'A kép húzható, a sarkainál méretezhető, a felső körnél forgatható. Pontosan az Egyenesbe, Méretre és Helyére gombokkal áll be.'; }
  act(a) {
    if (a === 'new' || a === 'photo') return this.pick(a === 'photo'); if (a === 'no') { this.tool = null; this.pts = []; }
    if (a === 'del' && this.all) return this.drop(this.p); if (a === 'del') { this.p = null; setKept(this.h, null); return this.mode(false); }
    if (TOOLS[a]) { this.tool = this.tool === a ? null : a; this.pts = []; if (this.tool) this.bt.querySelector('span').innerHTML = this.def(a).html; }
    if (a === 'r90' || a === 'flip') { this.keep(); const c = this.mid(); this.turn(a === 'r90' ? about(c[0], c[1], Math.PI / 2) : [-1, 0, 0, 1, 2 * c[0], 0]); }
    if (a === 'ok') {
      const I = this.pts.map(p => ap(this.p.m, p[0], p[1])), f = this.q('[data-t=a]'), g = this.q('[data-t=b]'), v = f ? num(f.value) : 0, w = g ? num(g.value) : 0; if (I.length < TOOLS[this.tool].n) return;
      const L = I[1] ? Math.hypot(I[1][0] - I[0][0], I[1][1] - I[0][1]) : 1; f && f.classList.toggle('bad', Number.isNaN(v) || this.tool === 'size' && !(v > 0)); g && g.classList.toggle('bad', Number.isNaN(w)); if (Number.isNaN(v) || Number.isNaN(w) || this.tool === 'size' && !(v > 0)) return f.focus(); if (!(L > 1e-9)) return this.h.err('A két pont egybeesik.');
      this.keep(); this.h.err(''); const G = this.tool === 'size' ? about(I[0][0], I[0][1], 0, v / L) : this.tool === 'spot' ? (q => [1, 0, 0, 1, q[0] - I[0][0], q[1] - I[0][1]])(this.h.spot ? this.h.spot.at(v, w) : [w, v / 2]) : about((I[0][0] + I[1][0]) / 2, (I[0][1] + I[1][1]) / 2, -near90(Math.atan2(I[1][1] - I[0][1], I[1][0] - I[0][0])));
      const big = this.tool !== 'line'; this.p.m = mul(G, this.p.m); this.tool = null; this.pts = []; this.sync(); this.h.changed(true); if (big) this.h.fit(); return;
    }
    this.sync(); this.h.changed(true);
  }

  // ---- rajzolás ----
  paint(ctx) { if (this.all && !this._one) { this._one = true; for (const p of this.all) this.with(p, () => this.paint(ctx)); this._one = false; return; } if (!this.shown) return; const p = this.p, i = p.inv ? p.neg : p.img; ctx.save(); ctx.globalAlpha = p.op; ctx.imageSmoothingQuality = 'high'; ctx.transform(...this.sm()); ctx.drawImage(i, -i.width / 2, -i.height / 2); ctx.restore(); }
  handles() { const c = this.corners(this.sm()), t = [(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2], m = this.mid(), l = Math.hypot(t[0] - m[0], t[1] - m[1]) || 1, [W, H] = this.h.size(); return { c, t, r: [Math.max(14, Math.min(W - 14, t[0] + (t[0] - m[0]) / l * 28)), Math.max(14, Math.min(H - 14, t[1] + (t[1] - m[1]) / l * 28))] }; }
  overlay(ctx) {
    if (!this.on) return; const c = this.h.colors(); ctx.save(); ctx.lineWidth = 1.5; ctx.strokeStyle = c.measure;
    if (this.tool) {
      const m = this.sm(), P = this.pts.map(p => ap(m, p[0], p[1])); if (P[1]) { ctx.beginPath(); ctx.moveTo(...P[0]); ctx.lineTo(...P[1]); ctx.stroke(); }
      for (const p of P) for (const w of [0, 1]) { ctx.strokeStyle = w ? c.measure : c.simBg1; ctx.lineWidth = w ? 1.5 : 4; ctx.beginPath(); ctx.arc(p[0], p[1], 9, 0, 7); for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(p[0] + x * 3, p[1] + y * 3); ctx.lineTo(p[0] + x * 16, p[1] + y * 16); } ctx.stroke(); }
    } else {
      const h = this.handles(); ctx.setLineDash([6, 4]); ctx.beginPath(); h.c.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p))); ctx.closePath(); ctx.moveTo(...h.t); ctx.lineTo(...h.r); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = c.simBg1;
      for (const p of h.c) { ctx.beginPath(); ctx.rect(p[0] - 6, p[1] - 6, 12, 12); ctx.fill(); ctx.stroke(); } ctx.beginPath(); ctx.arc(h.r[0], h.r[1], 8, 0, 7); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  // ---- egér, ujj; igaz, ha a kép kezeli a mozdulatot ----
  grab(x, y, touch) {
    if (!this.on) return null; const r = touch ? 24 : 12, hit = p => Math.hypot(p[0] - x, p[1] - y) < r;
    if (this.tool) { const m = this.sm(), i = this.pts.findIndex(p => hit(ap(m, p[0], p[1]))); return i >= 0 ? { k: 'pt', i } : null; }
    const h = this.handles(); if (hit(h.r)) return { k: 'rot' }; const i = h.c.findIndex(hit); if (i >= 0) return { k: 'size', o: h.c[(i + 2) % 4] };
    const q = ap(inv(this.sm()), x, y); return Math.abs(q[0]) <= this.p.img.width / 2 && Math.abs(q[1]) <= this.p.img.height / 2 ? { k: 'move' } : null;
  }
  // melyik képre kattintott: a felső számít
  under(x, y) { return this.all && !this.tool ? [...this.all].reverse().find(p => this.with(p, () => { const q = ap(inv(this.sm()), x, y); return Math.abs(q[0]) <= p.img.width / 2 && Math.abs(q[1]) <= p.img.height / 2; })) : null; }
  cursor(x, y) { const g = this.grab(x, y); return g ? { pt: 'move', rot: 'grab', size: 'nwse-resize', move: 'move' }[g.k] : this.tool ? 'crosshair' : 'default'; }
  drag(g, a, b) {
    if (g.k === 'pt') { const q = ap(inv(this.sm()), b[0], b[1]); this.pts[g.i] = q; return this.h.draw(); }
    if (!g.kept) { this.keep(); g.kept = true; } const c = this.mid();
    if (g.k === 'move') this.turn([1, 0, 0, 1, b[0] - a[0], b[1] - a[1]]);
    if (g.k === 'rot') { const t = Math.atan2(b[1] - c[1], b[0] - c[0]) + Math.PI / 2, r = near90(t); g.f ??= this.sm(); const up = g.f, n = Math.atan2(-up[3], -up[2]) + Math.PI / 2; const s = mul(about(up[4], up[5], (Math.abs(r) < 1.5 * D ? t - r : t) - n), up); this.p.m = mul(inv(this.T()), s); }
    if (g.k === 'size') { const o = g.o, f = Math.hypot(b[0] - o[0], b[1] - o[1]) / (Math.hypot(a[0] - o[0], a[1] - o[1]) || 1), w = Math.hypot(c[0] - o[0], c[1] - o[1]) * 2; if (w * f > 24) this.turn(about(o[0], o[1], 0, f)); }
    this.sync(); this.h.changed(true);
  }
  pinch(a, b) { this.turn(mul([1, 0, 0, 1, b[1] - a[1], b[2] - a[2]], about(a[1], a[2], b[3] - a[3], b[0] / (a[0] || 1)))); this.sync(); this.h.changed(true); }
  tap(x, y) { const t = TOOLS[this.tool]; if (!t || this.pts.length >= t.n) return; this.pts.push(ap(inv(this.sm()), x, y)); this.sync(); this.h.changed(true); const f = this.q('[data-t=a]'); if (this.pts.length === t.n && f && !matchMedia('(pointer: coarse)').matches) f.focus(); }
}

// a két szerszámrajzoló (alakos maró, alakos lapka) közös háttérképe; a rajz itt valódi mm a képernyőn: x jobbra, y felfelé
export const IMG_BTNS = '<button type="button" data-a="img" title="Fénykép, rajz vagy PDF a rács mögé, körberajzoláshoz">Háttérkép</button><button type="button" data-a="eye" class="hidden"></button>';
export const IMG_BAR = '<div class="be-img" hidden></div>', IMG_TOOL = '<div class="be-bar be-tool" hidden></div>';
export function toolImage(h) {
  const { dlg, S, app, cv } = h, pic = new BlankImage({ ...h, doc: h.doc || app, bar: dlg.querySelector('.be-img'), colors: () => app.theme.colors, err: t => { dlg.querySelector('.be-err').textContent = t; if (t) app.status(t); }, wake() {}, changed: on => { if (on) { S.dim = null; S.cur = null; } h.changed(); } });
  const imgOf = l => [...l || []].find(f => /^image\//.test(f.type) || isPdf(f)), paste = e => { const f = imgOf(e.clipboardData && e.clipboardData.files); if (f) { e.preventDefault(); pic.open(f); } };
  document.addEventListener('paste', paste); dlg.addEventListener('close', () => { document.removeEventListener('paste', paste); pic.shut(); });
  dlg.addEventListener('dragover', e => { e.preventDefault(); e.stopPropagation(); }); dlg.addEventListener('drop', e => { e.preventDefault(); e.stopPropagation(); const f = imgOf(e.dataTransfer.files); if (f) pic.open(f); });
  // igazítás közben a mozdulatok a képé: igaz, ha a kép kezelte
  const P = new Map(); let g = null, pin = null; const two = () => { const [a, b] = [...P.values()]; return [Math.hypot(a[0] - b[0], a[1] - b[1]), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.atan2(b[1] - a[1], b[0] - a[0])]; };
  const at = e => { const r = cv.getBoundingClientRect(), z = r.width / h.size()[0] || 1; return [(e.clientX - r.left) / z, (e.clientY - r.top) / z]; }, stop = e => { e.stopImmediatePropagation(); e.preventDefault(); };
  cv.addEventListener('pointerdown', e => {
    if (!pic.on) return; stop(e); if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); const p = at(e); P.set(e.pointerId, p); cv.setPointerCapture(e.pointerId);
    if (P.size === 2) { pin = two(); if (!(g && g.g && g.g.kept)) pic.keep(); g = null; return; } if (P.size === 1 && !e.button && !pic.grab(p[0], p[1], e.pointerType === 'touch')) { const q = pic.under(p[0], p[1]); if (q) pic.choose(q); } g = { x: p[0], y: p[1], g: e.button ? null : pic.grab(p[0], p[1], e.pointerType === 'touch'), btn: e.button, moved: false };
  });
  cv.addEventListener('pointermove', e => {
    if (!pic.on && !P.size) return; stop(e); const p = at(e), o = P.get(e.pointerId); if (!P.size) { cv.style.cursor = pic.cursor(p[0], p[1]); return; } if (!o) return; P.set(e.pointerId, p);
    if (pin && P.size === 2) { const n = two(); pic.pinch(pin, n); pin = n; return; } if (!g || !g.moved && Math.hypot(p[0] - g.x, p[1] - g.y) < 5) return;
    if (g.g) pic.drag(g.g, g.moved ? o : [g.x, g.y], p); else { S.ox += p[0] - o[0]; S.oy += p[1] - o[1]; h.draw(); } g.moved = true;
  });
  const up = e => { if (!P.has(e.pointerId)) return; stop(e); const p = P.get(e.pointerId), q = g; P.delete(e.pointerId); g = null; if (P.size < 2) pin = null; if (q && !q.moved && !q.btn && e.type !== 'pointercancel' && pic.on) pic.tap(p[0], p[1]); };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  dlg.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.matches('.be-img input, .be-tool input')) { stop(e); pic.enter(e.target); } else if (pic.on && e.key === 'Escape') { stop(e); if (pic.tool) pic.act('no'); else pic.mode(false); }
    else if (pic.on && /^(Delete|Backspace)$/.test(e.key) && !e.target.matches('input')) { stop(e); if (pic.all && e.key === 'Delete' && !pic.tool) pic.act('del'); }
  }, true);
  // Esc: előbb az eszközből, a képigazításból és a méretezésből lép ki; megkezdett rajznál rákérdez
  dlg.addEventListener('cancel', async e => {
    if (e.target !== dlg) return; if (pic.on) { e.preventDefault(); if (pic.tool) pic.act('no'); else pic.mode(false); return; } if (S.dim) { e.preventDefault(); S.dim = null; h.changed(); return; }
    if (S.u.length) { e.preventDefault(); if (await app.confirm('Rajz elvetése', 'Bezárod a rajzolót mentés nélkül? A módosításaid elvesznek.')) dlg.close('cancel'); }
  });
  // a kép helye a rajzhoz képest (visszavonáshoz), és eltolása mm-ben, ha a rajz nullapontja elmozdul
  pic.at = m => { if (m === undefined) return pic.p ? pic.p.m : null; if (pic.p) pic.p.m = m; }; pic.move = (dx, dy) => { if (pic.p) { pic.p.m = mul([1, 0, 0, 1, dx, dy], pic.p.m); pic.u = []; pic.r = []; } };
  // gombok; igaz, ha elintézte
  pic.button = a => {
    if (a === 'pics') { pic.list(); return true; } if (a === 'img') { if (pic.p) pic.mode(!pic.on); else pic.pick(); return true; } if (a === 'eye') { if (pic.all) { const v = !pic.all.every(p => p.hide); for (const p of pic.all) p.hide = v; } else pic.p.hide = !pic.p.hide; pic.sync(); h.draw(); return true; }
    if (!pic.on || a === 'fit') return false; if (a === 'undo' || a === 'redo') { pic.undo(a === 'redo'); h.changed(); return true; } pic.mode(false); return false;
  };
  return pic;
}
