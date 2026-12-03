// Video platform tests on a real Postgres with REAL ffmpeg. The clip is a generated technical test pattern used only here.
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, existsSync, readdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import postgres from 'postgres'
import { setDb } from '@/server/db'
import { setStorage, LocalStorage } from '@/server/storage'
import { archiveArtists } from '@/server/services/artists'
import { processOne } from '@/worker/transcode'
import * as signup from '@/app/api/auth/signup/route'
import * as login from '@/app/api/auth/login/route'
import * as logout from '@/app/api/auth/logout/route'
import * as me from '@/app/api/auth/me/route'
import * as studioVideos from '@/app/api/studio/videos/route'
import * as studioVideo from '@/app/api/studio/videos/[id]/route'
import * as complete from '@/app/api/studio/videos/[id]/complete/route'
import * as publish from '@/app/api/studio/videos/[id]/publish/route'
import * as captions from '@/app/api/studio/videos/[id]/captions/route'
import * as analytics from '@/app/api/studio/analytics/[id]/route'
import * as devUpload from '@/app/api/dev-upload/[...key]/route'
import * as devMedia from '@/app/api/dev-media/[...key]/route'
import * as videos from '@/app/api/videos/route'
import * as videoOne from '@/app/api/videos/[id]/route'
import * as related from '@/app/api/videos/[id]/related/route'
import * as viewR from '@/app/api/videos/[id]/view/route'
import * as likeR from '@/app/api/videos/[id]/like/route'
import * as commentsR from '@/app/api/videos/[id]/comments/route'
import * as progressR from '@/app/api/videos/[id]/progress/route'
import * as hideComment from '@/app/api/comments/[id]/hide/route'
import * as channelR from '@/app/api/channels/[id]/route'
import * as subscribeR from '@/app/api/channels/[id]/subscribe/route'
import * as feedR from '@/app/api/me/feed/route'
import * as playlistsR from '@/app/api/playlists/route'
import * as playlistR from '@/app/api/playlists/[id]/route'
import * as reportsR from '@/app/api/reports/route'
import * as adminChannel from '@/app/api/admin/channels/[id]/route'
import * as adminQueue from '@/app/api/admin/review-queue/route'
import * as adminReports from '@/app/api/admin/reports/route'
import * as adminReport from '@/app/api/admin/reports/[id]/route'
import * as adminUser from '@/app/api/admin/users/[id]/route'
import * as adminComment from '@/app/api/admin/comments/[id]/route'
import * as adminRemove from '@/app/api/admin/videos/[id]/remove/route'
import * as adminVideoRights from '@/app/api/admin/videos/[id]/rights/route'
import * as adminVideoPublish from '@/app/api/admin/videos/[id]/publish/route'
import * as adminConsents from '@/app/api/admin/consents/route'
import * as studioLive from '@/app/api/studio/live/route'
import * as studioLivePublish from '@/app/api/studio/live/[id]/publish/route'
import * as studioLiveState from '@/app/api/studio/live/[id]/state/route'
import * as liveAuth from '@/app/api/live/auth/route'
import * as liveOne from '@/app/api/live/[id]/route'
import * as liveChat from '@/app/api/live/[id]/chat/route'

const url = process.env.TEST_DATABASE_URL
if (!url) throw new Error('Set TEST_DATABASE_URL (a throwaway database; it will be wiped)')
process.env.DATABASE_URL = url
process.env.ADMIN_TOKEN = 'test-admin-token-0123456789abcdef'
process.env.LIVE_AUTH_SECRET = 'live-secret-for-tests'
process.env.LIVE_HLS_BASE_URL = 'https://live.example.test'
process.env.MAX_UPLOAD_BYTES = String(50 * 1024 * 1024)
const AUTH = { authorization: 'Bearer ' + process.env.ADMIN_TOKEN }

