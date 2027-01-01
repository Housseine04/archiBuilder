import type { Opening, Point, Wall } from '../../core/types'
import { find, resolve } from '../../core/values'
import { symbolOf } from '../../draw/furniture'
import { line } from '../../draw/paper'
import type { PlanStorey } from '../../draw/plan-storey'
import type { PlanStructure } from '../../draw/plan-walls'
import { isMissing } from '../../draw/project'
import { ringsOf } from '../../draw/region'
import type { Mark } from '../../draw/types'
import { flatten, pathLength, pointAt } from '../../plan'
import { ribbon, stationsOf } from '../../shapes/ribbon'
import { COLOUR } from './constants'
import type { Label } from './picture'

/** What the sheets leave out because a value is missing. On the board it stays in sight, where it is known to be. */
export function waitingOf({ project, of, onPaper, shape }: PlanStorey, { walls, thin }: PlanStructure): { marks: Mark[]; labels: Label[] } {
  const marks: Mark[] = []
  const labels: Label[] = []
  const unknownAt = (at: Point) => labels.push({ at, text: '?', look: 'unknown', isIncomplete: true })

  for (const { at, shape: { outline } } of walls) {
    if (at === 'unknown') marks.push({ kind: 'area', ink: 'finish', rings: ringsOf(shape(outline)), colour: COLOUR.waiting })
  }

  const cut = new Set(walls.flatMap(({ shape }) => [...shape.openings, ...shape.incomplete].map(({ id }) => id)))
  for (const opening of of('opening')) {
    const wall = find(project.elements, opening.wall)
    if (cut.has(opening.id) || wall?.type !== 'wall') continue
    const place = placeOf(opening, wall)
    if (place && thin.includes(wall)) marks.push(line('incomplete', onPaper(stationsOf(wall.path, place.from, place.to).map(({ at }) => at))))
    unknownAt(pointAt(wall.path, place ? (place.from + place.to) / 2 : positionOf(opening) ?? pathLength(wall.path) / 2).at)
  }

  for (const element of [...of('slab'), ...of('roof'), ...of('footing'), ...of('lift'), ...of('pillar')]) {
    const isCutShort = element.type === 'footing' && element.extent === 'unknown'
    if (isCutShort || isMissing(project, element)) marks.push(line('incomplete', onPaper(flatten(element.outline, true)), true))
  }
  for (const { path, ...railing } of of('railing')) {
    if (isMissing(project, { path, ...railing })) marks.push(line('incomplete', onPaper(flatten(path, false))))
  }
  for (const stair of of('stair')) {
    const width = resolve(project, stair.width)
    const band = width !== undefined && resolve(project, stair.risers) === undefined && ribbon(stair.path, 0, pathLength(stair.path), width / 2, -width / 2)
    if (band) marks.push(line('incomplete', onPaper(band.outer), true))
  }
  for (const item of of('item')) if (!symbolOf(item)) unknownAt(item.at)
  return { marks, labels }

  function positionOf(opening: Opening) {
    return resolve(project, opening.position)
  }
  function placeOf(opening: Opening, wall: Wall): { from: number; to: number } | null {
    const [from, width, length] = [positionOf(opening), resolve(project, opening.width), pathLength(wall.path)]
    return from === undefined || width === undefined || from >= length ? null : { from, to: Math.min(length, from + width) }
  }
}
