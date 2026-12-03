import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireAdmin } from "@/server/auth"
import { checkPeriod, publishChart } from "@/server/services/charts"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Permanent. A period can be published once per methodology version.
export const POST = handle(async (req: Request) => {
  requireAdmin(req)
  const { period } = (await readJson(req, 1_000)) as { period?: string }
  return json(await publishChart(db(), checkPeriod(String(period ?? ""))), 201)
})
