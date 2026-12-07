import { hashId } from '../player/playStyle'
import { BADGE_IDS, type BadgeId, type BadgeTier } from './catalog'
import { MAX_BADGES, badgeCount, pointsUsed, tierCost, type PlayerBadges } from './budget'

export type Targets = Partial<Record<BadgeId, { tier: BadgeTier; strength: number }>>
export interface AllocOpts {
  /** Most tier steps taken this pass. */
  maxSteps: number
  /** Most tiers one badge may climb this pass (1 in judging; seeding uses 4). */
  stepPerBadge: number
  /** Most new badges (not upgrades) this pass; unlimited when absent. */
  maxNew?: number
  /** Tie-break seed (player id). */
  key?: string
}

/**
 * Spends badge points on the targets. Never lowers or removes a held badge. Upgrades of badges he already holds go
 * first (concentration: deepen a proven specialty before spreading out), then new badges, each by evidence
 * strength; ties break on a hash of the player id + badge. A step is taken only if it fits the budget, and a new
 * badge only under the 8-badge cap.
 */
export function allocate(current: PlayerBadges, targets: Targets, budget: number, opts: AllocOpts): { next: PlayerBadges; gained: { id: BadgeId; tier: BadgeTier }[] } {
  const held: Partial<Record<BadgeId, BadgeTier>> = { ...current.held }
  const next: PlayerBadges = { ...current, held }
  const climbed: Partial<Record<BadgeId, number>> = {}
  const gainedTier: Partial<Record<BadgeId, BadgeTier>> = {}
  const tie = (id: BadgeId) => hashId(`${opts.key ?? ''}:${id}`)
  let steps = 0, added = 0
  while (steps < opts.maxSteps) {
    const used = pointsUsed(next)
    const count = badgeCount(next)
    let best: { id: BadgeId; tier: BadgeTier; upgrade: boolean; strength: number } | null = null
    for (const id of BADGE_IDS) {
      const tg = targets[id]
      if (!tg) continue
      const cur = held[id] ?? 0
      if (tg.tier <= cur || (climbed[id] ?? 0) >= opts.stepPerBadge) continue
      const tier = (cur + 1) as BadgeTier
      const extra = tierCost(tier) - (cur ? tierCost(cur as BadgeTier) : 0)
      if (used + extra > budget) continue
      if (!cur && (count >= MAX_BADGES || added >= (opts.maxNew ?? Infinity))) continue
      const c = { id, tier, upgrade: cur > 0, strength: tg.strength }
      if (!best || (c.upgrade !== best.upgrade ? c.upgrade : c.strength !== best.strength ? c.strength > best.strength : tie(c.id) > tie(best.id))) best = c
    }
    if (!best) break
    held[best.id] = best.tier
    if (!best.upgrade) added++
    climbed[best.id] = (climbed[best.id] ?? 0) + 1
    gainedTier[best.id] = best.tier
    steps++
  }
  const gained = BADGE_IDS.filter((id) => gainedTier[id]).map((id) => ({ id, tier: gainedTier[id]! }))
  return { next, gained }
}
