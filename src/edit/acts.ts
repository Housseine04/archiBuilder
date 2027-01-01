import { capital } from '../core/french'
import type { Command, Element, Id, Opening, Point, SectionLine } from '../core/types'
import { find, resolve } from '../core/values'
import { commandsFor, given, sectionCommands } from './change'
import { pierced, withoutHole } from './holes'
import { COPY } from './limits'
import { centreOf } from './moving/shift'
import { shifter } from './moving/grab'
import { rotated, shifted, shiftedLine } from './moving/rings'
import { openingProblem, reversed, reversedPath, spansOn } from './openings'
import { turned } from './plane'
import type { Scene } from './scene'
import { cornersSeen } from './seen'
import { nextName } from './tools/section'
import { holeWords, namesOf, theElement } from './words'

/** One step on what is selected, or the reason why there is none. */
export type Act = { label: string; commands: Command[]; select?: readonly Id[] } | { problem: string }

const NOTHING: Act = { problem: "Choisissez d'abord un élément." }

const chosen = ({ project }: Scene, selected: readonly Id[]) => ({
  elements: selected.flatMap((id) => find(project.elements, id) ?? []),
  sections: selected.flatMap((id) => find(project.sections, id) ?? []),
})

export function removal(scene: Scene, selected: readonly Id[]): Act {
  const { elements, sections } = chosen(scene, selected)
  if (selected.length === 0) return NOTHING
  const own = new Set(selected)
  // Openings disappear with their wall.
  const commands = [
    ...elements.filter((element) => element.type !== 'opening' || !own.has(element.wall)).map(({ id }): Command => ({ do: 'remove', from: 'elements', id })),
    ...sections.map(({ id }): Command => ({ do: 'remove', from: 'sections', id })),
  ]
  return { label: `Supprimer ${namesOf(scene.project, selected)}`, commands, select: [] }
}

/** Takes away one hole of a floor, a roof or a footing. */
export function closing(scene: Scene, selected: readonly Id[], index: number): Act {
  const element = pierced(scene, selected)
  if (!element) return NOTHING
  const commands = commandsFor(scene.project, [withoutHole(element, index)])
  // The sides of a roof exist as long as its holes: they are counted again first.
  const isHoles = (command: Command) => command.do === 'set' && 'field' in command && command.field[0] === 'holes'
  return { label: holeWords(element.type).remove, commands: [...commands.filter((one) => !isHoles(one)), ...commands.filter(isHoles)], select: selected }
}

export function copy(scene: Scene, selected: readonly Id[], idOf: (kind: string) => Id): Act {
  const { elements, sections } = chosen(scene, selected)
  if (selected.length === 0) return NOTHING
  const { project } = scene
  const by: Point = [COPY, -COPY]
  const walls = new Map(elements.flatMap((element) => (element.type === 'wall' ? [[element.id, idOf('wall')] as const] : [])))
  const made: Element[] = []
  for (const element of elements) {
    if (element.type === 'opening') {
      if (walls.has(element.wall)) continue
      const beside = besideOpening(scene, element, made)
      if (!beside) return { problem: `Il n'y a plus de place pour ${theElement(element)} sur ce mur.` }
      made.push({ ...beside, id: idOf('opening') })
      continue
    }
    made.push({ ...shifted(element, by), id: walls.get(element.id) ?? idOf(element.type) })
    if (element.type !== 'wall') continue
    for (const opening of scene.openings.get(element.id) ?? []) made.push({ ...opening, id: idOf('opening'), wall: walls.get(element.id)! })
  }
  const names = Object.values(project.sections).map(({ name }) => name)
  const lines = sections.map((line): SectionLine => {
    const name = nextName(names)
    names.push(name)
    return { ...shiftedLine(line, by), id: idOf('section'), name }
  })
  const added = [...made.filter((element) => element.type !== 'opening' || ![...walls.values()].includes(element.wall)), ...lines]
  return {
    label: `Dupliquer ${namesOf(project, selected)}`, select: added.map(({ id }) => id),
    commands: [...commandsFor(project, made), ...lines.flatMap((line) => sectionCommands(project, line))],
  }
}

