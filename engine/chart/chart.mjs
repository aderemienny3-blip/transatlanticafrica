// The chart engine: pure functions, no file or network access, so it is easy to test and audit.
// Input: archive artists + signal rows. Output: a ranked chart with a confidence value and
// integrity flags for every entry, and a list of artists that were left unranked and why.
import { clamp, mean, median, mad, percentRanks, round } from '../lib/stats.mjs';

const PERIOD_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const METRICS = ['plays', 'shows', 'press_mentions'];
export const METHODS = ['official_export', 'api', 'manual', 'synthetic'];

export const prevPeriod = (p, n = 1) => {
  const [y, m] = p.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 - n, 1)).toISOString().slice(0, 7);
};

/** Validates raw CSV rows and returns normalised rows plus readable errors with line numbers. */
export function validateSignals(rawRows, method) {
  const errors = [];
  const warnings = [];
  const byKey = new Map();

  rawRows.forEach((raw, i) => {
    const line = i + 2; // header is line 1
    const bad = (msg) => errors.push(`signals line ${line}: ${msg}`);

    const artistId = raw.artist_id;
    const metric = raw.metric;
    const period = raw.period;
    const value = Number(raw.value);
    const collection = raw.collection_method;

    if (!artistId) bad('artist_id is required');
    if (!METRICS.includes(metric)) return bad(`metric must be one of ${METRICS.join(', ')} (got "${metric}")`);
    let platform = (raw.platform || '').toLowerCase();
    if (metric === 'plays') {
      if (!(platform in method.platformWeights)) return bad(`platform must be one of ${Object.keys(method.platformWeights).join(', ')} (got "${raw.platform}")`);
    } else platform = platform || 'any';
    if (!PERIOD_RE.test(period || '')) return bad(`period must look like 2026-10 (got "${period}")`);
    if (raw.value === '' || !Number.isFinite(value) || value < 0) return bad(`value must be a number, zero or more (got "${raw.value}")`);
    if (!METHODS.includes(collection)) return bad(`collection_method must be one of ${METHODS.join(', ')} (got "${collection}")`);
    if (raw.collected_at && !DATE_RE.test(raw.collected_at)) return bad(`collected_at must be YYYY-MM-DD (got "${raw.collected_at}")`);
    if (!artistId) return;

    const row = { artistId, platform, metric, period, value, method: collection, evidence: raw.evidence || '', collectedAt: raw.collected_at || null, line };
    const key = `${artistId}|${platform}|${metric}|${period}`;
    if (byKey.has(key)) warnings.push(`signals line ${line}: duplicate of line ${byKey.get(key).line} for ${key}, the later row wins`);
    byKey.set(key, row);
  });

  return { rows: [...byKey.values()], errors, warnings };
}

