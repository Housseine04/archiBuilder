import type { Globe } from './frame'
import { get, type Ask } from './read/net'

/** The official register of every Belgian address. */
const REGISTER = 'https://best.pr.fedservices.be/api/opendata/best/v1/belgianAddress/v2/addresses'

/** What the architect typed, sent only when asked and never while typing. */
export interface Address {
  street: string
  number: string
  postCode: string
}

export interface Found {
  /** « Grand-Place 1, 1000 Bruxelles » */
  label: string
  at: Globe
}

interface Answer {
  items?: Array<{
    hasStreetName: { name: Names }
    hasMunicipality: { name: Names }
    hasPostalInfo: { postCode: string }
    houseNumber: string
    status: string
    addressPosition?: { wgs84?: { lat: number; long: number } }
  }>
}

type Names = Partial<Record<'fr' | 'nl' | 'de', string>>
const named = ({ fr, nl, de }: Names) => fr ?? nl ?? de ?? ''

/** The places with this address, without the letter boxes. Nothing found is an empty list. */
export async function findAddress(ask: Ask, { street, number, postCode }: Address, signal?: AbortSignal): Promise<Found[]> {
  const query = new URLSearchParams({ postCode: postCode.trim(), streetName: street.trim(), houseNumber: number.trim() })
  const { items = [] } = (await (await get(ask, `${REGISTER}?${query}`, signal)).json()) as Answer
  const found = new Map<string, Found>()
  for (const { hasStreetName, hasMunicipality, hasPostalInfo, houseNumber, status, addressPosition } of items) {
    const place = addressPosition?.wgs84
    if (status !== 'current' || !place) continue
    const label = `${named(hasStreetName.name)} ${houseNumber}, ${hasPostalInfo.postCode} ${named(hasMunicipality.name)}`
    if (!found.has(label)) found.set(label, { label, at: { latitude: place.lat, longitude: place.long } })
  }
  return [...found.values()]
}
