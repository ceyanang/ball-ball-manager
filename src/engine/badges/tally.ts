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
    zone: Object.fromEntries(TALLY_ZONES.map((z) => [z, emptyZone()])) as Record<ShotZone, ZoneTally>,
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

/** The flat numeric fields of a game tally (everything but `zone`), and each zone's fields: summed key by key. */
const FLAT_KEYS = Object.keys(emptyGameTally()).filter((k) => k !== 'zone') as Exclude<keyof GameTally, 'zone' | 'compact'>[]
const ZONE_KEYS = Object.keys(emptyZone()) as (keyof ZoneTally)[]

const addInto = (t: BadgeTally, g: GameTally) => {
  for (const k of FLAT_KEYS) t[k] = (t[k] ?? 0) + g[k]
  for (const z of TALLY_ZONES) {
    const a = (t.zone[z] ??= emptyZone()), b = g.zone[z]
    for (const k of ZONE_KEYS) a[k] = (a[k] ?? 0) + b[k]
  }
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
