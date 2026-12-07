import type { ShotZone } from '../sim/game'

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
