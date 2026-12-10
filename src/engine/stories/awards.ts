import { pname, teamPlayers } from '../gm/cap'
import { strengthOrder } from '../gm/value'
import { tallyKey, TALLY_ZONES } from '../badges/tally'
import type { ShotZone } from '../sim/game'
import { computeStandings } from '../standings'
import { leaders, perGame, playerSeasonStats, trustStatIndex, type LeaderStat } from '../stats/stats'
import type { League, Player, Position, SeasonAwards, SeasonHistory, StatLine } from '../types'
import type { BadgeTally } from '../badges/tally'
import { addNews, isRookie } from './highlights'
import { gameScore } from './sentiment'

/** `contest`: points per game his contests saved vs the league rate in each shot zone (see `contestSaved`); absent without tally data. */
export interface Cand { p: Player; s: StatLine; teamId: string; gsPg: number; avail: number; pct: number; contest?: number }

function candidates(l: League, season: number): Cand[] {
  return trustStatIndex(() => candidatesRaw(l, season))
}

function candidatesRaw(l: League, season: number): Cand[] {
  const st = computeStandings(l, season)
  const rows = [...st.East, ...st.West]
  const pct = Object.fromEntries(rows.map((r) => [r.teamId, r.pct]))
  const games = Math.max(1, ...rows.map((r) => r.w + r.l))
  const ids = new Set(Object.values(l.statLines).filter((s) => s.season === season && !s.playoffs).map((s) => s.playerId))
  const out: Cand[] = []
  const lg = leagueContestRates(l, season)
  for (const id of ids) {
    const p = l.players[id]
    const s = playerSeasonStats(l, id, season, false)
    if (!p || !s || s.gp < 0.5 * games) continue
    out.push({ p, s, teamId: s.teamId, gsPg: gameScore(s) / s.gp, avail: Math.min(1, s.gp / (0.85 * games)), pct: pct[s.teamId] ?? 0.5, contest: contestSaved(l.badgeTally[tallyKey(season, false, id)], lg, s.gp) })
  }
  return out
}

/**
 * Award weights (spec: docs/superpowers/specs/2026-12-09-skill-curve-design.md). `def` turns defensive value into
 * game-score points for MVP / All-League / ROY; `dpoyDef` weighs it for DPOY.
 */
export const AWARD_W = {
  def: 0.45, dpoyDef: 1,
  /** Game-score-ish points per point saved per game by contests (an elite stopper saves ~1, a sieve costs ~1). */
  contest: 4,
  /** Ratings weight in `defenseValue` once he has contest results: ratings only break ties, results decide. */
  ratedWithResults: 0.02,
}

/** Shrinkage for contest results: this many league-average contests are mixed in so a small sample can't swing an award. */
const CONTEST_PRIOR = 25
type ZoneRates = Partial<Record<ShotZone, number>>

/** The league's regular-season FG% against contests, per shot zone (null without tally data). */
export function leagueContestRates(l: League, season: number): ZoneRates | null {
  const a: Partial<Record<ShotZone, number>> = {}, m: Partial<Record<ShotZone, number>> = {}
  let any = false
  for (const t of Object.values(l.badgeTally)) {
    if (t.season !== season || t.playoffs || t.compact || t.span) continue
    for (const z of TALLY_ZONES) {
      const zt = t.zone[z]
      if (!zt.dfga) continue
      any = true
      a[z] = (a[z] ?? 0) + zt.dfga
      m[z] = (m[z] ?? 0) + (zt.dfgm ?? 0)
    }
  }
  if (!any) return null
  const out: ZoneRates = {}
  for (const z of TALLY_ZONES) if (a[z]) out[z] = (m[z] ?? 0) / a[z]!
  return out
}

/**
 * Points per game his contests saved against what the league allows from the same zone: judged per shot zone so
 * rim protectors and perimeter stoppers compete on equal terms. Each zone's rate is shrunk toward the league's.
 */
export function contestSaved(t: BadgeTally | undefined, lg: ZoneRates | null, gp: number): number | undefined {
  if (!t || t.compact || !lg || gp <= 0) return undefined
  let saved = 0, seen = 0
  for (const z of TALLY_ZONES) {
    const zt = t.zone[z], rate = lg[z]
    if (!zt.dfga || rate === undefined) continue
    seen += zt.dfga
    const mine = ((zt.dfgm ?? 0) + CONTEST_PRIOR * rate) / (zt.dfga + CONTEST_PRIOR)
    saved += (rate - mine) * zt.dfga * (z === 'three' ? 3 : 2)
  }
  return seen ? saved / gp : undefined
}

