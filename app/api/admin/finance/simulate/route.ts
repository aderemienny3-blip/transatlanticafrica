import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireAdmin } from "@/server/auth"
import { simulate } from "@/server/services/finance-sim"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Simulation only. Never writes to the database and never creates an advance.
export const POST = handle(async (req: Request) => {
  requireAdmin(req)
  const body = (await readJson(req, 20_000)) as { scenario?: unknown; runs?: number; seed?: number; maxAdvance?: boolean; sensitivity?: boolean }
  return json(await simulate(db(), body.scenario, body))
})
