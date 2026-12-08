"use client"

import Link from "next/link"

export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main className="status-page" role="alert">
    <p className="status-kicker">SOMETHING WENT WRONG</p>
    <h1>This page could not load.</h1>
    <p>Try again. If the problem continues, return to the atlas.</p>
    <div className="status-actions">
      <button type="button" className="status-action" onClick={reset}>Try again</button>
      <Link className="status-action" href="/">Back to the atlas</Link>
    </div>
  </main>
}
