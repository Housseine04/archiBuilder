import { storeysOf } from '../core/storeys'
import type { Id, Project } from '../core/types'
import { find } from '../core/values'
import type { Shape } from '../shapes/types'
import { across, type View } from './faces'
import type { Look } from './look'
import { line, words, type Box } from './paper'
import { visibleParts } from './places'
import type { Sight } from './sight'
import { textWidth } from './text'
import type { Mark, Spot } from './types'
import type { LeftOut, Place } from './unknown'

/** On paper, in millimetres: from a stroke to its name, from the drawing to the first line of a storey that is missing, and from one to the next. */
const BESIDE = 1
const ABOVE = 4
const ROW = 6
const HOOK = 2

/** The name of an opening that waits for a value, in the middle of what is seen of its place. In metres. */
export interface WaitingName {
  text: string
  box: Box
}

export const waitingNames = (project: Project, missing: readonly LeftOut[], places: ReadonlyMap<Id, Place>, view: View, sight: Pick<Sight, 'visible'>): WaitingName[] =>
  missing.flatMap(({ id }) => {
    const [place, text] = [places.get(id), find(project.elements, id)?.name]
    const seen = place && text ? visibleParts(place, view, sight).flat() : []
    if (!text || seen.length === 0) return []
    const [us, vs] = [seen.map(([u]) => u), seen.map(([, v]) => v)]
    return [{ text, box: { minX: Math.min(...us), maxX: Math.max(...us), minY: Math.min(...vs), maxY: Math.max(...vs) } }]
  })

/** In its opening when it has room there, or else beside it. In a section, where walls are cut, only in it. */
export const nameMarks = (names: readonly WaitingName[], mm: number, { font, size: { label } }: Look, isSection = false): Mark[] => names.flatMap(({ text, box: { minX, maxX, minY, maxY } }) => {
  const y = ((minY + maxY) / 2) * mm - label * 0.36
  const isInside = (maxX - minX) * mm > textWidth(text, label, { font }) + 2 * BESIDE
  return isInside ? [words('incomplete', [((minX + maxX) / 2) * mm, y], text, label, { font })]
    : isSection ? [] : [words('incomplete', [maxX * mm + BESIDE, y], text, label, { align: 'left', font })]
})

/** A line above the building for each storey with walls that wait for a value: without it the building would look finished, and lower than it is. */
export function absentWalls(project: Project, missing: readonly LeftOut[], shapes: ReadonlyMap<Id, Shape>, view: View, building: Box, mm: number, { font, size: { level } }: Look): Mark[] {
  const all = missing.flatMap(({ id }) => {
    const [element, outline] = [find(project.elements, id), shapes.get(id)?.outline]
    return element?.type === 'wall' && outline ? [{ storey: element.storey, ends: outline.polygon.outer.map(across(view)) }] : []
  })
  return storeysOf(project).filter(({ id }) => all.some(({ storey }) => storey === id)).flatMap(({ id, name }, row): Mark[] => {
    const walls = all.filter(({ storey }) => storey === id)
    const ends = walls.flatMap((wall) => wall.ends)
    const [left, right, y] = [Math.min(...ends) * mm, Math.max(...ends) * mm, building.maxY + ABOVE + row * (ROW + level)]
    const hook = (x: number): Spot => [x, y - HOOK]
    return [
      line('incomplete', [hook(left), [left, y], [right, y], hook(right)]),
      words('incomplete', [(left + right) / 2, y + BESIDE], `${name} : ${walls.length === 1 ? '1 mur non dessiné' : `${walls.length} murs non dessinés`}, une valeur manque`, level, { font }),
    ]
  })
}
