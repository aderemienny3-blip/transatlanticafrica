// Monte Carlo model of an income-share advance to an artist, and of a portfolio of them.
//
// THIS IS A PLANNING SIMULATOR. It does not lend, collect or price anything real.
// Every output is only as good as the assumptions put in, and real lending needs
// licensing and legal review in each country (see docs/LEGAL-QUESTIONS.md).
import { makeRng } from '../lib/rng.mjs';
import { clamp, mean, quantile, round } from '../lib/stats.mjs';

const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** Returns a list of problems with a scenario. Empty list means it is usable. */
export function validateScenario(s) {
  const e = [];
  if (!s || typeof s !== 'object') return ['scenario must be an object'];
  if (!(s.synthetic === true || s.consent === true)) {
    e.push('Scenarios about a real artist need "consent": true (written consent on file). Use "synthetic": true for made-up examples.');
  }
  if (!(s.advanceUsd > 0)) e.push('advanceUsd must be greater than 0');
  if (!Number.isInteger(s.termMonths) || s.termMonths < 3 || s.termMonths > 60) e.push('termMonths must be a whole number from 3 to 60');
  if (!(s.recoupShare > 0 && s.recoupShare <= 0.8)) e.push('recoupShare must be above 0 and at most 0.8 (an advance should never take most of an artist\'s income)');
  if (!(s.recoupMultiple >= 1 && s.recoupMultiple <= 3)) e.push('recoupMultiple must be between 1 and 3');
  if (!s.income || !Object.keys(s.income).length) e.push('income needs at least one stream');
  for (const [name, st] of Object.entries(s.income ?? {})) {
    if (!(st.mean >= 0)) e.push(`income.${name}.mean must be 0 or more`);
    if (!(st.vol >= 0 && st.vol <= 2)) e.push(`income.${name}.vol must be between 0 and 2`);
    if (st.growth !== undefined && !(st.growth >= -0.05 && st.growth <= 0.05)) e.push(`income.${name}.growth is a monthly rate between -0.05 and 0.05`);
  }
  for (const k of ['collectionEfficiency', 'dataConfidence']) {
    if (s[k] !== undefined && !(s[k] >= 0 && s[k] <= 1)) e.push(`${k} must be between 0 and 1`);
  }
  return e;
}

/** One simulated life of one advance. Always draws the same number of random numbers, so runs are comparable. */
function simulateOnce(s, rng, macro) {
  const term = s.termMonths;
  const target = s.advanceUsd * s.recoupMultiple;
  const eff = num(s.collectionEfficiency, 0.85);
  const haircut = 1 - num(s.confidenceHaircut, 0.4) * (1 - num(s.dataConfidence, 1));
  const fx = s.fx ?? {};
  const dep = num(fx.annualDepreciation, 0);
  const fxVol = num(fx.monthlyVol, 0);
  const localDefault = num(fx.localShare, 0);
  const pShock = num(s.shockProbMonthly, 0);
  const [sevLo, sevHi] = s.shockSeverity ?? [0.5, 0.9];
  const streams = Object.values(s.income);

  let idioFx = 1;
  let shockLeft = 0;
  let sev = 0;
  let recovered = 0;
  let monthsToRecoup = null;
  const flows = new Array(term).fill(0);

  for (let t = 0; t < term; t++) {
    idioFx *= Math.exp(-dep / 12 + fxVol * rng.normal() - 0.5 * fxVol * fxVol);
    const fxIndex = idioFx * (macro ? macro.fx[t] : 1);

    const u = rng.next();
    const dur = Math.floor(rng.uniform(3, 13));
    const sv = rng.uniform(sevLo, sevHi);
    if (shockLeft > 0) shockLeft--;
    else if (u < pShock) { shockLeft = dur; sev = sv; }
    const career = shockLeft > 0 ? 1 - sev : 1;

    let income = 0;
    for (const st of streams) {
      const base = st.mean * (1 + num(st.growth, 0)) ** t * haircut;
      const noise = Math.exp(st.vol * rng.normal() - 0.5 * st.vol * st.vol);
      const ls = num(st.localShare, localDefault);
      income += base * noise * (1 - ls + ls * fxIndex);
    }
    income *= career * (macro ? macro.income[t] : 1);

    const collected = rng.next() < eff;
    const due = Math.min(Math.max(0, target - recovered), s.recoupShare * income);
    const paid = collected ? due : 0;
    recovered += paid;
    flows[t] = paid;
    if (monthsToRecoup === null && recovered >= target - 1e-6) monthsToRecoup = t + 1;
  }
  return { recovered, flows, monthsToRecoup, target };
}

