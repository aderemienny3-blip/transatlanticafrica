import type { ChartData, ChartEntry } from './types'

interface Method {
  version: string
  summary: string
  weights: Record<string, number>
  confidence: { minToRank: number }
}

const COMPONENT_LABEL: Record<string, string> = {
  reach: 'Reach',
  momentum: 'Momentum',
  live: 'Live',
  press: 'Press',
  archive: 'Documentation',
}
const COMPONENT_HELP: Record<string, string> = {
  reach: 'Plays and views across platforms, weighted toward where African audiences listen.',
  momentum: 'Growth compared with last month. Suspicious spikes are capped.',
  live: 'Shows played in the period.',
  press: 'Press mentions in the period.',
  archive: 'How well the artist is documented in our archive, by independent outlet.',
}

const confidenceLabel = (c: number) => (c >= 0.8 ? 'High' : c >= 0.6 ? 'Medium' : 'Low')

function Movement({ value }: { value: ChartEntry['movement'] }) {
  if (value === null) return <span className="chart-move chart-move--none" aria-label="No previous chart">–</span>
  if (value === 'new') return <span className="chart-move chart-move--new" aria-label="New entry">NEW</span>
  if (value === 0) return <span className="chart-move chart-move--none" aria-label="No change">=</span>
  return value > 0
    ? <span className="chart-move chart-move--up" aria-label={`Up ${value}`}>▲{value}</span>
    : <span className="chart-move chart-move--down" aria-label={`Down ${Math.abs(value)}`}>▼{Math.abs(value)}</span>
}

export function ChartBoard({ chart, method }: { chart: ChartData; method: Method }) {
  return (
    <div className="chart-board">
      {chart.synthetic && (
        <p className="chart-banner chart-banner--warn" role="note">
          SAMPLE DATA. These artists and numbers are made up for a demo. This is not a real chart.
        </p>
      )}

      {chart.status !== 'ok' ? (
        <section className="chart-empty gta-panel" aria-live="polite">
          <span className="chart-label">Chart not live yet</span>
          <h2>No chart is published for {chart.period}.</h2>
          <p>{chart.message ?? 'The chart appears once real signal data has been imported and checked.'}</p>
          <p className="chart-dim">
            We would rather show nothing than show a ranking we cannot defend. The rules below are fixed in advance,
            so anyone can check how every future chart was built.
          </p>
        </section>
      ) : (
        <>
          <p className="chart-meta">
            <span>PERIOD {chart.period}</span>
            <span>METHODOLOGY v{chart.methodologyVersion}</span>
            <span>{chart.entries.length} RANKED</span>
            {chart.unranked.length > 0 && <span>{chart.unranked.length} NOT RANKED (LOW CONFIDENCE)</span>}
          </p>

          <table className="chart-table">
            <caption className="chart-visually-hidden">Transatlantic Africa chart for {chart.period}</caption>
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col"><span className="chart-visually-hidden">Movement</span></th>
                <th scope="col">Artist</th>
                <th scope="col">Score</th>
                <th scope="col">Confidence</th>
              </tr>
            </thead>
            <tbody>
              {chart.entries.map((e) => (
                <tr key={e.artistId} className={e.rank <= 3 ? 'chart-row chart-row--top' : 'chart-row'}>
                  <td className="chart-rank">{e.rank}</td>
                  <td><Movement value={e.movement} /></td>
                  <td>
                    <details>
                      <summary>
                        <span className="chart-name">{e.name}</span>
                        <span className="chart-place">{[e.city, e.country].filter(Boolean).join(' · ')}</span>
                        {e.underReview && <span className="chart-badge chart-badge--review">Under review</span>}
                        {e.archiveStatus !== 'verified' && <span className="chart-badge">Needs verification</span>}
                      </summary>
                      <dl className="chart-breakdown">
                        {Object.entries(e.components).map(([k, v]) => (
                          <div key={k}>
                            <dt>{COMPONENT_LABEL[k] ?? k}<small>{COMPONENT_HELP[k]}</small></dt>
                            <dd>
                              <span className="chart-bar" aria-hidden="true"><i style={{ width: `${v}%` }} /></span>
                              <span>{v}</span>
                            </dd>
                          </div>
                        ))}
                        <div><dt>Platforms<small>Where the reach data comes from.</small></dt><dd>{e.platforms.join(', ')}</dd></div>
                        {e.flags.length > 0 && <div><dt>Integrity flags<small>Why the chart treated some data with caution.</small></dt><dd>{e.flags.join(', ')}</dd></div>}
                      </dl>
                    </details>
                  </td>
                  <td className="chart-score">
                    <span className="chart-bar" aria-hidden="true"><i style={{ width: `${e.score}%` }} /></span>
                    <strong>{e.score.toFixed(1)}</strong>
                  </td>
                  <td><span className={`chart-conf chart-conf--${confidenceLabel(e.confidence).toLowerCase()}`}>{confidenceLabel(e.confidence)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <section className="chart-method" aria-labelledby="chart-method-h">
        <h2 id="chart-method-h">How the chart works</h2>
        <p>{method.summary}</p>
        <ul>
          {Object.entries(method.weights).map(([k, w]) => (
            <li key={k}><strong>{COMPONENT_LABEL[k] ?? k} · {Math.round(w * 100)}%</strong> {COMPONENT_HELP[k]}</li>
          ))}
        </ul>
        <p className="chart-dim">
          Every score comes with a confidence rating. Data from official exports counts fully; unsourced manual entries count
          less; sudden spikes and copy-pasted numbers are flagged and capped. An artist is only ranked when confidence is at
          least {method.confidence.minToRank}. Published charts are permanent and are never edited after the fact.
        </p>
      </section>
    </div>
  )
}
