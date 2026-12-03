import { spawn } from 'node:child_process'

export interface Probe { duration: number; width: number; height: number; hasAudio: boolean }
export interface Rung { name: string; height: number; videoKbps: number; audioKbps: number }

export const LADDER: Rung[] = [
  { name: '1080p', height: 1080, videoKbps: 5000, audioKbps: 160 },
  { name: '720p', height: 720, videoKbps: 2800, audioKbps: 128 },
  { name: '480p', height: 480, videoKbps: 1400, audioKbps: 96 },
  { name: '360p', height: 360, videoKbps: 800, audioKbps: 96 },
  { name: '240p', height: 240, videoKbps: 400, audioKbps: 64 },
]

function run(cmd: string, args: string[], timeoutMs: number): Promise<{ code: number; out: string; err: string }> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] }) // argument array, never a shell
    let out = '', err = ''
    const t = setTimeout(() => { p.kill('SIGKILL'); reject(new Error(`${cmd} timed out`)) }, timeoutMs)
    p.stdout.on('data', (d) => { out += d; if (out.length > 1e6) out = out.slice(-5e5) })
    p.stderr.on('data', (d) => { err += d; if (err.length > 1e6) err = err.slice(-5e5) })
    p.on('error', (e) => { clearTimeout(t); reject(new Error(`Could not start ${cmd}: ${e.message}. Is ffmpeg installed?`)) })
    p.on('close', (code) => { clearTimeout(t); resolve({ code: code ?? -1, out, err }) })
  })
}

export async function probe(file: string): Promise<Probe> {
  const r = await run('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file], 60_000)
  if (r.code !== 0) throw new Error('This file could not be read as a video')
  const j = JSON.parse(r.out)
  const v = (j.streams ?? []).find((s: any) => s.codec_type === 'video' && s.width && s.height)
  if (!v) throw new Error('No video stream found')
  const duration = Number(j.format?.duration ?? v.duration)
  if (!Number.isFinite(duration) || duration <= 0) throw new Error('Could not determine the video length')
  return { duration, width: v.width, height: v.height, hasAudio: (j.streams ?? []).some((s: any) => s.codec_type === 'audio') }
}

/** Rungs at or below the source height (never upscale). Always at least one. */
export function planLadder(sourceHeight: number): Rung[] {
  const rungs = LADDER.filter((r) => r.height <= sourceHeight + 8)
  return rungs.length ? rungs : [{ name: `${Math.max(2, sourceHeight - (sourceHeight % 2))}p`, height: Math.max(2, sourceHeight - (sourceHeight % 2)), videoKbps: 400, audioKbps: 64 }]
}

export function hlsArgs(input: string, outDir: string, p: Probe, rungs: Rung[]): string[] {
  const n = rungs.length
  const split = `[0:v]split=${n}${rungs.map((_, i) => `[s${i}]`).join('')}`
  const scales = rungs.map((r, i) => `[s${i}]scale=-2:${r.height}:flags=bicubic,format=yuv420p[v${i}]`).join(';')
  const args = ['-nostdin', '-y', '-i', input, '-filter_complex', `${split};${scales}`]
  rungs.forEach((r, i) => {
    args.push('-map', `[v${i}]`)
    args.push(`-c:v:${i}`, 'libx264', `-b:v:${i}`, `${r.videoKbps}k`, `-maxrate:v:${i}`, `${Math.round(r.videoKbps * 1.07)}k`, `-bufsize:v:${i}`, `${r.videoKbps * 2}k`)
    if (p.hasAudio) args.push('-map', '0:a:0', `-c:a:${i}`, 'aac', `-b:a:${i}`, `${r.audioKbps}k`, `-ac:${i}`, '2')
  })
  args.push('-preset', 'veryfast', '-profile:v', 'main', '-sc_threshold', '0', '-force_key_frames', 'expr:gte(t,n_forced*4)')
  args.push('-f', 'hls', '-hls_time', '4', '-hls_playlist_type', 'vod', '-hls_flags', 'independent_segments')
  args.push('-hls_segment_filename', `${outDir}/v%v/seg_%04d.ts`, '-master_pl_name', 'master.m3u8')
  args.push('-var_stream_map', rungs.map((_, i) => (p.hasAudio ? `v:${i},a:${i}` : `v:${i}`)).join(' '))
  args.push(`${outDir}/v%v/index.m3u8`)
  return args
}

export async function encodeHls(input: string, outDir: string, p: Probe, rungs: Rung[]) {
  const { mkdirSync } = await import('node:fs')
  rungs.forEach((_, i) => mkdirSync(`${outDir}/v${i}`, { recursive: true }))
  const r = await run('ffmpeg', hlsArgs(input, outDir, p, rungs), Number(process.env.FFMPEG_TIMEOUT_MS) || 3 * 3600_000)
  if (r.code !== 0) throw new Error('ffmpeg failed: ' + r.err.split('\n').slice(-6).join(' ').slice(0, 400))
}

export async function makeThumbnail(input: string, outFile: string, duration: number) {
  const at = Math.min(Math.max(duration * 0.1, 0), Math.max(duration - 0.5, 0))
  const r = await run('ffmpeg', ['-nostdin', '-y', '-ss', at.toFixed(2), '-i', input, '-frames:v', '1', '-vf', 'scale=640:-2', '-q:v', '3', outFile], 120_000)
  if (r.code !== 0) throw new Error('Could not make a thumbnail')
}
