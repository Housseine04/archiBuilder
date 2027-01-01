import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createResting } from '../src/app/parts/resting'

const REST = 300

describe('colours passed in a picker', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  test('only the one where the hand rests is told', () => {
    const told: string[] = []
    const colours = createResting<string>(REST)
    for (const colour of ['#aa0000', '#aa1100', '#aa2200']) {
      colours.pass(colour, (one) => told.push(one))
      vi.advanceTimersByTime(REST - 1)
    }
    expect(told).toEqual([])
    expect(colours.isWaiting).toBe(true)
    vi.advanceTimersByTime(1)
    expect(told).toEqual(['#aa2200'])
    expect(colours.isWaiting).toBe(false)
  })

  test('a colour after a rest is told too', () => {
    const told: string[] = []
    const colours = createResting<string>(REST)
    colours.pass('#aa0000', (one) => told.push(one))
    vi.advanceTimersByTime(REST)
    colours.pass('#00aa00', (one) => told.push(one))
    vi.advanceTimersByTime(REST)
    expect(told).toEqual(['#aa0000', '#00aa00'])
  })

  test('leaving the field tells at once, and only once', () => {
    const told: string[] = []
    const colours = createResting<string>(REST)
    colours.pass('#aa0000', (one) => told.push(one))
    colours.settle()
    expect(told).toEqual(['#aa0000'])
    colours.settle()
    vi.advanceTimersByTime(REST * 2)
    expect(told).toEqual(['#aa0000'])
  })

  test('a colour goes to who wanted it when it was chosen, even if the field shows something else since', () => {
    const first: string[] = []
    const second: string[] = []
    const colours = createResting<string>(REST)
    colours.pass('#aa0000', (one) => first.push(one))
    colours.pass('#aa1100', (one) => first.push(one))
    // From here the field belongs to another piece of furniture.
    vi.advanceTimersByTime(REST)
    expect(first).toEqual(['#aa1100'])
    colours.pass('#0000aa', (one) => second.push(one))
    vi.advanceTimersByTime(REST)
    expect(first).toEqual(['#aa1100'])
    expect(second).toEqual(['#0000aa'])
  })

  test('the field hears of each colour that was told, after it was told', () => {
    const order: string[] = []
    const colours = createResting<string>(REST, () => order.push('heard'))
    colours.pass('#aa0000', (one) => order.push(one))
    expect(order).toEqual([])
    vi.advanceTimersByTime(REST)
    expect(order).toEqual(['#aa0000', 'heard'])
  })
})
