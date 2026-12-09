import { create } from 'zustand'
import { createLeague } from '../engine/league/create'
import { acceptOffer } from '../engine/career/contracts'
import { answerRetirement } from '../engine/career/retirement'
import { rebirthInLeague } from '../engine/career/rebirth'
import { createCareerLeague, type CareerBuildInput } from '../engine/career/create'
import { isCareer } from '../engine/career/state'
import { validateRotation } from '../engine/sim/rotation'
import { GmError } from '../engine/gm/cap'
import { Rng } from '../engine/rng'
import type { EventFrequency, EventLogEntry } from '../engine/events/state'
import { eventGame, playAllStarEvent, userSideIndex } from '../engine/allstar/allstar'
import type { AllStarKind, Game, League, Rotation } from '../engine/types'
import { deleteSave, flushSaves, listSaves, loadSave, onSaveWritten, parseImport, queueSave, rememberOpenedSave, savesPending, writeSave } from '../save/db'
import { runCareerDay, runCareerOffseason, runCareerWatch, runMutation, runSim, runWatch, setWorkerSaveErrorHandler } from '../worker/client'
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
  rebirth: (build: Omit<CareerBuildInput, 'karmaOvr'>) => boolean
  /** MyCareer after retiring mid-season: sims the rest of the season (through trade-offer and All-Star stops) to the offseason. */
  simToOffseason: () => Promise<void>
  /** Plays the queued All-Star Weekend game (watching it live, or just simming it). Doesn't count for stats. */
  playAllStar: (kind: AllStarKind, watch: boolean) => void
  endWatch: () => void
  toggleFavorite: (playerId: string) => Promise<void>
  setRotation: (teamId: string, rot: Rotation) => void
  importFile: (file: File) => Promise<void>
  clearError: () => void
  clearNotice: () => void
  /**
   * Runs a GM move on a copy of the league. A GmError becomes a friendly error; on success the move is saved and
   * its message (if any) shown as a notice. Returns whether it went through. In MyCareer every GM move is refused
   * unless the caller marks it `career: true` (favourites, pop-up events, reading the inbox).
   */
  act: (fn: (l: League, rng: Rng) => string | void, opts?: { career?: boolean }) => boolean
  /** True while the worker is doing a small move (answering a pop-up, starring a player) on the open league. */
  answering: boolean
  /** Answers the pending pop-up event with the chosen option; resolves to what happened (null if nothing was pending). The worker does it: this thread never copies the league. */
  answerEvent: (choice: number) => Promise<EventLogEntry | null>
  /** Skips a between-day pop-up (game-day ones must be answered). */
  skipEvent: () => Promise<void>
  setEventFrequency: (f: EventFrequency) => Promise<void>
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
  if (typeof window !== 'undefined') window.addEventListener('beforeunload', (e) => { if (get().watch || savesPending()) e.preventDefault() })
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
   * A small move done by the worker on the league it keeps (no copy of the league here, no write from this thread:
   * the worker saves). Moves run one after another; one is skipped while a sim runs. Resolves to the move's result.
   */
  let moves: Promise<unknown> = Promise.resolve()
  let moving = 0
  function mutate(mutation: Mutation): Promise<unknown> {
    // Flagged at once (not when it starts), so a sim asked for right after can't overtake it.
    moving++
    set({ answering: true })
    const run = async (): Promise<unknown> => {
      const { league, busy, saveId } = get()
      if (!league || busy) return null
      try {
        const res = await runMutation(league, mutation, saveId ?? undefined)
        if (get().saveId === saveId && get().league === league) set({ league: res.league, error: null })
        return res.result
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
    get().act((l) => {
      const offer = l.career?.offers?.[index]
      if (offer) acceptOffer(l, offer)
    }, { career: true })
  },

  retire(choice) {
    get().act((l) => { answerRetirement(l, choice) }, { career: true })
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

  rebirth(build) {
    return get().act((l) => { rebirthInLeague(l, build) }, { career: true })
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

  playAllStar(kind, watchIt) {
    const { league, saveId, busy, answering } = get()
    if (!league || busy || answering) return
    const next = structuredClone(league)
    const ev = next.allStars.find((e) => e.season === next.season && e.kind === kind && !e.result)
    if (!ev) return
    const log: PlayEvent[] = []
    playAllStarEvent(next, ev, watchIt ? log : undefined)
    const [a, b] = ev.teams
    const before: League = { ...league, teams: { ...league.teams, [a.id]: a, [b.id]: b }, userTeamId: ev.teams[userSideIndex(league, ev)].id }
    const game = eventGame(ev)
    const meta = kind === 'allstar' ? 'All-Star Game · East vs West' : 'Rising Stars · Rookies vs Sophomores'
    set({ league: next, error: null, notice: null, watch: watchIt ? { gameId: game.id, log, before, game, meta, doneTo: '/all-star' } : null })
    if (saveId) void queueSave(saveId, next).catch((e) => set({ error: `Couldn’t save: ${(e as Error).message}` }))
  },

  endWatch: () => set({ watch: null }),

  async toggleFavorite(playerId) {
    await mutate({ op: 'toggleFavorite', playerId })
  },

  setRotation(teamId, rot) {
    const { league, saveId, busy, answering } = get()
    if (!league || busy || answering) return
    if (isCareer(league)) {
      set({ error: 'The coach sets the rotation in MyCareer.' })
      return
    }
    const roster = Object.values(league.players).filter((p) => p.teamId === teamId).map((p) => p.id)
    const problems = validateRotation(rot, roster)
    if (problems.length) {
      set({ error: problems.join(' ') })
      return
    }
    const next: League = { ...league, teams: { ...league.teams, [teamId]: { ...league.teams[teamId], rotation: rot } } }
    set({ league: next, error: null })
    if (saveId) void queueSave(saveId, next).catch(() => { /* the next save retries the whole league */ })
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

  act(fn, opts) {
    const { league, saveId, busy, answering } = get()
    if (!league || busy || answering) return false
    if (isCareer(league) && !opts?.career) {
      set({ error: 'That’s a GM move — in MyCareer you only follow your own player.', notice: null })
      return false
    }
    const next = structuredClone(league)
    let msg: string | void
    try {
      msg = fn(next, new Rng(next.rng))
    } catch (e) {
      if (e instanceof GmError) {
        set({ error: e.message, notice: null })
        return false
      }
      throw e
    }
    set({ league: next, error: null, notice: msg || null })
    if (saveId) void queueSave(saveId, next).catch((e) => set({ error: `Couldn’t save: ${(e as Error).message}` }))
    return true
  },

  async answerEvent(choice) {
    return (await mutate({ op: 'answerEvent', choice })) as EventLogEntry | null
  },

  async skipEvent() {
    await mutate({ op: 'skipEvent' })
  },

  async setEventFrequency(f) {
    await mutate({ op: 'setEventFrequency', frequency: f })
  },
}
})
