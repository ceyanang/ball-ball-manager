import { ovrOf } from '../career/careerOvr'
import type { League, Player } from '../types'
import { allocate, type Targets } from './allocate'
import { badgeBudget, pointsUsed } from './budget'
import type { BadgeId, BadgeTier } from './catalog'
import { seasonScores, targetTier, TIER_PCT } from './score'
import { seedBadges } from './seed'

/** A badge gained (new or upgraded) at a judgment. */
export interface BadgeEvent { playerId: string; teamId: string | null; id: BadgeId; tier: BadgeTier; season: number; day: number; inSeason: boolean }

/**
 * Scores `season` and spends each judged player's room on what his results earned. Strict (in-season): bigger margin,
 * bigger sample, one step per player. Full (offseason): normal margins, up to two steps (still one tier per badge).
 * Deterministic from the tallies; never touches the league Rng.
 */
function judge(l: League, strict: boolean, maxSteps: number): BadgeEvent[] {
  const scores = seasonScores(l, l.season)
  const evs: BadgeEvent[] = []
  const all: { p: Player; targets: Targets }[] = []
  for (const p of Object.values(l.players)) {
    if (p.retired) continue
    const sc = scores[p.id]
    if (!sc && p.badges) continue
    p.badges ??= seedBadges(p)
    if (!sc || (strict && !p.teamId)) continue
    const targets: Targets = {}
    for (const [id, x] of Object.entries(sc) as [BadgeId, { pct: number; sample: number }][]) {
      const tier = targetTier(x.pct, x.sample, id, strict)
      if (tier) targets[id] = { tier, strength: x.pct - TIER_PCT[tier] }
    }
    all.push({ p, targets })
  }
  capHallOfFame(l, all)
  for (const { p, targets } of all) {
    // At most one brand-new badge per judgment: proven specialties deepen before a player spreads out.
    const { next, gained } = allocate(p.badges!, targets, badgeBudget(ovrOf(p)), { maxSteps, stepPerBadge: 1, maxNew: 1, key: `${p.id}:${l.season}:${l.day}` })
    if (!gained.length) continue
    next.since = { ...(next.since ?? {}) }
    for (const g of gained) {
      next.since[g.id] = { season: l.season, day: l.day }
      evs.push({ playerId: p.id, teamId: p.teamId, id: g.id, tier: g.tier, season: l.season, day: l.day, inSeason: strict })
    }
    p.badges = next
  }
  return evs
}

/** Hall of Fame stays rare: at most this share of active rostered players hold one. */
export const HOF_SHARE = 0.03

/**
 * Only the strongest Gold → HoF cases go through, while the league is under its HoF quota; the rest are judged at Gold.
 */
function capHallOfFame(l: League, all: { p: Player; targets: Targets }[]): void {
  const active = Object.values(l.players).filter((p) => p.teamId && !p.retired)
  const holders = active.filter((p) => Object.values(p.badges?.held ?? {}).includes(4)).length
  let room = Math.max(0, Math.floor(active.length * HOF_SHARE) - holders)
  const cands: { p: Player; id: BadgeId; strength: number; t: Targets }[] = []
  for (const { p, targets } of all) {
    for (const [id, tg] of Object.entries(targets) as [BadgeId, { tier: BadgeTier; strength: number }][]) {
      if (tg.tier < 4) continue
      // Only a held Gold with room for the +4 points can take a quota slot.
      if (p.badges!.held[id] === 3 && p.teamId && pointsUsed(p.badges!) + 4 <= badgeBudget(ovrOf(p))) cands.push({ p, id, strength: tg.strength, t: targets })
      else tg.tier = 3
    }
  }
  cands.sort((a, b) => b.strength - a.strength || (a.p.id < b.p.id ? -1 : 1))
  const got = new Set<string>()
  for (const c of cands) {
    if (room > 0 && !got.has(c.p.id)) { got.add(c.p.id); room--; continue }
    c.t[c.id] = { tier: 3, strength: c.strength }
  }
}

/** Every `PROGRESS_EVERY` days of the regular season: strict judging of the season so far. Gains join `badgeEvents`. */
export function judgeInSeason(l: League): BadgeEvent[] {
  const evs = judge(l, true, 1)
  l.badgeEvents.push(...evs)
  return evs
}

/** When the Finals end: the full judgment of the season just played. Its gains replace `badgeEvents` (NEW marks next season). */
export function judgeOffseason(l: League): BadgeEvent[] {
  const evs = judge(l, false, 2)
  l.badgeEvents = evs
  return evs
}
