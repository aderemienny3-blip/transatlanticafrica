import Link from "next/link"

export default function NotFound() {
  return <main className="status-page">
    <p className="status-kicker">ERROR 404</p>
    <h1>This page is not on the map.</h1>
    <p>The link may be out of date, or the page may not exist yet.</p>
    <Link className="status-action" href="/">Back to the atlas</Link>
  </main>
}
