import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { AGENT, agentBlocked, agentSituation, requestOdds, stardomOf, teammateOdds } from '../../../engine/career/agent'
import { LABEL_TEXT } from '../../../engine/career/agentTeams'
import { ovrOf } from '../../../engine/career/careerOvr'
import { ROLE_INFO } from '../../../engine/career/trust'
import { teamPlayers } from '../../../engine/gm/cap'
import type { League } from '../../../engine/types'
import type { GmMutation } from '../../../worker/gmOps'
import { teamFull } from '../../util'
import { useStore } from '../../store'

/** MyCareer: the Agent. Declare loyalty, ask for a trade (for yourself or a teammate), and see who might want you. */
export function Agent() {
  const league = useStore((s) => s.league)
  const busy = useStore((s) => s.busy)
  const move = useStore((s) => s.move)
  if (!league?.career) return <Navigate to="/" replace />
  return <AgentView league={league} busy={busy} run={(op) => void move(op, { career: true })} />
}

const oddsWord = (x: number) => (x >= 0.6 ? 'Likely' : x >= 0.3 ? 'Possible' : 'Unlikely')

/** The screen itself, with its inputs passed in (so it renders without the store). */
export function AgentView({ league, busy, run }: { league: League; busy: boolean; run: (op: GmMutation) => void }) {
  const [shortlist, setShortlist] = useState<string[]>([])
  const c = league.career!
  const p = league.players[c.playerId]
  const a = c.agent
  const sit = agentSituation(league)
  const blockedAny = agentBlocked(league)
  const blockedReq = agentBlocked(league, { request: true })
  const star = stardomOf(league, p) >= 0.8 || sit.role === 'star'
  const mates = p.teamId ? teamPlayers(league, p.teamId).filter((q) => q.id !== p.id).sort((x, y) => ovrOf(y) - ovrOf(x)) : []
  const toggle = (id: string) => setShortlist((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length < 3 ? [...s, id] : s))
  const pref = new Set(a?.preferred ?? [])
  const req = a?.request
  return (
    <div className="stack agent">
      <div>
        <h1 style={{ margin: 0 }}>Agent</h1>
        <div className="muted">{p.firstName} {p.lastName} · {p.teamId ? teamFull(league.teams[p.teamId]) : 'Free agent'}</div>
      </div>

      <div className="panel stack" aria-label="Your situation">
        <h2 style={{ margin: 0 }}>Your situation</h2>
        <div className="row" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
          <span className="chip">{ROLE_INFO[sit.role].emoji} {ROLE_INFO[sit.role].label}</span>
          <span className="chip">Record {sit.record}</span>
          <span className="chip">{LABEL_TEXT[sit.label]}</span>
          <span className="chip">Morale {Math.round(sit.morale)}</span>
          <span className="chip">Leverage: {sit.leverage}</span>
        </div>
      </div>

      <div className="panel stack">
        <h2 style={{ margin: 0 }}>Loyalty</h2>
        {a?.loyal ? (
          <>
            <div>Loyal to <b>{teamFull(league.teams[a.loyal.teamId])}</b>. They’ll always offer you a contract{star ? ' — and pay a star’s price' : ''}.</div>
            <button className="btn" disabled={busy} onClick={() => run({ op: 'careerRetractLoyalty' })}>Retract loyalty</button>
            <div className="muted">Retracting costs a little trust and fan goodwill.</div>
          </>
        ) : (
          <>
            <div className="muted">Promise to stay: your team always makes you a re-sign offer (richer if you’re a star), is far less likely to move you, and only one other team will call.</div>
            <button className="btn" disabled={busy || !!blockedAny} onClick={() => run({ op: 'careerDeclareLoyal' })}>Declare loyalty</button>
            {blockedAny && <div className="muted">{blockedAny}</div>}
          </>
        )}
      </div>

      <div className="panel stack">
        <h2 style={{ margin: 0 }}>Trade requests</h2>
        {req && <div role="status"><b>Request open:</b> {req.kind === 'teammate' ? `moving ${league.players[req.targetId!]?.lastName ?? 'a teammate'}` : 'a trade for you'} — the front office answers this week.</div>}
        <label className="row" style={{ gap: '0.5rem' }}>
          <input type="checkbox" checked={a?.availableSince !== undefined} disabled={busy || !!blockedAny} onChange={(e) => run({ op: 'careerSetAvailable', on: e.target.checked })} />
          <span>I’m available — teams may call with offers (and the front office is likelier to move you)</span>
        </label>
        <div className="muted">
          {star
            ? `As a star your request is near-guaranteed: the team must move you. It costs ${AGENT.starCost.trust} trust and fan goodwill, and your agent needs ${AGENT.cooldown} days before the next one.`
            : `Chance this one is granted: ${oddsWord(requestOdds(league, p))}. A request costs ${AGENT.plainCost.trust} trust if granted; a denial costs morale and ${AGENT.deniedCooldown} days.`}
        </div>
        {(a?.scouting?.length ?? 0) > 0 && (
          <div className="chips" aria-label="Teams you'd like to go to">
            {a!.scouting!.map((s) => (
              <button key={s.teamId} type="button" className={`chip${shortlist.includes(s.teamId) ? ' on' : ''}`} onClick={() => toggle(s.teamId)}>{league.teams[s.teamId].name}</button>
            ))}
          </div>
        )}
        <button className="btn btn-primary" disabled={busy || !!blockedReq} onClick={() => run({ op: 'careerRequestTrade', shortlist })}>Request trade</button>
        {blockedReq && <div className="muted">{blockedReq}</div>}
      </div>

      <div className="panel stack">
        <h2 style={{ margin: 0 }}>Ask the front office to move a teammate</h2>
        <div className="muted">Your say depends on your coach’s trust, your stardom and how much the team needs you. A core player is harder to move.</div>
        {mates.map((q) => (
          <div key={q.id} className="row" style={{ justifyContent: 'space-between', gap: '0.5rem' }}>
            <span>{q.firstName} {q.lastName} <span className="muted">· {q.pos} · OVR {ovrOf(q)}</span></span>
            <span className="row" style={{ gap: '0.5rem', alignItems: 'center' }}>
              <span className="muted">{oddsWord(teammateOdds(league, q.id))}</span>
              <button className="btn" style={{ whiteSpace: 'nowrap' }} disabled={busy || !!blockedReq} onClick={() => run({ op: 'careerRequestTeammateTrade', targetId: q.id })}>Ask to trade</button>
            </span>
          </div>
        ))}
      </div>

      <div className="panel stack">
        <h2 style={{ margin: 0 }}>Scouting report</h2>
        {(a?.scouting?.length ?? 0) === 0 && <div className="muted">Nobody has called yet — check back after a week of games.</div>}
        {a?.scouting?.map((s) => (
          <div key={s.teamId} className="row" style={{ justifyContent: 'space-between', gap: '0.5rem' }}>
            <span>
              <b>{teamFull(league.teams[s.teamId])}</b> <span className="chip">{LABEL_TEXT[s.label]}</span><br />
              <span>{s.reasonText}</span> <span className="muted">Likely role: {ROLE_INFO[s.role].emoji} {ROLE_INFO[s.role].label}{s.capRoom ? '' : ' · tight cap'}</span>
            </span>
            <button className={`chip${pref.has(s.teamId) ? ' on' : ''}`} type="button" disabled={busy} title="Prefer this team" onClick={() => run({ op: 'careerSetPreferred', teamIds: pref.has(s.teamId) ? [...pref].filter((x) => x !== s.teamId) : [...pref, s.teamId] })}>{pref.has(s.teamId) ? '★ Preferred' : '☆ Prefer'}</button>
          </div>
        ))}
      </div>
    </div>
  )
}