/**
 * Defensive value per game, from results: steals, blocks and boards, plus the points his contests saved against the
 * league rate in each shot zone (`contest`). A flat oFG% would read shot mix as defense (bigs contest rim shots, guards
 * threes), hence the per-zone comparison. His ratings only count for a little once he has contest results (they
 * stay the main signal for a season with no tally data).
 */
export function defenseValue(c: Cand): number {
  const s = c.s, r = c.p.ratings, gp = Math.max(1, s.gp)
  const box = (s.stl * 2.6 + s.blk * 3 + s.dreb * 0.25) / gp
  const rated = (r.perimeterDefense + r.interiorDefense + r.helpDefenseIQ * 0.3) * (c.contest === undefined ? 0.06 : AWARD_W.ratedWithResults)
  return box + rated + (c.contest ?? 0) * AWARD_W.contest
}

/** MVP / All-League / ROY: offense (game score per game, available) plus defense, plus winning. */
export const mvpScore = (c: Cand) => c.gsPg * c.avail + defenseValue(c) * AWARD_W.def * c.avail + c.pct * 8
const dpoyScore = (c: Cand) => defenseValue(c) * AWARD_W.dpoyDef + c.pct * 3 + (c.s.min / c.s.gp) * 0.04
const best = <T>(xs: T[], f: (x: T) => number): T | null => (xs.length ? xs.reduce((a, b) => (f(b) > f(a) ? b : a)) : null)

const GROUP: Record<Position, 'G' | 'F' | 'C'> = { PG: 'G', SG: 'G', SF: 'F', PF: 'F', C: 'C' }
/** Teams of five: two guards, two forwards, a center, best first. Falls back to anyone when a slot runs dry. */
export function teamsOfFive(cands: Cand[], score: (c: Cand) => number, n: number): string[][] {
  const pool = [...cands].sort((a, b) => score(b) - score(a))
  const used = new Set<string>()
  const out: string[][] = []
  for (let t = 0; t < n; t++) {
    const team: string[] = []
    for (const [g, k] of [['G', 2], ['F', 2], ['C', 1]] as const) {
      for (let i = 0; i < k; i++) {
        const c = pool.find((x) => !used.has(x.p.id) && GROUP[x.p.pos] === g) ?? pool.find((x) => !used.has(x.p.id))
        if (!c) break
        used.add(c.p.id)
        team.push(c.p.id)
      }
    }
    if (team.length) out.push(team)
  }
  return out
}

function finalsMvp(l: League, season: number, championId: string | null): string | null {
  if (!championId) return null
  const finals = l.playoffs?.series.find((s) => s.round === 4)
  if (!finals) return null
  const tot: Record<string, number> = {}
  for (const g of l.games)
    if (g.season === season && g.playoff?.seriesId === finals.id && g.result)
      for (const b of g.result.box) if (b.teamId === championId) tot[b.playerId] = (tot[b.playerId] ?? 0) + gameScore(b)
  return best(Object.keys(tot), (id) => tot[id])
}

/** Season awards, formula-based (spec §20). Call when the Finals end, before progression. */
export function computeAwards(l: League): SeasonAwards {
  const season = l.season
  const cands = candidates(l, season)
  const championId = l.playoffs?.championId ?? null
  const mvp = best(cands, mvpScore)
  const dpoy = best(cands, dpoyScore)
  const rookies = cands.filter((c) => isRookie(l, c.p, season))
  const roy = best(rookies, mvpScore)
  const sixth = best(cands.filter((c) => c.s.gs / c.s.gp < 0.3), (c) => c.gsPg * c.avail)
  const prev: Record<string, number> = {}
  for (const c of cands) {
    const s = playerSeasonStats(l, c.p.id, season - 1, false)
    if (s && s.gp >= 10) prev[c.p.id] = gameScore(s) / s.gp
  }
  // One player never takes both bench awards: Sixth Man wins, MIP goes to the next-best improver.
  const mip = best(cands.filter((c) => c.p.id !== sixth?.p.id && prev[c.p.id] !== undefined && c.gsPg - prev[c.p.id] >= 3), (c) => c.gsPg - prev[c.p.id])
  const st = computeStandings(l, season)
  const order = strengthOrder(l)
  const coyRow = best([...st.East, ...st.West], (r) => r.pct - (0.72 - (0.44 * order.indexOf(r.teamId)) / 29))
  return {
    season, championId,
    championRoster: championId ? teamPlayers(l, championId).map((p) => p.id) : [],
    mvp: mvp?.p.id ?? null, dpoy: dpoy?.p.id ?? null, roy: roy?.p.id ?? null, smoy: sixth?.p.id ?? null, mip: mip?.p.id ?? null,
    coy: coyRow ? { coachId: l.teams[coyRow.teamId].coachId, teamId: coyRow.teamId } : null,
    finalsMvp: finalsMvp(l, season, championId),
    allLeague: teamsOfFive(cands, mvpScore, 3),
    allDefense: teamsOfFive(cands, dpoyScore, 2),
    allRookie: [...rookies].sort((a, b) => mvpScore(b) - mvpScore(a)).slice(0, 5).map((c) => c.p.id),
  }
}

