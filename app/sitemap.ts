import type { MetadataRoute } from "next"

const siteUrl = "https://transatlanticafrica.vercel.app"
const changeFrequency = "weekly" as const

const staticRoutes: { path: string; priority: number }[] = [
  { path: "", priority: 1 },
  { path: "/charts", priority: 0.8 },
  { path: "/watch", priority: 0.8 },
  { path: "/magazine", priority: 0.8 },
  { path: "/journal", priority: 0.7 },
  { path: "/standards", priority: 0.5 },
  { path: "/corrections", priority: 0.5 },
  { path: "/submit", priority: 0.5 },
]

export default function sitemap(): MetadataRoute.Sitemap {
  return staticRoutes.map(({ path, priority }) => ({
    url: `${siteUrl}${path}`,
    changeFrequency,
    priority,
  }))
}
