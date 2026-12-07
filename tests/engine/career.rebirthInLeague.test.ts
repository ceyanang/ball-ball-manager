import { beforeAll, describe, expect, it } from 'vitest'
import { careerOvr } from '../../src/engine/career/careerOvr'
import { finishedCareerPeak, karmaStartOvr, rebirthAllowed, rebirthInLeague } from '../../src/engine/career/rebirth'
import { advanceOffseason } from '../../src/engine/gm/offseason'
import { Rng } from '../../src/engine/rng'
import type { League } from '../../src/engine/types'
import { NEW_BUILD, retiredCareer } from './rebirthFixture'

describe('rebirth in the same league', () => {
  let off: League
  beforeAll(() => { off = retiredCareer() })

  it('is refused mid-season', () => {
    const mid = retiredCareer(11, false)
    expect(mid.phase).not.toBe('offseason')
    expect(rebirthAllowed(mid)).toBe(false)
    expect(() => rebirthInLeague(mid, NEW_BUILD)).toThrow()
  })

  it('in the pre-draft offseason, archives the old career and adds a draft-night rookie to the same league', () => {
    const l = structuredClone(off)
    expect(l.phase).toBe('offseason')
    expect(l.offseason!.step).toBe('awards')
    expect(rebirthAllowed(l)).toBe(true)
    const oldId = l.career!.playerId
    const title = l.career!.ending!.title
    const peak = finishedCareerPeak(l)!
    const teams = Object.keys(l.teams)
    const p = rebirthInLeague(l, NEW_BUILD)
    expect(l.players[oldId].retired).toBe(true)
    expect(l.pastCareers).toHaveLength(1)
    expect(l.pastCareers[0].playerId).toBe(oldId)
    expect(l.pastCareers[0].ending!.title).toBe(title)
    expect(l.career!.playerId).toBe(p.id)
    expect(l.career!.status).toBe('draftNight')
    expect(p.id).not.toBe(oldId)
    expect(careerOvr(p)).toBe(karmaStartOvr(peak))
    expect(p.teamId).toBeNull()
    expect(p.age).toBe(19)
    expect(l.draft!.prospects).not.toContain(p.id)
    expect(Object.keys(l.teams)).toEqual(teams)
    expect(l.seed).toBe(off.seed)
    expect(rebirthAllowed(l)).toBe(false)
  })

  it('closes once the draft has started', () => {
    const l = structuredClone(off)
    const rng = new Rng(l.rng)
    while (l.offseason!.step !== 'draft') advanceOffseason(l, rng)
    expect(rebirthAllowed(l)).toBe(false)
    expect(() => rebirthInLeague(l, NEW_BUILD)).toThrow()
  })
})
