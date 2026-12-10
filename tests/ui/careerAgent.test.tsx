import 'fake-indexeddb/auto'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { active } from '../engine/agentFixtures'

vi.mock('../../src/worker/client', () => ({ runSim: vi.fn(), runWatch: vi.fn(), setWorkerSaveErrorHandler: vi.fn() }))

const { ContractChoiceView } = await import('../../src/ui/screens/career/ContractChoice')

describe('ContractChoice labels', () => {
  it('shows the team label and the reason', () => {
    const l = active()
    l.career!.offers = [{ teamId: Object.keys(l.teams)[3], salary: 2000, years: 2, note: 'Offer · starter minutes', label: 'contender', reason: 'needsRole', reasonText: 'Needs your spot filled.' }]
    const html = renderToStaticMarkup(<MemoryRouter><ContractChoiceView league={l} choose={() => {}} busy={false} /></MemoryRouter>)
    expect(html).toContain('Contender')
    expect(html).toContain('Needs your spot filled.')
  })
})
