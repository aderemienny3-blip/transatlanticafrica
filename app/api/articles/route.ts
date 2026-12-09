import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { listPublished } from "@/server/services/articles"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async () => json({ articles: await listPublished(db()) }, 200, { "cache-control": "public, s-maxage=60, stale-while-revalidate=600" }))
