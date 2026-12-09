#!/usr/bin/env node
// Fails the build when data breaks the sourcing rules.
//   node scripts/validate-data.mjs            errors fail, warnings print
//   node scripts/validate-data.mjs --strict   warnings fail too
//   node scripts/validate-data.mjs --json     machine-readable output
import {
  CONFIG, loadAll, getSources, evidenceSources, outletOf, isStreaming, parseUrl,
  pick, norm, today, daysBetween, isIsoDate, cityKey,
} from './lib/shared.mjs';

const args = new Set(process.argv.slice(2));
const STRICT = args.has('--strict');
const AS_JSON = args.has('--json');
const issues = [];
const error = (where, msg) => issues.push({ level: 'error', where, msg });
const warn = (where, msg) => issues.push({ level: 'warning', where, msg });
const NOW = today();

function* strings(v, path = '') {
  if (typeof v === 'string') yield [path, v];
  else if (Array.isArray(v)) for (let i = 0; i < v.length; i++) yield* strings(v[i], `${path}[${i}]`);
  else if (v && typeof v === 'object') {
    for (const [k, val] of Object.entries(v)) if (k !== 'url') yield* strings(val, path ? `${path}.${k}` : k);
  }
}

function checkCommon(e, where, { verifiedMin = CONFIG.minSourcesVerified, statuses = CONFIG.statuses, draftNeedsEvidence = true } = {}) {
  if (!statuses.includes(e.status)) {
    error(where, `status must be one of ${statuses.join(' | ')} (got ${JSON.stringify(e.status)})`);
  }

  if (!isIsoDate(e.lastChecked)) {
    error(where, 'lastChecked must be a YYYY-MM-DD date');
  } else {
    const age = daysBetween(e.lastChecked, NOW);
    if (age < -1) error(where, `lastChecked ${e.lastChecked} is in the future`);
    else if (age > CONFIG.staleAfterDays) warn(where, `lastChecked is ${age} days old, re-check the sources`);
  }

  for (const [path, text] of strings(e)) {
    for (const re of CONFIG.bannedPatterns) {
      if (re.test(text)) error(where, `placeholder or leftover mock text in "${path}" (matched ${re})`);
    }
  }

  const sources = getSources(e);
  if (!sources) {
    error(where, 'missing "sources" array');
    return null;
  }
  sources.forEach((s, i) => {
    if (!s || typeof s.title !== 'string' || !s.title.trim()) error(where, `sources[${i}] needs a title`);
    const u = parseUrl(s?.url);
    if (!u) error(where, `sources[${i}] has an invalid url`);
    else if (u.protocol !== 'https:') warn(where, `sources[${i}] is not https`);
  });

  const evidence = evidenceSources(sources);
  const outlets = new Set(evidence.map((s) => outletOf(s.url)).filter(Boolean));
  const need = e.status === 'verified' ? verifiedMin : CONFIG.minSourcesDraft;
  if (evidence.length < need && (e.status === 'verified' || draftNeedsEvidence || e.status === 'documented')) {
    error(where, `${e.status || 'entry'} needs at least ${need} evidence source(s), found ${evidence.length}`);
  }
  return { evidence, outlets };
}

function checkVerified(e, where, info, { strictOutlets = true } = {}) {
  if (e.status !== 'verified' || !info) return;
  if (info.outlets.size < CONFIG.minOutletsVerified) {
    const msg = `verified needs ${CONFIG.minOutletsVerified} different outlets, found ${info.outlets.size} (${[...info.outlets].join(', ') || 'none'})`;
    strictOutlets ? error(where, msg) : warn(where, msg);
  }
  if (!info.evidence.some((s) => !isStreaming(s.url))) {
    error(where, 'verified needs at least one non-streaming source (interview, news, label bio)');
  }
}

const data = loadAll();
data.problems.forEach((p) => error('data', p));

// ---------- artists ----------
const seenArtists = new Set();
data.artists.forEach((a, i) => {
  const where = `artists[${i}] ${a.name || '(no name)'}`;
  if (!a.name || typeof a.name !== 'string') error(where, 'missing name');
  const key = `${norm(a.name)}|${cityKey(a)}`;
  if (seenArtists.has(key)) error(where, 'duplicate artist in the same scene');
  seenArtists.add(key);

  const info = checkCommon(a, where);
  if (!a.city && !a.sceneCity) (a.status === 'verified' ? error : warn)(where, 'missing city (or sceneCity)');
  if (!a.country) (a.status === 'verified' ? error : warn)(where, 'missing country');

  if (a.status === 'verified') {
    checkVerified(a, where, info);
    const langs = pick(a, CONFIG.languageFields);
    if (!Array.isArray(langs) ? !(typeof langs === 'string' && langs.trim()) : langs.length === 0) {
      warn(where, 'verified artist has no languages yet (add them only if a source confirms them)');
    }
    const bio = pick(a, CONFIG.bioFields);
    if (typeof bio !== 'string' || !bio.trim()) error(where, 'verified artists need a short bio in your own words');
  }
  const bio = pick(a, CONFIG.bioFields);
  if (typeof bio === 'string' && bio.length > 700) warn(where, 'bio is long; keep it short and in your own words');
});

