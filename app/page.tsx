import { HipHopAtlas } from "@/components/hip-hop-atlas"
import { HomeEntryCards } from "@/components/home-entry-cards"
import stats from "@/data/generated/stats.json"

export const revalidate = 3600

export default function Page() {
  return <HipHopAtlas stats={stats} entryCards={<HomeEntryCards />} />
}
