import { anything, bySide, choice, identifier, LIMITS, list, number, object, param, ref, text, variant } from './check'
import type { Check } from './check'
import { quoted } from './french'
import { dividedOnce, panes } from './opening'
import type { Field, Roof, RoofOpening } from './types'

const window = dividedOnce(object({ position: param('distance'), sill: param('distance'), width: param('size'), height: param('size') }, panes))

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
    edge: ref('finishes'),
    openings: list(variant('kind', {
      window: object({ ...place, length: param('size') }, looks),
      dormer: object(
        { ...place, height: param('size'), walls: param('size'), slopes: object({}, { front: param('slope'), sides: param('slope') }) },
        { ...looks, overhang: param('size'), window },
      ),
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

const OF_DORMER_WINDOW: Record<string, string> = {
  position: 'la distance au côté gauche', sill: "la hauteur d'allège", width: 'la largeur', height: 'la hauteur', mullions: 'la place du montant', transoms: 'la place de la traverse',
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
      if (!opening) return undefined
      const ofOpening = opening.name ? `de ${roofOpeningName(opening)}` : `d'${roofOpeningName(opening)}`
      if (at[2] !== 'window') return `${OF_OPENING[last]} ${ofOpening}`
      return `${OF_DORMER_WINDOW[String(at[3])]}${typeof at[4] === 'number' ? ` ${at[4] + 1}` : ''} de la fenêtre ${ofOpening}`
    }
    default: return undefined
  }
}
