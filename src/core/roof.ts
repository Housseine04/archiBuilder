import { anything, bySide, choice, identifier, isObject, LIMITS, list, number, object, param, ref, text, variant } from './check'
import type { Check } from './check'
import { quoted } from './french'
import type { Field, Id, Param, Roof, RoofOpening } from './types'

/** What a sloped roof can have besides the slopes of its sides. The sides of its holes are counted after those of its outline. */
export function roofParts(sides: number): Record<string, Check> {
  const place = {
    id: identifier, kind: anything, position: param('distance'), up: param('distance'), width: param('size'),
    side: number((side) => Number.isInteger(side) && side >= 0 && side < sides, "ce côté n'existe pas"),
  }
  const looks = { name: text, finish: ref('finishes') }
  return {
    sides: bySide(sides, object({}, {
      overhang: param('size'), gable: param('size'), upper: object({ height: param('size'), slope: param('slope') }),
    })),
    flatAbove: param('size'),
    eaves: choice('plumb', 'square'),
    openings: list(variant('kind', {
      window: object({ ...place, length: param('size') }, looks),
      dormer: object({ ...place, height: param('size'), walls: param('size'), slopes: object({}, { front: param('slope'), sides: param('slope') }) }, { ...looks, overhang: param('size') }),
    }), 0, '', LIMITS.holes),
  }
}

/** "la lucarne « Nord »", or "une lucarne" when it has no name. */
export function roofOpeningName({ kind, name }: RoofOpening): string {
  const word = kind === 'window' ? 'fenêtre de toit' : 'lucarne'
  return name ? `la ${word} ${quoted(name)}` : `une ${word}`
}

const OF_SIDE: Record<string, string> = {
  slopes: 'la pente', overhang: 'le débord', gable: 'la hauteur du pignon', height: 'la hauteur du changement de pente', slope: 'la seconde pente',
}

const OF_OPENING: Record<string, string> = {
  position: 'la distance au début du côté', up: 'la distance au bord, mesurée dans la pente,', width: 'la largeur', length: 'la longueur', height: 'la hauteur',
  walls: "l'épaisseur des murs", overhang: 'le débord', front: 'la pente avant', sides: 'la pente des côtés',
}

/** What a value of a roof measures, such as "le débord du côté 3". Undefined for those that every element can have. */
export function roofValueName(roof: Roof, at: Field): string | undefined {
  const last = String(at.at(-1))
  switch (at[0]) {
    case 'slopes': return `la pente du côté ${Number(at[1]) + 1}`
    case 'sides': return `${OF_SIDE[last]} du côté ${Number(at[1]) + 1}`
    case 'flatAbove': return 'la hauteur de la partie plate'
    case 'openings': {
      const opening = roof.openings?.[Number(at[1])]
      return opening && `${OF_OPENING[last]} ${opening.name ? `de ${roofOpeningName(opening)}` : `d'${roofOpeningName(opening)}`}`
    }
    default: return undefined
  }
}

/** "Quel est le débord du côté 3 du toit « Maison », en mètres ?" */
export function roofQuestion(roof: Roof, at: Field, ofRoof: string): string {
  const name = roofValueName(roof, at) ?? ''
  const isAngle = ['slope', 'front'].includes(String(at.at(-1))) || (at[0] === 'openings' && at.at(-1) === 'sides')
  return `${name.startsWith('le ') ? 'Quel' : 'Quelle'} est ${name} ${ofRoof}, en ${isAngle ? 'degrés' : 'mètres'} ?`
}

/** All that decides the shape and the looks of a roof besides its slopes. Nothing for a roof that has only slopes. */
export function roofContent({ sides, flatAbove, eaves, openings }: Roof, number: (param: Param) => unknown, looks: (finish: Id) => unknown): unknown[] {
  const read = (data: unknown): unknown => {
    if (Array.isArray(data)) return data.map(read)
    if (!isObject(data)) return data
    if ('status' in data || 'global' in data) return number(data as Param)
    return Object.entries(data).flatMap(([key, one]) => (key === 'name' ? [] : [[key, key === 'finish' ? looks(one as Id) : read(one)]]))
  }
  const parts = [sides, flatAbove, eaves, openings]
  return parts.some((part) => part !== undefined) ? [parts.map(read)] : []
}
