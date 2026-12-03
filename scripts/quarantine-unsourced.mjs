#!/usr/bin/env node
// Moves timeline entries that have no real source out of the published timeline
// into data/drafts/timeline.draft.json, so they stay as research leads but are never shown.
//   node scripts/quarantine-unsourced.mjs           dry run (shows what would move)
//   node scripts/quarantine-unsourced.mjs --write   do it
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONFIG, getSources, evidenceSources } from './lib/shared.mjs';

const WRITE = process.argv.includes('--write');
const file = join(CONFIG.dataDir, CONFIG.files.timeline.name);
const all = JSON.parse(readFileSync(file, 'utf8'));
if (!Array.isArray(all)) { console.error('timeline.json is not a plain array; edit it by hand.'); process.exit(1); }

const keep = all.filter((t) => evidenceSources(getSources(t)).length > 0);
const move = all.filter((t) => !keep.includes(t));
if (!move.length) { console.log('Nothing to move. Every timeline entry has a source.'); process.exit(0); }
move.forEach((t) => console.log(`${WRITE ? 'moved' : 'would move'}: ${t.year} ${t.title}`));

if (WRITE) {
  const dir = join(CONFIG.dataDir, 'drafts');
  mkdirSync(dir, { recursive: true });
  const df = join(dir, 'timeline.draft.json');
  const existing = existsSync(df) ? JSON.parse(readFileSync(df, 'utf8')) : [];
  writeFileSync(df, JSON.stringify([...existing, ...move], null, 2) + '\n');
  writeFileSync(file, JSON.stringify(keep, null, 2) + '\n');
  console.log(`\nDone. ${move.length} moved to ${df}. Re-add them to timeline.json once they have a source.`);
} else {
  console.log('\nDry run. Add --write to apply.');
}
