// Program fényképről: több kép (sorba rendezve), szövegfelismerés a készüléken (Tesseract, internet nélkül),
// G-kódra szabott javítás, ellenőrző ablak (bizonytalan sorok sárgán), majd új program vagy beszúrás.
import { fixGcodeLine, fixGcodeLines, respaceGcode } from '../cnc/ocrfix.js';
import { mergeOcr } from '../cnc/ocrmerge.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---- a felismerő betöltése (egyszer) ----
let enginePromise = null;
async function appText(name) {
  try { const r = await fetch(name); if (r.ok) return await r.text(); } catch { /* file:// alatt a fetch nem megy */ }
  if (window.cncNative && window.cncNative.readAppFile) return window.cncNative.readAppFile(name);
  throw new Error('nem olvasható: ' + name);
}
function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('nem tölthető be: ' + src)); document.head.appendChild(s); });
}
function withTimeout(pr, ms, msg) { return Promise.race([pr, new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]); }
function b64ToBytes(b64) {
  const bin = atob(b64.replace(/\s+/g, '')); const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function engine(progress) {
  if (enginePromise) return enginePromise;
  enginePromise = (async () => {
    progress('A felismerő betöltése…');
    if (!window.Tesseract) await loadScript('ocr-main.js');
    const [wTxt, cTxt, dTxt] = await Promise.all([appText('ocr-worker.js'), appText('ocr-core.js'), appText('ocr-eng.b64')]);
    // a motor (TesseractCore) a worker elejére kerül, így a worker semmit nem tölt be utólag –
    // ez file:// alatt (Electron) is működik, ahol a worker nem olvashat be további fájlt
    const workerURL = URL.createObjectURL(new Blob([cTxt, '\n;self.TesseractCore = self.TesseractCore || TesseractCore;\n', wTxt], { type: 'text/javascript' }));
    const data = b64ToBytes(dTxt);
    const worker = await withTimeout(window.Tesseract.createWorker([{ code: 'eng', data }], 1, {
      workerPath: workerURL, corePath: 'beepitett.js', workerBlobURL: false, cacheMethod: 'none', gzip: true,
      errorHandler: (e) => console.error('OCR', e),
      logger: (m) => { if (m && m.status === 'recognizing text') progress(null, m.progress); },
    }), 90000, 'A felismerő nem indult el (időtúllépés).');
    await worker.setParameters({
      tessedit_pageseg_mode: '6',          // egységes szövegtömb
      tessedit_char_whitelist: '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ.-+=#[]()*/;:,<>%_$ "\'',
      preserve_interword_spaces: '1',
    });
    return worker;
  })();
  enginePromise.catch(() => { enginePromise = null; });
  return enginePromise;
}

// ---- a fő felismerő: PaddleOCR (neurális háló, ONNX) – ha nem indul el, csak a Tesseract dolgozik ----
let paddlePromise = null;
async function appBin(name) {
  try { const r = await fetch(name); if (r.ok) return new Uint8Array(await r.arrayBuffer()); } catch { /* file:// */ }
  if (window.cncNative && window.cncNative.readAppFileBin) return new Uint8Array(await window.cncNative.readAppFileBin(name));
  throw new Error('nem olvasható: ' + name);
}
async function paddleEngine(progress) {
  if (paddlePromise) return paddlePromise;
  paddlePromise = (async () => {
    progress('A neurális felismerő betöltése…');
    if (!window.CncPaddle) await loadScript('ocr-paddle.js');
    const [wasm, det, rec, dict, glue] = await Promise.all([appBin('ocr-ort.wasm'), appBin('ocr-det.onnx'), appBin('ocr-rec.onnx'), appText('ocr-dict.txt'), appText('ocr-ort.mjs')]);
    return withTimeout(window.CncPaddle.createPaddle({ wasm, det, rec, dict, glue }), 90000, 'A neurális felismerő nem indult el.');
  })();
  paddlePromise.catch((e) => { console.warn('PaddleOCR', e); });
  return paddlePromise;
}
// az eredeti (színes) kép a PaddleOCR-nek: tájolás, forgatás, a hosszabb oldal legfeljebb 2200 px
async function plainImage(item) {
  const bmp = await createImageBitmap(item.file, { imageOrientation: 'from-image' }).catch(() => createImageBitmap(item.file));
  const rot = ((item.rot || 0) % 360 + 360) % 360;
  const k = Math.min(1, 2200 / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k), swap = rot === 90 || rot === 270;
  const cv = document.createElement('canvas'); cv.width = swap ? h : w; cv.height = swap ? w : h;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.translate(cv.width / 2, cv.height / 2); ctx.rotate(rot * Math.PI / 180); ctx.drawImage(bmp, -w / 2, -h / 2, w, h);
  return ctx.getImageData(0, 0, cv.width, cv.height);
}

// ---- kép előkészítése: elforgatás, méretezés, szürkeárnyalat, kontraszt ----
async function prepImage(item, skew = 0) {
  const bmp = await createImageBitmap(item.file, { imageOrientation: 'from-image' }).catch(() => createImageBitmap(item.file));
  const rot = ((item.rot || 0) % 360 + 360) % 360;
  const sw = bmp.width, sh = bmp.height;
  // a hosszabb oldal legfeljebb 3000 px, a rövidebb legalább 1200 (kis képet nagyítunk)
  let k = Math.min(1, 3000 / Math.max(sw, sh)); if (Math.min(sw, sh) * k < 1200) k = Math.min(3, 1200 / Math.min(sw, sh));
  const w = Math.round(sw * k), h = Math.round(sh * k);
  const cv = document.createElement('canvas');
  const swap = rot === 90 || rot === 270;
  cv.width = swap ? h : w; cv.height = swap ? w : h;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.translate(cv.width / 2, cv.height / 2); ctx.rotate((rot - skew) * Math.PI / 180);   // a ferde kép kiegyenesítése is
  ctx.drawImage(bmp, -w / 2, -h / 2, w, h);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  // szürkeárnyalat
  const W = cv.width, H = cv.height;
  const id = ctx.getImageData(0, 0, W, H), d = id.data, gray = new Uint8ClampedArray(W * H);
  for (let p = 0, q = 0; p < d.length; p += 4, q++) gray[q] = (d[p] * 299 + d[p + 1] * 587 + d[p + 2] * 114) / 1000;
  // sötét háttér (sötét témájú képernyő)? – a kép középső részének átlaga alapján (a fekete keret ne számítson)
  let sum = 0, cnt = 0;
  for (let y = H * 0.2 | 0; y < H * 0.8; y += 4) for (let x = W * 0.2 | 0; x < W * 0.8; x += 4) { sum += gray[y * W + x]; cnt++; }
  const invert = cnt && sum / cnt < 100;
  if (invert) for (let q = 0; q < gray.length; q++) gray[q] = 255 - gray[q];
  // helyi (adaptív) küszöb: a környezet átlagánál sötétebb pont betű – egyenetlen megvilágításnál, moarénál is
  const R = Math.max(8, Math.round(Math.min(W, H) / 40));
  const integ = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) { let row = 0; for (let x = 0; x < W; x++) { row += gray[y * W + x]; integ[(y + 1) * (W + 1) + x + 1] = integ[y * (W + 1) + x + 1] + row; } }
  for (let y = 0; y < H; y++) {
    const y0 = Math.max(0, y - R), y1 = Math.min(H, y + R + 1);
    for (let x = 0; x < W; x++) {
      const x0 = Math.max(0, x - R), x1 = Math.min(W, x + R + 1);
      const area = (y1 - y0) * (x1 - x0);
      const mean = (integ[y1 * (W + 1) + x1] - integ[y0 * (W + 1) + x1] - integ[y1 * (W + 1) + x0] + integ[y0 * (W + 1) + x0]) / area;
      const v = gray[y * W + x] < mean * 0.86 - 4 ? 0 : 255;
      const p = (y * W + x) * 4; d[p] = d[p + 1] = d[p + 2] = v; d[p + 3] = 255;
    }
  }
  ctx.putImageData(id, 0, 0);
  return cv;
}

