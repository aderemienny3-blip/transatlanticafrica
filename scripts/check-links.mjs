#!/usr/bin/env node
// Checks every source URL still loads. Interview pages disappear, so run this weekly.
//   node scripts/check-links.mjs
// Exit code 1 only for hard failures (404, 410, 5xx, DNS errors, suspected soft-404s).
// Sites that block bots (401/403/429) are reported as "blocked" and don't fail the run.
import { writeFileSync } from 'node:fs';
import { CONFIG, loadAll, getSources, parseUrl } from './lib/shared.mjs';

const CONCURRENCY = 6;
const TIMEOUT_MS = 12000;
const UA = 'Mozilla/5.0 (compatible; TransatlanticAfricaLinkCheck/1.0)';

const data = loadAll();
const where = new Map(); // url -> [labels]
for (const [kind, list] of [['artist', data.artists], ['scene', data.scenes], ['timeline', data.timeline]]) {
  for (const e of list) {
    for (const s of getSources(e) || []) {
      if (!s?.url || !parseUrl(s.url)) continue;
      const label = `${kind}: ${e.name || e.city || e.title}`;
      where.set(s.url, [...(where.get(s.url) || []), label]);
    }
  }
}

async function request(url, method) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method, redirect: 'follow', signal: ctrl.signal,
      headers: { 'user-agent': UA, accept: 'text/html,*/*' },
    });
    ctrl.abort(); // we only need the headers
    return res;
  } finally {
    clearTimeout(timer);
  }
}

async function check(url) {
  let res;
  try {
    res = await request(url, 'HEAD');
    if ([400, 403, 405, 501].includes(res.status)) res = await request(url, 'GET');
  } catch {
    try { res = await request(url, 'GET'); } catch (e) {
      return { url, result: 'broken', detail: e.cause?.code || e.name || 'network error' };
    }
  }
  const s = res.status;
  if (s >= 200 && s < 400) {
    // Dead articles often redirect to the home page instead of returning 404.
    const from = parseUrl(url), to = parseUrl(res.url);
    if (from && to && from.pathname.length > 1 && to.pathname === '/' ) {
      return { url, result: 'broken', detail: `redirects to homepage (${res.url}), page probably removed` };
    }
    return { url, result: 'ok', status: s };
  }
  if ([401, 403, 429, 999].includes(s)) return { url, result: 'blocked', status: s, detail: 'site blocks bots, check by hand' };
  return { url, result: 'broken', status: s, detail: `HTTP ${s}` };
}

const urls = [...where.keys()];
const results = [];
let next = 0;
async function worker() {
  while (next < urls.length) {
    const url = urls[next++];
    let r = await check(url);
    if (r.result === 'broken' && /HTTP 5\d\d|ECONN|ETIMEDOUT|network|Abort/i.test(r.detail || '')) r = await check(url); // one retry
    results.push({ ...r, usedBy: where.get(url) });
  }
}
await Promise.all(Array.from({ length: Math.min(CONCURRENCY, urls.length) }, worker));

const broken = results.filter((r) => r.result === 'broken');
const blocked = results.filter((r) => r.result === 'blocked');
writeFileSync('link-report.json', JSON.stringify({ checkedAt: new Date().toISOString(), results }, null, 2));

for (const r of broken) console.log(`BROKEN  ${r.url}\n        ${r.detail}\n        used by: ${r.usedBy.join('; ')}`);
for (const r of blocked) console.log(`BLOCKED ${r.url} (HTTP ${r.status}), check in a browser`);
console.log(`\n${urls.length} links checked: ${results.length - broken.length - blocked.length} ok, ${blocked.length} blocked, ${broken.length} broken. Report: link-report.json`);
process.exit(broken.length ? 1 : 0);
