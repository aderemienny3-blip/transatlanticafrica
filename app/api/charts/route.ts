import { json, handle } from "@/server/http"
import { db } from "@/server/db"
import { latestPublishedChart, listPublishedPeriods } from "@/server/services/charts"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async () => {
  const sql = db()
  const [latest, periods] = await Promise.all([latestPublishedChart(sql), listPublishedPeriods(sql)])
  return json({ periods, latest }, 200, { "cache-control": "public, s-maxage=60, stale-while-revalidate=600" })
})
