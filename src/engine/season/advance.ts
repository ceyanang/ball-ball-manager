import { playPendingAllStar, selectAllStars } from '../allstar/allstar'
import { primeStrength } from '../career/prime'
import { progressTick } from '../player/progress'
import { Rng } from '../rng'
import { simGame } from '../sim/game'
import { DEFAULT_MOMENT_RATE, momentOutcome, type MomentPlay, type MomentPrompt } from '../sim/moments'
import { awardGameSp } from '../career/training'
import { careerCoachRotation, recordTrustGame } from '../career/trust'
import { scopedPlayersOf, scopedRoster, withOvrMemo, withoutOvrMemo } from '../career/careerOvr'
import { rollSuddenMove } from '../career/contracts'
import { agentWaiting, weeklyAgent } from '../career/agent'
import { onCareerOffseasonStart } from '../career/offseason'
import { storyRng } from '../stories/state'
import type { PlayEvent } from '../sim/playlog'
import { autoRotation } from '../sim/rotation'
import { advanceOffseason, simFreeAgency, startOffseason } from '../gm/offseason'
import { aiFillRosters, processWaivers } from '../gm/roster'
import { aiTrades } from '../gm/trade'
import { rollInjuries, tickInjuries } from '../sim/injury'
import { addBoxToStatLines, trustStatIndex } from '../stats/stats'
import { foldGameTally, type GameTally } from '../badges/tally'
import { judgeInSeason } from '../badges/judge'
import type { Game, League, Phase, Player, Series } from '../types'
import { afterUserGame, beforeUserGame, onOffDay } from '../events/hooks'
import { buildMods, tickEffects, type GameMods } from '../events/mods'
import { advancePlayoffs, seedPlayoffs } from './playoffs'
import { pruneTraining } from '../gm/training'
import { afterDay, afterGame, onBadgeEarned, onBreakout, afterOffseason, onInjury, onRegularSeasonEnd, onReturn, onSeasonEnd, onSeriesDecided } from '../stories/hooks'

/** In-season rating changes happen every this many days of the regular season. */
const PROGRESS_EVERY = 10

/** A play-by-play log of one team's game for the day, kept for the watch-live view. */
/** `moments`: MyCareer only — the log position of each of his moments, by moment index. */
/** `plays`: MyCareer only — what each moment turned into (his choice, the shooter, the zone), by moment index. */
export interface WatchCapture { gameId: string; log: PlayEvent[]; moments?: number[]; plays?: MomentPlay[] }
/**
 * `preview` (MyCareer, watching): his first unanswered moment is noted in `preview.prompt` instead of pausing, the
 * game plays on with the best-looking picks, and the day stops right after his game (`PreviewStop`).
 */
export interface Capture { teamId: string; out: WatchCapture | null; preview?: { prompt: MomentPrompt | null } }

/** Thrown by `stepDay` once a previewed game (see `Capture.preview`) has reached a moment and finished. */
export class PreviewStop extends Error {
  constructor() { super('PreviewStop'); this.name = 'PreviewStop' }
}

/** MyCareer: the followed player's moment settings for `g` (his team plays, he is signed); undefined in every other game. */
function careerMods(league: League, g: Game, mods: GameMods | undefined, auto: boolean, preview?: Capture['preview']): GameMods | undefined {
  const c = league.career
  if (!c || c.status !== 'active') return mods
  const p = league.players[c.playerId]
  if (!p || !p.teamId || (g.homeId !== p.teamId && g.awayId !== p.teamId)) return mods
  const answers = c.pending?.gameId === g.id ? c.pending.answers : []
  const base: GameMods = mods ?? { shooting: {}, defense: {}, energy: {}, sit: [], chemistry: {} }
  const onPrompt = preview && ((prompt: MomentPrompt) => { preview.prompt ??= prompt })
  return { ...base, career: { playerId: p.id, rate: DEFAULT_MOMENT_RATE, answers, auto, playoffs: g.playoff !== null, ...(primeStrength(league) > 0 && { prime: primeStrength(league) }), ...(onPrompt && { onPrompt }) } }
}

function playGame(league: League, g: Game, rng: Rng, capture?: Capture, careerAuto = true): void {
  withOvrMemo(() => playGameInner(league, g, rng, capture, careerAuto))
}

