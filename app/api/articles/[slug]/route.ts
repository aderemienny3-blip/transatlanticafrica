import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { getPublished } from "@/server/services/articles"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async (_req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const { slug } = await ctx.params
  return json(await getPublished(db(), slug), 200, { "cache-control": "public, s-maxage=60, stale-while-revalidate=600" })
})
