import type { Settings } from '../core/types'

/** What the project has to say about its sheets before anything is placed on one. */
export function missingForSheets({ sheetFormat, titleBlock }: Settings): string[] {
  return [
    ...(sheetFormat ? [] : ['Choisissez le format des feuilles.']),
    ...(titleBlock ? [] : ['Complétez le cartouche : projet, client et auteur.']),
  ]
}

const KINDS = { plan: 'plans', section: 'coupes', elevation: 'façades' }

/** What the project has to say before a drawing of some kind is made. */
export const missingFor = (kind: keyof typeof KINDS, { scales, planCut }: Settings): string[] => [
  ...(scales[kind] === null ? [`Choisissez l'échelle des ${KINDS[kind]}.`] : []),
  ...(kind === 'plan' && planCut === null ? ['Choisissez la hauteur à laquelle les plans sont coupés.'] : []),
]
