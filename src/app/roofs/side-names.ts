import type { Measure } from './profile'

/** The values of a side, in the same words in its fields and in its picture. */
export const NAMES: Record<Measure['name'], string> = {
  slope: 'Pente', overhang: 'Débord', gable: 'Hauteur du pignon', height: 'Hauteur du changement de pente', upper: 'Seconde pente',
}
