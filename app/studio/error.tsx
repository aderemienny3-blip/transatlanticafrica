"use client"

import { ErrorState } from "@/components/status-state"

export default function StudioError({ reset }: { reset: () => void }) {
  return <ErrorState title="The studio could not load." reset={reset} />
}
