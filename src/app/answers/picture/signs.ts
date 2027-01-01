import { measure } from '../../../core/french'
import type { Element, Field, Point, Project, Question } from '../../../core/types'
import { find } from '../../../core/values'
import { levelText } from '../../number'
import { placeOfGlobal } from './measured'
import { blank, type Picture, type Size } from './types'

/**
 * What a value means, drawn once for all buildings on a field of 200 by 110 that has no scale: nothing in it is a size of the project.
 * `cut` is filled, `line` is thin, `asked` is the part that the value belongs to. The figure stands between the two ends of `dim`.
 */
interface Sign {
  cut?: string
  gaps?: string
  line?: string
  asked?: string
  dim?: readonly [x1: number, y1: number, x2: number, y2: number]
  /** Where the figure is written when it is not a length, such as an angle. */
  at?: Point
  /** Where level 0,00 is. */
  zero?: Point
}

const FIELD = { width: 200, height: 110 }

const box = (x: number, y: number, width: number, height: number) => `M${x} ${y}H${x + width}V${y + height}H${x}Z`
/** A wall seen from inside, on its floor. */
const ROOM = box(0, 98, 200, 7)
const WALL_LINES = 'M20 8H180V98M20 8V98'
const WINDOW = box(74, 34, 52, 34)
const DOOR = box(80, 30, 40, 68)
/** The end of a wall, its top, and the floors, cut through. */
const PLAN_WALL = `${box(10, 42, 14, 60)}${box(10, 42, 180, 14)}`
const STEPS = 'M20 98V86H42V74H64V62H86V50H108V38H130V26H180'
const SLOPE = 'M20 92 120 24 184 24'
/** Two walls with their finish, on both sides of a room. */
const FACED = { cut: `${box(20, 12, 18, 86)}${box(162, 12, 18, 86)}`, line: `${box(38, 12, 8, 86)}${box(154, 12, 8, 86)}` }

