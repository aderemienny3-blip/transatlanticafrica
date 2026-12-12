import { json, handle } from "@/server/http"
import { db } from "@/server/db"
import { getRelease } from "@/server/services/music"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async (_req: Request, ctx: { params: Promise<{ id: string }> }) =>
  json(await getRelease(db(), (await ctx.params).id), 200, { "cache-control": "public, s-maxage=60, stale-while-revalidate=600" }))
