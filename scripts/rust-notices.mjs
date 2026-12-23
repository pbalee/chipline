// Windows-változat (Tauri) licencjegyzéke: a ténylegesen beforduló Rust-csomagok (crate-ek)
// a Cargo feloldott függőségi gráfjából, Windows célplatformra szűrve, a csomagok saját licencfájljaival.
// Használat: node scripts/rust-notices.mjs   → THIRD-PARTY-WINDOWS.md (repó) + www/THIRD-PARTY-WINDOWS.txt (a programba)
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const target = process.env.NOTICES_TARGET || 'x86_64-pc-windows-msvc';
const meta = JSON.parse(execFileSync('cargo', ['metadata', '--format-version', '1', '--locked', '--manifest-path', join(root, 'src-tauri', 'Cargo.toml'), '--filter-platform', target], { encoding: 'utf8', maxBuffer: 1 << 28 }));
const pk = new Map(meta.packages.map(p => [p.id, p]));
const nodes = new Map(meta.resolve.nodes.map(n => [n.id, n]));
// bejárás a gyökérből, csak a futó programba kerülő („normal”) függőségek mentén
const seen = new Set(); const stack = [meta.resolve.root];
while (stack.length) {
  const id = stack.pop(); if (seen.has(id)) continue; seen.add(id);
  for (const d of (nodes.get(id) || {}).deps || []) if (d.dep_kinds.some(k => k.kind === null)) stack.push(d.pkg);
}
seen.delete(meta.resolve.root);
const rows = [...seen].map(id => pk.get(id)).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
const lic = (p) => {
  const dir = dirname(p.manifest_path); const out = [];
  try { for (const f of readdirSync(dir).sort()) if (/^(LICEN[CS]E|COPYING|NOTICE|UNLICENSE)/i.test(f)) { try { out.push({ f, t: readFileSync(join(dir, f), 'utf8').trim() }); } catch { /* */ } } } catch { /* */ }
  if (!out.length && p.license_file) { try { out.push({ f: p.license_file, t: readFileSync(join(dir, p.license_file), 'utf8').trim() }); } catch { /* */ } }
  return out;
};
const pj = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
let md = `# Windows-változat – külső komponensek (THIRD-PARTY-WINDOWS)\n\nChipLine ${pj.version}, Windows (Tauri). A programba ténylegesen befordított Rust-csomagok (${target} célplatform, a Cargo feloldott függőségi gráfjából, a fordításhoz használt eszközök nélkül), a csomagok saját licencfájljainak teljes szövegével. Automatikusan generálva: scripts/rust-notices.mjs.\n\n` +
  `Az MPL-2.0 licencű csomagokat (${rows.filter(p => /MPL/.test(p.license || '')).map(p => p.name).join(', ') || '–'}) a program változtatás nélkül használja; forráskódjuk nyilvánosan elérhető: https://crates.io/crates/<név>.\n\n` +
  `A program a Windows beépített **Microsoft Edge WebView2** motorját használja (a Windows része, a program nem tartalmazza és nem terjeszti).\n\nÖsszesen ${rows.length} csomag.\n\n| Csomag | Verzió | Licenc |\n|---|---|---|\n` +
  rows.map(p => `| ${p.name} | ${p.version} | ${p.license || (p.license_file ? 'lásd a licencfájlt' : 'ELLENŐRIZENDŐ')} |`).join('\n') + '\n\n## Licencszövegek\n\n';
const seenText = new Map();
for (const p of rows) {
  const ls = lic(p);
  md += `### ${p.name} ${p.version} (${p.license || '–'})\n\n`;
  if (!ls.length) { md += '_A csomag nem tartalmaz külön licencfájlt; a licenc a fenti azonosító szerint (a szabványos szöveg: https://spdx.org/licenses/)._\n\n'; continue; }
  for (const { f, t } of ls) {
    const k = t.replace(/\s+/g, ' ');
    if (seenText.has(k)) { md += `${f}: azonos a(z) ${seenText.get(k)} csomag szövegével.\n\n`; continue; }
    seenText.set(k, p.name + ' ' + p.version);
    md += `${f}:\n\n\`\`\`\n${t}\n\`\`\`\n\n`;
  }
}
writeFileSync(join(root, 'THIRD-PARTY-WINDOWS.md'), md);
if (existsSync(join(root, 'www'))) writeFileSync(join(root, 'www', 'THIRD-PARTY-WINDOWS.txt'), md.replace(/```\n?/g, '').replace(/^#+ /gm, '').replace(/\*\*/g, ''));
const noLic = rows.filter(p => !p.license && !p.license_file);
console.log(`Windows licencjegyzék: ${rows.length} csomag` + (noLic.length ? `; licencadat nélkül: ${noLic.map(p => p.name).join(', ')}` : ''));
