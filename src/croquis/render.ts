import type { Point } from '../core/types'
import { partsOf } from '../draw/region'
import type { Spot } from '../draw/types'
import type { Polygon } from '../plan/polygon'
import { cutBy } from './cut'
import type { Place } from './eye'
import type { Pad } from './pad'
import type { Plane, Scene, View } from './scene'
import { FIELD } from './sketch'

export interface Look {
  onPaper: (place: Point) => Spot
  /** Towards the sun. Without it nothing is shaded. */
  sun: Place | null
  /** Direction of the strokes on the ground and on flat roofs, in degrees. */
  flat: number
  /** A factor on every tone. */
  strength?: number
  /** For a façade: what is not seen gives no shade either, since the light comes from behind the viewer. */
  isFront?: boolean
}

/** Strokes of a wall fall, those of glass lean. In degrees. */
const FALLING = 90
const LEANING = 62
const UPRIGHT = 0.3
/** A surface that the light touches less than this is in its own shade. */
const FACING = 1e-3
/** How much lighter shade gets towards the ground, and glass. */
const FADE = { shade: 0.45, glass: 0.6 }

/** Shades what is seen, then draws its lines. */
export function drawView(pad: Pad, scene: Scene, view: View, { onPaper, sun, flat, strength = 1, isFront }: Look): void {
  const lit = sun && scene.lit(sun, view.eye, isFront ? new Set(view.planes.flatMap(({ plane }) => [...plane.shapes])) : undefined)
  const placed = (rings: readonly Point[][]) => rings.map((ring) => ring.map(onPaper))
  const land = view.planes.filter(({ plane }) => plane.type === 'ground' && plane.normal[2] > UPRIGHT && (!sun || facing(plane, sun) > FACING))
  // The land is one surface, however many parts it has.
  if (lit && land.length > 0) {
    const on = placed(land.flatMap(({ rings }) => rings)).map(onField).filter((ring) => ring.length > 2)
    if (on.length > 0) pad.tone(on, 'shadow', { angle: flat, strength, without: placed(land.flatMap(({ plane }) => lit(plane))) })
  }
  for (const one of view.planes) {
    const { plane, rings } = one
    const isFlat = Math.abs(plane.normal[2]) > UPRIGHT
    if (land.includes(one) || (plane.type === 'ground' && !isFlat)) continue
    const on = plane.type === 'ground' ? placed(rings).map(onField).filter((ring) => ring.length > 2) : placed(rings)
    if (on.length === 0) continue
    if (plane.role === 'glass') {
      pad.tone(on, 'glass', { angle: LEANING, fade: FADE.glass, strength: isFlat ? 0.4 : strength })
      continue
    }
    if (!sun || !lit || plane.role === 'frame') continue
    const isTurnedAway = facing(plane, sun) <= FACING
    pad.tone(on, isTurnedAway ? 'shade' : 'shadow', {
      angle: isFlat ? flat : FALLING, strength, fade: isFlat ? 0 : FADE.shade, without: isTurnedAway ? [] : placed(lit(plane)),
    })
  }
  for (const { points, weight } of view.lines) {
    const whole = points.map(onPaper)
    for (const on of whole.every(isOnField) ? [whole] : partsOf(whole, [PAPER], 'inside')) {
      if (on.length === 2) pad.line(on[0]!, on[1]!, weight, { isDouble: weight === 'profile' })
      else pad.path(on, weight)
    }
  }
}

const facing = ({ normal }: Plane, sun: Place) => normal[0] * sun[0] + normal[1] * sun[1] + normal[2] * sun[2]

/** Nothing is drawn nearer to the edge of the field, in millimetres: a ramp can go further than the paper. */
const EDGE = 4
const PAPER: Polygon = { outer: [[EDGE, EDGE], [FIELD.width - EDGE, EDGE], [FIELD.width - EDGE, FIELD.height - EDGE], [EDGE, FIELD.height - EDGE]], holes: [] }
const isOnField = ([x, y]: Spot) => x >= EDGE && x <= FIELD.width - EDGE && y >= EDGE && y <= FIELD.height - EDGE
/** The part of a surface that is on the paper. */
const onField = (ring: readonly Spot[]): Spot[] => cutBy(cutBy(cutBy(cutBy(ring,
  ([x]) => x - EDGE), ([x]) => FIELD.width - EDGE - x), ([, y]) => y - EDGE), ([, y]) => FIELD.height - EDGE - y)
