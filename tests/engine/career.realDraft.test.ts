import { beforeAll, describe, expect, it } from 'vitest'
import { answerDraftPrompt, pickPrompts, resolveCareerDraft } from '../../src/engine/career/draftNight'
import { careerAdvanceOffseason } from '../../src/engine/career/offseason'
import { advanceOffseason } from '../../src/engine/gm/offseason'
import { rebirthInLeague } from '../../src/engine/career/rebirth'
import { ROSTER_MAX } from '../../src/engine/constants'
import { Rng } from '../../src/engine/rng'
import type { League } from '../../src/engine/types'
import { NEW_BUILD, retiredCareer } from './rebirthFixture'

describe('reborn rookie in the real draft', () => {
  let reborn: League
  beforeAll(() => {
    reborn = retiredCareer(23)
    rebirthInLeague(reborn, NEW_BUILD)
  })

  it('the offseason driver waits for draft night instead of drafting without him', () => {
    const r = careerAdvanceOffseason(reborn)
    expect(r.status).toBe('paused')
    expect(r.league.draft!.order.every((s) => !s.playerId)).toBe(true)
  })

  it('he is picked at a real slot by its owner; the rest of the draft plays out around him', () => {
    const l = structuredClone(reborn)
    pickPrompts(l).forEach((p) => answerDraftPrompt(l, p.id, 0))
    const { slot, teamId } = resolveCareerDraft(l, new Rng(l.rng))
    const me = l.players[l.career!.playerId]
    const order = l.draft!.order
    const mine = order.find((s) => s.pick === slot)!
    expect(l.offseason!.step).toBe('draft')
    expect(mine.playerId).toBe(me.id)
    expect(mine.teamId).toBe(teamId)
    expect(me.teamId).toBe(teamId)
    expect(order.filter((s) => s.pick < slot).every((s) => s.playerId)).toBe(true)
    expect(order.filter((s) => s.pick > slot).every((s) => !s.playerId)).toBe(true)
    expect(me.contract).not.toBeNull()
    expect(l.draftRights[me.id]).toBeUndefined()
    expect(l.userTeamId).toBe(teamId)
    expect(l.career!.status).toBe('active')
    expect(Object.values(l.players).filter((p) => p.teamId === teamId).length).toBeLessThanOrEqual(ROSTER_MAX)

    const done = careerAdvanceOffseason(l)
    expect(done.status).toBe('newSeason')
    const ids = done.league.draft ? done.league.draft.order.map((s) => s.playerId) : order.map((s) => s.playerId)
    const after = done.league.players[me.id]
    expect(after.teamId).toBe(teamId)
    expect(after.draft).toMatchObject({ pick: slot, teamId })
    if (done.league.draft) {
      expect(ids.every(Boolean)).toBe(true)
      expect(new Set(ids).size).toBe(ids.length)
    }
  })
  it('after the draft step every slot holds exactly one distinct player, his included', () => {
    const l = structuredClone(reborn)
    pickPrompts(l).forEach((p) => answerDraftPrompt(l, p.id, 0))
    const { slot } = resolveCareerDraft(l, new Rng(l.rng))
    advanceOffseason(l, new Rng(l.rng))
    expect(l.offseason!.step).toBe('resign')
    const ids = l.draft!.order.map((s) => s.playerId)
    expect(ids.every(Boolean)).toBe(true)
    expect(new Set(ids).size).toBe(ids.length)
    expect(l.draft!.order.find((s) => s.pick === slot)!.playerId).toBe(l.career!.playerId)
  })

  it('a full roster at his slot releases its worst player and signs him', () => {
    const probe = structuredClone(reborn)
    pickPrompts(probe).forEach((p) => answerDraftPrompt(probe, p.id, 0))
    const { teamId } = resolveCareerDraft(probe, new Rng(probe.rng))
    const l = structuredClone(reborn)
    const free = Object.values(l.players).filter((p) => !p.teamId && !p.retired && p.id !== l.career!.playerId && !l.draft!.prospects.includes(p.id))
    while (Object.values(l.players).filter((p) => p.teamId === teamId).length < ROSTER_MAX) {
      const f = free.pop()!
      f.teamId = teamId
      f.contract = { salary: 1, expires: l.season + 1 }
    }
    pickPrompts(l).forEach((p) => answerDraftPrompt(l, p.id, 0))
    const r = resolveCareerDraft(l, new Rng(l.rng))
    expect(r.teamId).toBe(teamId)
    expect(l.players[l.career!.playerId].teamId).toBe(teamId)
    expect(Object.values(l.players).filter((p) => p.teamId === teamId).length).toBe(ROSTER_MAX)
  })

  it('his OVR history starts at his rookie season, and he never wears a number his team retired', () => {
    const l = structuredClone(reborn)
    const me = l.players[l.career!.playerId]
    expect(me.ratingHistory).toEqual([{ season: l.season + 1, ovr: me.ratingHistory[0].ovr }])
    for (const id of Object.keys(l.teams)) l.retiredJerseys.push({ teamId: id, number: me.jersey, playerId: 'ghost', season: l.season, seasons: 1, titles: 0, score: 0, door: 'loyal' })
    pickPrompts(l).forEach((p) => answerDraftPrompt(l, p.id, 0))
    const before = me.jersey
    resolveCareerDraft(l, new Rng(l.rng))
    expect(l.players[me.id].jersey).not.toBe(before)
  })
})
