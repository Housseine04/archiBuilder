import { metres } from '../core/french'
import type { Point } from '../core/types'
import { region } from '../draw/region'
import type { Spot } from '../draw/types'
import { area, contains, type Polygon } from '../plan/polygon'
import { platesOf } from '../shapes/storeys'
import { boxOf, flatAngle } from './angle'
import { footprintsOf, type Footprint } from './envelope'
import { fromAfar, type Eye, type Place, type Volume } from './eye'
import { bigArrow } from './figures'
import { write } from './lettering'
import { bestOutlook, lightFor } from './outlook'
import { createPad, type Pad } from './pad'
import { placeOf, targetsOf } from './places'
import { prism } from './prism'
import { railsOf } from './rails'
import { drawView } from './render'
import { sceneOf } from './scene'
import { FIELD, HEAD, scaleFor, type Fact, type Sketch } from './sketch'
import type { Subject } from './subject'

const DOWN = 36
/** The small steps in a row above, and the result below, in millimetres. */
const ROW = { height: 74, air: 10, foot: 160 }
const RESULT = { place: [236, 126] as Spot, foot: 12 }
/** Less than this is not a gesture, in square metres. */
const LEAST = 1

/** A part that one movement takes away from the volume. */
interface Cut {
  polygon: Polygon
  low: number
  high: number
}

interface Step {
  id: string
  name: string
  /** The shape in which everything happens, on the plan. */
  whole: readonly Polygon[]
  solids: Volume[]
  cuts: Cut[]
  /** What the movement changes, calculated. */
  says: string
}

/** How the volume comes about: what stands on the ground, what is set back, what is hollowed out, and the building. */
export function volumeSketch(subject: Subject): Sketch {
  const { hand, top, volumes, choices, project } = subject
  const pad = createPad(hand)
  const towards = choices.towards ?? bestOutlook(subject)
  const eye = fromAfar(towards, DOWN)
  const light = lightFor(subject, towards).towards
  const steps = top === null ? [] : stepsOf(subject, top)
  const facts: Fact[] = []

  const places = steps.length
  const width = (FIELD.width - 20 - ROW.air * (places - 1)) / Math.max(1, places)
  const frame = frameOf(steps.flatMap(({ solids }) => solids).concat(volumes), eye)
  const small = scaleFor([frame.width, frame.height], [Math.min(width, 92), ROW.height])
  steps.forEach((step, i) => {
    const middle = 10 + width / 2 + i * (width + ROW.air)
    const onPaper = ([u, v]: Point): Spot => [middle + (u - frame.middle) * small, ROW.foot + (v - frame.foot) * small]
    drawStep(pad, step, eye, light, onPaper)
    const left = middle - (frame.width * small) / 2
    write(pad, [`${i + 1}  ${step.name}`], [left, ROW.foot - 7], { size: 3.6, wide: 1.15 })
    facts.push({ id: `step.${step.id}`, text: step.says, on: {}, spot: null, under: [left + 6, ROW.foot - 9.5] })
  })

  const large = scaleFor([frame.width, frame.height], places === 0 ? [FIELD.width - 40, FIELD.height - HEAD - 30] : RESULT.place)
  const onPaper = ([u, v]: Point): Spot => [FIELD.width / 2 + 10 + (u - frame.middle) * large, RESULT.foot + (v - frame.foot) * large]
  const box = boxOf(volumes)
  const shadow = Math.min(30, box.high / Math.tan(Math.asin(light[2])) + 2)
  const scene = sceneOf(volumes, [[box.minX - shadow, box.minY - shadow], [box.maxX + shadow, box.minY - shadow], [box.maxX + shadow, box.maxY + shadow], [box.minX - shadow, box.maxY + shadow]])
  const view = scene.seen(eye)
  pad.from(onPaper([0, 0]))
  drawView(pad, scene, view, { onPaper, sun: light, flat: flatAngle(eye, light) })
  for (const { from, to, weight } of railsOf(subject)) for (const [a, b] of view.visible(from, to)) pad.line(onPaper(a), onPaper(b), weight === 'edge' ? 'fold' : 'thin')
  if (places > 0) write(pad, [`${places + 1}  Le bâtiment`], [24, 30], { size: 3.6, wide: 1.15 })

  return {
    title: 'Le volume', pad, facts, targets: targetsOf(view, onPaper),
    spotOf: (on) => {
      const place = placeOf(subject, on)
      const seen = place && eye.see(place)
      return seen && onPaper([seen[0], seen[1]])
    },
    missing: [
      ...(top === null ? ['Étapes du volume non dessinées : la hauteur du bâtiment manque.'] : []),
      ...Object.values(project.storeys).filter(({ id }) => !subject.storeys.some(({ storey }) => storey.id === id)).map(({ name }) => `${name} : niveau inconnu, absent des étapes du volume.`),
    ],
  }
}

