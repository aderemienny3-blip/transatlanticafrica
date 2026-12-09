"use client"
import Link from "next/link"
import { useCallback, useEffect, useState } from "react"
import { api, fmtDuration } from "./api"
import "./video.css"
import "../backend/backend.css"

interface Channel { artist_id: string; name: string; trusted: boolean }
interface Vid { id: string; title: string; status: string; visibility: string; processing_state: string; processing_error: string | null; rights_status: string; review_requested: boolean; duration_seconds: number | null; view_count: number; like_count: number; comment_count: number }

export function Studio() {
  const [me, setMe] = useState<{ user: any; channels: Channel[] } | null | undefined>(undefined)
  const [tab, setTab] = useState<"upload" | "videos" | "analytics" | "live">("videos")
  const [artistId, setArtistId] = useState("")
  const load = useCallback(() => api("/api/auth/me").then((d) => { setMe(d); if (d.channels[0]) setArtistId((a) => a || d.channels[0].artist_id) }).catch(() => setMe(null)), [])
  useEffect(() => { load() }, [load])

  if (me === undefined) return <p>Loading…</p>
  if (!me?.user) return <p className="empty">Sign in first. <Link href="/account">Go to sign in</Link></p>
  if (!me.channels.length) return <ClaimForm />
  return <div>
    <div className="admin-row"><label>Channel <select value={artistId} onChange={(e) => setArtistId(e.target.value)}>{me.channels.map((c) => <option key={c.artist_id} value={c.artist_id}>{c.name}{c.trusted ? " (trusted)" : ""}</option>)}</select></label>
      <button className="admin-btn ghost" onClick={async () => { await api("/api/auth/logout", { method: "POST", json: {} }); location.href = "/watch" }}>Sign out</button></div>
    <nav className="vtabs" aria-label="Studio sections">{(["videos", "upload", "analytics", "live"] as const).map((t) => <button key={t} aria-current={tab === t} onClick={() => setTab(t)}>{t}</button>)}</nav>
    {tab === "upload" && <Upload artistId={artistId} done={() => setTab("videos")} />}
    {tab === "videos" && <Videos artistId={artistId} />}
    {tab === "analytics" && <Analytics artistId={artistId} />}
    {tab === "live" && <Live artistId={artistId} />}
  </div>
}

function ClaimForm() {
  const [artists, setArtists] = useState<{ id: string; name: string }[]>([])
  const [msg, setMsg] = useState(""); const [err, setErr] = useState("")
  useEffect(() => { api("/api/artists").then((d) => setArtists(d.artists)).catch(() => {}) }, [])
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(""); setMsg("")
    const f = new FormData(e.currentTarget)
    try { await api("/api/claims", { method: "POST", json: { artistId: f.get("artistId"), name: f.get("name"), email: f.get("email"), role: f.get("role"), evidenceUrl: f.get("evidenceUrl"), website: f.get("website") || undefined } }); setMsg("Received. We verify every claim before a channel is opened.") } catch (x: any) { setErr(x.message) }
  }
  return <div><p className="empty">Your account does not manage a channel yet. Artists and their teams can ask to claim one. We check the proof before anything is opened.</p>
    <form className="form-card" onSubmit={submit}>
      <label>Artist<select name="artistId" required>{artists.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
      <label>Your name<input name="name" required /></label><label>Email<input name="email" type="email" required /></label>
      <label>Your role<select name="role"><option>artist</option><option>manager</option><option>label</option><option>publicist</option></select></label>
      <label>A link that proves it (official social profile, label page…)<input name="evidenceUrl" type="url" required placeholder="https://" /></label>
      <div className="hp" aria-hidden="true"><input name="website" tabIndex={-1} autoComplete="off" /></div>
      <button type="submit">Request channel</button>
      {msg && <p className="form-ok" role="status">{msg}</p>}{err && <p className="form-err" role="alert">{err}</p>}
    </form></div>
}

