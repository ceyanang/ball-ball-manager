import { createLeague } from '../league/create'
import { Rng } from '../rng'
import { encodeHeritage, type Heritage } from '../face/heritage'
import { lookOf, normalizeLook, type FaceLook } from '../face/look'
import { generatePlayer } from '../player/generate'
import { hashId, isPlayStyle, rollPlayStyle, type PlayStyle } from '../player/playStyle'
import type { League, Player, Position, Ratings } from '../types'
import { isValidBuild, makeBuild, startRatings } from './build'
import { careerOvr } from './careerOvr'
import { emptyCareer } from './state'
import { KARMA_START_OVR, rebirthRatings } from './rebirth'
import { START_OVR } from './careerOvr'

export interface CareerBuildInput { max: Ratings; pos: Position; first: string; last: string; heritage?: Heritage; look?: FaceLook; heightIn: number; playStyle?: PlayStyle
  /** Karma rebirth: the Career OVR he starts at (above 68; see `rebirth.ts`). */
  karmaOvr?: number }

/**
 * The followed player for a build (undrafted, age 19, karma head start if any), rolled from `rng` so the league's own
 * stream is untouched. Not yet added to the league.
 */
export function makeCareerPlayer(rng: Rng, season: number, b: CareerBuildInput): Player {
  if (!isValidBuild(b.max)) throw new Error('That build is not valid: every maximum must be 25–99 and the points must fit the budget.')
  const base = generatePlayer(rng, { season, age: 19, pos: b.pos, targetOvr: 60 })
  const careerBuild = makeBuild(b.max, b.pos)
  const karmaOvr = Math.round(Math.min(KARMA_START_OVR, b.karmaOvr ?? START_OVR))
  const ratings = karmaOvr > START_OVR ? rebirthRatings(b.max, b.pos, karmaOvr) : startRatings(b.max)
  if (karmaOvr > START_OVR) careerBuild.karma = karmaOvr - START_OVR
  const p: Player = {
    ...base,
    firstName: b.first.trim() || 'Rookie', lastName: b.last.trim() || 'Hooper',
    heightIn: b.heightIn, pos: b.pos, age: 19, pot: 99,
    faceSeed: b.heritage ? encodeHeritage(base.faceSeed, b.heritage) : base.faceSeed,
    ratings, careerBuild, teamId: null, contract: null, injury: null, morale: 70, draft: null,
  }
  if (b.look) p.face = normalizeLook(b.look, lookOf(p))
  p.playStyle = isPlayStyle(b.playStyle) ? b.playStyle : rollPlayStyle(b.pos, p.ratings, hashId(p.id))
  p.ratingHistory = [{ season, ovr: careerOvr(p) }]
  return p
}

/** A normal league plus the followed player (undrafted, age 19) and `career` in draft-night status. */
export function createCareerLeague(opts: { seed: number; name: string; build: CareerBuildInput; season?: number }): League {
  const b = opts.build
  if (!isValidBuild(b.max)) throw new Error('That build is not valid: every maximum must be 25–99 and the points must fit the budget.')
  const season = opts.season ?? 1
  const league = createLeague({ seed: opts.seed, userTeamIndex: 0, name: opts.name, season })
  // The player rolls from his own seeded stream so the league itself is exactly the normal one for this seed.
  const p = makeCareerPlayer(Rng.fromSeed((opts.seed ^ 0x6d79c0de) >>> 0), season, b)
  league.players[p.id] = p
  league.career = { ...emptyCareer(p.id, p.careerBuild!), status: 'draftNight' }
  return league
}
