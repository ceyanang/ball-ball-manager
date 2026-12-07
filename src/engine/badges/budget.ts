import type { BadgeId, BadgeTier } from './catalog'

/** At most this many badges per player (a count, not points). */
export const MAX_BADGES = 8

/** Badge points a tier costs, and its strength multiplier in the sim: Bronze 1, Silver 2, Gold 4, Hall of Fame 8. */
export const tierCost = (t: BadgeTier): number => 2 ** (t - 1)

export interface PlayerBadges {
  held: Partial<Record<BadgeId, BadgeTier>>
  /** Per badge: when it reached its current tier (for NEW marks and stories). */
  since?: Partial<Record<BadgeId, { season: number; day: number }>>
}

export const pointsUsed = (b: PlayerBadges): number => {
  let s = 0
  for (const t of Object.values(b.held)) if (t) s += tierCost(t)
  return s
}
export const badgeCount = (b: PlayerBadges): number => Object.values(b.held).filter(Boolean).length

const CURVE: [number, number][] = [[55, 2], [60, 4], [70, 8], [80, 16], [90, 28], [99, 40]]

/** Badge points a player of this OVR can hold: a curve, not a line (≤55 → 2, 70 → 8, 80 → 16, 90 → 28, 99 → 40). */
export function badgeBudget(ovr: number): number {
  if (ovr <= CURVE[0][0]) return CURVE[0][1]
  for (let i = 1; i < CURVE.length; i++) {
    const [x1, y1] = CURVE[i]
    if (ovr <= x1) {
      const [x0, y0] = CURVE[i - 1]
      return Math.round(y0 + ((ovr - x0) / (x1 - x0)) * (y1 - y0))
    }
  }
  return CURVE[CURVE.length - 1][1]
}
