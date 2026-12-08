import { describe, expect, it } from 'vitest'
import { BUILD_TEMPLATES } from '../../src/engine/career/build'
import { createCareerLeague } from '../../src/engine/career/create'
import { answerDraftPrompt, pickPrompts, resolveCareerDraft } from '../../src/engine/career/draftNight'
import { careerAdvanceOffseason } from '../../src/engine/career/offseason'
import { teamSummer } from '../../src/engine/career/summer'
import { Rng } from '../../src/engine/rng'
import { simUntil } from '../../src/engine/season/advance'
import type { League } from '../../src/engine/types'

const t = BUILD_TEMPLATES[0]
function seasonDone(): League {
  let l = createCareerLeague({ seed: 31, name: 'S', build: { max: t.max, pos: t.pos, first: 'A', last: 'B', heightIn: 76 } })
  pickPrompts(l).forEach((p, i) => answerDraftPrompt(l, p.id, i % p.choices.length))
  resolveCareerDraft(l, new Rng(l.rng))
  const me = l.players[l.career!.playerId]
  me.contract!.expires = l.season + 3
  for (let i = 0; i < 50 && l.phase !== 'offseason'; i++) l = simUntil(l, 'playoffsEnd', { stopOnOffer: true })
  return l
}

describe('career summer recap', () => {
  it('awards first, then the summer stops before the new season with a recap of his team’s changes', { timeout: 120_000 }, () => {
    const l = seasonDone()
    expect(l.phase).toBe('offseason')
    expect(l.offseason!.step).toBe('awards')
    expect(l.career!.summer?.season).toBe(l.season)
    const season = l.season
    const r = careerAdvanceOffseason(l, { stopAtReady: true })
    expect(r.status).toBe('ready')
    const s = r.league
    expect(s.offseason!.step).toBe('ready')
    expect(s.season).toBe(season)
    const sum = teamSummer(s)!
    expect(sum).not.toBeNull()
    expect(sum.teamId).toBe(s.players[s.career!.playerId].teamId)
    const roster = new Set(Object.values(s.players).filter((p) => p.teamId === sum.teamId).map((p) => p.id))
    for (const m of sum.joined) expect(roster.has(m.playerId)).toBe(true)
    for (const m of sum.resigned) expect(roster.has(m.playerId)).toBe(true)
    for (const m of sum.left) expect(roster.has(m.playerId)).toBe(false)
    // Something always happens over a summer: a draft pick, a departure or a re-signing.
    expect(sum.left.length + sum.joined.length + sum.resigned.length).toBeGreaterThan(0)
    expect(sum.joined.every((m) => m.text.length > 0)).toBe(true)
    // Starting the season from the recap.
    const n = careerAdvanceOffseason(s)
    expect(n.status).toBe('newSeason')
    expect(n.league.season).toBe(season + 1)
    expect(teamSummer(n.league)).toBeNull()
  })
})
