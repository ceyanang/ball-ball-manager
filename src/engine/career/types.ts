import type { Ratings } from '../types'
import type { ShotZone } from '../sim/game'
import type { GameSp } from './training'
import type { RoleId } from './trust'
import type { Asset } from '../gm/trade'
import type { PrimeState } from './prime'

export type CareerStatus = 'building' | 'draftNight' | 'active' | 'retired'
/** One answer to an in-game "you're open" moment. */
export type MomentAnswer = { kind: 'shoot'; zone?: ShotZone } | { kind: 'pass'; to: string } | { kind: 'drive' }
/** `floor` is 40 for builds made on (or migrated to) the 40 rating floor; missing on older 25-floor saves. */
export interface CareerBuild { max: Ratings; startFraction: number; startProgress: number; archetype: string; floor?: number; budget?: number
  /** Karma rebirth: OVR points he started above the normal 68 (missing = 0). Training prices and scouts read his growth net of it. */
  karma?: number
  /** Age decline: points each rating (and its ceiling, `max`) has lost for good (missing = none). */
  lost?: Partial<Record<keyof Ratings, number>> }
export interface GrowthEntry { season: number; day: number; key: keyof Ratings; delta: number; source: string }
/** The game being played right now: saved so a reload asks the same moment again (Task 7 fills `rngState`). */
export interface PendingGame { gameId: string; answers: MomentAnswer[]; rngState?: number }
export type TeamLabel = 'rebuilding' | 'competitive' | 'contender'
export type ReasonId = 'needsRole' | 'buildAround' | 'vetForKids' | 'contenderPiece'
export interface CareerOffer { teamId: string; salary: number; years: number; note: string; label?: TeamLabel; reason?: ReasonId; reasonText?: string }
/** A team that might want him: why, how much, and the role he'd likely get. */
export interface Suitor { teamId: string; label: TeamLabel; reason: ReasonId; reasonText: string; interest: number; role: RoleId; capRoom: boolean }
/** A package a CPU team offers for the player in `AgentState.tradeOffersFor` (`back` is what his team receives). */
export interface AgentTradeOffer { toTeamId: string; back: Asset[]; text: string }
/** MyCareer Agent state (missing on older saves = no loyalty, no request). */
export interface AgentState {
  loyal: { teamId: string; since: number } | null
  availableSince?: number
  preferred?: string[]
  request?: { kind: 'self' | 'teammate'; targetId?: string; since: number; shortlist?: string[] } | null
  cooldownUntil?: number
  scouting?: Suitor[]
  scoutedAt?: number
  tradeOffers?: AgentTradeOffer[] | null
  tradeOffersFor?: { kind: 'self' | 'teammate'; targetId: string } | null
}
/** A big move that should pop up over everything until he dismisses it. */
export interface CareerAlert { kind: 'trade' | 'cut'; title: string; lines: string[]; fromTeamId: string; toTeamId: string | null; season: number; day: number }
export interface CareerState {
  playerId: string; status: CareerStatus; build: CareerBuild
  draftTags: string[]; draftAnswers: number[]
  /** Game counts used for the reward share (played = full, simmed = half). */
  played: number; simmed: number
  growth: GrowthEntry[]; log: { season: number; text: string }[]
  pending: PendingGame | null
  /** A contract decision waiting on him (expiry, a cut): the calendar and the offseason stop until he picks. */
  offers?: CareerOffer[] | null
  /** A retirement prompt waiting on him (suggested: he may refuse; forced: he may not). */
  retirement?: { kind: 'suggest' | 'forced'; text: string } | null
  /** How many times he has refused to retire. */
  refusals?: number
  /** He suffered a season-ending injury this season (the summer heals `injury`, so the prompt reads this). */
  seasonInjury?: boolean
  /** He walked away by choice (not because the prompt forced it). */
  retiredEarly?: boolean
  /** The latest trade/cut, shown as a pop-up until dismissed. */
  alert?: CareerAlert | null
  /** The Agent: loyalty, requests, scouting (missing = none). */
  agent?: AgentState
  ending: { id: string; title: string; lines: string[] } | null
  /** Skill points in the bank (missing on older saves = 0), lifetime earned, recent earnings, trainings bought. */
  sp?: number
  spEarned?: number
  spLog?: { season: number; day: number; amount: number; source: string }[]
  trainings?: number
  /** Enter your prime (missing = never used). */
  prime?: PrimeState
  /** Badge store: tiers bought and SP spent on them (missing on older saves = 0). */
  badgesBought?: number
  badgeSpSpent?: number
  /** Coach trust (missing on older saves = starts at the default on his next game). `recent`: last ~10 impact scores (`impactScore`); `recentMin`: last ~8 minutes. */
  /** `leash`: a top-5 pick's baseline floor through his rookie window (missing = none). */
  trust?: { score: number; role: 'deepBench' | 'rotation' | 'sixthMan' | 'starter' | 'star'; sinceGames: number; recent: number[]; recentMin: number[]; games?: number; teamId?: string; leash?: number }
  /** His latest game as the coach saw it. */
  lastGame?: {
    gameId: string; min: number; pts: number; reb: number; ast: number; stl: number; blk: number; pm?: number
    /** Shots he contested on defence and how many went in (absent before matchup defence). */
    dfga?: number; dfgm?: number
    /** His impact score (`impactScore`; field name kept from when it was game score) and his average before this game. */
    gameScore: number; average: number | null; role: 'deepBench' | 'rotation' | 'sixthMan' | 'starter' | 'star'; trustDelta: number
  }
  /** What his latest game paid in SP, and why. */
  lastGameSp?: GameSp
  /** The season whose training camp already paid out (so a reload or replay can't pay twice). */
  campSeason?: number
  /** Summer recap snapshot (`summer.ts`): every rostered player's team once the season ended, and the transaction count then. */
  summer?: { season: number; teams: Record<string, string>; tx: number }
  /** His one name change is used (missing on older saves = still available). */
  renamed?: boolean
}

/** A finished career kept in the league after a karma rebirth: his ending, log and the numbers the ending read. */
export interface PastCareer {
  playerId: string
  ending: { id: string; title: string; lines: string[] } | null
  log: { season: number; text: string }[]
  summary: import('./endings').CareerSummary
}
