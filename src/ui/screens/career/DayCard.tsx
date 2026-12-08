import { useState } from 'react'
import { Link } from 'react-router-dom'
import { canRenameCareer, NAME_MAX, renameCareerPlayer } from '../../../engine/career/rename'
import { ovrOf } from '../../../engine/career/careerOvr'
import { spOf } from '../../../engine/career/training'
import { Face } from '../../face/Face'
import { useStore } from '../../store'
import { nextGame, teamFull } from '../../util'
import { PastCareers } from './PastCareers'
import { RoleHub, YourGameCard } from './RoleHub'

/** Home card for MyCareer: today's game with Play (watched live, stopping at each moment; moment bonuses) and Sim (base SP only), plus a quick way to skip ahead. */
export function DayCard() {
  const league = useStore((s) => s.league)!
  const busy = useStore((s) => s.busy)
  const careerDay = useStore((s) => s.careerDay)
  const startWatch = useStore((s) => s.startWatch)
  const sim = useStore((s) => s.sim)
  const careerOffseason = useStore((s) => s.careerOffseason)
  const retire = useStore((s) => s.retire)
  const act = useStore((s) => s.act)
  const [edit, setEdit] = useState<{ first: string; last: string } | null>(null)
  const c = league.career
  if (!c || c.status !== 'active') return null
  const p = league.players[c.playerId]
  const team = p.teamId ? league.teams[p.teamId] : null
  const next = team ? nextGame(league, team.id) : undefined
  const today = next && next.day === league.day ? next : null
  const opp = today && team ? league.teams[today.homeId === team.id ? today.awayId : today.homeId] : null
  const offseason = league.phase === 'offseason'
  const resuming = c.pending !== null
  const injured = !!p.injury

  return (
    <div className="panel stack cd-card">
      <div className="row cd-head" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <div className="row cd-who" style={{ gap: '0.75rem' }}>
          <Face seed={p.faceSeed} age={p.age} look={p.face} colors={team?.colors ?? { primary: '#5b6378', secondary: '#ffffff' }} size={64} jersey={p.jersey} title={`${p.firstName} ${p.lastName}`} />
          <div>{edit ? (
            <form className="row cd-rename" style={{ gap: '0.35rem', flexWrap: 'wrap' }} onSubmit={(e) => {
              e.preventDefault()
              if (!confirm(`Change your name to ${edit.first.trim()} ${edit.last.trim()}? You only get one name change.`)) return
              if (act((l) => renameCareerPlayer(l, edit.first, edit.last), { career: true })) setEdit(null)
            }}>
              <input aria-label="First name" autoFocus value={edit.first} maxLength={NAME_MAX.first} size={10} onChange={(e) => setEdit({ ...edit, first: e.target.value })} />
              <input aria-label="Last name" value={edit.last} maxLength={NAME_MAX.last} size={12} onChange={(e) => setEdit({ ...edit, last: e.target.value })} />
              <button className="btn btn-primary" type="submit" disabled={busy || !edit.first.trim() || !edit.last.trim()}>Save</button>
              <button className="btn" type="button" onClick={() => setEdit(null)}>Cancel</button>
            </form>
          ) : canRenameCareer(league) ? (
            <button type="button" className="link cd-name" style={{ background: 'none', border: 0, padding: 0, font: 'inherit', fontWeight: 700, cursor: 'pointer' }} title="Change your name (once per career)" disabled={busy} onClick={() => setEdit({ first: p.firstName, last: p.lastName })}>{p.firstName} {p.lastName} ✏️</button>
          ) : <b>{p.firstName} {p.lastName}</b>} <span className="muted">· {p.pos} · {p.age} · Career OVR</span> <b className="num">{ovrOf(p)}</b>
          {team && <div className="muted">#{p.jersey} · {team.city} {team.name}</div>}</div>
        </div>
        <span className="row cd-links"><Link className="btn" to="/career/dev" title="Spend skill points on trainings">🏋️ {spOf(c)} SP</Link><Link className="link" to={`/player/${p.id}`}>Player page</Link></span>
      </div>
      {offseason ? (
        <div>The season is over. The draft, free agency and the summer all happen around you.</div>
      ) : today && opp ? (
        <div>Day {league.day}: {today.homeId === team!.id ? 'vs' : '@'} <b>{teamFull(opp)}</b>{injured && ' — you’re hurt, the game sims without you'}</div>
      ) : (
        <div className="muted">{team ? `No game today (day ${league.day}).` : 'You’re a free agent — no games until you sign.'}</div>
      )}
      {offseason ? (
        <div className="row cd-actions"><button className="btn btn-primary" disabled={busy} onClick={() => void careerOffseason()}>Continue to next season</button></div>
      ) : (
      <div className="row cd-actions" style={{ flexWrap: 'wrap' }}>
        <button className="btn btn-primary" disabled={busy} onClick={() => void (resuming || (today && !injured) ? startWatch() : careerDay('play'))}>{resuming ? '▶ Resume game' : today && !injured ? '▶ Play' : 'Next day'}</button>
        {today && !injured && <button className="btn" disabled={busy} title="Still earns SP, but no moment bonuses or event cards" onClick={() => void careerDay('sim')}>Sim</button>}
        <button className="btn" disabled={busy} onClick={() => void sim({ type: 'simDays', days: 7 })}>Sim a week</button>
      </div>
      )}
      <RoleHub league={league} />
      <YourGameCard league={league} compact />
      <PastCareers league={league} />
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="link muted" style={{ background: 'none', border: 0, fontSize: '0.8rem' }} disabled={busy} onClick={() => { if (confirm('Retire now? Your career ends and your epilogue is written.')) retire('force') }}>Retire from basketball…</button>
      </div>
    </div>
  )
}
