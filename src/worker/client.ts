import type { WatchCapture } from '../engine/season/advance'
import type { MomentAnswer, MomentPrompt } from '../engine/sim/moments'
import type { Game, League } from '../engine/types'
import { TAB_ID, trackSave } from '../save/db'
import type { Mutation } from './mutations'
import { applyPatch } from './patch'
import type { SaveAck, SimCommand, SimRequest, SimResponse } from './protocol'

let worker: Worker | null = null
let nextId = 1
type Reply = { gmError?: string; league: League; watch: WatchCapture | null; moment: MomentPrompt | null; preview: Game | null; result?: unknown }
const pending = new Map<number, { resolve: (r: SimResponse) => void; reject: (e: Error) => void }>()
/** Saves the worker is writing for us, by request id. */
const saving = new Map<number, { ok: () => void; fail: (e: Error) => void }>()
let onSaveError: (e: Error) => void = () => {}
/** Where a failed worker-side save is reported (the store shows it). */
export function setWorkerSaveErrorHandler(fn: (e: Error) => void): void { onSaveError = fn }
/** The paused MyCareer league the worker kept from its last reply (see `SimReply.held`): answers name it by key. */
let held: { key: number; league: League } | null = null
/** The league the worker sent back last time and still keeps (see `SimReply.kept`): the next sim names it by key. */
let kept: { key: number; league: League } | null = null

function getWorker(): Worker {
  if (worker) return worker
  worker = new Worker(new URL('./simWorker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (e: MessageEvent<SimResponse | SaveAck>) => {
    if ('saved' in e.data) {
      const s = saving.get(e.data.saved)
      saving.delete(e.data.saved)
      if (e.data.error) s?.fail(new Error(e.data.error))
      else s?.ok()
      return
    }
    const p = pending.get(e.data.id)
    if (!p) return
    pending.delete(e.data.id)
    p.resolve(e.data)
  }
  const fail = (msg: string) => {
    for (const p of pending.values()) p.reject(new Error(msg))
    pending.clear()
    for (const s of saving.values()) s.fail(new Error(msg))
    saving.clear()
    held = null
    kept = null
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
    if (msg.save) {
      // Writes queued after this one (GM moves) wait for it, so the newest league is always the one saved.
      const written = new Promise<void>((ok, fail) => saving.set(msg.id, { ok, fail }))
      written.catch((e: Error) => onSaveError(e))
      trackSave(written)
    }
    getWorker().postMessage(msg)
  })
}

/** `saveId`: the worker also writes the result to this save (off the main thread). */
async function request(league: League, cmd: SimCommand, saveId?: string): Promise<Reply> {
  const save = saveId ? { id: saveId, tab: TAB_ID } : undefined
  // The worker already holds this exact league (a paused game): name it instead of copying it over again.
  const h = held && held.league === league ? held : null
  // Or it still keeps the league it sent back last time, untouched by the app since (a GM move makes a new object).
  const k = !h && kept && kept.league === league ? kept : null
  held = null
  kept = null
  let res = await post(h ? { id: nextId++, cmd, heldKey: h.key, save } : k ? { id: nextId++, cmd, keptKey: k.key, save } : { id: nextId++, cmd, league, save })
  if ('error' in res && res.stale) res = await post({ id: nextId++, cmd, league, save })
  if ('error' in res) throw new Error(res.error)
  let next: League
  if (res.gmError !== undefined) {
    // A refused move: the worker undid it, so it still keeps this very league.
    if (res.kept !== undefined) kept = { key: res.kept, league }
    return { gmError: res.gmError, league, watch: null, moment: null, preview: null }
  } else if (res.held) {
    // Only his answers so far changed: rebuild the league here instead of receiving it whole.
    next = { ...league, career: league.career && { ...league.career, pending: res.held.pending } }
    held = { key: res.held.key, league: next }
  } else if (res.patch) {
    // Only what changed came back: the worker started from this very league, so patching it gives the worker's result.
    next = applyPatch(league, res.patch)
    if (res.kept !== undefined) kept = { key: res.kept, league: next }
  } else {
    next = res.league!
    if (res.kept !== undefined) kept = { key: res.kept, league: next }
  }
  return { league: next, watch: res.watch ?? null, moment: res.moment ?? null, preview: res.preview ?? null, result: res.result }
}

export function runSim(league: League, cmd: SimCommand, saveId?: string): Promise<League> {
  return request(league, cmd, saveId).then((r) => r.league)
}

/** Plays one day and returns the user's game as a play log (null on an off day). */
export function runWatch(league: League, saveId?: string): Promise<{ league: League; watch: WatchCapture | null }> {
  return request(league, { type: 'watchDay' }, saveId).then(({ league: next, watch }) => ({ league: next, watch }))
}

/** MyCareer: the whole offseason in one go (it stops for a contract choice; `stopAtReady`: before the new season). */
export function runCareerOffseason(league: League, stopAtReady = false, saveId?: string): Promise<League> {
  return request(league, { type: 'careerOffseason', stopAtReady }, saveId).then((r) => r.league)
}

/** MyCareer: plays or sims one day; a returned `moment` means the game is paused waiting for an answer. */
export function runCareerDay(league: League, cmd: { mode: 'play' | 'sim' } | { answer: MomentAnswer }, saveId?: string): Promise<{ league: League; moment: MomentPrompt | null }> {
  return request(league, 'answer' in cmd ? { type: 'careerAnswer', answer: cmd.answer } : { type: 'careerDay', mode: cmd.mode }, saveId).then(({ league: next, moment }) => ({ league: next, moment }))
}

/**
 * MyCareer, watched live: plays today (or locks in `answer` and re-runs it) and returns his game's play log. With a
 * `moment`, the game is paused: the log is a preview that is exact up to `watch.moments[moment.index]`.
 */
export function runCareerWatch(league: League, cmd: { mode: 'play' } | { answer: MomentAnswer }, saveId?: string): Promise<Reply> {
  return request(league, 'answer' in cmd ? { type: 'careerAnswer', answer: cmd.answer, watch: true } : { type: 'careerDay', mode: 'play', watch: true }, saveId)
}

/**
 * A small move (answering a pop-up, starring a player) done by the worker on the league it keeps: nothing is copied
 * here, and the answer comes back as a patch. `result` is what the move returned (the event outcome for an answer).
 */
export function runMutation(league: League, mutation: Mutation, saveId?: string): Promise<{ league: League; result: unknown; gmError?: string }> {
  return request(league, { type: 'mutate', mutation }, saveId).then(({ league: next, result, gmError }) => ({ league: next, result, gmError }))
}

/** Asks the worker to write any save it is still holding back (it delays writes while requests keep coming): sent when the page is hidden or closing. */
export function flushWorkerSave(): void {
  if (worker && saving.size) worker.postMessage({ flush: true })
}
