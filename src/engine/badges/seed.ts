import { ovrOf } from '../career/careerOvr'
import { hashId } from '../player/playStyle'
import type { League, Player, StatLine } from '../types'
import { playerSeasonStats } from '../stats/stats'
import { allocate, type Targets } from './allocate'
import { badgeBudget, type PlayerBadges } from './budget'
import { BADGE_IDS, BADGES, type BadgeId, type BadgeTier } from './catalog'
import { leanOf, MIN_SAMPLE, targetTier, TIER_PCT } from './score'

/**
 * Seeding (no results yet: the "college reputation"): rating average needed per tier, lean points, jitter, and the
 * share of the budget a seed may fill (the rest is room to earn badges from results).
 */
export const SEED = { tiers: [83, 89, 98, 101] as const, leanK: 6, jitter: 2, budgetShare: 0.75 }

const BIG_ONLY: ReadonlySet<BadgeId> = new Set(['masher', 'postPlaymaker'])

/** A badge's seeding value for `p`: the mean of its ratings, tilted by position/style lean, plus a small id-hash jitter. */
export function seedValue(p: Player, id: BadgeId, noise = 0): number {
  const keys = BADGES[id].ratings
  let s = 0
  for (const k of keys) s += p.ratings[k]
  const avg = s / keys.length
  const u = hashId(`${p.id}#${id}`) / 2 ** 32
  const n = noise ? ((hashId(`${p.id}~${id}`) / 2 ** 32) * 2 - 1) * noise : 0
  return avg + (leanOf(id, p.pos, p.playStyle) - 1) * SEED.leanK + (u * 2 - 1) * SEED.jitter + n
}

/**
 * Badges from ratings, position and play style, spent under the OVR budget with the concentration preference
 * (a player whose ratings stand out in one area goes deep there). Deterministic from the player (id hash); never
 * touches the league Rng.
 */
/**
 * `opts.ovr` budgets from a scouted OVR and `opts.noise` blurs each badge's rating read (draft prospects: a college
 * reputation, not a readout of his true ratings).
 */
export function seedBadges(p: Player, opts: { ovr?: number; noise?: number } = {}): PlayerBadges {
  const targets: Targets = {}
  const big = p.pos === 'PF' || p.pos === 'C'
  for (const id of BADGE_IDS) {
    if (BIG_ONLY.has(id) && !big) continue
    const v = seedValue(p, id, opts.noise ?? 0)
    let tier = 0
    for (let t = 0; t < 4; t++) if (v >= SEED.tiers[t]) tier = t + 1
    if (tier) targets[id] = { tier: tier as BadgeTier, strength: v - SEED.tiers[0] }
  }
  return allocate({ held: {} }, targets, Math.round(badgeBudget(opts.ovr ?? ovrOf(p)) * SEED.budgetShare), { maxSteps: 99, stepPerBadge: 4, key: p.id }).next
}

/** The reader every UI, value and sim path uses: his stored badges, or a seed when none are stored yet. */
export const badgesOf = (p: Player): PlayerBadges => p.badges ?? (p.retired ? NO_BADGES : seedBadges(p))
const NO_BADGES: PlayerBadges = { held: {} }

/** Box-score stand-ins for old saves (no tally yet): badge → per-player rate and sample ratio vs its minimum. */
const BOX_NUDGE: Partial<Record<BadgeId, (s: StatLine) => { v: number; ratio: number } | null>> = {
  ftAce: (s) => (s.fta >= 40 ? { v: s.ftm / s.fta, ratio: s.fta / 40 } : null),
  deadeye: (s) => (s.tpa >= 60 ? { v: s.tpm / s.tpa, ratio: s.tpa / 60 } : null),
  dimer: (s) => (s.min >= 300 ? { v: (s.ast / s.min) * 36, ratio: s.min / 300 } : null),
  reboundChaser: (s) => (s.min >= 300 ? { v: ((s.oreb + s.dreb) / s.min) * 36, ratio: s.min / 300 } : null),
  interceptor: (s) => (s.min >= 300 ? { v: (s.stl / s.min) * 36, ratio: s.min / 300 } : null),
  rimProtector: (s) => (s.min >= 300 ? { v: (s.blk / s.min) * 36, ratio: s.min / 300 } : null),
}

/**
 * Old saves (v18 migration): nudge seeded badges with this season's box-score rates (3P%, FT%, ast/36, reb/36, stl/36,
 * blk/36), strict, at most two steps per player. Reb/36 ranks within position. No Rng.
 */
export function nudgeFromBox(l: League): void {
  const field: { p: Player; s: StatLine }[] = []
  for (const p of Object.values(l.players)) {
    if (p.retired || !p.badges) continue
    const s = playerSeasonStats(l, p.id, l.season, false)
    if (s) field.push({ p, s })
  }
  const targets = new Map<string, Targets>()
  for (const [id, f] of Object.entries(BOX_NUDGE) as [BadgeId, (s: StatLine) => { v: number; ratio: number } | null][]) {
    const rows = field.flatMap(({ p, s }) => { const r = f(s); return r ? [{ p, ...r, g: id === 'reboundChaser' ? p.pos : '' }] : [] })
    const groups = new Map<string, typeof rows>()
    for (const r of rows) (groups.get(r.g) ?? groups.set(r.g, []).get(r.g)!).push(r)
    for (const g of groups.values()) {
      if (g.length < 12) continue
      for (const r of g) {
        const pct = (100 * g.filter((x) => x.v < r.v).length + 50 * (g.filter((x) => x.v === r.v).length)) / g.length
        const tier = targetTier(pct, MIN_SAMPLE[id] * r.ratio, id, true)
        if (tier) (targets.get(r.p.id) ?? targets.set(r.p.id, {}).get(r.p.id)!)[id] = { tier, strength: pct - TIER_PCT[tier] }
      }
    }
  }
  for (const [pid, tg] of targets) {
    const p = l.players[pid]
    p.badges = allocate(p.badges!, tg, badgeBudget(ovrOf(p)), { maxSteps: 2, stepPerBadge: 1, key: pid }).next
  }
}

/** Stores a seed on every active (non-retired) player missing badges. */
export function seedMissingBadges(l: League): void {
  for (const p of Object.values(l.players)) if (!p.retired && !p.badges) p.badges = seedBadges(p)
}
