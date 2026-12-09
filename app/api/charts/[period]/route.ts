import { json, handle, HttpError } from "@/server/http"
import { db } from "@/server/db"
import { checkPeriod, publishedChart } from "@/server/services/charts"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async (_req: Request, { params }: { params: Promise<{ period: string }> }) => {
  const { period } = await params
  const chart = await publishedChart(db(), checkPeriod(period))
  if (!chart) throw new HttpError(404, "No chart is published for that period")
  return json(chart, 200, { "cache-control": "public, s-maxage=3600, stale-while-revalidate=86400" })
})
