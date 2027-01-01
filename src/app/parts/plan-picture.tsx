import { useEffect, useState } from 'react'
import type { Id, Point, Project } from '../../core/types'
import { flatten, storeyPlan, type Polygon } from '../../plan'

/** A plan without any text, in metres. y goes down, as in a picture. */
export interface PlanLines {
  left: number
  top: number
  width: number
  height: number
  /** Paths of an SVG: the walls, their openings, and everything that is only a line. */
  solid: string
  gaps: string
  lines: string
}

/** White space around the plan, as a part of its longest side. */
const EDGE = 0.06

const kept = new WeakMap<Project, Map<Id, PlanLines | null>>()

/** The walls of a storey as they are drawn, small. Null while there are none. */
export function planLines(project: Project, storey: Id): PlanLines | null {
  const known = kept.get(project) ?? new Map<Id, PlanLines | null>()
  kept.set(project, known)
  const lines = known.get(storey) ?? made(project, storey)
  known.set(storey, lines)
  return lines
}

function made(project: Project, storey: Id): PlanLines | null {
  const { walls } = storeyPlan(project, storey)
  const [solid, openings, lines]: [Point[][], Point[][], Point[][]] = [[], [], []]
  const ringsOf = ({ outer, holes }: Polygon) => [outer, ...holes].map((ring) => [...ring])
  for (const element of Object.values(project.elements)) {
    if (element.storey !== storey) continue
    const shape = element.type === 'wall' ? walls.get(element.id) : undefined
    if (shape?.ok) {
      solid.push(...ringsOf(shape.outline))
      openings.push(...[...shape.openings, ...shape.incomplete].flatMap(({ polygon }) => ringsOf(polygon)))
    } else if ('path' in element) lines.push(flatten(element.path, false))
    else if (element.type === 'slab' || element.type === 'roof') lines.push(closed(flatten(element.outline, true)))
  }
  const all = [...solid, ...lines].flat()
  if (all.length === 0) return null
  const [xs, ys] = [all.map(([x]) => x), all.map(([, y]) => -y)]
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const edge = Math.max(right - left, bottom - top) * EDGE
  return {
    left: left - edge, top: top - edge, width: right - left + 2 * edge, height: bottom - top + 2 * edge,
    solid: solid.map((ring) => written(ring, true)).join(''),
    gaps: openings.map((ring) => written(ring, true)).join(''),
    lines: lines.map((points) => written(points, false)).join(''),
  }
}

const closed = (points: Point[]) => (points[0] ? [...points, points[0]] : points)
const written = (points: readonly Point[], isClosed: boolean) => `M${points.map(([x, y]) => `${x.toFixed(3)} ${(-y).toFixed(3)}`).join('L')}${isClosed ? 'Z' : ''}`

/** The storey that says most about a building in one picture: the ground floor, or the first one that has something. */
export function storeyToShow(project: Project): Id | null {
  const floors = Object.values(project.storeys).sort((a, b) => Math.abs(a.order) - Math.abs(b.order) || b.order - a.order)
  const drawn = new Set(Object.values(project.elements).filter(({ type }) => type === 'wall').map(({ storey }) => storey))
  return (floors.find(({ id }) => drawn.has(id)) ?? floors[0])?.id ?? null
}

/** Calculated once the list is on the screen, one after the other. */
export function PlanPicture({ project }: { project: Project | null }) {
  const [plan, setPlan] = useState<PlanLines | null>(null)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const storey = project && storeyToShow(project)
      setPlan(storey ? planLines(project, storey) : null)
    })
    return () => clearTimeout(timer)
  }, [project])
  if (!plan) return null
  return (
    <svg className="plan-picture" viewBox={`${plan.left} ${plan.top} ${plan.width} ${plan.height}`} aria-hidden="true">
      <PlanShape plan={plan} />
    </svg>
  )
}

export const PlanShape = ({ plan }: { plan: PlanLines }) => (
  <><path className="plan-lines" d={plan.lines} /><path className="plan-solid" d={plan.solid} /><path className="plan-gaps" d={plan.gaps} /></>
)
