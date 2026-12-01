import type { Ratings } from '../types'
import { LOOK_CUTOFF, type Look } from './moments'

/** Share of a prompt's contest taken from the man actually guarding him (the rest is the team's defence). */
export const MATCHUP_BLEND = 0.6
const PIVOT = 70
const clamp = (v: number) => Math.min(0.35, Math.max(0.01, v))

export const blendDefense = (primary: number, team: number): number => MATCHUP_BLEND * primary + (1 - MATCHUP_BLEND) * team

/** Chance a dribble drive gets stripped: his handle against the defender's hands and feet. */
export function stripChance(h: Ratings, d: Ratings): number {
  const handle = h.ballHandle * 0.6 + h.speedWithBall * 0.4
  return clamp(0.05 + ((d.perimeterDefense + d.steal) / 2 - PIVOT) * 0.0025 - (handle - PIVOT) * 0.003)
}
/** Chance a drive runs into a set defender for a charge. */
export function chargeChance(h: Ratings, d: Ratings): number {
  return clamp(0.03 + ((d.helpDefenseIQ + d.interiorDefense) / 2 - PIVOT) * 0.001 - (h.agility - PIVOT) * 0.001 - (h.shotIQ - PIVOT) * 0.0005)
}
/** Chance a pass is picked off: his accuracy, IQ and vision against the defender's reads and hands. */
export function stealChance(p: Ratings, d: Ratings): number {
  const pass = p.passAccuracy * 0.4 + p.passIQ * 0.3 + p.passVision * 0.3
  return clamp(0.06 + ((d.steal + d.passPerception) / 2 - PIVOT) * 0.0025 - (pass - PIVOT) * 0.003)
}

export type Coverage = 'Wide open' | 'Open' | 'Guarded' | 'Tightly guarded'
export function coverageFor(p: number): Coverage {
  return p >= LOOK_CUTOFF.green ? 'Wide open' : p >= LOOK_CUTOFF.yellow ? 'Open' : p >= LOOK_CUTOFF.yellow - 0.08 ? 'Guarded' : 'Tightly guarded'
}
/** How dangerous the passing lane looks (colour only). */
export const passRisk = (steal: number): Look => (steal <= 0.06 ? 'green' : steal <= 0.12 ? 'yellow' : 'red')
