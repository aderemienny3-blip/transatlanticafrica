"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useId, useState, type KeyboardEvent, type ReactNode } from "react"
import { AudioLines, Menu, X } from "lucide-react"

type NavItem = { href: string; label: string; frenchLabel?: string }

const primaryLinks: NavItem[] = [
  { href: "/", label: "ATLAS", frenchLabel: "L’ATLAS" },
  { href: "/charts", label: "CHART" },
  { href: "/watch", label: "WATCH" },
  { href: "/magazine", label: "MAGAZINE" },
  { href: "/journal", label: "JOURNAL" },
  { href: "/submit", label: "SUBMIT", frenchLabel: "PROPOSER" },
]

const accountLinks: NavItem[] = [
  { href: "/studio", label: "STUDIO" },
  { href: "/account", label: "ACCOUNT" },
]

type SiteNavProps = {
  actions?: ReactNode
  french?: boolean
}

function isActivePath(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`)
}

export function SiteNav({ actions, french = false }: SiteNavProps) {
  const pathname = usePathname()
  const [menuOpen, setMenuOpen] = useState(false)
  const menuId = useId()

  const closeMenu = () => setMenuOpen(false)
  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") closeMenu()
  }

  const renderLink = (item: NavItem, onNavigate?: () => void) => {
    const active = isActivePath(pathname, item.href)
    return <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} onClick={onNavigate}>
      {(french && item.frenchLabel) || item.label}
    </Link>
  }

  return <header className="topbar" onKeyDown={handleKeyDown}>
    <Link className="brand" href="/" aria-label="Transatlantic Africa home">
      <span className="brand-mark"><AudioLines size={18} /></span>
      <span>TRANSATLANTIC<br className="brand-break" /><span className="brand-soft"> AFRICA</span></span>
      <span className="brand-period">.</span>
    </Link>
    <nav className="main-nav" aria-label="Main navigation">{primaryLinks.map((item) => renderLink(item))}</nav>
    <div className="top-actions">
      {actions}
      <nav className="account-nav" aria-label="Account navigation">{accountLinks.map((item) => renderLink(item))}</nav>
      <button
        type="button"
        className="mobile-menu"
        aria-controls={menuId}
        aria-expanded={menuOpen}
        aria-label={menuOpen ? "Close menu" : "Open menu"}
        onClick={() => setMenuOpen((open) => !open)}
      >
        {menuOpen ? <X size={18} /> : <Menu size={18} />}
      </button>
    </div>
    {menuOpen && <nav id={menuId} className="mobile-nav-panel" aria-label="Mobile navigation">
      {[...primaryLinks, ...accountLinks].map((item) => renderLink(item, closeMenu))}
    </nav>}
  </header>
}
