import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateScenario, simulateAdvance, maxAdvance, simulateFund, irrMonthly } from '../underwriting/model.mjs';

const base = () => ({
  synthetic: true, advanceUsd: 5000, termMonths: 24, recoupShare: 0.35, recoupMultiple: 1.25,
  income: { streaming: { mean: 400, vol: 0.35, growth: 0.01 }, shows: { mean: 900, vol: 0.6 } },
  shockProbMonthly: 0.02, shockSeverity: [0.5, 0.9], fx: { annualDepreciation: 0.12, monthlyVol: 0.04, localShare: 0.5 },
  collectionEfficiency: 0.85, dataConfidence: 0.6, confidenceHaircut: 0.4,
});

test('a scenario about a real artist needs consent', () => {
  const s = base(); delete s.synthetic;
  assert.ok(validateScenario(s).some((e) => /consent/.test(e)));
  assert.deepEqual(validateScenario({ ...s, consent: true }), []);
});

test('guardrails reject exploitative terms', () => {
  assert.ok(validateScenario({ ...base(), recoupShare: 0.9 }).some((e) => /recoupShare/.test(e)));
  assert.ok(validateScenario({ ...base(), recoupMultiple: 5 }).some((e) => /recoupMultiple/.test(e)));
  assert.ok(validateScenario({ ...base(), termMonths: 1 }).some((e) => /termMonths/.test(e)));
});

test('same seed gives the same answer; different seed differs', () => {
  const a = simulateAdvance(base(), { runs: 2000, seed: 5 });
  const b = simulateAdvance(base(), { runs: 2000, seed: 5 });
  const c = simulateAdvance(base(), { runs: 2000, seed: 6 });
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
});

test('with no volatility, no shocks and full collection, strong income repays in full', () => {
  const s = { ...base(), income: { x: { mean: 3000, vol: 0 } }, shockProbMonthly: 0, fx: {}, collectionEfficiency: 1, dataConfidence: 1 };
  const r = simulateAdvance(s, { runs: 200 });
  assert.equal(r.probFullRecoup, 1);
  assert.equal(r.probLoss, 0);
  assert.equal(r.expectedRecoveredUsd, 6250); // 5000 x 1.25
});

test('weak income cannot repay: recovery is capped by what the artist earns', () => {
  const s = { ...base(), income: { x: { mean: 50, vol: 0 } }, shockProbMonthly: 0, fx: {}, collectionEfficiency: 1, dataConfidence: 1 };
  const r = simulateAdvance(s, { runs: 100 });
  assert.equal(r.probFullRecoup, 0);
  assert.ok(r.expectedRecoveredUsd <= 0.35 * 50 * 24 + 1e-6);
});

test('a bigger advance is riskier', () => {
  const small = simulateAdvance({ ...base(), advanceUsd: 2000 }, { runs: 3000 });
  const big = simulateAdvance({ ...base(), advanceUsd: 20000 }, { runs: 3000 });
  assert.ok(big.probFullRecoup < small.probFullRecoup);
  assert.ok(big.probLoss > small.probLoss);
});

test('worse data confidence lowers expected return', () => {
  const sure = simulateAdvance({ ...base(), dataConfidence: 1 }, { runs: 3000 });
  const unsure = simulateAdvance({ ...base(), dataConfidence: 0.2 }, { runs: 3000 });
  assert.ok(unsure.expectedReturn < sure.expectedReturn);
});

test('maxAdvance respects the loss ceiling it was given', () => {
  const m = maxAdvance(base(), { pLossMax: 0.1, minReturn: 0, runs: 3000 });
  assert.ok(m.advanceUsd > 0);
  const check = simulateAdvance({ ...base(), advanceUsd: m.advanceUsd }, { runs: 3000, seed: 1 });
  assert.ok(check.probLoss <= 0.1 + 0.02);
});

test('irrMonthly matches a hand calculation', () => {
  // -100 now, +110 one month later = 10% a month = (1.1)^12 - 1 a year
  assert.ok(Math.abs(irrMonthly([-100, 110]) - (1.1 ** 12 - 1)) < 1e-6);
  assert.equal(irrMonthly([-100, 0, 0]), -1);
});

test('shared macro shocks make a fund riskier than the same book without them', () => {
  const advances = Array.from({ length: 12 }, (_, i) => ({ ...base(), artist: `s${i}` }));
  const calm = simulateFund(advances, { runs: 800, macro: { shockProbMonthly: 0 } });
  const crisis = simulateFund(advances, { runs: 800, macro: { shockProbMonthly: 0.08, incomeSeverity: [0.4, 0.7], fxJumpSeverity: [0.2, 0.4] } });
  assert.ok(crisis.netMultipleP5 < calm.netMultipleP5);
  assert.ok(crisis.probCapitalLoss >= calm.probCapitalLoss);
});
