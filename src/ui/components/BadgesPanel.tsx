import { useState } from 'react'
import { Link } from 'react-router-dom'
import { BADGE_IDS, BADGES, GROUP_NAME, TIER_NAME, type BadgeGroup } from '../../engine/badges/catalog'
import { badgeBudget, pointsUsed } from '../../engine/badges/budget'
import { badgesOf } from '../../engine/badges/seed'
import type { League, Player } from '../../engine/types'
import { badgeWhy, isNewBadge, seasonsWithTally, teamZoneSplits, ZONE_LABEL, zoneSplits, type ZoneSplits } from '../badgeView'
import { ovrOf } from '../util'
import { BadgeChip } from './BadgeChip'

const GROUPS: BadgeGroup[] = ['finishing', 'shooting', 'playmaking', 'defense']

/** Player page: badges grouped, the points line, NEW marks, and a tap/hover explanation per badge. */
export function BadgesPanel({ league, p }: { league: League; p: Player }) {
  const b = badgesOf(p)
  const used = pointsUsed(b), budget = badgeBudget(ovrOf(p))
  const [open, setOpen] = useState<string | null>(null)
  const held = BADGE_IDS.filter((id) => b.held[id])
  return (
    <section className="panel stack">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
        <h2>Badges</h2>
        <span className="muted" title="Badge points used / what his overall allows. Bronze 1, Silver 2, Gold 4, Hall of Fame 8.">Badge points {used} / {budget}</span>
      </div>
      {!held.length && <p className="muted" style={{ margin: 0 }}>No badges yet. They are earned from results.</p>}
      <div className="badge-groups">
        {GROUPS.map((g) => {
          const ids = held.filter((id) => BADGES[id].group === g).sort((x, y) => b.held[y]! - b.held[x]!)
          if (!ids.length) return null
          return (
            <div key={g} className="badge-group">
              <h3>{GROUP_NAME[g]}</h3>
              <div className="badge-list">
                {ids.map((id) => (
                  <div key={id} className="badge-item">
                    <button className="plain-btn" onClick={() => setOpen(open === id ? null : id)} aria-expanded={open === id} style={{ textAlign: 'left' }}>
                      <BadgeChip id={id} tier={b.held[id]!} named isNew={isNewBadge(league, p.id, id)} />
                    </button>
                    {open === id && <span className="badge-why">{TIER_NAME[b.held[id]!]}: {BADGES[id].what} {badgeWhy(league, p, id)}.</span>}
                  </div>
                ))}
              </div>
            </div>
          )
        })}
      </div>
      <p className="muted" style={{ margin: 0, fontSize: '0.82rem' }}>
        Tap a badge for what it does and what earned it. <Link className="link" to="/badges">All badges</Link>
        {used > budget && ' · Over budget after a dip in overall: he keeps them all but earns nothing new until he is back under.'}
      </p>
    </section>
  )
}

const pct = (v: number | null) => (v === null ? '—' : (v * 100).toFixed(1))

/** Shot-zone splits from the badge tally, per season or for the career. */
export function ShotZones({ league, p, playoffs = false }: { league: League; p: Player; playoffs?: boolean }) {
  const seasons = seasonsWithTally(league, p.id, playoffs)
  const [season, setSeason] = useState<number | 'career'>(seasons[0] ?? league.season)
  const s = zoneSplits(league, p.id, season, playoffs)
  return (
    <div className="stack" style={{ gap: '0.4rem' }}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: '0.4rem' }}>
        <h2>Shot zones</h2>
        {seasons.length > 0 && (
          <select value={String(season)} onChange={(e) => setSeason(e.target.value === 'career' ? 'career' : Number(e.target.value))} aria-label="Season">
            {seasons.map((x) => <option key={x} value={x}>Season {x}</option>)}
            {seasons.length > 1 && <option value="career">Career</option>}
          </select>
        )}
      </div>
      {!seasons.length ? <p className="muted" style={{ margin: 0 }}>No shot data yet.</p> : <ZoneTable s={s} />}
    </div>
  )
}

/** The zone table itself (FGM / FGA / FG% / share assisted, plus clutch). */
export function ZoneTable({ s }: { s: ZoneSplits }) {
  return (
    <div className="table-wrap">
      <table className="stats">
        <thead><tr><th className="left">Zone</th><th>FGM</th><th>FGA</th><th>FG%</th><th title="Share of makes that were assisted">%Ast</th></tr></thead>
        <tbody>
          {s.zones.map((z) => (
            <tr key={z.zone}><td className="left">{ZONE_LABEL[z.zone]}</td><td>{z.fgm}</td><td>{z.fga}</td><td>{pct(z.pct)}</td><td>{pct(z.astPct)}</td></tr>
          ))}
          <tr><td className="left" title="Last 5 minutes of the 4th within 5 points, or overtime">Clutch</td><td>{s.clutch.fgm}</td><td>{s.clutch.fga}</td><td>{pct(s.clutch.pct)}</td><td>—</td></tr>
        </tbody>
      </table>
    </div>
  )
}

/** Team page: this season's shot zones. */
export function TeamShotZones({ league, teamId }: { league: League; teamId: string }) {
  const s = teamZoneSplits(league, teamId, league.season)
  if (!s.zones.some((z) => z.fga)) return null
  return (
    <section className="panel stack">
      <h2>Shot zones · season {league.season}</h2>
      <ZoneTable s={s} />
    </section>
  )
}
