// Integration tests against a real Postgres. Fixture numbers below are TEST FIXTURES in a throwaway database,
// never shown on the site. Run:  TEST_DATABASE_URL=postgres://... pnpm backend:test
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import postgres from 'postgres'
import { setDb } from '@/server/db'
import { archiveArtists } from '@/server/services/artists'
import * as submissions from '@/app/api/submissions/route'
import * as adminSubs from '@/app/api/admin/submissions/route'
import * as adminSub from '@/app/api/admin/submissions/[id]/route'
import * as adminDraft from '@/app/api/admin/submissions/[id]/draft/route'
import * as adminSignals from '@/app/api/admin/signals/route'
import * as adminPublish from '@/app/api/admin/charts/publish/route'
import * as adminPreview from '@/app/api/admin/charts/preview/route'
import * as charts from '@/app/api/charts/route'
import * as chartByPeriod from '@/app/api/charts/[period]/route'
import * as health from '@/app/api/health/route'
import * as consents from '@/app/api/admin/consents/route'

const url = process.env.TEST_DATABASE_URL
if (!url) throw new Error('Set TEST_DATABASE_URL (a throwaway database; it will be wiped)')
process.env.DATABASE_URL = url
process.env.ADMIN_TOKEN = 'test-admin-token-0123456789abcdef'
const AUTH = { authorization: 'Bearer ' + process.env.ADMIN_TOKEN }

let sql: postgres.Sql
before(async () => {
  sql = postgres(url, { max: 2, prepare: false, onnotice: () => {} })
  await sql.unsafe('drop schema if exists editorial cascade; drop schema if exists data cascade; drop schema if exists finance cascade; drop schema if exists media cascade; drop schema if exists accounts cascade; drop table if exists public.schema_migrations')
  execFileSync(process.execPath, ['db/migrate.mjs'], { env: process.env, stdio: 'pipe' })
  setDb(sql)
})
after(async () => { setDb(null); await sql.end() })

const req = (path: string, init: RequestInit & { ip?: string } = {}) =>
  new Request('http://x' + path, { ...init, headers: { 'x-forwarded-for': init.ip ?? '1.1.1.1', ...(init.headers as any) } })
const post = (path: string, body: unknown, headers: Record<string, string> = {}, ip?: string) =>
  req(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers }, ip })

const good = { artistName: 'Test Artist', city: 'Accra', country: 'Ghana', why: 'Pioneered a scene, per the linked coverage.', sources: ['https://example.com/a'] }

test('health reports database up', async () => {
  const r = await health.GET()
  assert.equal(r.status, 200)
})

test('submission: valid input is stored as pending', async () => {
  const r = await submissions.POST(post('/api/submissions', good))
  assert.equal(r.status, 201)
  const [{ n }] = await sql`select count(*)::int n from editorial.submissions`
  assert.equal(n, 1)
})

test('submission: no source is rejected, bad url is rejected', async () => {
  assert.equal((await submissions.POST(post('/api/submissions', { ...good, sources: [] }))).status, 400)
  assert.equal((await submissions.POST(post('/api/submissions', { ...good, artistName: 'B', sources: ['javascript:alert(1)'] }))).status, 400)
})

test('submission: honeypot stores nothing', async () => {
  const before = (await sql`select count(*)::int n from editorial.submissions`)[0].n
  const r = await submissions.POST(post('/api/submissions', { ...good, artistName: 'Bot', website: 'http://spam' }, {}, '9.9.9.9'))
  assert.equal(r.status, 201)
  assert.equal((await sql`select count(*)::int n from editorial.submissions`)[0].n, before)
})

test('submission: duplicates are not stored twice; rate limit stops floods', async () => {
  await submissions.POST(post('/api/submissions', good, {}, '2.2.2.2'))
  assert.equal((await sql`select count(*)::int n from editorial.submissions where lower(artist_name)='test artist'`)[0].n, 1)
  let last = 201
  for (let i = 0; i < 8; i++) last = (await submissions.POST(post('/api/submissions', { ...good, artistName: 'Flood ' + i }, {}, '3.3.3.3'))).status
  assert.equal(last, 429)
})

test('admin routes need the token', async () => {
  assert.equal((await adminSubs.GET(req('/api/admin/submissions'))).status, 401)
  assert.equal((await adminSubs.GET(req('/api/admin/submissions', { headers: { authorization: 'Bearer wrong' } }))).status, 401)
  assert.equal((await adminSubs.GET(req('/api/admin/submissions', { headers: AUTH }))).status, 200)
})

test('admin can review a submission and get an unverified draft', async () => {
  const list = await (await adminSubs.GET(req('/api/admin/submissions', { headers: AUTH }))).json()
  const id = list.submissions[0].id
  const p = await adminSub.PATCH(req(`/api/admin/submissions/${id}`, { method: 'PATCH', body: JSON.stringify({ status: 'in_research', note: 'looking' }), headers: { ...AUTH, 'content-type': 'application/json' } }), { params: Promise.resolve({ id }) })
  assert.equal(p.status, 200)
  const d = await (await adminDraft.GET(req('/x', { headers: AUTH }), { params: Promise.resolve({ id }) })).json()
  assert.equal(d.draft.status, 'draft')
  assert.ok(d.draft.sources.length >= 1)
  const missing = await adminSub.PATCH(req('/x', { method: 'PATCH', body: JSON.stringify({ status: 'rejected' }), headers: AUTH }), { params: Promise.resolve({ id: '00000000-0000-0000-0000-000000000000' }) })
  assert.equal(missing.status, 404)
})

