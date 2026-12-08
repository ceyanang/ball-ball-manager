import type { League, Position, StatLine } from '../types'
import { playerSeasonStats, trustStatIndex } from '../stats/stats'
import { BADGE_IDS, BADGES, type BadgeId, type BadgeTier } from './catalog'
import { emptyTally, tallyKey, type BadgeTally } from './tally'

/**
 * Badge scores: each badge's result as a rate (per attempt, per touch, per 36 minutes or per possession on the floor),
 * turned into a league percentile. Minutes / attempts never raise the score; they set how sure the read is
 * (`MIN_SAMPLE` × `TIER_SAMPLE`): low-minute players can earn the low tiers of their specialty, the high tiers need more
 * evidence. Seasons are 40 games, so the samples are sized for that.
 */

/** The minimum sample (in the badge's own unit) before a badge can be judged at all. */
export const MIN_SAMPLE: Record<BadgeId, number> = {
  acrobat: 30, // tightly contested layups
  posterizer: 18, // tightly contested driving dunks
  riseUp: 22, // standing dunks
  proTouch: 40, // close shots
  fearlessFinisher: 70, // rim attempts
  giantSlayer: 35, // rim shots vs a taller contester
  dreamShake: 25, // post shots
  bully: 45, // drives
  slithery: 45, // drives
  masher: 50, // layups + close shots (bigs)
  deadeye: 30, // tightly contested threes (a 16-mpg shooter gets there by mid-season)
  catchShoot: 45, // expected assisted three attempts
  agent3: 15, // unassisted three attempts
  midMaestro: 40, // mid-range attempts
  spaceCreator: 18, // unassisted mid-range attempts
  greenMachine: 80, // jumpers
  clutchShooter: 14, // clutch shots
  blinders: 70, // shots against strong help
  volumeShooter: 40, // jumpers late in a stint
  ftAce: 40, // free throws
  dimer: 300, // minutes
  needleThreader: 60, // assists + passes picked off
  floorGeneral: 600, // offensive possessions on the floor
  ankleBreaker: 45, // drives
  quickFirstStep: 45, // drives
  breakStarter: 60, // defensive rebounds
  handlesForDays: 60, // touches late in a stint
  unpluckable: 150, // touches
  postPlaymaker: 300, // minutes (bigs)
  clamps: 90, // jumpers contested
  interceptor: 300, // minutes
  pickPocket: 150, // ball-handler touches guarded
  rimProtector: 70, // rim shots contested
  anchor: 200, // opponent rim shots while on the floor
  postLockdown: 20, // post shots contested
  challenger: 50, // jumpers contested as help
  offBallPest: 300, // minutes
  boxoutBeast: 200, // defensive-rebound chances on the floor
  reboundChaser: 300, // minutes
  workHorse: 60, // shots contested late in a stint
}

/** Sample multiplier each tier needs (the minutes-confidence rule): Bronze 1×, Silver 1.5×, Gold 2.5×, HoF 4×. */
export const TIER_SAMPLE: Record<BadgeTier, number> = { 1: 1, 2: 1.5, 3: 2.5, 4: 4 }
/** League percentile each tier needs. */
export const TIER_PCT: Record<BadgeTier, number> = { 1: 85, 2: 92, 3: 97, 4: 99.3 }
/** In-season checks are strict: a higher percentile and a bigger sample. */
export const STRICT = { pct: 5, sample: 2 }
/** Fewer qualified players than this and a badge isn't judged that season. */
const MIN_FIELD = 12
/** Playoff evidence counts at this weight. */
export const PLAYOFF_WEIGHT = 0.25

const div = (a: number, b: number) => (b > 0 ? a / b : 0)
const rim = (t: BadgeTally) => {
  const z = t.zone
  return { a: z.layup.fga + z.driveDunk.fga + z.standDunk.fga + z.close.fga, m: z.layup.fgm + z.driveDunk.fgm + z.standDunk.fgm + z.close.fgm }
}
const isBig = (pos: Position) => pos === 'PF' || pos === 'C'
const out = (value: number, sample: number, id: BadgeId) => (sample >= MIN_SAMPLE[id] && Number.isFinite(value) ? { value, sample } : null)

/**
 * The rate a badge is judged on (higher is better; defensive "allowed" rates are negated) and its sample, or null below
 * the minimum sample. `s` is the season stat line (merged across teams), needed by the box-score badges.
 */