const SIGNS = {
  position: { cut: PLAN_WALL, gaps: box(104, 41, 46, 16), line: 'M104 42V56M150 42V56M104 49H150', dim: [24, 76, 104, 76] },
  width: { cut: ROOM, line: WALL_LINES, asked: WINDOW, dim: [74, 82, 126, 82] },
  sill: { cut: ROOM, line: WALL_LINES, asked: WINDOW, dim: [100, 98, 100, 68] },
  height: { cut: ROOM, line: WALL_LINES, asked: WINDOW, dim: [140, 68, 140, 34] },
  'door-width': { cut: ROOM, line: WALL_LINES, asked: DOOR, dim: [80, 22, 120, 22] },
  'door-height': { cut: ROOM, line: WALL_LINES, asked: DOOR, dim: [134, 98, 134, 30] },
  jamb: { cut: 'M10 30H88L60 78H10ZM190 30H120L148 78H190Z', line: 'M88 42H120M60 78H100M86 78Q86 63 73 55.5', asked: 'M60 78 88 30', at: [112, 74] },
  mullion: { cut: ROOM, line: `${WALL_LINES}${box(50, 24, 100, 48)}`, asked: 'M92 24V72', dim: [50, 84, 92, 84] },
  transom: { cut: ROOM, line: `${WALL_LINES}${box(50, 24, 100, 48)}`, asked: 'M50 46H150', dim: [164, 72, 164, 46] },
  'ledge-out': { cut: `${box(70, 62, 34, 48)}${box(70, 0, 34, 18)}`, line: 'M87 18V56', asked: box(70, 56, 78, 6), dim: [104, 82, 148, 82] },
  'ledge-thickness': { cut: `${box(70, 66, 34, 44)}${box(70, 0, 34, 18)}`, line: 'M87 18V54', asked: box(70, 54, 62, 12), dim: [146, 66, 146, 54] },
  'ledge-beside': { cut: ROOM, line: `${WALL_LINES}${WINDOW}`, asked: box(54, 68, 92, 5), dim: [126, 92, 146, 92] },
  'cap-thickness': { cut: box(82, 46, 36, 64), asked: box(74, 32, 52, 14), dim: [144, 46, 144, 32] },
  'cap-beside': { cut: box(64, 46, 36, 64), asked: box(64, 36, 80, 10), dim: [100, 72, 144, 72] },
  top: { cut: box(60, 34, 24, 64), line: 'M10 98H190', asked: 'M50 34H100', dim: [122, 98, 122, 34] },
  'stair-width': { line: `${box(10, 30, 140, 46)}M30 30V76M50 30V76M70 30V76M90 30V76M110 30V76M130 30V76M10 53H140M132 47 140 53 132 59`, dim: [162, 76, 162, 30] },
  risers: { asked: STEPS, line: 'M0 98H20', at: [150, 74] },
  'stair-thickness': { cut: `${STEPS}V36H136L36 98Z`, dim: [74, 76, 82, 88] },
  landing: { line: 'M20 98V86H38V74H56V62H124V50H142V38H160V26H190', asked: 'M56 62H124', dim: [56, 82, 124, 82] },
  'landing-at': { line: 'M20 98V86H38V74H56V62H74V50H150V38H168V26H190', asked: 'M74 50H150', dim: [20, 106, 74, 106] },
  railing: { cut: box(10, 86, 132, 14), asked: 'M128 86V38M30 38H134M40 38V86M58 38V86M76 38V86M94 38V86M112 38V86', dim: [158, 86, 158, 38] },
  depth: { cut: box(88, 0, 24, 56), line: 'M0 30H88M112 30H200', asked: box(56, 56, 88, 34), dim: [160, 90, 160, 56] },
  level: { line: 'M10 92H190', asked: 'M10 30H190', dim: [100, 92, 100, 30], zero: [24, 86] },
  'level-under': { line: 'M10 30H190', asked: 'M10 92H190', dim: [100, 92, 100, 30], zero: [24, 24] },
  slope: { line: 'M20 92H184', asked: SLOPE, at: [72, 84] },
  overhang: { cut: box(70, 62, 24, 48), asked: 'M30 88 130 22 136 30 36 96Z', dim: [33, 104, 70, 104] },
  'roof-height': { line: 'M20 92H184', asked: 'M20 92 70 52 130 24 184 24', dim: [150, 92, 150, 24] },
  'roof-opening': { line: 'M30 100 60 20H180L150 100Z', asked: 'M84 76 96 42H134L122 76Z' },
  'ground-level': { cut: `${box(96, 10, 14, 62)}${box(96, 52, 104, 8)}`, line: 'M20 52H96', asked: 'M0 78H96', dim: [36, 78, 36, 52], zero: [64, 46] },
  'ground-over': { cut: `${box(96, 10, 14, 62)}${box(96, 52, 104, 8)}`, line: 'M20 52H96', asked: 'M0 26H96', dim: [36, 52, 36, 26], zero: [64, 66] },
  headroom: { cut: ROOM, line: 'M20 98V74L150 8H190V98', asked: box(66, 51, 124, 47), dim: [66, 98, 66, 51] },
  step: { cut: `${box(0, 76, 104, 12)}${box(104, 48, 96, 40)}`, line: 'M104 76H150', dim: [130, 76, 130, 48] },
  sea: { line: 'M0 94q12-7 24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0', asked: 'M70 30H190M96 30V12h34v18', dim: [150, 92, 150, 30], zero: [84, 24] },
  mark: { line: 'M10 84H190', asked: 'M10 70q46-44 96-34t84-8M106 36V12l20 6-20 6', dim: [106, 84, 106, 36] },
  retaining: { cut: box(92, 18, 20, 66), line: 'M0 18H92M112 68H200', dim: [92, 102, 112, 102] },
  ramp: { line: `${box(10, 32, 140, 44)}M10 54H138M130 48 138 54 130 60`, dim: [162, 76, 162, 32] },
  'well-depth': { cut: 'M50 24H64V82H136V24H150V96H50Z', line: 'M0 24H50M150 24H200', dim: [92, 82, 92, 24] },
  stairs: { line: `${box(20, 12, 160, 86)}M120 12V46H180M132 12V46M144 12V46M156 12V46M168 12V46`, asked: 'M20 12H120V46H180V98H20Z' },
  'stairs-in': { line: `${box(20, 12, 160, 86)}M120 12V46H180M132 12V46M144 12V46M156 12V46M168 12V46`, asked: box(20, 12, 160, 86) },
  'faces-finished': { cut: FACED.cut, line: FACED.line, asked: box(46, 12, 108, 86) },
  'faces-structure': { cut: FACED.cut, line: FACED.line, asked: box(38, 12, 124, 86) },
} satisfies Record<string, Sign>

type SignName = keyof typeof SIGNS

const OF_OPENING: Record<string, SignName> = {
  position: 'position', width: 'width', sill: 'sill', sillAt: 'sill', height: 'height', headAt: 'height', jambs: 'jamb', mullions: 'mullion', transoms: 'transom',
}
const OF_LEDGE: Record<string, SignName> = { out: 'ledge-out', thickness: 'ledge-thickness', beside: 'ledge-beside' }
const OF_ROOF: Record<string, SignName> = { slopes: 'slope', slope: 'slope', overhang: 'overhang', openings: 'roof-opening' }
const OF_SETTING: Record<string, SignName> = { groundLevel: 'ground-level', headroom: 'headroom', roomStep: 'step', around: 'sea' }
const OF_DIG: Record<string, SignName> = { thickness: 'retaining', angle: 'slope', width: 'ramp', offset: 'well-depth' }

