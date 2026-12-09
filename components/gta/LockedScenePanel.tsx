import type { AtlasCity } from './types'

interface Props {
  city: AtlasCity
  /** Where "Suggest a source" should go: your submit form or About & Method page. */
  submitHref?: string
}

/**
 * Shown instead of any scene content when a city isn't documented yet.
 * This is the honest empty state: no invented artists, eras or venues.
 */
export function LockedScenePanel({ city, submitHref = '#submit' }: Props) {
  const inProgress = city.state === 'in-progress'
  return (
    <section className={`gta-panel gta-locked gta-locked--${city.state}`} aria-label={`${city.city} scene status`}>
      <span className="gta-label gta-locked__tag">{inProgress ? 'Research in progress' : 'Area locked'}</span>
      <h3 className="gta-locked__title">
        {city.city}
        <span className="gta-label"> · {city.country}</span>
      </h3>
      <p className="gta-locked__text">
        {inProgress
          ? `We have ${city.artists.sourced} sourced ${city.artists.sourced === 1 ? 'entry' : 'entries'} for ${city.city} so far, not enough to publish the scene yet.`
          : `We haven't documented ${city.city}'s scene yet. This atlas only publishes what we can source, so nothing is shown until it's researched.`}
      </p>
      <a className="gta-button" href={submitHref}>
        Suggest a source
      </a>
    </section>
  )
}
