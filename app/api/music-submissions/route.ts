import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { ipHash } from "@/server/auth"
import { createMusicSubmission } from "@/server/services/music"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const POST = handle(async (req: Request) => {
  const r = await createMusicSubmission(db(), await readJson(req, 20_000), ipHash(req))
  return json({ ok: true, status: r.status, ref: r.ref, message: "Thank you. Every submission is checked against sources before anything is published." }, 201)
})
