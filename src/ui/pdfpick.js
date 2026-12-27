// PDF a rajzoló hátteréhez: lap és lépték kiválasztása, utána a lap képként kerül a rajz alá, valódi méretben.
import { loadScript } from './appfile.js';
export const isPdf = f => !!f && (f.type === 'application/pdf' || /\.pdf$/i.test(f.name || ''));
const SCALES = ['5:1', '4:1', '2:1', '1:1', '1:2', '1:2,5', '1:4', '1:5', '1:10'], ratio = s => { const [a, b] = s.split(':').map(v => parseFloat(v.replace(',', '.'))); return b / a; };
// eredmény: { img, k } – k: egy képpont hány mm a darabon; vagy null, ha mégse
export async function pickPdf(app, file) {
  if (file.size > 80e6) throw new Error('Ez a PDF túl nagy (80 MB fölött van).');
  let doc; try { if (!window.CncPdf) await loadScript('pdf.js'); doc = await window.CncPdf.open(new Uint8Array(await file.arrayBuffer())); } catch (e) { throw new Error(e && e.name === 'PasswordException' ? 'Ez a PDF jelszóval védett, így nem tudom megnyitni.' : 'Ezt a PDF-et nem tudom megnyitni, sérült lehet.'); }
  let sel = 1, live = true; const coarse = matchMedia('(pointer: coarse)').matches;
  const ok = await new Promise(res => {
    const dlg = app.dialog({ title: 'PDF a háttérbe', buttons: [['Mégse', 'cancel'], ['Háttérbe', 'ok', true]], onClose: v => { live = false; res(v === 'ok' && dlg._scale); },
      body: `<div class="pdfp">${doc.n > 1 ? `<p class="hint">${doc.n} lap van benne. Válaszd ki, amelyiken a darab van.</p>` : ''}<div class="pdf-pages" role="radiogroup" aria-label="Lap"></div>
        <label class="row">A rajz léptéke<select>${SCALES.map(s => `<option ${s === '1:1' ? 'selected' : ''}>${s}</option>`).join('')}</select></label><p class="hint">A lépték a szövegmezőben van. Ha nem tudod, hagyd így, és a rajzolóban a Méretre gombbal egy ismert méretből állítsd be.</p></div>` });
    dlg.classList.add('pdfdlg'); const box = dlg.querySelector('.pdf-pages'), s = dlg.querySelector('select'); dlg._scale = s.value; s.onchange = () => { dlg._scale = s.value; };
    const mark = () => box.querySelectorAll('button').forEach(b => { b.classList.toggle('on', +b.dataset.p === sel); b.setAttribute('aria-checked', String(+b.dataset.p === sel)); });
    const add = i => { const b = document.createElement('button'); b.type = 'button'; b.dataset.p = i; b.setAttribute('role', 'radio'); b.innerHTML = `<span class="pg"></span><span>${i}. lap</span>`; b.onclick = () => { sel = i; mark(); }; b.ondblclick = () => dlg.querySelector('.dlg-foot button.primary').click(); box.append(b); return b; };
    const B = [...Array(Math.min(doc.n, 200))].map((_, i) => add(i + 1)); mark();
    (async () => { for (const b of B) { if (!live) return; try { const t = await doc.page(+b.dataset.p, doc.n > 1 ? 320 : 900); if (!live) return; b.querySelector('.pg').append(t.img); b.title = `${Math.round(t.w)} × ${Math.round(t.h)} mm`; } catch { b.querySelector('.pg').textContent = 'Nem rajzolható ki'; } } })();
  });
  try { if (!ok) return null; app.status('A PDF lapja rajzolódik…'); const p = await doc.page(sel, coarse ? 2600 : 4200); app.status(''); return { img: p.img, k: p.mm / Math.max(p.img.width, p.img.height) * ratio(ok) }; }
  catch { throw new Error('Ezt a lapot nem tudom kirajzolni.'); } finally { doc.close(); }
}
