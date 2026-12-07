import type { Position, Ratings } from '../types'
import type { PlayStyle } from '../player/playStyle'

/**
 * Badges: 2K-style, earned from results (per minute / per attempt), four tiers. Effects live only inside `simGame`.
 * Spec: docs/superpowers/specs/2026-12-07-badges-design.md
 */
export type BadgeTier = 1 | 2 | 3 | 4
export type BadgeGroup = 'finishing' | 'shooting' | 'playmaking' | 'defense'

export const BADGE_IDS = [
  'acrobat', 'posterizer', 'riseUp', 'proTouch', 'fearlessFinisher', 'giantSlayer', 'dreamShake', 'bully', 'slithery', 'masher',
  'deadeye', 'catchShoot', 'agent3', 'midMaestro', 'spaceCreator', 'greenMachine', 'clutchShooter', 'blinders', 'volumeShooter', 'ftAce',
  'dimer', 'needleThreader', 'floorGeneral', 'ankleBreaker', 'quickFirstStep', 'breakStarter', 'handlesForDays', 'unpluckable', 'postPlaymaker',
  'clamps', 'interceptor', 'pickPocket', 'rimProtector', 'anchor', 'postLockdown', 'challenger', 'offBallPest', 'boxoutBeast', 'reboundChaser', 'workHorse',
] as const
export type BadgeId = (typeof BADGE_IDS)[number]

export interface BadgeDef {
  id: BadgeId
  name: string
  group: BadgeGroup
  emoji: string
  /** What it does in a game (one sentence). */
  what: string
  /** What results earn it. */
  earn: string
  /** Position / play-style tilt (multipliers around 1, max 1.3). */
  leans: { pos: Partial<Record<Position, number>>; style: Partial<Record<PlayStyle, number>> }
  /** Ratings that stand in for results when seeding (college reputation). */
  ratings: (keyof Ratings)[]
}

export const TIER_NAME: Record<BadgeTier, string> = { 1: 'Bronze', 2: 'Silver', 3: 'Gold', 4: 'Hall of Fame' }
export const TIER_SHORT: Record<BadgeTier, string> = { 1: 'B', 2: 'S', 3: 'G', 4: 'HoF' }
export const TIER_COLOR: Record<BadgeTier, string> = { 1: '#b0703a', 2: '#aeb6bf', 3: '#e0b83a', 4: '#8e5bd8' }
export const GROUP_NAME: Record<BadgeGroup, string> = { finishing: 'Finishing', shooting: 'Shooting', playmaking: 'Playmaking', defense: 'Defense / Rebounding' }

const G = 1.3, M = 1.15
const guards = { PG: G, SG: G } as const
const wings = { SG: M, SF: G } as const
const bigs = { PF: G, C: G } as const

type Entry = Omit<BadgeDef, 'id'>
const B = (name: string, group: BadgeGroup, emoji: string, what: string, earn: string, ratings: (keyof Ratings)[], pos: Partial<Record<Position, number>> = {}, style: Partial<Record<PlayStyle, number>> = {}): Entry =>
  ({ name, group, emoji, what, earn, ratings, leans: { pos, style } })

