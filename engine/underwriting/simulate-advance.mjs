#!/usr/bin/env node
// Simulates one artist advance from a scenario file.
//   node engine/underwriting/simulate-advance.mjs examples/scenario.synthetic.json
//   ... --runs 20000 --seed 7 --max-advance --sensitivity
// PLANNING TOOL ONLY. Not a lending product, not advice.
import { readFileSync } from 'node:fs';
import { validateScenario, simulateAdvance, maxAdvance, sensitivity } from './model.mjs';

const argv = process.argv.slice(2);
const file = argv.find((a) => !a.startsWith('--'));
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? Number(argv[i + 1]) : d; };
const has = (n) => argv.includes(`--${n}`);

if (!file) { console.error('Usage: simulate-advance.mjs <scenario.json> [--runs N] [--seed N] [--max-advance] [--sensitivity]'); process.exit(1); }
const scenario = JSON.parse(readFileSync(file, 'utf8'));
const problems = validateScenario(scenario);
if (problems.length) { problems.forEach((p) => console.error('ERROR ' + p)); process.exit(1); }

const o = { runs: opt('runs', 10000), seed: opt('seed', 1) };
const r = simulateAdvance(scenario, o);
const $ = (x) => '$' + Number(x).toLocaleString('en-US');
const pct = (x) => (x * 100).toFixed(1) + '%';

console.log(`\n${scenario.synthetic ? '[SYNTHETIC EXAMPLE] ' : ''}${scenario.artist ?? 'Scenario'}: ${$(r.advanceUsd)} advance, repay ${$(r.targetRepaymentUsd)} from ${pct(scenario.recoupShare)} of income over up to ${scenario.termMonths} months (${r.runs} simulations)\n`);
console.log(`  Chance of full repayment ........ ${pct(r.probFullRecoup)}`);
console.log(`  Chance of losing money .......... ${pct(r.probLoss)}   (recovering less than ${$(r.advanceUsd)})`);
console.log(`  Expected return ................. ${pct(r.expectedReturn)}`);
console.log(`  Recovered (bad / typical / good)  ${$(r.recoveredP5)} / ${$(r.recoveredP50)} / ${$(r.recoveredP95)}   (5th / 50th / 95th percentile)`);
console.log(`  Typical months to repay ......... ${r.medianMonthsToRecoup ?? 'not repaid in most runs'}`);

if (has('max-advance')) {
  const m = maxAdvance(scenario, { runs: Math.min(o.runs, 4000), seed: o.seed });
  console.log(`\n  Largest advance meeting the risk limits: ${$(m.advanceUsd)}\n  ${m.reason}`);
}
if (has('sensitivity')) {
  const s = sensitivity(scenario, { runs: Math.min(o.runs, 4000), seed: o.seed });
  console.log(`\n  What moves the result most (baseline return ${pct(s.baselineReturn)}):`);
  s.rows.forEach((x) => {
    const d = (x.deltaReturn >= 0 ? '+' : '-') + Math.abs(x.deltaReturn * 100).toFixed(1);
    console.log(`    ${x.label.padEnd(30)} ${d.padStart(6)} pts   loss chance ${pct(x.probLoss)}`);
  });
}
console.log('\nAssumptions drive every number above. This is a planning simulation, not a lending offer.\n');
