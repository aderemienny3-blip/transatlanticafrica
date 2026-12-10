// Magazine issue tests on a real Postgres and real files on disk. Fixture text is for the throwaway test database only.
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import postgres from 'postgres'
import { setDb } from '@/server/db'
import { LocalStorage, setStorage } from '@/server/storage'
import { archiveArtists } from '@/server/services/artists'
import * as issuesAdmin from '@/app/api/admin/issues/route'
import * as issueAdmin from '@/app/api/admin/issues/[id]/route'
import * as uploadR from '@/app/api/admin/issues/[id]/upload/route'
import * as completeR from '@/app/api/admin/issues/[id]/complete/route'
import * as contentsR from '@/app/api/admin/issues/[id]/contents/route'
import * as publishR from '@/app/api/admin/issues/[id]/publish/route'
import * as retractR from '@/app/api/admin/issues/[id]/retract/route'
import * as issuesPub from '@/app/api/issues/route'
import * as issuePub from '@/app/api/issues/[slug]/route'
import * as articlesAdmin from '@/app/api/admin/articles/route'
import * as articleAdmin from '@/app/api/admin/articles/[id]/route'
import * as articleReview from '@/app/api/admin/articles/[id]/review/route'
import * as articlePublish from '@/app/api/admin/articles/[id]/publish/route'

const url = process.env.TEST_DATABASE_URL
if (!url) throw new Error('Set TEST_DATABASE_URL (a throwaway database; it will be wiped)')
process.env.DATABASE_URL = url
process.env.ADMIN_TOKEN = 'test-admin-token-0123456789abcdef'
const AUTH = { authorization: 'Bearer ' + process.env.ADMIN_TOKEN }

let sql: postgres.Sql
let dir: string
let storage: LocalStorage
before(async () => {
  sql = postgres(url, { max: 2, prepare: false, onnotice: () => {} })
  await sql.unsafe('drop schema if exists editorial cascade; drop schema if exists data cascade; drop schema if exists finance cascade; drop schema if exists media cascade; drop schema if exists accounts cascade; drop table if exists public.schema_migrations')
  execFileSync(process.execPath, ['db/migrate.mjs'], { env: process.env, stdio: 'pipe' })
  setDb(sql)
  dir = mkdtempSync(join(tmpdir(), 'issues-test-'))
  storage = new LocalStorage(dir)
  setStorage(storage)
})
after(async () => { setDb(null); setStorage(null); await sql.end(); rmSync(dir, { recursive: true, force: true }) })

const send = (method: string, body: unknown, headers: Record<string, string> = AUTH) =>
  new Request('http://x/x', { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json', 'x-forwarded-for': '1.1.1.1', ...headers } })
const POST = (b: unknown, h?: Record<string, string>) => send('POST', b, h)
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })
const pdfBytes = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(2048, 7), Buffer.from('\n%%EOF')])
const sha = createHash('sha256').update(pdfBytes).digest('hex')

let issueId = ''
let articleId = ''

test('issues: admin only; a draft cannot be published without a PDF', async () => {
  assert.equal((await issuesAdmin.POST(POST({ title: 'Issue One' }, {}))).status, 401)
  const c = await issuesAdmin.POST(POST({ title: 'Issue One', issueNumber: 1, issueDate: '2026-12-01', dek: 'The first issue.' }))
  assert.equal(c.status, 201)
  issueId = (await c.json()).id
  assert.equal((await issuesAdmin.POST(POST({ title: 'Issue One Again', issueNumber: 1 }))).status, 409) // issue numbers are unique
  assert.equal((await publishR.POST(POST({ attestedBy: 'Editor One' }), ctx(issueId))).status, 422)
})

test('issues: upload flow checks the file really is a PDF and records its fingerprint', async () => {
  const bad = await uploadR.POST(POST({ kind: 'pdf', size: 10 * 1024 ** 3 }), ctx(issueId))
  assert.equal(bad.status, 413)
  const r = await uploadR.POST(POST({ kind: 'pdf', size: pdfBytes.length }), ctx(issueId))
  assert.equal(r.status, 200)
  const { key, upload } = await r.json()
  assert.equal(key, `issues/${issueId}/issue.pdf`)
  assert.equal(upload.method, 'PUT')
  // nothing uploaded yet
  assert.equal((await completeR.POST(POST({ kind: 'pdf' }), ctx(issueId))).status, 409)
  // an image pretending to be a PDF is refused
  await storage.putObject(key, Buffer.from('GIF89a not a pdf at all'))
  assert.equal((await completeR.POST(POST({ kind: 'pdf' }), ctx(issueId))).status, 422)
  // the real thing
  await storage.putObject(key, pdfBytes)
  const done = await completeR.POST(POST({ kind: 'pdf' }), ctx(issueId))
  assert.equal(done.status, 200)
  const body = await done.json()
  assert.equal(body.sha256, sha)
  assert.equal(body.bytes, pdfBytes.length)
})

