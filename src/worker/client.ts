import type { WatchCapture } from '../engine/season/advance'
import type { MomentAnswer, MomentPrompt } from '../engine/sim/moments'
import type { Game, League } from '../engine/types'
import type { SimCommand, SimRequest, SimResponse } from './protocol'

let worker: Worker | null = null
let nextId = 1
type Reply = { league: League; watch: WatchCapture | null; moment: MomentPrompt | null; preview: Game | null }
const pending = new Map<number, { resolve: (r: SimResponse) => void; reject: (e: Error) => void }>()
/** The paused MyCareer league the worker kept from its last reply (see `SimReply.held`): answers name it by key. */
let held: { key: number; league: League } | null = null

function getWorker(): Worker {
  if (worker) return worker
  worker = new Worker(new URL('./simWorker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (e: MessageEvent<SimResponse>) => {
    const p = pending.get(e.data.id)
    if (!p) return
    pending.delete(e.data.id)
    p.resolve(e.data)
  }
  const fail = (msg: string) => {
    for (const p of pending.values()) p.reject(new Error(msg))
    pending.clear()
    held = null
    worker?.terminate()
    worker = null
  }
  worker.onerror = (e: ErrorEvent | { message?: string }) => fail(`The simulator crashed (${e.message ?? 'unknown error'}). Try again.`)
  worker.onmessageerror = () => fail('The simulator sent back data the app couldn’t read. Try again.')
  return worker
}

function post(msg: SimRequest): Promise<SimResponse> {
  return new Promise((resolve, reject) => {
    pending.set(msg.id, { resolve, reject })
    getWorker().postMessage(msg)
  })
}

async function request(league: League, cmd: SimCommand): Promise<Reply> {
  // The worker already holds this exact league (a paused game): name it instead of copying it over again.
  const h = held && held.league === league ? held : null
  held = null
  let res = await post(h ? { id: nextId++, cmd, heldKey: h.key } : { id: nextId++, cmd, league })
  if ('error' in res && res.stale) res = await post({ id: nextId++, cmd, league })
  if ('error' in res) throw new Error(res.error)
  let next: League
  if (res.held) {
    // Only his answers so far changed: rebuild the league here instead of receiving it whole.
    next = { ...league, career: league.career && { ...league.career, pending: res.held.pending } }
    held = { key: res.held.key, league: next }
  } else next = res.league!
  return { league: next, watch: res.watch ?? null, moment: res.moment ?? null, preview: res.preview ?? null }
}

export function runSim(league: League, cmd: SimCommand): Promise<League> {
  return request(league, cmd).then((r) => r.league)
}

/** Plays one day and returns the user's game as a play log (null on an off day). */
export function runWatch(league: League): Promise<{ league: League; watch: WatchCapture | null }> {
  return request(league, { type: 'watchDay' }).then(({ league: next, watch }) => ({ league: next, watch }))
}

/** MyCareer: the whole offseason in one go (it stops for a contract choice; `stopAtReady`: before the new season). */
export function runCareerOffseason(league: League, stopAtReady = false): Promise<League> {
  return request(league, { type: 'careerOffseason', stopAtReady }).then((r) => r.league)
}

/** MyCareer: plays or sims one day; a returned `moment` means the game is paused waiting for an answer. */
export function runCareerDay(league: League, cmd: { mode: 'play' | 'sim' } | { answer: MomentAnswer }): Promise<{ league: League; moment: MomentPrompt | null }> {
  return request(league, 'answer' in cmd ? { type: 'careerAnswer', answer: cmd.answer } : { type: 'careerDay', mode: cmd.mode }).then(({ league: next, moment }) => ({ league: next, moment }))
}

/**
 * MyCareer, watched live: plays today (or locks in `answer` and re-runs it) and returns his game's play log. With a
 * `moment`, the game is paused: the log is a preview that is exact up to `watch.moments[moment.index]`.
 */
export function runCareerWatch(league: League, cmd: { mode: 'play' } | { answer: MomentAnswer }): Promise<Reply> {
  return request(league, 'answer' in cmd ? { type: 'careerAnswer', answer: cmd.answer, watch: true } : { type: 'careerDay', mode: 'play', watch: true })
}