function Upload({ artistId, done }: { artistId: string; done: () => void }) {
  const [pct, setPct] = useState<number | null>(null); const [err, setErr] = useState(""); const [msg, setMsg] = useState("")
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(""); setMsg("")
    const f = new FormData(e.currentTarget); const file = f.get("file") as File
    if (!file?.size) return setErr("Choose a video file")
    try {
      const j = await api("/api/studio/videos", { method: "POST", json: { artistId, title: f.get("title"), description: f.get("description") || undefined, visibility: f.get("visibility"), contentType: file.type, size: file.size } })
      await new Promise<void>((resolve, reject) => {
        const x = new XMLHttpRequest(); x.open(j.upload.method, j.upload.url)
        Object.entries(j.upload.headers as Record<string, string>).forEach(([k, v]) => x.setRequestHeader(k, v))
        x.upload.onprogress = (ev) => ev.lengthComputable && setPct(Math.round((ev.loaded / ev.total) * 100))
        x.onload = () => (x.status < 300 ? resolve() : reject(new Error(`Upload failed (${x.status})`))); x.onerror = () => reject(new Error("Upload failed. Check your connection."))
        x.send(file)
      })
      await api(`/api/studio/videos/${j.id}/complete`, { method: "POST", json: {} })
      setMsg("Uploaded. It is being processed; you can publish when it shows Ready."); setPct(null); setTimeout(done, 1200)
    } catch (x: any) { setErr(x.message); setPct(null) }
  }
  return <form className="form-card" onSubmit={submit}>
    <label>Video file (mp4, mov, webm, mkv)<input name="file" type="file" accept="video/mp4,video/quicktime,video/webm,video/x-matroska" required /></label>
    <label>Title<input name="title" required minLength={2} maxLength={200} /></label>
    <label>Description<textarea name="description" rows={4} maxLength={5000} /></label>
    <label>Visibility<select name="visibility"><option value="public">Public</option><option value="unlisted">Unlisted</option><option value="private">Private</option></select></label>
    <button type="submit" disabled={pct !== null}>Upload</button>
    {pct !== null && <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><div style={{ width: `${pct}%` }} /></div>}
    {msg && <p className="form-ok" role="status">{msg}</p>}{err && <p className="form-err" role="alert">{err}</p>}
  </form>
}

function Videos({ artistId }: { artistId: string }) {
  const [list, setList] = useState<Vid[]>([]); const [rights, setRights] = useState<Record<string, boolean>>({}); const [msg, setMsg] = useState("")
  const load = useCallback(() => api("/api/studio/videos").then((d) => setList(d.videos.filter((v: any) => v.artist_id === artistId))).catch(() => {}), [artistId])
  useEffect(() => { load(); const t = setInterval(load, 6000); return () => clearInterval(t) }, [load])
  const run = async (fn: () => Promise<any>) => { setMsg(""); try { const r = await fn(); if (r?.message) setMsg(r.message); load() } catch (e: any) { setMsg(e.message) } }
  async function caption(id: string, e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = new FormData(e.currentTarget); const file = f.get("vtt") as File
    run(async () => { await api(`/api/studio/videos/${id}/captions`, { method: "POST", json: { lang: f.get("lang"), label: f.get("label"), vtt: await file.text() } }); return { message: "Captions added." } })
  }
  if (!list.length) return <p className="empty">No uploads yet.</p>
  return <div>{msg && <p className="form-note" role="status">{msg}</p>}
    <table className="table"><thead><tr><th>Video</th><th>State</th><th>Stats</th><th>Actions</th></tr></thead><tbody>{list.map((v) => <tr key={v.id}>
      <td><Link href={`/watch/${v.id}`}>{v.title}</Link><br /><small>{fmtDuration(v.duration_seconds)} · {v.visibility}</small></td>
      <td>{v.processing_state === "failed" ? <span className="form-err">failed: {v.processing_error}</span> : v.processing_state !== "ready" ? v.processing_state : v.status === "published" ? "Published" : v.review_requested ? "Waiting for editor" : "Ready (draft)"}</td>
      <td>{v.view_count} views · {v.like_count} likes · {v.comment_count} comments</td>
      <td>{v.processing_state === "ready" && v.status !== "published" && !v.review_requested && <div><label><input type="checkbox" checked={!!rights[v.id]} onChange={(e) => setRights({ ...rights, [v.id]: e.target.checked })} /> I own or control the rights</label><br /><button className="admin-btn" disabled={!rights[v.id]} onClick={() => run(() => api(`/api/studio/videos/${v.id}/publish`, { method: "POST", json: { ownsRights: true } }))}>Publish</button></div>}
        {v.status === "published" && <button className="admin-btn ghost" onClick={() => run(() => api(`/api/studio/videos/${v.id}/publish`, { method: "DELETE" }))}>Unpublish</button>}
        {" "}<button className="admin-btn ghost" onClick={() => confirm("Delete this video and its files?") && run(() => api(`/api/studio/videos/${v.id}`, { method: "DELETE" }))}>Delete</button>
        <details><summary>Captions</summary><form onSubmit={(e) => caption(v.id, e)} className="form-card"><input name="lang" placeholder="Language code (fr, en, pt, yo…)" required /><input name="label" placeholder="Label (Français)" required /><input name="vtt" type="file" accept=".vtt,text/vtt" required /><button type="submit">Add</button></form></details></td>
    </tr>)}</tbody></table></div>
}

