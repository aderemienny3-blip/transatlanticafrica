import { Analytics } from '@vercel/analytics/next'
import { SiteNav } from '@/components/site-nav'
import type { Metadata, Viewport } from 'next'
import './globals.css'

export const metadata: Metadata = {
  metadataBase: new URL('https://transatlanticafrica.vercel.app'),
  title: 'Transatlantic Africa | A Living Hip-Hop Atlas',
  description: 'A source-led atlas documenting hip-hop across Africa and its two-way exchange with the wider Atlantic world.',
  openGraph: {
    title: 'Transatlantic Africa | A Living Hip-Hop Atlas',
    description: 'A source-led atlas documenting hip-hop across Africa and its two-way exchange with the wider Atlantic world.',
    siteName: 'Transatlantic Africa',
    url: '/',
    type: 'website',
  },
  twitter: {
    card: 'summary',
    title: 'Transatlantic Africa | A Living Hip-Hop Atlas',
    description: 'A source-led atlas documenting hip-hop across Africa and its two-way exchange with the wider Atlantic world.',
  },
  generator: 'Transatlantic Africa',
  icons: {
    icon: [
      {
        url: '/icon-light-32x32.png',
        media: '(prefers-color-scheme: light)',
      },
      {
        url: '/icon-dark-32x32.png',
        media: '(prefers-color-scheme: dark)',
      },
      {
        url: '/icon.svg',
        type: 'image/svg+xml',
      },
    ],
    apple: '/apple-icon.png',
  },
}

export const viewport: Viewport = {
  colorScheme: 'light dark',
  themeColor: '#10120f',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=Manrope:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
      </head>
      <body className="antialiased">
        <a className="skip-link" href="#main-content">Skip to content</a>
        <SiteNav />
        <div id="main-content" tabIndex={-1}>{children}</div>
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
