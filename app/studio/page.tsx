import { PageShell } from "@/components/backend/PageShell"
import { Studio } from "@/components/video/Studio"
export const metadata = { title: "Studio | Transatlantic Africa", robots: { index: false, follow: false } }
export default function StudioPage() {
  return <PageShell kicker="STUDIO" title={<>Your channel,<br /><em>your rights.</em></>} lead="Upload, publish, add captions, go live and see real numbers. Nothing goes public without cleared rights."><Studio /></PageShell>
}
