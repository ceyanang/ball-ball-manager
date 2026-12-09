import type { WatchCapture } from '../engine/season/advance'
import type { MomentAnswer, MomentPrompt } from '../engine/sim/moments'
import type { PendingGame } from '../engine/career/types'
import type { Game, League } from '../engine/types'
import type { Mutation } from './mutations'
import type { LeaguePatch } from './patch'

export type SimCommand =
  | { type: 'simDays'; days: number }
  | { type: 'simUntil'; target: 'regularEnd' | 'playoffsEnd' | 'deadline' | 'seriesEnd' | 'event' }
  | { type: 'watchDay' }
  | { type: 'offseason' }
  | { type: 'faDays'; days: number }
  /** MyCareer: one day. `play` stops at each moment; `careerAnswer` locks one in and re-runs the day. */
  /** `watch`: also return his game's play log (a preview up to the moment while paused) for the live broadcast. */
  | { type: 'careerDay'; mode: 'play' | 'sim'; watch?: boolean }
  | { type: 'careerAnswer'; answer: MomentAnswer; watch?: boolean }
  /** MyCareer: runs the whole offseason (stops if he owes a contract decision). */
  | { type: 'careerOffseason'; stopAtReady?: boolean }
  /** A small move (answer a pop-up, star a player) done on the worker's league: the reply is a patch. */
  | { type: 'mutate'; mutation: Mutation }
/**
 * `keptKey` (instead of `league`): sim on from the league the worker returned last time (it keeps it, see
 * `SimReply.kept`) when the app hasn't changed it since, so ~MBs of league don't travel to the worker on every sim.
 * `heldKey` (instead of `league`): answer a moment on the paused league the worker still holds from its last reply,
 * so the ~MBs of league don't travel again for every answer.
 */
export interface SimRequest { id: number; cmd: SimCommand; league?: League; heldKey?: number; keptKey?: number; save?: SaveTarget }
/** Write the result to this save from the worker (`tab`: the window asking, see `putSave`). */
export interface SaveTarget { id: string; tab: string }
/** Sent after a reply whose request carried `save`: the write is committed (or failed). */
export interface SaveAck { saved: number; error?: string }
/**
 * A paused MyCareer game comes back as `held` instead of `league`: the worker keeps that league, and it differs from
 * the one sent only in `career.pending`. Every other reply carries `league`.
 */
/**
 * `patch` (with `kept`) instead of `league`: what changed since the league the request started from (see `patch.ts`);
 * `result`: what a `mutate` returns.
 */
export interface SimReply { gmError?: string; league?: League; patch?: LeaguePatch; result?: unknown; kept?: number; held?: { key: number; pending: PendingGame | null }; watch?: WatchCapture | null; moment?: MomentPrompt | null; preview?: Game | null }
/** `stale`: the worker no longer holds the league a `heldKey` / `keptKey` named (send it in full again). */
export type SimResponse =
  | ({ id: number } & SimReply)
  | { id: number; error: string; stale?: boolean }

/**
 * Only the step-by-step sims roll pop-up events: one day, "sim to next event" and watching a game. Sim week, sim to
 * the deadline / end of season / end of playoffs / end of series fly straight through without any.
 */
export const simRollsEvents = (cmd: SimCommand): boolean =>
  cmd.type === 'watchDay' || cmd.type === 'careerDay' || cmd.type === 'careerAnswer' || (cmd.type === 'simDays' && cmd.days <= 1) || (cmd.type === 'simUntil' && cmd.target === 'event')
