import { LABEL_TEXT, teamLabel } from '../../../engine/career/agentTeams'
import type { League } from '../../../engine/types'
import { teamFull } from '../../util'
import { useStore } from '../../store'

/** The trade choice the Agent brings: shown over everything, and the calendar holds until he picks or declines. */
export function AgentOffers() {
  const league = useStore((s) => s.league)
  const busy = useStore((s) => s.busy)
  const move = useStore((s) => s.move)
  return (
    <AgentOffersView
      league={league} busy={busy}
      pick={(index) => void move({ op: 'careerPickTradeOffer', index }, { career: true })}
      decline={() => void move({ op: 'careerDeclineTradeOffers' }, { career: true })}
    />
  )
}

/** The pop-up itself, with its inputs passed in (so it renders without the store). */
export function AgentOffersView({ league, busy, pick, decline }: { league: League | null; busy: boolean; pick: (index: number) => void; decline: () => void }) {
  const offers = league?.career?.agent?.tradeOffers
  if (!league || !offers?.length) return null
  return (
    <div role="dialog" aria-modal="true" aria-label="Trade offers" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'grid', placeItems: 'center', zIndex: 50, padding: '1rem', overflowY: 'auto' }}>
      <div className="panel stack" style={{ maxWidth: '34rem', width: '100%' }}>
        <h2 style={{ margin: 0 }}>Your agent has offers</h2>
        <p className="muted" style={{ margin: 0 }}>Pick where you want to go, or stay put. The calendar waits for you.</p>
        <div className="stack">
          {offers.map((o, i) => (
            <div key={i} className="row" style={{ justifyContent: 'space-between', gap: '1rem', alignItems: 'center' }}>
              <span><b>{teamFull(league.teams[o.toTeamId])}</b> <span className="muted">· {LABEL_TEXT[teamLabel(league, o.toTeamId)]}</span><br /><span className="muted">{o.text}</span></span>
              <button className="btn btn-primary" disabled={busy} onClick={() => pick(i)}>Accept</button>
            </div>
          ))}
        </div>
        <button className="btn" disabled={busy} onClick={decline}>Decline all</button>
      </div>
    </div>
  )
}
