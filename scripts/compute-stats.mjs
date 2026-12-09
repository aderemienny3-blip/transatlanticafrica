#!/usr/bin/env node
// Generates the numbers the site shows, from the data only. Nothing is typed by hand.
// Writes to data/generated/: stats.json, cities.json, public-timeline.json
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  CONFIG, loadAll, getSources, evidenceSources, coordsOf, norm, slug, cityKey, outletOf, isStreaming,
} from './lib/shared.mjs';

const data = loadAll();
const outDir = join(CONFIG.dataDir, 'generated');
mkdirSync(outDir, { recursive: true });

const evidenceCount = (e) => evidenceSources(getSources(e)).length;
// "Verified" counts only when the entry really meets the rules, not just when it says so.
const meetsVerified = (e) => {
  if (e.status !== 'verified') return false;
  const ev = evidenceSources(getSources(e));
  const outlets = new Set(ev.map((x) => outletOf(x.url)));
  return outlets.size >= CONFIG.minOutletsVerified && ev.some((x) => !isStreaming(x.url));
};
const latest = (dates) => dates.filter(Boolean).sort().at(-1) ?? null;

// Universe of map locations: places.json if you have it, otherwise scenes.json.
const universe = data.places.length ? data.places : data.scenes;
const sceneByCity = new Map(data.scenes.map((s) => [norm(s.city), s]));

const cities = universe.map((p) => {
  const key = norm(p.city);
  const scene = sceneByCity.get(key);
  const artists = data.artists.filter((a) => cityKey(a) === key);
  const sourced = artists.filter((a) => evidenceCount(a) > 0);
  const verified = artists.filter(meetsVerified);
  const sceneSourced = scene ? evidenceCount(scene) > 0 : false;

  let state = 'locked'; // nothing published yet (fog of war)
  if (sceneSourced && sourced.length >= CONFIG.minArtistsForDocumented) state = 'documented';
  else if (sceneSourced || sourced.length > 0) state = 'in-progress';

  return {
    id: p.id || slug(`${p.city}-${p.country}`),
    city: p.city,
    country: p.country,
    languageGroup:
      (p.languageGroup || scene?.languageGroup)?.toString().toLowerCase() ??
      CONFIG.countryLanguageGroup[norm(p.country)] ?? null,
    ...coordsOf(p),
    state,
    artists: { total: artists.length, sourced: sourced.length, verified: verified.length },
    sceneSourced,
    lastChecked: latest([scene?.lastChecked, ...artists.map((a) => a.lastChecked)]),
  };
});

// Public timeline: only entries with at least one real source, oldest first.
const publicTimeline = data.timeline
  .filter((t) => evidenceCount(t) > 0)
  .sort((a, b) => Number(a.year) - Number(b.year));

const uniqueSources = new Set();
for (const e of [...data.artists, ...data.scenes, ...data.timeline, ...data.diaspora]) {
  for (const s of evidenceSources(getSources(e))) uniqueSources.add(s.url);
}

const documented = cities.filter((c) => c.state === 'documented').length;
const stats = {
  generatedAt: new Date().toISOString(),
  cities: {
    total: cities.length,
    documented,
    inProgress: cities.filter((c) => c.state === 'in-progress').length,
    locked: cities.filter((c) => c.state === 'locked').length,
  },
  completionPercent: cities.length ? Math.round((documented / cities.length) * 100) : 0,
  artists: {
    total: data.artists.length,
    verified: data.artists.filter(meetsVerified).length,
    draft: data.artists.filter((a) => !meetsVerified(a)).length,
    markedVerifiedButFailing: data.artists.filter((a) => a.status === 'verified' && !meetsVerified(a)).length,
  },
  sourcesCited: uniqueSources.size, // unique evidence URLs, map references excluded
  timelineEntries: publicTimeline.length,
  diasporaLinks: data.diaspora.filter((d) => evidenceCount(d) > 0).length,
  lastChecked: latest([...data.artists, ...data.scenes, ...data.timeline, ...data.diaspora].map((e) => e.lastChecked)),
  rule: `A city is "documented" when it has a sourced scene record and at least ${CONFIG.minArtistsForDocumented} sourced artists.`,
};

writeFileSync(join(outDir, 'stats.json'), JSON.stringify(stats, null, 2));
writeFileSync(join(outDir, 'cities.json'), JSON.stringify(cities, null, 2));
writeFileSync(join(outDir, 'public-timeline.json'), JSON.stringify(publicTimeline, null, 2));

console.log(
  `Stats written to ${outDir}: ${documented}/${cities.length} cities documented, ` +
    `${stats.artists.verified} verified artists, ${stats.sourcesCited} sources, ${publicTimeline.length} timeline entries.`,
);
data.problems.forEach((p) => console.warn(`  note: ${p}`));
