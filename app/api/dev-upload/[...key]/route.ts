import { LocalStorage, getStorage } from "@/server/storage"
import { json, handle, HttpError } from "@/server/http"
import { maxUploadBytes } from "@/server/services/videos"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Development only: accepts the browser PUT that S3/R2 would receive in production.
export const PUT = handle(async (req: Request, ctx: { params: Promise<{ key: string[] }> }) => {
  const s = getStorage()
  if (process.env.NODE_ENV === "production" || !(s instanceof LocalStorage)) throw new HttpError(404, "Not found")
  const key = (await ctx.params).key.join("/")
  if (!key.startsWith("sources/") && !key.startsWith("issues/")) throw new HttpError(403, "Uploads only")
  const n = await s.writeStream(key, req.body, maxUploadBytes())
  return json({ ok: true, bytes: n })
})
