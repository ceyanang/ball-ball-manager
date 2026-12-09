import type { ShotZone } from '../sim/game'
import type { BoxLine, League } from '../types'

/** One shot zone's counts for a player. */
export interface ZoneTally {
  fga: number; fgm: number
  /** Expected assisted attempts (each attempt adds the chance it would be assisted if made; no Rng) and assisted makes. */
  astA: number; astM: number
  /** Tightly contested attempts / makes. */
  tightA: number; tightM: number
  /** As the contesting defender: attempts / makes against him. */
  dfga: number; dfgm: number
}

/**
 * What badges and the shot-zone splits read, per player per season (regular season and playoffs apart).
 * Only fields a badge or a stat-page split reads. Filled by the sim with no Rng use.
 */
export interface BadgeTally {
  season: number; playoffs: boolean; playerId: string
  /** Older seasons keep only what the shot-zone splits read (zone FGM/FGA/assisted makes, clutch); see `compactTallies`. */
  compact?: true
  /** Seasons `from`..`to` folded into one entry (`foldOldTallies`): career splits keep them, per-season views skip it. `season` is `to`. */
  span?: { from: number; to: number }
  games: number; min: number
  zone: Record<ShotZone, ZoneTally>
  /** Clutch shots (Q4 close late, or OT). */
  clutchA: number; clutchM: number
  andOnes: number
  /** Drives (layup / driving-dunk attempts, fouled ones too) and how many were blocked or stripped/charged. */
  drives: number; stripped: number
  /** Rim shots contested by a taller defender. */
  tallA: number; tallM: number
  /** His shots where his man had strong help behind him. */
  helpA: number; helpM: number
  /** His jumpers (mid / three) late in a stint. */
  lateA: number; lateM: number
  /** Possessions he handled, his turnovers then, and how many were steals (passes picked); same late in a stint. */
  touches: number; tovH: number; picked: number; lateTouches: number; lateTov: number
  /** Assists on inside shots (layup, dunks, close, post). */
  insideAst: number
  /** His defensive rebounds and his team's points on the next possession. */
  outlets: number; outletPts: number
  /** Possessions he guarded the ball handler, and his steals then. */
  onBallT: number; onBallStl: number
  /** Jumpers he contested as a help neighbour (shared between neighbours) and makes. */
  helpDA: number; helpDM: number
  /** Shots he contested late in a stint, and makes. */
  lateDA: number; lateDM: number
  /** Team context while he is on the floor: offensive possessions/points, opponent rim attempts/makes, defensive-rebound chances/boards. */
  onPoss: number; onPts: number; onRimA: number; onRimM: number; onDrebCh: number; onDreb: number
  /** Consistency: per-game sums and sums of squares (game score, threes made, jumpers made). */
  sq: { gs: number; gsSq: number; tpm: number; tpmSq: number; jm: number; jmSq: number }
}

export type GameTally = Omit<BadgeTally, 'season' | 'playoffs' | 'playerId' | 'games' | 'sq'>

export const tallyKey = (season: number, playoffs: boolean, playerId: string): string => `${season}:${playoffs ? 'p' : 'r'}:${playerId}`

export const TALLY_ZONES: readonly ShotZone[] = ['layup', 'driveDunk', 'standDunk', 'close', 'post', 'mid', 'three']

const emptyZone = (): ZoneTally => ({ fga: 0, fgm: 0, astA: 0, astM: 0, tightA: 0, tightM: 0, dfga: 0, dfgm: 0 })

export function emptyGameTally(): GameTally {
  return {
    min: 0,
    zone: { layup: emptyZone(), driveDunk: emptyZone(), standDunk: emptyZone(), close: emptyZone(), post: emptyZone(), mid: emptyZone(), three: emptyZone() },
    clutchA: 0, clutchM: 0, andOnes: 0, drives: 0, stripped: 0, tallA: 0, tallM: 0, helpA: 0, helpM: 0, lateA: 0, lateM: 0,
    touches: 0, tovH: 0, picked: 0, lateTouches: 0, lateTov: 0, insideAst: 0, outlets: 0, outletPts: 0, onBallT: 0, onBallStl: 0,
    helpDA: 0, helpDM: 0, lateDA: 0, lateDM: 0, onPoss: 0, onPts: 0, onRimA: 0, onRimM: 0, onDrebCh: 0, onDreb: 0,
  }
}