function playGameInner(league: League, g: Game, rng: Rng, capture?: Capture, careerAuto = true): void {
  let log: PlayEvent[] | undefined = capture && (g.homeId === capture.teamId || g.awayId === capture.teamId) ? [] : undefined
  const mods = careerMods(league, g, buildMods(league, g), careerAuto, capture?.preview)
  // A game he plays by hand always keeps a log, so the moments that went his way can pay out skill points.
  const ownLog = !log && !!mods?.career && !careerAuto
  if (ownLog) log = []
  const marks: number[] = []
  const plays: MomentPlay[] = []
  if (log && mods?.career) { mods.career.marks = marks; mods.career.plays = plays }
  const tally: Record<string, GameTally> = {}
  const res = simGame(league.teams[g.homeId], league.teams[g.awayId], league.players, league.coaches, rng, log, mods, tally)
  // Reward share: a game he actually played counts full when played by hand, half when simmed.
  const c = league.career
  if (c && c.status === 'active') {
    const line = res.box.find((b) => b.playerId === c.playerId)
    if (line && line.min > 0) {
      if (careerAuto) c.simmed++; else c.played++
      // Skill points: 1 a game, more for beating his own average and for moments he cashed in (hand-played only).
      let good = 0
      if (!careerAuto && log) {
        for (let i = 0; i < plays.length; i++) {
          if (!plays[i] || marks[i] === undefined) continue
          if (momentOutcome(log, marks[i], plays[i], c.playerId, () => '')?.good) good++
        }
      }
      awardGameSp(league, line, good)
      recordTrustGame(league, line, g)
    }
  }
  if (g.homeId === league.userTeamId || g.awayId === league.userTeamId) tickEffects(league)
  if (log && capture && !ownLog) capture.out = mods?.career ? { gameId: g.id, log, moments: marks, plays } : { gameId: g.id, log }
  g.result = res
  addBoxToStatLines(league.statLines, g)
  foldGameTally(league, g.season, g.playoff !== null, tally, res.box)
  const duo = scopedPlayersOf(league, g.homeId, g.awayId)
  const hurt = (duo ?? Object.values(league.players)).filter((p) => p.injury && (p.teamId === g.homeId || p.teamId === g.awayId)).map((p) => p.id)
  tickInjuries([g.homeId, g.awayId], league.players, duo ?? undefined)
  for (const id of hurt) if (!league.players[id].injury) onReturn(league, id)
  for (const { playerId, injury } of rollInjuries(res, league.players, rng)) {
    league.players[playerId].injury = injury
    if (league.career && playerId === league.career.playerId && injury.severity === 'season') league.career.seasonInjury = true
    onInjury(league, playerId, injury)
  }
  if (!g.playoff) {
    const homeWon = res.homeScore > res.awayScore
    const hc = league.coaches[league.teams[g.homeId].coachId]
    const ac = league.coaches[league.teams[g.awayId].coachId]
    if (homeWon) { hc.wins++; ac.losses++ } else { hc.losses++; ac.wins++ }
  }
  afterGame(league, g)
  if (mods?.career && capture?.preview?.prompt) throw new PreviewStop()
}

/**
 * CPU coaches re-pick their depth charts as ratings move. The user's rotation is theirs to manage, unless they
 * ticked "let the coach handle it", in which case it is re-picked like everyone else's.
 */
export function refreshAiRotations(league: League): void {
  const byTeam: Record<string, Player[]> = {}
  for (const p of Object.values(league.players)) if (p.teamId) (byTeam[p.teamId] ??= []).push(p)
  for (const t of Object.values(league.teams)) {
    if (!byTeam[t.id]) continue
    if (t.id !== league.userTeamId) t.rotation = autoRotation(byTeam[t.id])
    else if (t.rotation.auto) t.rotation = careerCoachRotation(league, byTeam[t.id])
  }
}

/** Before every game day: a user on auto gets the coach's best healthy-aware depth chart and minutes. */
function autoUserRotation(league: League): void {
  const t = league.teams[league.userTeamId]
  if (!t?.rotation.auto) return
  const roster = scopedRoster(league, t.id) ?? Object.values(league.players).filter((p) => p.teamId === t.id)
  if (roster.length) t.rotation = careerCoachRotation(league, roster)
}

