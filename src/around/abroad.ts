import type { Found } from './address'
import { get, type Ask } from './read/net'

/** The address search of OpenStreetMap, for the whole world. Used as it asks: https://operations.osmfoundation.org/policies/nominatim/ */
const SEARCH = 'https://nominatim.openstreetmap.org/search'
/** Shown wherever its answers are. */
export const SEARCH_CREDIT = { text: "© les contributeurs d'OpenStreetMap", link: 'https://www.openstreetmap.org/copyright' }

/** At most one request in this time, in milliseconds. */
const PACE = 1000
const MOST = 5

interface Answer {
  lat: string
  lon: string
  display_name: string
  address?: Partial<Record<'house_number' | 'road' | 'postcode' | 'city' | 'town' | 'village' | 'municipality' | 'country', string>>
}

/** What was found before is not asked again. */
const known = new Map<string, Found[]>()
let free = 0

/** The places that answer to an address written in one line. Nothing found is an empty list. */
export async function findAbroad(ask: Ask, text: string, signal?: AbortSignal): Promise<Found[]> {
  const question = text.trim().replace(/\s+/g, ' ')
  const before = known.get(question)
  if (before) return before
  const [now, turn] = [Date.now(), Math.max(free, Date.now())]
  free = turn + PACE
  if (turn > now) await new Promise((resolve) => setTimeout(resolve, turn - now))
  signal?.throwIfAborted()
  const query = new URLSearchParams({ q: question, format: 'jsonv2', addressdetails: '1', limit: String(MOST), 'accept-language': 'fr' })
  const answers = (await (await get(ask, `${SEARCH}?${query}`, signal)).json()) as Answer[]
  const found = new Map(answers.map((one): [string, Found] => {
    const label = labelOf(one)
    return [label, { label, at: { latitude: Number(one.lat), longitude: Number(one.lon) } }]
  }))
  known.set(question, [...found.values()])
  return [...found.values()]
}

/** « 1 Place du Capitole, 31000 Toulouse, France ». Without a street, the whole name that the service gives. */
function labelOf({ display_name, address: { house_number, road, postcode, city, town, village, municipality, country } = {} }: Answer): string {
  if (!road) return display_name
  const words = (...parts: Array<string | undefined>) => parts.filter(Boolean).join(' ')
  return [words(house_number, road), words(postcode, city ?? town ?? village ?? municipality), country].filter(Boolean).join(', ')
}