// ---- signals and charts ----------------------------------------------------------------------
const artists = archiveArtists()
const header = 'artist_id,platform,metric,period,value,collection_method,evidence,collected_at'
const csvFor = (periods: string[]) => [header, ...periods.flatMap((p, pi) => artists.flatMap((a, i) => [
  `${a.id},spotify,plays,${p},${(i + 1) * 1000 * (pi + 2)},official_export,fixture,2026-11-01`,
  `${a.id},audiomack,plays,${p},${(artists.length - i) * 900 * (pi + 2)},official_export,fixture,2026-11-01`,
  `${a.id},any,shows,${p},${(i % 4) + 1},manual,fixture,2026-11-01`,
  `${a.id},any,press_mentions,${p},${(i % 5) + 1},manual,fixture,2026-11-01`,
]))].join('\n')

test('signal import: unknown artist and synthetic data are refused, nothing stored', async () => {
  const bad = `${header}\nnot-an-artist,spotify,plays,2026-09,100,official_export,x,2026-10-01`
  const r = await adminSignals.POST(req('/api/admin/signals', { method: 'POST', body: bad, headers: { ...AUTH, 'content-type': 'text/csv' } }))
  assert.equal(r.status, 422)
  const syn = `${header}\n${artists[0].id},spotify,plays,2026-09,100,synthetic,x,2026-10-01`
  assert.equal((await adminSignals.POST(req('/x', { method: 'POST', body: syn, headers: { ...AUTH, 'content-type': 'text/csv' } }))).status, 422)
  assert.equal((await sql`select count(*)::int n from data.signals`)[0].n, 0)
})

test('signal import: an artist export without consent is refused', async () => {
  const r = await adminSignals.POST(req('/x', { method: 'POST', body: csvFor(['2026-08']), headers: { ...AUTH, 'content-type': 'text/csv' } }))
  assert.equal(r.status, 422)
  assert.ok((await r.json()).detail.artistsWithoutConsent.length > 0)
  assert.equal((await sql`select count(*)::int n from data.signals`)[0].n, 0)
})

test('signal import: valid CSV is stored and recorded', async () => {
  for (const a of artists) {
    const c = await consents.POST(post('/x', { artistId: a.id, scope: 'chart-signals', grantedBy: 'Test Manager', grantedOn: '2026-11-01', evidence: 'signed form fixture-001' }, AUTH))
    assert.equal(c.status, 201)
  }
  const r = await adminSignals.POST(req('/x', { method: 'POST', body: csvFor(['2026-08', '2026-09']), headers: { ...AUTH, 'content-type': 'text/csv', 'x-filename': 'fixture.csv' } }))
  assert.equal(r.status, 201)
  assert.ok((await sql`select count(*)::int n from data.signals`)[0].n > 0)
  assert.equal((await sql`select count(*)::int n from data.signal_imports`)[0].n, 1)
})

test('chart: nothing public before publishing; publish needs auth', async () => {
  const c = await (await charts.GET()).json()
  assert.equal(c.latest, null)
  assert.equal((await adminPublish.POST(post('/x', { period: '2026-09' }))).status, 401)
})

test('chart: publish is permanent, public, and cannot be repeated or rewritten', async () => {
  const preview = await (await adminPreview.POST(post('/x', { period: '2026-09' }, AUTH))).json()
  assert.equal(preview.status, 'ok')
  const r = await adminPublish.POST(post('/x', { period: '2026-09' }, AUTH))
  assert.equal(r.status, 201)
  const again = await adminPublish.POST(post('/x', { period: '2026-09' }, AUTH))
  assert.equal(again.status, 409)
  const pub = await (await chartByPeriod.GET(req('/x'), { params: Promise.resolve({ period: '2026-09' }) })).json()
  assert.equal(pub.status, 'ok'); assert.equal(pub.synthetic, false); assert.ok(pub.entries.length > 0)
  assert.equal((await chartByPeriod.GET(req('/x'), { params: Promise.resolve({ period: '2025-01' }) })).status, 404)
  await assert.rejects(() => sql`update data.chart_runs set methodology_version = 'hacked'`, /permanent/)
  await assert.rejects(() => sql`delete from data.chart_entries`, /permanent/)
  const latest = await (await charts.GET()).json()
  assert.deepEqual(latest.periods, ['2026-09'])
})

test('chart: a later chart shows movement against the previous published month', async () => {
  await adminSignals.POST(req('/x', { method: 'POST', body: csvFor(['2026-10']), headers: { ...AUTH, 'content-type': 'text/csv' } }))
  assert.equal((await adminPublish.POST(post('/x', { period: '2026-10' }, AUTH))).status, 201)
  const c = await (await chartByPeriod.GET(req('/x'), { params: Promise.resolve({ period: '2026-10' }) })).json()
  assert.ok(c.entries.every((e: any) => e.movement !== undefined))
  assert.ok(c.entries.some((e: any) => typeof e.movement === 'number'))
})

test('chart: a period with no data cannot be published', async () => {
  const r = await adminPublish.POST(post('/x', { period: '2020-01' }, AUTH))
  assert.equal(r.status, 422)
  assert.equal((await adminPublish.POST(post('/x', { period: 'nope' }, AUTH))).status, 400)
})
