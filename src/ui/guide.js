// Használati útmutató ablaka (a szöveg: docs/UTMUTATO.md)
import { GUIDE } from '../guide.gen.js';
export function openGuide(app) {
  const d = app.dialog({ title: 'Használati útmutató', body: `<div class="guide">${GUIDE}</div>`, buttons: [['Tartalom', 'toc'], ['Bezár', 'ok', true]] });
  d.classList.add('wide', 'guidedlg'); const box = d.querySelector('.guide');
  d.querySelector('button[value=toc]').onclick = e => { e.preventDefault(); box.querySelector('h1').scrollIntoView({ block: 'start' }); };
  box.addEventListener('click', e => { const a = e.target.closest('a[href^="#"]'); if (!a) return; e.preventDefault(); const t = box.querySelector(a.getAttribute('href')); if (t) t.scrollIntoView({ block: 'start' }); });
  for (const a of box.querySelectorAll('a[href^="http"]')) a.replaceWith(`${a.textContent} (${a.getAttribute('href').replace(/^https:\/\//, '')})`);   // a programon belül nincs böngésző
  setTimeout(() => { if (document.activeElement) document.activeElement.blur(); box.parentElement.scrollTop = 0; }, 0); return d;
}
