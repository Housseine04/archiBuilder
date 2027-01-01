import { squareMetres } from '../../core/french'
import type { Id, Limit, Point } from '../../core/types'
import { area, type Polygon } from '../../plan'
import { arrange, edgesOf } from '../../plan/arrangement'
import { contains } from '../../plan/polygon'
import { ghostsOf } from '../ghost'
import { JOINED } from '../limits'
import { from as going, gap, leftOf, middleOf, nearestOn, towards } from '../plane'
import type { Scene } from '../scene'
import type { MakeTool, View } from '../tool'
import { createTrace } from '../trace'
import type { Touch } from '../types'

/** How far from the line one looks at the place on each side of it, in metres. */
const BESIDE = 0.02

const START = 'Touchez un mur : la limite part de là.'
const NEXT = "Menez la limite jusqu'à un autre mur, avec un coude où il en faut un."
const LOOSE = 'La limite ne sépare encore rien : menez-la jusqu’à un mur, ou touchez deux fois le dernier point.'

/** The line where a room ends without a wall. Drawn from a wall, it is done as soon as it comes to another one. */
export const limitTool: MakeTool = (bench) => {
  const trace = createTrace(bench, { least: 3, stroke: 'line' })

  const make = (points: readonly Point[], id: Id): Limit => ({ id, type: 'limit', storey: bench.scene().storey, path: { points: [...points] } })

  function keep(points: readonly Point[]) {
    const limit = make(points, bench.id('limit'))
    if (!bench.put('Tracer la limite', [limit])) return
    trace.clear()
    bench.select([limit.id])
  }

  const isDone = (points: readonly Point[]) => points.length > 1 && [points[0]!, points.at(-1)!].every((at) => isHeld(bench.scene(), at))

  function finish() {
    if (trace.points().length > 1) keep(trace.points())
    else trace.clear()
  }

  return {
    view(): View {
      const stroke = trace.stroke()
      const points = stroke ? [stroke.from.at, stroke.to.at] : trace.ahead()
      const { overlay, entries } = trace.view()
      const isLine = points.length > 1
      const places = isLine ? separated(bench.scene(), points) : []
      const isMeasured = bench.scene().project.settings.areaRule !== null
      return {
        isDrawing: points.length > 0, entries,
        overlay: [...(isLine ? ghostsOf(bench.scene(), [make(points, 'new-limit')]) : []), ...overlay],
        hint: !isLine ? (points.length > 0 ? NEXT : START)
          : places.length < 2 ? LOOSE
            : isMeasured ? `La limite sépare deux espaces : ${places.map((place) => squareMetres(area(place))).join(' et ')}.` : 'La limite sépare deux espaces.',
      }
    },
    hover: trace.hover,
    down: trace.down,
    move: trace.move,
    up(touch: Touch) {
      const given = trace.up(touch)
      if (typeof given === 'object') {
        trace.add(given.from)
        trace.add(given.to)
      }
      if (given === 'finished') finish()
      else if (given === 'closed') keep([...trace.points(), trace.points()[0]!])
      else if (given !== 'nothing' && isDone(trace.points())) finish()
    },
    abandon: trace.abandon,
    type(field, value) {
      const problem = trace.type(field, value)
      if (problem === null && field === 'length' && isDone(trace.points())) finish()
      return problem
    },
    finish,
    back: trace.back,
    changed() {},
  }
}

/** Whether a line that comes here closes something: on a wall, on the edge of a floor, on a railing or on another limit. */
function isHeld(scene: Scene, at: Point): boolean {
  return [...scene.outlines().values()].some((wall) => contains(wall, at, JOINED))
    || scene.faces().some(({ from, to }) => nearestOn(at, from, to).gap <= JOINED)
    || scene.placed.some(({ type, line }) => (type === 'wall' || type === 'limit' || type === 'railing')
      && line.slice(1).some((to, i) => nearestOn(at, line[i]!, to).gap <= JOINED))
}

/** The closed places on the two sides of a line that divides one: none, or two. */
function separated(scene: Scene, points: readonly Point[]): Polygon[] {
  for (const [i, to] of points.slice(1).entries()) {
    const from = points[i]!
    if (gap(from, to) <= JOINED) continue
    const middle = middleOf(from, to)
    const whole = scene.spaceAt('interior', middle) ?? scene.spaceAt('terrace', middle)
    if (!whole) continue
    const across = leftOf(towards(from, to))
    const { faceAt } = arrange([...edgesOf(whole), { points: reaching(points), closed: false }])
    const [left, right] = [faceAt(going(middle, across, BESIDE)), faceAt(going(middle, across, -BESIDE))]
    if (left && right && Math.abs(area(left) + area(right) - area(whole)) < 1e-3) return [left, right]
  }
  return []
}

/** The same line, a little past its ends, as the rooms take it. */
function reaching(points: readonly Point[]): Point[] {
  const [first, second, before, last] = [points[0]!, points[1]!, points.at(-2)!, points.at(-1)!]
  return [going(first, towards(second, first), JOINED), ...points.slice(1, -1), going(last, towards(before, last), JOINED)]
}