test('issues: cover must be a JPEG', async () => {
  await uploadR.POST(POST({ kind: 'cover', size: 100 }), ctx(issueId))
  const key = `issues/${issueId}/cover.jpg`
  await storage.putObject(key, Buffer.from('not a jpeg'))
  assert.equal((await completeR.POST(POST({ kind: 'cover' }), ctx(issueId))).status, 422)
  await storage.putObject(key, Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)]))
  assert.equal((await completeR.POST(POST({ kind: 'cover' }), ctx(issueId))).status, 200)
})

test('issues: contents accept only published articles', async () => {
  const artist = archiveArtists()[0]
  const c = await articlesAdmin.POST(POST({ title: 'Issue Feature', author: 'Writer One', bodyMd: 'A real article body goes here. '.repeat(5), artistIds: [artist.id] }))
  articleId = (await c.json()).id
  assert.equal((await contentsR.POST(POST({ articleIds: [articleId] }), ctx(issueId))).status, 422) // still a draft
  await articleAdmin.PATCH(send('PATCH', { sourceUrls: ['https://example.com/report'] }), ctx(articleId))
  await articleReview.POST(POST({}), ctx(articleId))
  assert.equal((await articlePublish.POST(POST({ reviewer: 'Editor Two' }), ctx(articleId))).status, 200)
  assert.equal((await contentsR.POST(POST({ articleIds: [articleId, articleId] }), ctx(issueId))).status, 422)
  assert.equal((await contentsR.POST(POST({ articleIds: [articleId] }), ctx(issueId))).status, 200)
})

test('issues: publishing needs the photo-rights attestation, then the issue is public', async () => {
  assert.equal((await publishR.POST(POST({}), ctx(issueId))).status, 400)
  assert.equal((await issuesPub.GET()).status, 200)
  assert.equal((await (await issuesPub.GET()).json()).issues.length, 0)
  assert.equal((await issuePub.GET(send('GET', undefined), { params: Promise.resolve({ slug: 'issue-one' }) })).status, 404) // draft is private
  const p = await publishR.POST(POST({ attestedBy: 'Editor One', note: 'All photographers credited and cleared.' }), ctx(issueId))
  assert.equal(p.status, 200)
  assert.equal((await p.json()).sha256, sha)
  const list = await (await issuesPub.GET()).json()
  assert.equal(list.issues.length, 1)
  assert.ok(list.issues[0].coverUrl)
  const one = await (await issuePub.GET(send('GET', undefined), { params: Promise.resolve({ slug: 'issue-one' }) })).json()
  assert.equal(one.pdfSha256, sha)
  assert.equal(one.rights.attestedBy, 'Editor One')
  assert.equal(one.articles.length, 1)
  assert.equal(one.articles[0].slug, 'issue-feature')
  assert.ok(one.pdfUrl.endsWith('/issue.pdf'))
})

test('issues: a published issue is permanent, in the API and in the database', async () => {
  assert.equal((await uploadR.POST(POST({ kind: 'pdf', size: 100 }), ctx(issueId))).status, 409)
  assert.equal((await issueAdmin.PATCH(send('PATCH', { title: 'Sneaky Change' }), ctx(issueId))).status, 409)
  assert.equal((await contentsR.POST(POST({ articleIds: [] }), ctx(issueId))).status, 409)
  await assert.rejects(() => sql`update editorial.issues set pdf_sha256 = repeat('a', 64) where id = ${issueId}`, /permanent/)
  await assert.rejects(() => sql`update editorial.issues set status = 'draft' where id = ${issueId}`, /back to draft/)
  await assert.rejects(() => sql`delete from editorial.issues where id = ${issueId}`, /cannot be deleted/)
  await assert.rejects(() => sql`delete from editorial.issue_articles where issue_id = ${issueId}`, /fixed/)
})

test('issues: the database refuses a published issue with no rights attestation', async () => {
  await assert.rejects(
    () => sql`insert into editorial.issues (slug, title, status, issue_date, published_at, pdf_key, pdf_bytes, pdf_sha256) values ('no-rights', 'No Rights', 'published', '2026-12-02', now(), 'k', 1, ${sha})`,
    /issue_published_needs_rights/)
})

test('issues: retracting hides it and writes a permanent public correction', async () => {
  assert.equal((await retractR.POST(POST({ reason: 'short' }), ctx(issueId))).status, 400)
  assert.equal((await retractR.POST(POST({ reason: 'A photograph was published without permission.' }), ctx(issueId))).status, 200)
  assert.equal((await issuePub.GET(send('GET', undefined), { params: Promise.resolve({ slug: 'issue-one' }) })).status, 404)
  assert.equal((await (await issuesPub.GET()).json()).issues.length, 0)
  const [c] = await sql`select target_ref from editorial.corrections where target_ref = 'issue:issue-one'`
  assert.ok(c)
  assert.equal((await retractR.POST(POST({ reason: 'Trying to retract twice.' }), ctx(issueId))).status, 409)
  await assert.rejects(() => sql`update editorial.issues set status = 'published' where id = ${issueId}`, /stays retracted/)
})
