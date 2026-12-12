"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useId, useState, type KeyboardEvent } from "react"
import { AudioLines, Menu, X } from "lucide-react"

type NavItem = { href: string; label: string }

const primaryLinks: NavItem[] = [
  { href: "/", label: "MAP" },
  { href: "/charts", label: "CHART" },
  { href: "/watch", label: "WATCH" },
  { href: "/magazine", label: "MAGAZINE" },
  { href: "/submit", label: "SUBMIT" },
  { href: "/standards", label: "STANDARDS" },
]

const accountLinks: NavItem[] = [
  { href: "/studio", label: "STUDIO" },
  { href: "/account", label: "ACCOUNT" },
]

function isActivePath(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`)
}

export function SiteNav() {
  const pathname = usePathname()
  const [menuOpen, setMenuOpen] = useState(false)
  const menuId = useId()

  const closeMenu = () => setMenuOpen(false)
  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") closeMenu()
  }
  const renderLink = (item: NavItem, onNavigate?: () => void) => <Link
    key={item.href}
    href={item.href}
    aria-current={isActivePath(pathname, item.href) ? "page" : undefined}
    onClick={onNavigate}
  >{item.label}</Link>

  return <header className="topbar" onKeyDown={handleKeyDown}>
    <Link className="brand" href="/" aria-label="Transatlantic Africa home">
      <span className="brand-mark"><AudioLines size={18} /></span>
      <span>TRANSATLANTIC<br className="brand-break" /><span className="brand-soft"> AFRICA</span></span>
      <span className="brand-period">.</span>
    </Link>
    <nav className="main-nav" aria-label="Main navigation">{primaryLinks.map((item) => renderLink(item))}</nav>
    <div className="top-actions">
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
