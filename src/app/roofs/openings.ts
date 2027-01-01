import type { Id, Param, Point, Project, Roof, RoofDormer, RoofOpening } from '../../core/types'
import { resolve } from '../../core/values'
import { gap } from '../../edit/plane'
import { outlineOf } from '../../edit/roof-openings'
import { placeIn, sidesOf } from '../../edit/roofs'
import type { RoofNow } from './built'
import { UNKNOWN } from './changes'

export const KINDS = { window: 'Fenêtre de toit', dormer: 'Lucarne' } as const

/** "Lucarne Nord", or "Lucarne 2" when it has no name: the second one of the list. */
export function titleOf(roof: Roof, { id, kind, name }: RoofOpening): string {
  return name ? name : `${KINDS[kind]} ${(roof.openings ?? []).filter((one) => one.kind === kind).findIndex((one) => one.id === id) + 1}`
}

/** A new opening in a slope. Its place is not known. It has the sizes of the last one of its kind, when there is one. */
export function newOpening(project: Project, kind: RoofOpening['kind'], id: Id, side: number): RoofOpening {
  const place = { id, side, position: UNKNOWN, up: UNKNOWN }
  const last = Object.values(project.elements).flatMap((one) => (one.type === 'roof' ? one.openings ?? [] : [])).findLast((one) => one.kind === kind)
  if (kind === 'window') return { ...place, kind, width: last?.width ?? UNKNOWN, length: last?.kind === 'window' ? last.length : UNKNOWN }
  const { width = UNKNOWN, height = UNKNOWN, walls = UNKNOWN, slopes = {}, overhang } = last?.kind === 'dormer' ? last : {}
  return { ...place, kind, width, height, walls, slopes, ...(overhang && { overhang }) }
}

// ---------------------------------------------------------------- the roof of a dormer

export const DORMER_ROOFS = [
  { value: 'flat', name: 'Toit plat' }, { value: 'front', name: 'Rampante' }, { value: 'sides', name: 'Jacobine' }, { value: 'hipped', name: 'Capucine' },
] as const
export type DormerRoof = (typeof DORMER_ROOFS)[number]['value']

export const dormerRoofOf = ({ slopes: { front, sides } }: RoofDormer): DormerRoof => (front && sides ? 'hipped' : front ? 'front' : sides ? 'sides' : 'flat')

/** The slopes that this roof needs. Those that were given stay, and the front of a hipped one starts as its sides are. */
export function slopesFor(next: DormerRoof, { front, sides }: RoofDormer['slopes']): RoofDormer['slopes'] {
  switch (next) {
    case 'flat': return {}
    case 'front': return { front: front ?? UNKNOWN }
    case 'sides': return { sides: sides ?? UNKNOWN }
    case 'hipped': return { front: front ?? sides ?? UNKNOWN, sides: sides ?? UNKNOWN }
  }
}

// ---------------------------------------------------------------- a slope seen square to it

/** The size of the picture in its own units: room on the left and below for the figures. */
export const SHEET = { width: 340, height: 210, left: 46, right: 20, top: 14, foot: 34 }
/** Where an opening is drawn while its values are unknown, as parts of its slope. It is dashed, with question marks. */
const DRAWN = { position: 0.4, up: 0.3, width: 0.2, length: 0.28 }

/** One slope of a roof as one sees it from outside, from its edge up to its ridge, with the openings in it. */
export interface SlopeSheet {
  /** In the units of the picture, y downwards. */
  slopes: Point[][]
  others: Point[][]
  own: Point[]
  isWaiting: boolean
  measures: Record<'position' | 'up' | 'width' | 'length', { from: Point; to: Point; value: number | null }>
}