let sql: postgres.Sql
let dir: string
let storage: LocalStorage
let clip: string
before(async () => {
  sql = postgres(url, { max: 3, prepare: false, onnotice: () => {} })
  await sql.unsafe('drop schema if exists editorial cascade; drop schema if exists data cascade; drop schema if exists finance cascade; drop schema if exists media cascade; drop schema if exists accounts cascade; drop table if exists public.schema_migrations')
  execFileSync(process.execPath, ['db/migrate.mjs'], { env: process.env, stdio: 'pipe' })
  setDb(sql)
  dir = mkdtempSync(join(tmpdir(), 'taw-media-'))
  storage = new LocalStorage(join(dir, 'store'))
  setStorage(storage)
  clip = join(dir, 'clip.mp4')
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=1280x720:rate=24:duration=6', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', clip])
})
after(async () => { setStorage(null); setDb(null); await sql.end(); rmSync(dir, { recursive: true, force: true }) })

const req = (path: string, init: RequestInit & { ip?: string } = {}) => new Request('http://x' + path, { ...init, headers: { 'x-forwarded-for': init.ip ?? '1.1.1.1', ...(init.headers as any) } })
const send = (method: string, body: unknown, headers: Record<string, string> = {}, ip?: string) => req('/x', { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers }, ip })
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })
const cookieOf = (r: Response) => (r.headers.get('set-cookie') || '').split(';')[0]
const artists = archiveArtists()
const A = artists[0], B = artists[1]

async function newUser(name: string, ip = '10.0.0.' + Math.floor(Math.random() * 200)) {
  const r = await signup.POST(send('POST', { username: name, displayName: name.toUpperCase(), email: `${name}@example.com`, password: 'a-long-test-password' }, {}, ip))
  assert.equal(r.status, 201, 'signup ' + name)
  return { cookie: cookieOf(r), h: { cookie: cookieOf(r) } as Record<string, string> }
}
const withCookie = (u: { h: Record<string, string> }, extra: Record<string, string> = {}) => ({ ...u.h, ...extra })

let owner: Awaited<ReturnType<typeof newUser>>, fan: Awaited<ReturnType<typeof newUser>>, stranger: Awaited<ReturnType<typeof newUser>>

// ---- accounts ------------------------------------------------------------------------------
test('accounts: signup rules, session cookie, me, logout', async () => {
  assert.equal((await signup.POST(send('POST', { username: 'x', displayName: 'X', email: 'bad', password: 'short' }))).status, 400)
  owner = await newUser('owner1'); fan = await newUser('fan1'); stranger = await newUser('stranger1')
  assert.equal((await signup.POST(send('POST', { username: 'OWNER1', displayName: 'Dup', email: 'other@example.com', password: 'a-long-test-password' }, {}, '9.9.9.9'))).status, 409)
  const m = await (await me.GET(req('/x', { headers: owner.h }))).json()
  assert.equal(m.user.username, 'owner1')
  const h = (await sql`select pass_hash from accounts.users where username = 'owner1'`)[0].pass_hash
  assert.match(h, /^scrypt\$/)
  assert.ok(!h.includes('a-long-test-password'))
  const temp = await newUser('temp1')
  assert.equal((await logout.POST(send('POST', {}, temp.h))).status, 200)
  assert.equal((await (await me.GET(req('/x', { headers: temp.h }))).json()).user, null)
})
test('accounts: wrong password, lockout after repeated failures, suspended accounts', async () => {
  assert.equal((await login.POST(send('POST', { username: 'fan1', password: 'wrong-password!' }, {}, '4.4.4.4'))).status, 401)
  assert.equal((await login.POST(send('POST', { username: 'fan1', password: 'a-long-test-password' }, {}, '4.4.4.5'))).status, 200)
  let last = 0
  for (let i = 0; i < 12; i++) last = (await login.POST(send('POST', { username: 'fan1', password: 'nope-nope-nope' }, {}, '3.3.3.3'))).status
  assert.equal(last, 429)
})
test('accounts: cross-site writes are blocked', async () => {
  const r = await likeR.POST(send('POST', {}, { ...owner.h, origin: 'https://evil.example', host: 'x' }), ctx('00000000-0000-0000-0000-000000000000'))
  assert.equal(r.status, 403)
})

