import { ovrOf, withOvrMemo } from '../career/careerOvr'
import { OT_MIN, QUARTER_MIN, STARTERS } from '../constants'
import type { Rng } from '../rng'
import type { BoxLine, Coach, CoachStyle, GameResult, Player, Ratings, Team } from '../types'
import type { PlayEvent, Side } from './playlog'
import type { GameMods } from '../events/mods'
import { drawRivalForms } from '../rivals/tilt'
import { generatePlayerArchetype } from '../player/archetype'
import { derivedFor } from '../career/careerOvr'
import { applyHabits, boostedRatings, smartIqOf, STYLE_HABITS } from '../player/playStyle'
import { courtSlots, gameLineup, lineupPenalties, minutesTargets, SLOTS, slotFit } from './rotation'
import { assignMatchups, helpFor, helpNeighbours } from './matchups'
import { chooseSubs, isBlowout, returnStarterSwaps, SUB, type SubInput } from './subs'
import { MomentPause, lookFor, momentTriggers, type MomentOption } from './moments'
import { SITUATIONS, optionsFor, rollSituation, situationWeights } from './situations'
import { chargeChance, coverageFor, passRisk, stealChance, stripChance } from './situationPlay'
import { emptyGameTally, type GameTally } from '../badges/tally'
import { badgeEffects, badgeUsageMult } from '../badges/effects'
import { CURVE, curveRating, simRatings, versatilityBonus } from './skillCurve'
import type { BadgeId } from '../badges/catalog'

/** Tuning constants (calibrated by the realism tests). */
/**
 * MyCareer prime (`career/prime.ts`): for the followed player only, while his prime runs (scaled by `CareerMods.prime`,
 * which eases from 1 to 0 over two seasons after a prime that ended before 30). More of the offence (usage),
 * a better make rate (percentage points, like `GameMods.shooting`), and more of the boards and dimes. Sim-only.
 */
export const PRIME_FX = { usage: 1.2, shooting: 3, reb: 1.2, pass: 1.8 }

export const K = {
  /** Rival-game volatility (make-probability units): each player's on/off-night spread and the vet/new-guy mean tilt. */
  rivalSd: 0.10,
  rivalTilt: 0.03,
  /** Rating treated as league-average in all make/miss formulas. */
  pivot: 75,
  basePace: 97.8,
  paceStyle: 4,
  defenseStylePace: -2,
  tovBase: 0.1295,
  stealShare: 0.56,
  commonFoul: 0.07,
  rimBase: 0.577,
  closeBase: 0.4744,
  postBase: 0.4603,
  midBase: 0.3558,
  threeBase: 0.2538,
  /** Three-point make-probability per rating point (steeper than `shooterK`: picky shot selection leaves the good shooters taking them). */
  threeK: 0.0055,
  /** Three-point shot-zone volume weight per point above 32 (lower = fewer threes taken). */
  threeVol: 1.35,
  shooterK: 0.0038,
  defK: 0.003,
  defenseStyle: 0.015,
  home: 0.014,
  blockRim: 0.14,
  blockMid: 0.032,
  foulRim: 0.186,
  foulPost: 0.182,
  foulMid: 0.08,
  foulThree: 0.032,
  andOne: 0.44,
  orebBase: 0.24,
  usageExp: 3.1,
  threeStyle: 1.25,
  /** Make-probability lost per OVR point of out-of-position cost (C at PG ≈ −9.1%). */
  oopShot: 0.0035,
  /** Share of defenders' out-of-position cost taken off their perimeter/interior D. */
  oopDef: 0.5,
  /** Make-probability per morale point away from 60 (≈ ±1.6% at the extremes). */
  morale: 0.0004,
  /** Make-probability per team-chemistry point away from 50 (≈ ±2% at the extremes). */
  chemistry: 0.0004,
  /** Make-probability the trailing offense gains per point behind (capped at `rubberCap` points): pressing, the leader coasting. */
  rubber: 0.0035,
  rubberCap: 25,
  /** Personal fouls that disqualify a player. */
  foulOut: 6,
  /**
   * Star factor: a player's sim `scoring` above `starFrom` (0 → 1 at 99) makes him the go-to option. Usage grows by
   * up to `starUsage` and his foul-drawing by up to `starWhistle`, so a true 99 scorer takes ~20+ shots and lives at
   * the line instead of sharing the ball evenly with good-not-great teammates.
   */
  /** Share of the team's interior defence taken from its single best interior defender (rest is the 5-man mean). */
  anchorShare: 0.55,
  /** Share of block/rebound power taken from the lineup's single best player (one dominant big is felt, not diluted 5 ways). */
  starShare: 0.5,
  /** Block probability per point of the defence's rim-block rating above the pivot. */
  blockK: 0.004,
  /** Make-probability per point of (offence rebound power - defence rebound power). */
  rebK: 0.005,
  starFrom: 90,
  starUsage: 0.52,
  /** Three-level scorer credit in `scoringOf`: per point his third-best scoring zone is above `from`, up to `cap`. */
  versatile: { from: 80, per: 0.3, cap: 4 },
  starWhistle: 0.28,
  /** Usage points per versatility-bonus point (`sim/skillCurve.ts`): an all-around player is a real option. */
  versaUsage: 4.5,
  /**
   * Position usage lift: bigs finish at the rim and in the post, the most efficient shots, but the usage composite never
   * credited them for it (no three-level or versatility bonus, thinner shot menu), so even 80+ OVR centers took the fewest
   * shots per minute and almost never led a team in scoring (measured 2026-12-11: ~5% of teams, 3 leagues x 2400 games).
   */
  posUsage: { PG: 1, SG: 1, SF: 1, PF: 1.04, C: 1.12 } as Record<string, number>,
  /** OVR where the star usage lift starts (0 → 1 at 99) and how much of the gap to a 99 scorer's usage a 99 OVR closes. */
  ovrStarFrom: 82,
  ovrStarShare: 1,
}

/** 0 for an ordinary scorer, rising to 1 at a 99 `scoring` composite. */
/**
 * Scorer composite that sets usage: his best scoring skill (rim, post, mid, three) and his two best together, plus a
 * three-level credit when a third zone is also a real weapon (`K.versatile`): a LeBron who scores from the rim, the
 * mid-range and three is as hard to guard as a one-zone specialist a few points better. Capped at 99 (a true 99 scorer).
 */
export function scoringOf(r: Ratings): number {
  const rim = Math.max(r.layup, r.drivingDunk, r.standingDunk, r.closeShot)
  const post = r.postControl * 0.45 + Math.max(r.postHook, r.postFade) * 0.55
  const [s1, s2, s3] = [rim, post, r.midRangeShot, r.threePointShot].sort((a, b) => b - a)
  const v = K.versatile
  return Math.min(99, s1 * 0.7 + ((s1 + s2) / 2) * 0.3 + Math.min(v.cap, Math.max(0, s3 - v.from) * v.per))
}

export const starOf = (scoring: number): number => Math.max(0, Math.min(1, (scoring - K.starFrom) / (99 - K.starFrom)))

/**
 * In-game energy (0–100). Everyone tips off fresh; minutes on the floor drain it (slower with a high stamina
 * rating, and slower again while a player is hot), the bench and the breaks refill it. Below `line` a tired
 * player shoots, handles, moves (`agility`/`speed`) and defends worse, so riding the starters 44 minutes costs you late.
 */
export const FATIGUE = {
  /** Energy lost per minute on the floor at 0 stamina; a 99-stamina player loses `drain·(1 − stamRelief)`. */
  drain: 4.5,
  stamRelief: 0.5,
  /** Drain multiplier while hot. */
  hotDrain: 0.65,
  /** Made-minus-missed shot streak that counts as hot. */
  hotHeat: 3,
  /** Energy regained per minute on the bench, at a quarter break, and at halftime. */
  bench: 6,
  quarterBreak: 8,
  halftime: 25,
  /** Fatigue starts to cost below this energy. */
  line: 72,
  /** Make-probability lost per point of energy under the line (the cost grows: see `fatigueCost`). */
  shot: 0.0022,
  /** Points under the line at which the shooting/turnover cost has doubled. */
  ramp: 30,
  /** Defensive/mobility rating lost per point under the line. */
  def: 1.3,
  /** Turnover probability added per point under the line. */
  tov: 0.0012,
}

/**
 * Man-to-man defence (see `sim/matchups.ts`): how each shot's contest splits between the shooter's own man and the team.
 * Spec: docs/superpowers/specs/2026-12-03-matchup-defense-design.md
 */
export const DEF = {
  /** Share of a shot's contest from the man guarding him (+ his help); the rest is the team's defence. */
  matchup: 0.75,
  /** How far the man's own rating is stretched away from the team's (1 = as is): one stopper or one sieve stands out. */
  spread: 1.3,
  /** On drives (layups, driving dunks): share of the man's interior contest taken over by the rim anchor. */
  anchorDrive: 0.6,
  /** Interior rating per inch the defender is taller than the shooter on post / close / standing-dunk shots. */
  postInch: 1.5,
  /** Cap on any height edge (rating points). */
  postCap: 10,
  /** Height edge per inch on drives (the defender meeting him at the rim). */
  driveInch: 0.75,
  /** Height edge per inch contesting a jumper, and its cap. */
  jumpInch: 0.4,
  jumpCap: 3,
  /** Average help a defender gets, taken back out so league scoring stays where the team-average model had it. */
  perCenter: 3.5,
  intCenter: 0,
}

/** Shooting/turnover weight of `under` energy points below the line: gentle at first, steep when exhausted. */
export const fatigueCost = (under: number): number => under * (1 + under / FATIGUE.ramp)

/** Energy lost by `p` over one minute on the floor. */
export function drainPerMinute(p: Player, hot: boolean): number {
  return FATIGUE.drain * (1 - FATIGUE.stamRelief * (p.ratings.stamina / 99)) * (hot ? FATIGUE.hotDrain : 1)
}

/**
 * Shot selection: who takes which shots. A jumper's volume fades fast below the rating a player is comfortable
 * shooting it at (`comfort`: full volume from `full`, `floor` share at `zero` and below), leans away from it when his
 * inside game is much better (`lean`: per point the best of rim/post beats the jumper by more than `gap`), and threes
 * carry a position fit (`threePos`) that a real shooter (`posShooter`) shakes off. Late in a game a trailing side hunts
 * threes (`chase`), a leading one milks the clock with fewer.
 */
export const SHOT = {
  threeComfort: { zero: 50, full: 76, floor: 0.06, exp: 1.6 },
  midComfort: { zero: 42, full: 68, floor: 0.2, exp: 1.2 },
  threeLean: { gap: 8, per: 0.022, min: 0.35 },
  midLean: { gap: 12, per: 0.012, min: 0.55 },
  /** Lean away from threes when his mid-range is clearly the better jumper (DeRozan / KD live in the mid-range). */
  midOverThree: { gap: 4, per: 0.035, min: 0.3 },
  threePos: { PG: 1, SG: 1, SF: 0.88, PF: 0.6, C: 0.45 } as Record<string, number>,
  posShooter: { zero: 70, full: 90, floor: 0, exp: 1 },
  /** Q4 last stint: three-volume boost per point behind (from `from` points, capped), cut per point ahead. */
  chase: { from: 4, per: 0.04, cap: 0.45, protect: 0.015, protectCap: 0.2 },
  /** League-wide three volume (keeps the overall 3PA rate where it was before selection got pickier). */
  vol: 1.0,
}

