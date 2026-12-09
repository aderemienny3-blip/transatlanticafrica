import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowUpRight } from "lucide-react"
import { PageShell } from "@/components/backend/PageShell"
import artistRecords from "@/data/artists.json"
import { archiveArtists } from "@/server/services/artists"

type PageParams = { params: Promise<{ artistId: string }> }

function findArtist(artistId: string) {
  const archive = archiveArtists()
  const index = archive.findIndex((artist) => artist.id === artistId)
  if (index === -1) return null
  return { summary: archive[index], record: artistRecords[index] }
}

function outletName(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "")
  } catch {
    return "Unknown outlet"
  }
}

export async function generateMetadata({ params }: PageParams): Promise<Metadata> {
  const found = findArtist((await params).artistId)
  if (!found) return { title: "Artist not found | Transatlantic Africa" }
  return {
    title: `${found.summary.name} | Transatlantic Africa`,
    description: found.record.bio?.slice(0, 160) ?? `${found.summary.name} on Transatlantic Africa`,
  }
}

export default async function ArtistPage({ params }: PageParams) {
  const found = findArtist((await params).artistId)
  if (!found) notFound()

  const { summary, record } = found
  const verified = summary.status === "verified"
  const location = [summary.city, summary.country].filter(Boolean).join(", ")
  const sources: { title: string | null; url: string }[] = record.sources ?? []

  return <PageShell kicker={location.toUpperCase() || "ARTIST"} title={summary.name}>
    <p className="artist-status" data-status={verified ? "verified" : "draft"}>{verified ? "VERIFIED" : "NEEDS VERIFICATION"}</p>
    {!verified && <p className="form-note">This entry is still a draft. Two independent outlets have not yet confirmed it.</p>}

    <section className="artist-section" aria-labelledby="artist-bio-heading">
      <h2 id="artist-bio-heading">BIO</h2>
      {record.bio ? <p className="artist-bio">{record.bio}</p> : <p className="empty">No biography has been written yet.</p>}
    </section>

    <section className="artist-section" aria-labelledby="artist-sources-heading">
      <h2 id="artist-sources-heading">SOURCES</h2>
      {sources.length > 0 ? <>
        <ul className="artist-sources">
          {sources.map((source) => <li key={source.url}>
            <a href={source.url} target="_blank" rel="noopener noreferrer">{source.title ?? source.url}<span className="sr-only"> (opens in a new tab)</span></a>
            <span>{outletName(source.url)}</span>
          </li>)}
        </ul>
        <p className="artist-outlets">{summary.outlets} independent {summary.outlets === 1 ? "outlet" : "outlets"} recorded</p>
      </> : <p className="empty">No sources are recorded for this entry yet.</p>}
    </section>

    <div className="artist-actions">
      <Link className="status-action" href="/corrections">Suggest a correction <ArrowUpRight size={13} aria-hidden="true" /></Link>
      <Link className="status-action" href="/submit">Submit an artist <ArrowUpRight size={13} aria-hidden="true" /></Link>
    </div>
  </PageShell>
}
