import { SkeletonGrid } from "@/components/status-state"

export default function MagazineLoading() {
  return <SkeletonGrid title="Loading articles." count={4} />
}
