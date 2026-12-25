// Használati útmutató: docs/UTMUTATO.md -> a programban megnyíló lap (src/guide.gen.js) és a képei (www/utmutato)
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, readdirSync } from 'fs';
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = s => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img src="$2" alt="$1" loading="lazy">').replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\*([^*]+)\*/g, '<i>$1</i>');
export function guideHtml(md) {
  const out = [], toc = [], L = md.split('\n'); let list = null, n = 0; const end = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (let i = 0; i < L.length; i++) {
    const l = L[i]; let m;
    if (!l.trim()) { if (!/^(\d+\.|-) /.test(L[i + 1] || '')) end(); continue; }
    if ((m = /^(#+) (.*)/.exec(l))) { end(); const h = m[1].length; if (h === 1) out.push(`<h1>${inline(m[2])}</h1>`, '@toc'); else { const id = 'g' + ++n; if (h === 2) toc.push([id, m[2]]); out.push(`<h${h} id="${id}">${inline(m[2])}</h${h}>`); } }
    else if (l[0] === '|') { end(); const rows = []; for (; (L[i] || '')[0] === '|'; i++) rows.push(L[i].slice(1, -1).split('|').map(c => c.trim())); i--; out.push(`<table><tr>${rows[0].map(c => `<th>${inline(c)}</th>`).join('')}</tr>${rows.slice(2).map(r => `<tr>${r.map(c => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</table>`); }
    else if (l[0] === '>') { end(); out.push(`<blockquote>${inline(l.slice(1).trim())}</blockquote>`); }
    else if ((m = /^(\d+\.|-) (.*)/.exec(l))) { const t = m[1] === '-' ? 'ul' : 'ol'; if (list !== t) { end(); out.push(`<${t}>`); list = t; } out.push(`<li>${inline(m[2])}</li>`); }
    else if (/^!\[/.test(l)) { end(); m = /^!\[([^\]]*)\]/.exec(l); out.push(`<figure>${inline(l)}<figcaption>${esc(m[1])}</figcaption></figure>`); }
    else { end(); out.push(`<p>${inline(l)}</p>`); }
  }
  end(); return out.join('\n').replace('@toc', () => `<nav>${toc.map(([id, t]) => `<a href="#${id}">${inline(t)}</a>`).join('')}</nav>`);
}
export function buildGuide() {
  writeFileSync('src/guide.gen.js', '// automatikusan generált (scripts/guide.mjs)\nexport const GUIDE = ' + JSON.stringify(guideHtml(readFileSync('docs/UTMUTATO.md', 'utf8'))) + ';\n');
  mkdirSync('www/utmutato', { recursive: true }); for (const f of readdirSync('docs/utmutato')) copyFileSync('docs/utmutato/' + f, 'www/utmutato/' + f);
}
