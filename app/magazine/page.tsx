import Link from "next/link"
import { PageShell, fmtDate } from "@/components/backend/PageShell"
import { db } from "@/server/db"
import { getPublished, listPublished } from "@/server/services/articles"

export const dynamic = "force-dynamic"
export const metadata = { title: "Magazine | Transatlantic Africa", description: "Sourced reporting and essays on Hip-Hop across Africa and the Atlantic. Every article is cited and reviewed by a second editor." }

type ArticleSummary = {
  slug: string
  title: string
  dek: string | null
  author: string
  kind: string
  published_at: string | Date | null
  sourceCount: number
}

async function loadArticles(): Promise<ArticleSummary[]> {
  const sql = db()
  const articles = (await listPublished(sql)) as unknown as Omit<ArticleSummary, "sourceCount">[]
  return Promise.all(articles.map(async (article) => {
    const full = await getPublished(sql, article.slug)
    const sources = (full.source_urls as string[] | null) ?? []
    return { ...article, sourceCount: sources.length }
  }))
}

export default async function MagazinePage() {
  const articles = await loadArticles()
  return <PageShell kicker="MAGAZINE" title={<>Reported, cited,<br /><em>second-read.</em></>} lead="Every article lists its sources and is approved by an editor who did not write it.">
    {articles.length === 0
      ? <p className="empty">No articles are published here yet. Our newsletter writing lives in the <Link href="/journal">Journal</Link>.</p>
      : articles.map((a) => <article className="list-card" key={a.slug}>
          <Link href={`/magazine/${a.slug}`}><strong>{a.title}</strong></Link>
          {a.dek && <span>{a.dek}</span>}
          <small>{a.author} · <time dateTime={a.published_at ? new Date(a.published_at).toISOString() : undefined}>{fmtDate(a.published_at)}</time> · {a.sourceCount} {a.sourceCount === 1 ? "source" : "sources"}</small>
        </article>)}
  </PageShell>
}
