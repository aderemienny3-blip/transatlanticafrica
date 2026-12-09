"use client"

import Link from "next/link"

export function LoadingState({ title }: { title: string }) {
  return <main className="status-page" aria-busy="true">
    <p className="status-kicker">LOADING</p>
    <p role="status">{title}</p>
  </main>
}

export function SkeletonGrid({ title, count = 6 }: { title: string; count?: number }) {
  return <main className="status-page status-page-wide" aria-busy="true">
    <p className="status-kicker">LOADING</p>
    <p role="status">{title}</p>
    <div className="skeleton-grid" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => <div className="skeleton-card" key={index} />)}
    </div>
  </main>
}

export function ErrorState({ title, reset }: { title: string; reset: () => void }) {
  return <main className="status-page" role="alert">
    <p className="status-kicker">SOMETHING WENT WRONG</p>
    <h1>{title}</h1>
    <p>Try again. If the problem continues, return to the atlas.</p>
    <div className="status-actions">
      <button type="button" className="status-action" onClick={reset}>Try again</button>
      <Link className="status-action" href="/">Back to the atlas</Link>
    </div>
  </main>
}
