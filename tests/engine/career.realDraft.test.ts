import { beforeAll, describe, expect, it } from 'vitest'
import { answerDraftPrompt, pickPrompts, resolveCareerDraft } from '../../src/engine/career/draftNight'
import { careerAdvanceOffseason } from '../../src/engine/career/offseason'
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
})
