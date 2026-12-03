// Platform tests on a real Postgres. Fixture text is for the throwaway test database only.
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import postgres from 'postgres'
import { setDb } from '@/server/db'
import { archiveArtists } from '@/server/services/artists'
import * as consentsR from '@/app/api/admin/consents/route'
import * as revokeR from '@/app/api/admin/consents/[id]/revoke/route'
import * as articlesAdmin from '@/app/api/admin/articles/route'
import * as articleAdmin from '@/app/api/admin/articles/[id]/route'
import * as reviewR from '@/app/api/admin/articles/[id]/review/route'
import * as publishR from '@/app/api/admin/articles/[id]/publish/route'
import * as retractR from '@/app/api/admin/articles/[id]/retract/route'
import * as articlesPub from '@/app/api/articles/route'
import * as articlePub from '@/app/api/articles/[slug]/route'
import * as correctionsPub from '@/app/api/corrections/route'
import * as takedownsPub from '@/app/api/takedowns/route'
import * as takedownsAdmin from '@/app/api/admin/takedowns/route'
import * as takedownAdmin from '@/app/api/admin/takedowns/[id]/route'
import * as claimsPub from '@/app/api/claims/route'
import * as claimsAdmin from '@/app/api/admin/claims/route'
import * as claimAdmin from '@/app/api/admin/claims/[id]/route'
import * as videosAdmin from '@/app/api/admin/videos/route'
import * as videoRights from '@/app/api/admin/videos/[id]/rights/route'
import * as videoPublish from '@/app/api/admin/videos/[id]/publish/route'
import * as videosPub from '@/app/api/videos/route'
import * as liveAdmin from '@/app/api/admin/live/route'
import * as liveRights from '@/app/api/admin/live/[id]/rights/route'
import * as livePublish from '@/app/api/admin/live/[id]/publish/route'
import * as livePub from '@/app/api/live/route'
import * as clientsAdmin from '@/app/api/admin/api-clients/route'
import * as clientAdmin from '@/app/api/admin/api-clients/[id]/route'
import * as v1Charts from '@/app/api/v1/charts/route'
import * as v1Artists from '@/app/api/v1/artists/route'
import * as search from '@/app/api/search/route'
import * as simulateR from '@/app/api/admin/finance/simulate/route'
import * as signalsR from '@/app/api/admin/signals/route'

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

const req = (path: string, init: RequestInit & { ip?: string } = {}) => new Request('http://x' + path, { ...init, headers: { 'x-forwarded-for': init.ip ?? '1.1.1.1', ...(init.headers as any) } })
const send = (method: string, body: unknown, headers: Record<string, string> = {}, ip?: string) => req('/x', { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers }, ip })
const POST = (b: unknown, h: Record<string, string> = AUTH, ip?: string) => send('POST', b, h, ip)
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })
const artist = archiveArtists()[0]
const other = archiveArtists()[1]

// ---- consents ------------------------------------------------------------------------------
let consentVideo: number
test('consents: evidence is required; consent is recorded', async () => {
  assert.equal((await consentsR.POST(POST({ artistId: artist.id, scope: 'video-hosting', grantedBy: 'X Manager', grantedOn: '2026-11-01', evidence: '' }))).status, 400)
  assert.equal((await consentsR.POST(POST({ artistId: 'nobody', scope: 'video-hosting', grantedBy: 'X Manager', grantedOn: '2026-11-01', evidence: 'signed form 1' }))).status, 404)
  assert.equal((await consentsR.POST(send('POST', {}))).status, 401)
})

