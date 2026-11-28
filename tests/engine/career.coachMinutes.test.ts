import { describe, expect, it } from 'vitest'
import { BUILD_TEMPLATES } from '../../src/engine/career/build'
import { createCareerLeague } from '../../src/engine/career/create'
import { answerDraftPrompt, pickPrompts, resolveCareerDraft } from '../../src/engine/career/draftNight'
import { ovrOf } from '../../src/engine/career/careerOvr'
import { Rng } from '../../src/engine/rng'
import { coachRotation } from '../../src/engine/sim/rotation'

describe('coach always dresses the MyCareer player', () => {
  it('dresses him, and only starts him when the trust role says so', () => {
    const t = BUILD_TEMPLATES[0]
    const l = createCareerLeague({ seed: 12, name: 'P', build: { max: t.max, pos: t.pos, first: 'A', last: 'B', heightIn: 76 } })
    pickPrompts(l).forEach((p, i) => answerDraftPrompt(l, p.id, i % p.choices.length))
    resolveCareerDraft(l, new Rng(l.rng))
    const me = l.players[l.career!.playerId]
    const roster = Object.values(l.players).filter((p) => p.teamId === me.teamId)
    const bench = coachRotation(roster, { followedId: me.id, starts: false })
    expect(bench.starters).not.toContain(me.id)
    expect(bench.bench).toContain(me.id)
    const starts = coachRotation(roster, { followedId: me.id, starts: true })
    expect(starts.starters).toContain(me.id)
    expect(ovrOf(me)).toBeGreaterThan(0)
  })
})
