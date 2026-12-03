interface Props {
  sources: { url: string }[]
  max?: number
}

const STREAMING = ['spotify.com', 'youtube.com', 'youtu.be', 'audiomack.com', 'music.apple.com', 'deezer.com', 'soundcloud.com', 'boomplay.com', 'tidal.com']
const REFERENCE_ONLY = ['openstreetmap.org']
const SECOND_LEVEL = new Set(['co.uk', 'org.uk', 'com.ng', 'org.ng', 'co.za', 'org.za', 'com.gh', 'co.ke', 'co.tz', 'co.ug', 'com.au', 'com.br', 'co.zw', 'com.eg'])

function outletOf(url: string): string | null {
  try {
    const labels = new URL(url).hostname.replace(/^www\./, '').split('.')
    if (labels.length <= 2) return labels.join('.')
    const lastTwo = labels.slice(-2).join('.')
    return SECOND_LEVEL.has(lastTwo) ? labels.slice(-3).join('.') : lastTwo
  } catch {
    return null
  }
}

const inList = (outlet: string, list: string[]) => list.some((h) => outlet === h || outlet.endsWith('.' + h))

/**
 * Wanted-level style meter, but for evidence: one star per independent outlet
 * (streaming pages and map references don't count).
 */
export function SourceStars({ sources, max = 5 }: Props) {
  const outlets = new Set(
    sources
      .map((s) => outletOf(s.url))
      .filter((o): o is string => !!o && !inList(o, STREAMING) && !inList(o, REFERENCE_ONLY)),
  )
  const level = Math.min(outlets.size, max)
  return (
    <span
      className="gta-stars"
      role="img"
      aria-label={`Source level ${level} of ${max}: ${outlets.size} independent ${outlets.size === 1 ? 'outlet' : 'outlets'}`}
    >
      <span className="gta-label">Source level</span>
      <span className="gta-stars__row" aria-hidden="true">
        {Array.from({ length: max }, (_, i) => (
          <span key={i} className={`gta-star${i < level ? ' is-on' : ''}`} />
        ))}
      </span>
    </span>
  )
}
