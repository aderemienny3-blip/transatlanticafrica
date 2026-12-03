import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { authorizeIngest } from "@/server/services/live"
import { timingSafeEqual, createHash } from "node:crypto"
import { HttpError } from "@/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// MediaMTX external-auth hook. Protect it with a shared secret: authHTTPAddress: http://app/api/live/auth?secret=...
export const POST = handle(async (req: Request) => {
  const want = createHash("sha256").update(process.env.LIVE_AUTH_SECRET || "").digest()
  const got = createHash("sha256").update(new URL(req.url).searchParams.get("secret") || "").digest()
  if (!process.env.LIVE_AUTH_SECRET || !timingSafeEqual(want, got)) throw new HttpError(401, "Unauthorized")
  await authorizeIngest(db(), await readJson(req, 5_000))
  return json({ ok: true })
})
