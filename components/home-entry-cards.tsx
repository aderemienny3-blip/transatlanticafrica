import Link from "next/link"
import { ArrowUpRight } from "lucide-react"
import { db } from "@/server/db"
import { listPublishedPeriods } from "@/server/services/charts"
import { listVideos } from "@/server/services/videos"
import { listPublished } from "@/server/services/articles"

const LIST_CAP = 60

type Count =
  | { status: "counted"; value: number; capped: boolean }
  | { status: "empty" }
  | { status: "unavailable" }

async function countOf(load: () => Promise<number>): Promise<Count> {
  try {
    const value = await load()
    return value > 0 ? { status: "counted", value, capped: value >= LIST_CAP } : { status: "empty" }
  } catch {
    return { status: "unavailable" }
  }
}

function countLabel(count: Count, noun: [singular: string, plural: string], emptyLabel: string) {
  if (count.status === "unavailable") return "Counts are unavailable right now."
  if (count.status === "empty") return emptyLabel
  const word = count.value === 1 ? noun[0] : noun[1]
  return `${count.value}${count.capped ? "+" : ""} published ${word}`
}

export async function HomeEntryCards() {
  const [charts, videos, articles] = await Promise.all([
    countOf(async () => (await listPublishedPeriods(db())).length),
    countOf(async () => (await listVideos(db(), { limit: LIST_CAP })).length),
    countOf(async () => (await listPublished(db(), LIST_CAP)).length),
  ])

  const entries = [
    {
      href: "/charts",
      title: "The Chart",
      description: "Ranked in the open, with every score explained.",
      label: countLabel(charts, ["chart period", "chart periods"], "No chart published yet."),
      status: charts.status,
    },
    {
      href: "/watch",
      title: "Watch",
      description: "Videos published with the artist's written consent.",
      label: countLabel(videos, ["video", "videos"], "No videos published yet."),
      status: videos.status,
    },
    {
      href: "/magazine",
      title: "Magazine",
      description: "Sourced reporting and essays, each checked by a second editor.",
      label: countLabel(articles, ["article", "articles"], "No articles published yet."),
      status: articles.status,
    },
  ]

  return <section className="entry-cards" aria-labelledby="entry-cards-title">
    <h2 id="entry-cards-title" className="entry-cards-title">Explore the archive</h2>
    <ul className="entry-card-list">
      {entries.map((entry) => <li key={entry.href}>
        <Link className="entry-card" href={entry.href}>
          <h3>{entry.title}</h3>
          <p>{entry.description}</p>
          <span className="entry-card-count" data-status={entry.status}>{entry.label} <ArrowUpRight size={13} aria-hidden="true" /></span>
        </Link>
      </li>)}
    </ul>
  </section>
}