function stepsOf(subject: Subject, top: number): Step[] {
  const { storeys, whole } = footprintsOf(subject)
  if (storeys.length === 0 || whole.length === 0) return []
  const plates = platesOf(subject.project)
  const ground = Math.max(0, storeys[0]!.floor.level)
  const standing = storeys.filter(({ floor }) => floor.level >= 0 && floor.ceiling !== null)
  const sizeOf = (polygons: readonly Polygon[]) => polygons.reduce((total, polygon) => total + area(polygon), 0)

  // What a storey lacks: open to the sky it is a set-back, and under something it is a hollow.
  const backs: Cut[] = []
  const hollows: Cut[] = []
  for (const [i, { floor, polygons }] of standing.entries()) {
    const [low, high] = [floor.level, i === standing.length - 1 ? top : floor.ceiling!]
    const above = [
      ...standing.slice(i + 1).flatMap((one) => one.polygons),
      ...plates.filter((plate) => plate.low > low + 1).map(({ polygon }) => polygon),
    ]
    for (const polygon of region(whole, polygons)) {
      if (area(polygon) < LEAST) continue
      const open = above.length === 0 ? [polygon] : region([polygon], above)
      const covered = region([polygon], open)
      backs.push(...open.filter((one) => area(one) >= LEAST).map((one) => ({ polygon: one, low, high })))
      hollows.push(...covered.filter((one) => area(one) >= LEAST).map((one) => ({ polygon: one, low, high: lidOver(plates, one, low, high) })))
    }
  }
  const storeyName = ({ low }: Cut) => standing.find(({ floor }) => floor.level === low)!.floor.storey.name
  const says = (cuts: Cut[]) => [...new Set(cuts.map(storeyName))].map((name) => `${Math.round(sizeOf(cuts.filter((cut) => storeyName(cut) === name).map(({ polygon }) => polygon)))} m² au ${name}`).join(', ')
  const without = (...cuts: Cut[]) => standing.flatMap((one, i) => prismsOf(one, whole, cuts, i === standing.length - 1 ? top : one.floor.ceiling!))

  const block: Step = {
    id: 'block', whole, name: "L'emprise", cuts: [], solids: whole.map((polygon, i) => prism(polygon, ground, top, `block-${i}`)),
    says: `${Math.round(sizeOf(whole))} m² × ${metres(top)}`,
  }
  return [
    block,
    ...(backs.length > 0 ? [{ id: 'back', whole, name: 'Le retrait', solids: without(...backs), cuts: backs, says: `Retiré : ${says(backs)}` }] : []),
    ...(hollows.length > 0 ? [{ id: 'hollow', whole, name: 'Le creux', solids: without(...backs, ...hollows), cuts: hollows, says: `Creusé : ${says(hollows)}` }] : []),
  ]
}

/** A hollow stops under the slab that covers it. */
function lidOver(plates: ReturnType<typeof platesOf>, { outer }: Polygon, low: number, high: number): number {
  const middle = middleOf(outer)
  return Math.min(high, ...plates.filter((plate) => plate.low > low + 1 && contains(plate.polygon, middle)).map((plate) => plate.low))
}

/** One storey of the whole volume, without what the movements took away from it. */
function prismsOf({ floor }: Footprint, whole: readonly Polygon[], cuts: readonly Cut[], high: number): Volume[] {
  const own = cuts.filter(({ low }) => low === floor.level)
  const lids = own.filter((cut) => cut.high < high - 0.01).map((cut, i) => prism(cut.polygon, cut.high, high, `${floor.storey.id}-lid-${i}`))
  const rest = own.length > 0 ? region(whole, own.map(({ polygon }) => polygon)) : whole
  return [...rest.map((polygon, i) => prism(polygon, floor.level, high, `${floor.storey.id}-${i}`)), ...lids]
}

