import type { Dig, DigSide, Id, LandMark, Param, Path, Project } from '../../core/types'
import { find, known } from '../../core/values'
import { unknownFrom } from '../heights'
import { SIDE } from './limits'
import { sidesAlongBuilding } from './plan'
import { PLOT, type LandBench, type LandPart, type LandToolId } from './types'

export const NO_PLOT = "Tracez d'abord la limite du terrain."
const NO_LEVEL = "Ajoutez d'abord un étage : ce qui est creusé se mesure depuis un niveau."
export const NO_HOLD = "Choisissez d'abord ce qui tient la terre : un mur, un talus ou rien."

const UNKNOWN: Param = { status: 'unknown' }

const sidesOf = ({ settings: { ground } }: Project): DigSide[] => ground?.digs.flatMap((dig) => (dig.kind === 'well' ? dig.sides : [dig.left, dig.right])) ?? []

/** A side with what the architect gave last for the same hold. Everything else of a new part is unknown, and asked. */
export function sideHeldBy(project: Project, hold: DigSide['hold']): DigSide {
  const isGiven = (side: DigSide) => side.hold === hold && (side.hold === 'nothing' || isKnown(side.hold === 'wall' ? side.thickness : side.angle))
  return sidesOf(project).findLast(isGiven) ?? (hold === 'wall' ? { hold, thickness: UNKNOWN } : hold === 'slope' ? { hold, angle: UNKNOWN } : { hold })
}

const isKnown = (param: Param) => 'global' in param || known(param) !== undefined

const lastWidth = ({ settings: { ground } }: Project): Param =>
  ground?.digs.flatMap((dig) => (dig.kind === 'ramp' && isKnown(dig.width) ? [dig.width] : [])).at(-1) ?? UNKNOWN

/** The next part of the land, or why it cannot be made yet. */
export function partFrom(bench: LandBench, kind: Exclude<LandToolId, 'select'>, id: Id, path: Path): LandPart | { problem: string } {
  const { project } = bench.scene()
  if (kind === 'plot') return { id: PLOT, kind, outline: path }
  if (!project.settings.ground) return { problem: NO_PLOT }
  if (kind === 'well' || kind === 'ramp') return digFrom(bench, kind, id, path)
  const height: LandMark['height'] = { above: bench.choices().above, value: { status: 'unknown' } }
  return kind === 'point' ? { id, kind, at: path.points[0]!, height } : kind === 'line' ? { id, kind, path, height } : { id, kind, outline: path, height }
}

function digFrom(bench: LandBench, kind: Dig['kind'], id: Id, path: Path): Dig | { problem: string } {
  const scene = bench.scene()
  const { project, storey } = scene
  const level = find(project.storeys, storey)?.level
  if (level === undefined) return { problem: NO_LEVEL }
  const { hold } = bench.choices()
  if (hold === null) return { problem: NO_HOLD }
  const side = sideHeldBy(project, hold)
  if (kind === 'ramp') return { id, kind, path, width: lastWidth(project), from: unknownFrom(level), to: unknownFrom(level), left: side, right: side }
  const isHeld = sidesAlongBuilding(scene, path.points, SIDE)
  return { id, kind, outline: path, bottom: unknownFrom(level), sides: path.points.map((_, i) => (isHeld[i] ? { hold: 'nothing' } : side)) }
}
