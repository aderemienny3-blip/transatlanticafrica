import Link from "next/link"
import { ArrowUpRight } from "lucide-react"
import { SubstackSubscribe } from "@/components/substack-subscribe"

const repositoryUrl = "https://github.com/aderemienny3-blip/transatlanticafrica"

export function SiteFooter() {
  return <footer className="site-footer">
    <div className="site-footer-meta">
      <span>TRANSATLANTIC AFRICA © 2026</span>
      <span>A SOURCE-LED FIELD GUIDE TO HIP-HOP</span>
      <span>AFRICA ↔ ATLANTIC</span>
      <Link href="/journal">JOURNAL <ArrowUpRight size={11} /></Link>
    </div>
    <nav className="legal-nav" aria-label="Standards, corrections and repository">
      <Link href="/standards">STANDARDS</Link>
      <Link href="/corrections">CORRECTIONS</Link>
      <Link href="/takedown">TAKEDOWN</Link>
      <a href={repositoryUrl} target="_blank" rel="noopener noreferrer">GITHUB REPOSITORY<span className="sr-only"> (opens in a new tab)</span></a>
    </nav>
    <div className="site-footer-subscribe">
      <span className="meta-label">FOLLOW THE DISPATCH</span>
      <SubstackSubscribe title="Subscribe to Transatlantic West Africa on Substack" className="substack-embed-footer" />
    </div>
  </footer>
}
