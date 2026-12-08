import { describe, expect, it } from 'vitest'
import { BUILD_TEMPLATES } from '../../src/engine/career/build'
import { createCareerLeague } from '../../src/engine/career/create'
import { canRenameCareer, renameCareerPlayer } from '../../src/engine/career/rename'

const t = BUILD_TEMPLATES[0]
const make = () => createCareerLeague({ seed: 5, name: 'Me', build: { max: t.max, pos: t.pos, first: 'Jay', last: 'Hoops', heightIn: 76 } })

describe('MyCareer rename', () => {
  it('renames him once, then refuses', () => {
    const l = make()
    expect(canRenameCareer(l)).toBe(true)
    renameCareerPlayer(l, '  Big ', ' Shot  Man ')
    const p = l.players[l.career!.playerId]
    expect(`${p.firstName}|${p.lastName}`).toBe('Big|Shot Man')
    expect(canRenameCareer(l)).toBe(false)
    expect(() => renameCareerPlayer(l, 'A', 'B')).toThrow(/already/)
  })
  it('refuses empty names and the same name without using the change', () => {
    const l = make()
    expect(() => renameCareerPlayer(l, '', 'X')).toThrow()
    expect(() => renameCareerPlayer(l, 'Jay', 'Hoops')).toThrow()
    expect(canRenameCareer(l)).toBe(true)
  })
  it('stays JSON-serializable', () => {
    const l = make()
    renameCareerPlayer(l, 'A', 'B')
    expect(JSON.parse(JSON.stringify(l)).career.renamed).toBe(true)
  })
})
