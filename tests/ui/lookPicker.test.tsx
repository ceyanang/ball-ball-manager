// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import { FACE_VARIANTS, generateFace } from '../../src/engine/face/face'
import { LOOK_PARTS, faceLook, type FaceLook } from '../../src/engine/face/look'
import { LookPicker } from '../../src/ui/screens/career/LookPicker'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const base = faceLook(generateFace(40))

function mount(onChange: (l: FaceLook) => void) {
  const el = document.createElement('div'); document.body.appendChild(el)
  const root = createRoot(el)
  act(() => root.render(<LookPicker look={base} onChange={onChange} heritage="asian" seed={5} />))
  return el
}
const click = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })) })

describe('LookPicker', () => {
  it('has a chip per part and one option per variant of the selected part', () => {
    const el = mount(() => {})
    expect(el.querySelectorAll('[aria-label="Face part"] button')).toHaveLength(LOOK_PARTS.length)
    expect(el.querySelectorAll('[role="radiogroup"] button')).toHaveLength(FACE_VARIANTS.hair)
  })
  it('picking an option changes just that part', () => {
    const fn = vi.fn()
    const el = mount(fn)
    click(el.querySelector('[aria-label="Hair 6"]')!)
    expect(fn).toHaveBeenLastCalledWith({ ...base, hair: 5 })
  })
  it('switching part swaps the grid; randomize this part touches only it', () => {
    const fn = vi.fn()
    const el = mount(fn)
    click([...el.querySelectorAll('[role="tab"]')].find((b) => b.textContent === 'Nose')!)
    expect(el.querySelectorAll('[role="radiogroup"] button')).toHaveLength(FACE_VARIANTS.nose)
    click([...el.querySelectorAll('button')].find((b) => b.textContent?.startsWith('Randomize nose'))!)
    const out = fn.mock.calls.at(-1)![0] as FaceLook
    for (const k of LOOK_PARTS) if (k !== 'nose') expect(out[k]).toBe(base[k])
  })
  it('randomize all gives a valid look', () => {
    const fn = vi.fn()
    const el = mount(fn)
    click([...el.querySelectorAll('button')].find((b) => b.textContent === 'Randomize all')!)
    const out = fn.mock.calls.at(-1)![0] as FaceLook
    for (const k of LOOK_PARTS) expect(out[k]).toBeLessThan(FACE_VARIANTS[k])
  })
})
