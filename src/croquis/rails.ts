import { heightOf, resolve } from '../core/values'
import { flatten } from '../plan'
import type { Place } from './eye'
import type { Subject } from './subject'
import type { Weight } from './tools'

/** Between two uprights, in metres. A croquis does not draw every bar. */
const APART = 0.55

/** Railings that one sees through, as the few lines that an architect draws: both rails and some uprights. */
export function railsOf({ project }: Subject): { from: Place; to: Place; weight: Weight }[] {
  return Object.values(project.elements).flatMap((element) => {
    if (element.type !== 'railing' || element.style === 'solid') return []
    const [base, height] = [heightOf(project, element.base), resolve(project, element.height)]
    if (base === undefined || height === undefined) return []
    const points = flatten(element.path, false)
    return points.slice(1).flatMap((to, i) => {
      const from = points[i]!
      const at = (t: number, z: number): Place => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, base + z]
      const count = Math.max(1, Math.round(Math.hypot(to[0] - from[0], to[1] - from[1]) / (element.style === 'glass' ? APART * 3 : APART)))
      return [
        { from: at(0, height), to: at(1, height), weight: 'edge' as const },
        { from: at(0, 0.08), to: at(1, 0.08), weight: 'thin' as const },
        ...Array.from({ length: count + 1 }, (_, k) => ({ from: at(k / count, 0), to: at(k / count, height), weight: 'thin' as const })),
      ]
    })
  })
}
