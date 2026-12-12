import { z } from "zod"
import { json, handle } from "@/server/http"
import { db } from "@/server/db"
import { searchArchiveFull } from "@/server/services/archive"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const Q = z.object({
  q: z.string().max(100).optional(), country: z.string().max(80).optional(), city: z.string().max(80).optional(), language: z.string().max(60).optional(),
  status: z.enum(["verified", "draft"]).optional(), type: z.enum(["all", "artists", "releases"]).optional(),
  kind: z.enum(["single", "ep", "album", "mixtape"]).optional(), year: z.coerce.number().int().min(1970).max(2100).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(), offset: z.coerce.number().int().min(0).optional(),
})
export const GET = handle(async (req: Request) => {
  const raw = Object.fromEntries([...new URL(req.url).searchParams].filter(([, v]) => v !== ""))
  const p = Q.parse(raw)
  let sql = null
  try { sql = db() } catch { sql = null }
  return json(await searchArchiveFull(sql, p), 200, { "cache-control": "public, s-maxage=60, stale-while-revalidate=600" })
})
