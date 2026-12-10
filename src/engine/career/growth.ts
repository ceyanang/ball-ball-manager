import type { Rng } from '../rng'
import type { League, Player } from '../types'
import { ovrOf } from './careerOvr'
import { ageDecline } from './decline'

/**
 * Offseason aging for the followed player (replaces the normal development roll): nothing happens while he is young;
 * from 30 every rating and its ceiling lose points for good (`decline.ts`). His POT is 99 until 30, then his ceiling is today.
 */
export function ageCareerPlayer(l: League, p: Player, rng: Rng): void {
  ageDecline(l, p, rng)
  p.pot = p.age >= 30 ? ovrOf(p) : 99
}
