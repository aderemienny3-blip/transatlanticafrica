"use client"

import { ErrorState } from "@/components/status-state"

export default function ChartsError({ reset }: { reset: () => void }) {
  return <ErrorState title="The chart could not load." reset={reset} />
}
