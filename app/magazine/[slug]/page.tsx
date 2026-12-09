import { notFound } from "next/navigation"
import Link from "next/link"
import { PageShell, Prose, fmtDate } from "@/components/backend/PageShell"
import { db } from "@/server/db"
import { getPublished } from "@/server/services/articles"

export const revalidate = 60

async function load(slug: string) { try { return await getPublished(db(), slug) } catch { return null } }

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const a = await load((await params).slug)
  return a ? { title: `${a.title} | Transatlantic Africa`, description: a.dek ?? undefined } : { title: "Not found" }
}

export default async function ArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const a = await load((await params).slug)
  if (!a) notFound()
  return <PageShell kicker={a.kind.toUpperCase()} title={a.title} lead={a.dek ?? undefined}>
    <p className="form-note">By {a.author} · Reviewed by {a.reviewed_by} · {fmtDate(a.published_at)}</p>
    {a.corrections.length > 0 && <div className="form-err" role="note">{a.corrections.map((c: any, i: number) => <p key={i}><strong>Correction ({fmtDate(c.created_at)}):</strong> {c.correction}</p>)}</div>}
    <Prose text={a.body_md} />
    <h2>Sources</h2>
    <ol>{a.source_urls.map((u: string) => <li key={u}><a href={u} target="_blank" rel="noreferrer noopener">{u}</a></li>)}</ol>
    {a.substack_url && <p><a href={a.substack_url} target="_blank" rel="noreferrer noopener">Also on our newsletter</a></p>}
    <p className="form-note">Found a mistake? <Link href="/takedown">Tell us</Link>. See our <Link href="/corrections">corrections log</Link>.</p>
  </PageShell>
}
