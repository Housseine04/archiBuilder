import type { Element, Id, Opening, Point, Project, Settings } from '../src/core/types'
import { assembly, known, loop, opening, room, storey } from './plan-building'

/** On the wall that starts at a corner of the room, at a distance from that corner. The corners run anticlockwise. */
export type Hole = [kind: 'door' | 'window' | 'bay' | 'void', wall: number, at: number, width: number, more?: Partial<Opening>]

const KINDS: Record<Hole[0], Partial<Opening>> = {
  door: { kind: 'door', sill: known(0), height: known(2.1), leaf: { hinge: 'start', side: 'left' } },
  window: { kind: 'window', sill: known(0.95), height: known(1.25) },
  bay: { kind: 'glazed', sill: known(0), height: known(2.3) },
  void: { kind: 'void', sill: known(0), height: known(2.3) },
}

/** A room by its inner corners, with walls of 0.20 m around it. */
export function roomWith(id: Id, name: string, corners: Point[], holes: Hole[], more: { use?: 'terrace'; at?: Point } = {}): Element[] {
  const middle: Point = [corners.reduce((sum, [x]) => sum + x, 0) / corners.length, corners.reduce((sum, [, y]) => sum + y, 0) / corners.length]
  return [
    ...loop(corners, 'wall', 'left', `${id}-w`),
    ...holes.map(([kind, wall, at, width, own], i) => opening(`${id}-${kind}${i + 1}`, `${id}-w${wall}`, known(at), known(width), { ...KINDS[kind], ...own })),
    { ...room(id, more.at ?? middle, more.use), name } as Element,
  ]
}

export const box = (width: number, depth: number, [x, y]: Point = [0, 0]): Point[] => [[x, y], [x + width, y], [x + width, y + depth], [x, y + depth]]

/** An invented storey of 2.70 m. */
export function building(elements: Element[], settings: Partial<Settings> = {}): Project {
  const project = storey([assembly('wall', 0.2)], elements.map((element) => (element.type === 'wall' ? { ...element, top: { level: 'top' } } : element)))
  return {
    ...project,
    levels: { level: { id: 'level', name: 'RDC', elevation: known(0) }, top: { id: 'top', name: 'Plafond', elevation: known(2.7) } },
    settings: { ...project.settings, ...settings },
  }
}
