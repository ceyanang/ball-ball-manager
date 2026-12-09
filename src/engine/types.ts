import type { RivalryState } from './rivals/state'
import type { EventsState } from './events/state'
import type { CareerBuild, CareerState, PastCareer } from './career/types'
import type { BadgeTally } from './badges/tally'
import type { PlayerBadges } from './badges/budget'
import type { BadgeEvent } from './badges/judge'
export type Position = 'PG' | 'SG' | 'SF' | 'PF' | 'C'
export type Conference = 'East' | 'West'
export type CoachStyle = 'pace' | 'three' | 'defense' | 'balanced'
export type Phase = 'regular' | 'playoffs' | 'offseason'

export interface Ratings {
  // Outside Scoring
  closeShot: number
  midRangeShot: number
  threePointShot: number
  freeThrow: number
  shotIQ: number
  offensiveConsistency: number
  // Inside Scoring
  layup: number
  standingDunk: number
  drivingDunk: number
  postHook: number
  postFade: number
  postControl: number
  drawFoul: number
  hands: number
  // Playmaking
  passAccuracy: number
  ballHandle: number
  speedWithBall: number
  passIQ: number
  passVision: number
  // Defense
  interiorDefense: number
  perimeterDefense: number
  steal: number
  block: number
  helpDefenseIQ: number
  passPerception: number
  defensiveConsistency: number
  // Rebounding
  offensiveRebound: number
  defensiveRebound: number
  // Athleticism
  speed: number
  agility: number
  strength: number
  vertical: number
  stamina: number
  hustle: number
  overallDurability: number
  // Mental / Misc
  intangibles: number
}
export interface Contract { salary: number; expires: number }
export interface Injury { type: string; gamesRemaining: number; severity: 'dtd' | 'short' | 'long' | 'season' }
export interface DraftInfo { season: number; round: number; pick: number; teamId: string }
import type { PlayStyle } from './player/playStyle'
import type { FaceLook } from './face/look'
export interface Player {
  id: string; firstName: string; lastName: string; age: number; heightIn: number; pos: Position
  jersey: number; hometown: string; college: string; ratings: Ratings; pot: number; faceSeed: number
  teamId: string | null; contract: Contract | null; injury: Injury | null; morale: number; draft: DraftInfo | null
  ratingHistory: { season: number; ovr: number }[]
  /** Set once a player hangs it up; retired players stay in the save for history. */
  retired?: boolean
  /** Season he retired in (absent on saves from before it was kept; `retiredSeasonOf` infers it). */
  retiredSeason?: number
  /** Fixed play style, rolled once at generation (never changes); shapes sim habits and in-sim boosts only. */
  playStyle: PlayStyle
  /** MyCareer: set only on the followed player; his league-visible OVR is the Career OVR. */
  careerBuild?: CareerBuild
  /** A chosen look (MyCareer builder); absent → the face rolls from `faceSeed`. */
  face?: FaceLook
  /** Badges held (earned from results; seeded from ratings before any). Absent → read through `badgesOf`. */
  badges?: PlayerBadges
}
/** Every rostered player id appears exactly once across the three lists. */
export interface Rotation {
  starters: string[]; bench: string[]; inactive: string[]
  /** Planned minutes per active player (sums to 240). Absent → the coach's suggested minutes. */
  minutes?: Record<string, number>
  /** The coach re-picks the optimal starters, bench and minutes before every game. */
  auto?: boolean
}
export interface Team {
  id: string; city: string; name: string; abbrev: string; conf: Conference
  colors: { primary: string; secondary: string }; coachId: string; rotation: Rotation
}
export interface Coach {
  id: string; firstName: string; lastName: string; faceSeed: number; age: number
  style: CoachStyle; dev: number; teamId: string | null; wins: number; losses: number
}
export interface BoxLine {
  playerId: string; teamId: string; gs: boolean; min: number; pts: number; oreb: number; dreb: number
  ast: number; stl: number; blk: number; tov: number; pf: number; fgm: number; fga: number; tpm: number; tpa: number
  ftm: number; fta: number; pm: number
  /** Shots this player contested on defence, and how many went in (oFG%). Absent in games from before matchup defence. */
  dfga?: number; dfgm?: number
}
export interface GameResult {
  homeScore: number; awayScore: number; quarters: { home: number[]; away: number[] }
  ot: number; box: BoxLine[]; potg: string
  /** Go-ahead score for the winner in the final minute of the last period (buzzer: on the final possession). */
  clutch?: { playerId: string; buzzer: boolean } | null
  /** The winner's largest deficit during the game. */
  comeback?: number
}
export interface Game {
  id: string; season: number; day: number; homeId: string; awayId: string
  playoff: { round: number; seriesId: string; gameNum: number } | null; result: GameResult | null
}
export interface StatLine extends Omit<BoxLine, 'pm' | 'gs'> {
  season: number; playoffs: boolean; gp: number; gs: number; pm: number
  /** Defensive-rating pieces summed over his games (`stats/drtg.ts`); absent for seasons with no kept box scores. */
  stops?: number; dPoss?: number; dOppPts?: number; dScPoss?: number
  /** A retired player's seasons with one team folded into this line (`stats/compact.ts`); `season` is the last of them. */
  span?: { from: number; to: number; seasons: number }
}
export interface Series {
  id: string; round: number; conf: Conference | null; highSeedId: string; lowSeedId: string
  highSeed: number; lowSeed: number; highWins: number; lowWins: number; bestOf: 5 | 7; winnerId: string | null
}
export interface PlayoffBracket { season: number; series: Series[]; championId: string | null }
export interface ProgressEvent {
  season: number; day: number; playerId: string; teamId: string; from: number; to: number
  /** A development-slot player whose ceiling just jumped. */
  breakout?: { potFrom: number; potTo: number }
}
export interface DraftPick { id: string; season: number; round: 1 | 2; originalTeamId: string; ownerId: string }
export type TxType = 'trade' | 'sign' | 'resign' | 'release' | 'claim' | 'draft' | 'retire' | 'fire' | 'hire'
export interface Transaction { season: number; day: number; phase: Phase; type: TxType; teamIds: string[]; playerIds: string[]; text: string }
export interface DeadMoney { teamId: string; playerId: string; salary: number; expires: number }
export interface Waiver { playerId: string; fromTeamId: string; contract: Contract }
export interface FaOffer { playerId: string; teamId: string; salary: number; years: number }
export interface DraftSlot { pick: number; round: 1 | 2; teamId: string; pickId: string; playerId: string | null }
export interface LotteryEntry { teamId: string; odds: number; preSlot: number; pick: number }
export interface DraftState {
  season: number; prospects: string[]; lottery: LotteryEntry[]; order: DraftSlot[]
  /** Hidden scouting noise per prospect: shown OVR is a range around the truth, POT a fuzzy grade. */
  scout: Record<string, { ovrLo: number; ovrHi: number; pot: number }>
}
export type OffseasonStep = 'awards' | 'recap' | 'lottery' | 'draft' | 'resign' | 'freeAgency' | 'ready'
export interface OffseasonReport {
  retired: { playerId: string; teamId: string | null; age: number; ovr: number }[]
  changes: { playerId: string; teamId: string | null; from: number; to: number }[]
  coaching: { teamId: string; firedId: string | null; hiredId: string }[]
}
export interface OffseasonState {
  step: OffseasonStep; faDay: number; report: OffseasonReport
  /** Rejected re-sign offers per player; at 3 he walks. */
  resignTries: Record<string, number>
  /** The emergency rebuild has been used this offseason (absent in older saves = not yet). */
  rebuilt?: boolean
  /** Franchise icons the user protected from the emergency rebuild (absent = none). */
  rebuildKept?: string[]
}
export type TradeAsset = { kind: 'player'; id: string } | { kind: 'pick'; id: string }