const DEFS: Record<BadgeId, Entry> = {
  // Finishing
  acrobat: B('Acrobat', 'finishing', '🤸', 'Better layups through a tight contest.', 'Layup FG% when tightly contested.', ['layup', 'agility', 'hands'], { ...guards, SF: M }, { offense: M }),
  posterizer: B('Posterizer', 'finishing', '💥', 'Better driving dunks through a tight contest.', 'Driving-dunk FG% when tightly contested.', ['drivingDunk', 'vertical'], { SF: G, PF: G, SG: M }, { power: G }),
  riseUp: B('Rise Up', 'finishing', '🆙', 'Better standing dunks.', 'Standing-dunk FG%.', ['standingDunk', 'vertical', 'hands'], bigs, { power: G }),
  proTouch: B('Pro Touch', 'finishing', '🪶', 'Better close shots.', 'Close-shot FG%.', ['closeShot', 'hands']),
  fearlessFinisher: B('Fearless Finisher', 'finishing', '🦁', 'Finishes through contact: more and-ones at the rim.', 'And-ones per rim attempt.', ['drawFoul', 'strength', 'layup'], {}, { power: G }),
  giantSlayer: B('Giant Slayer', 'finishing', '🗡️', 'Better rim shots against a taller defender.', 'Rim FG% when a taller defender contests.', ['layup', 'agility', 'speedWithBall'], guards),
  dreamShake: B('Dream Shake', 'finishing', '🌀', 'Better post shots.', 'Post FG%.', ['postHook', 'postFade', 'postControl'], bigs),
  bully: B('Bully', 'finishing', '🐂', 'Better drives when he is stronger than his defender.', 'Drive FG% with few drives blocked or stripped.', ['strength', 'layup', 'drivingDunk'], { SF: M, PF: G }, { power: G }),
  slithery: B('Slithery', 'finishing', '🐍', 'His drives get blocked or stripped less.', 'Fewest drives blocked or stripped per drive.', ['agility', 'ballHandle', 'layup'], guards, { smart: G }),
  masher: B('Masher', 'finishing', '🔨', 'Better layups and close shots for a big.', 'Layup + close FG% (bigs).', ['layup', 'closeShot', 'strength'], bigs),
  // Shooting
  deadeye: B('Deadeye', 'shooting', '🎯', 'Better threes through a tight contest.', 'Tightly contested 3P%.', ['threePointShot', 'shotIQ', 'offensiveConsistency'], { SG: G, SF: M }, { offense: G }),
  catchShoot: B('Catch & Shoot', 'shooting', '🧤', 'Better threes off a pass.', 'Assisted 3P%.', ['threePointShot', 'shotIQ'], wings),
  agent3: B('Agent 3', 'shooting', '🕶️', 'Better threes off the dribble.', 'Unassisted 3P%.', ['threePointShot', 'ballHandle', 'offensiveConsistency'], guards, { offense: G }),
  midMaestro: B('Mid-Range Maestro', 'shooting', '🎼', 'Better mid-range jumpers.', 'Mid-range FG%.', ['midRangeShot', 'shotIQ'], wings),
  spaceCreator: B('Space Creator', 'shooting', '↔️', 'Better mid-range jumpers off the dribble.', 'Unassisted mid-range FG%.', ['midRangeShot', 'ballHandle', 'agility'], guards),
  greenMachine: B('Green Machine', 'shooting', '🟩', 'Gets hotter after makes: jumpers rise with his streak.', 'Steady game-to-game jumper making (low spread) with good percentages.', ['offensiveConsistency', 'threePointShot', 'midRangeShot'], {}, { offense: G }),
  clutchShooter: B('Clutch Shooter', 'shooting', '⏱️', 'Better shots in clutch time.', 'Clutch FG% (Q4 close games, OT).', ['offensiveConsistency', 'shotIQ', 'intangibles']),
  blinders: B('Blinders', 'shooting', '🐴', 'Ignores strong help: better shots when the help behind his man is good.', 'FG% when the defence had strong help behind his man.', ['shotIQ', 'offensiveConsistency']),
  volumeShooter: B('Volume Shooter', 'shooting', '🔁', 'Tiring hurts his jumpers less.', 'Jumper FG% late in his stints.', ['stamina', 'threePointShot', 'midRangeShot']),
  ftAce: B('Free Throw Ace', 'shooting', '🎳', 'Better free throws.', 'FT% (minimum attempts).', ['freeThrow']),
  // Playmaking
  dimer: B('Dimer', 'playmaking', '🪙', 'Teammates shoot better off his passes.', 'Assists per 36 minutes.', ['passAccuracy', 'passVision', 'passIQ'], { PG: G }, { smart: G }),
  needleThreader: B('Needle Threader', 'playmaking', '🪡', 'His passes get picked off less.', 'Fewest passes picked off per pass.', ['passAccuracy', 'passIQ'], {}, { smart: G }),
  floorGeneral: B('Floor General', 'playmaking', '🎖️', 'The whole offence shoots a little better with him on the floor.', 'Team points per possession with him on the floor.', ['passIQ', 'passVision', 'intangibles'], { PG: G }, { smart: G }),
  ankleBreaker: B('Ankle Breaker', 'playmaking', '🦶', 'Better drives on his own (unassisted).', 'Unassisted makes per drive.', ['ballHandle', 'agility', 'speedWithBall'], guards),
  quickFirstStep: B('Quick First Step', 'playmaking', '⚡', 'Better drives.', 'Drive FG%, with drives a real part of his game.', ['speedWithBall', 'speed', 'agility'], { ...guards, SF: M }),
  breakStarter: B('Break Starter', 'playmaking', '🚀', 'After his defensive rebound the next trip scores more often.', 'Points on the possession after his defensive rebound.', ['defensiveRebound', 'passVision', 'speed'], { PG: M, C: M, PF: M }),
  handlesForDays: B('Handles for Days', 'playmaking', '🧶', 'Tiring hurts his ball security less.', 'Fewest turnovers per touch late in his stints.', ['ballHandle', 'stamina'], guards),
  unpluckable: B('Unpluckable', 'playmaking', '🔒', 'Fewer turnovers with the ball in his hands.', 'Fewest turnovers per touch.', ['ballHandle', 'hands'], guards),
  postPlaymaker: B('Post Playmaker', 'playmaking', '📮', 'Teammates finish inside better with him on the floor.', 'Assists on inside shots per 36.', ['passVision', 'postControl', 'passIQ'], bigs, { smart: G }),
  // Defense / Rebounding
  clamps: B('Clamps', 'defense', '🗜️', 'Tougher contests on jumpers by his man.', 'Opponent FG% on jumpers he contests.', ['perimeterDefense', 'agility'], wings, { defensive: G }),
  interceptor: B('Interceptor', 'defense', '🦅', 'More passes picked off with him on the floor.', 'Steals per 36 minutes.', ['steal', 'passPerception'], guards, { defensive: G }),
  pickPocket: B('Pick Pocket', 'defense', '🧲', 'More steals from the ball handler he guards.', 'Steals per touch of the handler he guards.', ['steal', 'perimeterDefense'], guards),
  rimProtector: B('Rim Protector', 'defense', '🧱', 'Tougher contests at the rim and more blocks.', 'Opponent rim FG% he contests, and blocks per 36.', ['block', 'interiorDefense', 'vertical'], bigs, { defensive: G }),
  anchor: B('Anchor', 'defense', '⚓', 'The team defends the rim better with him on the floor.', 'Opponent rim FG% with him on the floor.', ['interiorDefense', 'helpDefenseIQ', 'block'], bigs, { defensive: G }),
  postLockdown: B('Post Lockdown', 'defense', '🚫', 'Tougher contests on post shots.', 'Opponent post FG% he contests.', ['interiorDefense', 'strength'], bigs),
  challenger: B('Challenger', 'defense', '✋', 'Tougher help contests on jumpers.', 'Opponent jumper FG% when he is the help behind the contest.', ['helpDefenseIQ', 'perimeterDefense'], wings),
  offBallPest: B('Off-Ball Pest', 'defense', '🐜', 'The whole defence contests a little better with him on the floor.', 'Defensive stops per possession.', ['helpDefenseIQ', 'hustle', 'passPerception'], {}, { defensive: G }),
  boxoutBeast: B('Boxout Beast', 'defense', '📦', 'Opponents grab fewer offensive rebounds with him on the floor.', 'Team defensive rebound rate with him on the floor.', ['defensiveRebound', 'strength'], bigs),
  reboundChaser: B('Rebound Chaser', 'defense', '🏃', 'Grabs a bigger share of rebounds.', 'Rebounds per 36 vs his position.', ['offensiveRebound', 'defensiveRebound', 'hustle'], bigs, { power: G }),
  workHorse: B('Work Horse', 'defense', '🐎', 'Tiring hurts his defence less.', 'Opponent FG% he contests late in his stints.', ['stamina', 'hustle', 'defensiveConsistency'], {}, { defensive: G }),
}

export const BADGES: Record<BadgeId, BadgeDef> = Object.fromEntries(BADGE_IDS.map((id) => [id, { id, ...DEFS[id] }])) as Record<BadgeId, BadgeDef>

export const isBadgeId = (v: unknown): v is BadgeId => typeof v === 'string' && (BADGE_IDS as readonly string[]).includes(v)
