import { careerAdvanceOffseason } from '../engine/career/offseason'
import { careerPlayDay, type DayResult } from '../engine/career/play'
import { offseasonStep, simDays, simUntil, watchDay } from '../engine/season/advance'
import type { MomentAnswer } from '../engine/sim/moments'
import type { League } from '../engine/types'
import { simRollsEvents, type SimReply, type SimRequest, type SimResponse } from './protocol'


/**
 * The worker's request handler. MyCareer moments are kept snappy two ways:
 * - after a paused game (a moment waiting) the worker keeps that league (`held`) and sends back only the answers
 *   so far; the client then refers to it by key instead of posting ~MBs of league again for each answer;
 * - while the card is up, every option's outcome is worked out in the background (`schedule`), one per task so a
 *   real request never waits behind more than one, and the answer that comes in is served from there.
 */
export function createHandler(schedule: (fn: () => void) => void = (fn) => setTimeout(fn, 0)): Handler {
  let held: { key: number; league: League } | null = null
  /** The league of the last full reply: the next sim may start from it (`keptKey`) and work on it in place. */
  let kept: { key: number; league: League } | null = null
  let nextKey = 1
  /** Background work on the held league: answer key → its outcome (undefined while still queued). */
  let spec = new Map<string, DayResult | undefined>()

  const ansKey = (a: MomentAnswer, watch: boolean) => JSON.stringify([a, watch])

  /** Plays a day (or an answer) on the held league without touching it: the engine only mutates `career.pending`. */
  const onHeld = (base: League, cmd: { answer?: MomentAnswer; watch: boolean }) => {
    const copy: League = { ...base, career: base.career && { ...base.career } }
    const opts = { stopOnOffer: true, pauseForEvents: true, owned: true, watch: cmd.watch }
    return careerPlayDay(copy, 'play', cmd.answer, opts)
  }

  /** Turns a career day into a reply; a paused game becomes the new held league and starts the background work. */
  const careerReply = (r: DayResult, watch: boolean): SimReply => {
    const base = { watch: r.watch ?? null, preview: r.kind === 'moment' ? r.preview ?? null : null }
    if (r.kind !== 'moment' || !r.league.career) {
      held = null
      spec = new Map()
      return { ...base, ...keep(r.league), moment: null }
    }
    const key = nextKey++
    held = { key, league: r.league }
    spec = new Map(r.prompt.options.map((o) => [ansKey(o.answer, watch), undefined]))
    const mine = spec
    for (const o of r.prompt.options) {
      schedule(() => {
        const k = ansKey(o.answer, watch)
        if (spec !== mine || held?.key !== key || spec.get(k)) return
        try {
          const res = onHeld(r.league, { answer: o.answer, watch })
          if (spec === mine) spec.set(k, res)
        } catch { /* worked out again for real if asked */ }
      })
    }
    return { ...base, held: { key, pending: r.league.career.pending }, moment: r.prompt }
  }

  /** A full reply: the league goes back to the app and stays here under a new key for the next sim. */
  const keep = (league: League): { league: League; kept: number } => {
    kept = { key: nextKey++, league }
    return { league, kept: kept.key }
  }

  const handle = function handle({ id, cmd, league: sent, heldKey, keptKey }: SimRequest): SimResponse {
    // postMessage already gave this worker its own copy of the league, so the engine may work on it in place.
    const OPTS = { stopOnOffer: true, pauseForEvents: simRollsEvents(cmd), owned: true }
    try {
      if (heldKey !== undefined) {
        kept = null
        if (!held || held.key !== heldKey || cmd.type !== 'careerAnswer') return { id, error: 'stale', stale: true }
        const watch = !!cmd.watch
        const ready = spec.get(ansKey(cmd.answer, watch))
        return { id, ...careerReply(ready ?? onHeld(held.league, { answer: cmd.answer, watch }), watch) }
      }
      held = null
      spec = new Map()
      if (keptKey !== undefined && kept?.key !== keptKey) { kept = null; return { id, error: 'stale', stale: true } }
      const league = keptKey !== undefined ? kept!.league : sent!
      // From here the league is being changed in place: if anything throws, it is no longer one the app has.
      kept = null
      if (cmd.type === 'watchDay') { const r = watchDay(league, OPTS); return { id, watch: r.watch, ...keep(r.league) } }
      if (cmd.type === 'careerOffseason') return { id, ...keep(careerAdvanceOffseason(league, { stopAtReady: !!cmd.stopAtReady, owned: true }).league) }
      if (cmd.type === 'careerDay' || cmd.type === 'careerAnswer') {
        const opts = { ...OPTS, watch: !!cmd.watch }
        const r = cmd.type === 'careerDay' ? careerPlayDay(league, cmd.mode, undefined, opts) : careerPlayDay(league, 'play', cmd.answer, opts)
        return { id, ...careerReply(r, !!cmd.watch) }
      }
      return {
        id,
        ...keep(cmd.type === 'simDays' ? simDays(league, cmd.days, OPTS) : cmd.type === 'simUntil' ? simUntil(league, cmd.target, OPTS) : offseasonStep(league, cmd, { owned: true })),
      }
    } catch (err) {
      held = null
      kept = null
      spec = new Map()
      return { id, error: err instanceof Error ? err.message : String(err) }
    }
  }
  /** The league the app now has after the last reply (whole or held): what a save of that reply writes. */
  return Object.assign(handle, { savable: (): League | null => kept?.league ?? held?.league ?? null })
}

export type Handler = ((req: SimRequest) => SimResponse) & { savable: () => League | null }
