import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { logout, cookieHeader, checkOrigin } from "@/server/session"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const POST = handle(async (req: Request) => {
  checkOrigin(req)
  await logout(db(), req)
  return json({ ok: true }, 200, { "set-cookie": cookieHeader("", 0) })
})
