import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { login, cookieHeader } from "@/server/session"
import { ipHash } from "@/server/auth"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const POST = handle(async (req: Request) => {
  const { user, token } = await login(db(), await readJson(req, 2_000), ipHash(req))
  return json({ user }, 200, { "set-cookie": cookieHeader(token) })
})
