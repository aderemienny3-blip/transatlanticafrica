import { json, handle } from "@/server/http"
import { db } from "@/server/db"
import { listPublishedIssues } from "@/server/services/issues"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async () => json({ issues: await listPublishedIssues(db()) }, 200, { "cache-control": "public, s-maxage=60, stale-while-revalidate=600" }))
