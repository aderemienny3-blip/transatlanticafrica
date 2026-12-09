import test from 'node:test';
import assert from 'node:assert/strict';
import { loadOS } from '../lib/load.mjs';
import { evaluateGates, nextActions, okrProgress, findAttestation } from '../lib/gates.mjs';
import { validateOS } from '../lib/schema.mjs';
import { consecutiveEndingLatest, METRIC_IDS } from '../lib/metrics.mjs';
import { isoWeek, dueToday } from '../lib/time.mjs';
import { deltas } from '../lib/report.mjs';

const os = loadOS('.');
const blank = Object.fromEntries(METRIC_IDS.map((id) => [id, null]));
const good = { ...blank, 'archive.cities.documented': 6, 'archive.artists.verified': 30, 'archive.artists.failing': 0, 'archive.sources': 80, 'chart.published.count': 7, 'chart.published.consecutive': 7, 'chart.live.synthetic': 0 };
const att = (id, date = '2026-11-01') => ({ id, by: 'T', date, evidence: 'x' });
const NOW = new Date('2026-11-28T00:00:00Z');

test('shipped OS files are internally consistent', () => {
  const gates = evaluateGates(os.config, blank, [], NOW);
  assert.deepEqual(validateOS(os, gates), []);
});

test('missing data is "unknown", never a pass', () => {
  const g = evaluateGates(os.config, blank, [], NOW);
  assert.equal(g[0].status, 'unknown');
  assert.ok(g[0].criteria.every((c) => c.status === 'unknown'));
});

test('real shortfalls open a gate; later gates stay locked', () => {
  const g = evaluateGates(os.config, { ...good, 'archive.artists.verified': 4 }, [], NOW);
  assert.equal(g[0].status, 'open');
  assert.equal(g[1].status, 'locked');
  assert.deepEqual(g[1].blockedBy, ['G0']);
});

test('G0 passes on metrics alone; G1 also needs the data-rights attestation', () => {
  let g = evaluateGates(os.config, good, [], NOW);
  assert.equal(g[0].status, 'passed');
  assert.equal(g[1].status, 'open');
  g = evaluateGates(os.config, good, [att('signal-data-rights')], NOW);
  assert.equal(g[1].status, 'passed');
});

test('a synthetic live chart blocks G1 even with a published chart', () => {
  const g = evaluateGates(os.config, { ...good, 'chart.live.synthetic': 1 }, [att('signal-data-rights')], NOW);
  assert.equal(g[1].status, 'open');
});

test('attestations expire', () => {
  assert.equal(findAttestation([att('a', '2025-01-01')], 'a', 12, NOW).status, 'fail');
  assert.equal(findAttestation([att('a', '2026-06-01')], 'a', 12, NOW).status, 'pass');
  assert.equal(findAttestation([], 'a', 12, NOW).status, 'fail');
});

test('finance cannot be switched on before G3 passes', () => {
  const live = { ...os, config: { ...os.config, finance: { liveEnabled: true } } };
  const errs = validateOS(live, evaluateGates(live.config, good, [att('signal-data-rights')], NOW));
  assert.ok(errs.some((e) => /G3 has not passed/.test(e)));
  const allAtt = ['signal-data-rights', 'data-licence-reviewed', 'buyer-conversations', 'legal-opinion-finance', 'consent-forms-reviewed', 'firewall-audit', 'regulator-position'].map((i) => att(i));
  const gates = evaluateGates(live.config, good, allAtt, NOW);
  assert.equal(gates[3].status, 'passed');
  assert.deepEqual(validateOS(live, gates), []);
});

test('validator catches bad references', () => {
  const bad = structuredClone(os);
  bad.okrs.objectives[0].keyResults[0].metric = 'made.up';
  bad.risks.risks[0].owner = 'nobody';
  bad.attestations.attestations.push({ id: 'x' });
  const errs = validateOS(bad, []);
  assert.ok(errs.some((e) => /unknown metric/.test(e)));
  assert.ok(errs.some((e) => /not a role/.test(e)));
  assert.ok(errs.some((e) => /missing "by"/.test(e)));
});

test('consecutive months counts the unbroken run ending at the latest', () => {
  assert.equal(consecutiveEndingLatest([]), 0);
  assert.equal(consecutiveEndingLatest(['2026-10']), 1);
  assert.equal(consecutiveEndingLatest(['2026-08', '2026-09', '2026-10']), 3);
  assert.equal(consecutiveEndingLatest(['2026-06', '2026-08', '2026-09']), 2);
  assert.equal(consecutiveEndingLatest(['2025-12', '2026-01']), 2);
});

test('next actions pick the closest unmet criteria in the first open gate', () => {
  const g = evaluateGates(os.config, { ...good, 'archive.artists.verified': 24, 'archive.cities.documented': 1 }, [], NOW);
  const a = nextActions(g);
  assert.equal(a[0].gate, 'G0');
  assert.match(a[0].text, /verified artists/);
});

test('OKR progress handles no data, partial and done', () => {
  const p = okrProgress(os.okrs, { ...blank, 'archive.cities.documented': 1, 'archive.artists.verified': 25, 'archive.artists.failing': 2 });
  const kr = p[0].keyResults;
  assert.equal(kr[0].progress, 0.2);
  assert.equal(kr[1].status, 'done');
  assert.equal(kr[2].status, 'in progress');
  assert.equal(p[1].keyResults[0].status, 'no data');
});

test('time helpers', () => {
  assert.equal(isoWeek(new Date('2026-11-28T10:00:00Z')), '2026-W48');
  assert.equal(isoWeek(new Date('2027-01-01T10:00:00Z')), '2026-W53');
  const mon = dueToday(os.config.cadence, new Date('2026-11-30T09:00:00Z')).map((c) => c.name);
  assert.ok(mon.includes('Triage') && mon.includes('Weekly review') && !mon.includes('Chart close'));
  assert.ok(dueToday(os.config.cadence, new Date('2026-12-01T09:00:00Z')).some((c) => c.name === 'Chart close'));
  const q = dueToday(os.config.cadence, new Date('2027-01-01T09:00:00Z')).map((c) => c.name);
  assert.ok(q.includes('Strategy and risk review'));
});

test('deltas ignore unknowns', () => {
  assert.deepEqual(deltas({ a: 5, b: null, c: 3 }, { a: 3, b: 1, c: null }), { a: 2, b: null, c: null });
});

test('broken integrity rules are the first priority', () => {
  const g = evaluateGates(os.config, { ...good, 'archive.artists.verified': 24, 'archive.artists.failing': 2 }, [], NOW);
  assert.match(nextActions(g)[0].text, /two-source rule/);
});
