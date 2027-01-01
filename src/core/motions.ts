import { distance, elementName, elementNames, list, of, quoted } from './french'
import type { Element, Id, Level, Point, Project } from './types'
import { groupBy, known } from './values'

/** Something that goes somewhere when a question is answered, to be told before it is accepted. */
export interface Motion {
  what: Element | Level
  /** Only its top or its bottom. */
  part?: 'le haut' | 'le bas'
  does: { one: string; many: string; how: string }
}

const does = (one: string, many: string, how: string): Motion['does'] => ({ one, many, how })

export const upwards = (by: number) => (by > 0 ? does('monte', 'montent', `de ${distance(by)}`) : does('descend', 'descendent', `de ${distance(by)}`))

export const aside = (by: Point) => does('se déplace', 'se déplacent', `de ${distance(Math.hypot(...by))} vers ${TOWARDS[sectorOf(by)]}`)

/** One side of something goes out or in: `side` is the direction from its middle to that side. */
export const wider = (by: number, side: Point) => (by > 0
  ? does('gagne', 'gagnent', `${distance(by)} ${ON[sectorOf(side)]}`)
  : does('perd', 'perdent', `${distance(by)} ${ON[sectorOf(side)]}`))

const TOWARDS = [
  'la droite', 'le haut à droite du plan', 'le haut du plan', 'le haut à gauche du plan', 'la gauche', 'le bas à gauche du plan', 'le bas du plan', 'le bas à droite du plan',
]
const ON = ['à droite', 'en haut à droite du plan', 'en haut du plan', 'en haut à gauche du plan', 'à gauche', 'en bas à gauche du plan', 'en bas du plan', 'en bas à droite du plan']

const sectorOf = ([x, y]: Point) => (Math.round(Math.atan2(y, x) / (Math.PI / 4)) + 8) % 8

/** "le mur « A » et le mur « B » se déplacent de 15 cm vers la droite, et le niveau « R+1 » monte de 7 cm". */
export function told(project: Project, motions: readonly Motion[]): string {
  const same = groupBy(motions, ({ does: { one, how } }) => `${one} ${how}`)
  const sentences = [...same.values()].map((group) => {
    const { one, many, how } = group[0]!.does
    const levels = group.flatMap(({ what }) => ('elevation' in what ? [what] : []))
    const whole = group.flatMap(({ what, part }) => ('elevation' in what || part ? [] : [what]))
    const names = [
      ...levelNames(project, levels),
      ...(whole.length > 0 ? [elementNames(project, whole)] : []),
      ...group.flatMap(({ what, part }) => (part && !('elevation' in what) ? [`${part} ${of(elementName(project, what))}`] : [])),
    ]
    return `${list(names)} ${group.length > 1 ? many : one} ${how}`
  })
  return [sentences.slice(0, -1).join(', '), ...sentences.slice(-1)].filter(Boolean).join(' et ')
}

/** "le niveau « R+1 » et tous ceux du dessus" says more than a long list. */
function levelNames(project: Project, levels: readonly Level[]): string[] {
  const heightOf = ({ elevation }: Level) => known(elevation) ?? 0
  const [lowest, highest] = [levels.toSorted((a, b) => heightOf(a) - heightOf(b))[0], levels.toSorted((a, b) => heightOf(b) - heightOf(a))[0]]
  if (levels.length < 3) return levels.length > 1 ? [`les niveaux ${list(levels.map(({ name }) => quoted(name)))}`] : levels.map(({ name }) => `le niveau ${quoted(name)}`)
  const all = Object.values(project.levels).filter(({ elevation }) => known(elevation) !== undefined)
  const areAll = (beyond: (level: Level) => boolean) => all.filter(beyond).length === levels.length
  if (areAll((level) => heightOf(level) >= heightOf(lowest!))) return [`le niveau ${quoted(lowest!.name)}`, 'tous ceux du dessus']
  if (areAll((level) => heightOf(level) <= heightOf(highest!))) return [`le niveau ${quoted(highest!.name)}`, 'tous ceux du dessous']
  return levels.map(({ name }) => `le niveau ${quoted(name)}`)
}

export const movedBy = (motions: readonly Motion[]): Id[] => [...new Set(motions.map(({ what }) => what.id))]
