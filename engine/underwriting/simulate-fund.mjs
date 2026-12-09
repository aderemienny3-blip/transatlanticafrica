#!/usr/bin/env node
// Simulates a whole book of advances, with shared macro shocks (currency crisis, recession).
//   node engine/underwriting/simulate-fund.mjs examples/fund.synthetic.json
// PLANNING TOOL ONLY. Not a lending product, not investment advice.
import { readFileSync } from 'node:fs';
import { makeRng } from '../lib/rng.mjs';
import { validateScenario, simulateFund } from './model.mjs';

const argv = process.argv.slice(2);
const file = argv.find((a) => !a.startsWith('--'));
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? Number(argv[i + 1]) : d; };
if (!file) { console.error('Usage: simulate-fund.mjs <fund.json> [--runs N] [--seed N]'); process.exit(1); }

const cfg = JSON.parse(readFileSync(file, 'utf8'));
if (!(cfg.synthetic === true)) {
  console.error('ERROR Fund configs must set "synthetic": true. Individual real artists need written consent and a legal review before they are modelled.');
  process.exit(1);
}

// A portfolio is built from a template with random spread, so no real artist is implied.
const rng = makeRng(opt('seed', 1) + 1000);
const spread = (x, rel) => x * Math.exp(rel * rng.normal() - 0.5 * rel * rel);
const advances = [];
for (let i = 0; i < cfg.portfolio.count; i++) {
  const t = cfg.portfolio.template;
  advances.push({
    ...t,
    synthetic: true,
    artist: `Synthetic artist ${i + 1}`,
    advanceUsd: Math.round(spread(t.advanceUsd, cfg.portfolio.advanceSpread ?? 0.4) / 50) * 50,
    income: Object.fromEntries(Object.entries(t.income).map(([k, v]) => [k, { ...v, mean: spread(v.mean, cfg.portfolio.incomeSpread ?? 0.5) }])),
  });
}
const problems = advances.flatMap((a, i) => validateScenario(a).map((p) => `advance ${i + 1}: ${p}`));
if (problems.length) { problems.slice(0, 10).forEach((p) => console.error('ERROR ' + p)); process.exit(1); }

const r = simulateFund(advances, { runs: opt('runs', 3000), seed: opt('seed', 1), annualCostRate: cfg.annualCostRate ?? 0.04, macro: cfg.macro });
const $ = (x) => '$' + Number(x).toLocaleString('en-US');
const pct = (x) => (x * 100).toFixed(1) + '%';

console.log(`\n[SYNTHETIC] ${r.advances} advances, ${$(r.investedUsd)} deployed + ${$(r.operatingCostUsd)} operating costs (${pct(cfg.annualCostRate ?? 0.04)} a year, drawn up front), ${r.runs} simulations\n`);
console.log(`  Net multiple on capital (bad / typical / good) ... ${r.netMultipleP5}x / ${r.netMultipleP50}x / ${r.netMultipleP95}x`);
console.log(`  Annual return, IRR (bad / typical / good) ........ ${pct(r.irrP5)} / ${pct(r.irrP50)} / ${pct(r.irrP95)}`);
console.log(`  Chance the fund loses capital .................... ${pct(r.probCapitalLoss)}`);
console.log('\n  "Bad" and "good" are the 5th and 95th percentiles. A shared macro shock hits every advance together,');
console.log('  which is why diversification across artists protects less than it seems.');
console.log('  Planning simulation only, driven entirely by the assumptions in the config.\n');
