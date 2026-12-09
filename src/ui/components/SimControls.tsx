import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { committed } from '../../engine/gm/cap'
import { userSeries } from '../../engine/season/advance'
import { ROSTER_MAX, ROSTER_MIN } from '../../engine/constants'
import type { League } from '../../engine/types'
import { useStore } from '../store'
import { nextGame, teamGames, winLoss } from '../util'
import { Icon } from './Icon'
import { Sheet } from './Sheet'

/** The user can't sim with an illegal roster (spec §10). */
export function rosterProblem(l: League): string | null {
  const n = committed(l, l.userTeamId).length
  if (n < ROSTER_MIN) return `You need ${ROSTER_MIN} players to play (you have ${n}).`
  if (n > ROSTER_MAX) return `You have ${n} players; the max is ${ROSTER_MAX}.`
  return null
}

/** Sims seven days, then sums up the user's week ("Week: 2–3") unless something more important is being shown. */
async function simWeek(sim: (cmd: { type: 'simDays'; days: number }) => Promise<void>) {
  const before = useStore.getState().league
  if (!before) return
  const played = (l: League) => new Set(teamGames(l, l.userTeamId).filter((g) => g.result).map((g) => g.id))
  const seen = played(before)
  await sim({ type: 'simDays', days: 7 })
  const s = useStore.getState()
  if (!s.league || s.league === before || s.notice || s.error || s.watch) return
  const week = teamGames(s.league, s.league.userTeamId).filter((g) => g.result && !seen.has(g.id))
  const { w, l } = winLoss(week, s.league.userTeamId)
  useStore.setState({ notice: week.length ? `Week: ${w}–${l}` : 'Week done — no games for you this week.' })
}

/** What the sim buttons need from a league that doesn't change between sims; derived once per league object, not per button. */
interface SimInfo { problem: string | null; playsToday: boolean; hasSeries: boolean }
const simInfoCache = new WeakMap<League, SimInfo>()
function simInfoOf(l: League): SimInfo {
  let i = simInfoCache.get(l)
  if (!i) {
    i = {
      problem: rosterProblem(l),
      playsToday: nextGame(l, l.userTeamId)?.day === l.day,
      hasSeries: l.phase === 'playoffs' && !!userSeries(l),
    }
    simInfoCache.set(l, i)
  }
  return i
}

type SimAction = { key: string; label: string; short: string; primary?: boolean; caution?: boolean; run: () => void }

/** Shared by the desktop topbar and the mobile header so both offer the same sims. */
export function useSim() {
  const league = useStore((s) => s.league)
  const busy = useStore((s) => s.busy)
  const sim = useStore((s) => s.sim)
  const startWatch = useStore((s) => s.startWatch)
  // A tap shows its feedback (spinner, disabled buttons) in the very next frame; the sim itself starts right after
  // that paint, because posting the league to the worker can block the main thread for a moment.
  const [pressed, setPressed] = useState(false)
  const fire = useCallback((run: () => void) => {
    setPressed(true)
    requestAnimationFrame(() => setTimeout(() => { setPressed(false); run() }, 0))
  }, [])
  if (!league || league.phase === 'offseason') return null
  const { problem, playsToday, hasSeries } = simInfoOf(league)
  // MyCareer: watching IS playing — the broadcast stops at each of his moments to ask.
  const watch: SimAction[] = playsToday ? [{ key: 'watch', label: league.career ? 'Play game' : 'Watch game', short: 'Play today\'s game live', primary: true, run: () => void startWatch() }] : []
  const series: SimAction[] = hasSeries ? [{ key: 'series', label: 'Sim series', short: 'Until your series is decided, no pop-ups', run: () => sim({ type: 'simUntil', target: 'seriesEnd' }) }] : []
  const base: SimAction[] = league.phase === 'regular'
    ? [
        { key: 'day', label: 'Sim day', short: 'Next day', primary: !playsToday, run: () => sim({ type: 'simDays', days: 1 }) },
        { key: 'week', label: 'Sim week', short: 'Next 7 days (no pop-ups)', run: () => void simWeek(sim) },
        { key: 'event', label: 'Sim to next event', short: 'Until the next pop-up', run: () => sim({ type: 'simUntil', target: 'event' }) },
        ...(league.day < league.tradeDeadlineDay ? [{ key: 'deadline', label: 'Sim to deadline', short: `Up to the trade deadline (day ${league.tradeDeadlineDay}), no pop-ups`, run: () => sim({ type: 'simUntil', target: 'deadline' }) }] : []),
        { key: 'end', label: 'Sim to end of season', short: 'Play out the regular season, no pop-ups', caution: true, run: () => sim({ type: 'simUntil', target: 'regularEnd' }) },
      ]
    : [
        { key: 'day', label: 'Sim day', short: 'Next playoff day', primary: !playsToday, run: () => sim({ type: 'simDays', days: 1 }) },
        { key: 'event', label: 'Sim to next event', short: 'Until the next pop-up', run: () => sim({ type: 'simUntil', target: 'event' }) },
        { key: 'end', label: 'Sim playoffs', short: 'Play out the playoffs, no pop-ups', caution: true, run: () => sim({ type: 'simUntil', target: 'playoffsEnd' }) },
      ]
  const actions = [...watch, ...base.slice(0, 1), ...series, ...base.slice(1)].map((a) => ({ ...a, run: () => fire(a.run) }))
  return { problem, actions, disabled: busy || pressed || !!problem || !!league.events.pending, busy: busy || pressed }
}

