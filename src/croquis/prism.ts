import { ShapeUtils, Vector2 } from 'three'
import type { Point } from '../core/types'
import { signedArea, type Polygon } from '../plan/polygon'
import type { Volume } from './eye'

/** An upright volume on a shape of the plan, for a croquis only. Its top is flat, or follows a slope. */
export function prism({ outer, holes }: Polygon, low: number, high: number | ((place: Point) => number), id: string): Volume {
  const heightAt = typeof high === 'number' ? () => high : high
  const rings = [turned(outer, 1), ...holes.map((hole) => turned(hole, -1))]
  const points = rings.flat()
  const count = points.length
  const laid = rings.map((ring) => ring.map(([x, y]) => new Vector2(x, y)))
  const indices = ShapeUtils.triangulateShape(laid[0]!, laid.slice(1)).flatMap(([a, b, c]) => {
    const [p, q] = signedArea([points[a!]!, points[b!]!, points[c!]!]) > 0 ? [b!, c!] : [c!, b!]
    return [a! + count, p + count, q + count, a!, q, p]
  })
  let start = 0
  for (const ring of rings) {
    ring.forEach((_, i) => {
      const [a, b] = [start + i, start + ((i + 1) % ring.length)]
      indices.push(a, b, b + count, a, b + count, a + count)
    })
    start += ring.length
  }
  return {
    id, type: 'slab', role: 'body', finish: null, look: 'solid ',
    positions: new Float32Array([() => low, heightAt].flatMap((height) => points.flatMap(([x, y]) => [x, y, height([x, y])]))), indices: new Uint32Array(indices),
  }
}

const turned = (ring: readonly Point[], way: 1 | -1): readonly Point[] => (signedArea(ring) * way > 0 ? ring : [...ring].reverse())
