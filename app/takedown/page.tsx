import { PageShell } from "@/components/backend/PageShell"
import { TakedownForm } from "@/components/backend/TakedownForm"
export const metadata = { title: "Corrections and takedowns | Transatlantic Africa", description: "Report a mistake or ask for a change." }
export default function TakedownPage() {
  return <PageShell kicker="CORRECT THE RECORD" title={<>Something wrong?<br /><em>Tell us.</em></>} lead="If you are an artist, manager or reader and something here is wrong, or you want an entry changed or removed, tell us.">
    <TakedownForm />
  </PageShell>
}