/** Share of a jumper's full volume a player takes at `rating`: 1 from `full`, easing down to `floor` at `zero`. */
export function shotComfort(rating: number, c: { zero: number; full: number; floor: number; exp: number }): number {
  const x = Math.max(0, Math.min(1, (rating - c.zero) / (c.full - c.zero)))
  return c.floor + (1 - c.floor) * Math.pow(x, c.exp)
}

/** Lean away from a jumper when the inside game (rim or post) is clearly better. */
export function insideOut(rim: number, post: number, jumper: number, l: { gap: number; per: number; min: number }): number {
  const gap = Math.max(rim, post) - jumper - l.gap
  return gap <= 0 ? 1 : Math.max(l.min, 1 - gap * l.per)
}

export type ShotZone = 'layup' | 'driveDunk' | 'standDunk' | 'close' | 'post' | 'mid' | 'three'

interface PlayerSim {
  usage: number
  handlerW: number
  rebOffW: number
  rebDefW: number
  stealW: number
  blockW: number
  passerW: number
  shotZoneW: [number, number, number, number, number, number, number]
  /** His archetype's zone habits with play-style habits applied (drives which situations he is asked about). */
  tendZone: [number, number, number, number, number, number, number]
  offSpread: number
  defSpread: number
  paceSkill: number
  foulDrawMult: number
  tovDelta: number
  assistShareDelta: number
  isSlasherOrForce: boolean
  isShooterRole: boolean
  isLobFinisher: boolean
  // Precomputed unit-synergy role flags so computeSynergy runs in pure integer loops
  synShooter80: boolean
  synNonShooter: boolean
  synStretchBig: boolean
  synPlaymaker: boolean
  synShooterTarget: boolean
  synLobTarget: boolean
  synRimProtector: boolean
  synWeakPerim: boolean
  synLockdown: boolean
}

interface LineupSynergy {
  spacing: number
  playmaking: number
  rollerHands: number
  helpAnchor: number
  stealThreat: number
  passDisrupt: number
  rimBlock: number
  orebPower: number
  drebPower: number
  hustleMean: number
  spacingRimBonus: number
  linkThreeBonus: number
  linkDunkBonus: number
  linkAssistBonus: number
  rimAnchorPaintPenalty: number
  lockdownTovBoost: number
  lockdownStealBoost: number
  clutterPaintPenalty: number
  unitAssistDelta: number
}

interface Ctx {
  team: Team
  style: CoachStyle
  ids: string[]
  starters: string[]
  onCourt: string[]
  pen: Record<string, number>
  /** The PG..C slot each on-court player is playing (parallel to `onCourt`). */
  slots: number[]
  played: Record<string, number>
  /** Consecutive game-minutes each player has been on the floor (0 when sitting). */
  stint: Record<string, number>
  /** A blowout has started and the starters have not all come back yet. */
  blowoutSeen: boolean
  target: Record<string, number>
  /** The GM's minutes plan, if the depth chart has one. */
  plan?: Record<string, number>
  dnp?: string[]
  quarters: number[]
  syn: LineupSynergy
  /** Badge sums over the floor five (refreshed with the lineup): rebound chaser / boxout beast / interceptor / anchor / off-ball pest / rim protector. */
  sRebCh: number
  sBoxout: number
  sIntercept: number
  sAnchor: number
  sOffBallPest: number
  sRimProt: number
  /** Any floor player holds a Dimer / Floor General / Post Playmaker effect (otherwise the teammate loop adds exactly 0). */
  teamFx: boolean
}

/** A defence's live ratings per floor player, shared by every shot until the lineup, energy or quarter form changes. */
interface DefView {
  stamp: number
  per: number[]
  int: number[]
  iq: number[]
  perD: number
  intD: number
  anchor: number
  helpCover: number
}
const newDefView = (): DefView => ({ stamp: -1, per: [], int: [], iq: [], perD: 0, intD: 0, anchor: 0, helpCover: 0 })

/**
 * Badge tally (and the badges that read the same situations): a contest at or above `tight` (perimeter rating on
 * jumpers) / `tightIn` (interior rating inside) is tight; help at or above `helpStrong` is strong help; a stint past
 * `lateStint` minutes is late; clutch is the last `clutchMin` minutes of Q4 within `clutchPts`, or overtime.
 */
/** 76.5 / 81.5 (were 78 / 84): contests read curved ratings (`sim/skillCurve.ts`); these keep the tight share per zone where it was. */
export const TALLY = { tight: 76.5, tightIn: 81.5, helpStrong: 3, lateStint: 6, clutchMin: 5, clutchPts: 5 }

/** Badge constants used beyond `UNIT`: team rebound edge per Rebound Chaser unit, block chance per Rim Protector unit. */
export const BADGE = { rebEdge: 0.03, rimBlock: 0.4, pickPocketShare: 10 }

const SIDES: readonly Side[] = ['home', 'away']
const ZONES: ShotZone[] = ['layup', 'driveDunk', 'standDunk', 'close', 'post', 'mid', 'three']

/** Synergy thresholds on in-game (curved) ratings: the same stored 82 dunk / 84 block+help as before the curve. */
const SYN_DUNK = curveRating(82)
const SYN_ANCHOR = (curveRating(84, CURVE.keySlope.block) + curveRating(84)) / 2

/** Everything the sim reads about one player for a game (ratings `r` are his in-game ones: stored plus his style boost). */
function buildProf(p: Player, r: Ratings): PlayerSim {
  const arch = derivedFor('arch', p, () => generatePlayerArchetype(p))
  // Play style habits ride on top of the archetype (archetype detection still reads stored ratings).
  const style = applyHabits(arch.tendencies, p.playStyle)
  const t = style.t
  const rimThreat = Math.max(r.layup, r.drivingDunk, r.standingDunk, r.closeShot)
  const postThreat = r.postControl * 0.45 + Math.max(r.postHook, r.postFade) * 0.55
  // A scorer is judged only on how well he scores: his best skill and his two best together. Dribbling and shot IQ
  // are not requirements (a dominant big has neither), so a true 99 finisher gets the same go-to usage as a 99 shooter.
  // Judged on his stored ratings: a style's in-game boost makes him shoot better, but how often he is the go-to
  // option is the style's `usageMult` alone (otherwise Offense's shooting boost doubled as a usage boost).
  const scoring = scoringOf(p.ratings)
  const iqTilt = (r.shotIQ - K.pivot) * 0.004
  // A true star (high OVR) is the go-to option even when his OVR comes from passing/defense: a 99 dimer or rebounder
  // still scores like a star. `ovrStar` lifts his usage composite and star factor toward a real scorer's (stored OVR only
  // reads here, inside the sim).
  const ovrStar = Math.max(0, Math.min(1, (ovrOf(p) - K.ovrStarFrom) / (99 - K.ovrStarFrom)))
  const star = Math.max(starOf(scoring), ovrStar * K.ovrStarShare)
  // Defence-first labels (the Defensive style, defensive archetypes) trim shots for an ordinary player, but a true star
  // of that kind is still a go-to option: the trim fades out with his OVR (Defensive style climbs to the go-to scorer
  // tier at 99), so a 99 two-way guard or rim protector scores like a star instead of averaging ~14.
  const aU = arch.tendencies.usageMult
  const sU = STYLE_HABITS[p.playStyle]?.usageMult ?? 1
  const usageMult = (aU < 1 ? aU + (1 - aU) * ovrStar : aU) * (p.playStyle === 'defensive' ? sU + (STYLE_HABITS.offense.usageMult - sU) * ovrStar : sU)
  // Usage reads the scorer composite through the skill curve (a 99 is an edge over an 80, not 2.5x the touches), plus
  // the versatility bonus scaled by `K.versaUsage`, capped at a curved 99 (never lifts a superstar past go-to touches).
  // The star factor (usage + whistle) still reads the stored composite: it is for true scorers.
  const ownScore = Math.min(curveRating(99), curveRating(scoring) + versatilityBonus(p.ratings, p.pos) * K.versaUsage)
  const usageScore = ownScore + (curveRating(99) - ownScore) * ovrStar * K.ovrStarShare

  // Shot-zone weights: 3PT, mid, layup, drivingDunk, standingDunk, closeShot, post
  const wLayup = Math.max(1, r.layup * 0.65 + r.speedWithBall * 0.2 + r.agility * 0.15 - 24) * 0.52
  const wDriveDunk = Math.max(0.5, r.drivingDunk * 0.72 + r.vertical * 0.18 + r.speedWithBall * 0.1 - 36) * 0.34
  const wStandDunk = Math.max(0.5, r.standingDunk * 0.75 + r.strength * 0.15 + r.hands * 0.1 - 40) * 0.3
  const wClose = Math.max(1, r.closeShot * 0.8 + r.hands * 0.2 - 26) * 0.4
  const wPost = Math.max(0.4, r.postControl * 0.48 + r.strength * 0.22 + Math.max(r.postHook, r.postFade) * 0.3 - 44) * 0.32
  // Higher shotIQ curbs forced mid-range jumpers and low-skill 3PA chucking
  const wMid = Math.max(1, r.midRangeShot - 30) * 0.5 * Math.max(0.6, 1 - iqTilt * (r.midRangeShot < 72 ? 1.2 : 0.4))
    * shotComfort(r.midRangeShot, SHOT.midComfort) * insideOut(rimThreat, postThreat, r.midRangeShot, SHOT.midLean)
  const wThree = Math.max(1, r.threePointShot - 32) * K.threeVol * Math.max(0.5, 1 + (r.threePointShot >= 74 ? iqTilt * 0.6 : -iqTilt))
    * shotComfort(r.threePointShot, SHOT.threeComfort) * insideOut(rimThreat, postThreat, r.threePointShot, SHOT.threeLean)
    * insideOut(r.midRangeShot, 0, r.threePointShot, SHOT.midOverThree)
    * (SHOT.threePos[p.pos] + (1 - SHOT.threePos[p.pos]) * shotComfort(r.threePointShot, SHOT.posShooter)) * SHOT.vol
  const zm = t.zoneMult

  return {
    usage: Math.pow(usageScore / K.pivot, K.usageExp) * usageMult * (K.posUsage[p.pos] ?? 1) * (1 + K.starUsage * star) * badgeUsageMult(p),
    handlerW: Math.pow(usageScore / K.pivot, K.usageExp) * (0.45 * r.ballHandle + 0.35 * r.speedWithBall + 0.2 * r.passVision) * t.handlerMult,
    rebOffW: (0.62 * r.offensiveRebound + 0.15 * r.vertical + 0.13 * r.strength + 0.1 * r.hustle) ** 2 * style.rebOffMult,
    rebDefW: (0.62 * r.defensiveRebound + 0.15 * r.vertical + 0.13 * r.strength + 0.1 * r.hustle) ** 2 * style.rebDefMult,
    stealW: ((0.64 * r.steal + 0.22 * r.passPerception + 0.14 * r.helpDefenseIQ) ** 2) * t.stealMult,
    blockW: ((0.76 * r.block + 0.24 * r.vertical) ** 3) * t.blockMult,
    passerW: ((0.5 * r.passVision + 0.3 * r.passIQ + 0.2 * r.passAccuracy) ** 5.5) * t.passerMult,
    shotZoneW: [
      wLayup * zm[0],
      wDriveDunk * zm[1],
      wStandDunk * zm[2],
      wClose * zm[3],
      wPost * zm[4],
      wMid * zm[5],
      wThree * zm[6],
    ],
    tendZone: zm,
    offSpread: 0.11 * (1 - (r.offensiveConsistency - 25) / 80),
    defSpread: 6.5 * (1 - (r.defensiveConsistency - 25) / 80),
    paceSkill: r.speed * 0.5 + r.agility * 0.3 + r.speedWithBall * 0.1 + r.hustle * 0.1 + style.paceDelta,
    foulDrawMult: t.foulDrawMult * (1 + K.starWhistle * star),
    tovDelta: t.tovDelta,
    assistShareDelta: t.assistShareDelta,
    isSlasherOrForce:
      arch.baseRole === 'Slasher' ||
      arch.baseRole === 'Slashing Playmaker' ||
      arch.baseRole === 'Interior Force' ||
      arch.baseRole === 'Paint Beast' ||
      arch.baseRole === 'Glass-Cleaning Finisher',
    isShooterRole:
      arch.baseRole === 'Sharpshooter' ||
      arch.baseRole === '3&D Wing' ||
      arch.baseRole === 'Stretch Four' ||
      arch.baseRole === 'Stretch Five' ||
      arch.pillars.shooting >= 82,
    isLobFinisher:
      r.hands >= 78 &&
      (arch.baseRole === 'Paint Beast' ||
        arch.baseRole === 'Glass-Cleaning Finisher' ||
        arch.baseRole === 'Interior Force' ||
        arch.baseRole === 'Slasher' ||
        Math.max(r.standingDunk, r.drivingDunk) >= SYN_DUNK),
    synShooter80: arch.pillars.shooting >= 80,
    synNonShooter: r.threePointShot < 70,
    synStretchBig:
      (p.pos === 'PF' || p.pos === 'C') &&
      (arch.baseRole === 'Stretch Four' ||
        arch.baseRole === 'Stretch Five' ||
        arch.modifiers.includes('Floor-Spacing') ||
        arch.modifiers.includes('Inside-Out')),
    synPlaymaker:
      (arch.baseRole === 'Floor General' ||
        arch.baseRole === 'Point Forward' ||
        arch.baseRole === 'Playmaking Big' ||
        arch.modifiers.includes('Diming')) &&
      r.passVision >= 78,
    synShooterTarget:
      arch.baseRole === 'Sharpshooter' ||
      arch.baseRole === '3&D Wing' ||
      arch.baseRole === 'Stretch Four' ||
      arch.baseRole === 'Stretch Five' ||
      arch.pillars.shooting >= 82,
    synLobTarget:
      r.hands >= 78 &&
      (arch.baseRole === 'Paint Beast' ||
        arch.baseRole === 'Glass-Cleaning Finisher' ||
        arch.baseRole === 'Interior Force' ||
        arch.baseRole === 'Slasher' ||
        Math.max(r.standingDunk, r.drivingDunk) >= SYN_DUNK),
    synRimProtector:
      (arch.baseRole === 'Rim Protector' && (r.block + r.helpDefenseIQ) / 2 >= 80) ||
      (r.block + r.helpDefenseIQ) / 2 >= SYN_ANCHOR,
    synWeakPerim: r.perimeterDefense < 72 || arch.pillars.perimeterDefense < 72,
    synLockdown:
      arch.baseRole === 'Perimeter Lockdown' ||
      arch.baseRole === '3&D Wing' ||
      arch.baseRole === 'Wing Stopper' ||
      (arch.modifiers.includes('2-Way') && arch.pillars.perimeterDefense >= 82),
  }
}

