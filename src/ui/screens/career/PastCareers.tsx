import { Link } from 'react-router-dom'
import type { League } from '../../../engine/types'

/** Careers that ended before this one, in this same league (karma rebirth): name, how it ended, peak and length. */
export function PastCareers({ league }: { league: League }) {
  const past = league.pastCareers ?? []
  if (!past.length) return null
  return (
    <section className="stack cd-past" aria-label="Past careers" style={{ gap: '0.3rem' }}>
      <b>🔁 Past careers</b>
      {past.map((pc) => (
        <div key={pc.playerId} className="row muted" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
          <Link to={`/player/${pc.playerId}`}>{pc.summary.name}</Link>
          <span>{pc.ending?.title ?? 'Retired'}</span>
          <span>Peak <b className="num">{pc.summary.peakOvr}</b></span>
          <span>{pc.summary.seasons} season{pc.summary.seasons === 1 ? '' : 's'}</span>
        </div>
      ))}
    </section>
  )
}
