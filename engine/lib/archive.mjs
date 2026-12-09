// Reads the archive (data/artists.json) and derives what the chart needs from it.
// Self-contained on purpose, so the engine works whether or not the first kit is installed.
import { readFileSync } from 'node:fs';

const STREAMING = ['spotify.com', 'youtube.com', 'youtu.be', 'audiomack.com', 'music.apple.com', 'deezer.com', 'soundcloud.com', 'boomplay.com', 'tidal.com'];
const REFERENCE_ONLY = ['openstreetmap.org'];
const SECOND_LEVEL = new Set(['co.uk', 'org.uk', 'com.ng', 'org.ng', 'co.za', 'org.za', 'com.gh', 'co.ke', 'co.tz', 'co.ug', 'com.au', 'com.br', 'co.zw', 'com.eg']);

export const norm = (s) => String(s ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
export const slug = (s) => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function outletOf(url) {
  try {
    const labels = new URL(url).hostname.replace(/^www\./, '').split('.');
    if (labels.length <= 2) return labels.join('.');
    const lastTwo = labels.slice(-2).join('.');
    return SECOND_LEVEL.has(lastTwo) ? labels.slice(-3).join('.') : lastTwo;
  } catch {
    return null;
  }
}
const inList = (o, list) => !!o && list.some((h) => o === h || o.endsWith('.' + h));

/** Number of independent, non-streaming, non-map outlets backing an entry. */
export function independentOutlets(entry) {
  const outlets = new Set();
  for (const s of entry?.sources ?? []) {
    const o = outletOf(s?.url);
    if (o && !inList(o, STREAMING) && !inList(o, REFERENCE_ONLY)) outlets.add(o);
  }
  return outlets.size;
}

export function loadArtists(path = 'data/artists.json') {
  const raw = JSON.parse(readFileSync(/*turbopackIgnore: true*/ path, 'utf8'));
  const list = Array.isArray(raw) ? raw : raw.artists ?? [];
  return list.map((a) => ({
    id: a.id || slug(a.name),
    name: a.name,
    country: a.country ?? null,
    city: a.sceneCity ?? a.city ?? null,
    status: a.status ?? 'draft',
    outlets: independentOutlets(a),
  }));
}
