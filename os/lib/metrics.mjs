// Collects real metrics. Anything that cannot be measured is null ("no data"), never a guess.
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readJson } from './load.mjs';

export const METRIC_IDS = [
  'archive.cities.total', 'archive.cities.documented', 'archive.artists.total', 'archive.artists.verified',
  'archive.artists.failing', 'archive.sources', 'archive.timeline',
  'chart.published.count', 'chart.published.consecutive', 'chart.live.synthetic', 'chart.signalFiles',
  'community.submissions.total', 'community.submissions.pending',
  'community.music.total', 'community.music.pending',
  'archive.releases.total', 'archive.releases.verified',
  'editorial.articles.published', 'editorial.issues.published',
];

export function nextPeriod(p) {
  const [y, m] = p.split('-').map(Number);
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
}

/** Length of the unbroken run of months ending at the latest published month. */
export function consecutiveEndingLatest(periods) {
  const set = [...new Set(periods)].filter((p) => /^\d{4}-(0[1-9]|1[0-2])$/.test(p)).sort();
  if (!set.length) return 0;
  let run = 1;
  for (let i = set.length - 1; i > 0; i--) {
    if (nextPeriod(set[i - 1]) === set[i]) run++;
    else break;
  }
  return run;
}

export function fileMetrics(root = '.') {
  const m = Object.fromEntries(METRIC_IDS.map((id) => [id, null]));
  const stats = readJson(join(root, 'data/generated/stats.json'));
  if (stats) {
    m['archive.cities.total'] = stats.cities?.total ?? null;
    m['archive.cities.documented'] = stats.cities?.documented ?? null;
    m['archive.artists.total'] = stats.artists?.total ?? null;
    m['archive.artists.verified'] = stats.artists?.verified ?? null;
    m['archive.artists.failing'] = stats.artists?.markedVerifiedButFailing ?? null;
    m['archive.sources'] = stats.sourcesCited ?? null;
    m['archive.timeline'] = stats.timelineEntries ?? null;
  }
  const hist = join(root, 'data/charts/history');
  const periods = existsSync(hist) ? readdirSync(hist).filter((f) => /^\d{4}-\d{2}\.json$/.test(f)).map((f) => f.slice(0, 7)) : [];
  m['chart.published.count'] = periods.length;
  m['chart.published.consecutive'] = consecutiveEndingLatest(periods);
  const sigDir = join(root, 'data/signals');
  m['chart.signalFiles'] = existsSync(sigDir) ? readdirSync(sigDir).filter((f) => f.endsWith('.csv')).length : 0;
  // Only a chart that is actually live matters; a missing or no-data chart is not synthetic.
  const live = readJson(join(root, 'data/generated/charts.json'));
  m['chart.live.synthetic'] = live?.status === 'ok' ? (live.synthetic ? 1 : 0) : 0;
  return { values: m, periods };
}

/** Optional live numbers from Postgres. Returns null if no database is configured or reachable. */
export async function dbMetrics(url = process.env.DATABASE_URL || process.env.POSTGRES_URL) {
  if (!url) return null;
  let sql;
  try {
    const { default: postgres } = await import('postgres');
    sql = postgres(url, { max: 1, prepare: false, connect_timeout: 8, onnotice: () => {} });
    const [s] = await sql`select count(*)::int total, count(*) filter (where status = 'pending')::int pending from editorial.submissions`;
    const runs = await sql`select distinct period from data.chart_runs`;
    // Newer tables: each is read on its own so a database that has not been migrated yet still reports the older numbers.
    const optional = async (query) => { try { return (await query)[0]; } catch { return null; } };
    const music = await optional(sql`select count(*)::int total, count(*) filter (where status = 'pending')::int pending from editorial.music_submissions`);
    const rel = await optional(sql`select count(*)::int total, count(*) filter (where status = 'verified')::int verified from data.releases`);
    const art = await optional(sql`select count(*)::int n from editorial.articles where status = 'published'`);
    const iss = await optional(sql`select count(*)::int n from editorial.issues where status = 'published'`);
    return { submissionsTotal: s.total, submissionsPending: s.pending, periods: runs.map((r) => String(r.period).trim()),
      musicTotal: music?.total ?? null, musicPending: music?.pending ?? null, releasesTotal: rel?.total ?? null, releasesVerified: rel?.verified ?? null,
      articlesPublished: art?.n ?? null, issuesPublished: iss?.n ?? null };
  } catch {
    return null;
  } finally {
    await sql?.end({ timeout: 2 }).catch(() => {});
  }
}

export async function collectMetrics({ root = '.', db = true } = {}) {
  const { values, periods } = fileMetrics(root);
  const sources = { files: true, database: false };
  if (db) {
    const d = await dbMetrics();
    if (d) {
      sources.database = true;
      values['community.submissions.total'] = d.submissionsTotal;
      values['community.submissions.pending'] = d.submissionsPending;
      const put = (id, v) => { if (v !== null && v !== undefined) values[id] = v; };
      put('community.music.total', d.musicTotal); put('community.music.pending', d.musicPending);
      put('archive.releases.total', d.releasesTotal); put('archive.releases.verified', d.releasesVerified);
      put('editorial.articles.published', d.articlesPublished); put('editorial.issues.published', d.issuesPublished);
      const all = [...periods, ...d.periods];
      values['chart.published.count'] = new Set(all).size;
      values['chart.published.consecutive'] = consecutiveEndingLatest(all);
    }
  }
  return { values, sources, asOf: new Date().toISOString() };
}
