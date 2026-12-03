"use client"
import { useState } from "react"
import "./backend.css"

export function SubmitForm() {
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle")
  const [msg, setMsg] = useState("")

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const sources = [f.get("s1"), f.get("s2")].map((v) => String(v || "").trim()).filter(Boolean)
    setState("sending"); setMsg("")
    try {
      const res = await fetch("/api/submissions", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({
          artistName: f.get("artistName"), city: f.get("city"), country: f.get("country"), why: f.get("why"),
          sources, email: f.get("email") || undefined, website: f.get("website") || undefined,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        const issues = Array.isArray(data.issues) ? data.issues.map((i: any) => `${i.field}: ${i.message}`).join("\n") : ""
        throw new Error(issues || data.error || "Could not send")
      }
      setState("done"); setMsg(data.message || "Thank you.")
      ;(e.target as HTMLFormElement).reset()
    } catch (err: any) { setState("error"); setMsg(err.message) }
  }

  return (
    <form className="form-card" onSubmit={onSubmit} aria-busy={state === "sending"}>
      <label>Artist name<input name="artistName" required maxLength={120} /></label>
      <label>City<input name="city" required maxLength={80} /></label>
      <label>Country<input name="country" required maxLength={80} /></label>
      <label>Why they matter<textarea name="why" required minLength={10} maxLength={2000} rows={4} /></label>
      <label>Source link 1 (required)<input name="s1" type="url" required placeholder="https://" /></label>
      <label>Source link 2 (a different outlet, if you have one)<input name="s2" type="url" placeholder="https://" /></label>
      <label>Your email (optional)<input name="email" type="email" maxLength={200} /></label>
      <div className="hp" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      <p className="form-note">Every submission is checked against sources before anything is published. An artist is marked verified only when two independent outlets back them.</p>
      <button type="submit" disabled={state === "sending"}>{state === "sending" ? "Sending…" : "Submit an artist"}</button>
      {state === "done" && <p className="form-ok" role="status">{msg}</p>}
      {state === "error" && <p className="form-err" role="alert">{msg}</p>}
    </form>
  )
}