export function badgeRaw(id: BadgeId, t: BadgeTally, s: StatLine | null, pos: Position): { value: number; sample: number } | null {
  const z = t.zone
  const drives = z.layup.fga + z.driveDunk.fga
  const driveM = z.layup.fgm + z.driveDunk.fgm
  switch (id) {
    case 'acrobat': return out(div(z.layup.tightM, z.layup.tightA), z.layup.tightA, id)
    case 'posterizer': return out(div(z.driveDunk.tightM, z.driveDunk.tightA), z.driveDunk.tightA, id)
    case 'riseUp': return out(div(z.standDunk.fgm, z.standDunk.fga), z.standDunk.fga, id)
    case 'proTouch': return out(div(z.close.fgm, z.close.fga), z.close.fga, id)
    case 'fearlessFinisher': { const r = rim(t); return out(div(t.andOnes, r.a), r.a, id) }
    case 'giantSlayer': return out(div(t.tallM, t.tallA), t.tallA, id)
    case 'dreamShake': return out(div(z.post.fgm, z.post.fga), z.post.fga, id)
    case 'bully': return out(div(driveM, drives) - 0.5 * div(t.stripped, t.drives), t.drives, id)
    case 'slithery': return out(-div(t.stripped, t.drives), t.drives, id)
    case 'masher': return isBig(pos) ? out(div(z.layup.fgm + z.close.fgm, z.layup.fga + z.close.fga), z.layup.fga + z.close.fga, id) : null
    case 'deadeye': return out(div(z.three.tightM, z.three.tightA), z.three.tightA, id)
    case 'catchShoot': return out(div(z.three.astM, z.three.astA), z.three.astA, id)
    case 'agent3': return out(div(z.three.fgm - z.three.astM, z.three.fga - z.three.astA), z.three.fga - z.three.astA, id)
    case 'midMaestro': return out(div(z.mid.fgm, z.mid.fga), z.mid.fga, id)
    case 'spaceCreator': return out(div(z.mid.fgm - z.mid.astM, z.mid.fga - z.mid.astA), z.mid.fga - z.mid.astA, id)
    case 'greenMachine': {
      const a = z.mid.fga + z.three.fga
      // Points per jumper, held up by how steady his makes are game to game.
      const ppj = div(2 * z.mid.fgm + 3 * z.three.fgm, a)
      return out(ppj * (0.75 + 0.25 * consistency(t, 'jm')), a, id)
    }
    case 'clutchShooter': return out(div(t.clutchM, t.clutchA), t.clutchA, id)
    case 'blinders': return out(div(t.helpM, t.helpA), t.helpA, id)
    case 'volumeShooter': return out(div(t.lateM, t.lateA), t.lateA, id)
    case 'ftAce': return s ? out(div(s.ftm, s.fta), s.fta, id) : null
    case 'dimer': return s ? out(div(s.ast, s.min) * 36, s.min, id) : null
    case 'needleThreader': return s ? out(-div(t.picked, s.ast + t.picked), s.ast + t.picked, id) : null
    case 'floorGeneral': return out(div(t.onPts, t.onPoss), t.onPoss, id)
    case 'ankleBreaker': return out(div(driveM - z.layup.astM - z.driveDunk.astM, drives), drives, id)
    case 'quickFirstStep': {
      const all = rim(t).a + z.post.fga + z.mid.fga + z.three.fga
      // Drive FG%, docked when drives are only a sliver of his game.
      return out(div(driveM, drives) - Math.max(0, 0.2 - div(drives, all)) * 0.5, drives, id)
    }
    case 'breakStarter': return out(div(t.outletPts, t.outlets), t.outlets, id)
    case 'handlesForDays': return out(-div(t.lateTov, t.lateTouches), t.lateTouches, id)
    case 'unpluckable': return out(-div(t.tovH, t.touches), t.touches, id)
    case 'postPlaymaker': return isBig(pos) ? out(div(t.insideAst, t.min) * 36, t.min, id) : null
    case 'clamps': return out(-div(z.mid.dfgm + z.three.dfgm, z.mid.dfga + z.three.dfga), z.mid.dfga + z.three.dfga, id)
    case 'interceptor': return s ? out(div(s.stl, s.min) * 36, s.min, id) : null
    case 'pickPocket': return out(div(t.onBallStl, t.onBallT), t.onBallT, id)
    case 'rimProtector': {
      const a = z.layup.dfga + z.driveDunk.dfga + z.standDunk.dfga + z.close.dfga
      const m = z.layup.dfgm + z.driveDunk.dfgm + z.standDunk.dfgm + z.close.dfgm
      return out(-div(m, a) + (s ? div(s.blk, s.min) * 36 * 0.02 : 0), a, id)
    }
    case 'anchor': return out(-div(t.onRimM, t.onRimA), t.onRimA, id)
    case 'postLockdown': return out(-div(z.post.dfgm, z.post.dfga), z.post.dfga, id)
    case 'challenger': return out(-div(t.helpDM, t.helpDA), t.helpDA, id)
    case 'offBallPest': return s && s.stops !== undefined && s.dPoss ? out(div(s.stops, s.dPoss), s.min, id) : null
    case 'boxoutBeast': return out(div(t.onDreb, t.onDrebCh), t.onDrebCh, id)
    case 'reboundChaser': return s ? out(div(s.oreb + s.dreb, s.min) * 36, s.min, id) : null
    case 'workHorse': return out(-div(t.lateDM, t.lateDA), t.lateDA, id)
  }
}

