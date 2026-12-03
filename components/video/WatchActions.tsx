"use client"
import { useEffect, useState } from "react"
import { api } from "./api"
import "./video.css"

export function WatchActions({ id, artistId, likes, liked, subscribed }: { id: string; artistId: string; likes: number; liked: boolean; subscribed: boolean }) {
  const [me, setMe] = useState<{ id: number } | null | undefined>(undefined)
  const [l, setL] = useState({ liked, likes })
  const [sub, setSub] = useState(subscribed)
  const [msg, setMsg] = useState("")
  const [playlists, setPlaylists] = useState<{ id: string; title: string }[]>([])
  useEffect(() => { api("/api/auth/me").then((d) => { setMe(d.user); if (d.user) { api("/api/playlists").then((p) => setPlaylists(p.playlists)).catch(() => {}); api(`/api/channels/${artistId}`).then((c) => setSub(c.subscribed)).catch(() => {}); api(`/api/videos/${id}`).then((v) => setL({ liked: v.liked, likes: v.likes })).catch(() => {}) } }).catch(() => setMe(null)) }, [id, artistId])
  const need = () => { if (!me) { setMsg("Sign in to do that."); return true } return false }
  async function like() { if (need()) return; try { const r = await api(`/api/videos/${id}/like`, { method: l.liked ? "DELETE" : "POST", json: l.liked ? undefined : {} }); setL(r) } catch (e: any) { setMsg(e.message) } }
  async function subscribe() { if (need()) return; try { await api(`/api/channels/${artistId}/subscribe`, { method: sub ? "DELETE" : "POST", json: sub ? undefined : {} }); setSub(!sub) } catch (e: any) { setMsg(e.message) } }
  async function save(pid: string) { try { await api(`/api/playlists/${pid}`, { method: "POST", json: { videoId: id } }); setMsg("Saved to playlist.") } catch (e: any) { setMsg(e.message) } }
  async function newList() { const title = prompt("Playlist name"); if (!title) return; try { const p = await api("/api/playlists", { method: "POST", json: { title } }); setPlaylists([p, ...playlists]); await save(p.id) } catch (e: any) { setMsg(e.message) } }
  async function report() {
    const reason = prompt("Why are you reporting this? Type one of: copyright, wrong-information, harassment, unsafe, spam, other")
    if (!reason) return
    try { await api("/api/reports", { method: "POST", json: { targetType: "video", targetId: id, reason: reason.trim() } }); setMsg("Thanks. A person reviews every report.") } catch (e: any) { setMsg(e.message) }
  }
  return <div>
    <div className="actions">
      <button aria-pressed={l.liked} onClick={like}>👍 {l.likes}</button>
      <button aria-pressed={sub} onClick={subscribe}>{sub ? "Subscribed" : "Subscribe"}</button>
      <button onClick={() => navigator.clipboard?.writeText(location.href).then(() => setMsg("Link copied."))}>Share</button>
      {me && <select aria-label="Save to playlist" defaultValue="" onChange={(e) => { if (e.target.value === "new") newList(); else if (e.target.value) save(e.target.value); e.target.value = "" }}><option value="" disabled>Save…</option>{playlists.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}<option value="new">New playlist…</option></select>}
      <button onClick={report}>Report</button>
    </div>
    {msg && <p className="form-note" role="status">{msg}</p>}
  </div>
}
