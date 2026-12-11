import { canEnterPrime, PRIME, primeStrength } from '../../../engine/career/prime'
import type { League } from '../../../engine/types'
import { useStore } from '../../store'

/** "−3 age" next to a skill's ceiling: points age took off it for good. */
export function CeilingNote({ lost }: { lost: number }) {
  if (!lost) return null
  return <span className="muted" title="Lost to age for good: no training can buy these back"> −{lost} age</span>
}

/** Enter your prime: the card on the Development screen (props-only, so tests can render it). */
export function PrimeCardView({ league, busy, enter }: { league: League; busy: boolean; enter: () => void }) {
  const c = league.career
  if (!c) return null
  const p = league.players[c.playerId]
  const s = c.prime
  if (s) {
    const over = s.ended || league.season > s.endSeason
    const fading = over && primeStrength(league) > 0
    return (
      <div className="panel row" style={{ justifyContent: 'space-between', gap: '0.5rem' }}>
        <span>🔥 <b>{fading ? `Prime easing off (${Math.round(primeStrength(league) * 100)}% boost)` : over ? 'Prime ended' : `Prime until season ${s.endSeason}`}</b>
          <span className="muted"> · entered at {s.startAge}{!over && s.startAge + PRIME.years - 1 >= 30 ? ' · leaving it after 29 costs you' : ''}</span></span>
      </div>
    )
  }
  if (p.age > PRIME.maxAge || c.status !== 'active') return null
  if (p.age < PRIME.minAge) return null
  const check = canEnterPrime(league)
  return (
    <div className="panel row" style={{ justifyContent: 'space-between', gap: '0.5rem', alignItems: 'center' }}>
      <span>🔥 <b>Enter your prime</b> <span className="muted">· {PRIME.years} seasons of a big in-game boost, once per career (ages {PRIME.minAge}–{PRIME.maxAge}). A prime that runs past 29 hits hard when it ends.</span></span>
      <button className="btn btn-primary" disabled={busy || !check.ok} title={check.ok ? undefined : check.reason} onClick={enter}>{PRIME.cost} SP</button>
    </div>
  )
}

export function PrimeCard() {
  const league = useStore((s) => s.league)!
  const busy = useStore((s) => s.busy)
  const move = useStore((s) => s.move)
  return <PrimeCardView league={league} busy={busy} enter={() => void move({ op: 'careerEnterPrime' }, { career: true })} />
}
