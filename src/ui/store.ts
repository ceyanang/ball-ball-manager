import { create } from 'zustand'
import { createLeague } from '../engine/league/create'
import { createCareerLeague, type CareerBuildInput } from '../engine/career/create'
import { isCareer } from '../engine/career/state'
import { validateRotation } from '../engine/sim/rotation'
import type { EventFrequency, EventLogEntry } from '../engine/events/state'
import { eventGame, userSideIndex } from '../engine/allstar/allstar'
import type { AllStarKind, Game, League, Rotation } from '../engine/types'
import { deleteSave, flushSaves, listSaves, loadSave, onSaveWritten, parseImport, rememberOpenedSave, savesPending, writeSave } from '../save/db'
import { flushWorkerSave, runCareerDay, runCareerOffseason, runCareerWatch, runMutation, runSim, runWatch, setWorkerSaveErrorHandler } from '../worker/client'
import type { GmMutation, GmReply } from '../worker/gmOps'
import type { Mutation } from '../worker/mutations'
import type { MomentAnswer, MomentPlay, MomentPrompt } from '../engine/sim/moments'
import type { PlayEvent } from '../engine/sim/playlog'
import type { SimCommand } from '../worker/protocol'

/** A game being watched live. `before` is the league as it stood before the game, for replaying it. Never saved. */
export interface WatchSession {
  gameId: string; log: PlayEvent[]; before: League
  /** All-Star Weekend games aren't in `league.games`: they carry their own game, headline and exit route. */
  game?: Game; meta?: string; doneTo?: string
  /**
   * MyCareer: `prompt` is the moment waiting for an answer; the log is then a preview that is exact up to
   * `moments[prompt.index]`, where the replay pauses to ask. `preview` stands in for the not-yet-played game.
   */
  moments?: number[]; plays?: MomentPlay[]; prompt?: MomentPrompt | null; preview?: Game
}

interface State {
  saveId: string | null
  league: League | null
  busy: boolean
  error: string | null
  /** Short confirmation of the last GM move. */
  notice: string | null
  watch: WatchSession | null
  /** MyCareer: the "you're open" moment waiting for an answer (the game is paused until it is answered). */
  moment: MomentPrompt | null
  newLeague: (opts: { seed: number; userTeamIndex: number; name: string }) => Promise<void>
  /** Starts a MyCareer save: a normal league plus your own player, waiting on draft night. */
  newCareer: (opts: { seed: number; name: string; build: CareerBuildInput }) => Promise<void>
  load: (id: string) => Promise<void>
  remove: (id: string) => Promise<void>
  sim: (cmd: SimCommand) => Promise<void>
  startWatch: () => Promise<void>
  /** MyCareer: play or sim today; playing stops at each moment. */
  careerDay: (mode: 'play' | 'sim') => Promise<void>
  /** MyCareer: answer the pending moment (re-runs the game with it locked in). */
  careerAnswer: (answer: MomentAnswer) => Promise<void>
  /** MyCareer, watching: answer the moment the replay paused on; the game re-runs with it and the broadcast carries on. */
  careerWatchAnswer: (answer: MomentAnswer) => Promise<void>
  /** MyCareer: run the offseason to the next season (stops at a contract choice). */
  /** `stopAtReady`: run the summer but stop before the new season (the team-changes recap). */
  careerOffseason: (stopAtReady?: boolean) => Promise<void>
  /** MyCareer: sign the chosen contract offer. */
  chooseOffer: (index: number) => void
  /** MyCareer: answer a retirement prompt, or retire early with `force`. */
  retire: (choice: 'accept' | 'refuse' | 'force') => void
  /** Karma rebirth into this same league (pre-draft offseason only); false if refused. */
  rebirth: (build: Omit<CareerBuildInput, 'karmaOvr'>) => Promise<boolean>
  /** MyCareer after retiring mid-season: sims the rest of the season (through trade-offer and All-Star stops) to the offseason. */
  simToOffseason: () => Promise<void>
  /** Plays the queued All-Star Weekend game (watching it live, or just simming it). Doesn't count for stats. */
  playAllStar: (kind: AllStarKind, watch: boolean) => Promise<void>
  endWatch: () => void
  toggleFavorite: (playerId: string) => Promise<void>
  /** Saves a rotation (the worker does); resolves to whether it went through (an invalid one is refused with the reason shown). */
  setRotation: (teamId: string, rot: Rotation) => Promise<boolean>
  importFile: (file: File) => Promise<void>
  clearError: () => void
  clearNotice: () => void
  /**
   * Runs a GM move: the worker does it on the league it keeps (this thread never copies the league, and the worker
   * saves), and the answer comes back as a patch. Moves run one after another. A GmError becomes a friendly error;
   * on success the notice (the engine's own wording, or `opts.notice` given what the move returned) is shown.
   * Resolves to whether it went through and what the move returned. In MyCareer every GM move is refused unless the
   * caller marks it `career: true` (favourites, pop-up events, reading the inbox).
   */
  move: <T = unknown>(op: GmMutation, opts?: MoveOpts<T>) => Promise<{ ok: boolean; data?: T }>
  /** True while the worker is doing a small move (answering a pop-up, starring a player) on the open league. */
  answering: boolean
  /** Answers the pending pop-up event with the chosen option; resolves to what happened (null if nothing was pending). The worker does it: this thread never copies the league. */
  answerEvent: (choice: number) => Promise<EventLogEntry | null>
  /** Skips a between-day pop-up (game-day ones must be answered). */
  skipEvent: () => Promise<void>
  setEventFrequency: (f: EventFrequency) => Promise<void>
}

