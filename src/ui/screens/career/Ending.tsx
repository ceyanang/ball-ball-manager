import { Link, Navigate, useNavigate } from 'react-router-dom'
import { buildSummary } from '../../../engine/career/endings'
import { KARMA_START_OVR, karmaStartOvr, rebirthAllowed } from '../../../engine/career/rebirth'
import { useStore } from '../../store'
import type { RebirthState } from './Builder'

/** The epilogue: a templated ending chosen from the career, plus the numbers it was built from. */
export function Ending() {
  const league = useStore((s) => s.league)!
  const navigate = useNavigate()
  const simToOffseason = useStore((s) => s.simToOffseason)
  const busy = useStore((s) => s.busy)
  const c = league.career
  if (!c || c.status !== 'retired' || !c.ending) return <Navigate to="/" replace />
  const s = buildSummary(league)
  const karma = karmaStartOvr(s.peakOvr)
  const rebirth = () => navigate('/career/build', { state: { rebirth: { startOvr: karma, from: s.name } } satisfies RebirthState })
  return (
    <div className="stack cd-ending" style={{ maxWidth: '40rem' }}>
      <h1>{c.ending.title}</h1>
      <div className="panel stack">
        {c.ending.lines.map((line, i) => <p key={i} style={{ margin: 0 }}>{line}</p>)}
      </div>
      <div className="panel row cd-stats" style={{ flexWrap: 'wrap', gap: '1.5rem' }}>
        <span>Seasons <b className="num">{s.seasons}</b></span>
        <span>Titles <b className="num">{s.titles}</b></span>
        <span>Points <b className="num">{s.points.toLocaleString()}</b></span>
        <span>Peak Career OVR <b className="num">{s.peakOvr}</b></span>
        <span>All-League <b className="num">{s.allLeague}</b></span>
      </div>
      <div className="panel stack cd-karma" style={{ gap: '0.4rem' }}>
        <b>🔁 Karma rebirth</b>
        <span className="muted">
          {karma >= KARMA_START_OVR
            ? `He reached ${s.peakOvr}. Your next rookie starts at ${karma} OVR instead of 68.`
            : `Peak ${s.peakOvr} earns a rookie who starts at ${karma} OVR. Reach 99 to start at ${KARMA_START_OVR}.`}
        </span>
        {rebirthAllowed(league) ? (
          <>
            <span className="muted">Your rookie enters this year’s draft, in this same league.</span>
            <div><button className="btn btn-primary" disabled={busy} onClick={rebirth}>🔁 Rebirth</button></div>
          </>
        ) : league.phase !== 'offseason' ? (
          <>
            <span className="muted">Rebirth opens in the offseason, before the draft. Watch the season play out without him first.</span>
            <div><button className="btn btn-primary" disabled={busy} onClick={() => void simToOffseason()}>{busy ? 'Simming the season…' : '⏩ Sim to the offseason'}</button></div>
          </>
        ) : (
          <span className="muted">This year’s draft has started, so rebirth is closed for this league.</span>
        )}
      </div>
      <div className="row cd-actions" style={{ flexWrap: 'wrap' }}>
        <Link className="btn" to={`/player/${c.playerId}`}>His player page</Link>
        <Link className="btn" to="/history">League history</Link>
        <Link className="btn" to="/new">Start a new game</Link>
      </div>
    </div>
  )
}