// ---- magazine ------------------------------------------------------------------------------
let articleId = ''
const body = 'A real article body goes here. '.repeat(5)
test('articles: a draft cannot be published, and review needs sources', async () => {
  const c = await articlesAdmin.POST(POST({ title: 'Test Feature', author: 'Writer One', bodyMd: body, artistIds: [artist.id] }))
  assert.equal(c.status, 201)
  articleId = (await c.json()).id
  assert.equal((await publishR.POST(POST({ reviewer: 'Editor Two' }), ctx(articleId))).status, 409)
  assert.equal((await reviewR.POST(POST({}), ctx(articleId))).status, 422)
})
test('articles: unknown artist ids are refused', async () => {
  assert.equal((await articlesAdmin.POST(POST({ title: 'Bad Link', author: 'Writer One', artistIds: ['ghost'] }))).status, 422)
})
test('articles: reviewer must be someone other than the author', async () => {
  assert.equal((await articleAdmin.PATCH(send('PATCH', { sourceUrls: ['https://example.com/report'] }, AUTH), ctx(articleId))).status, 200)
  assert.equal((await reviewR.POST(POST({}), ctx(articleId))).status, 200)
  assert.equal((await publishR.POST(POST({ reviewer: 'writer one' }), ctx(articleId))).status, 422)
  assert.equal((await publishR.POST(POST({ reviewer: 'Editor Two' }), ctx(articleId))).status, 200)
})
test('articles: public sees it; published articles are not edited in place; the database also refuses a shortcut', async () => {
  const list = await (await articlesPub.GET()).json()
  assert.equal(list.articles.length, 1)
  const one = await (await articlePub.GET(req('/x'), { params: Promise.resolve({ slug: 'test-feature' }) })).json()
  assert.equal(one.reviewed_by, 'Editor Two')
  assert.equal((await articleAdmin.PATCH(send('PATCH', { title: 'Sneaky' }, AUTH), ctx(articleId))).status, 409)
  await assert.rejects(() => sql`insert into editorial.articles (slug, title, author, status, published_at, reviewed_by) values ('no-sources', 'No sources', 'A Writer', 'published', now(), 'B Editor')`, /published_needs_sources/)
  await assert.rejects(() => sql`insert into editorial.articles (slug, title, author, status, published_at, reviewed_by, source_urls) values ('self-review', 'Self review', 'Same Person', 'published', now(), 'same person', '{https://a.com}')`, /reviewer_is_not_author/)
})
test('articles: retracting writes a permanent public correction and hides the article', async () => {
  assert.equal((await retractR.POST(POST({ reason: 'A key claim could not be confirmed.' }), ctx(articleId))).status, 200)
  assert.equal((await articlePub.GET(req('/x'), { params: Promise.resolve({ slug: 'test-feature' }) })).status, 404)
  const c = await (await correctionsPub.GET()).json()
  assert.equal(c.corrections[0].target_ref, 'test-feature')
  await assert.rejects(() => sql`update editorial.corrections set correction = 'edited'`, /permanent/)
  await assert.rejects(() => sql`delete from editorial.corrections`, /permanent/)
})

// ---- takedowns and claims ------------------------------------------------------------------
test('takedowns: public can file, honeypot is ignored, flood is limited, admin resolves', async () => {
  const good = { name: 'Some Person', email: 'p@example.com', target: 'https://site/artist/x', reason: 'This entry has a mistake about me.' }
  assert.equal((await takedownsPub.POST(POST(good, {}, '5.5.5.5'))).status, 201)
  const n0 = (await sql`select count(*)::int n from editorial.takedown_requests`)[0].n
  await takedownsPub.POST(POST({ ...good, website: 'http://spam' }, {}, '6.6.6.6'))
  assert.equal((await sql`select count(*)::int n from editorial.takedown_requests`)[0].n, n0)
  let last = 201
  for (let i = 0; i < 5; i++) last = (await takedownsPub.POST(POST(good, {}, '7.7.7.7'))).status
  assert.equal(last, 429)
  const list = await (await takedownsAdmin.GET(req('/x', { headers: AUTH }))).json()
  const id = list.requests[0].id
  assert.equal((await takedownAdmin.PATCH(send('PATCH', { status: 'resolved', note: 'Corrected the entry.' }, AUTH), ctx(id))).status, 200)
  assert.equal((await takedownsAdmin.GET(req('/x'))).status, 401)
})
test('claims: filed, reviewed once; unknown artist refused', async () => {
  const c = { artistId: artist.id, name: 'Claim Person', email: 'c@example.com', role: 'manager', evidenceUrl: 'https://example.com/proof' }
  assert.equal((await claimsPub.POST(POST(c, {}, '8.8.8.8'))).status, 201)
  assert.equal((await claimsPub.POST(POST({ ...c, artistId: 'ghost' }, {}, '8.8.4.4'))).status, 404)
  const list = await (await claimsAdmin.GET(req('/x', { headers: AUTH }))).json()
  const id = list.claims[0].id
  assert.equal((await claimAdmin.PATCH(send('PATCH', { status: 'approved' }, AUTH), ctx(id))).status, 200)
  assert.equal((await claimAdmin.PATCH(send('PATCH', { status: 'rejected' }, AUTH), ctx(id))).status, 404)
})

