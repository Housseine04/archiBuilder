import type { Surroundings } from '../core/types'
import { RELIEF_SOURCE } from './constants'
import type { Extract } from './types'

/** One line for each service, as its licence asks, without repeats. */
export const creditsOf = ({ sources }: Pick<Extract, 'sources'>): Surroundings['credits'] =>
  [...new Map(sources.map(({ credit, link }) => [credit, { text: credit, link }])).values()]

/** For a picture, a sheet or a film, where a link cannot be touched: the address of the licence is written out. */
export function creditLine({ credits }: Pick<Surroundings, 'credits'>): string {
  return `Alentours : ${credits.map(({ text, link }) => (link.includes('openstreetmap.org') ? `${text} (openstreetmap.org/copyright)` : text)).join(', ')}`
}

/** Who is named where only the relief of the maps is drawn, as under a section. */
export const reliefCredit = ({ sources }: Pick<Extract, 'sources'>): string => sources.find(({ id }) => id === RELIEF_SOURCE)?.credit ?? ''
