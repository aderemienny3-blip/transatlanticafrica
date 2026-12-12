import { HipHopAtlas } from "@/components/hip-hop-atlas"
import { HomeEntryCards } from "@/components/home-entry-cards"

export const revalidate = 3600

export default function Page() {
  return <HipHopAtlas entryCards={<HomeEntryCards />} />
}
