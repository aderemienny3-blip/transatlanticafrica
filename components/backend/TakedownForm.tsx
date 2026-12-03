"use client"
import { useState } from "react"
import "./backend.css"

export function TakedownForm() {
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle")
  const [msg, setMsg] = useState("")
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    setState("sending"); setMsg("")
    try {
      const res = await fetch("/api/takedowns", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: f.get("name"), email: f.get("email"), target: f.get("target"), reason: f.get("reason"), website: f.get("website") || undefined }) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(Array.isArray(data.issues) ? data.issues.map((i: any) => `${i.field}: ${i.message}`).join("\n") : data.error || "Could not send")
      setState("done"); setMsg(data.message); (e.target as HTMLFormElement).reset()
    } catch (err: any) { setState("error"); setMsg(err.message) }
  }
  return <form className="form-card" onSubmit={onSubmit} aria-busy={state === "sending"}>
    <label>Your name<input name="name" required maxLength={120} /></label>
    <label>Your email<input name="email" type="email" required maxLength={200} /></label>
    <label>Where is it? (link or page name)<input name="target" required maxLength={500} /></label>
    <label>What is wrong, or what do you want changed?<textarea name="reason" required minLength={10} maxLength={3000} rows={5} /></label>
    <div className="hp" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
    <p className="form-note">A person reads every request and replies by email. Outcomes that change the record are logged publicly.</p>
    <button type="submit" disabled={state === "sending"}>{state === "sending" ? "Sending…" : "Send"}</button>
    {state === "done" && <p className="form-ok" role="status">{msg}</p>}
    {state === "error" && <p className="form-err" role="alert">{msg}</p>}
  </form>
}
