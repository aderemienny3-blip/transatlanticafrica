import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCsv } from '../lib/csv.mjs';
import { percentRanks } from '../lib/stats.mjs';
import { computeChart, validateSignals, prevPeriod } from '../chart/chart.mjs';

const method = JSON.parse(readFileSync(new URL('../chart/methodology.json', import.meta.url), 'utf8'));
const artist = (id, outlets = 2) => ({ id, name: id.toUpperCase(), country: 'X', city: 'Y', status: 'draft', outlets });
const sig = (artistId, platform, period, value, extra = {}) => ({
  artist_id: artistId, platform, metric: 'plays', period, value: String(value),
  collection_method: 'official_export', evidence: 'export', collected_at: '2026-11-05', ...extra,
});
const run = (artists, signals, opts = {}) => computeChart({ artists, signals, period: '2026-10', method, asOf: new Date('2026-11-10'), ...opts });

test('csv parser handles quotes, commas, CRLF and BOM', () => {
  const rows = parseCsv('﻿a,b\r\n"x, y","say ""hi"""\r\n');
  assert.deepEqual(rows, [{ a: 'x, y', b: 'say "hi"' }]);
});

test('prevPeriod crosses year boundaries', () => {
  assert.equal(prevPeriod('2026-01'), '2025-12');
  assert.equal(prevPeriod('2026-03', 2), '2026-01');
});

test('percentRanks: ties share a rank, a single value is neutral', () => {
  const r = percentRanks(new Map([['a', 1], ['b', 1], ['c', 5]]));
  assert.equal(r.get('a'), r.get('b'));
  assert.ok(r.get('c') > r.get('a'));
  assert.equal(percentRanks(new Map([['only', 9]])).get('only'), 0.5);
});

test('validateSignals reports line numbers and reasons', () => {
  const { errors } = validateSignals([sig('a', 'spotify', '2026-10', 5), sig('a', 'napster', '2026-10', 5), sig('a', 'spotify', '2026-13', 5), sig('a', 'spotify', '2026-10', -1)], method);
  assert.equal(errors.length, 3);
  assert.match(errors[0], /line 3.*platform/);
  assert.match(errors[1], /line 4.*period/);
  assert.match(errors[2], /line 5.*value/);
});

test('no signal data gives an honest no-data chart, not an error', () => {
  const c = run([artist('a')], []);
  assert.equal(c.status, 'no-data');
  assert.equal(c.entries.length, 0);
});

test('the higher-reach artist ranks first', () => {
  const c = run([artist('big'), artist('small')], [
    sig('big', 'audiomack', '2026-10', 900000), sig('small', 'audiomack', '2026-10', 1000),
    sig('big', 'audiomack', '2026-09', 800000), sig('small', 'audiomack', '2026-09', 900),
  ]);
  assert.equal(c.status, 'ok');
  assert.equal(c.entries[0].artistId, 'big');
  assert.ok(c.entries[0].score > c.entries[1].score);
});

test('synthetic rows are refused unless demo mode is on', () => {
  const rows = [sig('a', 'spotify', '2026-10', 100, { collection_method: 'synthetic' })];
  assert.equal(run([artist('a')], rows).status, 'invalid');
  const demo = run([artist('a')], rows, { allowSynthetic: true });
  assert.equal(demo.synthetic, true);
});

test('unknown artists are skipped with a warning', () => {
  const c = run([artist('a')], [sig('a', 'spotify', '2026-10', 100), sig('ghost', 'spotify', '2026-10', 100)]);
  assert.equal(c.entries.length, 1);
  assert.ok(c.warnings.some((w) => /ghost/.test(w)));
});

test('a manipulated spike is flagged and the entry is put under review', () => {
  const peers = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
  const mk = (spiky) => [
    ...peers.flatMap((p, i) => [sig(p, 'audiomack', '2026-09', 10000 * (i + 1)), sig(p, 'audiomack', '2026-10', 10200 * (i + 1))]),
    sig('cheat', 'audiomack', '2026-09', 10000), sig('cheat', 'audiomack', '2026-10', spiky ? 120000 : 10300),
  ];
  const arts = [...peers, 'cheat'].map((id) => artist(id));
  const spiked = run(arts, mk(true)).entries.find((e) => e.artistId === 'cheat');
  assert.ok(spiked.flags.includes('spike:audiomack'));
  assert.equal(spiked.underReview, true);
});

test('copy-pasted identical values lower confidence and are flagged', () => {
  const rows = (v) => ['2026-08', '2026-09', '2026-10'].flatMap((p) => [sig('a', 'audiomack', p, v), sig('b', 'audiomack', p, p === '2026-10' ? v + 50 : v - 10)]);
  const c = run([artist('a'), artist('b')], rows(5000));
  const a = c.entries.find((e) => e.artistId === 'a');
  const b = c.entries.find((e) => e.artistId === 'b');
  assert.ok(a.flags.includes('repeated_values:audiomack'));
  assert.ok(a.confidence < b.confidence);
});

test('thin, unsourced manual data stays unranked', () => {
  const c = run([artist('a'), artist('weak')], [
    sig('a', 'spotify', '2026-10', 5000), sig('a', 'audiomack', '2026-10', 4000), sig('a', 'youtube', '2026-10', 3000),
    sig('weak', 'spotify', '2026-10', 5000, { collection_method: 'manual', evidence: '', collected_at: '' }),
  ]);
  assert.ok(c.unranked.some((u) => u.artistId === 'weak'));
  assert.ok(!c.entries.some((e) => e.artistId === 'weak'));
});

test('components with no data are dropped and the weights rescaled, with a warning', () => {
  const c = run([artist('a'), artist('b')], [sig('a', 'spotify', '2026-10', 10), sig('b', 'spotify', '2026-10', 20)]);
  assert.ok(c.inputs.componentsDropped.includes('live'));
  assert.ok(c.warnings.some((w) => /live/.test(w)));
});

test('movement is computed against the previous consecutive chart only', () => {
  const arts = [artist('a'), artist('b')];
  const rows = [sig('a', 'spotify', '2026-10', 500), sig('b', 'spotify', '2026-10', 9000)];
  const prev = { status: 'ok', period: '2026-09', entries: [{ artistId: 'a', rank: 1 }, { artistId: 'b', rank: 2 }] };
  const c = run(arts, rows, { previousChart: prev });
  assert.equal(c.entries.find((e) => e.artistId === 'b').movement, 1); // moved from 2 to 1
  assert.equal(c.entries.find((e) => e.artistId === 'a').movement, -1);
  const stale = run(arts, rows, { previousChart: { ...prev, period: '2026-07' } });
  assert.equal(stale.entries[0].movement, null);
});

test('the demo data runs end to end', () => {
  const artists = JSON.parse(readFileSync(new URL('../../examples/artists.sample.json', import.meta.url), 'utf8')).map((a) => ({ id: a.id, name: a.name, country: a.country, city: a.city, status: a.status, outlets: a.sources.length }));
  const rows = parseCsv(readFileSync(new URL('../../examples/signals/2026-10.sample.csv', import.meta.url), 'utf8'));
  const c = run(artists, rows, { allowSynthetic: true });
  assert.equal(c.status, 'ok');
  assert.ok(c.entries.some((e) => e.flags.some((f) => f.startsWith('spike'))));
  assert.ok(c.entries.some((e) => e.flags.some((f) => f.startsWith('repeated'))));
});
