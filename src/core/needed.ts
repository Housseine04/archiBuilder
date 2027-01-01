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

/** The ways to count areas, each with its answers in the order in which they are numbered. */
export const RULES = {
  areaRule: {
    name: 'la mesure des surfaces',
    question: 'Entre quelles faces des murs les surfaces des pièces sont-elles mesurées ?',
    answers: [{ label: 'Aux faces finies', to: 'finished-faces' }, { label: 'Au gros œuvre', to: 'structure-faces' }],
  },
  stairsInRooms: {
    name: 'les escaliers dans les surfaces',
    question: "La place d'un escalier compte-t-elle dans la surface de la pièce ?",
    answers: [{ label: 'Oui, elle compte', to: true }, { label: 'Non, elle est retirée', to: false }],
  },
} as const

/** The settings that a building can need before the architect chose them, with the elements that need each of them. */
export type Needed = Partial<Record<keyof typeof SETTINGS | keyof typeof RULES, readonly Id[]>>

/** A question for each setting that is needed and absent. One that was begun is asked with the other values. */
export function neededSettings(project: Project, needed: Needed): Open[] {
  return (Object.entries(needed) as Array<[keyof Needed, readonly Id[]]>).flatMap(([setting, ids]) => {
    if ((project.settings[setting] ?? undefined) !== undefined) return []
    const users = ids.map((id) => ({ in: 'elements' as const, id }))
    return [setting === 'stairsInRooms' || setting === 'areaRule' ? ruleQuestion(setting, users) : valueQuestion(project, {
      id: `setting:${setting}`, importance: 2, value: { status: 'unknown' }, unit: 'm', words: SETTINGS[setting], places: [{ setting: [setting] }], users,
    })]
  })
}

const ruleQuestion = (setting: keyof typeof RULES, concerns: Question['concerns']): Open => asked({
  id: `setting:${setting}`, kind: 'choice', importance: 3, setting: [setting], concerns, text: RULES[setting].question,
}, RULES[setting].answers.map(({ label, to }, i) => ({ value: i + 1, origin: { kind: 'architect' }, label, writes: [{ setting: true, field: [setting], to }] })),
{ other: () => [], keep: { refused: "Aucune règle n'est choisie : il n'y a rien à garder." } })