export type NewsKind =
  | 'bigGame' | 'tripleDouble' | 'nearTriple' | 'gameWinner' | 'rookie' | 'careerHigh' | 'record' | 'streak'
  | 'comeback' | 'overtime' | 'injury' | 'series' | 'champion' | 'award' | 'hof' | 'badge'
export interface NewsItem {
  id: string; season: number; day: number; playoffs: boolean; kind: NewsKind; emoji: string; title: string; text: string
  playerIds: string[]; teamIds: string[]; gameId?: string; weight: number
}
export type PersonaId = 'insider' | 'stats' | 'hater' | 'superfan'
export type PostAuthor =
  | { kind: 'fan'; handle: string; name: string; seed: number; teamId: string | null }
  | { kind: 'persona'; id: PersonaId }
  | { kind: 'player'; playerId: string }
export interface Post {
  id: string; season: number; day: number; author: PostAuthor; text: string; likes: number; reposts: number
  playerIds: string[]; teamIds: string[]; gameId?: string; tone: 'hype' | 'roast' | 'neutral'
}
export type InboxKind = 'trade' | 'coach' | 'contract' | 'morale' | 'tradeRequest' | 'roster' | 'freeAgent' | 'expiring' | 'injury' | 'award'
export interface TradeOffer { teamId: string; theyGive: TradeAsset[]; youGive: TradeAsset[]; status: 'open' | 'accepted' | 'declined' | 'expired' }
export interface InboxItem {
  id: string; season: number; day: number; phase: Phase; kind: InboxKind
  /** Dedupe key: the same key is never pinged twice. */
  key: string; title: string; body: string; link?: string; read: boolean; dismissed: boolean; offer?: TradeOffer
}
export type RecordStat = 'pts' | 'reb' | 'ast' | 'stl' | 'blk' | 'tpm'
export type RecordScope = 'game' | 'season' | 'career'
export interface RecordHolder { value: number; playerId: string; teamId: string; season: number; gameId?: string }
export interface RecordEntry extends RecordHolder { prev: RecordHolder | null }
export type RecordBook = Record<RecordScope, Partial<Record<RecordStat, RecordEntry>>>
export interface Records { league: RecordBook; teams: Record<string, RecordBook> }
export interface SeasonAwards {
  season: number; championId: string | null; championRoster: string[]
  mvp: string | null; dpoy: string | null; roy: string | null; smoy: string | null; mip: string | null
  coy: { coachId: string; teamId: string } | null; finalsMvp: string | null
  allLeague: string[][]; allDefense: string[][]; allRookie: string[]
}
export interface SeasonHistory {
  season: number; championId: string | null; runnerUpId: string | null; finals: string
  standings: { teamId: string; w: number; l: number; conf: Conference }[]
  leaders: { stat: string; playerId: string; teamId: string; value: number }[]
}
export interface HofEntry { playerId: string; season: number; score: number }
/** A number a team retired for a player. `season` is when he retired; `seasons`/`titles`/`score` are his time with that team. */
export interface RetiredJersey {
  teamId: string; playerId: string; number: number; season: number
  seasons: number; titles: number; score: number; door: 'star' | 'loyal'
}
export interface CareerHigh { gp: number; pts: number; reb: number; ast: number }
export type AllStarKind = 'allstar' | 'rising'
/**
 * An All-Star Weekend game. Its two sides are synthetic teams (ids start with "asg-") that exist only here; the game
 * never touches stat lines, records, career highs or standings.
 */
