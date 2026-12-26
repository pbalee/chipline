// Android licencjegyzék a TÉNYLEGESEN feloldott Gradle-függőségekből.
// Használat (CI, a `cap sync android` után):
//   (cd android && ./gradlew :app:dependencies --configuration releaseRuntimeClasspath -q) > build/android-deps.txt
//   node scripts/android-notices.mjs build/android-deps.txt
// Kimenet: THIRD-PARTY-ANDROID.md (repó) és android/app/src/main/assets/public/THIRD-PARTY-ANDROID.txt (az APK-ba).
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { execFileSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const depsFile = process.argv[2] || join(root, 'build', 'android-deps.txt');
const cache = join(process.env.GRADLE_USER_HOME || join(homedir(), '.gradle'), 'caches', 'modules-2', 'files-2.1');

// --- 1. a fa kimenet feldolgozása: group:name:version (a feloldott, "->" utáni verzióval) ---
export function parseDeps(txt) {
  const mods = new Map(); const projects = new Set();
  for (const line of txt.split(/\r?\n/)) {
    const m = /^[\s|\\+-]*[+\\]--- (.+)$/.exec(line);
    if (!m) continue;
    if (/\((c|n)\)\s*$/.test(m[1])) continue;            // csak megkötés / fel nem oldott – nem valódi függőség
    let s = m[1].replace(/\s*\(\*\)\s*$/, '').trim();
    if (s.startsWith('project ')) { projects.add(s.slice(8).trim()); continue; }
    const arrow = s.split(' -> ');
    const parts = arrow[0].trim().split(':');
    if (parts.length < 2) continue;
    const [g, n] = parts;
    let v = parts[2] || '';
    if (arrow[1]) v = arrow[1].trim().split(' ')[0];
    if (v.includes(':')) v = v.split(':').pop();      // „-> group:name:ver” alak
    mods.set(`${g}:${n}`, { g, n, v });
  }
  return { mods: [...mods.values()].sort((a, b) => (a.g + a.n).localeCompare(b.g + b.n)), projects: [...projects].sort() };
}

// --- 2. licenc a Gradle-gyorsítótárban lévő POM-ból (szülő POM-ot is követve) ---
function pomPath(g, n, v) {
  const d = join(cache, g, n, v);
  if (!existsSync(d)) return null;
  for (const h of readdirSync(d)) { const f = join(d, h, `${n}-${v}.pom`); if (existsSync(f)) return f; }
  return null;
}
const tag = (x, t) => { const m = new RegExp(`<${t}>\\s*([\\s\\S]*?)\\s*</${t}>`).exec(x); return m ? m[1].trim() : ''; };
function pomLicense(g, n, v, depth = 0) {
  const f = pomPath(g, n, v); if (!f || depth > 4) return null;
  const x = readFileSync(f, 'utf8');
  const lic = /<licenses>([\s\S]*?)<\/licenses>/.exec(x);
  if (lic) {
    const names = [...lic[1].matchAll(/<license>([\s\S]*?)<\/license>/g)].map(l => ({ name: tag(l[1], 'name'), url: tag(l[1], 'url') })).filter(l => l.name || l.url);
    if (names.length) return { list: names, src: 'POM' };
  }
  const par = /<parent>([\s\S]*?)<\/parent>/.exec(x);
  if (par) return pomLicense(tag(par[1], 'groupId'), tag(par[1], 'artifactId'), tag(par[1], 'version'), depth + 1);
  return null;
}
// tartalék: ismert csoportok licence (ha a POM nincs a gyorsítótárban)
const KNOWN = [
  [/^androidx\./, 'The Apache Software License, Version 2.0'], [/^com\.google\.guava$/, 'Apache License, Version 2.0'],
  [/^org\.jetbrains\.kotlinx?$/, 'Apache License, Version 2.0'], [/^org\.jetbrains$/, 'Apache License, Version 2.0'],
  [/^org\.jspecify$/, 'Apache License, Version 2.0'], [/^org\.apache\.cordova$/, 'Apache License, Version 2.0'],
  [/^com\.google\.errorprone$/, 'Apache License, Version 2.0'],
];
const isApache = s => /apache/i.test(s) && /2/.test(s);

// a csomag .aar / .jar fájljában lévő NOTICE állományok (Apache-2.0 4.d: ezeket tovább kell adni)
function notices(g, n, v) {
  const d = join(cache, g, n, v); const out = [];
  if (!existsSync(d)) return out;
  for (const h of readdirSync(d)) for (const f of readdirSync(join(d, h))) {
    if (!/\.(aar|jar)$/.test(f) || /-sources\.jar$/.test(f)) continue;
    const file = join(d, h, f);
    let list = [];
    try { list = execFileSync('unzip', ['-Z1', file], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n'); } catch { continue; }
    for (const e of list) {
      if (!/(^|\/)NOTICE(\.txt|\.md)?$/i.test(e)) continue;
      try { const t = execFileSync('unzip', ['-p', file, e], { encoding: 'utf8', maxBuffer: 1 << 24 }).trim(); if (t && !out.some(o => o.text === t)) out.push({ entry: f + '!' + e, text: t }); } catch { /* */ }
    }
    // az .aar-ban lévő classes.jar NOTICE-a
    if (f.endsWith('.aar') && list.includes('classes.jar')) {
      try {
        const tmp = join(root, 'build', 'notice-tmp.jar'); mkdirSync(dirname(tmp), { recursive: true });
        writeFileSync(tmp, execFileSync('unzip', ['-p', file, 'classes.jar'], { maxBuffer: 1 << 28 }));
        for (const e of execFileSync('unzip', ['-Z1', tmp], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n'))
          if (/(^|\/)NOTICE(\.txt|\.md)?$/i.test(e)) { const t = execFileSync('unzip', ['-p', tmp, e], { encoding: 'utf8' }).trim(); if (t && !out.some(o => o.text === t)) out.push({ entry: f + '!classes.jar!' + e, text: t }); }
      } catch { /* */ }
    }
  }
  return out;
}

export function build(txt) {
  const { mods, projects } = parseDeps(txt);
  const rows = mods.map(m => {
    const p = pomLicense(m.g, m.n, m.v);
    let lic = p ? p.list.map(l => l.name || l.url).join(' / ') : (KNOWN.find(([re]) => re.test(m.g)) || [])[1] || 'ELLENŐRIZENDŐ (nincs licencadat)';
    return { ...m, lic, src: p ? 'POM' : 'ismert csoport', notices: notices(m.g, m.n, m.v) };
  });
  return { rows, projects };
}

function write(rows, projects) {
  const other = rows.filter(r => !isApache(r.lic));
  const head = `# Android – külső komponensek (THIRD-PARTY-ANDROID)\n\nAz Android APK-ba ténylegesen bekerülő Gradle-függőségek (releaseRuntimeClasspath, a feloldott verziókkal, a tranzitív függőségekkel együtt). ` +
    `Automatikusan generálva minden Android-fordításkor: scripts/android-notices.mjs. A licenc a csomag Maven POM-jából származik.\n\n` +
    `Saját projektmodulok: ${projects.join(', ') || '–'} (a Capacitor Android modulja MIT licencű, lásd THIRD-PARTY-NOTICES.md).\n\n` +
    `Összesen ${rows.length} csomag; ebből Apache License 2.0: ${rows.length - other.length}` + (other.length ? `, egyéb: ${other.length} (lent külön jelölve)` : '') + `.\n` +
    `Az AndroidX és a Kotlin könyvtárak jellemzően nem tartalmaznak külön NOTICE fájlt; az Apache License 2.0 teljes szövege a jegyzék végén található.\n\n`;
  const tbl = '| Csomag | Verzió | Licenc |\n|---|---|---|\n' + rows.map(r => `| ${r.g}:${r.n} | ${r.v} | ${r.lic}${r.src === 'POM' ? '' : ' *'} |`).join('\n') +
    '\n\n\\* = a POM nem volt elérhető, a licenc az ismert csoport alapján.\n\n';
  const apache = readFileSync(join(root, 'licenses', 'Apache-2.0.txt'), 'utf8');
  const withN = rows.filter(r => r.notices.length);
  const nsec = '## NOTICE állományok\n\n' + (withN.length
    ? 'Az alábbi csomagok saját NOTICE állományt tartalmaznak; ezek szövege változtatás nélkül:\n\n' + withN.map(r => r.notices.map(x => `### ${r.g}:${r.n} ${r.v} (${x.entry})\n\n\`\`\`\n${x.text}\n\`\`\`\n`).join('\n')).join('\n') + '\n'
    : 'A fenti csomagok egyike sem tartalmaz NOTICE állományt (a csomagfájlokat – .aar / .jar, a beágyazott classes.jar-t is – a generátor automatikusan átnézi).\n\n');
  const md = head + tbl + nsec + '## Apache License 2.0 – teljes szöveg\n\n```\n' + apache + '\n```\n';
  writeFileSync(join(root, 'THIRD-PARTY-ANDROID.md'), md);
  const txt = 'ANDROID – KÜLSŐ KOMPONENSEK\n' + '='.repeat(30) + '\n\n' + head.replace(/^# .*\n\n/, '') +
    rows.map(r => `${r.g}:${r.n} ${r.v}\n    Licenc: ${r.lic}`).join('\n') + '\n\n' +
    (withN.length ? 'NOTICE állományok\n' + '-'.repeat(60) + '\n' + withN.map(r => r.notices.map(x => `[${r.g}:${r.n} ${r.v}]\n${x.text}\n`).join('\n')).join('\n') + '\n' : 'NOTICE állomány egyik csomagban sincs.\n\n') + '-'.repeat(60) + '\nApache License 2.0\n' + '-'.repeat(60) + '\n' + apache;
  const out = join(root, 'android', 'app', 'src', 'main', 'assets', 'public');
  if (existsSync(join(root, 'android'))) { mkdirSync(out, { recursive: true }); writeFileSync(join(out, 'THIRD-PARTY-ANDROID.txt'), txt); }
  return { n: rows.length, other };
}

if (process.argv[1] && process.argv[1].endsWith('android-notices.mjs')) {
  const { rows, projects } = build(readFileSync(depsFile, 'utf8'));
  if (!rows.length) { console.error('Nincs feloldott függőség a(z) ' + depsFile + ' fájlban!'); process.exit(1); }
  const r = write(rows, projects);
  console.log(`Android licencjegyzék: ${r.n} csomag, NOTICE: ${rows.filter(x => x.notices.length).length}` + (r.other.length ? `; nem Apache-2.0: ${r.other.map(o => o.g + ':' + o.n + ' (' + o.lic + ')').join(', ')}` : ''));
}