export function simulateAdvance(s, { runs = 10000, seed = 1 } = {}) {
  const rng = makeRng(seed);
  const rec = [];
  const months = [];
  let recouped = 0;
  for (let r = 0; r < runs; r++) {
    const o = simulateOnce(s, rng, null);
    rec.push(o.recovered);
    if (o.monthsToRecoup !== null) { recouped++; months.push(o.monthsToRecoup); }
  }
  const target = s.advanceUsd * s.recoupMultiple;
  const losses = rec.filter((x) => x < s.advanceUsd).length;
  return {
    runs,
    advanceUsd: s.advanceUsd,
    targetRepaymentUsd: round(target),
    probFullRecoup: round(recouped / runs, 3),
    probLoss: round(losses / runs, 3), // recovered less than the amount advanced
    expectedRecoveredUsd: round(mean(rec)),
    expectedReturn: round(mean(rec) / s.advanceUsd - 1, 3),
    recoveredP5: round(quantile(rec, 0.05)),
    recoveredP50: round(quantile(rec, 0.5)),
    recoveredP95: round(quantile(rec, 0.95)),
    medianMonthsToRecoup: months.length ? round(quantile(months, 0.5), 0) : null,
  };
}

/** Largest advance that still meets a loss-probability ceiling and a minimum expected return. */
export function maxAdvance(s, { pLossMax = 0.2, minReturn = 0.05, runs = 4000, seed = 1, lo = 100, hi = 250000 } = {}) {
  const ok = (adv) => {
    const r = simulateAdvance({ ...s, advanceUsd: adv }, { runs, seed });
    return r.probLoss <= pLossMax && r.expectedReturn >= minReturn;
  };
  if (!ok(lo)) return { advanceUsd: 0, reason: `Even a $${lo} advance does not meet pLoss <= ${pLossMax} and return >= ${minReturn} under these assumptions.` };
  if (ok(hi)) return { advanceUsd: hi, reason: `Capped at the search ceiling of $${hi}.` };
  let a = lo;
  let b = hi;
  for (let i = 0; i < 30; i++) {
    const mid = (a + b) / 2;
    if (ok(mid)) a = mid; else b = mid;
  }
  return { advanceUsd: Math.floor(a / 50) * 50, reason: `Largest advance with probLoss <= ${pLossMax} and expectedReturn >= ${minReturn}.` };
}

/** One-at-a-time sensitivity: how much does expected return move when one assumption changes. */
export function sensitivity(s, opts = {}) {
  const baseline = simulateAdvance(s, opts);
  const scaleIncome = (k) => ({ ...s, income: Object.fromEntries(Object.entries(s.income).map(([n, st]) => [n, { ...st, mean: st.mean * k }])) });
  const scaleVol = (k) => ({ ...s, income: Object.fromEntries(Object.entries(s.income).map(([n, st]) => [n, { ...st, vol: st.vol * k }])) });
  const tests = [
    ['Income -20%', scaleIncome(0.8)], ['Income +20%', scaleIncome(1.2)],
    ['Volatility +20%', scaleVol(1.2)], ['Volatility -20%', scaleVol(0.8)],
    ['Career shocks x2', { ...s, shockProbMonthly: num(s.shockProbMonthly, 0) * 2 }],
    ['Career shocks x0.5', { ...s, shockProbMonthly: num(s.shockProbMonthly, 0) * 0.5 }],
    ['Collection efficiency -10pts', { ...s, collectionEfficiency: clamp(num(s.collectionEfficiency, 0.85) - 0.1, 0, 1) }],
    ['Collection efficiency +10pts', { ...s, collectionEfficiency: clamp(num(s.collectionEfficiency, 0.85) + 0.1, 0, 1) }],
    ['Currency loss +10pts/yr', { ...s, fx: { ...(s.fx ?? {}), annualDepreciation: num(s.fx?.annualDepreciation, 0) + 0.1 } }],
    ['Data confidence -0.2', { ...s, dataConfidence: clamp(num(s.dataConfidence, 1) - 0.2, 0, 1) }],
  ];
  return {
    baselineReturn: baseline.expectedReturn,
    baselineProbLoss: baseline.probLoss,
    rows: tests.map(([label, sc]) => {
      const r = simulateAdvance(sc, opts);
      return { label, expectedReturn: r.expectedReturn, deltaReturn: round(r.expectedReturn - baseline.expectedReturn, 3), probLoss: r.probLoss };
    }).sort((x, y) => Math.abs(y.deltaReturn) - Math.abs(x.deltaReturn)),
  };
}

