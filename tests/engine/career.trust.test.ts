import { describe, expect, it } from 'vitest'
import { BUILD_TEMPLATES } from '../../src/engine/career/build'
import { createCareerLeague } from '../../src/engine/career/create'
import { answerDraftPrompt, pickPrompts, resolveCareerDraft } from '../../src/engine/career/draftNight'
import {
  ROLE_INFO, ROLE_ORDER, TRUST, baselineOf, careerCoachRotation, effectiveTrust, ensureTrust, expectedMinutes, nextRoleNeeds, recordTrustGame,
  roleAt, roleOf, stepRole, targetMinutes, trustMinutes, trustOf,
} from '../../src/engine/career/trust'
import { Rng } from '../../src/engine/rng'
import type { BoxLine, League } from '../../src/engine/types'

function fresh(): League {
  const t = BUILD_TEMPLATES[0]
  const l = createCareerLeague({ seed: 12, name: 'P', build: { max: t.max, pos: t.pos, first: 'A', last: 'B', heightIn: 76 } })
  pickPrompts(l).forEach((p, i) => answerDraftPrompt(l, p.id, i % p.choices.length))
  resolveCareerDraft(l, new Rng(l.rng))
  return l
}
const roster = (l: League) => Object.values(l.players).filter((p) => p.teamId === l.players[l.career!.playerId].teamId)
const line = (l: League, min: number, pts: number): BoxLine => ({
  playerId: l.career!.playerId, teamId: l.players[l.career!.playerId].teamId!, gs: false, min, pts, oreb: 0, dreb: 2, ast: 1, stl: 0, blk: 0,
  tov: 1, pf: 1, fgm: Math.round(pts / 2.5), fga: Math.round(pts / 1.2), tpm: 0, tpa: 0, ftm: 0, fta: 0, pm: 0,
})

