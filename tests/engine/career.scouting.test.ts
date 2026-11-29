import { describe, expect, it } from 'vitest'
import { BUILD_TEMPLATES } from '../../src/engine/career/build'
import { ovrOf } from '../../src/engine/career/careerOvr'
import { createCareerLeague } from '../../src/engine/career/create'
import { answerDraftPrompt, pickPrompts, resolveCareerDraft } from '../../src/engine/career/draftNight'
import { ensureTrust } from '../../src/engine/career/trust'
import { scoutedPot } from '../../src/engine/career/scouting'
import { GAMES_PER_SEASON } from '../../src/engine/constants'
import { playerValue } from '../../src/engine/gm/value'
import { Rng } from '../../src/engine/rng'
import type { League } from '../../src/engine/types'

const t = BUILD_TEMPLATES[0]
function active(): League {
  const l = createCareerLeague({ seed: 14, name: 'C', build: { max: t.max, pos: t.pos, first: 'A', last: 'B', heightIn: 76 } })
  pickPrompts(l).forEach((p, i) => answerDraftPrompt(l, p.id, i % p.choices.length))
  resolveCareerDraft(l, new Rng(l.rng))
  return l
}
const me = (l: League) => l.players[l.career!.playerId]
const bump = (l: League, n: number) => { const p = me(l); p.ratings = Object.fromEntries(Object.entries(p.ratings).map(([k, v]) => [k, Math.min(99, (v as number) + n)])) as unknown as typeof p.ratings }

describe('scouted potential (what GMs see of the MyCareer player)', () => {
  it('a fresh rookie is projected well short of his displayed 99', () => {
    const l = active()
    expect(me(l).pot).toBe(99)
    const s = scoutedPot(l, me(l))
    expect(s).toBeLessThan(95)
    expect(s).toBeGreaterThan(ovrOf(me(l)))
  })

  it('fast growth raises the projection, slow growth lowers it', () => {
    const fast = active(), slow = active()
    ensureTrust(fast)!.games = GAMES_PER_SEASON * 2
    ensureTrust(slow)!.games = GAMES_PER_SEASON * 2
    me(fast).age = me(slow).age = 21
    bump(fast, 6) // ~+12 OVR in two seasons
    expect(scoutedPot(fast, me(fast))).toBeGreaterThan(scoutedPot(slow, me(slow)) + 8)
    expect(scoutedPot(slow, me(slow))).toBeGreaterThanOrEqual(ovrOf(me(slow)))
  })

  it('hot recent form nudges it up, cold form down', () => {
    const hot = active(), cold = active()
    ensureTrust(hot)!.recent = Array(10).fill(22)
    ensureTrust(cold)!.recent = Array(10).fill(0)
    expect(scoutedPot(hot, me(hot))).toBeGreaterThan(scoutedPot(cold, me(cold)))
  })

  it('normal players keep their POT, and trade value uses the scouted number', () => {
    const l = active()
    const other = Object.values(l.players).find((q) => q.teamId && !q.careerBuild)!
    expect(scoutedPot(l, other)).toBe(other.pot)
    const p = me(l)
    const v = playerValue(l, p, 'rebuild')
    const shown = structuredClone(l)
    shown.career = null // without the career seam his 99 would count at face value
    expect(v).toBeLessThan(playerValue(shown, shown.players[p.id], 'rebuild'))
  })
})