function Analytics({ artistId }: { artistId: string }) {
  const [d, setD] = useState<any>(null); const [err, setErr] = useState("")
  useEffect(() => { api(`/api/studio/analytics/${artistId}`).then(setD).catch((e) => setErr(e.message)) }, [artistId])
  if (err) return <p className="form-err">{err}</p>
  if (!d) return <p>Loading…</p>
  const max = Math.max(1, ...d.daily.map((x: any) => x.views))
  return <div><p>{d.totals.views} views · {d.totals.watchHours} watch hours · {d.totals.likes} likes · {d.totals.comments} comments · {d.totals.subscribers} subscribers · {d.totals.videos} videos</p>
    <div className="spark" role="img" aria-label={`Views per day, last ${d.days} days`}>{d.daily.map((x: any) => <span key={x.day} title={`${x.day}: ${x.views}`} style={{ height: `${(x.views / max) * 100}%` }} />)}</div>
    <h3>Top videos</h3>{d.top.length ? <ol>{d.top.map((t: any) => <li key={t.id}><Link href={`/watch/${t.id}`}>{t.title}</Link> · {t.view_count} views</li>)}</ol> : <p className="empty">Nothing published yet.</p>}</div>
}

function Live({ artistId }: { artistId: string }) {
  const [events, setEvents] = useState<any[]>([]); const [created, setCreated] = useState<any>(null); const [msg, setMsg] = useState(""); const [rights, setRights] = useState(false)
  const load = useCallback(() => api("/api/studio/live").then((d) => setEvents(d.events.filter((e: any) => e.artist_id === artistId))).catch(() => {}), [artistId])
  useEffect(() => { load() }, [load])
  async function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = new FormData(e.currentTarget)
    try { const r = await api("/api/studio/live", { method: "POST", json: { artistId, title: f.get("title"), description: f.get("description") || undefined, startsAt: new Date(String(f.get("startsAt"))).toISOString() } }); setCreated(r); load() } catch (x: any) { setMsg(x.message) }
  }
  const act = async (fn: () => Promise<any>) => { setMsg(""); try { const r = await fn(); if (r?.message) setMsg(r.message); load() } catch (x: any) { setMsg(x.message) } }
  return <div>
    <form className="form-card" onSubmit={create}><label>Title<input name="title" required /></label><label>Description<textarea name="description" rows={2} /></label><label>Starts<input name="startsAt" type="datetime-local" required /></label><button type="submit">Create live event</button></form>
    {created && <div className="form-ok" role="status"><p><strong>Your stream settings (shown once):</strong></p><p>Server: <code>{created.ingest.server}</code><br />Stream name: <code>{created.ingest.streamName}</code><br />Stream key: <code>{created.ingest.key}</code></p><p>Paste these into OBS (Settings → Stream → Custom). Never share the key.</p></div>}
    {msg && <p className="form-note" role="status">{msg}</p>}
    <h3>Your events</h3>
    {events.length === 0 ? <p className="empty">None yet.</p> : <table className="table"><tbody>{events.map((e) => <tr key={e.id}><td><Link href={`/live/${e.id}`}>{e.title}</Link><br /><small>{new Date(e.starts_at).toLocaleString()} · {e.state}</small></td>
      <td>{!e.published && <><label><input type="checkbox" checked={rights} onChange={(x) => setRights(x.target.checked)} /> I own or control the rights</label> <button className="admin-btn" disabled={!rights} onClick={() => act(() => api(`/api/studio/live/${e.id}/publish`, { method: "POST", json: { ownsRights: true } }))}>Publish</button></>}
        {e.published && e.state !== "live" && e.state !== "ended" && <button className="admin-btn" onClick={() => act(() => api(`/api/studio/live/${e.id}/state`, { method: "POST", json: { state: "live" } }))}>Go live</button>}
        {e.state === "live" && <button className="admin-btn ghost" onClick={() => act(() => api(`/api/studio/live/${e.id}/state`, { method: "POST", json: { state: "ended" } }))}>End stream</button>}</td></tr>)}</tbody></table>}
  </div>
}
