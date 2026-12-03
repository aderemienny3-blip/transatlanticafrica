import Link from "next/link"
import { PageShell, fmtDate } from "@/components/backend/PageShell"
import { db } from "@/server/db"
import { listPublished } from "@/server/services/articles"

export const revalidate = 60
export const metadata = { title: "Magazine | Transatlantic Africa", description: "Sourced reporting and essays on Hip-Hop across Africa and the Atlantic. Every article is cited and reviewed by a second editor." }

async function load() { try { return await listPublished(db()) } catch { return [] } }

export default async function MagazinePage() {
  const articles = await load()
  return <PageShell kicker="MAGAZINE" title={<>Reported, cited,<br /><em>second-read.</em></>} lead="Every article lists its sources and is approved by an editor who did not write it.">
    {articles.length === 0
      ? <p className="empty">No articles are published here yet. Our newsletter writing lives in the <Link href="/journal">Journal</Link>.</p>
      : articles.map((a) => <article className="list-card" key={a.slug}>
          <Link href={`/magazine/${a.slug}`}><strong>{a.title}</strong></Link>
          {a.dek && <span>{a.dek}</span>}
          <small>{a.kind} · {a.author} · {fmtDate(a.published_at)}</small>
        </article>)}
  </PageShell>
}
