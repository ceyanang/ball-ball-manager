import { ovrOf } from '../career/careerOvr'
import { hashId } from '../player/playStyle'
import type { Player } from '../types'
import { allocate, type Targets } from './allocate'
import { badgeBudget, type PlayerBadges } from './budget'
import { BADGE_IDS, BADGES, type BadgeId, type BadgeTier } from './catalog'
import { leanOf } from './score'

/**
 * Seeding (no results yet: the "college reputation"): rating average needed per tier, lean points, jitter, and the
 * share of the budget a seed may fill (the rest is room to earn badges from results).
 */
export const SEED = { tiers: [83, 88, 95, 101] as const, leanK: 6, jitter: 2, budgetShare: 0.75 }

const BIG_ONLY: ReadonlySet<BadgeId> = new Set(['masher', 'postPlaymaker'])

/** A badge's seeding value for `p`: the mean of its ratings, tilted by position/style lean, plus a small id-hash jitter. */
export function seedValue(p: Player, id: BadgeId): number {
  const keys = BADGES[id].ratings
  let s = 0
  for (const k of keys) s += p.ratings[k]
  const avg = s / keys.length
  const u = hashId(`${p.id}#${id}`) / 2 ** 32
  return avg + (leanOf(id, p.pos, p.playStyle) - 1) * SEED.leanK + (u * 2 - 1) * SEED.jitter
}

/**
 * Badges from ratings, position and play style, spent under the OVR budget with the concentration preference
 * (a player whose ratings stand out in one area goes deep there). Deterministic from the player (id hash); never
 * touches the league Rng.
 */
export function seedBadges(p: Player): PlayerBadges {
  const targets: Targets = {}
  const big = p.pos === 'PF' || p.pos === 'C'
  for (const id of BADGE_IDS) {
    if (BIG_ONLY.has(id) && !big) continue
    const v = seedValue(p, id)
    let tier = 0
    for (let t = 0; t < 4; t++) if (v >= SEED.tiers[t]) tier = t + 1
    if (tier) targets[id] = { tier: tier as BadgeTier, strength: v - SEED.tiers[0] }
  }
  return allocate({ held: {} }, targets, Math.round(badgeBudget(ovrOf(p)) * SEED.budgetShare), { maxSteps: 99, stepPerBadge: 4, key: p.id }).next
}

/** The reader every UI, value and sim path uses: his stored badges, or a seed when none are stored yet. */
export const badgesOf = (p: Player): PlayerBadges => p.badges ?? seedBadges(p)