export function emptyTally(season: number, playoffs: boolean, playerId: string): BadgeTally {
  return { season, playoffs, playerId, games: 0, ...emptyGameTally(), sq: { gs: 0, gsSq: 0, tpm: 0, tpmSq: 0, jm: 0, jmSq: 0 } }
}

/** Game score of one box line (same formula as `player/progress.ts`). */
const gameScoreOf = (b: BoxLine) =>
  b.pts + 0.4 * b.fgm - 0.7 * b.fga - 0.4 * (b.fta - b.ftm) + 0.7 * b.oreb + 0.3 * b.dreb + b.stl + 0.7 * b.ast + 0.7 * b.blk - 0.4 * b.pf - b.tov

/**
 * Sums one game's tally into a season tally, field by field (written out so every access is a plain property: this runs for
 * every player of every game). `FLAT_KEYS`/`ZONE_KEYS` list the same fields; a test-free guard below keeps them in step.
 */
const FLAT_KEYS = Object.keys(emptyGameTally()).filter((k) => k !== 'zone') as Exclude<keyof GameTally, 'zone' | 'compact'>[]
const ZONE_KEYS = Object.keys(emptyZone()) as (keyof ZoneTally)[]
if (FLAT_KEYS.length !== 32 || ZONE_KEYS.length !== 8) throw new Error('tally.ts: addInto is out of step with the tally fields')

const addZone = (a: ZoneTally, b: ZoneTally) => {
  a.fga = (a.fga ?? 0) + b.fga
  a.fgm = (a.fgm ?? 0) + b.fgm
  a.astA = (a.astA ?? 0) + b.astA
  a.astM = (a.astM ?? 0) + b.astM
  a.tightA = (a.tightA ?? 0) + b.tightA
  a.tightM = (a.tightM ?? 0) + b.tightM
  a.dfga = (a.dfga ?? 0) + b.dfga
  a.dfgm = (a.dfgm ?? 0) + b.dfgm
}

const addInto = (t: BadgeTally, g: GameTally) => {
  t.min = (t.min ?? 0) + g.min
  t.clutchA = (t.clutchA ?? 0) + g.clutchA
  t.clutchM = (t.clutchM ?? 0) + g.clutchM
  t.andOnes = (t.andOnes ?? 0) + g.andOnes
  t.drives = (t.drives ?? 0) + g.drives
  t.stripped = (t.stripped ?? 0) + g.stripped
  t.tallA = (t.tallA ?? 0) + g.tallA
  t.tallM = (t.tallM ?? 0) + g.tallM
  t.helpA = (t.helpA ?? 0) + g.helpA
  t.helpM = (t.helpM ?? 0) + g.helpM
  t.lateA = (t.lateA ?? 0) + g.lateA
  t.lateM = (t.lateM ?? 0) + g.lateM
  t.touches = (t.touches ?? 0) + g.touches
  t.tovH = (t.tovH ?? 0) + g.tovH
  t.picked = (t.picked ?? 0) + g.picked
  t.lateTouches = (t.lateTouches ?? 0) + g.lateTouches
  t.lateTov = (t.lateTov ?? 0) + g.lateTov
  t.insideAst = (t.insideAst ?? 0) + g.insideAst
  t.outlets = (t.outlets ?? 0) + g.outlets
  t.outletPts = (t.outletPts ?? 0) + g.outletPts
  t.onBallT = (t.onBallT ?? 0) + g.onBallT
  t.onBallStl = (t.onBallStl ?? 0) + g.onBallStl
  t.helpDA = (t.helpDA ?? 0) + g.helpDA
  t.helpDM = (t.helpDM ?? 0) + g.helpDM
  t.lateDA = (t.lateDA ?? 0) + g.lateDA
  t.lateDM = (t.lateDM ?? 0) + g.lateDM
  t.onPoss = (t.onPoss ?? 0) + g.onPoss
  t.onPts = (t.onPts ?? 0) + g.onPts
  t.onRimA = (t.onRimA ?? 0) + g.onRimA
  t.onRimM = (t.onRimM ?? 0) + g.onRimM
  t.onDrebCh = (t.onDrebCh ?? 0) + g.onDrebCh
  t.onDreb = (t.onDreb ?? 0) + g.onDreb
  addZone((t.zone.layup ??= emptyZone()), g.zone.layup)
  addZone((t.zone.driveDunk ??= emptyZone()), g.zone.driveDunk)
  addZone((t.zone.standDunk ??= emptyZone()), g.zone.standDunk)
  addZone((t.zone.close ??= emptyZone()), g.zone.close)
  addZone((t.zone.post ??= emptyZone()), g.zone.post)
  addZone((t.zone.mid ??= emptyZone()), g.zone.mid)
  addZone((t.zone.three ??= emptyZone()), g.zone.three)
}

