import { badgeBudget, badgeCount, MAX_BADGES, pointsUsed, tierCost } from '../badges/budget'
import { BADGES, TIER_NAME, type BadgeId, type BadgeTier } from '../badges/catalog'
import { badgesOf } from '../badges/seed'
import type { League } from '../types'
import { ovrOf } from './careerOvr'
import { spOf } from './training'

/**
 * MyCareer badge store: spend SP on a badge, one tier at a time. Badges are expensive on purpose (Bronze 30 SP,
 * Silver 60, Gold 120, Hall of Fame 240): an upgrade pays only the difference from the tier he holds, so a HoF costs
 * 240 SP in all whichever way he gets there. Bought badges live under the same rules as earned ones (his OVR badge
 * budget, the 8-badge cap, never downgraded), and he keeps earning badges from his results as before.
 */
export const BADGE_SP_PER_POINT = 30

/** Full price of a tier: Bronze 30, Silver 60, Gold 120, Hall of Fame 240. */
export const badgeTierPrice = (t: BadgeTier): number => BADGE_SP_PER_POINT * tierCost(t)

/** What the next tier of `id` costs him: its full price less what the tier he holds was worth. */
export function badgeStepPrice(cur: BadgeTier | 0, next: BadgeTier): number {
  return badgeTierPrice(next) - (cur ? badgeTierPrice(cur) : 0)
}

export type BadgeOffer =
  | { ok: true; id: BadgeId; from: BadgeTier | 0; to: BadgeTier; price: number }
  | { ok: false; id: BadgeId; from: BadgeTier | 0; to: BadgeTier | null; price: number | null; reason: string }

/** The next tier of `id` for the followed player, its price, and whether he can buy it now. */
export function badgeOffer(l: League, id: BadgeId): BadgeOffer {
  const c = l.career
  const p = c ? l.players[c.playerId] : null
  if (!c || !p) return { ok: false, id, from: 0, to: null, price: null, reason: 'No player.' }
  const b = badgesOf(p)
  const from = (b.held[id] ?? 0) as BadgeTier | 0
  if (from === 4) return { ok: false, id, from, to: null, price: null, reason: 'Already Hall of Fame.' }
  const to = (from + 1) as BadgeTier
  const price = badgeStepPrice(from, to)
  const fail = (reason: string): BadgeOffer => ({ ok: false, id, from, to, price, reason })
  if (c.status !== 'active') return fail('Your career is over.')
  if (!from && badgeCount(b) >= MAX_BADGES) return fail(`You already hold ${MAX_BADGES} badges.`)
  const room = badgeBudget(ovrOf(p)) - pointsUsed(b)
  const need = tierCost(to) - (from ? tierCost(from) : 0)
  if (need > room) return fail(`${TIER_NAME[to]} needs ${need} badge point${need === 1 ? '' : 's'} of room; you have ${Math.max(0, room)}. Raise your OVR for more.`)
  if (spOf(c) < price) return fail(`Needs ${price} SP.`)
  return { ok: true, id, from, to, price }
}

/** Buys the next tier of `id`: spends the SP and writes the badge. Throws if `badgeOffer` says no. */
export function buyBadge(l: League, id: BadgeId): { id: BadgeId; tier: BadgeTier; price: number } {
  const offer = badgeOffer(l, id)
  if (!offer.ok) throw new Error(offer.reason)
  const c = l.career!
  const p = l.players[c.playerId]
  const b = badgesOf(p)
  c.sp = spOf(c) - offer.price
  c.badgesBought = (c.badgesBought ?? 0) + 1
  c.badgeSpSpent = (c.badgeSpSpent ?? 0) + offer.price
  p.badges = {
    held: { ...b.held, [id]: offer.to },
    since: { ...(b.since ?? {}), [id]: { season: l.season, day: l.day } },
  }
  return { id, tier: offer.to, price: offer.price }
}

/** "Silver Deadeye" */
export const badgeLabel = (id: BadgeId, tier: BadgeTier): string => `${TIER_NAME[tier]} ${BADGES[id].name}`
