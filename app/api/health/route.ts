import { json, handle } from "@/server/http"
import { db } from "@/server/db"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async () => {
  try { await db()`select 1`; return json({ ok: true, database: "up" }) }
  catch { return json({ ok: false, database: "down" }, 503) }
})
