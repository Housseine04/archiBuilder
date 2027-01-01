import type { Opening, Point, Project, Wall } from '../../core/types'
import { find, resolve } from '../../core/values'
import { pointAt } from '../../plan'

type Leaf = NonNullable<Opening['leaf']>

export interface Swing {
  leaf: Leaf
  /** As it is seen on the plan: "Charnières à gauche, ouvre vers le haut". */
  name: string
}

/** The direction of the wall under a door, in degrees from +x. While the place of the door is not known, that of the start of the wall. */
export function directionAt(project: Project, door: Opening): number {
  const wall = find(project.elements, door.wall) as Wall
  const { direction: [x, y] } = pointAt(wall.path, (resolve(project, door.position) ?? 0) + (resolve(project, door.width) ?? 0) / 2)
  return (Math.atan2(y, x) * 180) / Math.PI
}

const PLACES = { right: ['à droite', 'vers la droite'], left: ['à gauche', 'vers la gauche'], up: ['en haut', 'vers le haut'], down: ['en bas', 'vers le bas'] } as const

function placeOf([x, y]: Point): keyof typeof PLACES {
  if (Math.abs(x) >= Math.abs(y)) return x > 0 ? 'right' : 'left'
  return y > 0 ? 'up' : 'down'
}

/** Every way for a door to open, in a wall of this direction: hinges at one end, at the other, or two leaves, then the same on the other side. */
export function swingsOf(direction: number): Swing[] {
  const angle = (direction * Math.PI) / 180
  const along = (by: 1 | -1): Point => [Math.cos(angle) * by, Math.sin(angle) * by]
  const across = (by: 1 | -1): Point => [-Math.sin(angle) * by, Math.cos(angle) * by]
  return (['left', 'right'] as const).flatMap((side) => {
    const towards = `ouvre ${PLACES[placeOf(across(side === 'left' ? 1 : -1))][1]}`
    return [
      ...(['start', 'end'] as const).map((hinge): Swing => ({ leaf: { hinge, side }, name: `Charnières ${PLACES[placeOf(along(hinge === 'start' ? -1 : 1))][0]}, ${towards}` })),
      { leaf: { hinge: 'start', side, double: true }, name: `Deux battants, ${towards}` },
    ]
  })
}

/** Two leaves have hinges at both ends. */
export const isSameSwing = (a: Leaf, b: Leaf): boolean => a.side === b.side && (a.double ?? false) === (b.double ?? false) && (a.double === true || a.hinge === b.hinge)

/** What is turned round for several doors, whose walls do not go the same way. */
export const flipped = (leaf: Leaf, what: 'hinge' | 'side'): Leaf =>
  what === 'hinge' ? { ...leaf, hinge: leaf.hinge === 'start' ? 'end' : 'start' } : { ...leaf, side: leaf.side === 'left' ? 'right' : 'left' }
