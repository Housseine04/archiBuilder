import { RULES } from './check'
import type { Wanted } from './found'
import { of, quoted } from './french'
import { zeroOf } from './ground'
import { SETTINGS } from './needed'
import { inspectSettings } from './shape'
import type { Dig, DigSide, Field, Height, Id, LandMark, Param, Project, Value } from './types'
import { find } from './values'
import { askFor } from './value-names'

const MARKS = { point: ['le point', 'un point'], line: ['la ligne', 'une ligne'], flat: ['la zone plate', 'une zone plate'] } as const

interface Land {
  wanted: Wanted[]
  /** What the settings use, and that has to be known for them. */
  levels: Id[]
  globals: Id[]
}

/**
 * The values of the settings that describe the building and its land. These are the ones that were begun: `neededSettings` asks for those that
 * are absent. Those of the land have the same identifiers and the same words as in the reading of the ground.
 */
export function landValues(project: Project): Land {
  const { settings } = project
  const { ground, around, groundLevel, headroom, roomStep } = settings
  const { refs, values } = inspectSettings({ ground, groundLevel, headroom, roomStep })
  const wanted: Wanted[] = []
  const want = (id: string, setting: Field | Field[], value: Value, name: string, question: string, unit: Wanted['unit'] = 'm', importance: Wanted['importance'] = 2) => {
    const fields = (Array.isArray(setting[0]) ? setting : [setting]) as Field[]
    wanted.push({ id, importance, value, unit, words: { name, question }, places: fields.map((field) => ({ setting: field })), users: [] })
  }

  for (const [setting, value] of Object.entries({ groundLevel, headroom, roomStep }) as Array<[keyof typeof SETTINGS, Value | undefined]>) {
    if (value) want(`setting:${setting}`, [setting], value, SETTINGS[setting].name, SETTINGS[setting].question)
  }

  ground?.marks.forEach((mark, i) => {
    for (const field of ['height', ...(mark.kind === 'line' && mark.end ? ['end' as const] : [])] as const) {
      const { above, value } = (field === 'end' && mark.kind === 'line' ? mark.end : mark.height)!
      const which = markName(mark, field)
      want(`ground:${mark.id}:${field}`, ['ground', 'marks', i, field, 'value'], value, `la hauteur ${of(which)}`,
        `À quelle hauteur se trouve ${which}, en mètres ${above === 'zero' ? 'par rapport au niveau 0,00' : 'au-dessus de la mer'} ?`)
    }
  })
  const isFromSea = ground?.marks.some((mark) => mark.height.above === 'sea' || (mark.kind === 'line' && mark.end?.above === 'sea'))
  if (isFromSea) {
    want('ground:zero', around ? ['around', 'zero'] : ['ground', 'zero'], zeroOf(settings), "l'altitude du niveau 0,00", 'À quelle altitude se trouve le niveau 0,00, en mètres au-dessus de la mer ?')
  }
  ground?.digs.forEach((dig, i) => {
    const name = `la ${dig.kind === 'well' ? 'cour anglaise' : 'rampe'}${dig.name ? ` ${quoted(dig.name)}` : ''}`
    for (const { field, places, param, words, unit } of valuesOfDig(project, dig)) {
      if (!('global' in param)) want(`ground:${dig.id}:${field}`, places.map((place) => ['ground', 'digs', i, ...place]), param, `${words} ${of(name)}`, askFor(`${words} ${of(name)}`, unit), unit, 3)
    }
  })
  return {
    wanted,
    levels: refs.flatMap((ref) => (ref.in === 'levels' ? [ref.id] : [])),
    globals: values.flatMap(({ param }) => ('global' in param ? [param.global] : [])),
  }
}

function markName(mark: LandMark, field: 'height' | 'end'): string {
  const [the, a] = MARKS[mark.kind]
  const name = mark.name ? `${the} ${quoted(mark.name)}` : `${a} du terrain`
  return mark.kind === 'line' && mark.end ? `${field === 'height' ? 'le départ' : 'la fin'} ${of(name)}` : name
}

interface DigValue {
  field: string
  places: Field[]
  param: Param
  words: string
  unit: Wanted['unit']
}

function valuesOfDig(project: Project, dig: Dig): DigValue[] {
  const offset = (field: 'bottom' | 'from' | 'to', height: Height, what: string): DigValue[] => (height.offset
    ? [{ field, places: [[field, 'offset']], param: height.offset, unit: RULES.distance.unit, words: `le décalage entre le niveau ${quoted(find(project.levels, height.level)?.name ?? height.level)} et ${what}` }] : [])
  const sides: Array<[Field, DigSide]> = dig.kind === 'well' ? dig.sides.map((side, i) => [['sides', i], side]) : [[['left'], dig.left], [['right'], dig.right]]
  // All the retaining walls of one dig are asked together, and so are its slopes.
  const shared = (field: 'thickness' | 'angle', words: string): DigValue[] => {
    const own = sides.flatMap(([place, side]) => (field in side ? [{ place: [...place, field], param: (side as unknown as Record<string, Param>)[field]! }] : []))
    const missing = own.filter(({ param }) => 'status' in param && param.status === 'unknown')
    return missing.length > 0 ? [{ field, places: missing.map(({ place }) => place), param: missing[0]!.param, words, unit: field === 'angle' ? 'deg' : 'm' }] : []
  }
  return [
    ...(dig.kind === 'well' ? offset('bottom', dig.bottom, 'le fond') : [
      ...offset('from', dig.from, 'le départ'), ...offset('to', dig.to, "l'arrivée"),
      { field: 'width', places: [['width']], param: dig.width, words: 'la largeur', unit: 'm' as const },
    ]),
    ...shared('thickness', "l'épaisseur des murs de soutènement"), ...shared('angle', 'la pente des talus'),
  ]
}
