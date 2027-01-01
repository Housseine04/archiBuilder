import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { deliver, fileOf } from '../src/app/export/deliver'

/** When each file was handed to the browser of a laptop, in milliseconds. */
const given: Array<{ name: string; at: number }> = []

beforeEach(() => {
  given.length = 0
  vi.useFakeTimers({ now: 0 })
  vi.stubGlobal('navigator', { maxTouchPoints: 0 })
  vi.stubGlobal('document', { createElement: () => ({ download: '', href: '', click() { given.push({ name: this.download, at: Date.now() }) } }) })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

test('the whole villa in pictures: every file arrives, never more than ten in one second', async () => {
  // The PDF, 3 views, 9 drawings and 6 croquis.
  const files = ['pdf', ...Array(18).fill('png')].map((kind: 'pdf' | 'png', i) => fileOf('Maison', `Feuille ${i}`, kind, ''))
  const done = deliver(files)
  await vi.runAllTimersAsync()
  expect(await done).toBe('done')
  expect(given.map(({ name }) => name)).toEqual(files.map(({ name }) => name))
  for (const { at } of given) expect(given.filter((one) => one.at >= at && one.at < at + 1000).length).toBeLessThan(10)
})

test('one file is there at once', async () => {
  await deliver([fileOf('Maison', 'Plan RDC', 'pdf', '')])
  expect(given).toEqual([{ name: 'Maison - Plan RDC.pdf', at: 0 }])
})
