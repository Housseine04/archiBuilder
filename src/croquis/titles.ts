import type { CroquisId } from '../core/types'

export const TITLES: Record<CroquisId, string> = {
  angle: "L'angle", site: 'Le site', volume: 'Le volume', section: 'La coupe', plans: 'Les plans', facades: 'Les façades',
}

/** In the order of the board. */
export const CROQUIS = Object.keys(TITLES) as CroquisId[]
