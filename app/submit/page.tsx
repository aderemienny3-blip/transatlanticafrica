import { SiteFooter } from "@/components/site-footer"
import { SubmitForm } from "@/components/backend/SubmitForm"

export const metadata = {
  title: "Submit an artist | Transatlantic Africa",
  description: "Know an artist or scene the archive is missing? Send it with sources.",
}

export default function SubmitPage() {
  return <main className="method-page">
    <section className="method-hero">
      <p className="kicker"><span className="live-dot" /> SUBMIT</p>
      <h1>Add to the record.<br /><em>Bring sources.</em></h1>
      <p className="method-lead">Nothing goes on the map without evidence. Tell us who they are and where we can read about them.</p>
    </section>
    <section className="method-content"><SubmitForm /></section>
    <SiteFooter />
  </main>
}
