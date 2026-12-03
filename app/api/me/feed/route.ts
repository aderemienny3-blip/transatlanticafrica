import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireUser } from "@/server/session"
import { subscriptionFeed } from "@/server/services/engagement"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async (req: Request) => {
  const sql = db()
  return json({ videos: await subscriptionFeed(sql, await requireUser(sql, req)) })
})
