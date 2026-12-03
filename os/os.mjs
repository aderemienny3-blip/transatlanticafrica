#!/usr/bin/env node
// The Transatlantic Africa operating system.
//   node os/os.mjs check                 validate the OS files and enforce the finance lock (use in CI)
//   node os/os.mjs status                gates, objectives and the top 3 priorities from real data
//   node os/os.mjs review                write this week's review and save a metrics snapshot
//   node os/os.mjs cadence               what is due today
//   node os/os.mjs risks                 risk register, highest first
//   node os/os.mjs decision "Title"      new decision record
//   node os/os.mjs attest <id> --by "Name" --evidence "link or file" [--note "..."]
//   add --no-db to skip the database
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadOS, listDecisions, readJson } from './lib/load.mjs';
import { collectMetrics } from './lib/metrics.mjs';
import { evaluateGates, nextActions, okrProgress } from './lib/gates.mjs';
import { validateOS, riskScore, overdueRisks } from './lib/schema.mjs';
import { buildReview } from './lib/report.mjs';
import { isoWeek, dueToday } from './lib/time.mjs';

const root = process.cwd();
const [cmd, ...rest] = process.argv.slice(2);
const flag = (n) => { const i = rest.indexOf(`--${n}`); return i >= 0 ? rest[i + 1] : undefined; };
const noDb = rest.includes('--no-db');
const today = () => new Date().toISOString().slice(0, 10);

// load local env for DATABASE_URL (optional)
for (const f of ['.env.local', '.env']) {
  if (!existsSync(f)) continue;
  for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const os = loadOS(root);
if (!os.config) { console.error('No os/config.json. Run this from the project root.'); process.exit(1); }

const icon = { pass: 'OK  ', fail: 'FAIL', unknown: ' ?  ' };
const gateLabel = { passed: 'PASSED', open: 'OPEN', locked: 'LOCKED', unknown: 'NO DATA' };

async function state() {
  const metrics = await collectMetrics({ root, db: !noDb });
  const gates = evaluateGates(os.config, metrics.values, os.attestations.attestations);
  const okrs = okrProgress(os.okrs, metrics.values);
  return { metrics, gates, okrs, actions: nextActions(gates) };
}

const commands = {
  async check() {
    const { gates } = await state();
    const errors = validateOS(os, gates);
    if (errors.length) { errors.forEach((e) => console.error('ERROR ' + e)); console.error(`\nOS check failed: ${errors.length} problem(s).`); process.exit(1); }
    const late = overdueRisks(os.risks);
    late.forEach((r) => console.warn(`warning: risk ${r.id} "${r.title}" is overdue for review (${r.reviewBy})`));
    console.log(`OS check passed. ${os.config.gates.length} gates, ${os.risks.risks.length} risks, ${os.attestations.attestations.length} attestations. Live finance: ${os.config.finance.liveEnabled ? 'ON' : 'off (simulation only)'}.`);
  },

  async status() {
    const { metrics, gates, okrs, actions } = await state();
    console.log(`\n${os.config.name}: status ${today()}  (${metrics.sources.database ? 'files + database' : 'files only'})\n`);
    console.log('TOP PRIORITIES');
    if (actions.length) actions.forEach((a, i) => console.log(`  ${i + 1}. [${a.gate}] ${a.text}  (${a.detail})`)); else console.log('  none: review strategy');
    console.log('\nGATES');
    for (const g of gates) {
      console.log(`  ${g.id} ${g.name.padEnd(24)} ${gateLabel[g.status]}${g.status === 'locked' ? ` (needs ${g.blockedBy.join(', ')})` : ''}`);
      if (g.status !== 'locked') for (const c of g.criteria) console.log(`      [${icon[c.status]}] ${c.text}: ${c.detail}`);
    }
    console.log('\nOBJECTIVES ' + os.okrs.period);
    for (const o of okrs) {
      console.log(`  ${o.id} ${o.title}`);
      for (const k of o.keyResults) console.log(`      ${k.id} ${k.text}: ${k.actual ?? 'no data'} / ${k.op} ${k.target}  ${k.progress === null ? '' : Math.round(k.progress * 100) + '%'}`);
    }
    console.log('');
  },

  async review() {
    const { metrics, gates, okrs, actions } = await state();
    const snapDir = join(root, 'os', 'snapshots');
    mkdirSync(snapDir, { recursive: true });
    const prevFile = readdirSync(snapDir).filter((f) => f.endsWith('.json')).sort().filter((f) => f.slice(0, 10) < today()).at(-1);
    const previous = prevFile ? readJson(join(snapDir, prevFile)) : null;
    const md = buildReview({ os, metrics, previous, gates, okrs, actions, decisions: listDecisions(root) });
    mkdirSync(join(root, 'os', 'reviews'), { recursive: true });
    const file = join(root, 'os', 'reviews', `${isoWeek()}.md`);
    writeFileSync(file, md);
    writeFileSync(join(snapDir, `${today()}.json`), JSON.stringify({ date: today(), values: metrics.values }, null, 2));
    console.log(`Wrote ${file}\nSaved snapshot os/snapshots/${today()}.json`);
  },

  async cadence() {
    const due = dueToday(os.config.cadence);
    console.log(`Due today (${today()}):`);
    due.forEach((c) => { console.log(`  ${c.name} (${c.every})`); c.do.forEach((s) => console.log(`    - ${s}`)); });
  },

  async risks() {
    const late = new Set(overdueRisks(os.risks).map((r) => r.id));
    [...os.risks.risks].sort((a, b) => riskScore(b) - riskScore(a)).forEach((r) =>
      console.log(`${String(riskScore(r)).padStart(2)}/25  ${r.id}  ${r.title}  [${r.owner}]  review by ${r.reviewBy}${late.has(r.id) ? '  OVERDUE' : ''}\n          ${r.mitigation}`));
  },

  async decision() {
    const title = rest.find((a) => !a.startsWith('--'));
    if (!title) { console.error('Give the decision a title: node os/os.mjs decision "Use Neon for the database"'); process.exit(1); }
    const dir = join(root, 'os', 'decisions');
    mkdirSync(dir, { recursive: true });
    const n = String(readdirSync(dir).filter((f) => /^\d{4}-/.test(f)).length + 1).padStart(4, '0');
    const slug = title.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
    const file = join(dir, `${n}-${slug}.md`);
    writeFileSync(file, `# ${title}\n\nStatus: proposed\nDate: ${today()}\nDecider: \n\n## Context\nWhat is forcing a decision now?\n\n## Options\n1. \n2. \n\n## Decision\n\n## Consequences\nWhat gets easier, what gets harder, what must we watch?\n\n## Review on\n`);
    console.log('Created ' + file);
  },

  async attest() {
    const id = rest.find((a) => !a.startsWith('--'));
    const by = flag('by'), evidence = flag('evidence');
    if (!id || !by || !evidence) { console.error('Usage: node os/os.mjs attest <id> --by "Name" --evidence "link or file" [--note "..."]'); process.exit(1); }
    const file = join(root, 'os', 'attestations.json');
    const data = readJson(file, { attestations: [] });
    data.attestations.push({ id, by, date: today(), evidence, note: flag('note') ?? '' });
    writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
    console.log(`Recorded "${id}" by ${by} on ${today()}. Run: node os/os.mjs status`);
  },
};

if (!commands[cmd]) {
  console.log('Commands: check, status, review, cadence, risks, decision "Title", attest <id> --by --evidence');
  process.exit(cmd ? 1 : 0);
}
await commands[cmd]();