const LEADER_STATS: [LeaderStat, string][] = [['pts', 'PPG'], ['reb', 'RPG'], ['ast', 'APG'], ['stl', 'SPG'], ['blk', 'BPG'], ['tpm', '3PM']]

export function seasonHistory(l: League): SeasonHistory {
  const st = computeStandings(l, l.season)
  const finals = l.playoffs?.series.find((s) => s.round === 4)
  const championId = l.playoffs?.championId ?? null
  const runnerUpId = finals && championId ? (finals.highSeedId === championId ? finals.lowSeedId : finals.highSeedId) : null
  const w = finals ? Math.max(finals.highWins, finals.lowWins) : 0, lo = finals ? Math.min(finals.highWins, finals.lowWins) : 0
  return {
    season: l.season, championId, runnerUpId, finals: finals ? `${w}–${lo}` : '',
    standings: (['East', 'West'] as const).flatMap((conf) => st[conf].map((r) => ({ teamId: r.teamId, w: r.w, l: r.l, conf }))),
    leaders: LEADER_STATS.flatMap(([stat, label]) => leaders(l, l.season, stat, 1).map((x) => {
      const s = playerSeasonStats(l, x.playerId, l.season, false)!
      return { stat: label, playerId: x.playerId, teamId: s.teamId, value: Math.round(x.value * 10) / 10 }
    })),
  }
}

export const AWARD_NAMES: Record<'mvp' | 'dpoy' | 'roy' | 'smoy' | 'mip' | 'finalsMvp', string> = {
  mvp: 'Most Valuable Player', finalsMvp: 'Finals MVP', dpoy: 'Defensive Player of the Year', roy: 'Rookie of the Year', smoy: 'Sixth Man of the Year', mip: 'Most Improved Player',
}

/** Award headlines for the highlights feed. */
export function awardNews(l: League, a: SeasonAwards): void {
  for (const k of ['mvp', 'finalsMvp', 'dpoy', 'roy', 'smoy', 'mip'] as const) {
    const id = a[k]
    if (!id) continue
    const p = l.players[id]
    const s = playerSeasonStats(l, id, a.season, false)
    const pg = s ? perGame(s) : null
    addNews(l, { kind: 'award', emoji: k === 'mvp' ? '👑' : '🏅', title: `${pname(p)}: ${AWARD_NAMES[k]}`, text: pg ? `${pg.pts.toFixed(1)} pts, ${pg.reb.toFixed(1)} reb, ${pg.ast.toFixed(1)} ast for ${l.teams[s!.teamId].name}.` : `${AWARD_NAMES[k]}.`, playerIds: [id], teamIds: s ? [s.teamId] : [], weight: k === 'mvp' ? 9 : 6 })
  }
}

