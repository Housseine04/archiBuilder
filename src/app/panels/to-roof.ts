import type { Command, Element, Project, Wall } from '../../core/types'
import { find, heightOf, known } from '../../core/values'
import { wallShape } from '../../plan'
import { heightsAlong } from '../../roofs'
import { roofsOver, type RoofOver } from '../../shapes/roofs'
import { given } from '../sharing'
import { setAll } from './common'

/** An opening lower than this over a wall is not seen, in metres. */
const CLOSED = 0.01

/**
 * Takes walls up to the ridge of the sloped roof of their storey: it cuts them along its slopes, so nothing stays open between them.
 * There is none for walls that the roof closes already.
 */
export function upToRoof(project: Project, elements: readonly Element[]): Command[] {
  const walls = elements.filter((element): element is Wall => element.type === 'wall')
  const roofs = walls.length === 0 ? [] : roofsOver(project)
  return walls.flatMap((wall) => {
    const [roof] = roofs.filter(({ storey }) => storey === wall.storey).filter((roof) => isOpen(project, wall, roof))
    const level = known(find(project.levels, wall.top.level)!.elevation)
    return roof && level !== undefined ? setAll('elements', [wall], ['top', 'offset'], given(toMillimetre(roof.highest - level))) : []
  })
}

function isOpen(project: Project, wall: Wall, { ceiling }: RoofOver): boolean {
  const [top, shape] = [heightOf(project, wall.top), wallShape(project, wall.id)]
  if (top === undefined || !shape.ok) return false
  const { outer } = shape.outline
  return outer.some((from, i) =>
    heightsAlong(ceiling, from, outer[(i + 1) % outer.length]!).some(({ low, high }) => Math.max(low, high) > top + CLOSED))
}

const toMillimetre = (height: number) => Math.round(height * 1000) / 1000