/**
 * The ratings the sim plays each rostered player at this game: stored ratings plus his play style's boost
 * (capped at 99). Smart scales from the smartest Smart player in that team's top-8 rotation, fixed for the game.
 * New objects only; stored ratings and OVR never see the boost.
 */
export function effectiveRatings(home: Team, away: Team, players: Record<string, Player>): Record<string, Ratings> {
  return effectiveRatingsKeyed(home, away, players, {})
}

/** `effectiveRatings`, also noting per player the (Smart IQ, Smart mate) pair his boost was built from (`key`: -1 = no Smart mate). */
function effectiveRatingsKeyed(home: Team, away: Team, players: Record<string, Player>, key: Record<string, number>): Record<string, Ratings> {
  const eff: Record<string, Ratings> = {}
  for (const t of [home, away]) {
    const lu = gameLineup(t, players)
    let smartIq = 0
    let hasSmart = false
    for (const id of [...lu.starters, ...lu.bench].slice(0, 8)) {
      const p = players[id]
      if (p?.playStyle !== 'smart') continue
      hasSmart = true
      smartIq = Math.max(smartIq, smartIqOf(p.ratings))
    }
    for (const id of [...t.rotation.starters, ...t.rotation.bench, ...t.rotation.inactive]) {
      const p = players[id]
      if (p && !eff[id]) {
        const k = hasSmart ? smartIq : -1
        // His boosted ratings are fixed until his ratings move (which restarts the memo scope): remembered per player.
        const c = derivedFor('eff', p, () => ({ k: NaN, r: null as Ratings | null }))
        if (c.r === null || c.k !== k) {
          c.r = simRatings(p, boostedRatings(p, smartIq, hasSmart))
          c.k = k
        }
        eff[id] = c.r
        key[id] = k
      }
    }
  }
  return eff
}

/** Plays one game (see `simGameRaw`); ratings never change mid-game, so OVR reads are memoised for its length. */
export function simGame(...args: Parameters<typeof simGameRaw>): GameResult {
  return withOvrMemo(() => simGameRaw(...args))
}

