// Shared config + helpers for the Transatlantic Africa data scripts.
// Edit CONFIG to change the rules. Everything else reads from here.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export const CONFIG = {
  dataDir: process.env.DATA_DIR || 'data',
  files: {
    artists: { name: 'artists.json', keys: ['artists'], required: true },
    scenes: { name: 'scenes.json', keys: ['scenes'], required: true },
    timeline: { name: 'timeline.json', keys: ['timeline', 'events', 'moments'], required: true },
    diaspora: { name: 'diaspora.json', keys: ['diaspora', 'links', 'connections'], required: false },
    // Optional geography registry: city, country, lat, lng, languageGroup. No claims, just places.
    places: { name: 'places.json', keys: ['places', 'cities'], required: false },
  },

  statuses: ['verified', 'draft'], // artists, timeline, diaspora
  sceneStatuses: ['documented', 'verified', 'draft'], // scenes.json also uses "documented"
  languageGroups: ['francophone', 'anglophone', 'lusophone'],

  // "verified" rules
  minSourcesVerified: 2,
  minOutletsVerified: 2, // two different outlets, not two pages from the same site
  minSourcesDraft: 1,
  staleAfterDays: 90, // warn when lastChecked is older than this

  // A city counts as "documented" only when it has a sourced scene AND this many sourced artists.
  minArtistsForDocumented: 3,

  // Streaming pages can't be the only evidence for a claim.
  streamingHosts: [
    'spotify.com', 'youtube.com', 'youtu.be', 'audiomack.com', 'music.apple.com',
    'deezer.com', 'soundcloud.com', 'boomplay.com', 'tidal.com',
  ],
  // Geography references: fine to cite, but they don't count as evidence for a claim.
  referenceOnlyHosts: ['openstreetmap.org'],

  // Used only when a scene has no languageGroup field. Edit freely.
  countryLanguageGroup: {
    senegal: 'francophone', "cote d'ivoire": 'francophone', 'cote d’ivoire': 'francophone',
    'democratic republic of the congo': 'francophone', 'dr congo': 'francophone', congo: 'francophone',
    ghana: 'anglophone', nigeria: 'anglophone', 'south africa': 'anglophone', kenya: 'anglophone',
    tanzania: 'anglophone', mozambique: 'lusophone', angola: 'lusophone',
  },

  // Field name aliases (the scripts accept any of these).
  bioFields: ['bio', 'summary', 'description'],
  languageFields: ['languages', 'languagesRapped', 'languagesRappedIn'],

  // Leftover mock text from the first build, plus generic placeholder markers.
  bannedPatterns: [
    /lorem ipsum/i, /\bTBD\b/, /\bTODO\b/, /\bFIXME\b/, /placeholder/i,
    /moves at its own tempo/i, /a city finds its voice/i, /restless scale/i,
  ],
};

const SECOND_LEVEL = new Set([
  'co.uk', 'org.uk', 'com.ng', 'org.ng', 'co.za', 'org.za', 'com.gh', 'co.ke',
  'co.tz', 'co.ug', 'com.au', 'com.br', 'co.zw', 'com.eg',
]);

export function parseUrl(u) {
  try { return new URL(u); } catch { return null; }
}

/** Registrable domain, so musique.rfi.fr and www.rfi.fr both become rfi.fr */
export function outletOf(url) {
  const u = parseUrl(url);
  if (!u) return null;
  const labels = u.hostname.replace(/^www\./, '').split('.');
  if (labels.length <= 2) return labels.join('.');
  const lastTwo = labels.slice(-2).join('.');
  return SECOND_LEVEL.has(lastTwo) ? labels.slice(-3).join('.') : lastTwo;
}

const matchesHost = (outlet, list) => list.some((h) => outlet === h || outlet?.endsWith('.' + h));
export const isStreaming = (url) => matchesHost(outletOf(url), CONFIG.streamingHosts);
export const isReferenceOnly = (url) => matchesHost(outletOf(url), CONFIG.referenceOnlyHosts);

/** Returns an array of source objects, or null when the entry has no usable sources field. */
export function getSources(entry) {
  if (!entry || typeof entry !== 'object') return null;
  if (Array.isArray(entry.sources)) {
    return entry.sources.map((s) => (typeof s === 'string' ? { title: '', url: s } : s));
  }
  if (entry.source && typeof entry.source === 'object') return [entry.source];
  return null;
}

/** Sources that count as evidence (not geography-only references). */
export const evidenceSources = (sources) => (sources || []).filter((s) => s && s.url && !isReferenceOnly(s.url));

export function pick(entry, fields) {
  for (const f of fields) if (entry && entry[f] != null) return entry[f];
  return undefined;
}

export const norm = (s) =>
  String(s ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export const slug = (s) => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const today = () => new Date().toISOString().slice(0, 10);

export function daysBetween(isoA, isoB) {
  return Math.round((Date.parse(isoB) - Date.parse(isoA)) / 86400000);
}

export function isIsoDate(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
}

function asList(data, keys) {
  if (Array.isArray(data)) return data;
  if (data && typeof data === 'object') {
    for (const k of keys) if (Array.isArray(data[k])) return data[k];
    const arrays = Object.values(data).filter(Array.isArray);
    if (arrays.length === 1) return arrays[0];
  }
  return null;
}

/** Loads every data file. Never throws: problems come back in `problems`. */
export function loadAll() {
  const out = { problems: [] };
  for (const [key, spec] of Object.entries(CONFIG.files)) {
    const path = join(CONFIG.dataDir, spec.name);
    if (!existsSync(path)) {
      out[key] = [];
      if (spec.required) out.problems.push(`${path} not found`);
      continue;
    }
    try {
      const list = asList(JSON.parse(readFileSync(path, 'utf8')), spec.keys);
      if (!list) {
        out[key] = [];
        out.problems.push(`${path} must be an array (or an object holding one array)`);
      } else {
        out[key] = list.filter((x) => x && typeof x === 'object');
      }
    } catch (e) {
      out[key] = [];
      out.problems.push(`${path} is not valid JSON: ${e.message}`);
    }
  }
  return out;
}

export function coordsOf(o) {
  const lat = o.lat ?? o.latitude;
  const lng = o.lng ?? o.lon ?? o.longitude;
  if (typeof lat === 'number' && typeof lng === 'number') return { lat, lng };
  if (Array.isArray(o.coordinates)) return { coordinates: o.coordinates };
  if (o.coordinates && typeof o.coordinates === 'object') return { ...o.coordinates };
  return {};
}

/** Artists use sceneCity (the scene they belong to) when present, otherwise city. */
export const cityKey = (e) => norm(e?.sceneCity ?? e?.city);