/** Null while the slope is not built: nothing says how high it goes. */
export function sheetOf(project: Project, roof: Roof, now: RoofNow, opening: RoofOpening): SlopeSheet | null {
  const { side } = opening
  const edge = sidesOf(roof)[side]
  if (now.is !== 'built' || !edge || !roof.slopes[side]) return null
  const inSlope = ([x, y]: readonly number[]): Point | null => {
    const place = placeIn(project, roof, side, [x!, y!])
    return place && [place.along, place.up]
  }
  const ring = (points: ReadonlyArray<readonly number[]>) => points.flatMap((point) => [inSlope(point) ?? []].filter((one): one is Point => one.length === 2))
  const slopes = now.made.surfaces[0]!.filter(({ sides }) => sides.includes(side)).map(({ polygon }) => ring(polygon.outer))
  const all = slopes.flat()
  if (all.length === 0) return null
  const [left, right, low, high] = [0, 1].flatMap((axis) => {
    const values = all.map((point) => point[axis]!)
    return [Math.min(...values), Math.max(...values)]
  }) as [number, number, number, number]

  const length = gap(edge.from, edge.to)
  const read = (param: Param) => resolve(project, param) ?? null
  const made = now.made.dormers.find(({ id }) => id === opening.id)
  const values = {
    position: read(opening.position), up: read(opening.up), width: read(opening.width),
    length: opening.kind === 'window' ? read(opening.length) : depthOf(made && outlineOf(project, roof, opening), inSlope),
  }
  const shown = {
    position: values.position ?? length * DRAWN.position, up: values.up ?? high * DRAWN.up,
    width: values.width ?? length * DRAWN.width, length: values.length ?? high * DRAWN.length,
  }
  const scale = Math.min((SHEET.width - SHEET.left - SHEET.right) / (right - left), (SHEET.height - SHEET.top - SHEET.foot) / (high - low))
  // Seen from outside, the start of a side is on the left when the roof is on the left of its direction.
  const isTurned = edge.along[0] * edge.inwards[1] - edge.along[1] * edge.inwards[0] < 0
  const start = SHEET.left + (SHEET.width - SHEET.left - SHEET.right - (right - left) * scale) / 2
  const at = ([along, up]: Point): Point => [start + (isTurned ? right - along : along - left) * scale, SHEET.height - SHEET.foot - (up - low) * scale]
  const box = (from: number, to: number, foot: number, head: number): Point[] => [at([from, foot]), at([to, foot]), at([to, head]), at([from, head])]
  const { position, up, width } = shown
  return {
    slopes: slopes.map((points) => points.map(at)),
    others: (roof.openings ?? []).flatMap((one) => {
      const outline = one.id !== opening.id && one.side === side ? outlineOf(project, roof, one) : null
      return outline ? [ring(outline).map(at)] : []
    }),
    own: box(position, position + width, up, up + shown.length),
    isWaiting: Object.entries(values).some(([name, value]) => value === null && (name !== 'length' || opening.kind === 'window')),
    measures: {
      position: { from: at([0, up + shown.length / 2]), to: at([position, up + shown.length / 2]), value: values.position },
      up: { from: at([position + width / 2, 0]), to: at([position + width / 2, up]), value: values.up },
      width: { from: at([position, up + shown.length]), to: at([position + width, up + shown.length]), value: values.width },
      length: { from: at([position + width, up]), to: at([position + width, up + shown.length]), value: values.length },
    },
  }
}

/** How far a dormer goes up the slope until its own roof ends. */
function depthOf(outline: Point[] | null | undefined, inSlope: (point: Point) => Point | null): number | null {
  const ups = (outline ?? []).flatMap((point) => inSlope(point)?.[1] ?? [])
  return ups.length === 0 ? null : Math.max(...ups) - Math.min(...ups)
}

// ---------------------------------------------------------------- the front of a dormer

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
      walls: { from: at(width - walls, height * 0.9), to: at(width, height * 0.9), value: values.walls },
      position: { from: at(0, sill + tall / 2), to: at(position, sill + tall / 2), value: values.position },
      sill: { from: at(position + opening / 2, 0), to: at(position + opening / 2, sill), value: values.sill },
      opening: { from: at(position, sill + tall), to: at(position + opening, sill + tall), value: values.opening },
      tall: { from: at(position + opening, sill), to: at(position + opening, sill + tall), value: values.tall },
    },
  }
}
