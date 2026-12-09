"use client"

import useSWR from "swr"

type SiteStatsData = {
  cities: { documented: number }
  artists: { verified: number }
  sourcesCited: number
}

const fetchStats = async (url: string): Promise<SiteStatsData> => {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Stats request failed with ${response.status}`)
  return response.json()
}

const formatCount = (value: number) => String(value).padStart(2, "0")

export function SiteStats() {
  const { data, error } = useSWR<SiteStatsData>("/api/stats", fetchStats)

  if (error || !data) return null

  return <div className="intro-foot">
    <span className="intro-stat"><strong>{formatCount(data.cities.documented)}</strong><small>CITIES DOCUMENTED</small></span>
    <span className="foot-divider" />
    <span className="intro-stat"><strong>{formatCount(data.artists.verified)}</strong><small>VERIFIED ARTISTS</small></span>
    <span className="foot-divider" />
    <span className="intro-stat"><strong>{formatCount(data.sourcesCited)}</strong><small>SOURCES CITED</small></span>
  </div>
}