/** Every award a player has won, newest first. */
export function playerAwards(l: League, playerId: string): { season: number; label: string }[] {
  const out: { season: number; label: string }[] = []
  for (const a of [...l.awards].reverse()) {
    if (a.championRoster.includes(playerId)) out.push({ season: a.season, label: '🏆 Champion' })
    for (const k of ['mvp', 'finalsMvp', 'dpoy', 'roy', 'smoy', 'mip'] as const) if (a[k] === playerId) out.push({ season: a.season, label: AWARD_NAMES[k] })
    a.allLeague.forEach((t, i) => t.includes(playerId) && out.push({ season: a.season, label: `All-League ${['1st', '2nd', '3rd'][i]} team` }))
    a.allDefense.forEach((t, i) => t.includes(playerId) && out.push({ season: a.season, label: `All-Defense ${['1st', '2nd'][i]} team` }))
    if (a.allRookie.includes(playerId)) out.push({ season: a.season, label: 'All-Rookie team' })
  }
  for (const e of l.allStars) {
    const label = e.kind === 'allstar' ? 'All-Star' : 'Rising Stars'
    const played = e.teams.some((t) => [...t.rotation.starters, ...t.rotation.bench, ...t.rotation.inactive].includes(playerId))
    if (played) out.push({ season: e.season, label: `🌟 ${label}` })
    if (e.mvp === playerId) out.push({ season: e.season, label: `${label} MVP` })
  }
  return out.sort((a, b) => b.season - a.season)
}

/** Hall of Fame threshold on the career score. */
export const HOF_SCORE = 65

/** Pro seasons an undrafted veteran is assumed to have played before he first shows up in the league. */
const PRE_LEAGUE_DEBUT_AGE = 22
const PRE_LEAGUE_MAX_YEARS = 12

/**
 * Career credit for seasons played before the league began (or before a veteran first signed). The original
 * rosters arrive mid-career, so their earlier years are estimated from age and OVR on arrival: about what a
 * player of that OVR earns per season in-league, awards included (~7 a year at 92, ~2 at 76, nothing at 70).
 * Drafted players start their careers here and get none.
 */
export function preLeagueCredit(p: Player): number {
  const first = p.ratingHistory[0]
  if (p.draft || !first) return 0
  const latest = p.ratingHistory.at(-1)!.season
  const ageOnArrival = p.age - (latest - first.season)
  const years = Math.min(PRE_LEAGUE_MAX_YEARS, Math.max(0, ageOnArrival - PRE_LEAGUE_DEBUT_AGE))
  return years * (Math.max(0, first.ovr - 75) / 3.0)
}

/** Credit for one season line: a good per-game all-around line, scaled by games played. */
export function seasonStatPoints(s: StatLine): number {
  const v = (s.pts + 1.2 * (s.oreb + s.dreb) + 1.5 * s.ast + 2 * (s.stl + s.blk)) / Math.max(1, s.gp)
  return (Math.max(0, v - 20) / 4) * (s.gp / 40)
}

/**
 * Credit for a season's awards. A title only counts for `titleTeamId` when given (so a team can judge just its own
 * years); without it, any championship roster he was on counts.
 */
export function awardPoints(a: SeasonAwards, playerId: string, titleTeamId?: string): number {
  let score = 0
  if (a.mvp === playerId) score += 6
  if (a.finalsMvp === playerId) score += 3
  if (a.championRoster.includes(playerId) && (!titleTeamId || a.championId === titleTeamId)) score += 1.5
  if (a.dpoy === playerId) score += 3
  if (a.roy === playerId) score += 1
  a.allLeague.forEach((t, i) => { if (t.includes(playerId)) score += 3 - i })
  a.allDefense.forEach((t, i) => { if (t.includes(playerId)) score += 1.5 - i * 0.5 })
  return score
}

export function careerScore(l: League, playerId: string): number {
  let score = l.players[playerId] ? preLeagueCredit(l.players[playerId]) : 0
  const seasons = new Set(Object.values(l.statLines).filter((s) => s.playerId === playerId && !s.playoffs).map((s) => s.season))
  for (const season of seasons) score += seasonStatPoints(playerSeasonStats(l, playerId, season, false)!)
  for (const a of l.awards) score += awardPoints(a, playerId)
  return Math.round(score * 10) / 10
}

/** Newly retired players with a big enough career go into the Hall. Returns the inductees. */
export function induct(l: League, playerIds: string[]): string[] {
  const out: string[] = []
  for (const id of playerIds) {
    if (l.hof.some((h) => h.playerId === id)) continue
    const score = careerScore(l, id)
    if (score < HOF_SCORE) continue
    l.hof.push({ playerId: id, season: l.season, score })
    out.push(id)
    const p = l.players[id]
    addNews(l, { kind: 'hof', emoji: '🎖️', title: `${pname(p)} enters the Hall of Fame`, text: `${pname(p)} retires with a Hall of Fame career (score ${score}).`, playerIds: [id], teamIds: [], weight: 8 })
  }
  return out
}
