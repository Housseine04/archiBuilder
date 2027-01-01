import { standsOnLevel } from './foot'
import { list, of, quoted } from './french'
import { roofValueName } from './roof'
import { levelOf, nameOf, similarTo } from './similar'
import type { Element, Field, GlobalValue, Project, Roof } from './types'
import { find } from './values'

/** How a value is called, and how it is asked for. */
export interface ValueWords {
  /** "la largeur de la porte « P0 »" */
  name: string
  question: string
}

const SIZES: Record<string, string> = {
  width: 'la largeur',
  height: 'la hauteur',
  sill: "la hauteur d'allège",
  thickness: "l'épaisseur de la paillasse",
  depth: 'la profondeur',
  'cap.thickness': "l'épaisseur de la couvertine",
  'cap.left': 'le débord à gauche de la couvertine',
  'cap.right': 'le débord à droite de la couvertine',
  'jambs.start': "l'angle du premier tableau",
  'jambs.end': "l'angle du second tableau",
  'ledge.out': "la saillie de l'appui",
  'ledge.thickness': "l'épaisseur de l'appui",
  'ledge.beside': "le débord de l'appui de chaque côté",
}

const ENDS: Record<string, string> = {
  base: 'le bas', top: 'le haut', from: 'le départ', to: "l'arrivée", sillAt: 'le bas', headAt: 'le haut', upper: 'le bas de la partie haute',
}

/** Parts of an element that are counted from 1. */
function partName([part, index, size]: Field): string {
  const number = Number(index) + 1
  if (part === 'mullions') return `la distance entre le premier tableau et le montant ${number}`
  if (part === 'transoms') return `la hauteur de la traverse ${number}`
  return size === 'at' ? `la distance entre le départ et le palier ${number}` : `la longueur du palier ${number}`
}

const UNITS = { m: ', en mètres', deg: ', en degrés', count: '' }

/** "Quelle est la largeur de la porte « P0 », en mètres ?" */
export const askFor = (name: string, unit: GlobalValue['unit']) =>
  `${/^(le |l'angle)/.test(name) ? 'Quel' : 'Quelle'} est ${name}${UNITS[unit]} ?`

/** One slope is often that of all the sides that have one. Otherwise it says which: the others are known, or were found elsewhere. */
function slopeName({ slopes }: Roof, fields: readonly Field[]): string {
  const sides = fields.map((field) => String(Number(field[1]) + 1))
  return sides.length === Object.keys(slopes).length ? 'la pente' : `la pente ${sides.length === 1 ? 'du côté' : 'des côtés'} ${list(sides)}`
}

/** The same value of one element, or of several that are alike. `fields` has its place in each of them. */
export function wordsFor(project: Project, members: readonly Element[], fields: readonly Field[], unit: GlobalValue['unit']): ValueWords {
  const [[first], [at]] = [members as [Element], fields as [Field]]
  const name = nameOf(project, first)
  const [field] = at
  if (field === 'position') {
    return { name: `la distance entre le début du mur et ${name}`, question: `À quelle distance du début de son mur se trouve ${name}, en mètres ?` }
  }
  if (field === 'risers') return { name: `le nombre de contremarches ${of(name)}`, question: `Combien de contremarches compte ${name} ?` }
  if (field === 'slopes' && first.type === 'roof') {
    const slope = `${slopeName(first, fields)} ${of(name)}`
    return { name: slope, question: askFor(slope, unit) }
  }
  const storeys = list(Object.values(project.storeys)
    .filter((storey) => members.some((member) => member.storey === storey.id))
    .sort((a, b) => a.order - b.order)
    .map((storey) => quoted(storey.name)))
  const whose = members.length === 1 ? of(name) : `des ${members.length} ${similarTo(project, first).word.many} (${storeys})`
  const isThreshold = field === 'sill' && first.type === 'opening' && first.kind === 'door'
  const what = (first.type === 'roof' && roofValueName(first, at))
    || (at.at(-1) === 'offset' ? offsetName(project, first, at) : isThreshold ? 'la hauteur du seuil' : SIZES[at.join('.')] ?? partName(at))
  // It is measured from the foot of the wall, and a sheet tells it from the floor.
  const from = field === 'sill' && members.some((member) => member.type === 'opening' && !standsOnLevel(project, member)) ? ' au-dessus du pied du mur' : ''
  return { name: `${what}${from} ${whose}`, question: askFor(`${what}${from} ${whose}`, unit) }
}

function offsetName(project: Project, element: Element, at: Field): string {
  const level = levelOf(element, at)
  return `le décalage entre le niveau ${quoted(find(project.levels, level)?.name ?? level)} et ${ENDS[String(at[0])]}`
}