/** The volume at this step, with what was just taken away as a ghost, and an arrow in the direction of the movement. */
function drawStep(pad: Pad, { solids, cuts, id, whole }: Step, eye: Eye, light: Place, onPaper: (point: Point) => Spot) {
  const scene = sceneOf(solids)
  const view = scene.seen(eye)
  const at = (place: Place) => onPaper(eye.see(place)!.slice(0, 2) as unknown as Point)
  pad.from(onPaper([0, 0]))
  drawView(pad, scene, view, { onPaper, sun: light, flat: flatAngle(eye, light), strength: 0.75 })
  const dashes = [1.8, 1.1]
  for (const { polygon: { outer }, low, high } of cuts) {
    const floors = view.planes.filter(({ plane }) => plane.normal[2] > 0.9 && Math.abs(plane.offset - low) < 0.01)
    for (const { rings } of floors) pad.tone(rings.map((ring) => ring.map(onPaper)), 'idea', { angle: flatAngle(eye, light) })
    for (const [i, [x, y]] of outer.entries()) {
      const [nx, ny] = outer[(i + 1) % outer.length]!
      const edges: [Place, Place][] = [[[x, y, high], [nx, ny, high]], [[x, y, low], [x, y, high]]]
      // What was taken away is seen through: only what is inside the rest stays hidden.
      for (const [from, to] of edges) for (const [a, b] of view.visible(from, to)) pad.line(onPaper(a), onPaper(b), 'fold', { colour: 'idea', dashes, isLoose: false })
    }
    const [x, y] = middleOf(outer)
    if (id === 'back') bigArrow(pad, at([x, y, high + (high - low) * 0.55]), at([x, y, low + (high - low) * 0.12]), 3.6)
    else {
      const [ox, oy] = wayOut(whole, [x, y])
      const far = Math.hypot(ox, oy) || 1
      const [level, start] = [low + (high - low) * 0.4, 1 + 4.5 / far]
      bigArrow(pad, at([x + ox * start, y + oy * start, level]), at([x + ox * 0.3, y + oy * 0.3, level]), 3.6)
    }
  }
  if (id === 'block') {
    const edge = frameOf(solids, eye)
    const [x] = onPaper([edge.middle + edge.width / 2, 0])
    bigArrow(pad, [x + 7, onPaper([0, edge.foot])[1] + 8], [x + 7, onPaper([0, edge.foot])[1] + 34], 3.6)
  }
}

/** From a place inside a shape to the nearest place of its edge, times what it takes to be there. */
function wayOut(whole: readonly Polygon[], [x, y]: Point): Point {
  let best: Point = [0, 0]
  let least = Infinity
  for (const { outer } of whole) {
    outer.forEach(([ax, ay], i) => {
      const [bx, by] = outer[(i + 1) % outer.length]!
      const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)))
      const [dx, dy] = [ax + (bx - ax) * t - x, ay + (by - ay) * t - y]
      if (Math.hypot(dx, dy) < least) [best, least] = [[dx, dy], Math.hypot(dx, dy)]
    })
  }
  return best
}

const middleOf = (ring: readonly Point[]): Point => [ring.reduce((sum, [x]) => sum + x, 0) / ring.length, ring.reduce((sum, [, y]) => sum + y, 0) / ring.length]

function frameOf(volumes: readonly Volume[], eye: Eye) {
  let [minU, maxU, minV, maxV] = [Infinity, -Infinity, Infinity, -Infinity]
  for (const { positions } of volumes) {
    for (let i = 0; i < positions.length; i += 3) {
      if (positions[i + 2]! < -0.05) continue
      const [u, v] = eye.see([positions[i]!, positions[i + 1]!, positions[i + 2]!])!
      ;[minU, maxU, minV, maxV] = [Math.min(minU, u), Math.max(maxU, u), Math.min(minV, v), Math.max(maxV, v)]
    }
  }
  return { middle: (minU + maxU) / 2, width: maxU - minU, foot: minV, height: maxV - minV }
}