/** Mutates `league`: plays the current day and advances the calendar. Returns true when the user should look (a trade offer, or All-Star Weekend just got set). */
export function stepDay(league: League, rng: Rng, capture?: Capture, pause = false, careerAuto = true): boolean {
  return trustStatIndex(() => withOvrMemo(() => stepDayInner(league, rng, capture, pause, careerAuto)))
}

function stepDayInner(league: League, rng: Rng, capture: Capture | undefined, pause: boolean, careerAuto: boolean): boolean {
  if (league.phase === 'offseason') return false
  // MyCareer: a contract decision is waiting on him, so the calendar holds until he answers.
  if (league.career?.offers || league.career?.retirement || agentWaiting(league)) return true
  const userGameToday = league.games.find(
    (g) => g.day === league.day && !g.result && (league.phase === 'playoffs') === (g.playoff !== null) && (g.homeId === league.userTeamId || g.awayId === league.userTeamId),
  )
  if (pause) {
    // A pop-up pauses the day before anything is played; answering it and sim-ing again carries on.
    if (league.events.pending) return true
    if (userGameToday ? beforeUserGame(league, userGameToday) : (league.phase === 'regular' || userSeries(league)) && onOffDay(league)) return true
  }
  const newsFrom = league.news.length, txFrom = league.transactions.length
  let allStarNow = false
  const played: Game[] = []
  autoUserRotation(league)
  // Skipped the All-Star Weekend broadcast: the games play themselves.
  if (league.phase === 'regular') playPendingAllStar(league)
  for (const g of league.games) {
    if (g.day === league.day && !g.result && (league.phase === 'playoffs') === (g.playoff !== null)) {
      playGame(league, g, rng, capture, careerAuto)
      played.push(g)
    }
  }
  processWaivers(league)
  if (league.phase === 'regular') {
    if (league.day % 7 === 0 && league.day <= league.tradeDeadlineDay) aiTrades(league, rng, 3)
    aiFillRosters(league)
    if (league.day === league.allStarDay && selectAllStars(league)) allStarNow = true
    if (league.day % PROGRESS_EVERY === 0) {
      const evs = withoutOvrMemo(() => progressTick(league, rng))
      league.progress.push(...evs)
      for (const e of evs) if (e.breakout) onBreakout(league, league.players[e.playerId], e.breakout.potFrom)
      pruneTraining(league)
      onBadgeEarned(league, judgeInSeason(league))
      refreshAiRotations(league)
    }
    if (!league.games.some((g) => !g.playoff && !g.result)) {
      onRegularSeasonEnd(league)
      league.phase = 'playoffs'
      league.playoffs = seedPlayoffs(league)
      advancePlayoffs(league)
    }
  } else {
    const decided = new Set(league.playoffs?.series.filter((x) => x.winnerId).map((x) => x.id))
    advancePlayoffs(league)
    onSeriesDecided(league, (league.playoffs?.series ?? []).filter((x) => x.winnerId && !decided.has(x.id)).map((x) => x.id))
    if ((league.phase as Phase) === 'offseason') {
      withoutOvrMemo(() => {
        onSeasonEnd(league)
        startOffseason(league, rng)
        onCareerOffseasonStart(league)
      })
      afterDay(league, played, newsFrom, txFrom)
      return false
    }
  }
  const offer = afterDay(league, played, newsFrom, txFrom)
  const popup = pause && !!userGameToday && afterUserGame(league, userGameToday)
  // MyCareer: once a week the league may trade or cut him (weighted by how he is playing).
  let moved = false
  if (league.career?.status === 'active' && league.phase === 'regular' && league.day % 7 === 3) {
    const agent = weeklyAgent(league, storyRng(league, 823))
    moved = agent === 'offers' || (!agent && !!rollSuddenMove(league, storyRng(league, 811)))
  }
  league.day++
  return offer || allStarNow || popup || moved
}

/** `stopOnOffer`: pause when a CPU team sends the user a trade offer (the app does; scripts and tests don't). */
export interface SimOpts {
  stopOnOffer?: boolean
  /** Roll random pop-up events and pause on them (the app does; scripts and tests don't). */
  pauseForEvents?: boolean
  /** The caller hands over its own copy (the worker, which got it by postMessage): work on it in place instead of cloning ~MBs again. */
  owned?: boolean
}

