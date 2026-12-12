// Music submissions, tracking, releases and archive search on a real Postgres. Fixture text is for the throwaway test database only.
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import postgres from 'postgres'
import { setDb } from '@/server/db'
import { archiveArtists } from '@/server/services/artists'
import * as subPub from '@/app/api/submissions/route'
import * as musicPub from '@/app/api/music-submissions/route'
import * as trackR from '@/app/api/track/[ref]/route'
import * as archiveR from '@/app/api/archive/route'
import * as releasesPub from '@/app/api/releases/route'
import * as releasePub from '@/app/api/releases/[id]/route'
import * as musicAdmin from '@/app/api/admin/music-submissions/route'
import * as musicOne from '@/app/api/admin/music-submissions/[id]/route'
import * as acceptR from '@/app/api/admin/music-submissions/[id]/accept/route'
import * as releasesAdmin from '@/app/api/admin/releases/route'
import * as releaseAdmin from '@/app/api/admin/releases/[id]/route'
import * as verifyR from '@/app/api/admin/releases/[id]/verify/route'
import * as subAdmin from '@/app/api/admin/submissions/route'
import * as subOne from '@/app/api/admin/submissions/[id]/route'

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

const send = (method: string, body: unknown, headers: Record<string, string> = AUTH, ip = '1.1.1.1', path = '/x') =>
  new Request('http://x' + path, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json', 'x-forwarded-for': ip, ...headers } })
const POST = (b: unknown, h?: Record<string, string>, ip?: string) => send('POST', b, h, ip)
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })
const artist = archiveArtists()[0]

let artistRef = ''
test('artist submissions get a tracking reference and a public status page', async () => {
  const r = await subPub.POST(POST({ artistName: 'Test Rapper', city: 'Kumasi', country: 'Ghana', why: 'A real scene voice worth documenting.', sources: ['https://example.com/a'] }, {}, '2.2.2.2'))
  assert.equal(r.status, 201)
  artistRef = (await r.json()).ref
  assert.match(artistRef, /^TAW-[A-Z0-9]{10}$/)
  const t = await (await trackR.GET(send('GET', undefined, {}), { params: Promise.resolve({ ref: artistRef.toLowerCase() }) })).json()
  assert.equal(t.status, 'pending')
  assert.equal(t.type, 'artist')
  assert.equal(t.statusLabel, 'Received')
  assert.equal(t.contact_email, undefined)
  assert.equal(t.reviewer_note, undefined)
  assert.equal((await trackR.GET(send('GET', undefined, {}), { params: Promise.resolve({ ref: 'TAW-NOTAREALREF' }) })).status, 404)
  assert.equal((await trackR.GET(send('GET', undefined, {}), { params: Promise.resolve({ ref: 'TAW-ZZZZZZZZZZ' }) })).status, 404)
})

test('artist submissions: the reviewer can leave a public note, and the internal note stays private', async () => {
  const [row] = await sql`select id from editorial.submissions where ref = ${artistRef}`
  const rv = await subOne.PATCH(send('PATCH', { status: 'in_research', note: 'internal only: looks thin', publicNote: 'We are looking for a second outlet.' }), ctx(row.id))
  assert.equal(rv.status, 200)
  const t = await (await trackR.GET(send('GET', undefined, {}), { params: Promise.resolve({ ref: artistRef }) })).json()
  assert.equal(t.status, 'in_research')
  assert.equal(t.note, 'We are looking for a second outlet.')
  assert.ok(!JSON.stringify(t).includes('internal only'))
  const list = await (await subAdmin.GET(send('GET', undefined))).json()
  assert.equal(list.submissions[0].ref, artistRef)
})

let musicRef = ''; let musicId = ''
const good = { artistName: artist.name, title: 'First Light', kind: 'ep', releaseYear: 2024, sources: ['https://open.spotify.com/album/abc123', 'https://pitchfork.com/reviews/first-light'] }
test('music submissions: validated, tracked, honeypot ignored, flood limited', async () => {
  assert.equal((await musicPub.POST(POST({ ...good, sources: [] }, {}, '3.3.3.3'))).status, 400)
  assert.equal((await musicPub.POST(POST({ ...good, kind: 'podcast' }, {}, '3.3.3.3'))).status, 400)
  const bot = await musicPub.POST(POST({ ...good, website: 'http://spam.example' }, {}, '4.4.4.4'))
  assert.equal(bot.status, 201); assert.equal((await bot.json()).ref, null)
  assert.equal((await sql`select count(*)::int n from editorial.music_submissions`)[0].n, 0)
  const r = await musicPub.POST(POST(good, {}, '3.3.3.3'))
  assert.equal(r.status, 201)
  musicRef = (await r.json()).ref
  const [row] = await sql`select id from editorial.music_submissions where ref = ${musicRef}`
  musicId = row.id
  const dup = await (await musicPub.POST(POST(good, {}, '5.5.5.5'))).json()
  assert.equal(dup.ref, null) // a duplicate does not hand out someone else's reference
  for (let i = 0; i < 5; i++) assert.equal((await musicPub.POST(POST({ ...good, title: 'Other ' + i }, {}, '6.6.6.6'))).status, 201)
  assert.equal((await musicPub.POST(POST({ ...good, title: 'Too Many' }, {}, '6.6.6.6'))).status, 429)
  const t = await (await trackR.GET(send('GET', undefined, {}), { params: Promise.resolve({ ref: musicRef }) })).json()
  assert.equal(t.type, 'music'); assert.equal(t.subject, `First Light by ${artist.name}`)
})