export interface AllStarEvent {
  season: number; kind: AllStarKind; day: number
  /** [East, West] for the All-Star game; [Rookies, Sophomores] for Rising Stars. Index 0 is the home side. */
  teams: [Team, Team]
  /** Fan vote totals for everyone selected. */
  votes: Record<string, number>
  result: GameResult | null; mvp: string | null
}
/** A player the GM is investing in: he develops faster and can break out past his ceiling. */
export interface TrainingSlot { playerId: string; season: number; day: number }

export interface League {
  version: 20; name: string; seed: number; rng: { s: number }; season: number; phase: Phase; day: number
  userTeamId: string; teams: Record<string, Team>; players: Record<string, Player>; coaches: Record<string, Coach>
  games: Game[]; statLines: Record<string, StatLine>; playoffs: PlayoffBracket | null
  progress: ProgressEvent[]
  /** Players the user follows (shown with a star). */
  favoritePlayerIds: string[]
  picks: DraftPick[]; draft: DraftState | null
  /** Drafted but unsigned players: playerId → teamId. */
  draftRights: Record<string, string>
  transactions: Transaction[]; deadMoney: DeadMoney[]; waivers: Waiver[]; faOffers: FaOffer[]
  offseason: OffseasonState | null
  tradeDeadlineDay: number
  /** Mid-season day when All-Star Weekend is held (0 = none). */
  allStarDay: number
  /** Every All-Star Weekend game played or pending, oldest first. */
  allStars: AllStarEvent[]
  /** Development slots: the players the user is investing in. */
  training: TrainingSlot[]
  news: NewsItem[]; social: Post[]; inbox: InboxItem[]
  awards: SeasonAwards[]; history: SeasonHistory[]; records: Records; hof: HofEntry[]; retiredJerseys: RetiredJersey[]
  /**
   * Fan sentiment, −100..100. `players` is short-term buzz from recent games; `base` is each rostered player's
   * long-term following (tenure, loyalty, stardom, form, +/-, hardware), recomputed weekly. Shown value = base + buzz·0.6.
   */
  fans: { players: Record<string, number>; teams: Record<string, number>; base: Record<string, number> }
  careerHighs: Record<string, CareerHigh>
  /** Counter for story ids. */
  storySeq: number
  /** Random pop-up events: pending prompt, temporary effects, log. */
  events: EventsState
  /** Team chemistry 0–100 per team (starts at 50). */
  chemistry: Record<string, number>
  /** Rival heat, dynamic rivals and the rival-game showing tally. */
  rivalry: RivalryState
  /** MyCareer: the followed player's state; null in a normal GM league. */
  career: CareerState | null
  /** MyCareer: careers that ended before the one followed now (same-league karma rebirth), oldest first. */
  pastCareers: PastCareer[]
  /** Badge evidence per player per season (`tallyKey`): full for the latest season, compacted to zone splits before that. */
  badgeTally: Record<string, BadgeTally>
  /** Badges gained this season (in-season checks) plus last offseason's judgment: NEW marks and stories. */
  badgeEvents: BadgeEvent[]
}