// a javítás „tippelt” (cím nélküli szám betűvé, 1 → I): az ilyen sort mindenképp ellenőrizni kell
const guessy = (raw) => /\S\s+[5268]\d+\.?\d*(?=\s|$)/.test(String(raw).replace(/^\d{1,4}\s+/, '')) || /G0?[23][^0-9.].*\s1\d*\.\d+(\s|$)/i.test(raw);

// ---- párbeszéd ----
export function openPhotoImport(app) {
  const items = [];            // { file, url, rot, name, time }
  let busy = false;
  const dlg = app.dialog({
    title: 'Program fényképről',
    body: `<p class="hint">Fotózd le a programot (képernyőről vagy papírról) egyenesen, élesen, a sorokkal vízszintesen. Több kép esetén a sorrendjük adja a programot – a készítés ideje szerint rendezem, de átrendezheted. Két felismerő dolgozik (egy neurális hálós és a Tesseract), soronként a jobbik olvasat marad; ahol eltérnek, a sor sárga, és alatta látod a másik olvasatot. Minden ezen a készüléken fut, a képek nem kerülnek sehová. Képernyőről a képernyőkép mindig jobb, mint a lefotózott monitor.</p>
      <div class="ocr-add">
        <label class="btn">Képek…<input type="file" accept="image/*" multiple hidden data-pick></label>
        <label class="btn">Fotó<input type="file" accept="image/*" capture="environment" hidden data-pick></label>
        <button type="button" data-sort>⇅ Időrend</button>
      </div>
      <div class="ocr-list" data-list><p class="hint">Még nincs kép.</p></div>
      <label class="row">A sor elején álló sorszámok (szerkesztő margója) levágása<input type="checkbox" name="ocrStrip" checked></label>
      <label class="row">Tipikus tévesztések javítása, a két felismerő összevetése (GO → G0, X1OO → X100, vessző → pont)<input type="checkbox" name="ocrFix" checked></label>
      <div class="ocr-prog" data-prog style="display:none"><div class="ocr-bar"><i></i></div><span></span></div>`,
    buttons: [['Mégse', null], ['Beolvasás', 'go', true]],
  });
  dlg.classList.add('wide', 'ocr-dlg');
  const list = dlg.querySelector('[data-list]');
  const render = () => {
    if (!items.length) { list.innerHTML = '<p class="hint">Még nincs kép.</p>'; return; }
    list.innerHTML = items.map((it, i) => `<div class="ocr-item"><img src="${it.url}" style="transform:rotate(${it.rot}deg)"><div><b>${i + 1}.</b> ${esc(it.name)}<br><span class="hint">${new Date(it.time).toLocaleString('hu-HU')}</span></div>
      <span class="ocr-btns"><button type="button" data-a="up" data-i="${i}" title="Előre">▲</button><button type="button" data-a="down" data-i="${i}" title="Hátra">▼</button><button type="button" data-a="rot" data-i="${i}" title="Forgatás 90°">⟳</button><button type="button" data-a="del" data-i="${i}" title="Eltávolítás">✕</button></span></div>`).join('');
  };
  list.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-a]'); if (!b || busy) return;
    const i = +b.dataset.i, a = b.dataset.a;
    if (a === 'up' && i > 0) [items[i - 1], items[i]] = [items[i], items[i - 1]];
    if (a === 'down' && i < items.length - 1) [items[i + 1], items[i]] = [items[i], items[i + 1]];
    if (a === 'rot') items[i].rot = (items[i].rot + 90) % 360;
    if (a === 'del') { URL.revokeObjectURL(items[i].url); items.splice(i, 1); }
    render();
  });
  dlg.querySelectorAll('[data-pick]').forEach(inp => inp.addEventListener('change', () => {
    const fs = [...inp.files].filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|bmp)$/i.test(f.name));
    fs.sort((a, b) => a.lastModified - b.lastModified || a.name.localeCompare(b.name, 'hu', { numeric: true }));
    for (const f of fs) items.push({ file: f, url: URL.createObjectURL(f), rot: 0, name: f.name, time: f.lastModified || Date.now() });
    inp.value = ''; render();
  }));
  dlg.querySelector('[data-sort]').onclick = () => { items.sort((a, b) => a.time - b.time || a.name.localeCompare(b.name, 'hu', { numeric: true })); render(); };
  const prog = dlg.querySelector('[data-prog]');
  const setProg = (txt, frac) => { prog.style.display = ''; if (txt != null) prog.querySelector('span').textContent = txt; if (frac != null) prog.querySelector('i').style.width = Math.round(frac * 100) + '%'; };
  const goBtn = [...dlg.querySelectorAll('.dlg-foot button')].find(b => b.value === 'go' || /Beolvasás/.test(b.textContent));
  goBtn.onclick = async (ev) => {
    ev.preventDefault(); if (busy) return;
    if (!items.length) { app.status('Előbb adj hozzá képet.'); return; }
    busy = true; goBtn.disabled = true;
    const strip = dlg.querySelector('[name=ocrStrip]').checked, fix = dlg.querySelector('[name=ocrFix]').checked;
    const pages = [];
    try {
      let cur = 0, phase = 0;   // phase: 0 = neurális (a kép első fele), 1 = Tesseract (második fele)
      const N = items.length;
      let pd = null;
      try { pd = await paddleEngine(t => setProg(t, null)); } catch (e) { app.status('A neurális felismerő nem indult el – csak a Tesseract dolgozik (' + (e && e.message || e) + ').'); }
      const worker = await engine((t, f) => setProg(t ?? `${cur + 1}. kép: második felismerő…`, f != null ? (cur + (pd ? 0.5 + f / 2 : f)) / N : null));
      for (cur = 0; cur < N; cur++) {
        let pl = null, skew = 0;
        if (pd) {
          setProg(`${cur + 1} / ${N}. kép: neurális felismerés…`, cur / N);
          try {
            const r = await pd.read(await plainImage(items[cur]), f => setProg(null, (cur + f / 2) / N));
            pl = r.lines.map(l => ({ t: l.text, conf: l.conf })); skew = r.skew || 0;
          } catch (e) { console.warn('PaddleOCR', e); pl = null; }
        }
        setProg(`${cur + 1} / ${N}. kép: második felismerő…`, (cur + (pd ? 0.5 : 0)) / N);
        const cv = await prepImage(items[cur], Math.abs(skew) > 2 && Math.abs(skew) < 30 ? skew : 0);   // kis dőlést a Tesseract maga kezel
        const r = await worker.recognize(cv, {}, { text: true, blocks: true });
        const lines = [];
        for (const bl of r.data.blocks || []) for (const pa of bl.paragraphs || []) for (const ln of pa.lines || []) lines.push({ t: ln.text.replace(/\n$/, ''), conf: ln.confidence });
        if (!lines.length) for (const t of String(r.data.text || '').split('\n')) lines.push({ t, conf: r.data.confidence });
        if (pl && fix) {   // két felismerő: soronként a jobbik
          const m = mergeOcr(pl, lines, { stripLineNo: strip, respace: respaceGcode });
          pages.push({ img: items[cur].url, rot: items[cur].rot, lines: m.map(l => ({ raw: l.raw, t: l.t, conf: l.conf, alt: l.alt })) });
          continue;
        }
        if (pl && !fix) { pages.push({ img: items[cur].url, rot: items[cur].rot, lines: pl.map(l => ({ raw: l.t, t: strip ? l.t.replace(/^\d{1,4}\s+(?=[A-Za-z%#;(/])/, '') : l.t, conf: l.conf })) }); continue; }
        const fixed = fix ? fixGcodeLines(lines.map(l => l.t), { stripLineNo: strip }) : null;
        pages.push({ img: items[cur].url, rot: items[cur].rot, lines: lines.map((l, k) => ({ raw: l.t, t: fix ? fixed[k] : (strip ? l.t.replace(/^\d{1,4}\s+(?=[A-Za-z%#;(/])/, '') : l.t), conf: guessy(l.t) || (fix && fixed[k].replace(/\s+/g, '') !== fixGcodeLine(l.t, { stripLineNo: false }).replace(/\s+/g, '') && /_/.test(fixed[k])) ? Math.min(l.conf, 60) : l.conf })).filter(l => l.t.trim()) });
      }
      setProg('Kész.', 1);
    } catch (err) {
      busy = false; goBtn.disabled = false;
      setProg('Hiba: ' + (err && err.message || err)); return;
    }
    dlg.close();
    reviewDialog(app, pages);
  };
  render();
}

// ---- ellenőrzés: kép és sorok egymás mellett, a bizonytalan sorok sárgán ----
function reviewDialog(app, pages) {
  const LOW = 75;
  const nLow = pages.reduce((a, p) => a + p.lines.filter(l => l.conf < LOW).length, 0);
  const body = `<p class="hint">Nézd át a felismert sorokat a kép mellett, és javítsd, ami hibás. <b>Sárga</b>: bizonytalan felismerés (${nLow} sor) – ezeket mindenképp ellenőrizd. Egy rosszul felismert tizedesjegy veszélyes lehet!</p>
    ${pages.map((p, pi) => `<div class="ocr-page"><div class="ocr-img"><img src="${p.img}" style="transform:rotate(${p.rot}deg)"></div>
      <div class="ocr-lines">${p.lines.map((l, li) => `<input type="text" spellcheck="false" autocapitalize="characters" data-p="${pi}" data-l="${li}" class="${l.conf < LOW ? 'low' : ''}" value="${esc(l.t)}" title="${esc('felismerve: ' + l.raw + ' · ' + Math.round(l.conf) + '%' + (l.alt ? ' · a másik felismerő szerint: ' + l.alt : ''))}">${l.alt ? `<span class="ocr-alt" data-p="${pi}" data-l="${li}" title="A másik felismerő így olvasta – koppints rá, ha ez a jó">↔ ${esc(l.alt)}</span>` : ''}`).join('')}</div></div>`).join('')}`;
  const side = app.focusSide ? app.focusSide() : 'L';
  const dlg = app.dialog({
    title: `Felismert program – ${pages.reduce((a, p) => a + p.lines.length, 0)} sor`,
    body,
    buttons: [['Mégse', null], ['Beszúrás a kurzorhoz', 'ins'], ['Megnyitás új programként', 'new', true]],
    onClose: (v, f) => {
      if (!v) return;
      const text = pages.map((p, pi) => p.lines.map((l, li) => (f.querySelector(`input[data-p="${pi}"][data-l="${li}"]`)?.value ?? l.t).trim()).filter(Boolean).join('\n')).join('\n');
      if (v === 'new') app.loadDoc(side, 'Fényképről.nc', text, null).then(() => { const d = app.docs[side]; d.dirty = true; d.loaded = true; app.updateName(side); app.status('A fényképről beolvasott program megnyitva – mentsd el (mentés).'); app.offerModeSwitch(side, text, { type: 'photo' }); });
      else {
        const ed = app.docs[side].editor, v2 = ed.view, pos = v2.state.selection.main.head;
        v2.dispatch({ changes: { from: pos, insert: text + '\n' } }); app.status('Beszúrva a kurzorhoz.');
      }
    },
  });
  dlg.classList.add('wide', 'ocr-dlg');
  dlg.querySelectorAll('.ocr-lines input').forEach(inp => inp.addEventListener('input', () => inp.classList.remove('low')));
  // a másik felismerő olvasata: koppintásra átveszi
  dlg.querySelectorAll('.ocr-alt').forEach(sp => sp.addEventListener('click', () => {
    const inp = dlg.querySelector(`input[data-p="${sp.dataset.p}"][data-l="${sp.dataset.l}"]`);
    if (inp) { const cur = inp.value; inp.value = sp.textContent.replace(/^↔\s*/, ''); sp.textContent = '↔ ' + cur; inp.classList.remove('low'); }
  }));
}
