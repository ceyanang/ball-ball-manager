import { allStarDayFor } from '../allstar/allstar'
import { generateCoach } from '../coach/generate'
import { MIN_SALARY, SALARY_CAP } from '../constants'
import { salaryForPlayer } from '../contracts'
import { PARODY_TEAMS } from '../data/teams'
import { generatePlayer, RATING_MIN } from '../player/generate'
import { pickJersey } from '../player/jerseyNumber'
import { heightMaxFor } from '../player/ratings'
import { ovrOf } from '../career/careerOvr'
import { Rng } from '../rng'
import { generateSchedule, tradeDeadline } from '../schedule/schedule'
import { createPicks } from '../gm/draft'
import { emptyStories } from '../stories/state'
import { recomputeFanBase } from '../stories/sentiment'
import { emptyEvents } from '../events/state'
import { emptyRivalry } from '../rivals/state'
import { autoRotation } from '../sim/rotation'
import type { League, Player, Team } from '../types'
import { seedMissingBadges } from '../badges/seed'

const PER_TEAM = 14
const FREE_AGENTS = 25
/** How strongly a franchise's hidden pull sets its draft slot (0 = coin flip each round). */
const PULL_WEIGHT = 2
/** Franchise quality: rating shift = pull × QUALITY_SD, capped at ±QUALITY_MAX. */
const QUALITY_SD = 2.5
const QUALITY_MAX = 5

const isG = (p: Player) => p.pos === 'PG' || p.pos === 'SG'
const isF = (p: Player) => p.pos === 'SF' || p.pos === 'PF'
const isB = (p: Player) => p.pos === 'PF' || p.pos === 'C'
const ovr = (p: Player): number => ovrOf(p)

function unmetNeeds(roster: Player[]) {
  const g = roster.filter(isG).length, f = roster.filter(isF).length, b = roster.filter(isB).length
  return { g: Math.max(0, 2 - g), f: Math.max(0, 2 - f), b: Math.max(0, 2 - b) }
}
const POS_ORDER = ['PG', 'SG', 'SF', 'PF', 'C']
/** Draft bonus for filling a thin spot: none at this position is a big need, an adjacent body helps a bit. */
function positionNeed(roster: Player[], p: Player): number {
  const at = roster.filter((q) => q.pos === p.pos).length
  const i = POS_ORDER.indexOf(p.pos)
  const near = roster.filter((q) => Math.abs(POS_ORDER.indexOf(q.pos) - i) === 1).length
  const base = at === 0 ? 5 : at === 1 ? 2.5 : at === 2 ? 0 : -2.5 * (at - 2)
  return base - (at === 0 && near >= 2 ? 1.5 : 0)
}
const fills = (p: Player, n: { g: number; f: number; b: number }) => (n.g > 0 && isG(p)) || (n.f > 0 && isF(p)) || (n.b > 0 && isB(p))