const OFFSEASON_STEP: Record<string, string> = { awards: 'Awards', recap: 'Recap', lottery: 'Lottery', draft: 'Draft', resign: 'Re-signing', freeAgency: 'Free agency', ready: 'Ready to start' }

export function SimControls() {
  const league = useStore((s) => s.league)
  const s = useSim()
  const [menuOpen, setMenuOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!menuOpen) return
    const onDown = (e: MouseEvent) => { if (!wrapRef.current?.contains(e.target as Node)) setMenuOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false) }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey) }
  }, [menuOpen])

  if (!league) return null
  if (!s) {
    const step = league.offseason?.step
    return (
      <div className="sim-controls">
        <span className="muted">{step ? (step === 'freeAgency' ? `Free agency day ${league.offseason?.faDay}` : OFFSEASON_STEP[step]) : ''}</span>
        <Link className="btn btn-primary" to="/offseason">Offseason →</Link>
      </div>
    )
  }

  // Keep the desktop topbar to 1 crisp row: Watch/Sim day + Sim week + Sim ahead dropdown.
  const quickKeys = new Set(['watch', 'day', 'week'])
  const quick = s.actions.filter((a) => quickKeys.has(a.key)).slice(0, 2)
  const more = s.actions.filter((a) => !quick.includes(a))

  return (
    <div className="sim-controls" aria-busy={s.busy} ref={wrapRef}>
      {s.problem && <Link to="/free-agents" className="loss" style={{ fontWeight: 600 }}>⚠️ {s.problem}</Link>}
      {quick.map((a) => (
        <button key={a.key} className={a.primary ? 'btn btn-primary' : 'btn'} disabled={s.disabled} onClick={a.run}>
          {a.key === 'watch' ? '▶ ' : ''}{a.label}
        </button>
      ))}
      {more.length > 0 && (
        <div className="sim-pop-wrap">
          <button
            className="btn"
            disabled={s.disabled}
            aria-expanded={menuOpen}
            aria-haspopup="true"
            onClick={() => setMenuOpen((o) => !o)}
          >
            Sim ahead ▾
          </button>
          {menuOpen && (
            <div className="sim-pop" role="menu" aria-label="Sim options">
              {more.map((a) => (
                <button
                  key={a.key}
                  role="menuitem"
                  className={`sim-pop-item${a.caution ? ' caution' : ''}`}
                  disabled={s.disabled}
                  onClick={() => { setMenuOpen(false); a.run() }}
                >
                  <span className="sim-pop-main">{a.label}</span>
                  <span className="sim-pop-sub">{a.short}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {s.busy && <span className="spinner" role="status" aria-label="Simulating" />}
    </div>
  )
}

/** Mobile: one primary thumb-sized button ("Watch" or "Sim day") plus a sheet with all other sim options, leaving room for the team name. */
export function MobileSim() {
  const league = useStore((s) => s.league)
  const s = useSim()
  const [open, setOpen] = useState(false)
  if (!league) return null
  if (!s) {
    return <Link className="btn btn-primary msim-go" to="/offseason">Offseason</Link>
  }
  const [first, ...rest] = s.actions
  return (
    <>
      <div className="msim" aria-busy={s.busy}>
        <button className="btn btn-primary msim-go" disabled={s.disabled} onClick={first.run}>
          {s.busy ? <span className="spinner on-accent" role="status" aria-label="Simulating" /> : <Icon name="play" size={16} />}
          {s.busy ? 'Simming' : first.key === 'watch' ? (league.career ? 'Play' : 'Watch') : first.label}
        </button>
        <button className="btn msim-more" disabled={s.disabled} onClick={() => setOpen(true)} aria-label="More sim options" aria-haspopup="dialog">
          <Icon name="more" size={20} />
        </button>
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} title="Sim options">
        <div className="sheet-list">
          {rest.map((a, idx) => (
            <button
              key={a.key}
              className={`sheet-row${idx === 0 ? ' primary' : a.caution ? ' caution' : ''}`}
              disabled={s.disabled}
              onClick={() => { setOpen(false); a.run() }}
            >
              <span className="sheet-row-main">{a.label}</span>
              <span className="sheet-row-sub">{a.short}</span>
            </button>
          ))}
        </div>
      </Sheet>
    </>
  )
}

/** Mobile-only banner when the roster blocks simming; the desktop row shows it inline. */
export function MobileRosterWarning() {
  const s = useSim()
  if (!s?.problem) return null
  return <Link to="/free-agents" className="m-warn">⚠️ {s.problem} <span aria-hidden="true">→</span></Link>
}
