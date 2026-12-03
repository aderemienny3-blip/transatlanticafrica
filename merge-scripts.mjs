// One-time setup helper. Run from your project root:   node merge-scripts.mjs
// - Adds the data-kit and engine scripts to package.json (keeps everything else, saves package.json.bak first)
// - Adds the ignore rules to .gitignore (skips lines that are already there)
// Safe to run twice. Delete this file afterwards if you like.
import { existsSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';

const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const need = ['package.json', 'package.scripts.json', 'package.scripts.engine.json'];
const missing = need.filter((f) => !existsSync(f));
if (missing.length) {
  console.error(`Missing: ${missing.join(', ')}.\nRun this from the project root, after unzipping both kits.`);
  process.exit(1);
}

const pkg = read('package.json');
const added = [];
const changed = [];
const original = pkg.scripts ?? {};
// The engine kit comes last, so its dev/build (which include the chart step) win.
const incoming = { ...(read('package.scripts.json').scripts ?? {}), ...(read('package.scripts.engine.json').scripts ?? {}) };
const merged = { ...original };
for (const [name, cmd] of Object.entries(incoming)) {
  if (!(name in original)) added.push(name);
  else if (original[name] !== cmd) changed.push(`${name}: "${original[name]}"  ->  "${cmd}"`);
  merged[name] = cmd;
}

if (!existsSync('package.json.bak')) copyFileSync('package.json', 'package.json.bak');
pkg.scripts = merged;
writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n');

let ignored = 0;
let current = existsSync('.gitignore') ? readFileSync('.gitignore', 'utf8') : '';
for (const file of ['gitignore.append.txt', 'gitignore.engine.append.txt']) {
  if (!existsSync(file)) continue;
  const have = new Set(current.split(/\r?\n/).map((l) => l.trim()));
  const fresh = readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith('#') && !have.has(l.trim()));
  if (fresh.length) {
    current = current.replace(/\s*$/, '\n') + '\n' + fresh.join('\n') + '\n';
    ignored += fresh.length;
  }
}
writeFileSync('.gitignore', current);

console.log(`package.json updated (backup: package.json.bak)`);
console.log(`  added ${added.length} script(s): ${added.join(', ') || 'none'}`);
if (changed.length) console.log(`  replaced ${changed.length} existing script(s):\n    ` + changed.join('\n    '));
console.log(`.gitignore: ${ignored} line(s) added`);
console.log('\nNext: pnpm data:validate');