describe('coach trust', () => {
  it('maps trust to roles and interpolates minutes inside the band', () => {
    expect(ROLE_ORDER.map((r) => roleAt(ROLE_INFO[r].trust[0]))).toEqual(ROLE_ORDER)
    expect(targetMinutes('rotation', 25)).toBe(12)
    expect(targetMinutes('rotation', 50)).toBe(20)
    expect(targetMinutes('starter', 68)).toBe(28)
    expect(targetMinutes('star', 100)).toBe(37)
    expect(targetMinutes('sixthMan', 59)).toBeGreaterThan(targetMinutes('sixthMan', 55))
  })

  it('role changes only with margin past the boundary and after the hold', () => {
    expect(stepRole('rotation', 60, 2)).toBe('rotation')
    expect(stepRole('rotation', 50 + TRUST.margin - 0.1, 10)).toBe('rotation')
    expect(stepRole('rotation', 50 + TRUST.margin, 10)).toBe('sixthMan')
    expect(stepRole('sixthMan', 50 - 1, 10)).toBe('sixthMan')
    expect(stepRole('sixthMan', 50 - TRUST.margin, 10)).toBe('rotation')
    expect(stepRole('rotation', 95, 10)).toBe('sixthMan')
  })

  it('rookie guard caps the trust used for roles until he has been around', () => {
    expect(effectiveTrust(90, 20, 10)).toBe(TRUST.rookieCap)
    expect(effectiveTrust(90, 22, 10)).toBe(90)
    expect(effectiveTrust(90, 20, TRUST.rookieGames)).toBe(90)
    expect(stepRole('sixthMan', effectiveTrust(95, 20, 3), 10)).toBe('sixthMan')
  })

  it('starts at the default, a bit higher for a top-10 pick, lower in round two (lazy on old saves)', () => {
    const l = fresh()
    expect(l.career!.trust).toBeUndefined()
    const p = l.players[l.career!.playerId]
    p.draft = { season: 1, round: 1, pick: 8, teamId: p.teamId! }
    expect(trustOf(l)).toBe(TRUST.startTop10)
    p.draft = { season: 1, round: 2, pick: 40, teamId: p.teamId! }
    expect(trustOf(l)).toBe(TRUST.startSecondRound)
    expect(roleOf(l)).toBe('rotation')
  })

  it('development floor lifts a starved bench player, never into the starting five', () => {
    const l = fresh()
    const t = ensureTrust(l)!
    t.score = 10; t.role = 'deepBench'
    t.recentMin = [4, 5, 6, 3]
    expect(expectedMinutes(l)).toBeGreaterThanOrEqual(12)
    const rot = careerCoachRotation(l, roster(l))
    expect(rot.starters).not.toContain(l.career!.playerId)
    expect(rot.minutes![l.career!.playerId]).toBeGreaterThanOrEqual(12)
  })

  it('every role produces a valid 240-minute plan and only Starter/Star start', () => {
    const l = fresh()
    const id = l.career!.playerId
    for (const r of ROLE_ORDER) {
      for (const score of [ROLE_INFO[r].trust[0], (ROLE_INFO[r].trust[0] + ROLE_INFO[r].trust[1]) / 2, Math.min(100, ROLE_INFO[r].trust[1])]) {
        const t = ensureTrust(l)!
        t.score = score; t.role = r; t.recentMin = []
        const rot = careerCoachRotation(l, roster(l))
        expect(Object.values(rot.minutes!).reduce((a, b) => a + b, 0)).toBe(240)
        expect(Object.values(rot.minutes!).every((m) => m >= 0 && m <= 48)).toBe(true)
        expect(rot.starters.includes(id)).toBe(r === 'starter' || r === 'star')
        expect([...rot.starters, ...rot.bench]).toContain(id)
      }
    }
  })

  it('records a game, writes lastGame, and moves trust with form', () => {
    const l = fresh()
    const before = trustOf(l)
    recordTrustGame(l, line(l, 18, 12), { id: 'g1' })
    const c = l.career!
    expect(c.trust!.recent.length).toBe(1)
    expect(c.trust!.recentMin).toEqual([18])
    expect(c.lastGame).toMatchObject({ gameId: 'g1', min: 18, pts: 12, average: null, role: 'rotation' })
    expect(c.lastGame!.trustDelta).toBeCloseTo(c.trust!.score - before, 1)
    for (let i = 0; i < 3; i++) recordTrustGame(l, line(l, 18, 8), { id: `g${i + 2}` })
    recordTrustGame(l, line(l, 25, 30), { id: 'hot' })
    expect(c.lastGame!.trustDelta).toBeGreaterThan(0)
    expect(JSON.parse(JSON.stringify(c.trust))).toEqual(c.trust)
  })

  it('a rookie top-5 pick starts right away when the incumbent at his spot is no better, with a leash and no rookie guard', () => {
    const l = fresh()
    const p = l.players[l.career!.playerId]
    p.draft = { season: l.season, round: 1, pick: 3, teamId: p.teamId! }
    const mates = roster(l).filter((q) => q.id !== p.id && q.pos === p.pos)
    // Make every teammate at his spot clearly worse than him: he walks in as the starter.
    for (const q of mates) { q.ratings = { ...p.ratings }; for (const k of Object.keys(q.ratings) as (keyof typeof q.ratings)[]) q.ratings[k] = Math.max(25, p.ratings[k] - 15) }
    const t = ensureTrust(l)!
    expect(t.score).toBe(TRUST.startStarter)
    expect(t.leash).toBe(TRUST.leashStarter)
    expect(roleOf(l)).toBe('starter')
    expect(careerCoachRotation(l, roster(l)).starters).toContain(p.id)
    expect(nextRoleNeeds(l).reasons.join(' ')).not.toMatch(/Rookie: coach/)
    // The leash keeps him there through ordinary games.
    for (let i = 0; i < 20; i++) recordTrustGame(l, line(l, 30, 12), { id: `g${i}` })
    expect(roleOf(l)).toBe('starter')
  })

  it('a top-5 pick behind a clearly better incumbent comes off the bench as a sixth man', () => {
    const l = fresh()
    const p = l.players[l.career!.playerId]
    p.draft = { season: l.season, round: 1, pick: 2, teamId: p.teamId! }
    const inc = roster(l).find((q) => q.id !== p.id)!
    inc.pos = p.pos
    for (const k of Object.keys(inc.ratings) as (keyof typeof inc.ratings)[]) inc.ratings[k] = 95
    const t = ensureTrust(l)!
    expect(t.score).toBe(TRUST.startTop5)
    expect(roleOf(l)).toBe('sixthMan')
  })

  it('outplaying the man ahead of him (impact per 36) lifts the rookie guard and promotes him fast', () => {
    const l = fresh()
    const p = l.players[l.career!.playerId]
    const t = ensureTrust(l)!
    t.score = 52; t.role = 'sixthMan'; t.sinceGames = 10
    const rival = baselineOf(l)!.ahead[0]
    expect(rival).toBeDefined()
    const box = (id: string, min: number, pts: number): BoxLine => ({ ...line(l, min, pts), playerId: id, teamId: p.teamId! })
    // Fake ten played games: he scores 20 in 22 minutes, the starter 8 in 32.
    for (let i = 0; i < 10; i++) {
      l.games.push({ id: `push${i}`, season: l.season, day: i + 1, homeId: p.teamId!, awayId: p.teamId!, playoff: null,
        result: { homeScore: 100, awayScore: 90, quarters: { home: [], away: [] }, ot: 0, box: [box(p.id, 22, 20), box(rival.id, 32, 8)], potg: p.id } })
    }
    const n = nextRoleNeeds(l)
    expect(n.reasons.join(' ')).toMatch(/Outplaying/)
    expect(n.reasons.join(' ')).not.toMatch(/Rookie: coach/)
    for (let i = 0; i < 12 && roleOf(l) !== 'starter'; i++) recordTrustGame(l, line(l, 22, 20), { id: `p${i}` })
    expect(roleOf(l)).toBe('starter')
  })

  it('explains the next role in plain English', () => {
    const l = fresh()
    const n = nextRoleNeeds(l)
    expect(n.next).toBe('sixthMan')
    expect(n.reasons.join(' ')).toMatch(/Rookie/)
    expect(trustMinutes(l, careerCoachRotation(l, roster(l)))).toBeDefined()
  })
})