/**
 * Adds one game's tallies into `l.badgeTally` (keyed by player, not team, so a mid-season trade keeps one record).
 * Only players who got on the floor count a game; consistency sums come from this game's box line.
 */
export function foldGameTally(l: League, season: number, playoffs: boolean, perGame: Record<string, GameTally>, box: BoxLine[]): void {
  const byId = new Map(box.map((b) => [b.playerId, b]))
  for (const [id, g] of Object.entries(perGame)) {
    const b = byId.get(id)
    if (!b || b.min <= 0) continue
    const k = tallyKey(season, playoffs, id)
    const t = (l.badgeTally[k] ??= emptyTally(season, playoffs, id))
    addInto(t, g)
    t.games++
    const gs = gameScoreOf(b), jm = g.zone.mid.fgm + g.zone.three.fgm
    t.sq.gs += gs; t.sq.gsSq += gs * gs
    t.sq.tpm += b.tpm; t.sq.tpmSq += b.tpm * b.tpm
    t.sq.jm += jm; t.sq.jmSq += jm * jm
  }
}

/**
 * Seasons before `keepFrom` shrink to what career shot-zone splits read (zone FGM / FGA / assisted makes, games, minutes,
 * clutch). Judging only ever reads the season being judged, so the full detail is kept just for the current one.
 */
export function compactTallies(l: League, keepFrom: number): void {
  for (const [k, t] of Object.entries(l.badgeTally)) {
    if (t.season >= keepFrom || t.compact) continue
    const zone = Object.fromEntries(TALLY_ZONES.map((z) => [z, { fga: t.zone[z].fga, fgm: t.zone[z].fgm, astM: t.zone[z].astM }]))
    l.badgeTally[k] = { season: t.season, playoffs: t.playoffs, playerId: t.playerId, compact: true, games: t.games, min: t.min, zone, clutchA: t.clutchA, clutchM: t.clutchM } as unknown as BadgeTally
  }
}

/** Seasons of per-season tally detail kept; older ones fold into one entry per player (and regular season / playoffs). */
export const TALLY_DETAIL_SEASONS = 4

/**
 * Compact tallies older than the detail window fold into a single spanning entry per player and type, so a long save
 * stops growing by a tally per player per season. Career shot-zone splits sum the same numbers; only the per-season
 * rows for those old seasons are gone.
 */
export function foldOldTallies(l: League, keepFrom: number): void {
  const groups = new Map<string, { keys: string[]; tallies: BadgeTally[] }>()
  for (const k in l.badgeTally) {
    const t = l.badgeTally[k]
    if (t.season >= keepFrom || !t.compact) continue
    const g = `${t.playerId}|${t.playoffs ? 'p' : 'r'}`
    const e = groups.get(g)
    if (e) { e.keys.push(k); e.tallies.push(t) } else groups.set(g, { keys: [k], tallies: [t] })
  }
  for (const { keys, tallies } of groups.values()) {
    if (keys.length === 1) continue
    tallies.sort((a, b) => a.season - b.season)
    const last = tallies[tallies.length - 1]
    const zone = Object.fromEntries(TALLY_ZONES.map((z) => [z, {
      fga: tallies.reduce((n, t) => n + t.zone[z].fga, 0), fgm: tallies.reduce((n, t) => n + t.zone[z].fgm, 0), astM: tallies.reduce((n, t) => n + t.zone[z].astM, 0),
    }]))
    const merged = {
      season: last.season, playoffs: last.playoffs, playerId: last.playerId, compact: true, span: { from: tallies[0].span?.from ?? tallies[0].season, to: last.season },
      games: tallies.reduce((n, t) => n + t.games, 0), min: tallies.reduce((n, t) => n + t.min, 0), zone,
      clutchA: tallies.reduce((n, t) => n + t.clutchA, 0), clutchM: tallies.reduce((n, t) => n + t.clutchM, 0),
    } as unknown as BadgeTally
    for (const k of keys) delete l.badgeTally[k]
    l.badgeTally[tallyKey(merged.season, merged.playoffs, merged.playerId)] = merged
  }
}
