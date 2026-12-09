"use client"
import { useCallback, useState } from "react"
import "./backend.css"

type Sub = { id: string; artist_name: string; city: string; country: string; why: string; source_urls: string[]; contact_email: string | null; status: string; reviewer_note: string | null; created_at: string }

export function AdminPanel() {
  const [token, setToken] = useState("")
  const [subs, setSubs] = useState<Sub[]>([])
  const [out, setOut] = useState<unknown>(null)
  const [err, setErr] = useState("")
  const [cMethod, setCMethod] = useState("GET")
  const [cPath, setCPath] = useState("/api/admin/articles")
  const [cBody, setCBody] = useState("")
  const [period, setPeriod] = useState(new Date().toISOString().slice(0, 7))

  const call = useCallback(async (path: string, init: RequestInit = {}) => {
    setErr("")
    const res = await fetch(path, { ...init, headers: { authorization: `Bearer ${token}`, ...(init.headers || {}) } })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) { setErr(JSON.stringify(data, null, 2)); throw new Error(data.error || "failed") }
    return data
  }, [token])

  const loadSubs = () => call("/api/admin/submissions").then((d) => setSubs(d.submissions)).catch(() => {})
  const setStatus = (id: string, status: string) =>
    call(`/api/admin/submissions/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status }) }).then(loadSubs).catch(() => {})
  const draft = (id: string) => call(`/api/admin/submissions/${id}/draft`).then((d) => setOut(d.draft)).catch(() => {})
  const upload = async (file?: File) => {
    if (!file) return
    call("/api/admin/signals", { method: "POST", headers: { "content-type": "text/csv", "x-filename": file.name }, body: await file.text() }).then(setOut).catch(() => {})
  }
  const chartCall = (kind: "preview" | "publish") => {
    if (kind === "publish" && !confirm(`Publish the ${period} chart? Published charts are permanent.`)) return
    call(`/api/admin/charts/${kind}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ period }) }).then(setOut).catch(() => {})
  }

  return <div>
    <div className="admin-box">
      <label>Admin token<input type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" /></label>
      <p className="form-note">Kept in memory only. Reloading the page forgets it.</p>
    </div>

    <div className="admin-box">
      <h2>Submissions</h2>
      <div className="admin-row"><button className="admin-btn" onClick={loadSubs} disabled={!token}>Load submissions</button></div>
      {subs.map((s) => <div className="sub-item" key={s.id}>
        <div><strong>{s.artist_name}</strong> · {s.city}, {s.country} <span className="pill">{s.status}</span></div>
        <div>{s.why}</div>
        <div>{s.source_urls.map((u) => <div key={u}><a href={u} target="_blank" rel="noreferrer noopener">{u}</a></div>)}</div>
        <div className="admin-row">
          {["in_research", "rejected", "duplicate", "pending"].map((st) => <button key={st} className="admin-btn ghost" onClick={() => setStatus(s.id, st)}>{st.replace("_", " ")}</button>)}
          <button className="admin-btn" onClick={() => draft(s.id)}>Get draft JSON</button>
        </div>
      </div>)}
    </div>

    <div className="admin-box">
      <h2>Signals and charts</h2>
      <label>Import a signal CSV<input type="file" accept=".csv,text/csv" onChange={(e) => upload(e.target.files?.[0])} disabled={!token} /></label>
      <div className="admin-row">
        <input style={{ width: 120 }} value={period} onChange={(e) => setPeriod(e.target.value)} aria-label="Period, for example 2026-10" />
        <button className="admin-btn ghost" onClick={() => chartCall("preview")} disabled={!token}>Preview</button>
        <button className="admin-btn" onClick={() => chartCall("publish")} disabled={!token}>Publish (permanent)</button>
        <button className="admin-btn ghost" onClick={() => call("/api/admin/sync-artists", { method: "POST" }).then(setOut).catch(() => {})} disabled={!token}>Sync archive to database</button>
      </div>
    </div>

    <div className="admin-box">
      <h2>API console</h2>
      <p className="form-note">Every admin route: /api/admin/articles, /consents, /claims, /takedowns, /videos, /live, /api-clients, /corrections, /finance/simulate, /log. Body is JSON.</p>
      <div className="admin-row">
        <select value={cMethod} onChange={(e) => setCMethod(e.target.value)} aria-label="Method">{["GET", "POST", "PATCH", "DELETE"].map((m) => <option key={m}>{m}</option>)}</select>
        <input style={{ flex: 1, minWidth: 220 }} value={cPath} onChange={(e) => setCPath(e.target.value)} aria-label="Path" />
        <button className="admin-btn" disabled={!token} onClick={() => call(cPath, { method: cMethod, headers: { "content-type": "application/json" }, body: cMethod === "GET" || cMethod === "DELETE" || !cBody.trim() ? undefined : cBody }).then(setOut).catch(() => {})}>Send</button>
      </div>
      <textarea rows={6} value={cBody} onChange={(e) => setCBody(e.target.value)} placeholder='{"title":"..."}' aria-label="JSON body" />
    </div>

    {err && <pre className="form-err" role="alert">{err}</pre>}
    {out != null && <pre>{JSON.stringify(out, null, 2)}</pre>}
  </div>
}