export function createLeague(opts: { seed: number; userTeamIndex: number; name: string; season?: number }): League {
  const season = opts.season ?? 1
  const rng = Rng.fromSeed(opts.seed)

  const teams: Team[] = PARODY_TEAMS.map((t) => ({
    id: 't_' + t.abbrev.toLowerCase(),
    city: t.city,
    name: t.name,
    abbrev: t.abbrev,
    conf: t.conf,
    colors: { primary: t.primary, secondary: t.secondary },
    coachId: '',
    rotation: { starters: [], bench: [], inactive: [] },
  }))

  // Tiered talent (NBA 2K-style): ~24 players at 90+, ~100 at 80+, ~320 at 70+.
  const make = (n: number, target: () => number) =>
    Array.from({ length: n }, () => generatePlayer(rng, { season, targetOvr: target() }))
  const clampT = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(v)))
  const tiers: Player[][] = [
    [
      ...make(2, () => rng.int(96, 98)),
      ...make(7, () => clampT(rng.normal(93.8, 1.0), 93, 95)),
      ...make(14, () => clampT(rng.normal(91.3, 0.7), 90, 92)),
      ...make(teams.length - 23, () => clampT(rng.normal(87.5, 1.1), 86, 89)),
    ],
    [
      ...make(20, () => clampT(rng.normal(84.8, 1.3), 82, 87)),
      ...make(55, () => clampT(rng.normal(81.2, 1.4), 79, 84)),
      ...make(teams.length * 4 - 75, () => clampT(rng.normal(77.5, 1.5), 75, 80)),
    ],
    make(teams.length * 7, () => clampT(rng.normal(73.5, 2.4), 68, 79)),
    make(teams.length * 2, () => clampT(rng.normal(67.5, 2.5), 61, 74)),
  ]

  // Allocation draft within each tier, respecting positional needs. Each team gets a hidden,
  // seed-driven "franchise pull": high-pull teams tend to pick early every round (contenders),
  // low-pull teams tend to pick late (rebuilders). The noise keeps it from being a strict ladder,
  // and because pull is random per seed, a reshuffle changes which franchises are good.
  const pull = teams.map(() => rng.normal(0, 1))
  const rosters: Player[][] = teams.map(() => [])
  for (const tier of tiers) {
    const pool = [...tier].sort((a, b) => ovr(b) - ovr(a))
    while (pool.length) {
      const key = teams.map((_, i) => pull[i] * PULL_WEIGHT + rng.normal(0, 1))
      const order = teams.map((_, i) => i).sort((a, b) => key[b] - key[a])
      for (const ti of order) {
        if (!pool.length) break
        const roster = rosters[ti]
        const needs = unmetNeeds(roster)
        const needCount = needs.g + needs.f + needs.b
        const picksLeft = PER_TEAM - roster.length
        let idx = 0
        if (needCount > 0 && picksLeft <= needCount + 1) {
          const j = pool.findIndex((p) => fills(p, needs))
          if (j >= 0) idx = j
        } else {
          // Best available, nudged toward positions the roster is thin at (and away from ones it's stacked at).
          let bestV = -Infinity
          for (let j = 0; j < Math.min(pool.length, 10); j++) {
            const v = ovr(pool[j]) + positionNeed(roster, pool[j])
            if (v > bestV) { bestV = v; idx = j }
          }
        }
        roster.push(pool.splice(idx, 1)[0])
      }
    }
  }

  // Contenders and rebuilders: shift each roster (superstars excepted) by the franchise's quality,
  // so the league has real haves and have-nots instead of 30 near-identical teams.
  const stars = new Set(tiers[0].map((p) => p.id))
  teams.forEach((_, ti) => {
    const q = Math.max(-QUALITY_MAX, Math.min(QUALITY_MAX, Math.round(pull[ti] * QUALITY_SD)))
    if (q === 0) return
    for (const p of rosters[ti]) {
      if (stars.has(p.id)) continue
      for (const k of Object.keys(p.ratings) as (keyof Player['ratings'])[]) {
        const cap = q > 0 ? Math.min(99, Math.max(p.ratings[k], heightMaxFor(p.heightIn, k))) : 99
        p.ratings[k] = Math.max(RATING_MIN, Math.min(cap, p.ratings[k] + q))
      }
      p.pot = Math.max(ovr(p), Math.min(99, p.pot + q)) // the ceiling moves with the ratings, or the shift just snaps back
      // The shift is where he starts, not a change: restart the rating history from it.
      p.ratingHistory = [{ season, ovr: ovr(p) }]
    }
  })

  const players: Record<string, Player> = {}
  teams.forEach((team, ti) => {
    const used = new Set<number>()
    for (const p of rosters[ti]) {
      p.teamId = team.id
      while (used.has(p.jersey)) p.jersey = pickJersey(rng)
      used.add(p.jersey)
      p.contract = { salary: salaryForPlayer(p), expires: season + rng.int(0, 4) }
    }
    const payroll = rosters[ti].reduce((s, p) => s + p.contract!.salary, 0)
    if (payroll > SALARY_CAP) {
      const k = SALARY_CAP / payroll
      for (const p of rosters[ti])
        p.contract!.salary = Math.max(MIN_SALARY, Math.floor((p.contract!.salary * k) / 100) * 100)
    }
    team.rotation = autoRotation(rosters[ti])
    // The user starts on the coach's auto depth chart, so new signings and picks play right away.
    if (ti === opts.userTeamIndex) team.rotation.auto = true
    for (const p of rosters[ti]) players[p.id] = p
  })

  for (let i = 0; i < FREE_AGENTS; i++) {
    let p: Player
    do p = generatePlayer(rng, { season, targetOvr: clampT(rng.normal(66, 2.5), 60, 71) })
    while (ovr(p) < 60 || ovr(p) > 71)
    players[p.id] = p
  }

  const coaches: League['coaches'] = {}
  for (let i = 0; i < teams.length + 8; i++) {
    const c = generateCoach(rng)
    if (i < teams.length) {
      c.teamId = teams[i].id
      teams[i].coachId = c.id
    }
    coaches[c.id] = c
  }

  const games = generateSchedule(teams, season, rng)

  const league: League = {
    version: 20,
    badgeTally: {},
    badgeEvents: [],
    favoritePlayerIds: [],
    name: opts.name,
    seed: opts.seed,
    rng: { ...rng.state },
    season,
    phase: 'regular',
    day: 1,
    userTeamId: teams[opts.userTeamIndex].id,
    teams: Object.fromEntries(teams.map((t) => [t.id, t])),
    players,
    coaches,
    games,
    statLines: {},
    playoffs: null,
    progress: [],
    picks: createPicks(teams, [season, season + 1]),
    draft: null,
    draftRights: {},
    transactions: [],
    deadMoney: [],
    waivers: [],
    faOffers: [],
    offseason: null,
    tradeDeadlineDay: tradeDeadline(games, teams),
    allStarDay: allStarDayFor(games, 1),
    allStars: [],
    training: [],
    ...emptyStories(),
    events: emptyEvents(),
    rivalry: emptyRivalry(),
    career: null,
    pastCareers: [],
    chemistry: Object.fromEntries(teams.map((t) => [t.id, 50])),
  }
  recomputeFanBase(league)
  seedMissingBadges(league)
  return league
}
