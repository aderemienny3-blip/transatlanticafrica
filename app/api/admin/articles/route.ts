import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireAdmin } from "@/server/auth"
import { createArticle, listArticlesAdmin } from "@/server/services/articles"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async (req: Request) => {
  requireAdmin(req)
  return json({ articles: await listArticlesAdmin(db(), new URL(req.url).searchParams.get("status") || undefined) })
})
export const POST = handle(async (req: Request) => {
  requireAdmin(req)
  return json(await createArticle(db(), await readJson(req, 150_000)), 201)
})
