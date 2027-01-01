import { clean, heightOf, resolve } from '../../core/values'
import { capital, metres } from '../../core/french'
import { flightsOf } from '../../core/stairs'
import type { Id, Point, Stair } from '../../core/types'
import { ghostsOf } from '../ghost'
import { halfWidth } from '../scene'
import type { MakeTool, View } from '../tool'
import { createTrace } from '../trace'

const NO_CHOICE = "Choisissez d'abord le départ et l'arrivée de l'escalier."

/** A stair by its centre line, from the first riser to the arrival. */
export const stairTool: MakeTool = (bench) => {
  const trace = createTrace(bench, { least: null, stroke: 'line', beside: () => halfWidth(bench.scene().project, bench.choices().stair) })

  function make(points: readonly Point[], id: Id): Stair | null {
    const choice = bench.choices().stair
    return choice && { id, type: 'stair', storey: bench.scene().storey, path: { points: [...points] }, ...choice }
  }

  function keep(points: readonly Point[]) {
    const stair = make(points, bench.id('stair'))
    if (!stair) return bench.refuse(NO_CHOICE)
    if (!bench.put("Tracer l'escalier", [stair])) return
    trace.clear()
    bench.select([stair.id])
  }

  function finish() {
    if (trace.points().length >= 2) keep(trace.points())
    else trace.clear()
  }

  /** Its risers and its going, for information. */
  function figures(stair: Stair): string {
    const { project } = bench.scene()
    const [risers, width] = [resolve(project, stair.risers), resolve(project, stair.width)]
    const [from, to] = [heightOf(project, stair.from), heightOf(project, stair.to)]
    if (risers === undefined) return 'Le nombre de contremarches reste à préciser.'
    const rise = from === undefined || to === undefined ? '' : ` de ${metres(clean((to - from) / risers))}`
    const shared = risers < 2 ? undefined : flightsOf(stair, width ?? 0, risers)
    const going = shared === undefined ? '' : 'reason' in shared ? `, mais ${shared.reason}` : `, giron de ${metres(shared.going)}`
    return `${risers} contremarches${rise}${going}.`
  }

  return {
    view(): View {
      const stroke = trace.stroke()
      const points = stroke ? [stroke.from.at, stroke.to.at] : trace.ahead()
      const stair = points.length > 1 ? make(points, 'new-stair') : null
      const { overlay, entries } = trace.view()
      const isDrawing = trace.points().length > 0 || stroke !== null
      const hint = !bench.choices().stair ? NO_CHOICE
        : stair ? `${capital(figures(stair))} ${stroke ? 'Relâchez pour poser.' : "Touchez l'angle suivant, ou deux fois l'arrivée pour finir."}`
          : isDrawing ? "Touchez l'angle suivant, ou l'arrivée." : 'Touchez le milieu de la première marche.'
      return { isDrawing, overlay: [...(stair ? ghostsOf(bench.scene(), [stair]) : []), ...overlay], entries, hint }
    },
    hover: trace.hover,
    down(touch) {
      if (!bench.choices().stair) return bench.refuse(NO_CHOICE)
      trace.down(touch)
    },
    move: trace.move,
    up(touch) {
      const given = trace.up(touch)
      if (typeof given === 'object') keep([given.from, given.to])
      else if (given === 'finished') finish()
    },
    abandon: trace.abandon,
    type: trace.type,
    finish,
    back: trace.back,
    changed() {},
  }
}