// ---------------------------------------------------------------------------------------------
// Portfolio

/** Annualised IRR from monthly cash flows (index 0 is month 0). Returns -1 when nothing is returned. */
export function irrMonthly(cf) {
  const npv = (r) => cf.reduce((s, c, t) => s + c / (1 + r) ** t, 0);
  let lo = -0.99;
  let hi = 1;
  if (npv(lo) <= 0) return -1;
  if (npv(hi) >= 0) return (1 + hi) ** 12 - 1;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (npv(mid) > 0) lo = mid; else hi = mid;
  }
  return (1 + (lo + hi) / 2) ** 12 - 1;
}

/**
 * Simulates the whole book. A shared "macro" shock (a currency crisis, a recession) hits every
 * advance at once, because in real life defaults are correlated, not independent.
 */
export function simulateFund(advances, { runs = 3000, seed = 1, annualCostRate = 0.04, macro = {} } = {}) {
  const horizon = Math.max(...advances.map((a) => a.termMonths));
  const invested = advances.reduce((s, a) => s + a.advanceUsd, 0);
  const pMacro = num(macro.shockProbMonthly, 0.015);
  const [incLo, incHi] = macro.incomeSeverity ?? [0.15, 0.4];
  const [fxLo, fxHi] = macro.fxJumpSeverity ?? [0.1, 0.3];
  const [dLo, dHi] = macro.durationMonths ?? [3, 12];

  const costUsd = annualCostRate * invested * (horizon / 12);
  const rng = makeRng(seed);
  const moic = [];
  const irr = [];
  const loss = [];
  for (let r = 0; r < runs; r++) {
    const m = { income: new Array(horizon).fill(1), fx: new Array(horizon).fill(1) };
    let left = 0;
    let incSev = 0;
    let fxIdx = 1;
    for (let t = 0; t < horizon; t++) {
      const u = rng.next();
      const dur = Math.floor(rng.uniform(dLo, dHi + 1));
      const iSev = rng.uniform(incLo, incHi);
      const fSev = rng.uniform(fxLo, fxHi);
      if (left > 0) left--;
      else if (u < pMacro) { left = dur; incSev = iSev; fxIdx *= 1 - fSev; }
      m.income[t] = left > 0 ? 1 - incSev : 1;
      m.fx[t] = fxIdx;
    }
    const receipts = new Array(horizon).fill(0);
    for (const a of advances) {
      const o = simulateOnce(a, rng, m);
      o.flows.forEach((f, t) => { receipts[t] += f; });
    }
    // Operating costs are drawn up front (investors fund them with the capital), which keeps the
    // cash flows conventional: one outflow, then receipts. That makes IRR well defined.
    const outlay = invested + costUsd;
    const totalIn = receipts.reduce((s, x) => s + x, 0);
    moic.push(totalIn / outlay);
    irr.push(irrMonthly([-outlay, ...receipts]));
    loss.push(totalIn < outlay ? 1 : 0);
  }
  return {
    runs,
    advances: advances.length,
    investedUsd: round(invested, 0),
    operatingCostUsd: round(costUsd, 0),
    netMultipleP5: round(quantile(moic, 0.05), 3),
    netMultipleP50: round(quantile(moic, 0.5), 3),
    netMultipleP95: round(quantile(moic, 0.95), 3),
    netMultipleMean: round(mean(moic), 3),
    irrP5: round(quantile(irr, 0.05), 3),
    irrP50: round(quantile(irr, 0.5), 3),
    irrP95: round(quantile(irr, 0.95), 3),
    probCapitalLoss: round(mean(loss), 3),
  };
}
