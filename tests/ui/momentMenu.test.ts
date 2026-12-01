import { describe, expect, it } from 'vitest'
import { passLabel, splitOptions } from '../../src/ui/screens/career/momentMenu'
import type { MomentOption } from '../../src/engine/sim/moments'

const shot = (label: string): MomentOption => ({ answer: { kind: 'shoot', zone: 'three' }, label, look: 'green', group: 'shot' })
const pass = (to: string, label: string): MomentOption => ({ answer: { kind: 'pass', to }, label, look: 'yellow', group: 'pass', target: to, coverage: 'Guarded', risk: 'red' })

describe('momentMenu', () => {
  it('splitOptions keeps non-pass options in order and moves passes to the sub-menu', () => {
    const { main, passes } = splitOptions([shot('A'), pass('p1', 'Pass to X'), { ...shot('B'), group: 'move' }, pass('p2', 'Pass to Y')])
    expect(main.map((o) => o.label)).toEqual(['A', 'B'])
    expect(passes.map((o) => o.target)).toEqual(['p1', 'p2'])
  })
  it('passLabel shows the teammate and how well he is covered', () => {
    expect(passLabel(pass('p1', 'Pass to Smith'))).toBe('Smith — Guarded')
  })
})
