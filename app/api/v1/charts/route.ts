import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { authenticateClient, logUsage } from "@/server/services/apiclients"
import { latestPublishedChart, listPublishedPeriods } from "@/server/services/charts"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Licensed API. Needs a key issued against a signed licence.
export const GET = handle(async (req: Request) => {
  const sql = db()
  const client = await authenticateClient(sql, req)
  const body = { periods: await listPublishedPeriods(sql), latest: await latestPublishedChart(sql), attribution: "Transatlantic Africa chart, methodology versioned in each result." }
  await logUsage(sql, client.id, "/api/v1/charts", 200)
  return json(body)
})
