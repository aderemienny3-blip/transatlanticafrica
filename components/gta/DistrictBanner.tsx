'use client'

import { useEffect, useState } from 'react'
import { STATE_LABEL, type SceneState } from './types'

interface Props {
  city: string
  country: string
  state: SceneState
  /** How long the banner stays on screen, in ms. */
  duration?: number
}

/**
 * The zone name that slides in when you enter an area.
 * Place it inside the map container (which needs position: relative).
 * It re-triggers every time `city` changes.
 */
export function DistrictBanner({ city, country, state, duration = 3500 }: Props) {
  const [visible, setVisible] = useState(true)

  useEffect(() => {
    setVisible(true)
    const t = setTimeout(() => setVisible(false), duration)
    return () => clearTimeout(t)
  }, [city, duration])

  return (
    <div
      className={`gta-district gta-district--${state}${visible ? ' is-visible' : ''}`}
      role="status"
      aria-live="polite"
    >
      <span className="gta-district__country">{country}</span>
      <span className="gta-district__city">{city}</span>
      <span className="gta-district__state">{STATE_LABEL[state]}</span>
    </div>
  )
}