/**
 * Game-to-game steadiness, 0..1 (1 = steady), from the per-game sums of squares: a coefficient of variation of 0.25 or
 * less reads 1, 1.25 or more reads 0.
 */
export function consistency(t: BadgeTally, which: 'gs' | 'tpm' | 'jm'): number {
  if (t.games < 2) return 0.5
  const sum = t.sq[which], sq = t.sq[`${which}Sq` as 'gsSq' | 'tpmSq' | 'jmSq']
  const mean = sum / t.games
  const sd = Math.sqrt(Math.max(0, sq / t.games - mean * mean))
  const cv = sd / Math.max(0.5, Math.abs(mean))
  return Math.max(0, Math.min(1, 1.25 - cv))
}

/** Badges whose percentile is nudged by shooting consistency (streaky shooters drop, steady ones rise). */
const CONSISTENCY: Partial<Record<BadgeId, 'tpm' | 'jm'>> = {
  deadeye: 'tpm', catchShoot: 'tpm', agent3: 'tpm', midMaestro: 'jm', spaceCreator: 'jm', clutchShooter: 'jm', blinders: 'jm', volumeShooter: 'jm',
}
/** Percentile points per unit of consistency above / below the field's median, and the cap. */
const CONS_K = 20, CONS_CAP = 8
/** Percentile points per unit of lean above 1, and the cap (a lean alone never earns a badge). */
const LEAN_K = 20, LEAN_CAP = 5

/** Weighted add of tallies (the playoff blend). */
function addTally(a: BadgeTally, b: BadgeTally, w: number): void {
  const go = (x: Record<string, unknown>, y: Record<string, unknown>) => {
    for (const [k, v] of Object.entries(y)) {
      if (k === 'season' || k === 'playoffs' || k === 'playerId') continue
      if (typeof v === 'number') x[k] = ((x[k] as number) ?? 0) + v * w
      else if (v && typeof v === 'object') go(x[k] as Record<string, unknown>, v as Record<string, unknown>)
    }
  }
  go(a as unknown as Record<string, unknown>, b as unknown as Record<string, unknown>)
}
function addLine(a: StatLine, b: StatLine, w: number): StatLine {
  const o = { ...a } as unknown as Record<string, unknown>
  for (const [k, v] of Object.entries(b)) if (typeof v === 'number' && k !== 'season') o[k] = ((o[k] as number) ?? 0) + v * w
  return o as unknown as StatLine
}

const zeroLine = (x: StatLine): StatLine =>
  Object.fromEntries(Object.entries(x).map(([k, v]) => [k, typeof v === 'number' && k !== 'season' ? 0 : v])) as unknown as StatLine

