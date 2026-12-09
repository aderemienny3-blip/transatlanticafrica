"use client"
import { useCallback, useEffect, useState } from "react"
import { api, fmtDay } from "./api"
import "./video.css"
import "../backend/backend.css"

interface C { id: number; body: string; createdAt: string; user: string; replies?: C[] }

export function Comments({ videoId, isOwner }: { videoId: string; isOwner: boolean }) {
  const [list, setList] = useState<C[]>([])
  const [body, setBody] = useState("")
  const [reply, setReply] = useState<number | null>(null)
  const [err, setErr] = useState("")
  const load = useCallback(() => api(`/api/videos/${videoId}/comments`).then((d) => setList(d.comments)).catch(() => {}), [videoId])
  useEffect(() => { load() }, [load])
  async function post(e: React.FormEvent) {
    e.preventDefault(); setErr("")
    try { await api(`/api/videos/${videoId}/comments`, { method: "POST", json: { body, parentId: reply ?? undefined } }); setBody(""); setReply(null); load() } catch (x: any) { setErr(x.message) }
  }
  async function hide(id: number) { try { await api(`/api/comments/${id}/hide`, { method: "POST", json: {} }); load() } catch (x: any) { setErr(x.message) } }
  const One = ({ c, child }: { c: C; child?: boolean }) => <div className={`cmt${child ? " reply" : ""}`}>
    <small>{c.user} · {fmtDay(c.createdAt)}</small>
    <div>{c.body}</div>
    <small>{!child && <button className="chip" onClick={() => setReply(c.id)}>Reply</button>} {isOwner && <button className="chip" onClick={() => hide(c.id)}>Hide</button>}</small>
    {c.replies?.map((r) => <One key={r.id} c={r} child />)}
  </div>
  return <section aria-label="Comments">
    <h2>Comments</h2>
    <form className="cform" onSubmit={post}>
      {reply && <small>Replying to a comment. <button type="button" className="chip" onClick={() => setReply(null)}>Cancel</button></small>}
      <textarea rows={3} value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} placeholder="Add a comment (sign in required)" aria-label="Comment" required />
      <div><button className="admin-btn" type="submit">Comment</button></div>
      {err && <p className="form-err" role="alert">{err}</p>}
    </form>
    {list.length === 0 ? <p className="empty">No comments yet.</p> : list.map((c) => <One key={c.id} c={c} />)}
  </section>
}
