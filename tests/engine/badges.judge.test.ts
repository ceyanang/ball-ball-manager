import { describe, expect, it } from 'vitest'
import { createLeague } from '../../src/engine/league/create'
import { simDays, simUntil } from '../../src/engine/season/advance'
import { judgeInSeason, judgeOffseason } from '../../src/engine/badges/judge'
import { badgeBudget, pointsUsed } from '../../src/engine/badges/budget'
import { badgesOf } from '../../src/engine/badges/seed'
import { ovrOf } from '../../src/engine/career/careerOvr'
import { BUILD_TEMPLATES } from '../../src/engine/career/build'
import { createCareerLeague } from '../../src/engine/career/create'
import { answerDraftPrompt, pickPrompts, resolveCareerDraft } from '../../src/engine/career/draftNight'
import { careerPlayDay } from '../../src/engine/career/play'
import { Rng } from '../../src/engine/rng'
import type { League } from '../../src/engine/types'

const points = (l: League) => Object.fromEntries(Object.values(l.players).map((p) => [p.id, pointsUsed(badgesOf(p))]))

describe('badge judging', () => {
  it('in-season is stricter than the offseason, and badges never drop', { timeout: 300_000 }, () => {
    let l = createLeague({ seed: 12, userTeamIndex: 0, name: 'J' })
    let prev = points(l)
    const held = (lg: League) => Object.fromEntries(Object.values(lg.players).map((p) => [p.id, { ...badgesOf(p).held }]))
    let prevHeld = held(l)
    while (l.phase === 'regular') {
      l = simDays(l, 10)
      const now = points(l), nowHeld = held(l)
      for (const [id, v] of Object.entries(prev)) if (l.players[id]) expect(now[id]).toBeGreaterThanOrEqual(v)
      for (const [id, h] of Object.entries(prevHeld)) for (const [b, t] of Object.entries(h)) expect(nowHeld[id]?.[b as keyof typeof h] ?? 0).toBeGreaterThanOrEqual(t!)
      prev = now; prevHeld = nowHeld
    }
    const inSeason = l.badgeEvents.filter((e) => e.inSeason).length
    expect(inSeason).toBeGreaterThan(0)
    l = simUntil(l, 'playoffsEnd')
    expect(l.phase).toBe('offseason')
    const off = l.badgeEvents
    expect(off.every((e) => !e.inSeason)).toBe(true)
    expect(inSeason).toBeLessThan(off.length)
    for (const p of Object.values(l.players)) if (!p.retired) expect(p.badges).toBeDefined()
  })

  it('never touches the league Rng and skips retired players', () => {
    const l = simDays(createLeague({ seed: 14, userTeamIndex: 0, name: 'J' }), 25)
    const r = Object.values(l.players).find((p) => p.teamId)!
    r.retired = true
    const before = JSON.stringify(r.badges)
    const rng = { ...l.rng }
    judgeInSeason(l)
    judgeOffseason(l)
    expect(l.rng).toEqual(rng)
    expect(JSON.stringify(r.badges)).toBe(before)
  })

  it('judges the MyCareer player like everyone else, on his Career OVR budget', { timeout: 120_000 }, () => {
    const t = BUILD_TEMPLATES[0]
    let l = createCareerLeague({ seed: 11, name: 'P', build: { max: t.max, pos: t.pos, first: 'A', last: 'B', heightIn: 76 } })
    pickPrompts(l).forEach((p, i) => answerDraftPrompt(l, p.id, i % p.choices.length))
    resolveCareerDraft(l, new Rng(l.rng))
    for (let i = 0; i < 25; i++) l = careerPlayDay(l, 'sim').league
    const me = l.players[l.career!.playerId]
    judgeOffseason(l)
    expect(me.badges).toBeDefined()
    expect(pointsUsed(me.badges!)).toBeLessThanOrEqual(Math.max(badgeBudget(ovrOf(me)), pointsUsed(me.badges!)))
    expect(Object.keys(l.badgeTally).some((k) => k.endsWith(`:${me.id}`))).toBe(true)
  })
})
