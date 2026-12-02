import type { Look, MomentAnswer, MomentPrompt } from '../../../engine/sim/moments'
import { useState } from 'react'
import { useStore } from '../../store'
import { Face } from '../../face/Face'
import { ovrOf } from '../../util'
import { passLabel, splitOptions } from './momentMenu'

/** Colour descriptors only — never numbers. */
const LOOK: Record<Look, { text: string; color: string }> = {
  green: { text: 'Wide open', color: 'var(--win)' },
  yellow: { text: 'Decent look', color: '#e6b800' },
  red: { text: 'Contested', color: 'var(--loss)' },
}
/** The pass lane, in words (colour only, never numbers). */
const LANE: Record<Look, string> = { green: 'Clean lane', yellow: 'Tight lane', red: 'Risky lane' }
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`

/** The paused-game card: the ball is yours, pick what to do. Shown over any page while a moment is waiting. */
export function Moment() {
  const moment = useStore((s) => s.moment)
  const busy = useStore((s) => s.busy)
  const answer = useStore((s) => s.careerAnswer)
  const league = useStore((s) => s.league)
  const watching = useStore((s) => !!s.watch)
  if (!moment || !league?.career || watching) return null
  return <MomentCard key={moment.index} moment={moment} busy={busy} onAnswer={(a) => void answer(a)} />
}

/** The "ball finds you" card itself; the live broadcast shows it when the replay reaches his moment. */
export function MomentCard({ moment, busy, onAnswer }: { moment: MomentPrompt; busy: boolean; onAnswer: (a: MomentAnswer, label: string) => void }) {
  const [passing, setPassing] = useState(false)
  const league = useStore((s) => s.league)
  const { main, passes } = splitOptions(moment.options)
  return (
    <div role="dialog" aria-modal="true" aria-label={moment.situation.name} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'grid', placeItems: 'center', zIndex: 50, padding: '1rem' }}>
      <div className="panel stack" style={{ maxWidth: '30rem', width: '100%' }}>
        <div className="muted">
          {moment.period > 4 ? `OT${moment.period - 4}` : `Q${moment.period}`} · {clock(moment.clock)} · {moment.score.home}–{moment.score.away}
          {moment.clutch && ' · 🔥 clutch time'}{moment.rival && ' · 😤 rivalry'}
        </div>
        <h2 style={{ margin: 0 }}>{moment.situation.name}</h2>
        {moment.situation.scene && <div className="muted">{moment.situation.scene}</div>}
        <div className="stack">
          {!passing && main.map((o, i) => (
            <button key={i} className="btn" disabled={busy} onClick={() => onAnswer(o.answer, o.label)} style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem' }}>
              <b>{o.label}</b>
              <span style={{ color: LOOK[o.look].color, fontWeight: 700 }}>● {LOOK[o.look].text}</span>
            </button>
          ))}
          {!passing && passes.length > 0 && (
            <button className="btn" disabled={busy} onClick={() => setPassing(true)}><b>Pass ▸</b></button>
          )}
          {passing && passes.map((o, i) => (
            <button key={i} className="btn" disabled={busy} onClick={() => onAnswer(o.answer, o.label)} style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0 }}>
                {(() => {
                  const p = o.target ? league?.players[o.target] : undefined
                  if (!p) return null
                  const colors = p.teamId && league ? league.teams[p.teamId].colors : { primary: '#5b6378', secondary: '#fff' }
                  return (
                    <>
                      <Face seed={p.faceSeed} age={p.age} look={p.face} colors={colors} size={34} />
                      <span className="num" aria-label={`${ovrOf(p)} overall`} style={{ fontWeight: 800 }}>{ovrOf(p)}</span>
                    </>
                  )
                })()}
                <b>{passLabel(o)}</b>
              </span>
              <span style={{ color: LOOK[o.risk ?? o.look].color, fontWeight: 700 }}>● {LANE[o.risk ?? 'yellow']}</span>
            </button>
          ))}
          {passing && <button className="btn" disabled={busy} onClick={() => setPassing(false)}>◂ Back</button>}
        </div>
        {busy && <div className="muted" role="status">…</div>}
      </div>
    </div>
  )
}