test('music submissions: admin only; accepting makes a draft release, never a verified one', async () => {
  assert.equal((await musicAdmin.GET(send('GET', undefined, {}))).status, 401)
  assert.equal((await acceptR.POST(POST({ artistId: 'ghost' }), ctx(musicId))).status, 404)
  const a = await acceptR.POST(POST({ artistId: artist.id }), ctx(musicId))
  assert.equal(a.status, 201)
  const { releaseId } = await a.json()
  const [rel] = await sql`select status, cardinality(source_urls) n from data.releases where id = ${releaseId}`
  assert.equal(rel.status, 'draft'); assert.equal(rel.n, 2)
  assert.equal((await acceptR.POST(POST({ artistId: artist.id }), ctx(musicId))).status, 409)
  const t = await (await trackR.GET(send('GET', undefined, {}), { params: Promise.resolve({ ref: musicRef }) })).json()
  assert.equal(t.status, 'accepted')
  assert.match(t.note, /Needs verification/)
  relId = releaseId
})

let relId = ''
test('releases: verified needs two different outlets, in the service and in the database', async () => {
  // Two links from the same outlet do not count as two outlets.
  assert.equal((await releaseAdmin.PATCH(send('PATCH', { sourceUrls: ['https://example.com/a', 'https://www.example.com/b'] }), ctx(relId))).status, 200)
  const v1 = await verifyR.POST(POST({}), ctx(relId))
  assert.equal(v1.status, 422)
  assert.match((await v1.json()).error, /2 different outlets, found 1/)
  await assert.rejects(() => sql`update data.releases set status = 'verified' where id = ${relId}`, /release_verified_needs_two_outlets/)
  assert.equal((await releaseAdmin.PATCH(send('PATCH', { sourceUrls: ['https://open.spotify.com/album/abc123', 'https://pitchfork.com/reviews/first-light'] }), ctx(relId))).status, 200)
  const v2 = await verifyR.POST(POST({}), ctx(relId))
  assert.equal(v2.status, 200)
  assert.equal((await verifyR.POST(POST({}), ctx(relId))).status, 409)
  // verified releases are not edited in place
  assert.equal((await releaseAdmin.PATCH(send('PATCH', { title: 'Sneaky' }), ctx(relId))).status, 409)
})

test('releases: duplicates refused; admin can add one directly; public lists and details work', async () => {
  const body = { artistId: artist.id, title: 'First Light', kind: 'ep', releaseYear: 2024, sourceUrls: ['https://example.com/x'] }
  assert.equal((await releasesAdmin.POST(POST(body))).status, 409)
  const c = await releasesAdmin.POST(POST({ ...body, title: 'Second Wind', kind: 'single', releaseYear: 2025 }))
  assert.equal(c.status, 201)
  const list = await (await releasesPub.GET(send('GET', undefined, {}, '1.1.1.1', '/api/releases'))).json()
  assert.equal(list.total, 2)
  const first = list.releases.find((r: any) => r.title === 'First Light')
  const second = list.releases.find((r: any) => r.title === 'Second Wind')
  assert.equal(first.needsVerification, false); assert.equal(second.needsVerification, true)
  const one = await (await releasePub.GET(send('GET', undefined, {}), ctx(first.id))).json()
  assert.equal(one.artistName, artist.name)
  assert.equal((await releasePub.GET(send('GET', undefined, {}), ctx('not-a-uuid'))).status, 404)
  const adminList = await (await releasesAdmin.GET(send('GET', undefined))).json()
  assert.equal(adminList.releases.length, 2)
})

const arch = async (qs: string) => (await archiveR.GET(send('GET', undefined, {}, '1.1.1.1', '/api/archive' + qs))).json()
test('archive search: filters, facets, drafts flagged, releases included', async () => {
  const all = await arch('')
  assert.ok(all.artistTotal >= 10)
  assert.ok(all.facets.countries.includes('Nigeria') && all.facets.countries.includes('Ghana'))
  assert.ok(all.artists.every((a: any) => a.needsVerification === (a.status !== 'verified')))
  const ng = await arch('?type=artists&country=nigeria')
  assert.ok(ng.artists.length > 0 && ng.artists.every((a: any) => a.country === 'Nigeria'))
  assert.equal(ng.releases.length, 0)
  const verified = await arch('?type=artists&status=verified')
  assert.ok(verified.artists.every((a: any) => a.status === 'verified'))
  const byName = await arch('?type=artists&q=' + encodeURIComponent(artist.name.slice(0, 5)))
  assert.ok(byName.artists.some((a: any) => a.id === artist.id))
  const rel = await arch('?type=releases&q=first')
  assert.equal(rel.releasesAvailable, true); assert.equal(rel.releases.length, 1); assert.equal(rel.artists.length, 0)
  const ep = await arch('?type=releases&kind=single')
  assert.equal(ep.releases.length, 1); assert.equal(ep.releases[0].title, 'Second Wind')
  assert.equal((await archiveR.GET(send('GET', undefined, {}, '1.1.1.1', '/api/archive?limit=9999'))).status, 400)
  assert.equal((await archiveR.GET(send('GET', undefined, {}, '1.1.1.1', '/api/archive?status=bogus'))).status, 400)
})
