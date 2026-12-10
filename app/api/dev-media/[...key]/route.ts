import { createReadStream, statSync, existsSync } from "node:fs"
import { Readable } from "node:stream"
import { extname } from "node:path"
import { LocalStorage, getStorage } from "@/server/storage"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const TYPES: Record<string, string> = { ".m3u8": "application/vnd.apple.mpegurl", ".ts": "video/mp2t", ".jpg": "image/jpeg", ".vtt": "text/vtt; charset=utf-8", ".pdf": "application/pdf" }

// Development only: serves files (with Range support) from local storage.
export async function GET(req: Request, ctx: { params: Promise<{ key: string[] }> }) {
  const s = getStorage()
  if (process.env.NODE_ENV === "production" || !(s instanceof LocalStorage)) return new Response("Not found", { status: 404 })
  const key = (await ctx.params).key.join("/")
  if (key.startsWith("sources/")) return new Response("Forbidden", { status: 403 })
  let p: string
  try { p = s.path(key) } catch { return new Response("Bad key", { status: 400 }) }
  if (!existsSync(p)) return new Response("Not found", { status: 404 })
  const size = statSync(p).size
  const type = TYPES[extname(p)] ?? "application/octet-stream"
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") || "")
  if (range) {
    const start = range[1] ? Number(range[1]) : 0
    const end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } })
    return new Response(Readable.toWeb(createReadStream(p, { start, end })) as any, { status: 206, headers: { "content-type": type, "content-range": `bytes ${start}-${end}/${size}`, "content-length": String(end - start + 1), "accept-ranges": "bytes" } })
  }
  return new Response(Readable.toWeb(createReadStream(p)) as any, { headers: { "content-type": type, "content-length": String(size), "accept-ranges": "bytes" } })
}
