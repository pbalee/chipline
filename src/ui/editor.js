// CodeMirror 6 alapú NC kódszerkesztő
import { EditorView, keymap, lineNumbers, drawSelection, highlightActiveLine, ViewPlugin, Decoration } from '@codemirror/view';
import { EditorState, StateField, StateEffect, RangeSetBuilder, Compartment } from '@codemirror/state';
import { defaultKeymap, history, historyKeymap, indentWithTab, undo, redo, undoDepth, redoDepth } from '@codemirror/commands';
import { searchKeymap, search, highlightSelectionMatches } from '@codemirror/search';
import { tokenizeLine, tokenizeSinumerik, modalMotionPerLine } from '../cnc/highlight.js';
import { isSinumerik } from '../cnc/sinumerik.js';

const setInfo = StateEffect.define();

// Sor-szintű jelölések: futó sor, figyelmeztetések, szinkronok
const infoField = StateField.define({
  create() { return Decoration.none; },
  update(deco, tr) {
    deco = deco.map(tr.changes);
    for (const e of tr.effects) if (e.is(setInfo)) deco = buildInfo(tr.state, e.value);
    return deco;
  },
  provide: f => EditorView.decorations.from(f),
});

function buildInfo(state, info) {
  const per = new Map(); // line(0) -> {cls:Set, title:[]}
  const add = (line, cls, title) => {
    if (line == null || line < 0 || line >= state.doc.lines) return;
    let r = per.get(line); if (!r) { r = { cls: new Set(), title: [] }; per.set(line, r); }
    r.cls.add(cls); if (title) r.title.push(title);
  };
  for (const s of info.sync || []) add(s.line, s.cls, s.msg);
  for (const w of info.warnings || []) add(w.line, w.kind === 'error' ? 'ln-err' : 'ln-warn', w.msg);
  if (info.simLine != null) add(info.simLine, 'ln-sim', null);
  if (info.selLine != null) add(info.selLine, 'ln-pick', null);
  const b = new RangeSetBuilder();
  [...per.keys()].sort((a, c) => a - c).forEach(l => {
    const r = per.get(l);
    const from = state.doc.line(l + 1).from;
    const attrs = { class: [...r.cls].join(' ') };
    if (r.title.length) attrs.title = r.title.join('\n');
    b.add(from, from, Decoration.line({ attributes: attrs }));
  });
  return b.finish();
}

// Szintaxis-kiemelés
function syntaxPlugin(getSync) {
  return ViewPlugin.fromClass(class {
    constructor(view) { this.modal = null; this.decorations = this.build(view, true); }
    update(u) { if (u.docChanged || u.viewportChanged || u.transactions.some(t => t.effects.some(e => e.is(refreshFx)))) this.decorations = this.build(u.view, u.docChanged || !this.modal); }
    build(view, docChanged) {
      const doc = view.state.doc;
      if (docChanged || !this.modal) {
        const lines = [];
        for (let i = 1; i <= doc.lines; i++) lines.push(doc.line(i).text);
        this.modal = modalMotionPerLine(lines);
        this.sinu = isSinumerik(lines.join('\n'));
      }
      const sync = getSync();
      const b = new RangeSetBuilder();
      for (const { from, to } of view.visibleRanges) {
        let pos = from;
        while (pos <= to) {
          const line = doc.lineAt(pos);
          const mm = this.modal[line.number - 1];
          if (mm) b.add(line.from, line.from, Decoration.line({ class: 'mot-' + mm }));
          for (const t of (this.sinu ? tokenizeSinumerik(line.text, sync) : tokenizeLine(line.text, sync))) {
            if (t.to > t.from) b.add(line.from + t.from, line.from + t.to, Decoration.mark({ class: 'tk-' + t.cls }));
          }
          pos = line.to + 1;
        }
      }
      return b.finish();
    }
  }, { decorations: v => v.decorations });
}
const refreshFx = StateEffect.define();

// fájl behúzása: 'Files', vagy egyes fájlkezelőknél csak file:// hivatkozás (text/uri-list)
const hasFiles = ev => { const t = ev.dataTransfer ? [...(ev.dataTransfer.types || [])] : []; return t.includes('Files') || t.includes('text/uri-list') || t.includes('application/x-moz-file'); };

