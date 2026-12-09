#!/usr/bin/env tsx
// Video worker. Takes queued uploads, makes an adaptive HLS ladder with ffmpeg, uploads it, marks the video ready.
//   pnpm worker            run forever (use on a small server or container)
//   pnpm worker -- --once  process the queue once and exit (cron, tests)
// Needs: DATABASE_URL, storage variables (see .env.example), ffmpeg and ffprobe on PATH.
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, extname } from 'node:path'
import { db } from '@/server/db'
import type { Sql } from '@/server/db'
import { getStorage } from '@/server/storage'
import type { Storage } from '@/server/storage'
import { claimNext, markFailed, markReady } from '@/server/services/transcode-queue'
import { encodeHls, makeThumbnail, planLadder, probe } from './ffmpeg'

const TYPES: Record<string, string> = { '.m3u8': 'application/vnd.apple.mpegurl', '.ts': 'video/mp2t', '.jpg': 'image/jpeg' }
const MAX_SECONDS = Number(process.env.MAX_VIDEO_SECONDS) || 4 * 3600

function files(dir: string, base = ''): string[] {
  return readdirSync(join(dir, base)).flatMap((n) => {
    const rel = base ? `${base}/${n}` : n
    return statSync(join(dir, rel)).isDirectory() ? files(dir, rel) : [rel]
  })
}

export async function processOne(sql: Sql, storage: Storage): Promise<{ id: string; state: 'ready' | 'failed' } | null> {
  const v = await claimNext(sql)
  if (!v) return null
  const work = mkdtempSync(join(tmpdir(), 'taw-video-'))
  try {
    const src = join(work, 'source' + extname(v.source_key))
    await storage.download(v.source_key, src)
    const p = await probe(src)
    if (p.duration > MAX_SECONDS) throw new Error(`Video is longer than ${Math.round(MAX_SECONDS / 3600)} hours`)
    const rungs = planLadder(p.height)
    const out = join(work, 'hls')
    await encodeHls(src, out, p, rungs)
    const thumb = join(work, 'thumb.jpg')
    await makeThumbnail(src, thumb, p.duration)
    for (const rel of files(out)) await storage.uploadFile(`videos/${v.id}/hls/${rel}`, join(out, rel), TYPES[extname(rel)] ?? 'application/octet-stream')
    await storage.uploadFile(`videos/${v.id}/thumb.jpg`, thumb, 'image/jpeg')
    await markReady(sql, v.id, {
      hlsKey: `videos/${v.id}/hls/master.m3u8`, thumbKey: `videos/${v.id}/thumb.jpg`, duration: Math.round(p.duration * 100) / 100,
      renditions: rungs.map((r, i) => ({ index: i, name: r.name, height: r.height, kbps: r.videoKbps + (p.hasAudio ? r.audioKbps : 0) })),
    })
    return { id: v.id, state: 'ready' }
  } catch (e: any) {
    await markFailed(sql, v.id, e?.message ?? 'Unknown error')
    console.error(`[worker] ${v.id} failed:`, e?.message)
    return { id: v.id, state: 'failed' }
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

async function main() {
  const once = process.argv.includes('--once')
  const sql = db(), storage = getStorage()
  let stop = false
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { stop = true })
  console.log(`[worker] started${once ? ' (once)' : ''}`)
  while (!stop) {
    const r = await processOne(sql, storage)
    if (r) console.log(`[worker] ${r.id} ${r.state}`)
    else if (once) break
    else await new Promise((res) => setTimeout(res, 5000))
  }
  await sql.end({ timeout: 5 })
}

if (process.argv[1] && /transcode\.(ts|js|mjs)$/.test(process.argv[1])) main().catch((e) => { console.error(e); process.exit(1) })