export function simDays(league: League, days: number, opts: SimOpts = {}): League {
  if (league.phase === 'offseason') return league
  const next = opts.owned ? league : structuredClone(league)
  const rng = new Rng(next.rng)
  const phase = next.phase
  inDaysScope(next, () => {
    for (let i = 0; i < days && next.phase === phase && !next.career?.offers && !next.career?.retirement && !agentWaiting(next); i++) if (stepDay(next, rng, undefined, opts.pauseForEvents) && (opts.stopOnOffer || next.events.pending)) break
  })
  return next
}

/**
 * One scope for a whole run of sim days: the stat index is checked once, and (outside MyCareer leagues, whose Career OVR
 * moves with training) OVRs are remembered from day to day. Ratings only change inside `withoutOvrMemo` blocks, which
 * restart the memo, so a remembered OVR is never stale.
 */
function inDaysScope(league: League, run: () => void): void {
  trustStatIndex(() => (league.career ? run() : withOvrMemo(run)))
}

/** Plays one day exactly like `simDays(league, 1)`, also capturing the user's game as a play log (null on an off day). */
export function watchDay(league: League, opts: SimOpts = {}): { league: League; watch: WatchCapture | null } {
  if (league.phase === 'offseason') return { league, watch: null }
  // a single day pauses after one step whether or not an offer arrives
  const next = opts.owned ? league : structuredClone(league)
  const rng = new Rng(next.rng)
  const capture: Capture = { teamId: next.userTeamId, out: null }
  stepDay(next, rng, capture, opts.pauseForEvents)
  return { league: next, watch: capture.out }
}

/** The user's undecided series in the current bracket, if any. */
export function userSeries(league: League): Series | null {
  return league.playoffs?.series.find((s) => !s.winnerId && (s.highSeedId === league.userTeamId || s.lowSeedId === league.userTeamId)) ?? null
}

export function simUntil(league: League, target: 'regularEnd' | 'playoffsEnd' | 'deadline' | 'seriesEnd' | 'event', opts: SimOpts = {}): League {
  if (league.phase === 'offseason') return league
  const seriesId = target === 'seriesEnd' ? userSeries(league)?.id : undefined
  if (target === 'seriesEnd' && !seriesId) return league
  const next = opts.owned ? league : structuredClone(league)
  const rng = new Rng(next.rng)
  const startPhase = next.phase
  const done = () =>
    target === 'event' ? !!next.events.pending || next.phase !== startPhase :
    target === 'seriesEnd' ? next.phase === 'offseason' || !!next.playoffs?.series.find((s) => s.id === seriesId)?.winnerId :
    target === 'deadline' ? next.phase !== 'regular' || next.day >= next.tradeDeadlineDay
    : target === 'regularEnd' ? next.phase !== 'regular' : next.phase === 'offseason'
  // A trade offer for the user pauses the sim so they can answer it.
  inDaysScope(next, () => {
    for (let guard = 0; !done() && !next.career?.offers && !next.career?.retirement && !agentWaiting(next) && guard < 1000; guard++) if (stepDay(next, rng, undefined, opts.pauseForEvents) && (opts.stopOnOffer || next.events.pending)) break
  })
  return next
}

/** Offseason steps run off the main thread too: one step forward, or some free-agency days. */
export function offseasonStep(league: League, cmd: { type: 'offseason' } | { type: 'faDays'; days: number }, opts: { owned?: boolean } = {}): League {
  const next = opts.owned ? league : structuredClone(league)
  const rng = new Rng(next.rng)
  const newsFrom = next.news.length, txFrom = next.transactions.length
  // Free-agency days post their own stories day by day.
  const faStep = cmd.type === 'faDays' || next.offseason?.step === 'freeAgency'
  // Ratings are fixed after the Finals' progression (MyCareer excepted), so one scope covers the step and its stories.
  const scoped = <T>(fn: () => T): T => (next.career ? fn() : withOvrMemo(fn))
  scoped(() => {
    if (cmd.type === 'offseason') advanceOffseason(next, rng)
    else simFreeAgency(next, rng, cmd.days)
    if (!faStep) afterOffseason(next, newsFrom, txFrom, false)
  })
  return next
}
