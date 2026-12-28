// Összehasonlító nézet: a két program egymás mellett, szerkeszthetően,
// sorhoz igazítva (a hiányzó sorok helyén üres sáv), az eltérések kiemelve.
import { EditorView, Decoration, WidgetType } from '@codemirror/view';
import { StateField, StateEffect } from '@codemirror/state';
import { NcEditor } from './editor.js';
import { diffLines, inlineDiff } from './diff.js';

const setDeco = StateEffect.define();
const decoField = StateField.define({
  create: () => Decoration.none,
  update(v, tr) {
    for (const e of tr.effects) if (e.is(setDeco)) return e.value;
    return tr.docChanged ? v.map(tr.changes) : v;
  },
  provide: f => EditorView.decorations.from(f),
});

class Spacer extends WidgetType {
  constructor(n) { super(); this.n = n; }
  eq(o) { return o.n === this.n; }
  toDOM(view) {
    const d = document.createElement('div');
    d.className = 'cmp-spacer';
    d.style.height = (this.n * view.defaultLineHeight) + 'px';
    return d;
  }
  get estimatedHeight() { return -1; }
  ignoreEvent() { return true; }
}

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class CompareView {
  // a, b: { title, sub, text, onText(text) }
  constructor(app, a, b, opts, { onClose, onTable }) {
    this.app = app; this.a = a; this.b = b; this.opts = opts; this.onClose = onClose; this.onTable = onTable;
    const root = this.root = document.createElement('div');
    root.className = 'cmpview';
    root.innerHTML = `
      <div class="cmp-bar">
        <b>Összehasonlítás</b>
        <span class="cmp-sum"></span>
        <span class="flex"></span>
        <button type="button" data-a="prev" title="Előző eltérés (Shift+F7)">Előző</button>
        <button type="button" data-a="next" title="Következő eltérés (F7)">Következő</button>
        <details><summary>Kivételek</summary><div class="cmp-opts">
          <label><input type="checkbox" data-o="ignoreSpace"> szóközök, kis- és nagybetű nem számít</label>
          <label><input type="checkbox" data-o="ignoreN"> N mondatszámok nem számítanak</label>
          <label><input type="checkbox" data-o="ignoreComments"> megjegyzések nem számítanak</label>
          <label><input type="checkbox" data-o="ignoreEmpty"> üres sorok nem számítanak</label>
          <label><input type="checkbox" data-o="syncScroll"> együtt görgetés</label></div></details>
        <button type="button" data-a="table" title="A két program egy oszlopban, csak az eltérésekkel">Egy oszlopban</button>
        <button type="button" data-a="close" title="Vissza a szerkesztőhöz (Esc)">Bezárás</button>
      </div>
      <div class="cmp-main">
        <div class="cmp-heads"><div class="cmp-h" data-s="a"></div><div></div><div class="cmp-h" data-s="b"></div></div>
        <div class="cmp-body">
          <div class="editor cmp-ed" data-s="a"></div>
          <div class="cmp-map" title="Eltérések térképe, kattints az ugráshoz"></div>
          <div class="editor cmp-ed" data-s="b"></div>
        </div>
      </div>`;
    document.body.appendChild(root);
    document.body.classList.add('cmp-open');
    const q = s => root.querySelector(s);
    q('.cmp-h[data-s=a]').innerHTML = `<span class="cmp-tag">A</span> ${a.title}${a.sub ? ` <span class="hint cmp-w" title="${a.sub}"><span>${a.sub}</span></span>` : ''}`;
    q('.cmp-h[data-s=b]').innerHTML = `<span class="cmp-tag">B</span> ${b.title}${b.sub ? ` <span class="hint cmp-w" title="${b.sub}"><span>${b.sub}</span></span>` : ''}`;
    this.sum = q('.cmp-sum'); this.map = q('.cmp-map');

    const mk = (side, src) => {
      const ed = new NcEditor(q(`.cmp-ed[data-s=${side}]`), {
        onChange: () => this.changed(side),
        onCursorLine: () => {}, onJumpLine: () => {},
        getSync: app.editors.L.getSync,
      });
      ed.setState(ed.makeState(src.text));
      ed.view.dispatch({ effects: StateEffect.appendConfig.of([decoField]) });
      return ed;
    };
    this.ea = mk('a', a); this.eb = mk('b', b);

    // együtt görgetés (a sorok igazítva vannak, így a pixelek is egyeznek)
    let lock = false;
    const sync = (from, to) => from.view.scrollDOM.addEventListener('scroll', () => {
      if (lock || !this.opts.syncScroll) return;
      lock = true;
      to.view.scrollDOM.scrollTop = from.view.scrollDOM.scrollTop;
      to.view.scrollDOM.scrollLeft = from.view.scrollDOM.scrollLeft;
      requestAnimationFrame(() => { lock = false; });
    });
    sync(this.ea, this.eb); sync(this.eb, this.ea);

    root.querySelectorAll('[data-o]').forEach(cb => {
      cb.checked = !!this.opts[cb.dataset.o];
      cb.onchange = () => { this.opts[cb.dataset.o] = cb.checked; app.saveSettings(); this.render(); };
    });
    root.querySelector('[data-a=prev]').onclick = () => this.go(-1);
    root.querySelector('[data-a=next]').onclick = () => this.go(1);
    root.querySelector('[data-a=close]').onclick = () => this.close();
    root.querySelector('[data-a=table]').onclick = () => this.onTable && this.onTable();
    this.key = e => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) { e.preventDefault(); this.close(); }
      else if (e.key === 'F7') { e.preventDefault(); this.go(e.shiftKey ? -1 : 1); }
    };
    window.addEventListener('keydown', this.key, true);
    this.map.addEventListener('click', e => {
      const r = this.map.getBoundingClientRect();
      const f = (e.clientY - r.top) / r.height;
      const k = Math.round(f * (this.total || 1));
      const blk = this.blocks.reduce((best, b) => (best == null || Math.abs(b.pos - k) < Math.abs(best.pos - k) ? b : best), null);
      if (blk) { this.cur = this.blocks.indexOf(blk); this.show(blk); }
    });
    this.cur = -1;
    this.render();
    requestAnimationFrame(() => { if (this.blocks.length) this.go(1); });
  }
  textA() { return this.ea.getText(); }
  textB() { return this.eb.getText(); }
  changed(side) {
    const src = side === 'a' ? this.a : this.b;
    src.onText && src.onText(side === 'a' ? this.textA() : this.textB());
    clearTimeout(this.tm);
    this.tm = setTimeout(() => this.render(true), 300);
  }
  render(keepCur) {
    const r = diffLines(this.textA(), this.textB(), this.opts);
    const st = r.stats;
    this.sum.innerHTML = r.same
      ? `<span class="diff-ok">Azonos${this.opts.ignoreSpace || this.opts.ignoreN || this.opts.ignoreComments || this.opts.ignoreEmpty ? ' (a kivételekkel)' : ''}</span>`
      : `<span class="diff-bad">${st.chg} módosított, ${st.del} csak A-ban, ${st.ins} csak B-ben</span>`;
    const da = this.ea.view.state.doc, db = this.eb.view.state.doc;
    const nA = da.lines, nB = db.lines;
    const lineCls = { a: new Map(), b: new Map() }, marks = { a: [], b: [] }, pads = { a: new Map(), b: new Map() };
    // igazítás: a mindkét oldalon meglévő (eq/chg) sorok a horgonyok; köztük a rövidebb oldal kap üres sávot
    let pa = 0, pb = 0;
    const addPad = (side, beforeLine, n) => { if (n > 0) pads[side].set(beforeLine, (pads[side].get(beforeLine) || 0) + n); };
    const gap = (ta, tb) => { const ca = ta - pa, cb = tb - pb; if (ca < cb) addPad('a', ta, cb - ca); else if (cb < ca) addPad('b', tb, ca - cb); };
    for (const x of r.rows) {
      if (x.type === 'del') lineCls.a.set(x.a, 'cmp-del');
      else if (x.type === 'ins') lineCls.b.set(x.b, 'cmp-ins');
      else {
        gap(x.a, x.b);
        if (x.type === 'chg') {
          lineCls.a.set(x.a, 'cmp-chg'); lineCls.b.set(x.b, 'cmp-chg');
          const la = da.line(x.a + 1), lb = db.line(x.b + 1);
          const d = inlineDiff(la.text, lb.text);
          if (d.a[1].length) marks.a.push([la.from + d.a[0].length, la.from + d.a[0].length + d.a[1].length]);
          if (d.b[1].length) marks.b.push([lb.from + d.b[0].length, lb.from + d.b[0].length + d.b[1].length]);
        }
        pa = x.a + 1; pb = x.b + 1;
      }
    }
    gap(nA, nB);
    // igazított sorpozíció (a sávokkal együtt)
    const aligned = (side, ln) => { let p = ln; for (const [l, n] of pads[side]) if (l <= ln) p += n; return p; };
    const blocks = [];
    r.rows.forEach((x, k) => {
      if (x.type === 'eq' || (k > 0 && r.rows[k - 1].type !== 'eq')) return;
      let a = x.a, b = x.b;
      for (let q = k; (a == null || b == null) && q < r.rows.length; q++) { if (a == null && r.rows[q].a != null) a = r.rows[q].a; if (b == null && r.rows[q].b != null) b = r.rows[q].b; }
      if (a == null) a = nA; if (b == null) b = nB;
      blocks.push({ a, b, pos: x.a != null ? aligned('a', a) : aligned('b', b) });
    });
    const pos = Math.max(aligned('a', nA), aligned('b', nB));
    this.total = pos; this.blocks = blocks;

    const build = (side, doc) => {
      const rs = [];
      for (const [ln, cls] of lineCls[side]) if (ln < doc.lines) rs.push(Decoration.line({ class: cls }).range(doc.line(ln + 1).from));
      for (const [f, t] of marks[side]) rs.push(Decoration.mark({ class: 'cmp-mark' }).range(f, t));
      for (const [ln, n] of pads[side]) {
        const atEnd = ln >= doc.lines;
        const p = atEnd ? doc.length : doc.line(ln + 1).from;
        rs.push(Decoration.widget({ widget: new Spacer(n), block: true, side: atEnd ? 1 : -1 }).range(p));
      }
      return Decoration.set(rs, true);
    };
    this.ea.view.dispatch({ effects: setDeco.of(build('a', da)) });
    this.eb.view.dispatch({ effects: setDeco.of(build('b', db)) });

    // térkép
    const T = Math.max(1, pos);
    this.map.innerHTML = blocks.map((b, k) => `<i style="top:${(b.pos / T * 100).toFixed(2)}%" data-k="${k}"></i>`).join('');
    if (!keepCur) this.cur = -1;
    else if (this.cur >= blocks.length) this.cur = blocks.length - 1;
  }
  show(b) {
    for (const [ed, ln] of [[this.ea, b.a], [this.eb, b.b]]) {
      const doc = ed.view.state.doc;
      const L = Math.min(Math.max(ln, 0), doc.lines - 1);
      const p = doc.line(L + 1).from;
      ed.view.dispatch({ selection: { anchor: p }, effects: EditorView.scrollIntoView(p, { y: 'center' }) });
    }
    this.map.querySelectorAll('i').forEach((i, k) => i.classList.toggle('on', k === this.cur));
  }
  go(dir) {
    if (!this.blocks.length) return;
    this.cur = (this.cur + dir + this.blocks.length) % this.blocks.length;
    this.show(this.blocks[this.cur]);
    this.sum.dataset.pos = `${this.cur + 1}/${this.blocks.length}`;
    const pz = this.root.querySelector('.cmp-pos') || Object.assign(document.createElement('span'), { className: 'cmp-pos' });
    pz.textContent = `${this.cur + 1}. / ${this.blocks.length} eltérés`;
    if (!pz.parentNode) this.sum.after(pz);
  }
  close() {
    clearTimeout(this.tm);
    window.removeEventListener('keydown', this.key, true);
    this.ea.view.destroy(); this.eb.view.destroy();
    this.root.remove();
    document.body.classList.remove('cmp-open');
    this.onClose && this.onClose();
  }
}
export { esc as cmpEsc };
