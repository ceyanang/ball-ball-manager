import { Link } from 'react-router-dom'
import { teamSummer, type SummerMove } from '../../../engine/career/summer'
import type { League } from '../../../engine/types'
import { OvrPill } from '../../components/OvrPill'
import { PlayerCell } from '../../components/PlayerCell'
import { AwardsCeremony } from '../../components/Stories'
import { useStore } from '../../store'
import { ovrOf } from '../../util'

/**
 * MyCareer offseason, step by step: the season's awards first, then the summer runs (draft, re-signing, free agency)
 * and stops on a recap of who left his team, who joined and who re-signed, and only then the new season starts.
 */
export function CareerSummer({ league }: { league: League }) {
  const busy = useStore((s) => s.busy)
  const careerOffseason = useStore((s) => s.careerOffseason)
  const os = league.offseason
  if (!os) return null
  const stage = os.step === 'awards' ? 'awards' : os.step === 'ready' ? 'recap' : 'summer'
  const steps: [typeof stage, string][] = [['awards', 'Awards'], ['summer', 'Summer'], ['recap', 'Team changes']]
  const idx = steps.findIndex(([s]) => s === stage)
  const a = league.awards.find((x) => x.season === league.season)
  const sum = stage === 'recap' ? teamSummer(league) : null

  return (
    <div className="stack">
      <ol className="stepper">
        {steps.map(([s, label], i) => <li key={s} className={i < idx ? 'done' : i === idx ? 'now' : ''}>{label}</li>)}
        <li>Season {league.season + 1}</li>
      </ol>
      {stage === 'awards' && (
        <section className="stack">
          <h3 style={{ margin: 0 }}>🎤 Season {league.season} awards</h3>
          {a ? <AwardsCeremony league={league} a={a} /> : <p className="muted">No awards this season.</p>}
          <div className="row cd-actions"><button className="btn btn-primary" disabled={busy} onClick={() => void careerOffseason(true)}>On to the summer →</button></div>
        </section>
      )}
      {stage === 'summer' && (
        <section className="stack">
          <div>The draft, re-signings and free agency happen around you.</div>
          <div className="row cd-actions"><button className="btn btn-primary" disabled={busy} onClick={() => void careerOffseason(true)}>Continue the summer →</button></div>
        </section>
      )}
      {stage === 'recap' && (
        <section className="stack">
          <h3 style={{ margin: 0 }}>🔁 {sum ? `${league.teams[sum.teamId].city} ${league.teams[sum.teamId].name}` : 'Your team'}: summer changes</h3>
          {sum?.you && <p className="notice" style={{ margin: 0 }}>{sum.you}</p>}
          {sum ? (
            <div className="grid-2">
              <MoveList league={league} title="👋 Left" moves={sum.left} empty="Nobody left." />
              <MoveList league={league} title="✨ Joined" moves={sum.joined} empty="No new faces." />
              <MoveList league={league} title="✍️ Re-signed" moves={sum.resigned} empty="No re-signings." />
            </div>
          ) : <p className="muted">No summer changes to show.</p>}
          <Link className="link" to={sum ? `/team/${sum.teamId}` : '/'}>See the full roster →</Link>
          <div className="row cd-actions"><button className="btn btn-primary" disabled={busy} onClick={() => void careerOffseason(false)}>Start season {league.season + 1} →</button></div>
        </section>
      )}
    </div>
  )
}

function MoveList({ league, title, moves, empty }: { league: League; title: string; moves: SummerMove[]; empty: string }) {
  return (
    <section className="panel stack">
      <h3 style={{ margin: 0 }}>{title} <span className="muted">{moves.length || ''}</span></h3>
      {moves.length ? (
        <ul className="progress-list">
          {moves.map((m) => {
            const p = league.players[m.playerId]
            return (
              <li key={m.playerId} style={{ alignItems: 'center' }}>
                <Link className="link" to={`/player/${p.id}`} style={{ minWidth: 0 }}><PlayerCell league={league} p={p} size={30} subtitle={`${p.pos} · ${p.age} · ${m.text}`} plain /></Link>
                <OvrPill value={ovrOf(p)} />
              </li>
            )
          })}
        </ul>
      ) : <p className="muted" style={{ margin: 0 }}>{empty}</p>}
    </section>
  )
}
