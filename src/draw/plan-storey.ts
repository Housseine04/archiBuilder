import type { Element, ElementType, Height, Id, Point, Project, Storey } from '../core/types'
import { byId } from '../core/values'
import type { Polygon } from '../plan'
import { heightAbove } from './project'
import type { Spot } from './types'

export type Of<T extends ElementType> = Extract<Element, { type: T }>

/** Where something is compared with the height at which a plan is cut. */
export type Cut = 'cut' | 'below' | 'above' | 'unknown'

/** A storey as one plan shows it: its elements, their heights above its floor, and the way to paper. */
export interface PlanStorey {
  project: Project
  storey: Storey
  /** Height of the cut above the floor. */
  cut: number
  /** Millimetres of paper for one metre. */
  mm: number
  elements: readonly Element[]
  of<T extends ElementType>(type: T, storey?: Id): Of<T>[]
  above(height: Height): number | undefined
  compare(base: Height, top: Height): Cut
  onPaper(points: readonly Point[]): Spot[]
  shape(polygon: Polygon): Polygon
}

export function planStorey(project: Project, storey: Storey, cut: number, mm: number): PlanStorey {
  const elements = Object.values(project.elements).sort(byId)
  const above = (height: Height) => heightAbove(project, height, storey.level)
  const scaled = (points: readonly Point[]) => points.map(([x, y]): Point => [x * mm, y * mm])
  return {
    project, storey, cut, mm, elements, above,
    of: <T extends ElementType>(type: T, on: Id = storey.id) =>
      elements.filter((element): element is Of<T> => element.type === type && element.storey === on),
    compare(base, top) {
      const [low, high] = [above(base), above(top)]
      if (low !== undefined && low > cut) return 'above'
      if (high !== undefined && high <= cut) return 'below'
      return low === undefined || high === undefined ? 'unknown' : 'cut'
    },
    onPaper: scaled,
    shape: ({ outer, holes }) => ({ outer: scaled(outer), holes: holes.map(scaled) }),
  }
}
