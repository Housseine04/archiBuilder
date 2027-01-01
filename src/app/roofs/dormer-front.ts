import type { Param, Point, Project, RoofDormer } from '../../core/types'
import { resolve } from '../../core/values'

/** The size of the picture of its front, in its own units. */
export const FRONT = { width: 340, height: 210, left: 52, right: 52, top: 20, foot: 34 }
/** As parts of the front, or of its window. */
const FACE = { width: 1, height: 1.1, walls: 0.1, slope: 35, position: 0.25, sill: 0.25, opening: 0.5, tall: 0.5 }

export type FrontName = 'width' | 'height' | 'walls' | 'position' | 'sill' | 'opening' | 'tall'

export interface DormerFront {
  /** In the units of the picture, y downwards: the front, its walls, its own roof and its window. */
  face: Point[]
  cheeks: [Point[], Point[]]
  roof: Point[]
  window: Point[] | null
  /** Uprights and bars of the window. */
  bars: Array<readonly [Point, Point]>
  waiting: ReadonlySet<FrontName>
  measures: Record<FrontName, { from: Point; to: Point; value: number | null }>
}

/** A dormer seen from outside, with the figures of its front. What is unknown is drawn all the same, and named in `waiting`. */
export function frontOf(project: Project, dormer: RoofDormer): DormerFront {
  const read = (param: Param | undefined) => (param && resolve(project, param)) ?? null
  const { window } = dormer
  const values: Record<FrontName, number | null> = {
    width: read(dormer.width), height: read(dormer.height), walls: read(dormer.walls),
    position: read(window?.position), sill: read(window?.sill), opening: read(window?.width), tall: read(window?.height),
  }
  const width = values.width ?? (values.height ?? FACE.height) / FACE.height
  const height = values.height ?? width * FACE.height
  const walls = values.walls ?? width * FACE.walls
  const [position, sill] = [values.position ?? width * FACE.position, values.sill ?? height * FACE.sill]
  const [opening, tall] = [values.opening ?? width * FACE.opening, values.tall ?? height * FACE.tall]
  const rise = dormer.slopes.sides ? (width / 2) * Math.tan(((read(dormer.slopes.sides) ?? FACE.slope) * Math.PI) / 180) : 0
  const past = read(dormer.overhang) ?? 0
  const drop = dormer.slopes.sides ? (past * rise) / (width / 2) : 0

  const scale = Math.min((FRONT.width - FRONT.left - FRONT.right) / (width + 2 * past), (FRONT.height - FRONT.top - FRONT.foot) / (height + rise))
  const at = (x: number, y: number): Point => [FRONT.width / 2 + (x - width / 2) * scale, FRONT.height - FRONT.foot - y * scale]
  const box = (x: number, y: number, w: number, h: number) => [at(x, y), at(x + w, y), at(x + w, y + h), at(x, y + h)]
  const uprights = (window?.mullions ?? []).flatMap((one) => read(one) ?? [])
  const even = Array.from({ length: (window?.panels ?? 1) - 1 }, (_, i) => ((i + 1) * opening) / window!.panels!)
  return {
    face: [at(0, 0), at(width, 0), at(width, height), ...(rise > 0 ? [at(width / 2, height + rise)] : []), at(0, height)],
    cheeks: [box(0, 0, walls, height), box(width - walls, 0, walls, height)],
    roof: [at(-past, height - drop), ...(rise > 0 ? [at(width / 2, height + rise)] : []), at(width + past, height - drop)],
    window: window ? box(position, sill, opening, tall) : null,
    bars: !window ? [] : [
      ...[...uprights, ...even].map((x) => [at(position + x, sill), at(position + x, sill + tall)] as const),
      ...(window.transoms ?? []).flatMap((one) => read(one) ?? []).map((y) => [at(position, sill + y), at(position + opening, sill + y)] as const),
    ],
    waiting: new Set((Object.keys(values) as FrontName[]).filter((name) => values[name] === null && (window || name === 'width' || name === 'height' || name === 'walls'))),
    measures: {
      width: { from: at(0, 0), to: at(width, 0), value: values.width }, height: { from: at(0, 0), to: at(0, height), value: values.height },
      walls: { from: at(width - walls, height * 0.15), to: at(width, height * 0.15), value: values.walls },
      position: { from: at(0, sill + tall / 2), to: at(position, sill + tall / 2), value: values.position },
      sill: { from: at(position + opening / 2, 0), to: at(position + opening / 2, sill), value: values.sill },
      opening: { from: at(position, sill + tall), to: at(position + opening, sill + tall), value: values.opening },
      tall: { from: at(position + opening, sill), to: at(position + opening, sill + tall), value: values.tall },
    },
  }
}
