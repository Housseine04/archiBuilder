import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { MissingPart, needed } from '../src/app/missing'

const told = vi.fn()
let isOnline = true
beforeEach(() => {
  isOnline = true
  told.mockClear()
  vi.useFakeTimers()
  vi.stubGlobal('window', { dispatchEvent: told })
  vi.stubGlobal('document', { querySelectorAll: () => [] })
  vi.stubGlobal('navigator', { get onLine() { return isOnline } })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

test('a part that is refused for a moment comes at the next attempt', async () => {
  const load = vi.fn().mockRejectedValueOnce(new TypeError('404')).mockRejectedValueOnce(new TypeError('404')).mockResolvedValue('the part')
  const part = needed(load)
  await vi.advanceTimersByTimeAsync(6000)
  expect(await part).toBe('the part')
  expect([load.mock.calls.length, told.mock.calls.length]).toEqual([3, 2])
})

test('a part that never comes is given up after a while, and at once without a connection', async () => {
  const load = vi.fn().mockRejectedValue(new TypeError('404'))
  const part = needed(load).catch((error: unknown) => error)
  await vi.advanceTimersByTimeAsync(60_000)
  expect(await part).toBeInstanceOf(MissingPart)
  expect(load).toHaveBeenCalledTimes(6)
  isOnline = false
  await expect(needed(load)).rejects.toThrow("Une partie de l'app ne peut pas être chargée pour le moment.")
  expect(load).toHaveBeenCalledTimes(7)
})
