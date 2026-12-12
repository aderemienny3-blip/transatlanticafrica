import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { ipHash } from "@/server/auth"
import { createSubmission } from "@/server/services/submissions"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const POST = handle(async (req: Request) => {
  const result = await createSubmission(db(), await readJson(req, 20_000), ipHash(req))
  return json({ ok: true, status: result.status, ref: result.ref, message: "Thank you. Every submission is checked against sources before anything is published." }, 201)
})
