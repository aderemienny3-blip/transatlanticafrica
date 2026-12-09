import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { listPublicLive } from "@/server/services/media"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async () => json({ events: await listPublicLive(db()) }, 200, { "cache-control": "public, s-maxage=15" }))
