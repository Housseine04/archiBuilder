import type { CroquisAnchor, Id, Point } from '../core/types'
import type { Spot } from '../draw/types'
import { contains, signedArea } from '../plan/polygon'
import type { Place } from './eye'
import type { View } from './scene'
import type { Subject } from './subject'
import type { Target } from './types'

/** Where something stands in the building. Null when it is gone, or when its place is not known. A place in an element stays in it when it moves. */
export function placeOf({ project, shapes, storeys }: Subject, { element: id, at }: CroquisAnchor): Place | null {
  if (id === undefined) return at ?? null
  const element = project.elements[id]
  if (!element) return null
  if (element.type === 'room') {
    const floor = storeys.find(({ storey }) => storey.id === element.storey)
    return at ?? (floor ? [element.at[0], element.at[1], floor.level] : null)
  }
  const box = boxOf(shapes.get(id)?.pieces ?? [])
  if (!box) return at ?? null
  const inside = (k: 0 | 1 | 2) => (at ? Math.min(box.max[k], Math.max(box.min[k], at[k])) : (box.min[k] + box.max[k]) / 2)
  return [inside(0), inside(1), inside(2)]
}

function boxOf(pieces: readonly { positions: Float32Array }[]) {
  const [min, max] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]] as [[number, number, number], [number, number, number]]
  for (const { positions } of pieces) {
    positions.forEach((value, i) => {
      const k = (i % 3) as 0 | 1 | 2
      min[k] = Math.min(min[k], value)
      max[k] = Math.max(max[k], value)
    })
  }
  return min[0] === Infinity ? null : { min, max }
}

/** Between two places of a large surface on which a note can hang, in millimetres. */
const APART = 14
/** A place is in an element when it is this close, in metres. */
const NEAR = 0.01

/** Places all over what is seen of the building, so that a note can hang wherever the Pencil points. */
export function targetsOf({ shapes }: Subject, { planes, eye }: View, onPaper: (point: Point) => Spot): Target[] {
  const boxes = new Map<Id, ReturnType<typeof boxOf>>()
  const has = (id: Id, place: Place) => {
    const box = boxes.get(id) ?? boxOf(shapes.get(id)?.pieces ?? [])
    boxes.set(id, box)
    return box !== null && place.every((value, k) => value > box.min[k]! - NEAR && value < box.max[k]! + NEAR)
  }
  return planes.flatMap(({ plane, rings }) => {
    const own = plane.type === 'ground' ? [] : [...plane.shapes]
    const size = Math.hypot(onPaper([1, 0])[0] - onPaper([0, 0])[0], onPaper([1, 0])[1] - onPaper([0, 0])[1])
    const depthAt = depthOn(plane, eye)
    return rings.filter((ring) => signedArea(ring) !== 0).flatMap((ring): Target[] => {
      const [us, vs] = [ring.map(([u]) => u), ring.map(([, v]) => v)]
      const [minU, maxU, minV, maxV] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)]
      const places = between(minU, maxU, APART / size).flatMap((u) => between(minV, maxV, APART / size).map((v): Point => [u, v]))
      return places.filter((at) => inside(rings, at)).map((at) => {
        const place = depthAt(at)
        const element = own.length > 1 ? own.find((id) => has(id, place)) : own[0]
        return { on: { ...(element && { element }), at: place.map(hundredth) as unknown as Place }, spot: onPaper(at) }
      })
    })
  })
}

const hundredth = (value: number) => Math.round(value * 100) / 100
const between = (from: number, to: number, step: number) => {
  const count = Math.max(1, Math.round((to - from) / step))
  return Array.from({ length: count }, (_, i) => from + ((i + 0.5) * (to - from)) / count)
}
const inside = (rings: readonly Point[][], at: Point) => rings.filter((ring) => contains({ outer: [...ring], holes: [] }, at)).length % 2 === 1

/** The place of a flat surface that is seen at a point of the picture. */
function depthOn({ normal, offset }: View['planes'][number]['plane'], eye: View['eye']): (at: Point) => Place {
  const on = ([x, y, z]: Place) => normal[0] * x + normal[1] * y + normal[2] * z - offset
  return ([u, v]) => {
    const [near, far] = [eye.back([u, v, 0]), eye.back([u, v, 1])]
    const [a, b] = [on(near), on(far)]
    const t = a / (a - b)
    return [near[0] + (far[0] - near[0]) * t, near[1] + (far[1] - near[1]) * t, near[2] + (far[2] - near[2]) * t]
  }
}
