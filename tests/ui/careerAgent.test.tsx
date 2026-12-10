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

const { AgentView } = await import('../../src/ui/screens/career/Agent')
const { AgentOffersView } = await import('../../src/ui/screens/career/AgentOffers')
const { agentOf, declareLoyal, refreshScouting } = await import('../../src/engine/career/agent')
const { me } = await import('../engine/agentFixtures')

const noop = () => {}
const html = (l: ReturnType<typeof active>, run: (op: unknown) => void = noop) =>
  renderToStaticMarkup(<MemoryRouter><AgentView league={l} busy={false} run={run as never} /></MemoryRouter>)

describe('Agent screen', () => {
  it('shows the situation, loyalty and request buttons, and a scouting row with label and reason', () => {
    const l = active()
    refreshScouting(l)
    const out = html(l)
    expect(out).toContain('Declare loyalty')
    expect(out).toContain('Request trade')
    expect(out).toContain('Scouting report')
    const first = agentOf(l).scouting![0]
    expect(out).toContain(first.reasonText)
    expect(out).toMatch(/Rebuilding|Competitive|Contender/)
  })
  it('spells out what a request costs and shows the cooldown reason when it is closed', () => {
    const l = active()
    expect(html(l)).toMatch(/trust/i)
    agentOf(l).cooldownUntil = l.day + 10
    const out = html(l)
    expect(out).toContain('needs a break')
    expect(out).toMatch(/<button[^>]*disabled[^>]*>Request trade/)
  })
  it('shows loyalty with a retract button once he is loyal', () => {
    const l = active()
    declareLoyal(l)
    const out = html(l)
    expect(out).toContain('Loyal to')
    expect(out).toContain('Retract')
    expect(out).not.toContain('Declare loyalty')
  })
  it('lists teammates he can ask to move, with an odds word', () => {
    const l = active()
    const out = html(l)
    expect(out).toContain('Ask the front office to move a teammate')
    expect(out).toMatch(/Likely|Possible|Unlikely/)
    expect(out).not.toContain(`value="${me(l).id}"`)
  })
})

/** Finds every element of `type` in a rendered element tree. */
function findAll(node: unknown, type: string, out: { props: Record<string, unknown> }[] = []): { props: Record<string, unknown> }[] {
  if (!node || typeof node !== 'object') return out
  const n = node as { type?: unknown; props?: { children?: unknown } & Record<string, unknown> }
  if (Array.isArray(node)) { node.forEach((c) => findAll(c, type, out)); return out }
  if (n.type === type) out.push(n as { props: Record<string, unknown> })
  if (n.props?.children !== undefined) findAll(n.props.children, type, out)
  return out
}

describe('Agent trade offers pop-up', () => {
  it('renders nothing without offers', () => {
    expect(AgentOffersView({ league: active(), busy: false, pick: noop, decline: noop })).toBeNull()
  })
  it('Accept picks that offer and Decline declines all', () => {
    const l = active()
    const to = Object.keys(l.teams).find((id) => id !== me(l).teamId)!
    agentOf(l).tradeOffers = [{ toTeamId: to, back: [], text: 'A' }, { toTeamId: to, back: [], text: 'B' }]
    const picked: number[] = []
    let declined = 0
    const el = AgentOffersView({ league: l, busy: false, pick: (i: number) => picked.push(i), decline: () => { declined++ } })
    const buttons = findAll(el, 'button')
    const accept = buttons.filter((b) => String(b.props.children).includes('Accept'))
    expect(accept.length).toBe(2)
    ;(accept[1].props.onClick as () => void)()
    expect(picked).toEqual([1])
    ;(buttons.find((b) => String(b.props.children).includes('Decline'))!.props.onClick as () => void)()
    expect(declined).toBe(1)
    const out = renderToStaticMarkup(<MemoryRouter>{el}</MemoryRouter>)
    expect(out).toContain('A')
  })
})
