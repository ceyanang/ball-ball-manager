import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ladder, type LadderKind } from '../../engine/stories/ladders'
import { SubNav } from '../components/SubNav'
import { Face } from '../face/Face'
import { LEAGUE_SUBNAV } from '../nav'
import { useStore } from '../store'
import { fullName } from '../util'

const TABS: [LadderKind, string, string][] = [
  ['mvp', '🏆 MVP ladder', 'Who is leading the MVP race right now.'],
  ['rookie', '🌱 Rookie ladder', 'Who is leading the Rookie of the Year race right now.'],
]

const arrow = (m: number | null) =>
  m === null ? <span className="muted" title="New on the ladder">NEW</span>
    : m > 0 ? <span style={{ color: 'var(--win)', fontWeight: 700 }}>▲{m}</span>
    : m < 0 ? <span style={{ color: 'var(--loss)', fontWeight: 700 }}>▼{-m}</span>
    : <span className="muted">–</span>

export function Ladders() {
  const league = useStore((s) => s.league)!
  const [kind, setKind] = useState<LadderKind>('mvp')
  const lad = ladder(league, kind, 10)
  const tab = TABS.find((t) => t[0] === kind)!
  return (
    <div className="stack">
      <SubNav items={LEAGUE_SUBNAV} label="League sections" />
      <h1>Ladders</h1>
      <div className="row" role="tablist" style={{ gap: '0.5rem' }}>
        {TABS.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={kind === k} className="btn" style={kind === k ? { borderColor: 'var(--accent)' } : undefined} onClick={() => setKind(k)}>{label}</button>
        ))}
      </div>
      <p className="muted" style={{ margin: 0 }}>{tab[2]} Arrows show movement since a week ago.</p>
      {lad.rows.length === 0 && <p className="muted">Nobody qualifies yet — check back after a few games.</p>}
      <section className="panel stack" aria-label={tab[1]}>
        {lad.rows.map((r) => {
          const p = league.players[r.playerId]
          const t = league.teams[r.teamId]
          return (
            <div key={r.playerId} className="row" style={{ gap: '0.75rem', alignItems: 'center' }}>
              <b style={{ width: '1.4rem', textAlign: 'right' }}>{r.rank}</b>
              <Link to={`/player/${p.id}`} aria-label={fullName(p)} style={{ display: 'inline-flex' }}>
                <Face seed={p.faceSeed} age={p.age} look={p.face} colors={t.colors} size={r.rank === 1 ? 44 : 32} />
              </Link>
              <span style={{ flex: 1, minWidth: 0 }}>
                <Link className="link" to={`/player/${p.id}`}>{fullName(p)}</Link>{' '}
                <Link className="link muted" to={`/team/${t.id}`}>{t.abbrev}</Link>
                <div className="muted" style={{ fontSize: '0.8rem' }}>{r.line}</div>
              </span>
              <span style={{ minWidth: '2.2rem', textAlign: 'right' }}>{arrow(r.move)}</span>
            </div>
          )
        })}
      </section>
    </div>
  )
}
