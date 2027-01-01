import { valueQuestion } from './found'
import { asked, type Open } from './open'
import type { Id, Project, Question, Settings } from './types'
import type { ValueWords } from './value-names'

/** The values of the settings that describe the building, in the words of their questions. */
export const SETTINGS = {
  groundLevel: {
    name: 'la hauteur du sol extérieur',
    question: 'À quelle hauteur se trouve le sol extérieur, en mètres par rapport au niveau 0,00 ?',
  },
  headroom: {
    name: 'la hauteur sous pente à partir de laquelle la surface compte',
    question: 'Sous une pente, à partir de quelle hauteur sous plafond la surface compte-t-elle, en mètres ?',
  },
  roomStep: {
    name: 'la différence de hauteur qui sépare deux pièces',
    question: 'À partir de quelle différence de hauteur deux sols voisins sont-ils deux pièces, en mètres ?',
  },
} as const satisfies Partial<Record<keyof Settings, ValueWords>>

/** The settings that a building can need before the architect chose them, with the elements that need each of them. */
export type Needed = Partial<Record<keyof typeof SETTINGS | 'stairsInRooms', readonly Id[]>>

/** A question for each setting that is needed and absent. One that was begun is asked with the other values. */
export function neededSettings(project: Project, needed: Needed): Open[] {
  return (Object.entries(needed) as Array<[keyof Needed, readonly Id[]]>).flatMap(([setting, ids]) => {
    if (project.settings[setting] !== undefined) return []
    const users = ids.map((id) => ({ in: 'elements' as const, id }))
    return [setting === 'stairsInRooms' ? underStairs(users) : valueQuestion(project, {
      id: `setting:${setting}`, importance: 2, value: { status: 'unknown' }, unit: 'm', words: SETTINGS[setting], places: [{ setting: [setting] }], users,
    })]
  })
}

const underStairs = (concerns: Question['concerns']): Open => asked({
  id: 'setting:stairsInRooms', kind: 'choice', importance: 3, setting: ['stairsInRooms'], concerns,
  text: "La place d'un escalier compte-t-elle dans la surface de la pièce ?",
}, [
  { value: 1, origin: { kind: 'architect' }, label: 'Oui, elle compte', writes: [{ setting: true, field: ['stairsInRooms'], to: true }] },
  { value: 2, origin: { kind: 'architect' }, label: 'Non, elle est retirée', writes: [{ setting: true, field: ['stairsInRooms'], to: false }] },
], { other: () => [], keep: { refused: "Aucune règle n'est choisie : il n'y a rien à garder." } })