function signOf(project: Project, question: Question): SignName | undefined {
  const { kind, setting, concerns: [first] } = question
  if (kind === 'drawing') return undefined
  if (setting) {
    if (setting[0] === 'ground') return setting[1] === 'zero' ? 'sea' : setting[1] === 'marks' ? 'mark' : OF_DIG[String(setting.at(-1))]
    return OF_SETTING[String(setting[0])]
  }
  if (first?.in === 'levels') return 'level'
  const place = first?.in === 'globals' ? placeOfGlobal(project, question, first.id) : first?.in === 'elements' && first.field ? { id: first.id, field: first.field } : undefined
  const element = place && find(project.elements, place.id)
  return element && ofElement(element, place.field)
}

function ofElement(element: Element, field: Field): SignName | undefined {
  const [name, last] = [String(field[0]), String(field.at(-1))]
  switch (element.type) {
    case 'opening': {
      if (name === 'ledge') return OF_LEDGE[last]
      const sign = OF_OPENING[name]
      return element.kind === 'door' && (sign === 'width' || sign === 'height') ? `door-${sign}` : sign
    }
    case 'wall': return name === 'cap' ? (last === 'thickness' ? 'cap-thickness' : 'cap-beside') : 'top'
    case 'stair': return name === 'width' ? 'stair-width' : name === 'risers' ? 'risers' : name === 'thickness' ? 'stair-thickness'
      : name === 'landings' ? (last === 'at' ? 'landing-at' : 'landing') : 'level'
    case 'roof': return name === 'top' ? 'top' : OF_ROOF[name] ?? OF_ROOF[last] ?? 'roof-height'
    case 'railing': return name === 'height' ? 'railing' : 'top'
    case 'footing': return name === 'depth' ? 'depth' : 'top'
    default: return 'top'
  }
}

/** The answers of a question without figures, in the order in which the core numbers them. */
const CHOICES: Record<string, readonly SignName[]> = { areaRule: ['faces-finished', 'faces-structure'], stairsInRooms: ['stairs-in', 'stairs'] }

/** The signs of the heights that are on one side of level 0,00, and what shows them on the other side. */
const OVER: Partial<Record<SignName, SignName>> = { 'ground-level': 'ground-over' }
const UNDER: Partial<Record<SignName, SignName>> = { level: 'level-under' }

function sided(name: SignName, value: number | null): { sign: Sign; isHeight: boolean } {
  const isHeight = name in OVER || name in UNDER
  if (!isHeight || value === null) return { sign: SIGNS[name], isHeight }
  const { cut, line, zero }: Sign = SIGNS[name]
  if (value === 0) return { sign: { cut, asked: line, at: zero }, isHeight }
  return { sign: SIGNS[(value > 0 ? OVER[name] : UNDER[name]) ?? name], isHeight }
}

/** A sign with the value that is looked at, or a question mark. Undefined when there is nothing to draw. */
export function signPicture(project: Project, question: Question, value: number | null, size: Size): Picture | undefined {
  const choices = CHOICES[String(question.setting?.[0])]
  const name = choices ? choices[(value ?? 1) - 1] : signOf(project, question)
  if (!name) return undefined
  const { sign, isHeight } = sided(name, value)
  const scale = Math.min((size.width - 32) / FIELD.width, (size.height - 24) / FIELD.height)
  const [left, top] = [(size.width - FIELD.width * scale) / 2, (size.height - FIELD.height * scale) / 2]
  const on = (x: number, y: number): Point => [left + x * scale, top + y * scale]
  const path = (text = '') => moved(text, scale, [left, top])
  const text = value === null ? '?' : isHeight ? levelText(value) : measure(value, question.unit ?? 'm')
  return {
    ...blank(size), still: path(sign.cut), gaps: path(sign.gaps), lines: path(sign.line),
    ...(sign.asked?.endsWith('Z') ? { asked: path(sign.asked) } : { newLines: path(sign.asked) }),
    dims: sign.dim ? [{ from: on(sign.dim[0], sign.dim[1]), to: on(sign.dim[2], sign.dim[3]), text, feet: [] }] : [],
    names: [
      ...(sign.at ? [{ at: on(...sign.at), text, anchor: 'middle', tone: 'figure' } as const] : []),
      ...(sign.zero ? [{ at: on(...sign.zero), text: levelText(0), anchor: 'middle', tone: 'quiet' } as const] : []),
    ],
  }
}

/** The same path, larger and further. Small letters count from where the pen is, so that they only grow. */
const moved = (path: string, scale: number, [left, top]: Point) => path.replace(/([A-Za-z])([^A-Za-z]*)/g, (_, letter: string, numbers: string) => {
  const isAbsolute = letter === letter.toUpperCase()
  const values = (numbers.match(/-?[\d.]+/g) ?? []).map(Number).map((value, i) => {
    const isAcross = letter === 'H' || (letter !== 'V' && letter !== 'v' && i % 2 === 0)
    return Math.round((value * scale + (isAbsolute ? (isAcross ? left : top) : 0)) * 10) / 10
  })
  return letter + values.join(' ')
})
