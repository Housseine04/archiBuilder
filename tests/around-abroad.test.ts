import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { Ask } from '../src/around/read/net'

/** As OpenStreetMap answers, with an invented street. */
const FOUND = [
  { lat: '43.6044', lon: '1.4442', display_name: '12, Rue des Essais, Capitole, Ville-Essai, 31000, France', address: { house_number: '12', road: 'Rue des Essais', city: 'Ville-Essai', postcode: '31000', country: 'France' } },
  { lat: '43.6', lon: '1.4', display_name: 'Lac des Essais, France', address: { country: 'France' } },
]

/** With a clock that the test moves, and nothing remembered from the test before. */
async function search(answers: unknown = FOUND, status = 200) {
  vi.useFakeTimers()
  vi.setSystemTime(1_000_000)
  vi.resetModules()
  const { findAbroad } = await import('../src/around/abroad')
  const sent: Array<{ at: number; url: URL }> = []
  const ask: Ask = async (url) => {
    sent.push({ at: Date.now() - 1_000_000, url: new URL(url) })
    return new Response(JSON.stringify(answers), { status })
  }
  return { find: (text: string) => findAbroad(ask, text), sent }
}

beforeEach(() => { vi.useRealTimers() })

describe('an address outside Belgium', () => {
  test('is sent once to OpenStreetMap, and comes back as one would write it', async () => {
    const { find, sent } = await search()
    expect(await find(' 12 rue des Essais,  Ville-Essai ')).toEqual([
      { label: '12 Rue des Essais, 31000 Ville-Essai, France', at: { latitude: 43.6044, longitude: 1.4442 } },
      { label: 'Lac des Essais, France', at: { latitude: 43.6, longitude: 1.4 } },
    ])
    const { url } = sent[0]!
    expect(url.origin + url.pathname).toBe('https://nominatim.openstreetmap.org/search')
    // What was typed and how to answer. Nothing else leaves.
    expect(Object.fromEntries(url.searchParams)).toEqual({ q: '12 rue des Essais, Ville-Essai', format: 'jsonv2', addressdetails: '1', limit: '5', 'accept-language': 'fr' })
  })

  test('is not asked twice', async () => {
    const { find, sent } = await search()
    await find('rue des Essais')
    await find('rue  des Essais ')
    expect(sent).toHaveLength(1)
  })

  test('is asked at most once a second, however often the button is touched', async () => {
    const { find, sent } = await search()
    const all = Promise.all(['a', 'b', 'c'].map(find))
    await vi.advanceTimersByTimeAsync(2000)
    await all
    expect(sent.map(({ at }) => at)).toEqual([0, 1000, 2000])
  })

  test('that is unknown gives an empty list, and a service that fails says so', async () => {
    expect(await (await search([])).find('nulle part')).toEqual([])
    const { find, sent } = await search(null, 503)
    await expect(find('rue des Essais')).rejects.toThrow("La recherche d'adresses (nominatim.openstreetmap.org) a répondu par une erreur (503). Réessayez plus tard.")
    // It was not answered: it can be asked again.
    const again = find('rue des Essais').catch(() => undefined)
    await vi.advanceTimersByTimeAsync(1000)
    await again
    expect(sent).toHaveLength(2)
  })
})
