import { json, handle } from "@/server/http"
import { db } from "@/server/db"
import { getPublishedIssue } from "@/server/services/issues"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async (_req: Request, ctx: { params: Promise<{ slug: string }> }) =>
  json(await getPublishedIssue(db(), (await ctx.params).slug), 200, { "cache-control": "public, s-maxage=60, stale-while-revalidate=600" }))
