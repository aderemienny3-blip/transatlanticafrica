import { json, handle } from "@/server/http"
import { db } from "@/server/db"
import { trackByRef } from "@/server/services/music"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async (_req: Request, ctx: { params: Promise<{ ref: string }> }) =>
  json(await trackByRef(db(), (await ctx.params).ref), 200, { "cache-control": "no-store" }))
