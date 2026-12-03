import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { listCorrections } from "@/server/services/corrections"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async () => json({ corrections: await listCorrections(db()) }, 200, { "cache-control": "public, s-maxage=60" }))