export class NcEditor {
  constructor(parent, { onChange, onCursorLine, onJumpLine, getSync, onDropFiles, onHistory, readOnly, onContext }) {
    this.inputMode = null;
    this.onHistory = onHistory;
    this.onChange = onChange; this.onCursorLine = onCursorLine; this.onJumpLine = onJumpLine; this.onDropFiles = onDropFiles;
    this.getSync = getSync || (() => ({ min: 500, max: 599 }));
    this.info = { sync: [], warnings: [], simLine: null, selLine: null };
    this.lastCursorLine = -1;
    this.suppress = false;
    this.readOnly = new Compartment();
    const self = this;
    this.extensions = [
          lineNumbers(),
          history(),
          drawSelection(),
          highlightActiveLine(),
          highlightSelectionMatches(),
          search({ top: true }),
          // visszavonás: Ctrl+Z, újra: Ctrl+Y és Ctrl+Shift+Z (magyar billentyűzeten is)
          keymap.of([{ key: 'Mod-z', run: undo, preventDefault: true }, { key: 'Mod-y', run: redo, preventDefault: true }, { key: 'Mod-Shift-z', run: redo, preventDefault: true }, ...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
          syntaxPlugin(() => self.getSync()),
          EditorView.contentAttributes.of(() => (self.inputMode ? { inputmode: self.inputMode } : {})),
          infoField,
          this.readOnly.of(readOnly ? [EditorState.readOnly.of(true), EditorView.editable.of(false)] : EditorState.readOnly.of(false)),
          EditorView.updateListener.of(u => {
            if (u.docChanged && !self.suppress) self.onChange && self.onChange();
            if (u.docChanged || u.startState !== u.state) self.onHistory && self.onHistory();
            if (u.selectionSet || u.docChanged) {
              const ln = u.state.doc.lineAt(u.state.selection.main.head).number - 1;
              if (ln !== self.lastCursorLine && u.selectionSet && !self.suppress) {
                self.lastCursorLine = ln;
                self.onCursorLine && self.onCursorLine(ln);
              }
            }
          }),
          EditorView.domEventHandlers({
            dblclick(ev, view) {
              const pos = view.posAtCoords({ x: ev.clientX, y: ev.clientY });
              if (pos != null) self.onJumpLine && self.onJumpLine(view.state.doc.lineAt(pos).number - 1);
              return false;
            },
            contextmenu(ev, view) {
              if (!onContext) return false;
              const pos = view.posAtCoords({ x: ev.clientX, y: ev.clientY }); if (pos == null) return false;
              const s = view.state.selection.main;
              if (s.empty || pos < s.from || pos > s.to) view.dispatch({ selection: { anchor: pos } });
              ev.preventDefault(); onContext(ev, view.state.doc.lineAt(pos).number - 1); return true;
            },
          }),
          EditorView.theme({ '&': { height: '100%' }, '.cm-scroller': { overflow: 'auto' } }),
    ];
    this.view = new EditorView({ parent, state: this.makeState('') });
    // fájl behúzása: ne illessze be a szövegbe, hanem nyissa meg új fülön
    // (rögzítő fázisban, hogy a CodeMirror saját beillesztése elé kerüljön)
    parent.addEventListener('dragover', ev => { if (hasFiles(ev)) { ev.preventDefault(); ev.stopPropagation(); ev.dataTransfer.dropEffect = 'copy'; } }, true);
    parent.addEventListener('drop', ev => {
      if (!hasFiles(ev)) return;
      ev.preventDefault(); ev.stopPropagation();
      self.onDropFiles && self.onDropFiles([...ev.dataTransfer.files], ev.dataTransfer.getData('text/uri-list') || '');
    }, true);
  }
  // Fülenként külön állapot (szöveg + visszavonás-előzmény)
  makeState(text) { return EditorState.create({ doc: text, extensions: this.extensions }); }
  setState(state) {
    this.suppress = true;
    this.view.setState(state);
    this.suppress = false;
    this.lastCursorLine = -1;
    this.info.simLine = null; this.info.selLine = null;
    this.pushInfo();
    this.onHistory && this.onHistory();
  }
  setText(text) {
    this.suppress = true;
    this.view.dispatch({ changes: { from: 0, to: this.view.state.doc.length, insert: text }, selection: { anchor: 0 } });
    this.suppress = false;
    this.lastCursorLine = -1;
    this.pushInfo();
  }
  // érintőképernyőn: 'none' = a rendszer billentyűzete nem jön elő
  setInputMode(m) { this.inputMode = m; this.view.dispatch({}); if (m) this.view.contentDOM.setAttribute('inputmode', m); else this.view.contentDOM.removeAttribute('inputmode'); }
  getText() { return this.view.state.doc.toString(); }
  undo() { const r = undo(this.view); this.view.focus(); return r; }
  redo() { const r = redo(this.view); this.view.focus(); return r; }
  canUndo() { return undoDepth(this.view.state) > 0; }
  canRedo() { return redoDepth(this.view.state) > 0; }
  pushInfo() { this.view.dispatch({ effects: setInfo.of(this.info) }); }
  setDiagnostics({ sync, warnings }) { this.info.sync = sync || []; this.info.warnings = warnings || []; this.pushInfo(); }
  setSimLine(line, scroll = true) {
    if (this.info.simLine === line) return;
    this.info.simLine = line; this.pushInfo();
    if (scroll && line != null) this.scrollToLine(line, true);
  }
  setPickLine(line, scroll = true) {
    this.info.selLine = line; this.pushInfo();
    if (scroll && line != null) this.scrollToLine(line, false);
  }
  scrollToLine(line, onlyIfHidden) {
    const doc = this.view.state.doc;
    if (line < 0 || line >= doc.lines) return;
    const pos = doc.line(line + 1).from;
    if (onlyIfHidden) {
      const block = this.view.lineBlockAt(pos);
      const top = this.view.scrollDOM.scrollTop, h = this.view.scrollDOM.clientHeight;
      if (block.top >= top + 20 && block.bottom <= top + h - 20) return;
    }
    this.view.dispatch({ effects: EditorView.scrollIntoView(pos, { y: 'center' }) });
  }
  // a kijelölés első és utolsó sora (0-alapú); kijelölés nélkül null
  selLines() { const s = this.view.state.selection.main; if (s.empty) return null; const d = this.view.state.doc; let b = d.lineAt(s.to); if (s.to === b.from && s.to > s.from) b = d.lineAt(s.to - 1); return [d.lineAt(s.from).number - 1, b.number - 1]; }
  currentLine() { return this.view.state.doc.lineAt(this.view.state.selection.main.head).number - 1; }
  refresh() { this.view.dispatch({ effects: refreshFx.of(null) }); }
  focus() { this.view.focus(); }
}