// ---------- places (optional registry) ----------
const placeKeys = new Set();
data.places.forEach((p, i) => {
  const where = `places[${i}] ${p.city || '(no city)'}`;
  if (!p.city) error(where, 'missing city');
  if (!p.country) error(where, 'missing country');
  const lat = p.lat ?? p.latitude;
  const lng = p.lng ?? p.lon ?? p.longitude;
  const hasPair = typeof lat === 'number' && typeof lng === 'number';
  if (!hasPair && !Array.isArray(p.coordinates)) error(where, 'needs lat/lng numbers or a coordinates array');
  if (hasPair && (lat < -90 || lat > 90 || lng < -180 || lng > 180)) error(where, 'coordinates out of range');
  if (p.languageGroup && !CONFIG.languageGroups.includes(String(p.languageGroup).toLowerCase())) {
    error(where, `languageGroup must be one of ${CONFIG.languageGroups.join(' | ')}`);
  }
  placeKeys.add(norm(p.city));
});

// ---------- scenes ----------
const sceneKeys = new Set();
data.scenes.forEach((s, i) => {
  const where = `scenes[${i}] ${s.city || '(no city)'}`;
  if (!s.city) error(where, 'missing city');
  if (!s.country) error(where, 'missing country');
  const key = norm(s.city);
  if (sceneKeys.has(key)) error(where, 'duplicate scene for this city');
  sceneKeys.add(key);
  checkVerified(s, where, checkCommon(s, where, { statuses: CONFIG.sceneStatuses, draftNeedsEvidence: false }));
  if (data.places.length && !placeKeys.has(key)) warn(where, 'no matching entry in places.json, it will not appear on the map');
});

data.artists.forEach((a, i) => {
  const k = cityKey(a);
  if (k && !sceneKeys.has(k) && !placeKeys.has(k)) {
    warn(`artists[${i}] ${a.name}`, `city "${a.sceneCity ?? a.city}" has no scene or place record`);
  }
});

// A scene marked "documented" should have enough sourced artists to deserve it.
data.scenes.forEach((s, i) => {
  if (s.status !== 'documented') return;
  const n = data.artists.filter((a) => cityKey(a) === norm(s.city) && evidenceSources(getSources(a)).length > 0).length;
  if (n < CONFIG.minArtistsForDocumented) {
    warn(`scenes[${i}] ${s.city}`, `marked "documented" but has ${n} sourced artist(s); the site counts a scene as documented from ${CONFIG.minArtistsForDocumented}`);
  }
});

// ---------- diaspora links ----------
data.diaspora.forEach((d, i) => {
  const where = `diaspora[${i}] ${d.fromCity || '?'} -> ${d.toCity || '?'}`;
  if (!d.fromCity || !d.toCity) error(where, 'needs fromCity and toCity');
  if (d.fromCity && !sceneKeys.has(norm(d.fromCity))) warn(where, `fromCity "${d.fromCity}" has no scene record`);
  const c = d.toCoordinates;
  if (!Array.isArray(c) || c.length !== 2 || c.some((n) => typeof n !== 'number')) error(where, 'toCoordinates must be [lng, lat]');
  else if (Math.abs(c[0]) > 180 || Math.abs(c[1]) > 90) error(where, 'toCoordinates out of range (expected [lng, lat])');
  checkVerified(d, where, checkCommon(d, where, { verifiedMin: 1 }), { strictOutlets: false });
});

// ---------- timeline ----------
const seenMoments = new Set();
data.timeline.forEach((t, i) => {
  const where = `timeline[${i}] ${t.year ?? '?'} ${t.title || '(no title)'}`;
  const year = Number(t.year);
  if (!Number.isInteger(year) || year < 1950 || year > new Date().getFullYear()) error(where, 'year must be a whole year between 1950 and now');
  if (!t.title || typeof t.title !== 'string') error(where, 'missing title');
  const key = `${t.year}|${norm(t.title)}`;
  if (seenMoments.has(key)) error(where, 'duplicate timeline entry');
  seenMoments.add(key);
  // Unsourced claims belong in data/drafts/, not in the published timeline.
  // Single-outlet "verified" timeline entries warn instead of failing (flip with --strict).
  const info = checkCommon(t, where, { verifiedMin: 1 });
  checkVerified(t, where, info, { strictOutlets: false });
});

// ---------- report ----------
const errors = issues.filter((i) => i.level === 'error');
const warnings = issues.filter((i) => i.level === 'warning');
const failed = errors.length > 0 || (STRICT && warnings.length > 0);

if (AS_JSON) {
  console.log(JSON.stringify({ ok: !failed, errors, warnings }, null, 2));
} else {
  const c = process.stdout.isTTY
    ? { r: '\x1b[31m', y: '\x1b[33m', g: '\x1b[32m', d: '\x1b[2m', x: '\x1b[0m' }
    : { r: '', y: '', g: '', d: '', x: '' };
  for (const i of issues) {
    const tag = i.level === 'error' ? `${c.r}ERROR${c.x}` : `${c.y}WARN ${c.x}`;
    console.log(`${tag} ${c.d}${i.where}${c.x}\n      ${i.msg}`);
  }
  const counts = `${data.artists.length} artists, ${data.scenes.length} scenes, ${data.timeline.length} timeline entries, ${data.diaspora.length} diaspora links`;
  console.log(
    failed
      ? `\n${c.r}Data check failed:${c.x} ${errors.length} error(s), ${warnings.length} warning(s). (${counts})`
      : `\n${c.g}Data check passed${c.x} (${counts}), ${warnings.length} warning(s).`,
  );
}
process.exit(failed ? 1 : 0);