// ---- channel ownership and upload ----------------------------------------------------------
const uploadBody = { artistId: A.id, title: 'Studio Session One', description: 'A test clip.', contentType: 'video/mp4', size: 0 }
let videoId = ''
test('upload: only a channel owner can upload; type and size are checked', async () => {
  const size = readFileSync(clip).length
  uploadBody.size = size
  assert.equal((await studioVideos.POST(send('POST', uploadBody, owner.h))).status, 403) // no channel yet
  assert.equal((await studioVideos.POST(send('POST', uploadBody))).status, 401)
  assert.equal((await adminChannel.PUT(send('PUT', { username: 'owner1' }, AUTH), ctx(A.id))).status, 200)
  assert.equal((await adminChannel.PUT(send('PUT', { username: 'owner1' }), ctx(A.id))).status, 401)
  assert.equal((await studioVideos.POST(send('POST', uploadBody, stranger.h))).status, 403)
  assert.equal((await studioVideos.POST(send('POST', { ...uploadBody, contentType: 'application/pdf' }, owner.h))).status, 400)
  assert.equal((await studioVideos.POST(send('POST', { ...uploadBody, size: 60 * 1024 * 1024 }, owner.h))).status, 413)
  const r = await studioVideos.POST(send('POST', uploadBody, owner.h))
  assert.equal(r.status, 201)
  const j = await r.json()
  videoId = j.id
  assert.equal(j.upload.method, 'PUT')
  assert.match(j.upload.url, /^\/api\/dev-upload\/sources\//)
})
test('upload: cannot complete before the file arrives; then upload, complete, and the queue picks it up', async () => {
  assert.equal((await complete.POST(send('POST', {}, owner.h), ctx(videoId))).status, 422)
  const key = (await sql`select source_key from media.videos where id = ${videoId}`)[0].source_key
  assert.equal((await devUpload.PUT(req('/x', { method: 'PUT', body: 'x' }), { params: Promise.resolve({ key: ['videos', 'x'] }) })).status, 403)
  const put = await devUpload.PUT(new Request('http://x/x', { method: 'PUT', body: readFileSync(clip) }), { params: Promise.resolve({ key: key.split('/') }) })
  assert.equal(put.status, 200)
  assert.equal((await complete.POST(send('POST', {}, stranger.h), ctx(videoId))).status, 403)
  assert.equal((await complete.POST(send('POST', {}, owner.h), ctx(videoId))).status, 200)
  assert.equal((await complete.POST(send('POST', {}, owner.h), ctx(videoId))).status, 409)
})
test('worker: real ffmpeg makes an adaptive ladder, a thumbnail and a master playlist', async () => {
  const r = await processOne(sql, storage)
  assert.deepEqual(r, { id: videoId, state: 'ready' })
  const v = (await sql`select * from media.videos where id = ${videoId}`)[0]
  assert.equal(v.processing_state, 'ready')
  assert.ok(Number(v.duration_seconds) > 5 && Number(v.duration_seconds) < 7)
  assert.deepEqual(v.renditions.map((x: any) => x.name), ['720p', '480p', '360p', '240p']) // never upscaled past 720
  const master = readFileSync(storage.path(v.hls_key), 'utf8')
  assert.match(master, /#EXTM3U/)
  assert.equal((master.match(/#EXT-X-STREAM-INF/g) || []).length, 4)
  for (let i = 0; i < 4; i++) {
    const pl = readFileSync(storage.path(`videos/${videoId}/hls/v${i}/index.m3u8`), 'utf8')
    assert.match(pl, /#EXT-X-ENDLIST/)
    assert.ok(readdirSync(storage.path(`videos/${videoId}/hls/v${i}`)).some((f) => f.endsWith('.ts')))
  }
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', storage.path(`videos/${videoId}/hls/v0/seg_0000.ts`)]).toString())
  assert.equal(probe.streams.find((s: any) => s.codec_type === 'video').height, 720)
  assert.ok(probe.streams.some((s: any) => s.codec_type === 'audio'))
  assert.ok(existsSync(storage.path(v.thumb_key)))
  assert.equal(await processOne(sql, storage), null)
})
test('worker: a file that is not a video fails cleanly with a readable reason', async () => {
  const r = await studioVideos.POST(send('POST', { ...uploadBody, title: 'Not a video', size: 20 }, owner.h))
  const j = await r.json()
  const key = (await sql`select source_key from media.videos where id = ${j.id}`)[0].source_key
  await devUpload.PUT(new Request('http://x/x', { method: 'PUT', body: 'this is not a video file' }), { params: Promise.resolve({ key: key.split('/') }) })
  await complete.POST(send('POST', {}, owner.h), ctx(j.id))
  assert.deepEqual(await processOne(sql, storage), { id: j.id, state: 'failed' })
  const v = (await sql`select processing_state, processing_error from media.videos where id = ${j.id}`)[0]
  assert.equal(v.processing_state, 'failed')
  assert.match(v.processing_error, /could not be read|No video stream/)
})

// ---- publishing and rights -----------------------------------------------------------------
test('publish: needs the rights confirmation; untrusted channels wait for an editor', async () => {
  assert.equal((await publish.POST(send('POST', {}, owner.h), ctx(videoId))).status, 400)
  assert.equal((await publish.POST(send('POST', { ownsRights: true }, stranger.h), ctx(videoId))).status, 403)
  const r = await (await publish.POST(send('POST', { ownsRights: true }, owner.h), ctx(videoId))).json()
  assert.equal(r.status, 'pending_review')
  assert.equal((await (await videos.GET(req('/api/videos'))).json()).videos.length, 0)
  assert.equal((await videoOne.GET(req('/x'), ctx(videoId))).status, 404) // not public
  assert.equal((await videoOne.GET(req('/x', { headers: owner.h }), ctx(videoId))).status, 200) // owner sees their own
  const q = await (await adminQueue.GET(req('/x', { headers: AUTH }))).json()
  assert.equal(q.queue[0].id, videoId)
})
test('publish: an editor clears rights and records consent, then it goes public; the database refuses shortcuts', async () => {
  await assert.rejects(() => sql`update media.videos set status = 'published', published_at = now() where id = ${videoId}`, /rights are not cleared/)
  await adminVideoRights.POST(send('POST', { rights: 'cleared' }, AUTH), ctx(videoId))
  await assert.rejects(() => sql`update media.videos set status = 'published', published_at = now() where id = ${videoId}`, /no active video-hosting consent/)
  await adminConsents.POST(send('POST', { artistId: A.id, scope: 'video-hosting', grantedBy: 'Artist Owner', grantedOn: '2026-11-01', evidence: 'signed licence a-001' }, AUTH))
  assert.equal((await adminVideoPublish.POST(send('POST', { published: true }, AUTH), ctx(videoId))).status, 200)
  const list = await (await videos.GET(req('/api/videos'))).json()
  assert.equal(list.videos.length, 1)
  assert.equal(list.videos[0].native, true)
  assert.match(list.videos[0].thumbnail, /^\/api\/dev-media\/videos\//)
  const v = await (await videoOne.GET(req('/x'), ctx(videoId))).json()
  assert.equal(v.playback.type, 'hls')
  assert.match(v.playback.url, /master\.m3u8$/)
})
test('playback files are served with range support; sources are never public', async () => {
  const v = await (await videoOne.GET(req('/x'), ctx(videoId))).json()
  const key = v.playback.url.replace('/api/dev-media/', '').split('/')
  const full = await devMedia.GET(req('/x'), { params: Promise.resolve({ key }) })
  assert.equal(full.status, 200)
  assert.match(full.headers.get('content-type')!, /mpegurl/)
  const part = await devMedia.GET(req('/x', { headers: { range: 'bytes=0-9' } }), { params: Promise.resolve({ key: ['videos', videoId, 'hls', 'v0', 'seg_0000.ts'] }) })
  assert.equal(part.status, 206)
  assert.equal((await part.arrayBuffer()).byteLength, 10)
  const src = (await sql`select source_key from media.videos where id = ${videoId}`)[0].source_key
  assert.equal((await devMedia.GET(req('/x'), { params: Promise.resolve({ key: src.split('/') }) })).status, 403)
  assert.equal((await devMedia.GET(req('/x'), { params: Promise.resolve({ key: ['..', 'etc', 'passwd'] }) })).status, 400)
})

// ---- engagement ----------------------------------------------------------------------------
test('views count once per viewer per 30 minutes', async () => {
  assert.equal((await (await viewR.POST(send('POST', {}, {}, '7.7.7.7'), ctx(videoId))).json()).counted, true)
  assert.equal((await (await viewR.POST(send('POST', {}, {}, '7.7.7.7'), ctx(videoId))).json()).counted, false)
  assert.equal((await (await viewR.POST(send('POST', {}, fan.h, '7.7.7.8'), ctx(videoId))).json()).counted, true)
  assert.equal((await sql`select view_count from media.videos where id = ${videoId}`)[0].view_count, '2')
})
test('likes are one per person and reversible', async () => {
  assert.equal((await likeR.POST(send('POST', {}), ctx(videoId))).status, 401)
  assert.equal((await (await likeR.POST(send('POST', {}, fan.h), ctx(videoId))).json()).likes, 1)
  assert.equal((await (await likeR.POST(send('POST', {}, fan.h), ctx(videoId))).json()).likes, 1)
  assert.equal((await (await likeR.DELETE(send('DELETE', undefined, fan.h), ctx(videoId))).json()).likes, 0)
})
let commentId = 0
test('comments: threaded, rate limited, owner can hide, counts stay honest', async () => {
  assert.equal((await commentsR.POST(send('POST', { body: 'hi' }), ctx(videoId))).status, 401)
  const c = await (await commentsR.POST(send('POST', { body: 'First!' }, fan.h), ctx(videoId))).json()
  commentId = c.id
  const rep = await commentsR.POST(send('POST', { body: 'Welcome', parentId: commentId }, owner.h), ctx(videoId))
  const repId = (await rep.json()).id
  assert.equal((await commentsR.POST(send('POST', { body: 'nested', parentId: repId }, fan.h), ctx(videoId))).status, 422)
  const list = await (await commentsR.GET(req('/x'), ctx(videoId))).json()
  assert.equal(list.comments[0].replies.length, 1)
  assert.equal((await sql`select comment_count from media.videos where id = ${videoId}`)[0].comment_count, 2)
  assert.equal((await hideComment.POST(send('POST', {}, stranger.h), ctx(String(commentId)))).status, 403)
  assert.equal((await hideComment.POST(send('POST', {}, owner.h), ctx(String(commentId)))).status, 200)
  assert.equal((await commentsR.GET(req('/x'), ctx(videoId)).then((r) => r.json())).comments.length, 0)
  assert.equal((await sql`select comment_count from media.videos where id = ${videoId}`)[0].comment_count, 1)
  let last = 201
  for (let i = 0; i < 7; i++) last = (await commentsR.POST(send('POST', { body: 'spam ' + i }, fan.h), ctx(videoId))).status
  assert.equal(last, 429)
})
test('subscriptions, feed, playlists, progress', async () => {
  assert.equal((await subscribeR.POST(send('POST', {}, fan.h), ctx(B.id))).status, 404) // channel not opened
  const s = await (await subscribeR.POST(send('POST', {}, fan.h), ctx(A.id))).json()
  assert.equal(s.subscribers, 1)
  assert.equal((await (await feedR.GET(req('/x', { headers: fan.h }))).json()).videos.length, 1)
  const ch = await (await channelR.GET(req('/x', { headers: fan.h }), ctx(A.id))).json()
  assert.equal(ch.subscribed, true); assert.equal(ch.videos, 1); assert.equal(ch.name, A.name)
  assert.equal(typeof ch.needsVerification, 'boolean')
  const pl = await (await playlistsR.POST(send('POST', { title: 'Favourites' }, fan.h))).json()
  assert.equal((await playlistR.POST(send('POST', { videoId }, fan.h), ctx(pl.id))).status, 201)
  assert.equal((await playlistR.POST(send('POST', { videoId }, stranger.h), ctx(pl.id))).status, 404)
  assert.equal((await (await playlistR.GET(req('/x'), ctx(pl.id))).json()).items.length, 1)
  assert.equal((await progressR.POST(send('POST', { seconds: 3.5, delta: 3 }, fan.h), ctx(videoId))).status, 200)
  assert.equal((await videoOne.GET(req('/x', { headers: fan.h }), ctx(videoId)).then((r) => r.json())).progress, 3.5)
})
test('visibility: private is owner-only, unlisted works by link but is not listed', async () => {
  await studioVideo.PATCH(send('PATCH', { visibility: 'unlisted' }, owner.h), ctx(videoId))
  assert.equal((await (await videos.GET(req('/api/videos'))).json()).videos.length, 0)
  assert.equal((await videoOne.GET(req('/x'), ctx(videoId))).status, 200)
  await studioVideo.PATCH(send('PATCH', { visibility: 'private' }, owner.h), ctx(videoId))
  assert.equal((await videoOne.GET(req('/x'), ctx(videoId))).status, 404)
  await studioVideo.PATCH(send('PATCH', { visibility: 'public' }, owner.h), ctx(videoId))
  assert.equal((await studioVideo.PATCH(send('PATCH', { title: 'Hijack' }, stranger.h), ctx(videoId))).status, 403)
})
test('search and related', async () => {
  const hit = await (await videos.GET(req('/api/videos?q=studio%20sess'))).json()
  assert.equal(hit.videos.length, 1)
  assert.equal((await (await videos.GET(req('/api/videos?q=nonexistentword'))).json()).videos.length, 0)
  assert.equal((await (await videos.GET(req('/api/videos?sort=trending'))).json()).videos.length, 1)
  assert.ok(Array.isArray((await (await related.GET(req('/x'), ctx(videoId))).json()).videos))
})
test('captions: must be WebVTT; shown on the video', async () => {
  assert.equal((await captions.POST(send('POST', { lang: 'fr', label: 'Français', vtt: 'not vtt' }, owner.h), ctx(videoId))).status, 422)
  assert.equal((await captions.POST(send('POST', { lang: 'fr', label: 'Français', vtt: 'WEBVTT\n\n00:00.000 --> 00:02.000\nBonjour\n' }, owner.h), ctx(videoId))).status, 201)
  const v = await (await videoOne.GET(req('/x'), ctx(videoId))).json()
  assert.equal(v.captions[0].lang, 'fr')
  assert.match(v.captions[0].url, /captions\/.+\/fr\.vtt$/)
})

// ---- trusted channels, analytics, moderation ------------------------------------------------
test('analytics: owner only, zero-filled days, real counts', async () => {
  assert.equal((await analytics.GET(req('/x', { headers: stranger.h }), ctx(A.id))).status, 403)
  const a = await (await analytics.GET(req('/x?days=28', { headers: owner.h }), ctx(A.id))).json()
  assert.equal(a.daily.length, 28)
  assert.equal(a.totals.views, 2)
  assert.equal(a.totals.subscribers, 1)
  assert.equal(a.daily.reduce((n: number, d: any) => n + d.views, 0), 2)
  assert.ok(a.totals.watchHours >= 0)
})
test('reports and moderation: report, resolve, ban removes sessions, admin can hide comments and remove videos', async () => {
  assert.equal((await reportsR.POST(send('POST', { targetType: 'video', targetId: videoId, reason: 'copyright', detail: 'Test report' }, {}, '2.2.2.2'))).status, 201)
  assert.equal((await reportsR.POST(send('POST', { targetType: 'video', targetId: videoId, reason: 'bogus' }))).status, 400)
  const list = await (await adminReports.GET(req('/x', { headers: AUTH }))).json()
  assert.equal(list.reports.length, 1)
  assert.equal((await adminReport.PATCH(send('PATCH', { status: 'dismissed', note: 'Checked, fine.' }, AUTH), ctx(String(list.reports[0].id)))).status, 200)
  assert.equal((await adminReports.GET(req('/x', { headers: AUTH }))).status, 200)
  const visible = async () => (await (await commentsR.GET(req('/x'), ctx(videoId))).json()).comments.length
  await sql`update media.comments set status = 'hidden'` // clear earlier fixture comments
  await sql`update media.videos set comment_count = 0 where id = ${videoId}`
  const c = await (await commentsR.POST(send('POST', { body: 'bad comment' }, stranger.h), ctx(videoId))).json()
  assert.equal(await visible(), 1)
  await adminComment.PATCH(send('PATCH', { status: 'removed' }, AUTH), ctx(String(c.id)))
  assert.equal(await visible(), 0)
  assert.equal((await sql`select comment_count from media.videos where id = ${videoId}`)[0].comment_count, 0)
  await adminUser.PATCH(send('PATCH', { banned: true }, AUTH), ctx('stranger1'))
  assert.equal((await (await me.GET(req('/x', { headers: stranger.h }))).json()).user, null)
  assert.equal((await login.POST(send('POST', { username: 'stranger1', password: 'a-long-test-password' }, {}, '6.6.6.6'))).status, 403)
})
test('a trusted channel publishes at once, and its consent is recorded with evidence', async () => {
  const u = await newUser('owner2')
  await adminChannel.PUT(send('PUT', { username: 'owner2', trusted: true }, AUTH), ctx(B.id))
  const size = readFileSync(clip).length
  const j = await (await studioVideos.POST(send('POST', { artistId: B.id, title: 'Trusted Upload', contentType: 'video/mp4', size }, u.h))).json()
  const key = (await sql`select source_key from media.videos where id = ${j.id}`)[0].source_key
  await devUpload.PUT(new Request('http://x/x', { method: 'PUT', body: readFileSync(clip) }), { params: Promise.resolve({ key: key.split('/') }) })
  await complete.POST(send('POST', {}, u.h), ctx(j.id))
  assert.equal((await publish.POST(send('POST', { ownsRights: true }, u.h), ctx(j.id))).status, 409) // still processing
  await processOne(sql, storage)
  const r = await (await publish.POST(send('POST', { ownsRights: true }, u.h), ctx(j.id))).json()
  assert.equal(r.status, 'published')
  const consent = (await sql`select evidence from data.data_consents where artist_id = ${B.id} and scope = 'video-hosting'`)[0]
  assert.match(consent.evidence, /Channel owner attestation by account #/)
  assert.equal((await (await videos.GET(req('/api/videos'))).json()).videos.length, 2)
})
test('removing a video deletes its files and hides it; a removed video cannot be re-published', async () => {
  assert.equal((await adminRemove.POST(send('POST', {}, AUTH), ctx(videoId))).status, 200)
  assert.equal((await videoOne.GET(req('/x'), ctx(videoId))).status, 404)
  assert.ok(!existsSync(storage.path(`videos/${videoId}`)))
  await assert.rejects(() => sql`update media.videos set status = 'published' where id = ${videoId}`, /not ready or has been removed/)
})

// ---- live ----------------------------------------------------------------------------------
let live: { id: string; key: string; path: string }
const hook = (body: object, secret = process.env.LIVE_AUTH_SECRET) => liveAuth.POST(send('POST', body, {}, undefined) && new Request(`http://x/api/live/auth?secret=${secret}`, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }))
test('live: owner creates an event with a one-time stream key; only the hash is stored', async () => {
  const u = (await sql`select id from accounts.users where username = 'owner2'`)[0]
  const login2 = await login.POST(send('POST', { username: 'owner2', password: 'a-long-test-password' }, {}, '5.5.5.5'))
  const h = { cookie: cookieOf(login2) }
  const r = await studioLive.POST(send('POST', { artistId: B.id, title: 'Live in the Studio', startsAt: new Date(Date.now() + 3600_000).toISOString() }, h))
  assert.equal(r.status, 201)
  const j = await r.json()
  assert.match(j.ingest.url, /^rtmp:\/\/.+\/live\/[a-f0-9]{20}\?key=[a-f0-9]{48}$/)
  const row = (await sql`select path_name, stream_key_hash from media.live_events where id = ${j.id}`)[0]
  assert.ok(!JSON.stringify(row).includes(j.ingest.key))
  live = { id: j.id, key: j.ingest.key, path: row.path_name }
  void u
  ;(live as any).h = h
})
test('live: ingest auth checks the shared secret, key, rights, consent and state', async () => {
  const h = (live as any).h
  const pub = { action: 'publish', path: `live/${live.path}`, query: `key=${live.key}`, ip: '1.2.3.4', protocol: 'rtmp' }
  assert.equal((await hook(pub, 'wrong')).status, 401)
  assert.equal((await hook({ ...pub, query: 'key=bad' })).status, 401)
  assert.equal((await hook(pub)).status, 401) // rights not cleared yet
  assert.equal((await hook({ action: 'read', path: `live/${live.path}` })).status, 401) // not public yet
  assert.equal((await studioLiveState.POST(send('POST', { state: 'live' }, h), ctx(live.id))).status, 409) // cannot go live unpublished
  assert.equal((await studioLivePublish.POST(send('POST', { ownsRights: true }, h), ctx(live.id))).status, 200)
  assert.equal((await hook(pub)).status, 200)
  assert.equal((await hook({ action: 'read', path: `live/${live.path}` })).status, 200)
  assert.equal((await hook({ ...pub, path: 'live/doesnotexist1234' })).status, 401)
  assert.equal((await studioLiveState.POST(send('POST', { state: 'live' }, h), ctx(live.id))).status, 200)
  const page = await (await liveOne.GET(req('/x'), ctx(live.id))).json()
  assert.equal(page.hlsUrl, `https://live.example.test/live/${live.path}/index.m3u8`)
})
test('live: chat needs an account, is rate limited, and closes when the event ends', async () => {
  const h = (live as any).h
  assert.equal((await liveChat.POST(send('POST', { body: 'hello' }), ctx(live.id))).status, 401)
  assert.equal((await liveChat.POST(send('POST', { body: 'hello' }, fan.h), ctx(live.id))).status, 201)
  const msgs = await (await liveChat.GET(req('/x'), ctx(live.id))).json()
  assert.equal(msgs.messages[0].body, 'hello')
  assert.equal((await (await liveChat.GET(req('/x?after=' + msgs.messages[0].id), ctx(live.id))).json()).messages.length, 0)
  let last = 201
  for (let i = 0; i < 6; i++) last = (await liveChat.POST(send('POST', { body: 'm' + i }, fan.h), ctx(live.id))).status
  assert.equal(last, 429)
  await studioLiveState.POST(send('POST', { state: 'ended' }, h), ctx(live.id))
  assert.equal((await hook({ action: 'publish', path: `live/${live.path}`, query: `key=${live.key}` })).status, 401)
  assert.equal((await liveChat.POST(send('POST', { body: 'late' }, fan.h), ctx(live.id))).status, 404)
})
