import type { Finish } from '../../core/types'
import { finishLibrary } from '../../library/finishes'

export const PATTERNS: Record<Finish['pattern'], string> = {
  brick: 'Brique', concrete: 'Béton', render: 'Enduit', wood: 'Bois', metal: 'Métal', glass: 'Verre', tiles: 'Dalles', plain: 'Peinture',
}

/** What a finish is chosen for. */
export type Purpose = 'facade' | 'inside' | 'floor' | 'frame' | 'pillar'

const SUITED: Record<Purpose, ReadonlyArray<Finish['pattern']>> = {
  facade: ['brick', 'concrete', 'render', 'wood', 'metal'],
  inside: ['plain', 'render', 'wood', 'tiles', 'brick', 'concrete'],
  floor: ['wood', 'tiles', 'concrete'],
  frame: ['metal', 'wood', 'plain', 'glass'],
  pillar: ['concrete', 'render', 'metal', 'wood', 'plain', 'brick'],
}
/** Wood that is laid on a floor, and wood that is not. */
const FLOORS = ['oak', 'parquet-dark']
const OUTSIDE = ['cladding']

export const suits = (purpose: Purpose, { pattern }: Pick<Finish, 'pattern'>): boolean => SUITED[purpose].includes(pattern)

/** The ready finishes that are offered for a purpose. Any other one can still be given its own colour. */
export const readyFor = (purpose: Purpose): Finish[] => finishLibrary.filter((finish) =>
  suits(purpose, finish) && !(purpose === 'facade' ? FLOORS : purpose === 'floor' || purpose === 'frame' ? OUTSIDE : []).includes(finish.id))
