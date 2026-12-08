"use client"

import { ErrorState } from "@/components/status-state"

export default function WatchError({ reset }: { reset: () => void }) {
  return <ErrorState title="Watch could not load." reset={reset} />
}
