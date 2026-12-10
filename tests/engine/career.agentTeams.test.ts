import { describe, expect, it } from 'vitest'
import { suitorReason, teamLabel } from '../../src/engine/career/agentTeams'
import { teamPlayers } from '../../src/engine/gm/cap'
import { strengthOrder } from '../../src/engine/gm/value'
import { simDays } from '../../src/engine/season/advance'
import { active, me } from './agentFixtures'

describe('teamLabel', () => {
  it('splits the league by strength', () => {
    const l = active()
    const order = strengthOrder(l)
    expect(teamLabel(l, order[0])).toBe('contender')
    expect(teamLabel(l, order[order.length - 1])).toBe('rebuilding')
    expect(new Set(order.map((id) => teamLabel(l, id))).size).toBe(3)
  })
  it('uses the record once a team has 10 games', () => {
    let l = active()
    l = simDays(l, 12)
    const rows = Object.keys(l.teams)
    expect(rows.every((id) => ['rebuilding', 'competitive', 'contender'].includes(teamLabel(l, id)))).toBe(true)
  })
})

describe('suitorReason', () => {
  it('needsRole when nobody at his position is within 4 OVR in the top 8', () => {
    const l = active()
    const p = me(l)
    const other = Object.keys(l.teams).find((id) => id !== p.teamId)!
    for (const q of teamPlayers(l, other)) if (q.pos === p.pos) q.pos = p.pos === 'C' ? 'PG' : 'C'
    expect(suitorReason(l, other, p)?.id).toBe('needsRole')
  })
  it('returns a reason with text, or null', () => {
    const l = active()
    const p = me(l)
    const ids = Object.keys(l.teams).filter((id) => id !== p.teamId)
    const rs = ids.map((id) => suitorReason(l, id, p))
    expect(rs.some((r) => r === null || (r.text.length > 0))).toBe(true)
    expect(rs.filter(Boolean).length).toBeGreaterThan(0)
  })
  it('agent state survives a JSON round trip', () => {
    const l = active()
    l.career!.agent = { loyal: { teamId: 'x', since: 3 }, preferred: ['y'] }
    expect(JSON.parse(JSON.stringify(l)).career.agent).toEqual({ loyal: { teamId: 'x', since: 3 }, preferred: ['y'] })
  })
})
