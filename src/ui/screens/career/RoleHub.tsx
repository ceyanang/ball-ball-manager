import { useState } from 'react'
import { ROLE_INFO, ROLE_ORDER, expectedMinutes, nextRoleNeeds, roleOf, trustOf } from '../../../engine/career/trust'
import type { League } from '../../../engine/types'
import { ROLE_MARKS, bandText, roleLine, spChips, trustArrow, versusAverage } from './careerUi'

/** "Your game" numbers: one box line in a grid. */
function StatGrid({ g }: { g: { min: number; pts: number; reb: number; ast: number; stl: number; blk: number; pm?: number; dfga?: number; dfgm?: number } }) {
  const cells: [string, string][] = [
    ['MIN', String(Math.round(g.min))], ['PTS', String(g.pts)], ['REB', String(g.reb)], ['AST', String(g.ast)],
    ['STL', String(g.stl)], ['BLK', String(g.blk)],
    ...(g.dfga !== undefined ? [['oFG', `${g.dfgm ?? 0}/${g.dfga}`] as [string, string]] : []),
    ['+/-', g.pm === undefined ? '–' : g.pm > 0 ? `+${g.pm}` : String(g.pm)],
  ]
  return (
    <div className="yg-stats" role="table" aria-label="Your box line">
      {cells.map(([k, v]) => (
        <div key={k} role="cell" className="yg-stat"><b className={k === '+/-' && g.pm !== undefined ? (g.pm > 0 ? 'yg-up' : g.pm < 0 ? 'yg-down' : '') : ''}>{v}</b><span>{k}</span></div>
      ))}
    </div>
  )
}

/** His last game: stats, impact score against his average, the SP it paid, and the role line. `gameId` pins it to one game. */
export function YourGameCard({ league, gameId, compact = false }: { league: League; gameId?: string; compact?: boolean }) {
  const c = league.career
  const g = c?.lastGame
  if (!c || c.status !== 'active' || !g || (gameId && g.gameId !== gameId)) return null
  const sp = c.lastGameSp
  const vs = versusAverage(g.gameScore, g.average)
  const chips = sp ? spChips(sp) : []
  return (
    <div className={`yg${compact ? ' yg-compact' : ''}`} aria-label="Your game">
      <div className="yg-head"><b>⭐ {compact ? 'Last game' : 'Your game'}</b><span className={`yg-vs yg-${vs.tone}`}>Impact <b className="num">{g.gameScore.toFixed(1)}</b> · {vs.label}</span></div>
      <StatGrid g={g} />
      {chips.length > 0 && (
        <div className="yg-chips" aria-label={`${sp!.total} skill points earned`}>
          <span className="yg-chip yg-total">+{sp!.total} SP</span>
          {chips.map((t) => <span key={t} className="yg-chip">{t}</span>)}
        </div>
      )}
      <div className="yg-role">{roleLine(g.role, g.min, g.trustDelta)}</div>
    </div>
  )
}

/** Trust bar with a tick at every role boundary. */
function TrustMeter({ score }: { score: number }) {
  return (
    <div className="rh-meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(score)} aria-label="Coach trust">
      <span className="dev-bar"><span style={{ width: `${Math.max(2, score)}%`, background: 'var(--accent)' }} /></span>
      {ROLE_MARKS.map((m) => <i key={m} style={{ left: `${m}%` }} aria-hidden="true" />)}
    </div>
  )
}

/** Role badge, trust meter, minutes band and the next step; the badge opens "why these minutes". */
export function RoleHub({ league }: { league: League }) {
  const [open, setOpen] = useState(false)
  const c = league.career
  if (!c || c.status !== 'active') return null
  const role = roleOf(league), info = ROLE_INFO[role]
  const trust = trustOf(league)
  const mins = expectedMinutes(league)
  const nx = nextRoleNeeds(league)
  const recent = c.trust?.recentMin ?? []
  const g = c.lastGame
  const nextText = nx.next
    ? nx.needs > 0 ? `${ROLE_INFO[nx.next].emoji} ${ROLE_INFO[nx.next].label}: about ${nx.needs} more trust` : `${ROLE_INFO[nx.next].emoji} ${ROLE_INFO[nx.next].label}: you’ve earned it, the coach just needs a few more games`
    : 'You’re at the top of the ladder'
  return (
    <div className="rh">
      <div className="rh-top">
        <button className="rh-badge" aria-expanded={open} aria-controls="rh-why" onClick={() => setOpen((o) => !o)}>
          <span aria-hidden="true">{info.emoji}</span> {info.label} <span className="rh-q" aria-hidden="true">{open ? '▴' : 'ⓘ'}</span>
        </button>
        <span className="rh-min"><b className="num">~{Math.round(mins)}</b> min/game <span className="muted">({bandText(role)})</span></span>
      </div>
      <TrustMeter score={trust} />
      <div className="rh-next"><span className="muted">To move up:</span> {nextText}</div>
      {open && (
        <div id="rh-why" className="rh-why" role="region" aria-label="Why these minutes">
          <b>Why these minutes</b>
          <p className="muted">Your coach plays you by trust ({Math.round(trust)}/100). It moves up when you out-rate the players ahead of you at your spot and when you beat your own average impact, and drifts down when you don’t. Impact counts defense (steals, blocks, +/-), passing and rebounding about as much as scoring.</p>
          {nx.reasons.length > 0 && <ul className="rh-reasons">{nx.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
          <div className="rh-ladder" role="list">
            {[...ROLE_ORDER].reverse().map((id) => {
              const r = ROLE_INFO[id]
              return (
                <div key={id} role="listitem" className={`rh-rung${id === role ? ' on' : ''}`} aria-current={id === role ? 'true' : undefined}>
                  <span>{r.emoji} {r.label}</span><span className="num">{bandText(id)}</span><span className="muted num">trust {r.trust[0]}+</span>
                </div>
              )
            })}
          </div>
          {recent.length > 0 && (
            <>
              <b>Your last {recent.length} game{recent.length === 1 ? '' : 's'}</b>
              <div className="rh-recent" aria-label={`Minutes: ${recent.map(Math.round).join(', ')}`}>
                {recent.map((m, i) => (
                  <span key={i} className="rh-bar"><i style={{ height: `${Math.min(100, (m / 40) * 100)}%` }} /><small className="num">{Math.round(m)}</small></span>
                ))}
              </div>
            </>
          )}
          {g && <div className="muted rh-foot">Last night: trust {trustArrow(g.trustDelta)} ({versusAverage(g.gameScore, g.average).label}).</div>}
        </div>
      )}
    </div>
  )
}
