import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { signup, cookieHeader } from "@/server/session"
import { ipHash } from "@/server/auth"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const POST = handle(async (req: Request) => {
  const { user, token } = await signup(db(), await readJson(req, 3_000), ipHash(req))
  return json({ user }, 201, { "set-cookie": cookieHeader(token) })
})
