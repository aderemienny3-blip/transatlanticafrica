#!/usr/bin/env node
// Builds the chart from signal CSVs.
//   node engine/chart/compute-chart.mjs                         latest period found in data/signals
//   node engine/chart/compute-chart.mjs --period 2026-10
//   node engine/chart/compute-chart.mjs --publish               also saves a permanent snapshot in data/charts/history
//   node engine/chart/compute-chart.mjs --artists a.json --signals dir --out dir --allow-synthetic   (demo mode)
// With no signal files it writes an honest "no-data" chart and exits 0, so the site build never breaks.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseCsv } from '../lib/csv.mjs';
import { loadArtists } from '../lib/archive.mjs';
import { computeChart, prevPeriod } from './chart.mjs';

const argv = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : fallback;
};
const has = (name) => argv.includes(`--${name}`);

const signalsDir = opt('signals', 'data/signals');
const outDir = opt('out', 'data/generated');
const artistsPath = opt('artists', 'data/artists.json');
const historyDir = 'data/charts/history';
const method = JSON.parse(readFileSync(new URL('./methodology.json', import.meta.url), 'utf8'));
mkdirSync(outDir, { recursive: true });

const write = (chart) => writeFileSync(join(outDir, 'charts.json'), JSON.stringify(chart, null, 2));

const files = existsSync(signalsDir) ? readdirSync(signalsDir).filter((f) => f.endsWith('.csv')) : [];
const rows = files.flatMap((f) => parseCsv(readFileSync(join(signalsDir, f), 'utf8')));

const artists = loadArtists(artistsPath);
const periods = [...new Set(rows.map((r) => r.period).filter((p) => /^\d{4}-\d{2}$/.test(p)))].sort();
const period = opt('period', periods.at(-1) ?? new Date().toISOString().slice(0, 7));

let previousChart = null;
const prevFile = join(historyDir, `${prevPeriod(period)}.json`);
if (existsSync(prevFile)) previousChart = JSON.parse(readFileSync(prevFile, 'utf8'));

const chart = computeChart({
  artists, signals: rows, period, method,
  allowSynthetic: has('allow-synthetic'),
  previousChart,
  asOf: opt('as-of') ? new Date(opt('as-of')) : new Date(),
});
write(chart);

if (chart.status === 'invalid') {
  chart.errors.slice(0, 25).forEach((e) => console.error('ERROR ' + e));
  if (chart.errors.length > 25) console.error(`... and ${chart.errors.length - 25} more`);
  console.error(`\nChart not built: ${chart.errors.length} problem(s) in the signal data.`);
  // Replace the file with an honest empty state so a broken import can never publish a bad chart.
  write({ status: 'no-data', period, generatedAt: chart.generatedAt, methodologyVersion: method.version, synthetic: false, message: 'The latest data import failed validation, so no chart is shown.', entries: [], unranked: [], warnings: [] });
  process.exit(1);
}

chart.warnings.forEach((w) => console.warn('note: ' + w));
if (chart.status === 'ok') {
  console.log(`Chart ${chart.period}: ${chart.entries.length} ranked, ${chart.unranked.length} unranked${chart.synthetic ? ' (SYNTHETIC DEMO DATA)' : ''}.`);
  chart.entries.slice(0, 10).forEach((e) => console.log(`  ${String(e.rank).padStart(2)}. ${e.name.padEnd(26)} score ${String(e.score).padStart(5)}  confidence ${e.confidence}${e.flags.length ? '  [' + e.flags.join(', ') + ']' : ''}`));
} else {
  console.log(`Chart ${chart.period}: ${chart.message}`);
}

if (has('publish')) {
  if (chart.status !== 'ok') { console.error('Nothing to publish.'); process.exit(1); }
  if (chart.synthetic) { console.error('Refusing to publish a synthetic chart.'); process.exit(1); }
  mkdirSync(historyDir, { recursive: true });
  const file = join(historyDir, `${chart.period}.json`);
  if (existsSync(file)) { console.error(`${file} already exists. Published charts are permanent; they are never overwritten.`); process.exit(1); }
  writeFileSync(file, JSON.stringify(chart, null, 2));
  console.log(`Published ${file}. Commit it to make this chart permanent.`);
}
