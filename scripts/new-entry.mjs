#!/usr/bin/env node
// Scaffolds a blank DRAFT entry that copies the field shape of your existing data,
// so new entries always match your schema. Drafts go to data/drafts/ (not published, not validated).
//   node scripts/new-entry.mjs artist "Name" --city Lagos --country Nigeria
//   node scripts/new-entry.mjs timeline "Short title" --year 1994
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONFIG, loadAll, slug, today } from './lib/shared.mjs';

const [kind, title, ...rest] = process.argv.slice(2);
const flag = (name) => {
  const i = rest.indexOf(`--${name}`);
  return i >= 0 ? rest[i + 1] : undefined;
};

if (!['artist', 'timeline'].includes(kind) || !title) {
  console.error('Usage:\n  new-entry.mjs artist "Name" --city Lagos --country Nigeria\n  new-entry.mjs timeline "Title" --year 1994');
  process.exit(1);
}

function blank(v) {
  if (typeof v === 'string') return '';
  if (typeof v === 'number') return null;
  if (typeof v === 'boolean') return false;
  if (Array.isArray(v)) return [];
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, blank(x)]));
  return null;
}

const data = loadAll();
const sample = (kind === 'artist' ? data.artists : data.timeline)[0] || {};
const entry = blank(sample);
const set = (k, v) => { if (v !== undefined) entry[k] = v; };

if (kind === 'artist') {
  set('id', slug(title));
  set('name', title);
  set('city', flag('city') ?? '');
  set('country', flag('country') ?? '');
} else {
  set('title', title);
  set('year', flag('year') ? Number(flag('year')) : null);
}
entry.sources = [];
entry.lastChecked = today();
entry.status = 'draft';

const dir = join(CONFIG.dataDir, 'drafts');
mkdirSync(dir, { recursive: true });
const file = join(dir, `${kind === 'artist' ? 'artists' : 'timeline'}.draft.json`);
const list = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
list.push(entry);
writeFileSync(file, JSON.stringify(list, null, 2) + '\n');
console.log(`Added draft to ${file}.\nFill it in from real sources, then move it into data/${kind === 'artist' ? 'artists' : 'timeline'}.json and run: npm run data:validate`);
