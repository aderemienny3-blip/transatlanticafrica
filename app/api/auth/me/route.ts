import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { currentUser } from "@/server/session"
import { myChannels } from "@/server/services/channels"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async (req: Request) => {
  const sql = db()
  const user = await currentUser(sql, req)
  return json({ user, channels: user ? await myChannels(sql, user) : [] })
})
