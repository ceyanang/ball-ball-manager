import { describe, expect, it } from 'vitest'
import { roleLine, spChips, trustArrow, versusAverage } from '../src/ui/screens/career/careerUi'

describe('career UI helpers', () => {
  it('lists SP chips only for bonuses earned', () => {
    expect(spChips({ base: 2, minutes: 0, perf: 0, moments: 0 })).toEqual(['+2 played'])
    expect(spChips({ base: 2, minutes: 2, perf: 1, moments: 1 })).toEqual(['+2 played', '+2 big minutes', '+1 beat your average', '+1 big moments'])
    expect(spChips({ base: 2, minutes: 1, perf: 0, moments: 0 })[1]).toBe('+1 solid minutes')
  })
  it('formats trust arrows', () => {
    expect(trustArrow(2)).toBe('▲2')
    expect(trustArrow(-1.46)).toBe('▼1.5')
    expect(trustArrow(0.02)).toBe('–')
  })
  it('builds the role line', () => {
    expect(roleLine('rotation', 16.6, 2)).toBe('🔄 Rotation player · 17 min · trust ▲2')
  })
  it('compares with the average', () => {
    expect(versusAverage(14, null).tone).toBe('flat')
    expect(versusAverage(14, 10)).toEqual({ label: '+4.0 vs your 10.0 average', tone: 'up' })
    expect(versusAverage(8, 10).tone).toBe('down')
    expect(versusAverage(10.2, 10).tone).toBe('flat')
  })
})
