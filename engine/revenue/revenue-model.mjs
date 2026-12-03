#!/usr/bin/env node
// Turns your assumptions into a 5-year revenue, cost and cash picture for three scenarios.
//   node engine/revenue/revenue-model.mjs [assumptions.json]
// Writes revenue-model-output.csv. Illustrative: it multiplies the numbers you give it.
import { readFileSync, writeFileSync } from 'node:fs';

const file = process.argv[2] ?? new URL('./assumptions.example.json', import.meta.url);
const A = JSON.parse(readFileSync(file, 'utf8'));
const scenarios = ['low', 'base', 'high'];

export function project(A, sc) {
  const out = [];
  let cumulative = 0;
  for (let y = 1; y <= A.years; y++) {
    const streams = Object.fromEntries(A.streams.map((s) => {
      if (y < s.startYear) return [s.name, 0];
      const k = y - s.startYear;
      const units = s.units[sc] * (1 + s.unitGrowth[sc]) ** k;
      const price = s.price[sc] * (1 + s.priceGrowth) ** k;
      return [s.name, units * price];
    }));
    const recurring = Object.values(streams).reduce((a, b) => a + b, 0);
    const grants = A.grantsByYear[sc][y - 1] ?? 0;
    const people = A.costs.headcountByYear[sc][y - 1] * A.costs.costPerHead;
    const infra = A.costs.infraAndOtherPerYear[sc] * (1 + A.costs.infraGrowth) ** (y - 1);
    const costs = people + infra;
    const net = recurring + grants - costs;
    cumulative += net;
    out.push({ year: y, scenario: sc, ...streams, recurring, grants, costs, net, cumulative });
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const $ = (x) => (x < 0 ? '-$' : '$') + Math.abs(Math.round(x)).toLocaleString('en-US');
  const rows = scenarios.flatMap((sc) => project(A, sc));
  console.log('\nILLUSTRATIVE, built only from the assumptions file. Not a forecast.\n');
  for (const sc of scenarios) {
    const r = rows.filter((x) => x.scenario === sc);
    console.log(`${sc.toUpperCase()} case`);
    console.log('  Year   Recurring revenue   Grants      Costs       Net        Cumulative');
    r.forEach((x) => console.log(`  ${String(x.year).padEnd(6)} ${$(x.recurring).padStart(16)}  ${$(x.grants).padStart(9)}  ${$(x.costs).padStart(10)}  ${$(x.net).padStart(10)}  ${$(x.cumulative).padStart(11)}`));
    const be = r.find((x) => x.recurring - x.costs >= 0);
    console.log(`  Recurring revenue covers costs from: ${be ? 'year ' + be.year : 'not within ' + A.years + ' years'}\n`);
  }
  const names = A.streams.map((s) => s.name);
  const head = ['scenario', 'year', ...names, 'recurring', 'grants', 'costs', 'net', 'cumulative'];
  const csv = [head.join(','), ...rows.map((r) => [r.scenario, r.year, ...names.map((n) => Math.round(r[n])), ...['recurring', 'grants', 'costs', 'net', 'cumulative'].map((k) => Math.round(r[k]))].join(','))];
  writeFileSync('revenue-model-output.csv', csv.join('\n') + '\n');
  console.log('Saved revenue-model-output.csv (open in Excel or Google Sheets).');
}
