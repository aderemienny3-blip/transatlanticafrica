import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { authenticateClient, logUsage } from "@/server/services/apiclients"
import { checkPeriod, publishedChart } from "@/server/services/charts"
import { HttpError } from "@/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async (req: Request, ctx: { params: Promise<{ period: string }> }) => {
  const sql = db()
  const client = await authenticateClient(sql, req)
  const { period } = await ctx.params
  const chart = await publishedChart(sql, checkPeriod(period))
  await logUsage(sql, client.id, `/api/v1/charts/${period}`, chart ? 200 : 404)
  if (!chart) throw new HttpError(404, "No chart is published for that period")
  return json(chart)
})
