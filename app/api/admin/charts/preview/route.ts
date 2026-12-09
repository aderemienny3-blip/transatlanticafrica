import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireAdmin } from "@/server/auth"
import { previewChart } from "@/server/services/charts"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const POST = handle(async (req: Request) => {
  requireAdmin(req)
  const { period } = (await readJson(req, 1_000)) as { period?: string }
  return json(await previewChart(db(), String(period ?? "")))
})
