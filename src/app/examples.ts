import type { Project } from '../core/types'
import { incompleteVilla, sampleVilla } from '../samples/villa'

export type ExampleId = 'villa' | 'incomplete'

/** The invented buildings that the app opens. */
export const EXAMPLES: Record<ExampleId, { name: string; make(): Project }> = {
  villa: { name: "Projet d'exemple", make: sampleVilla },
  incomplete: { name: 'Exemple incomplet', make: incompleteVilla },
}