export interface MoveOpts<T> {
  career?: boolean
  /** The notice for a move that went through, from what it returned (and the league before / after). Default: the engine's own wording. */
  notice?: (data: T, before: League, after: League) => string | null | void
}

/** Keeps a tab from overwriting newer progress made in another tab/window on the same save. */
let externalSyncInstalled = false
function installExternalSync(get: () => State, set: (p: Partial<State>) => void) {
  if (externalSyncInstalled) return
  externalSyncInstalled = true
  onSaveWritten(async (id) => {
    const s = get()
    if (s.saveId !== id || s.watch) return
    try {
      const league = await loadSave(id)
      if (get().saveId === id && !get().busy) set({ league, notice: '🔄 This save was updated in another window — showing the latest.' })
    } catch { /* keep what we have */ }
  })
  // Leaving mid-broadcast (the result is already saved, so a reload spoils it) or while a save is still being written: warn.
  if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', (e) => { flushWorkerSave(); if (get().watch || savesPending()) e.preventDefault() })
    // The worker holds a save back while taps keep coming: ask for it when the page goes away.
    window.addEventListener('pagehide', flushWorkerSave)
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushWorkerSave() })
  }
}

const newId = () => 'save_' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36)

export const useStore = create<State>((set, get) => {
  installExternalSync(get, set)
  // Sim results are saved by the worker itself (no extra copy of the league on this thread); a failed write still reports.
  setWorkerSaveErrorHandler((e) => set({ error: `The sim finished but couldn’t be saved: ${e.message}` }))
  /** Runs a sim step on the open league, saves the result and shows an offer notice. A watch capture, if any, starts a watch session. */
  async function runAndSave(run: (league: League, saveId?: string) => Promise<{ league: League; watch: Omit<WatchSession, 'before'> | null }>) {
    const { league, busy, saveId, answering } = get()
    if (busy || answering || !league) return
    set({ busy: true, error: null, notice: null, watch: null })
    let res: { league: League; watch: Omit<WatchSession, 'before'> | null }
    try {
      res = await run(league, saveId ?? undefined)
    } catch (e) {
      set({ error: `The sim stopped unexpectedly: ${(e as Error).message}`, busy: false })
      return
    }
    const next = res.league
    try {
      // Only show the result if the same save is still open; always persist it to the save it came from.
      const openOffers = (l: League) => l.inbox.filter((i) => i.offer?.status === 'open').length
      if (get().saveId === saveId)
        set({
          league: next,
          notice: openOffers(next) > openOffers(league)
            ? '📞 A team just called with a trade offer. Check your inbox — the sim paused so you can answer.'
            : next.allStars.length > league.allStars.length ? '🌟 All-Star Weekend! The rosters are set — head to the All-Star page to watch, or keep simming.' : null,
          watch: res.watch ? { ...res.watch, before: league } : null,
        })
    } finally {
      set({ busy: false })
    }
  }

  /**
   * A move done by the worker on the league it keeps (no copy of the league here, no write from this thread: the
   * worker saves). Moves run one after another; one is skipped while a sim runs. Resolves to the move's result
   * (null if it didn't run or crashed), or `gmError` when the engine refused it (the league is then unchanged).
   */
  let moves: Promise<unknown> = Promise.resolve()
  let moving = 0
  /** GM moves waiting or running (by content): a double tap on the same button must not do the move twice. */
  const queued = new Set<string>()
  type Moved = { result: unknown; gmError?: string; before: League; after: League }
  function mutate(mutation: Mutation): Promise<Moved | null> {
    // Flagged at once (not when it starts), so a sim asked for right after can't overtake it.
    moving++
    set({ answering: true })
    const run = async (): Promise<Moved | null> => {
      const { league, busy, saveId } = get()
      if (!league || busy) return null
      try {
        const res = await runMutation(league, mutation, saveId ?? undefined)
        if (res.gmError !== undefined) return { result: null, gmError: res.gmError, before: league, after: league }
        if (get().saveId === saveId && get().league === league) set({ league: res.league, error: null })
        return { result: res.result, before: league, after: res.league }
      } catch (e) {
        set({ error: `That didn’t go through: ${(e as Error).message}` })
        return null
      }
    }
    const p = moves.then(run).finally(() => { if (--moving === 0) set({ answering: false }) })
    moves = p.catch(() => null)
    return p
  }

  /** One MyCareer step: saves the result (a paused game saves its answers so a reload asks the same moment) and shows any moment. */
  async function runCareer(run: (league: League, saveId?: string) => Promise<{ league: League; moment: MomentPrompt | null }>) {
    const { league, busy, saveId, answering } = get()
    if (busy || answering || !league) return
    set({ busy: true, error: null, notice: null })
    try {
      const res = await run(league, saveId ?? undefined)
      if (get().saveId === saveId) set({ league: res.league, moment: res.moment })
    } catch (e) {
      set({ error: `The sim stopped unexpectedly: ${(e as Error).message}` })
    } finally {
      set({ busy: false })
    }
  }

  return {
  saveId: null,
  league: null,
  busy: false,
  error: null,
  notice: null,
  watch: null,
  moment: null,
  answering: false,

  async newLeague(opts) {
    if (get().busy) return
    set({ busy: true })
    try {
      const league = createLeague(opts)
      const saveId = newId()
      await writeSave(saveId, league)
      rememberOpenedSave(saveId)
      set({ league, saveId, error: null })
    } finally {
      set({ busy: false })
    }
  },

  async newCareer(opts) {
    if (get().busy) return
    set({ busy: true })
    try {
      const league = createCareerLeague(opts)
      const saveId = newId()
      await writeSave(saveId, league)
      rememberOpenedSave(saveId)
      set({ league, saveId, error: null })
    } finally {
      set({ busy: false })
    }
  },

  async load(id) {
    if (get().busy) return
    try {
      set({ league: await loadSave(id), saveId: id, error: null })
      rememberOpenedSave(id)
    } catch (e) {
      set({ error: (e as Error).message })
    }
  },

  async remove(id) {
    if (get().busy) return
    // A background write still queued for this save must not bring it back after the delete.
    await flushSaves()
    await deleteSave(id)
    if (get().saveId !== id) return
    set({ saveId: null, league: null, watch: null })
    rememberOpenedSave(null)
    const next = (await listSaves())[0]
    if (next) await get().load(next.id)
  },

  async sim(cmd) {
    await runAndSave((league, saveId) => runSim(league, cmd, saveId).then((next) => ({ league: next, watch: null })))
  },

  async careerDay(mode) {
    await runCareer((league, saveId) => runCareerDay(league, { mode }, saveId))
  },

  async careerAnswer(answer) {
    await runCareer((league, saveId) => runCareerDay(league, { answer }, saveId))
  },

  async careerOffseason(stopAtReady = false) {
    await runCareer((league, saveId) => runCareerOffseason(league, stopAtReady, saveId).then((next) => ({ league: next, moment: null })))
  },

  chooseOffer(index) {
    void get().move({ op: 'careerChooseOffer', index }, { career: true })
  },

  retire(choice) {
    void get().move({ op: 'careerRetire', choice }, { career: true })
  },

  async simToOffseason() {
    for (let guard = 0; guard < 40; guard++) {
      const l = get().league
      if (!l || l.phase === 'offseason' || l.career?.status !== 'retired') break
      await get().sim({ type: 'simUntil', target: 'playoffsEnd' })
      if (get().error) break
    }
    set({ notice: null })
  },

  async rebirth(build) {
    return (await get().move({ op: 'careerRebirth', build }, { career: true })).ok
  },

  async startWatch() {
    // MyCareer: watching is playing — the replay stops at each of his moments and asks.
    await runAndSave(async (league, saveId) => {
      if (!isCareer(league)) return runWatch(league, saveId)
      const r = await runCareerWatch(league, { mode: 'play' }, saveId)
      return { league: r.league, watch: r.watch && { ...r.watch, prompt: r.moment, ...(r.preview && { preview: r.preview }) } }
    })
  },

  async careerWatchAnswer(answer) {
    const { league, busy, saveId, watch, answering } = get()
    if (busy || answering || !league || !watch?.prompt) return
    set({ busy: true, error: null })
    try {
      const r = await runCareerWatch(league, { answer }, saveId ?? undefined)
      if (get().saveId !== saveId) return
      const cur = get().watch
      set({
        league: r.league,
        watch: cur && r.watch && r.watch.gameId === cur.gameId
          ? { ...cur, log: r.watch.log, moments: r.watch.moments, plays: r.watch.plays, prompt: r.moment, preview: r.preview ?? undefined }
          : cur,
      })
    } catch (e) {
      set({ error: `The sim stopped unexpectedly: ${(e as Error).message}` })
    } finally {
      set({ busy: false })
    }
  },

  async playAllStar(kind, watchIt) {
    const { league, busy, answering } = get()
    if (!league || busy || answering) return
    const r = await get().move<{ log: PlayEvent[] } | null>({ op: 'playAllStar', kind, watch: watchIt }, { notice: () => null })
    const next = get().league
    if (!r.ok || !r.data || !next) return
    const ev = next.allStars.find((e) => e.season === next.season && e.kind === kind && e.result)
    if (!ev) return
    const [a, b] = ev.teams
    const before: League = { ...league, teams: { ...league.teams, [a.id]: a, [b.id]: b }, userTeamId: ev.teams[userSideIndex(league, ev)].id }
    const game = eventGame(ev)
    const meta = kind === 'allstar' ? 'All-Star Game · East vs West' : 'Rising Stars · Rookies vs Sophomores'
    set({ error: null, notice: null, watch: watchIt ? { gameId: game.id, log: r.data.log, before, game, meta, doneTo: '/all-star' } : null })
  },

  endWatch: () => set({ watch: null }),

  async toggleFavorite(playerId) {
    await mutate({ op: 'toggleFavorite', playerId })
  },

  async setRotation(teamId, rot) {
    const { league, busy, answering } = get()
    if (!league || busy || answering) return false
    if (isCareer(league)) {
      set({ error: 'The coach sets the rotation in MyCareer.' })
      return false
    }
    const roster = Object.values(league.players).filter((p) => p.teamId === teamId).map((p) => p.id)
    const problems = validateRotation(rot, roster)
    if (problems.length) {
      set({ error: problems.join(' ') })
      return false
    }
    return (await get().move({ op: 'setRotation', teamId, rotation: rot }, { notice: () => null })).ok
  },

  async importFile(file) {
    if (get().busy) return
    try {
      const league = parseImport(await file.text())
      const saveId = newId()
      await writeSave(saveId, league)
      set({ league, saveId, error: null })
    } catch (e) {
      set({ error: (e as Error).message })
    }
  },

  clearError: () => set({ error: null }),
  clearNotice: () => set({ notice: null }),

  async move(op, opts) {
    const { league, busy } = get()
    if (!league || busy) return { ok: false }
    if (isCareer(league) && !opts?.career) {
      set({ error: 'That’s a GM move — in MyCareer you only follow your own player.', notice: null })
      return { ok: false }
    }
    const key = JSON.stringify(op)
    if (queued.has(key)) return { ok: false }
    queued.add(key)
    try {
      const r = await mutate(op)
      if (!r) return { ok: false }
      if (r.gmError !== undefined) {
        set({ error: r.gmError, notice: null })
        return { ok: false }
      }
      const reply = (r.result ?? {}) as GmReply
      const msg = opts?.notice ? opts.notice(reply.data as never, r.before, r.after) : reply.notice
      set({ notice: msg || null })
      return { ok: true, data: reply.data as never }
    } finally {
      queued.delete(key)
    }
  },

  async answerEvent(choice) {
    return ((await mutate({ op: 'answerEvent', choice }))?.result ?? null) as EventLogEntry | null
  },

  async skipEvent() {
    await mutate({ op: 'skipEvent' })
  },

  async setEventFrequency(f) {
    await mutate({ op: 'setEventFrequency', frequency: f })
  },
}
})