export function computeChart({ artists, signals, period, method, allowSynthetic = false, previousChart = null, asOf = new Date() }) {
  const warnings = [];
  const base = { period, generatedAt: new Date().toISOString(), methodologyVersion: method.version, synthetic: false, warnings };

  if (!PERIOD_RE.test(period || '')) return { ...base, status: 'invalid', errors: [`period must look like 2026-10 (got "${period}")`], entries: [], unranked: [] };

  const { rows: allRows, errors, warnings: rowWarnings } = validateSignals(signals, method);
  warnings.push(...rowWarnings);
  if (errors.length) return { ...base, status: 'invalid', errors, entries: [], unranked: [] };

  // Only periods the chart can use: current, previous, and enough history for the repeated-values check.
  const need = Math.max(3, method.integrity.repeatedValuesPeriods);
  const window = new Set(Array.from({ length: need }, (_, k) => prevPeriod(period, k)));
  const known = new Map(artists.map((a) => [a.id, a]));

  const unknownIds = new Set();
  const rows = allRows.filter((r) => {
    if (!window.has(r.period)) return false;
    if (!known.has(r.artistId)) { unknownIds.add(r.artistId); return false; }
    return true;
  });
  if (unknownIds.size) warnings.push(`Skipped signals for ${unknownIds.size} artist id(s) that are not in the archive: ${[...unknownIds].slice(0, 8).join(', ')}${unknownIds.size > 8 ? ', ...' : ''}`);

  if (rows.some((r) => r.method === 'synthetic')) {
    if (!allowSynthetic) {
      return { ...base, status: 'invalid', errors: ['Synthetic sample rows are present. Real charts must not contain them. Remove them, or run with --allow-synthetic for a demo.'], entries: [], unranked: [] };
    }
    base.synthetic = true;
  }

  const at = (id, platform, metric, p) => rows.find((r) => r.artistId === id && r.platform === platform && r.metric === metric && r.period === p);
  const curRows = rows.filter((r) => r.period === period);
  const playsRows = curRows.filter((r) => r.metric === 'plays');
  if (!playsRows.length) {
    return { ...base, status: 'no-data', message: 'No reach data has been loaded for this period yet. The chart appears once signal data is imported.', entries: [], unranked: [], archiveArtists: artists.length };
  }

  const I = method.integrity;
  const platformsWithData = [...new Set(playsRows.map((r) => r.platform))];
  const ids = [...new Set(curRows.map((r) => r.artistId))];

  // ---- growth and integrity flags -------------------------------------------------------
  const flags = new Map(ids.map((id) => [id, new Set()]));
  const growth = new Map(); // `${id}|${platform}` -> { growth, spike }
  const logRatios = [];
  for (const r of playsRows) {
    const prev = at(r.artistId, r.platform, 'plays', prevPeriod(period));
    if (prev && prev.value > 0) {
      const lr = Math.log((r.value + 1) / (prev.value + 1));
      growth.set(`${r.artistId}|${r.platform}`, { growth: (r.value - prev.value) / prev.value, lr, spike: false });
      logRatios.push(lr);
    }
  }
  const medLr = median(logRatios);
  const madLr = Math.max(mad(logRatios), 0.05);
  for (const r of playsRows) {
    const g = growth.get(`${r.artistId}|${r.platform}`);
    if (!g) continue;
    const z = (0.6745 * (g.lr - medLr)) / madLr;
    const spike = logRatios.length < I.minPeersForZ ? g.growth >= I.spikeGrowthWithoutPeers : g.growth >= I.spikeGrowth && z >= I.spikeZ;
    if (spike) { g.spike = true; flags.get(r.artistId).add(`spike:${r.platform}`); }
  }
  const repeated = new Set();
  for (const r of playsRows) {
    const series = Array.from({ length: I.repeatedValuesPeriods }, (_, k) => at(r.artistId, r.platform, 'plays', prevPeriod(period, k))?.value);
    if (series.every((v) => v !== undefined && v === series[0]) && series[0] > 0) {
      repeated.add(`${r.artistId}|${r.platform}`);
      flags.get(r.artistId).add(`repeated_values:${r.platform}`);
    }
  }

  // ---- components -----------------------------------------------------------------------
  const reach = new Map(ids.map((id) => [id, 0]));
  const wSum = platformsWithData.reduce((s, p) => s + method.platformWeights[p], 0);
  for (const p of platformsWithData) {
    const vals = new Map(playsRows.filter((r) => r.platform === p && r.value > 0).map((r) => [r.artistId, Math.log1p(r.value)]));
    const ranks = percentRanks(vals);
    for (const id of ids) reach.set(id, reach.get(id) + (method.platformWeights[p] * (ranks.get(id) ?? 0)) / wSum);
  }

  const momentum = new Map();
  const momentumPlatforms = platformsWithData.filter((p) => ids.some((id) => growth.has(`${id}|${p}`)));
  const mwSum = new Map(); // id -> weight total
  for (const p of momentumPlatforms) {
    const vals = new Map();
    for (const id of ids) {
      const g = growth.get(`${id}|${p}`);
      if (g) vals.set(id, clamp(g.growth, I.momentumFloor, g.spike ? I.spikeMomentumCap : I.momentumCap));
    }
    const ranks = percentRanks(vals);
    for (const [id, rk] of ranks) {
      const w = method.platformWeights[p];
      momentum.set(id, (momentum.get(id) ?? 0) + w * rk);
      mwSum.set(id, (mwSum.get(id) ?? 0) + w);
    }
  }
  for (const [id, total] of mwSum) momentum.set(id, momentum.get(id) / total);

  const countComponent = (metric) => {
    const rs = curRows.filter((r) => r.metric === metric);
    if (!rs.length) return null;
    const ranks = percentRanks(new Map(rs.map((r) => [r.artistId, Math.log1p(r.value)])));
    return new Map(ids.map((id) => [id, ranks.get(id) ?? 0]));
  };
  const live = countComponent('shows');
  const press = countComponent('press_mentions');

  const active = [['reach', method.weights.reach]];
  if (momentum.size) active.push(['momentum', method.weights.momentum]);
  if (live) active.push(['live', method.weights.live]);
  if (press) active.push(['press', method.weights.press]);
  active.push(['archive', method.weights.archive]);
  const activeSum = active.reduce((s, [, w]) => s + w, 0);
  const dropped = ['momentum', 'live', 'press'].filter((c) => !active.some(([n]) => n === c));
  if (dropped.length) warnings.push(`No data for: ${dropped.join(', ')}. Those components are left out and the remaining weights are rescaled.`);

  // ---- confidence ---------------------------------------------------------------------
  const nowMs = asOf.getTime();
  const rowConfidence = (r) => {
    let mc = method.methodConfidence[r.method];
    if (r.method === 'manual' && !r.evidence) mc = method.methodConfidence.manual_no_evidence;
    if (r.method === 'synthetic') mc = allowSynthetic ? method.methodConfidence.synthetic_allowed : 0;
    let fresh = 1;
    if (!r.collectedAt) fresh = I.missingDateFactor;
    else if ((nowMs - Date.parse(r.collectedAt)) / 86400000 > I.staleDays) fresh = I.staleFactor;
    const rep = r.metric === 'plays' && repeated.has(`${r.artistId}|${r.platform}`) ? I.repeatedValuesFactor : 1;
    return mc * fresh * rep;
  };

  const entries = [];
  const unranked = [];
  for (const id of ids) {
    const a = known.get(id);
    const mine = curRows.filter((r) => r.artistId === id);
    const myPlatforms = new Set(mine.filter((r) => r.metric === 'plays').map((r) => r.platform));
    const hasPrior = momentum.has(id);
    const coverage = 0.5 + 0.5 * Math.min(1, myPlatforms.size / method.confidence.fullCoveragePlatforms);
    const confidence = clamp(mean(mine.map(rowConfidence)) * coverage * (hasPrior ? 1 : method.confidence.noPriorPeriodFactor), 0, 1);

    if (!myPlatforms.size) { unranked.push({ artistId: id, name: a.name, reason: 'No reach (plays) data for this period.' }); continue; }
    if (confidence < method.confidence.minToRank) { unranked.push({ artistId: id, name: a.name, reason: `Confidence ${round(confidence)} is below the ${method.confidence.minToRank} needed to be ranked.` }); continue; }

    const comp = {
      reach: reach.get(id),
      momentum: momentum.get(id) ?? 0.5,
      live: live ? live.get(id) : 0,
      press: press ? press.get(id) : 0,
      archive: Math.min(1, a.outlets / method.archiveFullMarkOutlets),
    };
    const score = (100 * active.reduce((s, [n, w]) => s + w * comp[n], 0)) / activeSum;
    const f = flags.get(id);
    if (!hasPrior) f.add('no_prior_period');
    entries.push({
      artistId: id,
      name: a.name,
      country: a.country,
      city: a.city,
      archiveStatus: a.status,
      score: round(score, 1),
      confidence: round(confidence),
      components: Object.fromEntries(Object.entries(comp).map(([k, v]) => [k, round(v * 100, 0)])),
      platforms: [...myPlatforms].sort(),
      flags: [...f].sort(),
      underReview: [...f].some((x) => x.startsWith('spike') || x.startsWith('repeated')),
    });
  }

  entries.sort((x, y) => y.score - x.score || y.confidence - x.confidence || x.name.localeCompare(y.name));
  const prevRanks = previousChart?.status === 'ok' && previousChart.period === prevPeriod(period)
    ? new Map(previousChart.entries.map((e) => [e.artistId, e.rank])) : null;
  entries.forEach((e, i) => {
    e.rank = i + 1;
    e.movement = prevRanks ? (prevRanks.has(e.artistId) ? prevRanks.get(e.artistId) - e.rank : 'new') : null;
  });

  return {
    ...base,
    status: entries.length ? 'ok' : 'no-data',
    ...(entries.length ? {} : { message: 'Data was loaded, but no artist met the confidence needed to be ranked.' }),
    entries,
    unranked,
    archiveArtists: artists.length,
    inputs: { signalRows: curRows.length, platforms: platformsWithData, componentsUsed: active.map(([n]) => n), componentsDropped: dropped },
    methodology: { version: method.version, summary: method.summary, weights: method.weights, platformWeights: method.platformWeights, minConfidence: method.confidence.minToRank },
  };
}