/** A player's evidence for a season (read only): the regular season with the playoffs blended in at `PLAYOFF_WEIGHT`. */
export function seasonEvidence(l: League, season: number, playerId: string): { t: BadgeTally; s: StatLine | null } | null {
  const reg = l.badgeTally[tallyKey(season, false, playerId)]
  const po = l.badgeTally[tallyKey(season, true, playerId)]
  if ((!reg && !po) || reg?.compact || po?.compact) return null
  // No playoffs yet (every in-season check): the regular-season tally is the evidence as is (read only, never copied).
  if (reg && !po) return { t: reg, s: playerSeasonStats(l, playerId, season, false) }
  const t = emptyTally(season, false, playerId)
  if (reg) addTally(t, reg, 1)
  if (po) addTally(t, po, PLAYOFF_WEIGHT)
  const sr = playerSeasonStats(l, playerId, season, false), sp = playerSeasonStats(l, playerId, season, true)
  const s = sp ? addLine(sr ?? zeroLine(sp), sp, PLAYOFF_WEIGHT) : sr
  return { t, s }
}

export type SeasonScores = Record<string, Partial<Record<BadgeId, { pct: number; sample: number }>>>

/** Lean (position × play style), 1 when neutral. */
export function leanOf(id: BadgeId, pos: Position, style: string): number {
  const l = BADGES[id].leans
  return (l.pos[pos] ?? 1) * ((l.style as Record<string, number | undefined>)[style] ?? 1)
}

/**
 * Every player's percentile per badge for `season` (0..100 among the qualified players), with the shooting-consistency
 * nudge and the small position/style lean. Rebound Chaser ranks within position.
 */
export function seasonScores(l: League, season: number): SeasonScores {
  return trustStatIndex(() => seasonScoresIn(l, season))
}

function seasonScoresIn(l: League, season: number): SeasonScores {
  const ids = new Set<string>()
  for (const t of Object.values(l.badgeTally)) if (t.season === season) ids.add(t.playerId)
  const ev = new Map<string, { t: BadgeTally; s: StatLine | null }>()
  for (const id of ids) {
    const p = l.players[id]
    if (!p) continue
    const e = seasonEvidence(l, season, id)
    if (e) ev.set(id, e)
  }
  const res: SeasonScores = {}
  for (const b of BADGE_IDS) {
    const rows: { id: string; v: number; n: number; group: string }[] = []
    for (const [id, e] of ev) {
      const p = l.players[id]
      const r = badgeRaw(b, e.t, e.s, p.pos)
      if (r) rows.push({ id, v: r.value, n: r.sample, group: b === 'reboundChaser' ? p.pos : '' })
    }
    const groups = new Map<string, typeof rows>()
    for (const r of rows) (groups.get(r.group) ?? groups.set(r.group, []).get(r.group)!).push(r)
    const consKey = CONSISTENCY[b]
    for (const g of groups.values()) {
      if (g.length < MIN_FIELD) continue
      const sorted = g.map((r) => r.v).sort((a, c) => a - c)
      const pctOf = (v: number) => {
        let lo = 0, hi = sorted.length
        while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] < v) lo = m + 1; else hi = m }
        let eq = lo
        while (eq < sorted.length && sorted[eq] === v) eq++
        return (100 * (lo + (eq - lo) / 2)) / sorted.length
      }
      let consMid = 0.5
      if (consKey) {
        const cs = g.map((r) => consistency(ev.get(r.id)!.t, consKey)).sort((a, c) => a - c)
        consMid = cs[cs.length >> 1]
      }
      for (const r of g) {
        const p = l.players[r.id]
        let pct = pctOf(r.v)
        if (consKey) pct += Math.max(-CONS_CAP, Math.min(CONS_CAP, (consistency(ev.get(r.id)!.t, consKey) - consMid) * CONS_K))
        pct += Math.max(-LEAN_CAP, Math.min(LEAN_CAP, (leanOf(b, p.pos, p.playStyle) - 1) * LEAN_K))
        ;(res[r.id] ??= {})[b] = { pct: Math.max(0, Math.min(100, pct)), sample: r.n }
      }
    }
  }
  return res
}

/** The highest tier whose percentile and sample (MIN_SAMPLE × TIER_SAMPLE) are both met; 0 for none. */
export function targetTier(pct: number, sample: number, id: BadgeId, strict: boolean): BadgeTier | 0 {
  for (const t of [4, 3, 2, 1] as const) {
    // Strict adds a margin, capped below 100 so an in-season check can still reach every tier.
    const needPct = strict ? Math.min(99.5, TIER_PCT[t] + STRICT.pct) : TIER_PCT[t]
    const needN = MIN_SAMPLE[id] * TIER_SAMPLE[t] * (strict ? STRICT.sample : 1)
    if (pct >= needPct && sample >= needN) return t
  }
  return 0
}