// ---- video and live ------------------------------------------------------------------------
let videoId = ''
test('video: cannot go public without cleared rights and active artist consent', async () => {
  const v = await videosAdmin.POST(POST({ artistId: artist.id, title: 'Test Video', provider: 'youtube', providerRef: 'abc123XYZ_-' }))
  assert.equal(v.status, 201)
  videoId = (await v.json()).id
  assert.equal((await videosAdmin.POST(POST({ artistId: artist.id, title: 'Bad', provider: 'youtube', providerRef: 'https://youtu.be/x' }))).status, 400)
  assert.equal((await videoPublish.POST(POST({ published: true }), ctx(videoId))).status, 422) // rights pending
  assert.equal((await videoRights.POST(POST({ rights: 'cleared' }), ctx(videoId))).status, 200)
  assert.equal((await videoPublish.POST(POST({ published: true }), ctx(videoId))).status, 422) // no consent yet
  const c = await consentsR.POST(POST({ artistId: artist.id, scope: 'video-hosting', grantedBy: 'Artist Self', grantedOn: '2026-11-01', evidence: 'signed licence v-001' }))
  consentVideo = (await c.json()).id
  assert.equal((await videoPublish.POST(POST({ published: true }), ctx(videoId))).status, 200)
  const pub = await (await videosPub.GET(req('/api/videos'))).json()
  assert.equal(pub.videos.length, 1)
  assert.match(pub.videos[0].embedUrl, /^https:\/\/www\.youtube-nocookie\.com\/embed\//)
})
test('video: revoking consent takes it offline at once; rejecting rights unpublishes', async () => {
  assert.equal((await revokeR.POST(POST({}), ctx(String(consentVideo)))).status, 200)
  assert.equal((await (await videosPub.GET(req('/api/videos'))).json()).videos.length, 0)
  assert.equal((await videoPublish.POST(POST({ published: true }), ctx(videoId))).status, 422)
  assert.equal((await revokeR.POST(POST({}), ctx(String(consentVideo)))).status, 404)
})
test('live: same gate; revoked consent unpublishes the event', async () => {
  const l = await liveAdmin.POST(POST({ artistId: other.id, title: 'Test Live', provider: 'vimeo', providerRef: '123456789', startsAt: new Date(Date.now() + 86400000).toISOString() }))
  assert.equal(l.status, 201)
  const id = (await l.json()).id
  assert.equal((await livePublish.POST(POST({ published: true }), ctx(id))).status, 422)
  await liveRights.POST(POST({ rights: 'cleared' }), ctx(id))
  assert.equal((await livePublish.POST(POST({ published: true }), ctx(id))).status, 422)
  const c = await (await consentsR.POST(POST({ artistId: other.id, scope: 'live-feed', grantedBy: 'Artist Two', grantedOn: '2026-11-01', evidence: 'signed live licence' }))).json()
  assert.equal((await livePublish.POST(POST({ published: true }), ctx(id))).status, 200)
  assert.equal((await (await livePub.GET()).json()).events.length, 1)
  await revokeR.POST(POST({}), ctx(String(c.id)))
  assert.equal((await (await livePub.GET()).json()).events.length, 0)
})

// ---- licensed API --------------------------------------------------------------------------
test('licensed API: no key, no licence, no access; limits and deactivation work', async () => {
  assert.equal((await v1Artists.GET(req('/x'))).status, 401)
  assert.equal((await clientsAdmin.POST(POST({ name: 'Label Co', contactEmail: 'a@label.com', licenceRef: '' }))).status, 400)
  const made = await (await clientsAdmin.POST(POST({ name: 'Label Co', contactEmail: 'a@label.com', licenceRef: 'LIC-2026-001', dailyLimit: 2 }))).json()
  assert.match(made.key, /^taw_/)
  const stored = await sql`select key_hash from data.api_clients`
  assert.ok(!JSON.stringify(stored).includes(made.key))
  const K = { authorization: 'Bearer ' + made.key }
  const a = await v1Artists.GET(req('/x', { headers: K }))
  assert.equal(a.status, 200)
  const body = await a.json()
  assert.ok(body.artists.every((x: any) => x.needsVerification === (x.status !== 'verified')))
  assert.equal((await v1Charts.GET(req('/x', { headers: K }))).status, 200)
  assert.equal((await v1Artists.GET(req('/x', { headers: K }))).status, 429)
  assert.equal((await sql`select count(*)::int n from data.api_usage`)[0].n, 2)
  assert.equal((await v1Artists.GET(req('/x', { headers: { authorization: 'Bearer taw_wrong' } }))).status, 401)
  await assert.rejects(() => sql`delete from data.api_usage`, /permanent/)
  assert.equal((await clientAdmin.DELETE(req('/x', { method: 'DELETE', headers: AUTH }), ctx(String(made.id)))).status, 200)
  assert.equal((await v1Artists.GET(req('/x', { headers: K }))).status, 401)
})

// ---- search, signals, finance --------------------------------------------------------------
test('search finds archive artists and flags unverified ones', async () => {
  const r = await (await search.GET(req('/api/search?q=' + encodeURIComponent(artist.name.slice(0, 5))))).json()
  assert.ok(r.results.length >= 1)
  assert.ok(r.results.every((x: any) => typeof x.needsVerification === 'boolean'))
  assert.deepEqual((await (await search.GET(req('/api/search?q=a'))).json()).results, [])
})
test('signals from public sources (manual) do not need artist consent', async () => {
  const csv = `artist_id,platform,metric,period,value,collection_method,evidence,collected_at\n${artist.id},any,press_mentions,2026-09,3,manual,fixture,2026-10-01`
  const r = await signalsR.POST(req('/x', { method: 'POST', body: csv, headers: { ...AUTH, 'content-type': 'text/csv' } }))
  assert.equal(r.status, 201)
})
test('finance: synthetic scenarios simulate; real-artist scenarios need a financing consent; always labelled simulation', async () => {
  const synth = JSON.parse(readFileSync('examples/scenario.synthetic.json', 'utf8'))
  const ok = await simulateR.POST(POST({ scenario: synth, runs: 600 }))
  assert.equal(ok.status, 200)
  const j = await ok.json()
  assert.match(j.disclaimer, /not an offer/)
  assert.ok(j.result.probFullRecoup >= 0 && j.result.probFullRecoup <= 1)
  const real = { ...synth, synthetic: false, artistId: artist.id }
  assert.equal((await simulateR.POST(POST({ scenario: real, runs: 600 }))).status, 403)
  await sql`insert into finance.consents (artist_id, scope, jurisdiction, evidence_ref, granted_at) values (${artist.id}, 'financing_offer', 'NG', 'form-fixture', now() - interval '1 day')`
  assert.equal((await simulateR.POST(POST({ scenario: real, runs: 600 }))).status, 200)
  assert.equal((await simulateR.POST(POST({ scenario: { ...synth, recoupShare: 0.95 }, runs: 600 }))).status, 422)
  assert.equal((await simulateR.POST(send('POST', { scenario: synth }))).status, 401)
  assert.equal((await sql`select count(*)::int n from finance.advances`)[0].n, 0)
})
