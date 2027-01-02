import type { Collection, Element, Field, GlobalValue, Id, Opening, Project } from './types'
import { find, groupBy, inHundredths } from './values'

export interface Noun {
  one: string
  many: string
  feminine?: boolean
}

const noun = (one: string, many: string, feminine = false): Noun => ({ one, many, feminine })

const COLLECTIONS: Record<Exclude<Collection, 'elements'>, Noun> = {
  globals: noun('valeur globale', 'valeurs globales', true),
  levels: noun('niveau', 'niveaux'),
  storeys: noun('étage', 'étages'),
  assemblies: noun('composition', 'compositions', true),
  finishes: noun('finition', 'finitions', true),
  sheets: noun('feuille', 'feuilles', true),
  dimensions: noun('cote', 'cotes', true),
  sections: noun('coupe', 'coupes', true),
  elevations: noun('façade', 'façades', true),
}

const OPENINGS: Record<Opening['kind'], Noun> = {
  window: noun('fenêtre', 'fenêtres', true),
  door: noun('porte', 'portes', true),
  glazed: noun('baie vitrée', 'baies vitrées', true),
  void: noun('ouverture libre', 'ouvertures libres', true),
}

const ELEMENTS: Record<Exclude<Element['type'], 'opening'>, Noun> = {
  wall: noun('mur', 'murs'),
  slab: noun('dalle', 'dalles', true),
  roof: noun('toit', 'toits'),
  stair: noun('escalier', 'escaliers'),
  pillar: noun('poteau', 'poteaux'),
  railing: noun('garde-corps', 'garde-corps'),
  lift: noun('ascenseur', 'ascenseurs'),
  footing: noun('fondation', 'fondations', true),
  room: noun('pièce', 'pièces', true),
  limit: noun('limite de pièce', 'limites de pièces', true),
  item: noun('objet', 'objets'),
}

const PERSON = noun('personne', 'personnes', true)
/** The models of the people of the library start so. */
const PEOPLE = 'person-'

export function nounOf(element: Element): Noun {
  if (element.type === 'item' && element.model.startsWith(PEOPLE)) return PERSON
  return element.type === 'opening' ? OPENINGS[element.kind] : ELEMENTS[element.type]
}

export function collectionNoun(collection: Collection): Noun {
  return collection === 'elements' ? noun('élément', 'éléments') : COLLECTIONS[collection]
}

const elided = (word: string) => /^[aeiouéè]/i.test(word)

export function the(word: Noun): string {
  return elided(word.one) ? `l'${word.one}` : `${word.feminine ? 'la' : 'le'} ${word.one}`
}

/** "du mur", "de la porte", "d'une dalle", from "le mur", "la porte", "une dalle". */
export function of(name: string): string {
  if (name.startsWith('le ')) return `du ${name.slice(3)}`
  return elided(name) ? `d'${name}` : `de ${name}`
}

export function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export const quoted = (name: string) => `« ${name} »`

/** "la porte « Entrée »", or "une porte de l'étage « RDC »" when it has no name. */
export function elementName(project: Project, element: Element, word = nounOf(element)): string {
  if (element.name) return `${the(word)} ${quoted(element.name)}`
  return `${word.feminine ? 'une' : 'un'} ${word.one}${placeOf(project, element)}`
}

/** "la pièce « Séjour » et 2 pièces de l'étage « RDC »": the elements that have the same name are counted. */
export function elementNames(project: Project, elements: readonly Element[]): string {
  const same = groupBy(elements, (element) => elementName(project, element))
  return list([...same].map(([name, [first, ...others]]) => {
    if (others.length === 0) return name
    const word = nounOf(first!)
    return `${others.length + 1} ${word.many}${first!.name ? ` ${quoted(first!.name)}` : placeOf(project, first!)}`
  }))
}

const placeOf = (project: Project, element: Element): string => {
  const storey = find(project.storeys, element.storey)
  return storey ? ` de l'étage ${quoted(storey.name)}` : ''
}

export function entryName(project: Project, collection: Collection, id: Id): string {
  if (collection === 'elements') {
    const element = find(project.elements, id)
    return element ? elementName(project, element) : `l'élément ${quoted(id)}`
  }
  if (collection === 'dimensions') {
    const dimension = find(project.dimensions, id)
    return dimension ? `la cote de ${metres(dimension.value)}` : `la cote ${quoted(id)}`
  }
  const named: Record<Id, { name: string }> = project[collection]
  return `${the(COLLECTIONS[collection])} ${quoted(find(named, id)?.name ?? id)}`
}

/** "A, B et C", shortened when there are many. */
export function list(names: string[]): string {
  const unique = [...new Set(names)]
  const shown = unique.length > 5 ? [...unique.slice(0, 4), `${unique.length - 4} autres`] : unique
  if (shown.length < 2) return shown.join('')
  return `${shown.slice(0, -1).join(', ')} et ${shown.at(-1)}`
}

/** As it is, with its thousands apart: "1 000", "0,25", "−90". */
export const grouped = (value: number) => String(value).replace('.', ',').replace('-', '−').replace(/\B(?=(\d{3})+$)/g, '\u202f')

