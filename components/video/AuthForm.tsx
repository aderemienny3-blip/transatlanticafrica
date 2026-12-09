"use client"
import { useState } from "react"
import { api } from "./api"
import "../backend/backend.css"

export function AuthForm({ next = "/watch" }: { next?: string }) {
  const [mode, setMode] = useState<"login" | "signup">("login")
  const [err, setErr] = useState("")
  const [busy, setBusy] = useState(false)
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(""); setBusy(true)
    const f = new FormData(e.currentTarget)
    try {
      if (mode === "signup") await api("/api/auth/signup", { method: "POST", json: { username: f.get("username"), displayName: f.get("displayName"), email: f.get("email"), password: f.get("password") } })
      else await api("/api/auth/login", { method: "POST", json: { username: f.get("username"), password: f.get("password") } })
      location.href = next
    } catch (x: any) { setErr(x.message); setBusy(false) }
  }
  return <form className="form-card" onSubmit={submit}>
    <label>{mode === "login" ? "Username or email" : "Username"}<input name="username" required autoComplete="username" /></label>
    {mode === "signup" && <><label>Display name<input name="displayName" required maxLength={60} /></label><label>Email<input name="email" type="email" required autoComplete="email" /></label></>}
    <label>Password<input name="password" type="password" required minLength={mode === "signup" ? 10 : 1} autoComplete={mode === "signup" ? "new-password" : "current-password"} /></label>
    <button type="submit" disabled={busy}>{mode === "login" ? "Sign in" : "Create account"}</button>
    <button type="button" className="admin-btn ghost" onClick={() => { setMode(mode === "login" ? "signup" : "login"); setErr("") }}>{mode === "login" ? "New here? Create an account" : "Have an account? Sign in"}</button>
    {err && <p className="form-err" role="alert">{err}</p>}
  </form>
}