function simGameRaw(
  home: Team,
  away: Team,
  playersIn: Record<string, Player>,
  coaches: Record<string, Coach>,
  rng: Rng,
  log?: PlayEvent[],
  mods?: GameMods,
  /** Badge evidence: when given, filled for every player who dressed (no Rng use; the game is identical without it). */
  tallyOut?: Record<string, GameTally>,
): GameResult {
  // A rested player is treated as unavailable for this game only (a copy; the league's player is untouched).
  const players = mods?.sit.length ? { ...playersIn, ...Object.fromEntries(mods.sit.filter((id) => playersIn[id]).map((id) => [id, { ...playersIn[id], injury: playersIn[id].injury ?? { type: 'Rest', gamesRemaining: 1, severity: 'dtd' as const } }])) } : playersIn
  for (const t of [home, away]) {
    const n = new Set([...t.rotation.starters, ...t.rotation.bench, ...t.rotation.inactive].filter((id) => players[id])).size
    if (n < STARTERS) throw new Error(`${t.name} has fewer than ${STARTERS} players and cannot play a game (has ${n}).`)
  }
  const momentSeed = rng.state.s
  const effKey: Record<string, number> = {}
  const eff = effectiveRatingsKeyed(home, away, players, effKey)
  const R = (id: string) => eff[id] ?? players[id].ratings
  /** Badge effects at each player's tier, read once per game (only ever change probabilities in this game). */
  const bfx = badgeEffects(players, [home, away].flatMap((t) => [...t.rotation.starters, ...t.rotation.bench, ...t.rotation.inactive]))
  const B = (id: string, b: BadgeId): number => bfx[id]?.[b] ?? 0
  const prof: Record<string, PlayerSim> = {}
  const box: Record<string, BoxLine> = {}
  /** Energy 0–100 and the hot streak (made minus missed shots, 0..5) per player. */
  const energy: Record<string, number> = {}
  const drainBase: Record<string, number> = {}
  const drainMod: Record<string, number> = {}
  const heat: Record<string, number> = {}
  /** Quarter-by-quarter consistency variance (refreshed each period from offensiveConsistency / defensiveConsistency). */
  const qOffMod: Record<string, number> = {}
  const qDefMod: Record<string, number> = {}
  /** Rival games only: a player's make-probability shift for the whole game. */
  const rivalForm: Record<string, number> = {}
  const tired = (id: string) => Math.max(0, FATIGUE.line - (energy[id] ?? 100))
  const shotHeat = (id: string, made: boolean) => { heat[id] = Math.max(0, Math.min(5, (heat[id] ?? 0) + (made ? 1 : -1))) }

  const computeSynergy = (onCourt: string[]): LineupSynergy => {
    const n = Math.max(1, onCourt.length)
    let three = 0, playSum = 0, playMax = 0, hands = 0, dunks = 0
    let help = 0, intD = 0, blk = 0, stl = 0, passPerc = 0, vert = 0
    let oreb = 0, dreb = 0, str = 0, hus = 0
    let blkMax = 0, orebMax = 0, drebMax = 0
    const mix = (mean: number, best: number) => mean * (1 - K.starShare) + best * K.starShare
    let unitAssistDelta = 0
    let shooters80 = 0, nonShooters = 0, stretchBigs = 0, playmakers = 0
    let shooterTargets = 0, lobTargets = 0, rimProtectors = 0, weakPerim = 0, lockdowns = 0
    let selfShooterPlay = 0, selfLobPlay = 0
    for (let i = 0; i < onCourt.length; i++) {
      const id = onCourt[i]
      const r = R(id)
      three += r.threePointShot
      const pm = r.passVision * 0.55 + r.passIQ * 0.45
      playSum += pm
      if (pm > playMax) playMax = pm
      hands += r.hands
      dunks += r.standingDunk * 0.6 + r.drivingDunk * 0.4
      help += r.helpDefenseIQ
      intD += r.interiorDefense
      blk += r.block
      stl += r.steal
      passPerc += r.passPerception
      vert += r.vertical
      oreb += r.offensiveRebound
      dreb += r.defensiveRebound
      str += r.strength
      hus += r.hustle
      const blkOne = r.block * 0.78 + r.vertical * 0.22
      const orebOne = r.offensiveRebound * 0.64 + r.vertical * 0.14 + r.strength * 0.12 + r.hustle * 0.10
      const drebOne = r.defensiveRebound * 0.64 + r.vertical * 0.14 + r.strength * 0.12 + r.hustle * 0.10
      if (blkOne > blkMax) blkMax = blkOne
      if (orebOne > orebMax) orebMax = orebOne
      if (drebOne > drebMax) drebMax = drebOne
      const pr = prof[id]
      if (pr) {
        if (pr.assistShareDelta > unitAssistDelta) unitAssistDelta = pr.assistShareDelta
        if (pr.synShooter80) shooters80++
        if (pr.synNonShooter) nonShooters++
        if (pr.synStretchBig) stretchBigs++
        if (pr.synPlaymaker) {
          playmakers++
          if (pr.synShooterTarget) selfShooterPlay++
          if (pr.synLobTarget) selfLobPlay++
        }
        if (pr.synShooterTarget) shooterTargets++
        if (pr.synLobTarget) lobTargets++
        if (pr.synRimProtector) rimProtectors++
        if (pr.synWeakPerim) weakPerim++
        if (pr.synLockdown) lockdowns++
      }
    }
    const spacingActive = shooters80 >= 3 || stretchBigs >= 1
    const hasShooterPair = playmakers >= 1 && (shooterTargets - selfShooterPlay >= 1 || playmakers >= 2 && shooterTargets >= 1)
    const hasFinisherPair = playmakers >= 1 && (lobTargets - selfLobPlay >= 1 || playmakers >= 2 && lobTargets >= 1)
    const playmakerLinkActive = playmakers >= 1 && (hasShooterPair || hasFinisherPair)
    const rimAnchorActive = rimProtectors >= 1 && weakPerim >= 1
    const lockdownClampActive = lockdowns >= 2
    const paintClutterActive = nonShooters >= 3
    const avgThree = three / n
    const avgPlay = playSum / n
    const avgHandsDunk = (hands * 0.5 + dunks * 0.5) / n
    return {
      spacing: (avgThree - K.pivot) * 0.00048,
      playmaking: (playMax * 0.48 + avgPlay * 0.52 - K.pivot) * 0.0005,
      rollerHands: (avgHandsDunk - K.pivot) * 0.00032,
      helpAnchor: (help * 0.5 + intD * 0.25 + blk * 0.25) / n - K.pivot,
      stealThreat: (stl * 0.58 + passPerc * 0.28 + help * 0.14) / n,
      passDisrupt: ((passPerc * 0.6 + help * 0.4) / n - K.pivot) * 0.0007,
      rimBlock: mix((blk * 0.78 + vert * 0.22) / n, blkMax),
      orebPower: mix((oreb * 0.64 + vert * 0.14 + str * 0.12 + hus * 0.10) / n, orebMax),
      drebPower: mix((dreb * 0.64 + vert * 0.14 + str * 0.12 + hus * 0.10) / n, drebMax),
      hustleMean: hus / n,
      spacingRimBonus: spacingActive ? 0.026 : 0,
      linkThreeBonus: hasShooterPair ? 0.014 : 0,
      linkDunkBonus: hasFinisherPair ? 0.025 : 0,
      linkAssistBonus: playmakerLinkActive ? 0.022 : 0,
      rimAnchorPaintPenalty: rimAnchorActive ? 0.020 : 0,
      lockdownTovBoost: lockdownClampActive ? 0.015 : 0,
      lockdownStealBoost: lockdownClampActive ? 0.030 : 0,
      clutterPaintPenalty: paintClutterActive ? 0.026 : 0,
      unitAssistDelta,
    }
  }

  const makeSide = (team: Team): Ctx => {
    const lu = gameLineup(team, players)
    const ids = [...lu.starters, ...lu.bench]
    for (const id of ids) {
      const p = players[id]
      const pc = derivedFor('prof', p, () => ({ k: NaN, v: null as PlayerSim | null }))
      if (pc.v === null || pc.k !== effKey[id]) {
        pc.v = buildProf(p, R(id))
        pc.k = effKey[id]
      }
      prof[id] = pc.v
      if (mods?.career?.prime && id === mods.career.playerId) {
        const v = pc.v, f = mods.career.prime, x = (m: number) => 1 + (m - 1) * f
        prof[id] = { ...v, usage: v.usage * x(PRIME_FX.usage), rebOffW: v.rebOffW * x(PRIME_FX.reb), rebDefW: v.rebDefW * x(PRIME_FX.reb), passerW: v.passerW * x(PRIME_FX.pass) }
      }
      if (tallyOut) tallyOut[id] = emptyGameTally()
      // Energy lost per minute on the floor (before the hot discount): stamina, and a rest/fatigue modifier from events.
      drainBase[id] = FATIGUE.drain * (1 - FATIGUE.stamRelief * (p.ratings.stamina / 99))
      drainMod[id] = 1 - Math.max(0, mods?.energy[id] ?? 0) / 100
      energy[id] = Math.max(0, 100 + Math.min(0, mods?.energy[id] ?? 0))
      heat[id] = 0
      qOffMod[id] = 0
      qDefMod[id] = 0
      box[id] = {
        playerId: id, teamId: team.id, gs: lu.starters.includes(id), min: 0, pts: 0, oreb: 0, dreb: 0, ast: 0, stl: 0,
        blk: 0, tov: 0, pf: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, pm: 0, dfga: 0, dfgm: 0,
      }
    }
    return {
      team, style: coaches[team.coachId]?.style ?? 'balanced', ids, starters: lu.starters, onCourt: [], pen: {}, slots: [],
      played: Object.fromEntries(ids.map((id) => [id, 0])), stint: Object.fromEntries(ids.map((id) => [id, 0])),
      blowoutSeen: false, plan: team.rotation.minutes,
      dnp: team.rotation.minutes ? ids.filter((id) => team.rotation.minutes![id] === 0 && !lu.starters.includes(id)) : undefined,
      target: minutesTargets(lu, players, 0, team.rotation.minutes),
      quarters: [], syn: computeSynergy(lu.starters),
      sRebCh: 0, sBoxout: 0, sIntercept: 0, sAnchor: 0, sOffBallPest: 0, sRimProt: 0, teamFx: false,
    }
  }
  const sides: Record<Side, Ctx> = { home: makeSide(home), away: makeSide(away) }
  const sideOf: Record<string, Side> = {}
  for (const s of SIDES) for (const id of sides[s].ids) sideOf[id] = s
  const score: Record<Side, number> = { home: 0, away: 0 }
  const other = (s: Side): Side => (s === 'home' ? 'away' : 'home')

  const rotPace = (c: Ctx) => {
    let s = 0
    for (let i = 0; i < Math.min(8, c.ids.length); i++) s += prof[c.ids[i]].paceSkill
    return (s / Math.max(1, Math.min(8, c.ids.length)) - K.pivot) * 0.1
  }
  const paceOf = (c: Ctx) => K.basePace + (c.style === 'pace' ? K.paceStyle : c.style === 'defense' ? K.defenseStylePace : 0) + rotPace(c)
  const poss48 = (paceOf(sides.home) + paceOf(sides.away)) / 2 + rng.normal(0, 3)

  // Story tracking only (no RNG): the last lead change and each side's biggest deficit.
  let possNo = 0, periodNo = 0, lastStint = false, minuteNo = 0
  /** MyCareer moments: the game seed (the Rng state at tip-off, so replays agree) and how many moments have come up. */
  const gameSeed = momentSeed
  let momentCount = 0
  type LeadChange = { side: Side; shooter: string; period: number; lastStint: boolean; poss: number; shot: boolean }
  const lead: { last: LeadChange | null } = { last: null }
  const maxDeficit: Record<Side, number> = { home: 0, away: 0 }
  /** Badge tally: the last defensive rebounder, credited with the next possession's points. */
  let outlet: { side: Side; id: string } | null = null
  /** This possession follows `breakFrom`'s defensive rebound (null otherwise). */
  let breakFrom: string | null = null
  // Play log only (no RNG): events carry their possession index until the period ends, then become a fraction `t`.
  let possInPeriod = 0, periodStart = 0
  type Pending = { e: PlayEvent; idx: number }
  const pending: Pending[] = []
  const emit = (e: { [K in PlayEvent['k']]: Omit<Extract<PlayEvent, { k: K }>, 'period' | 't'> }[Exclude<PlayEvent['k'], 'periodEnd'>]) => {
    if (!log) return
    const ev = { ...e, period: periodNo, t: 0 } as PlayEvent
    log.push(ev)
    pending.push({ e: ev, idx: possInPeriod })
  }
  const emitFg = (side: Side, player: string, made: boolean, three: boolean) => {
    shotHeat(player, made)
    if (log) emit({ k: 'fg', side, player, made, three, home: score.home, away: score.away })
  }
  const emitFt = (side: Side, player: string, made: boolean) => {
    if (log) emit({ k: 'ft', side, player, made, home: score.home, away: score.away })
  }
  /** Bumped whenever a defence's live ratings can change (lineup, minute of energy, new quarter): invalidates `DefView`s. */
  let stamp = 0
  const defViews: Record<Side, [DefView, DefView]> = { home: [newDefView(), newDefView()], away: [newDefView(), newDefView()] }
  const NO_FX: Partial<Record<BadgeId, number>> = {}
  /** `rng.weighted` with each weight read once (the weights are pure, so the draw and its arithmetic are identical). */
  const wbuf: number[] = []
  const weightedFn = (items: string[], w: (id: string) => number): string => {
    const n = items.length
    let total = 0
    for (let i = 0; i < n; i++) {
      const x = Math.max(0, w(items[i]))
      wbuf[i] = x
      total += x
    }
    let r = rng.next() * total
    for (let i = 0; i < n; i++) {
      r -= wbuf[i]
      if (r < 0) return items[i]
    }
    return items[n - 1]
  }
  const wUsage = (id: string) => prof[id].usage
  const wHandler = (id: string) => prof[id].handlerW
  const wPasser = (id: string) => prof[id].passerW
  const wBlock = (id: string) => prof[id].blockW
  const wRebOff = (id: string) => prof[id].rebOffW * (1 + B(id, 'reboundChaser'))
  const wRebDef = (id: string) => prof[id].rebDefW * (1 + B(id, 'reboundChaser'))
  const wFoulPer = (id: string) => 40 + R(id).perimeterDefense
  const wFoulInt = (id: string) => 40 + R(id).interiorDefense
  /** Re-reads everything that depends on who is on the floor: out-of-position costs, slots, synergy and the badge sums. */
  const refreshPen = (c: Ctx) => {
    const oc = c.onCourt
    c.pen = lineupPenalties(oc, c.starters, players)
    c.slots = courtSlots(oc, c.starters, players)
    c.syn = computeSynergy(oc)
    // One pass over the five (each badge summed in floor order, as `sumB` would).
    let rebCh = 0, boxout = 0, intercept = 0, anchor = 0, pest = 0, rimProt = 0
    let fx = false
    for (let i = 0; i < oc.length; i++) {
      const g = bfx[oc[i]]
      if (!g) continue
      rebCh += g.reboundChaser ?? 0
      boxout += g.boxoutBeast ?? 0
      intercept += g.interceptor ?? 0
      anchor += g.anchor ?? 0
      pest += g.offBallPest ?? 0
      rimProt += g.rimProtector ?? 0
      if (g.dimer !== undefined || g.floorGeneral !== undefined || g.postPlaymaker !== undefined) fx = true
    }
    c.sRebCh = rebCh
    c.sBoxout = boxout
    c.sIntercept = intercept
    c.sAnchor = anchor
    c.sOffBallPest = pest
    c.sRimProt = rimProt
    c.teamFx = fx
    stamp++
  }
  /** Who guards whom for this offence vs defence lineup (cached per pairing) and the defenders' help neighbours. */
  const matchCache = new Map<string, { match: number[]; nb: number[][] }>()
  /** `ids.join(',')`, remembered per lineup array (a swap makes a new array, so a stale key is never served). */
  const lineKeys = new WeakMap<string[], string>()
  const lineKey = (ids: string[]) => {
    let k = lineKeys.get(ids)
    if (k === undefined) lineKeys.set(ids, (k = ids.join(',')))
    return k
  }
  type Matchup = { match: number[]; nb: number[][] }
  /** Same pair of lineup arrays as the last call (no swap since): skip building the string key. */
  const pairCache = new WeakMap<string[], WeakMap<string[], Matchup>>()
  const matchupsFor = (o: string[], d: string[], oc: Ctx, dc: Ctx): Matchup => {
    let byD = pairCache.get(o)
    const fast = byD?.get(d)
    if (fast) return fast
    const key = lineKey(o) + '|' + lineKey(d)
    let m = matchCache.get(key)
    if (!m) {
      const body = (ids: string[], c: Ctx) => ids.map((id, i) => ({ slot: c.slots[i] ?? i, height: players[id].heightIn }))
      const db = body(d, dc)
      m = { match: assignMatchups(body(o, oc), db), nb: helpNeighbours(db) }
      matchCache.set(key, m)
    }
    if (!byD) pairCache.set(o, (byD = new WeakMap()))
    byD.set(d, m)
    return m
  }
  /** Apply swaps (logging each one) and refresh the out-of-position costs + lineup synergy. */
  const applySwaps = (side: Side, swaps: { slot: number; out: string; in: string }[]) => {
    if (!swaps.length) return
    const c = sides[side]
    const next = [...c.onCourt]
    for (const w of swaps) {
      next[w.slot] = w.in
      if (log) emit({ k: 'sub', side, out: w.out, in: w.in, slot: w.slot })
    }
    c.onCourt = next
    refreshPen(c)
  }
  const NOBODY: string[] = []
  const fouledOut = (c: Ctx) => {
    let out: string[] | null = null
    for (let i = 0; i < c.ids.length; i++) if (box[c.ids[i]].pf >= K.foulOut) (out ??= []).push(c.ids[i])
    return out ?? NOBODY
  }
  /** Disqualified players leave the floor for the best-fitting eligible sitter (a planned DNP only as a last resort). */
  const foulOutSwaps = (c: Ctx) => {
    const out = fouledOut(c)
    const court = [...c.onCourt]
    const swaps: { slot: number; out: string; in: string }[] = []
    court.forEach((id, slot) => {
      if (!out.includes(id)) return
      const free = c.ids.filter((x) => !court.includes(x) && !out.includes(x))
      const ready = free.filter((x) => !(c.plan && c.plan[x] === 0))
      const pool = ready.length ? ready : free
      if (!pool.length) return
      const pick = pool.reduce((b, x) => (slotFit(players[x], SLOTS[slot]) > slotFit(players[b], SLOTS[slot]) ? x : b))
      swaps.push({ slot, out: id, in: pick })
      court[slot] = pick
    })
    return swaps
  }
  const countOn = (c: Ctx) => {
    let n = 0
    for (let k = 0; k < c.onCourt.length; k++) if (c.starters.includes(c.onCourt[k])) n++
    return n
  }
  /** One reusable input for the coach (chooseSubs reads it and keeps nothing). */
  const subIn: SubInput = {
    period: 0, minuteInPeriod: 0, periodMinutes: 0, elapsed: 0, gameMinutes: 0, margin: 0, onCourt: NOBODY, sitting: [],
    stint: {}, played: {}, target: {}, starters: NOBODY, players, blowoutSeen: false, energy, dnp: undefined, oppStarters: 0,
  }
  /** The coach's per-minute swaps (no RNG). */
  const subStep = (side: Side, minuteInPeriod: number, periodMinutes: number) => {
    const c = sides[side]
    if (c.onCourt.length !== STARTERS) return
    const margin = score[side] - score[other(side)]
    if (isBlowout(periodNo, Math.abs(margin), periodMinutes - minuteInPeriod)) c.blowoutSeen = true
    const out = fouledOut(c)
    if (out.length) applySwaps(side, foulOutSwaps(c))
    const starters = out.length ? c.starters.filter((id) => !out.includes(id)) : c.starters
    const sitting = subIn.sitting
    sitting.length = 0
    for (let i = 0; i < c.ids.length; i++) {
      const id = c.ids[i]
      if (!c.onCourt.includes(id) && (!out.length || !out.includes(id))) sitting.push(id)
    }
    subIn.period = periodNo
    subIn.minuteInPeriod = minuteInPeriod
    subIn.periodMinutes = periodMinutes
    subIn.elapsed = elapsed
    subIn.gameMinutes = 48 + OT_MIN * ot
    subIn.margin = margin
    subIn.onCourt = c.onCourt
    subIn.stint = c.stint
    subIn.played = c.played
    subIn.target = c.target
    subIn.starters = starters
    subIn.blowoutSeen = c.blowoutSeen
    subIn.dnp = c.dnp
    subIn.oppStarters = countOn(sides[other(side)])
    applySwaps(side, chooseSubs(subIn))
    if (c.blowoutSeen && Math.abs(margin) < SUB.blowoutReturn && starters.every((id) => c.onCourt.includes(id))) c.blowoutSeen = false
  }

  const addPoints = (off: Side, pts: number, shooter: string, shot = true) => {
    const wasAhead = score[off] > score[other(off)]
    score[off] += pts
    if (!wasAhead && score[off] > score[other(off)]) lead.last = { side: off, shooter, period: periodNo, lastStint, poss: possNo, shot }
    maxDeficit[other(off)] = Math.max(maxDeficit[other(off)], score[off] - score[other(off)])
    box[shooter].pts += pts
    const oc = sides[off]
    oc.quarters[oc.quarters.length - 1] += pts
    for (const id of oc.onCourt) box[id].pm += pts
    for (const id of sides[other(off)].onCourt) box[id].pm -= pts
  }

  const rebound = (off: Side): boolean => {
    const oc = sides[off], dc = sides[other(off)]
    const o = oc.onCourt, d = dc.onCourt
    const p = K.orebBase + (oc.syn.orebPower - dc.syn.drebPower) * K.rebK + (oc.syn.hustleMean - dc.syn.hustleMean) * 0.0006
      + (oc.sRebCh - dc.sRebCh) * BADGE.rebEdge - dc.sBoxout
    const tl = tallyOut
    if (tl) for (const x of d) tl[x].onDrebCh++
    if (rng.chance(p)) {
      const id = weightedFn(o, wRebOff)
      box[id].oreb++
      if (log) emit({ k: 'reb', side: off, player: id, off: true })
      return true
    }
    const id = weightedFn(d, wRebDef)
    box[id].dreb++
    outlet = { side: other(off), id }
    if (tl) {
      for (const x of d) tl[x].onDreb++
      tl[id].outlets++
    }
    if (log) emit({ k: 'reb', side: other(off), player: id, off: false })
    return false
  }

  const freeThrows = (off: Side, shooter: string, n: number): boolean => {
    const pct = 0.4282 + R(shooter).freeThrow * 0.0045 + B(shooter, 'ftAce')
    let lastMade = true
    for (let i = 0; i < n; i++) {
      box[shooter].fta++
      lastMade = rng.chance(pct)
      if (lastMade) {
        box[shooter].ftm++
        addPoints(off, 1, shooter, false)
      }
      emitFt(off, shooter, lastMade)
    }
    return lastMade
  }

  /** A defender picks up a foul: perimeter or interior defenders weighted by play zone. */
  const foul = (d: string[], guard: 'perimeterDefense' | 'interiorDefense') => {
    const id = weightedFn(d, guard === 'perimeterDefense' ? wFoulPer : wFoulInt)
    box[id].pf++
  }

  /** Chance a make in `zone` by this offence is assisted (pure; shared by the roll and badge expectations). */
  const assistChance = (off: Side, zone: ShotZone) => {
    const oc = sides[off], dc = sides[other(off)]
    const base = zone === 'standDunk' ? 0.68 : zone === 'three' ? 0.78 : zone === 'mid' ? 0.56 : zone === 'post' ? 0.34 : 0.48
    return base + oc.syn.playmaking * 8 - dc.syn.passDisrupt * 5 + oc.syn.linkAssistBonus + oc.syn.unitAssistDelta * 0.5
  }

  /** Rolls the assist on a make; returns the passer credited (null when unassisted). */
  const maybeAssist = (off: Side, o: string[], shooter: string, zone: ShotZone, passedBy: string | null = null): string | null => {
    let passer: string | null = null
    // A career pass answer is the assist: the player who made the pass gets it on almost every make.
    if (passedBy && passedBy !== shooter && o.includes(passedBy)) {
      if (rng.chance(0.9)) passer = passedBy
    } else if (rng.chance(assistChance(off, zone))) {
      const mates = o.filter((id) => id !== shooter)
      passer = weightedFn(mates, wPasser)
    }
    if (!passer) return null
    box[passer].ast++
    if (log) emit({ k: 'ast', side: sideOf[passer], player: passer })
    if (tallyOut) {
      tallyOut[shooter].zone[zone].astM++
      if (zone !== 'mid' && zone !== 'three') tallyOut[passer].insideAst++
    }
    return passer
  }

  // ---- Per-possession state shared by the hoisted shot closures below (set at the top of `possession`) ----
  let cOff: Side = 'home'
  let cOc: Ctx = sides.home, cDc: Ctx = sides.away
  let cO: string[] = NOBODY, cD: string[] = NOBODY
  let cMu: Matchup = { match: [], nb: [] }
  let cDv: DefView = defViews.home[0]
  let cClutch = false, cClutchT = false
  // The attempt being tallied (read by `rec`).
  let aShooter = '', aZone: ShotZone = 'layup', aPassedBy: string | null = null
  let aCt: { per: number; int: number; by: string } = { per: 0, int: 0, by: '' }

  /** Defensive ratings of a side's floor five (OOP cost, fatigue, quarter consistency, clutch): fixed until the next stamp. */
  const defViewFor = (dSide: Side, clutch: boolean): DefView => {
    const v = defViews[dSide][clutch ? 1 : 0]
    if (v.stamp === stamp) return v
    const dc = sides[dSide]
    const d = dc.onCourt, dPen = dc.pen
    let perSum = 0, intSum = 0, intBest = 0, anchor = 0
    const clutchDefBoost = clutch ? 1 : 0
    for (let di = 0; di < d.length; di++) {
      const id = d[di]
      const dr = R(id)
      const t = energy[id] < FATIGUE.line ? FATIGUE.line - energy[id] : 0
      const modD = mods?.defense[id] ?? 0
      const cost = (dPen[id] ?? 0) * K.oopDef + t * FATIGUE.def * (1 - Math.min(0.8, B(id, 'workHorse'))) - modD - qDefMod[id] - clutchDefBoost * ((dr.defensiveConsistency - 70) * 0.1)
      const perOne = dr.perimeterDefense * 0.72 + dr.agility * 0.28 - cost
      perSum += perOne
      v.per[di] = perOne
      const intOne = dr.interiorDefense * 0.68 + dr.strength * 0.18 + dr.vertical * 0.14 - cost
      intSum += intOne
      v.int[di] = intOne
      v.iq[di] = dr.helpDefenseIQ
      if (intOne > intBest) { intBest = intOne; anchor = di }
    }
    v.perD = perSum / d.length
    // A true rim anchor is felt beyond his 1/5 share: the best interior defender counts extra, so a dominant big deters the paint.
    v.intD = intSum / d.length * (1 - K.anchorShare) + intBest * K.anchorShare
    // Weak perimeter defenders are partially covered by high helpDefenseIQ / rim anchor teammates
    v.helpCover = Math.max(0, dc.syn.helpAnchor) * 0.25
    v.anchor = anchor
    v.stamp = stamp
    return v
  }

  /**
   * Man-to-man contest on `shooter` for a `zone` shot: his man (plus help from that defender's neighbours) blended
   * with the team's defence; drives are mostly the rim anchor's, post/close shots carry a height edge. `by` is the
   * defender credited with the contest (oFG%). Pure: no Rng.
   */
  const contestFor = (shooter: string, zone: ShotZone): { per: number; int: number; by: string } => {
    const d = cD, mu = cMu, dv = cDv
    const perD = dv.perD, intD = dv.intD, perL = dv.per, intL = dv.int, iqL = dv.iq, anchor = dv.anchor
    const oi = cO.indexOf(shooter)
    const di = oi >= 0 ? mu.match[oi] : 0
    const hS = players[shooter].heightIn
    const edge = (j: number, k: number, cap: number) => Math.max(-cap, Math.min(cap, (players[d[j]].heightIn - hS) * k))
    const M = DEF.matchup
    const perMan = perD + (perL[di] + helpFor(di, perL, iqL, mu.nb) - DEF.perCenter - perD) * DEF.spread
    const intMan = intD + (intL[di] + helpFor(di, intL, iqL, mu.nb) - DEF.intCenter - intD) * DEF.spread
    if (zone === 'three' || zone === 'mid') {
      return { per: M * (perMan + edge(di, DEF.jumpInch, DEF.jumpCap)) + (1 - M) * perD, int: intD, by: d[di] }
    }
    const per = M * perMan + (1 - M) * perD
    if (zone === 'layup' || zone === 'driveDunk') {
      const manRim = intMan + edge(di, DEF.driveInch, DEF.postCap)
      const anchorRim = intD + (intL[anchor] - DEF.intCenter - intD) * DEF.spread + edge(anchor, DEF.driveInch, DEF.postCap)
      const rim = anchor === di ? manRim : manRim * (1 - DEF.anchorDrive) + anchorRim * DEF.anchorDrive
      return { per, int: M * rim + (1 - M) * intD, by: d[anchor !== di && intL[anchor] > intL[di] ? anchor : di] }
    }
    return { per, int: M * (intMan + edge(di, DEF.postInch, DEF.postCap)) + (1 - M) * intD, by: d[di] }
  }

  /**
   * Badge make-probability change for `shooter` taking a `zone` shot against `def` (pure: no Rng). Each badge acts
   * only in its own situation; assisted/unassisted badges count at the chance the make would be assisted.
   */
  const badgeShot = (shooter: string, zone: ShotZone, def: { per: number; int: number; by?: string }): number => {
    const o = cO, d = cD, mu = cMu, dv = cDv
    const jumper = zone === 'mid' || zone === 'three'
    const drive = zone === 'layup' || zone === 'driveDunk'
    const rimZ = drive || zone === 'standDunk' || zone === 'close'
    const tight = jumper ? def.per >= TALLY.tight : def.int >= TALLY.tightIn
    const aExp = Math.max(0, Math.min(1, assistChance(cOff, zone)))
    const f = bfx[shooter] ?? NO_FX
    let q = 0
    if (zone === 'layup' && tight) q += f.acrobat ?? 0
    if (zone === 'driveDunk' && tight) q += f.posterizer ?? 0
    if (zone === 'standDunk') q += f.riseUp ?? 0
    if (zone === 'close') q += f.proTouch ?? 0
    if (zone === 'post') q += f.dreamShake ?? 0
    if ((zone === 'layup' || zone === 'close') && (players[shooter].pos === 'PF' || players[shooter].pos === 'C')) q += f.masher ?? 0
    if (zone === 'three') q += (tight ? f.deadeye ?? 0 : 0) + (f.catchShoot ?? 0) * aExp + (f.agent3 ?? 0) * (1 - aExp)
    if (zone === 'mid') q += (f.midMaestro ?? 0) + (f.spaceCreator ?? 0) * (1 - aExp)
    if (jumper && (heat[shooter] ?? 0) >= 2) q += f.greenMachine ?? 0
    if (cClutchT) q += f.clutchShooter ?? 0
    if (drive) q += (f.ankleBreaker ?? 0) * (1 - aExp) + (f.quickFirstStep ?? 0)
    const oi = o.indexOf(shooter)
    const di = oi >= 0 ? mu.match[oi] : 0
    if (f.blinders && helpFor(di, jumper ? dv.per : dv.int, dv.iq, mu.nb) >= TALLY.helpStrong) q += f.blinders
    const by = def.by
    if (by) {
      if (rimZ && players[by].heightIn > players[shooter].heightIn) q += f.giantSlayer ?? 0
      if (drive && R(shooter).strength > R(by).strength) q += f.bully ?? 0
      q -= jumper ? B(by, 'clamps') : rimZ ? B(by, 'rimProtector') : B(by, 'postLockdown')
    }
    // Teammates on the floor: his passer share for Dimer, the whole unit for Floor General / Post Playmaker.
    if (cOc.teamFx) {
      let wSum = 0
      for (const m of o) if (m !== shooter) wSum += prof[m].passerW
      for (const m of o) {
        if (m === shooter) continue
        const g = bfx[m]
        if (!g) continue
        q += (g.dimer ?? 0) * (wSum > 0 ? prof[m].passerW / wSum : 0) * aExp + (g.floorGeneral ?? 0) + (jumper ? 0 : g.postPlaymaker ?? 0)
      }
    }
    if (breakFrom && sideOf[breakFrom] === cOff) q += B(breakFrom, 'breakStarter')
    if (jumper) {
      const nbs = mu.nb[di]
      if (nbs) for (const j of nbs) q -= B(d[j], 'challenger') / nbs.length
    }
    if (rimZ) q -= cDc.sAnchor
    q -= cDc.sOffBallPest
    return q
  }

  /** Make probability for `shooter` taking a `zone` shot right now (pure: no Rng), shared by the shot and by moment descriptors. */
  const shotProb = (shooter: string, zone: ShotZone, def: { per: number; int: number; by?: string } = contestFor(shooter, zone)): number => {
    const r = R(shooter)
    const sp = prof[shooter]
    const oc = cOc
    const uEff = oc.syn
    const dEff = cDc.syn
    const helpCover = cDv.helpCover
    const paintSyn =
      uEff.spacingRimBonus * (sp.isSlasherOrForce ? 1 : 0.3) -
      uEff.clutterPaintPenalty -
      dEff.rimAnchorPaintPenalty

    let p: number
    if (zone === 'three') {
      const contest = (def.per - K.pivot) * K.defK * 0.67 * (1 - (r.shotIQ - K.pivot) * 0.004)
      p =
        K.threeBase +
        (r.threePointShot - K.pivot) * K.threeK -
        contest +
        oc.syn.playmaking * 0.7 +
        uEff.linkThreeBonus * (sp.isShooterRole ? 1 : 0.45)
    } else if (zone === 'mid') {
      const contest = (def.per - K.pivot) * K.defK * (1 - (r.shotIQ - K.pivot) * 0.004)
      p = K.midBase + (r.midRangeShot - K.pivot) * K.shooterK - contest + oc.syn.playmaking * 0.4
    } else if (zone === 'layup') {
      const driveSkill = r.layup * 0.72 + r.speedWithBall * 0.14 + r.agility * 0.08 + r.hands * 0.06
      const rimDef = def.int * 0.68 + def.per * 0.32 + helpCover
      p = K.rimBase + (driveSkill - K.pivot) * K.shooterK - (rimDef - K.pivot) * K.defK + oc.syn.spacing + oc.syn.playmaking * 0.5 + paintSyn
    } else if (zone === 'driveDunk') {
      const dunkSkill = r.drivingDunk * 0.72 + r.vertical * 0.18 + r.speedWithBall * 0.1
      const rimDef = def.int * 0.75 + def.per * 0.25 + helpCover
      p =
        K.rimBase +
        0.023 +
        (dunkSkill - K.pivot) * K.shooterK -
        (rimDef - K.pivot) * K.defK +
        oc.syn.spacing +
        oc.syn.playmaking * 0.5 +
        paintSyn +
        uEff.linkDunkBonus * (sp.isLobFinisher ? 1 : 0.4)
    } else if (zone === 'standDunk') {
      const finishSkill = r.standingDunk * 0.7 + r.hands * 0.18 + r.strength * 0.12
      p =
        K.rimBase +
        0.0344 +
        (finishSkill - K.pivot) * K.shooterK -
        (def.int - K.pivot) * K.defK +
        oc.syn.playmaking * 0.7 +
        oc.syn.rollerHands +
        paintSyn +
        uEff.linkDunkBonus * (sp.isLobFinisher ? 1 : 0.4)
    } else if (zone === 'close') {
      const touchSkill = r.closeShot * 0.82 + r.hands * 0.18
      p = K.closeBase + (touchSkill - K.pivot) * K.shooterK - (def.int + helpCover * 0.6 - K.pivot) * K.defK + oc.syn.spacing * 0.7 + paintSyn
    } else {
      const postSkill = r.postHook * 0.42 + r.postFade * 0.33 + r.postControl * 0.15 + r.strength * 0.1
      p = K.postBase + (postSkill - K.pivot) * K.shooterK - (def.int - K.pivot) * K.defK + oc.syn.spacing * 0.8 + paintSyn
    }

    // Shot IQ, athleticism/speed edge, quarter consistency, fatigue, OOP, morale, chemistry, HFA, rubberband
    p += (r.shotIQ - K.pivot) * 0.0007
    p += ((r.speed + r.agility) * 0.5 - K.pivot) * 0.0005
    p += qOffMod[shooter] + (rivalForm[shooter] ?? 0)
    if (cClutch) p += (r.offensiveConsistency - 70) * 0.0005
    p -= (oc.pen[shooter] ?? 0) * K.oopShot
    p -= fatigueCost(tired(shooter)) * FATIGUE.shot * (zone === 'mid' || zone === 'three' ? 1 - Math.min(0.8, B(shooter, 'volumeShooter')) : 1)
    p += ((players[shooter].morale ?? 60) - 60) * K.morale
    p += ((mods?.shooting[shooter] ?? 0) + (mods?.career?.prime && shooter === mods.career.playerId ? PRIME_FX.shooting * mods.career.prime : 0)) * 0.01 + ((mods?.chemistry[oc.team.id] ?? 50) - 50) * K.chemistry
    if (cDc.style === 'defense') p -= K.defenseStyle
    if (cOff === 'home') p += K.home
    p += Math.min(K.rubberCap, Math.max(0, score[other(cOff)] - score[cOff])) * K.rubber
    p += badgeShot(shooter, zone, def)
    return p
  }

  /** Badge tally for the attempt in `a*` (pure reads); called once the attempt counts as a field goal. */
  const rec = (made: boolean, blocked: boolean) => {
    const tl = tallyOut
    if (!tl) return
    const shooter = aShooter, zone = aZone, ct = aCt
    const o = cO, d = cD, mu = cMu, dv = cDv
    const ts = tl[shooter], zt = ts.zone[zone]
    const jumper = zone === 'mid' || zone === 'three'
    const drive = zone === 'layup' || zone === 'driveDunk'
    const isRim = drive || zone === 'standDunk' || zone === 'close'
    const tight = jumper ? ct.per >= TALLY.tight : ct.int >= TALLY.tightIn
    const oi = o.indexOf(shooter)
    const di = oi >= 0 ? mu.match[oi] : 0
    const taller = isRim && players[ct.by].heightIn > players[shooter].heightIn
    const help = helpFor(di, jumper ? dv.per : dv.int, dv.iq, mu.nb) >= TALLY.helpStrong
    const late = jumper && (cOc.stint[shooter] ?? 0) > TALLY.lateStint
    const defLate = (cDc.stint[ct.by] ?? 0) > TALLY.lateStint
    const nb = jumper ? mu.nb[di] : null
    const aExp = aPassedBy ? 0.9 : Math.max(0, Math.min(1, assistChance(cOff, zone)))
    const m = made ? 1 : 0
    zt.fga++; zt.fgm += m; zt.astA += aExp
    if (tight) { zt.tightA++; zt.tightM += m }
    if (cClutchT) { ts.clutchA++; ts.clutchM += m }
    if (taller) { ts.tallA++; ts.tallM += m }
    if (help) { ts.helpA++; ts.helpM += m }
    if (late) { ts.lateA++; ts.lateM += m }
    if (drive && blocked) ts.stripped++
    const bt = tl[ct.by], bz = bt.zone[zone]
    bz.dfga++; bz.dfgm += m
    if (defLate) { bt.lateDA++; bt.lateDM += m }
    if (nb) for (const j of nb) { tl[d[j]].helpDA += 1 / nb.length; tl[d[j]].helpDM += m / nb.length }
    if (isRim) for (const x of d) { tl[x].onRimA++; tl[x].onRimM += m }
  }

  const possession = (off: Side) => {
    const oc = sides[off], dc = sides[other(off)]
    const o = oc.onCourt, d = dc.onCourt
    const oStyle = oc.style
    if (rng.chance(K.commonFoul)) foul(d, 'perimeterDefense')

    // Turnover (live-ball handle/speedWithBall/hands + bad-pass passAccuracy/passIQ vs steal/passPerception/helpDefenseIQ)
    const handler = weightedFn(o, wHandler)
    const hr = R(handler)
    const oPen = oc.pen
    const ballCare = hr.ballHandle * 0.32 + hr.passAccuracy * 0.32 + hr.hands * 0.2 + hr.passIQ * 0.16
    const tovP = Math.max(
      0.03,
      K.tovBase
        + (dc.syn.stealThreat - K.pivot) * 0.0014
        - (ballCare - K.pivot) * 0.0015
        + (oPen[handler] ?? 0) * 0.001
        + fatigueCost(tired(handler)) * FATIGUE.tov * (1 - Math.min(0.8, B(handler, 'handlesForDays')))
        + prof[handler].tovDelta
        + dc.syn.lockdownTovBoost
        - B(handler, 'unpluckable')
        + dc.sIntercept,
    )
    const tl = tallyOut
    const mu = matchupsFor(o, d, oc, dc)
    /** Who guards the handler (Pick Pocket and the badge tally). */
    const onBall = d[mu.match[o.indexOf(handler)] ?? 0] ?? d[0]
    const lateH = (oc.stint[handler] ?? 0) > TALLY.lateStint
    if (tl) {
      tl[handler].touches++
      if (lateH) tl[handler].lateTouches++
      tl[onBall].onBallT++
    }
    if (rng.chance(tovP)) {
      box[handler].tov++
      if (log) emit({ k: 'tov', side: off, player: handler })
      if (tl) {
        tl[handler].tovH++
        if (lateH) tl[handler].lateTov++
      }
      const stealP = (K.stealShare + (dc.syn.stealThreat - (hr.passAccuracy + hr.hands) / 2) * 0.0015 + dc.syn.lockdownStealBoost)
        * (1 - Math.min(0.8, B(handler, 'needleThreader'))) + B(onBall, 'pickPocket')
      if (rng.chance(stealP)) {
        // Pick Pocket: the handler's own defender takes a bigger share of the steals (weights only; same draws).
        const stealer = rng.weighted(d, (id) => prof[id].stealW * (id === onBall ? 1 + BADGE.pickPocketShare * B(onBall, 'pickPocket') : 1))
        box[stealer].stl++
        if (log) emit({ k: 'stl', side: other(off), player: stealer })
        if (tl) {
          tl[handler].picked++
          if (stealer === onBall) tl[stealer].onBallStl++
        }
      }
      return
    }

    const clutch = (periodNo === 4 && lastStint && Math.abs(score.home - score.away) <= 8) || periodNo > 4
    /** The wider clutch window badges judge and use (NBA style: last 5 minutes within 5, or OT). */
    const clutchT = (periodNo === 4 && minuteNo >= QUARTER_MIN - TALLY.clutchMin && Math.abs(score.home - score.away) <= TALLY.clutchPts) || periodNo > 4
    cOff = off; cOc = oc; cDc = dc; cO = o; cD = d; cMu = mu; cClutch = clutch; cClutchT = clutchT
    cDv = defViewFor(other(off), clutch)

    // Game state: late in the 4th (or OT) a trailing offense hunts threes, a leading one takes fewer.
    let chaseMult = 1
    if ((periodNo === 4 && lastStint) || periodNo > 4) {
      const diff = score[other(off)] - score[off]
      const C = SHOT.chase
      chaseMult = diff >= C.from ? 1 + Math.min(C.cap, (diff - C.from + 1) * C.per)
        : diff <= -C.from ? 1 - Math.min(C.protectCap, (-diff - C.from + 1) * C.protect) : 1
    }

    for (let attempt = 0; attempt < 6; attempt++) {
      let shooter = weightedFn(o, wUsage)
      let r = R(shooter)
      const zw = prof[shooter].shotZoneW
      const w6 = (oStyle === 'three' ? zw[6] * K.threeStyle : zw[6]) * chaseMult
      const zTot = zw[0] + zw[1] + zw[2] + zw[3] + zw[4] + zw[5] + w6
      let zr = rng.next() * zTot
      let zIdx = 6
      for (let k = 0; k < 6; k++) {
        zr -= zw[k]
        if (zr < 0) { zIdx = k; break }
      }
      let zone = ZONES[zIdx]
      let passedBy: string | null = null

      const ct0 = contestFor(shooter, zone)
      const shooter0 = shooter, zone0 = zone
      let p = shotProb(shooter, zone, ct0)
      let sp = prof[shooter]
      const cm = mods?.career
      if (cm && shooter === cm.playerId) {
        const rate = Math.min(0.95, cm.rate * (clutch ? 1.6 : 1) * (mods?.volatility ? 1.3 : 1) * (cm.playoffs ? 1.3 : 1))
        if (momentTriggers(gameSeed, possNo, attempt, rate)) {
          const idx = momentCount++
          if (log && cm.marks) cm.marks[idx] = log.length
          const bestZone = (id: string): ShotZone => {
            const w = prof[id].shotZoneW
            let bi = 0
            for (let k = 1; k < 7; k++) if (w[k] > w[bi]) bi = k
            return ZONES[bi]
          }
          /** Who is guarding `id` (his matchup from the man-to-man assignment). */
          const defFor = (id: string) => ({ id: d[mu.match[o.indexOf(id)] ?? 0] ?? d[0] })
          const dm = defFor(shooter)
          const driveZone: ShotZone = prof[shooter].shotZoneW[1] > prof[shooter].shotZoneW[0] ? 'driveDunk' : 'layup'
          const strip = stripChance(R(shooter), R(dm.id))
          const charge = chargeChance(R(shooter), R(dm.id))
          const sit = SITUATIONS[rollSituation(gameSeed, possNo, attempt, situationWeights(players[shooter].pos, { zoneMult: prof[shooter].tendZone }, players[shooter].playStyle))]
          // Every candidate carries its expected points `v`; the player only ever sees the colour. Auto games take the highest `v`.
          const cands: { opt: MomentOption; v: number }[] = []
          const pts = (z: ShotZone) => (z === 'three' ? 3 : 2)
          for (const def of optionsFor(sit.id, R(shooter))) {
            if (def.group === 'shot') {
              const v = shotProb(shooter, def.zone!)
              cands.push({ opt: { answer: { kind: 'shoot', zone: def.zone }, label: def.label, look: lookFor(v), group: 'shot' }, v: v * pts(def.zone!) })
            } else if (def.group === 'move') {
              const v = shotProb(shooter, driveZone) * (1 - strip - charge)
              cands.push({ opt: { answer: { kind: 'drive' }, label: def.label, look: lookFor(v), group: 'move' }, v: v * pts(driveZone) })
            }
          }
          const passes = o.filter((id) => id !== shooter).map((id) => {
            const dd = defFor(id)
            const open = shotProb(id, bestZone(id))
            const steal = stealChance(R(shooter), R(dd.id))
            const v = open * (1 - steal)
            return {
              v: v * pts(bestZone(id)) * 0.95,
              opt: { answer: { kind: 'pass' as const, to: id }, label: `Pass to ${players[id].lastName}`, look: lookFor(v), group: 'pass' as const, target: id, coverage: coverageFor(open), risk: passRisk(steal) },
            }
          }).sort((a, b) => b.v - a.v)
          cands.push(...passes)
          const options = cands.map((c) => c.opt)
          let ans = cm.answers[idx]
          if (!ans) {
            if (!cm.auto) {
              const per = Math.max(1, Math.round((2 * poss48 * QUARTER_MIN) / 48))
              const prompt = {
                index: idx, period: periodNo, clock: Math.round(Math.max(0, 1 - possInPeriod / per) * QUARTER_MIN * 60),
                score: { home: score.home, away: score.away }, situation: { id: sit.id, name: sit.name, scene: sit.scene },
                options, clutch, rival: !!mods?.volatility,
              }
              // Previewing: note the moment and play on with the best-looking option (identical up to here).
              if (!cm.onPrompt) throw new MomentPause(prompt)
              cm.onPrompt(prompt)
            }
            ans = cands.reduce((a, b) => (b.v > a.v ? b : a)).opt.answer
          }
          let ending: 'strip' | 'steal' | 'charge' | undefined
          const lose = (stealer: string | null) => {
            box[shooter].tov++
            if (log) emit({ k: 'tov', side: off, player: shooter })
            if (stealer) { box[stealer].stl++; if (log) emit({ k: 'stl', side: other(off), player: stealer }) }
          }
          if (ans.kind === 'shoot') {
            // A bare `shoot` (older saves) keeps the sim's own shot untouched; a chosen zone is judged against his matchup.
            if (ans.zone) { zone = ans.zone; p = shotProb(shooter, zone) }
          } else if (ans.kind === 'drive') {
            if (rng.chance(strip)) ending = 'strip'
            else if (rng.chance(charge)) ending = 'charge'
            else { zone = driveZone; p = shotProb(shooter, zone) }
          } else if (ans.kind === 'pass' && o.includes(ans.to) && ans.to !== shooter) {
            const to = ans.to
            const dd = defFor(to)
            if (rng.chance(stealChance(R(shooter), R(dd.id)))) { ending = 'steal'; dm.id = dd.id }
            else {
              passedBy = shooter
              shooter = to
              zone = bestZone(to)
              r = R(shooter)
              sp = prof[shooter]
              p = shotProb(shooter, zone)
            }
          }
          if (log && cm.plays) cm.plays[idx] = { kind: ans.kind, shooter, zone, ...(ending && { ending }) }
          if (ending) {
            if (tallyOut && ending !== 'steal') { tallyOut[shooter].drives++; tallyOut[shooter].stripped++ }
            lose(ending === 'charge' ? null : dm.id)
            return
          }
        }
      }

      const isRim = zone === 'layup' || zone === 'driveDunk' || zone === 'standDunk' || zone === 'close'
      const pts = zone === 'three' ? 3 : 2
      /** The defender credited with this contest (oFG%). */
      const ct = shooter === shooter0 && zone === zone0 ? ct0 : contestFor(shooter, zone)
      const cb = box[ct.by]
      aShooter = shooter; aZone = zone; aPassedBy = passedBy; aCt = ct
      if (tl && (zone === 'layup' || zone === 'driveDunk')) tl[shooter].drives++
      const baseFoul =
        zone === 'three' ? K.foulThree
        : zone === 'mid' ? K.foulMid
        : zone === 'post' ? K.foulPost + (r.postControl - K.pivot) * 0.001
        : K.foulRim + (zone === 'driveDunk' || zone === 'layup' ? (r.layup * 0.5 + r.drivingDunk * 0.5 - K.pivot) * 0.0007 : 0)
      const foulP = Math.max(0.01, baseFoul * (1 + (r.drawFoul - K.pivot) * 0.0075) * (isRim || zone === 'post' ? sp.foulDrawMult : 1))

      if (rng.chance(foulP)) {
        foul(d, isRim || zone === 'post' ? 'interiorDefense' : 'perimeterDefense')
        if (rng.chance(p * K.andOne * (isRim ? 1 + B(shooter, 'fearlessFinisher') : 1))) {
          box[shooter].fga++
          box[shooter].fgm++
          cb.dfga!++
          cb.dfgm!++
          rec(true, false)
          if (tl) tl[shooter].andOnes++
          if (pts === 3) { box[shooter].tpa++; box[shooter].tpm++ }
          addPoints(off, pts, shooter)
          emitFg(off, shooter, true, pts === 3)
          maybeAssist(off, o, shooter, zone, passedBy)
          if (freeThrows(off, shooter, 1) || !rebound(off)) return
          continue
        }
        if (freeThrows(off, shooter, pts) || !rebound(off)) return
        continue
      }

      box[shooter].fga++
      cb.dfga!++
      if (pts === 3) box[shooter].tpa++
      const blockP =
        isRim ? Math.max(0.01, (K.blockRim + (dc.syn.rimBlock - K.pivot) * K.blockK - (r.vertical - K.pivot) * 0.0005 + dc.sRimProt * BADGE.rimBlock)
          * (zone === 'layup' || zone === 'driveDunk' ? 1 - Math.min(0.8, B(shooter, 'slithery')) : 1))
        : zone === 'mid' || zone === 'post' ? Math.max(0.005, K.blockMid + (dc.syn.rimBlock - K.pivot) * 0.0005)
        : 0
      if (blockP > 0 && rng.chance(blockP)) {
        const blocker = weightedFn(d, wBlock)
        box[blocker].blk++
        rec(false, true)
        emitFg(off, shooter, false, pts === 3)
        if (log) emit({ k: 'blk', side: other(off), player: blocker })
        if (!rebound(off)) return
        continue
      }
      if (rng.chance(p)) {
        box[shooter].fgm++
        cb.dfgm!++
        rec(true, false)
        if (pts === 3) box[shooter].tpm++
        addPoints(off, pts, shooter)
        emitFg(off, shooter, true, pts === 3)
        maybeAssist(off, o, shooter, zone, passedBy)
        return
      }
      rec(false, false)
      emitFg(off, shooter, false, pts === 3)
      if (!rebound(off)) return
    }
  }

  let carry = 0, elapsed = 0, ot = 0
  let offense: Side = rng.chance(0.5) ? 'home' : 'away'
  const runPeriod = (opening: boolean, stints: number[]) => {
    sides.home.quarters.push(0)
    sides.away.quarters.push(0)
    periodNo++
    possInPeriod = 0
    periodStart = pending.length
    // Rival games: one on/off night per player for the whole game, skewed up for long-time vets and down for new guys.
    if (periodNo === 1 && mods?.volatility) Object.assign(rivalForm, drawRivalForms(rng, mods.volatility, K.rivalTilt, K.rivalSd))
    // Refresh quarter-by-quarter consistency variance once per period for every active player.
    for (const s of SIDES) {
      for (const id of sides[s].ids) {
        qOffMod[id] = rng.normal(0, prof[id].offSpread)
        qDefMod[id] = rng.normal(0, prof[id].defSpread)
      }
    }
    if (periodNo > 1) {
      const rest = periodNo === 3 ? FATIGUE.halftime : FATIGUE.quarterBreak
      for (const id of Object.keys(energy)) energy[id] = Math.min(100, energy[id] + rest)
    }
    stamp++
    stints.forEach((sl, i) => {
      lastStint = i === stints.length - 1
      minuteNo = i
      for (const s of SIDES) {
        const c = sides[s]
        if (periodNo === 1 && i === 0) {
          c.onCourt = [...c.starters]
          refreshPen(c)
          if (log) emit({ k: 'lineup', side: s, players: [...c.onCourt] })
        } else if (opening && i === 0) {
          // Second-half tip: the starters return unless the game is already decided.
          if (isBlowout(3, Math.abs(score.home - score.away))) c.blowoutSeen = true
          else applySwaps(s, returnStarterSwaps(c.onCourt, c.starters.filter((id) => !fouledOut(c).includes(id)), players))
        } else subStep(s, i, stints.length)
      }
      for (const s of SIDES) {
        const c = sides[s]
        const oc = c.onCourt
        for (let k = 0; k < oc.length; k++) c.played[oc[k]] += sl
        for (let idx = 0; idx < c.ids.length; idx++) {
          const id = c.ids[idx]
          if (oc.includes(id)) {
            c.stint[id] += sl
            energy[id] = Math.max(0, energy[id] - drainBase[id] * (heat[id] >= FATIGUE.hotHeat ? FATIGUE.hotDrain : 1) * drainMod[id] * sl)
          } else {
            c.stint[id] = 0
            energy[id] = Math.min(100, energy[id] + FATIGUE.bench * sl)
          }
        }
      }
      stamp++
      elapsed += sl
      carry += (2 * poss48 * sl) / 48
      const n = Math.floor(carry)
      carry -= n
      for (let k = 0; k < n; k++) {
        possNo++
        // The possession after a defensive rebound (Break Starter).
        const out = outlet && outlet.side === offense && sides[offense].onCourt.includes(outlet.id) ? outlet.id : null
        outlet = null
        breakFrom = out
        if (tallyOut) {
          // Team context while he is on the floor.
          const on = sides[offense].onCourt, before = score[offense]
          for (const id of on) tallyOut[id].onPoss++
          possession(offense)
          const pts = score[offense] - before
          for (const id of on) tallyOut[id].onPts += pts
          if (out) tallyOut[out].outletPts += pts
        } else possession(offense)
        offense = other(offense)
        possInPeriod++
      }
    })
    if (log) {
      for (const { e, idx } of pending.splice(periodStart)) e.t = possInPeriod ? idx / possInPeriod : 0
      const min: Record<string, number> = {}, pm: Record<string, number> = {}
      for (const s of ['home', 'away'] as Side[]) for (const id of sides[s].ids) { min[id] = sides[s].played[id]; pm[id] = box[id].pm }
      const en: Record<string, number> = {}
      for (const s of ['home', 'away'] as Side[]) for (const id of sides[s].ids) en[id] = Math.round(energy[id])
      log.push({ k: 'periodEnd', period: periodNo, t: 1, min, pm, energy: en })
    }
  }

  const quarterStints = Array.from({ length: QUARTER_MIN }, () => 1)
  for (let q = 1; q <= 4; q++) runPeriod(q === 1 || q === 3, quarterStints)
  while (score.home === score.away) {
    ot++
    for (const s of ['home', 'away'] as Side[]) {
      const c = sides[s]
      c.target = minutesTargets({ starters: c.starters, bench: c.ids.filter((id) => !c.starters.includes(id)) }, players, ot, c.plan)
    }
    runPeriod(false, Array.from({ length: OT_MIN }, () => 1))
  }

  for (const s of ['home', 'away'] as Side[]) for (const id of sides[s].ids) box[id].min = sides[s].played[id]
  if (tallyOut) for (const s of SIDES) for (const id of sides[s].ids) tallyOut[id].min = sides[s].played[id]

  const lines = Object.values(box)
  const gameScore = (b: BoxLine) =>
    b.pts + 0.4 * b.fgm - 0.7 * b.fga - 0.4 * (b.fta - b.ftm) + 0.7 * b.oreb + 0.3 * b.dreb + b.stl + 0.7 * b.ast + 0.7 * b.blk - 0.4 * b.pf - b.tov
  const potg = lines.reduce((best, b) => (gameScore(b) > gameScore(best) ? b : best), lines[0]).playerId

  const winner: Side = score.home > score.away ? 'home' : 'away'
  const ll = lead.last
  const clutch = ll && ll.side === winner && ll.period === periodNo && ll.lastStint
    ? { playerId: ll.shooter, buzzer: ll.shot && ll.poss === possNo }
    : null

  return {
    homeScore: score.home,
    awayScore: score.away,
    quarters: { home: sides.home.quarters, away: sides.away.quarters },
    ot,
    box: lines,
    potg,
    clutch,
    comeback: maxDeficit[winner],
  }
}
