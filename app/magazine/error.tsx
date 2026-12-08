"use client"

import { ErrorState } from "@/components/status-state"

export default function MagazineError({ reset }: { reset: () => void }) {
  return <ErrorState title="The magazine could not load." reset={reset} />
}