/** Centimetres, or millimetres when they matter: "3,05", "0,145", "−0,45". */
export function decimal(value: number): string {
  const text = (Math.round(value * 1000) / 1000 || 0).toFixed(3)
  return (text.endsWith('0') ? text.slice(0, -1) : text).replace('.', ',').replace('-', '−')
}

export const metres = (value: number) => `${decimal(value)} m`

/** "0,90 m", "45°" or "17", as its unit asks. */
export const measure = (value: number, unit: GlobalValue['unit']) =>
  (unit === 'm' ? metres(value) : `${String(Math.round(value * 100) / 100).replace('.', ',').replace('-', '−')}${unit === 'deg' ? '°' : ''}`)

/** How far something goes, as one says it: "7 cm", "0,5 cm", "1,20 m". */
export function distance(value: number): string {
  const size = Math.abs(value)
  return size >= 1 ? metres(size) : `${String(Math.round(size * 1000) / 10).replace('.', ',')} cm`
}

export const squareMetres = (value: number) => `${inHundredths(value).toFixed(2).replace('.', ',')} m²`

const FIELDS: Record<string, string> = {
  name: 'nom',
  value: 'valeur',
  elevation: 'hauteur du niveau',
  order: "ordre de l'étage",
  storey: 'étage',
  level: 'niveau',
  offset: 'décalage',
  layers: 'couches',
  thickness: 'épaisseur',
  role: 'rôle de la couche',
  path: 'tracé',
  outline: 'contour',
  holes: 'trémies',
  points: 'points du tracé',
  bulges: 'courbures',
  assembly: 'composition',
  base: 'bas',
  top: 'haut',
  position: 'position',
  width: 'largeur',
  height: 'hauteur',
  sill: 'allège',
  sillAt: 'niveau de son bas',
  headAt: 'niveau de son haut',
  jambs: 'angles des tableaux',
  start: 'début',
  end: 'fin',
  panels: 'nombre de vantaux',
  mullions: 'montants',
  transoms: 'traverses',
  ledge: 'appui saillant',
  out: 'saillie',
  beside: 'débord',
  cap: 'couvertine',
  upper: 'partie haute',
  flush: 'alignement de la partie haute',
  left: 'côté gauche',
  right: 'côté droit',
  from: 'départ',
  to: 'arrivée',
  edge: 'finition du bord',
  landings: 'paliers',
  stair: 'escalier',
  extent: 'étendue',
  use: 'usage',
  slopes: 'pente',
  slope: 'pente',
  front: 'pente avant',
  overhang: 'débord',
  headroom: 'hauteur sous pente à partir de laquelle la surface compte',
  gable: 'hauteur du pignon',
  flatAbove: 'hauteur de la partie plate',
  eaves: 'coupe des égouts',
  openings: 'ouvertures du toit',
  side: 'côté',
  sides: 'côtés',
  up: 'distance au bord du toit',
  length: 'longueur',
  risers: 'nombre de contremarches',
  corners: 'angles',
  depth: 'profondeur',
  finish: 'finition',
  finishes: 'finitions',
  floor: 'sol',
  walls: 'murs',
  ceiling: 'plafond',
  material: 'matière',
  scale: 'échelle',
  scales: 'échelle',
  tolerance: 'tolérance',
  parts: 'parties de la cote',
  between: 'ce que mesure la cote',
  along: 'direction',
  certainty: 'certitude',
  origin: 'origine',
  candidates: 'valeurs trouvées',
  sources: 'origine des points',
  ground: 'terrain',
  groundLevel: 'niveau du sol extérieur',
  marks: 'hauteurs du terrain',
  digs: 'parties creusées',
  bottom: 'fond',
  angle: 'pente',
  roomStep: 'différence de hauteur entre deux pièces',
  stairsInRooms: 'escaliers comptés dans les surfaces',
  zero: 'altitude du niveau 0,00',
  building: 'hauteur des voisins',
  tree: 'hauteur des arbres',
  lines: 'traits',
  texts: 'textes',
  logo: 'logo',
  colour: 'couleur',
  at: 'emplacement',
  rotation: 'orientation',
  towards: 'direction',
  visit: 'départ de la visite',
  wall: 'mur',
  line: 'côté du tracé',
  external: 'mur extérieur ou non',
  leaf: "sens d'ouverture",
  kind: 'genre',
  type: 'genre',
  style: 'genre',
  model: 'modèle',
  variant: 'variante',
  pattern: 'motif',
}

/** The French name of a field, or its path when only a program can have made the mistake. */
export function fieldName(field: Field): string {
  const last = field.findLast((key) => typeof key === 'string')
  return (last !== undefined && Object.hasOwn(FIELDS, last) && FIELDS[last]) || quoted(field.join('.'))
}

/** What uses an entry from the settings, as in "le terrain l'utilise". */
export const settingName = (setting: string) => (setting === 'north' ? 'la direction du nord' : setting === 'ground' ? 'le terrain' : 'un réglage')
