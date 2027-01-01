import type { Height, Id, Point, Railing } from '../../core/types'
import { find } from '../../core/values'
import { contains } from '../../plan/polygon'
import { freeEdge } from '../free-edge'
import { ghostsOf } from '../ghost'
import { floorOf, lastOf } from '../heights'
import { JOINED } from '../limits'
import { middleOf } from '../plane'
import type { Scene } from '../scene'
import type { MakeTool, View } from '../tool'
import { createTrace } from '../trace'
import type { Touch } from '../types'

/** A railing by its line, or along the free edge of a floor. */
export const railingTool: MakeTool = (bench) => {
  const trace = createTrace(bench, { least: 3, stroke: 'line' })

  const make = (points: readonly Point[], id: Id): Railing => {
    const scene = bench.scene()
    return { id, type: 'railing', storey: scene.storey, path: { points: [...points] }, base: floorUnder(scene, points) ?? lastOf(scene, 'railing')?.base ?? floorOf(scene), ...bench.choices().railing }
  }

  function keep(points: readonly Point[]) {
    const railing = make(points, bench.id('railing'))
    if (!bench.put('Tracer le garde-corps', [railing])) return
    trace.clear()
    bench.select([railing.id])
  }

  function finish() {
    if (trace.points().length >= 2) keep(trace.points())
    else trace.clear()
  }

  /** The edge under the hand, unless the hand is on one of its corners: a line starts there. */
  function edge(): [Point, Point] | null {
    const held = trace.held()
    if (!held || held.to === 'end' || trace.points().length > 0 || trace.stroke()) return null
    return freeEdge(bench.scene(), held.at)
  }

  return {
    view(): View {
      const [stroke, along] = [trace.stroke(), edge()]
      const points = stroke ? [stroke.from.at, stroke.to.at] : along ?? trace.ahead()
      const { overlay, entries } = trace.view()
      const isDrawing = trace.points().length > 0 || stroke !== null
      const hint = stroke ? 'Relâchez pour poser le garde-corps.'
        : along ? 'Touchez pour suivre le bord de la dalle, ou glissez pour tracer une ligne.'
          : isDrawing ? 'Touchez le point suivant, ou deux fois le dernier pour finir.' : "Touchez le bord libre d'une dalle, ou le départ du garde-corps."
      return { isDrawing, overlay: [...(points.length > 1 ? ghostsOf(bench.scene(), [make(points, 'new-railing')]) : []), ...overlay], entries, hint }
    },
    hover: trace.hover,
    down: trace.down,
    move: trace.move,
    up(touch: Touch) {
      const along = edge()
      const given = trace.up(touch)
      if (typeof given === 'object') keep([given.from, given.to])
      else if (given === 'finished') finish()
      else if (given === 'closed') keep([...trace.points(), trace.points()[0]!])
      else if (along && trace.points().length === 1) keep(along)
    },
    abandon: trace.abandon,
    type: trace.type,
    finish,
    back: trace.back,
    changed() {},
  }
}

/** The top of the floor that carries a line: in a split level, it is not always that of the storey. */
function floorUnder(scene: Scene, [from, to]: readonly Point[]): Height | undefined {
  if (!from || !to) return undefined
  const under = scene.placed.find(({ type, body }) => type === 'slab' && body !== null && contains(body, middleOf(from, to), JOINED))
  const floor = under && find(scene.project.elements, under.id)
  return floor?.type === 'slab' ? floor.top : undefined
}