/** The same opening where its wall is free: just after it, or else further along. */
function besideOpening(scene: Scene, opening: Opening, made: readonly Element[]): Opening | null {
  const place = scene.walls.get(opening.wall)
  const [from, width] = [resolve(scene.project, opening.position), resolve(scene.project, opening.width)]
  if (!place || from === undefined || width === undefined) return null
  const taken = [
    ...spansOn(scene, opening.wall),
    ...made.flatMap((other) => (other.type === 'opening' && other.wall === opening.wall ? [{ from: resolve(scene.project, other.position)!, to: resolve(scene.project, other.position)! + width }] : [])),
  ]
  const corners = cornersSeen(scene, place)
  const starts = [...taken.map(({ to }) => to).sort((a, b) => (a < from ? 1 : 0) - (b < from ? 1 : 0) || a - b), corners.from]
  const isFree = (start: number) => start + width <= corners.to + 1e-4 && taken.every((one) => start >= one.to - 1e-4 || start + width <= one.from + 1e-4)
  const start = starts.find(isFree)
  if (start === undefined) return null
  const next = { ...opening, position: given(start) }
  return openingProblem(scene, place, next) ? null : next
}

export function nudge(scene: Scene, selected: readonly Id[], by: Point): Act {
  const { elements, sections } = chosen(scene, selected)
  if (selected.length === 0) return NOTHING
  const { elements: moved, sections: lines, problem } = shifter(scene, elements, sections)(by)
  if (problem) return { problem }
  return { label: `Déplacer ${namesOf(scene.project, selected)}`, commands: [...commandsFor(scene.project, moved), ...lines.flatMap((line) => sectionCommands(scene.project, line))] }
}

/** Around the middle of what is selected. */
export function rotation(scene: Scene, selected: readonly Id[], degrees: number): Act {
  const { elements, sections } = chosen(scene, selected)
  if (selected.length === 0) return NOTHING
  const turning = elements.filter(({ type }) => type !== 'opening')
  if (turning.length + sections.length === 0) return { problem: 'Une ouverture ne tourne pas : elle suit son mur.' }
  const centre = centreOf([
    ...scene.placed.flatMap(({ id, body, line }) => (turning.some((one) => one.id === id) ? body?.outer ?? line : [])),
    ...sections.flatMap(({ from, to }) => [from, to]),
  ])
  const [only] = turning
  // An item turns around its own place, whatever its shape.
  const around = only?.type === 'item' && turning.length + sections.length === 1 ? only.at : centre
  const lines = sections.map((line): SectionLine => ({ ...line, from: turned(line.from, around, degrees), to: turned(line.to, around, degrees) }))
  return {
    label: `Tourner ${namesOf(scene.project, selected)}`,
    commands: [...commandsFor(scene.project, turning.map((element) => rotated(element, around, degrees))), ...lines.flatMap((line) => sectionCommands(scene.project, line))],
  }
}

export function reversal(scene: Scene, selected: readonly Id[], what: 'hinge' | 'side' | 'direction'): Act {
  const { elements, sections } = chosen(scene, selected)
  if (selected.length === 0) return NOTHING
  const { project } = scene
  const next = elements.flatMap((element): Element[] => {
    if (element.type === 'opening' && element.kind === 'door' && what !== 'direction') {
      const leaf = element.leaf ?? { hinge: 'start', side: 'left' }
      return [{ ...element, leaf: what === 'hinge' ? { ...leaf, hinge: leaf.hinge === 'start' ? 'end' : 'start' } : { ...leaf, side: leaf.side === 'left' ? 'right' : 'left' } }]
    }
    if (element.type === 'wall' && what !== 'hinge') return reversed(project, element, scene.openings.get(element.id) ?? [])
    return element.type === 'stair' && what !== 'hinge' ? [{ ...element, path: reversedPath(element.path) }] : []
  })
  const lines = what === 'hinge' ? [] : sections.map((line): SectionLine => ({ ...line, from: line.to, to: line.from }))
  if (next.length + lines.length === 0) {
    const name = capital(namesOf(project, selected.slice(0, 1)))
    return { problem: what === 'hinge' ? `${name} n'a pas de charnière.` : `${name} ne se retourne pas.` }
  }
  const label = what === 'hinge' ? 'Changer la charnière' : `Retourner ${namesOf(project, selected)}`
  return { label, commands: [...commandsFor(project, next), ...lines.flatMap((line) => sectionCommands(project, line))] }
}
