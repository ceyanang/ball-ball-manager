import 'fake-indexeddb/auto'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { active, me } from '../engine/agentFixtures'

vi.mock('../../src/worker/client', () => ({ runSim: vi.fn(), runWatch: vi.fn(), setWorkerSaveErrorHandler: vi.fn() }))

const { PrimeCardView, CeilingNote } = await import('../../src/ui/screens/career/PrimeCard')
const html = (l: ReturnType<typeof active>) => renderToStaticMarkup(<PrimeCardView league={l} busy={false} enter={() => {}} />)

describe('Prime card', () => {
  it('offers the prime at 22-28 for 100 SP, disabled when short', () => {
    const l = active(); me(l).age = 24; l.career!.sp = 40
    const h = html(l)
    expect(h).toContain('Enter your prime')
    expect(h).toContain('100 SP')
    expect(h).toMatch(/<button[^>]*disabled/)
    l.career!.sp = 120
    expect(html(l)).not.toMatch(/<button[^>]*disabled/)
  })
  it('shows when it runs and when it ended; hidden before 22 when unused', () => {
    const l = active(); me(l).age = 25
    l.career!.prime = { startSeason: l.season, endSeason: l.season + 3, startAge: 25 }
    expect(html(l)).toContain(`Prime until season ${l.season + 3}`)
    l.career!.prime = { startSeason: l.season - 6, endSeason: l.season - 3, startAge: 25, ended: true }
    expect(html(l)).toContain('Prime ended')
    const y = active(); me(y).age = 20
    expect(html(y)).toBe('')
  })
  it('ceiling note shows points lost to age', () => {
    expect(renderToStaticMarkup(<CeilingNote lost={3} />)).toContain('−3 age')
    expect(renderToStaticMarkup(<CeilingNote lost={0} />)).toBe('')
  })
})

describe('Prime card fade', () => {
  it('says the prime is easing off in the two seasons after', () => {
    const l = active(); me(l).age = 27
    l.career!.prime = { startSeason: l.season - 4, endSeason: l.season - 1, startAge: 22, ended: true }
    expect(html(l)).toContain('Prime easing off')
    l.career!.prime = { startSeason: l.season - 6, endSeason: l.season - 3, startAge: 22, ended: true }
    expect(html(l)).toContain('Prime ended')
  })
})
