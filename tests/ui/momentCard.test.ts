import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { MomentCard } from '../../src/ui/screens/career/Moment'
import type { MomentPrompt } from '../../src/engine/sim/moments'

const prompt: MomentPrompt = {
  index: 0, period: 2, clock: 301, score: { home: 40, away: 38 }, clutch: false, rival: false,
  situation: { id: 'keyTop', name: 'Top of the key', scene: 'You have the ball up top.' },
  options: [
    { answer: { kind: 'shoot', zone: 'three' }, label: 'Take the three', look: 'green', group: 'shot' },
    { answer: { kind: 'drive' }, label: 'Slash to the rim', look: 'red', group: 'move' },
    { answer: { kind: 'pass', to: 'p1' }, label: 'Pass to Smith', look: 'yellow', group: 'pass', target: 'p1', coverage: 'Wide open', risk: 'green' },
  ],
}

describe('MomentCard', () => {
  it('shows the scene, the shot and slash buttons and a Pass menu button (teammates stay hidden until opened)', () => {
    const html = renderToStaticMarkup(createElement(MomentCard, { moment: prompt, busy: false, onAnswer: () => {} }))
    expect(html).toContain('Top of the key')
    expect(html).toContain('You have the ball up top.')
    expect(html).toContain('Take the three')
    expect(html).toContain('Slash to the rim')
    expect(html).toContain('Pass ▸')
    expect(html).not.toContain('Smith')
  })
})
