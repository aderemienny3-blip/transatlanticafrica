import type { AtlasStats } from './types'

/** GTA-style completion panel. Every number comes from data/generated/stats.json. */
export function CompletionHud({ stats }: { stats: AtlasStats }) {
  const { cities, artists, completionPercent, sourcesCited } = stats
  return (
    <section className="gta-panel gta-completion" aria-label="Atlas completion">
      <div className="gta-completion__head">
        <span className="gta-label">Atlas completion</span>
        <span className="gta-completion__pct">
          {completionPercent}
          <small>%</small>
        </span>
      </div>

      <div
        className="gta-meter"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={completionPercent}
        aria-label={`${cities.documented} of ${cities.total} scenes documented`}
      >
        <div className="gta-meter__fill" style={{ width: `${completionPercent}%` }} />
      </div>

      <div className="gta-completion__grid">
        <div className="gta-stat">
          <span className="gta-stat__value">
            {cities.documented}/{cities.total}
          </span>
          <span className="gta-label">Scenes documented</span>
        </div>
        <div className="gta-stat">
          <span className="gta-stat__value">{artists.verified}</span>
          <span className="gta-label">Verified artists</span>
        </div>
        <div className="gta-stat">
          <span className="gta-stat__value">{sourcesCited}</span>
          <span className="gta-label">Sources cited</span>
        </div>
      </div>

      <p className="gta-completion__rule">{stats.rule}</p>
    </section>
  )
}
