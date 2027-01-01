import type { Point } from '../core/types'
import type { Spot } from '../draw/types'
import type { Polygon } from '../plan/polygon'
import { boxOf, flatAngle, ringAround } from './angle'
import { fromAfar, type Eye, type Place, type Volume } from './eye'
import { bigArrow } from './figures'
import { write, writtenWidth } from './lettering'
import { bestOutlook, lightFor } from './outlook'
import { createPad, type Pad } from './pad'
import { placeOf, targetsOf } from './places'
import { railsOf } from './rails'
import { drawView } from './render'
import { sceneOf } from './scene'
import { FIELD, HEAD, scaleFor, type Fact, type Sketch } from './sketch'
import { middleOf, stepsOf, type Step } from './steps'
import type { Subject } from './subject'

const DOWN = 36
/** The small steps in a row above, and the result below, in millimetres. */
const ROW = { height: 74, air: 10, foot: 160 }
const RESULT = { place: [236, 126] as Spot, foot: 12 }
/** How the volume comes about: what stands on the ground, what is set back, what is hollowed out, and the building. */
export function volumeSketch(subject: Subject): Sketch {
  const { hand, top, outer, choices, project, land } = subject
  const pad = createPad(hand)
  const towards = choices.towards ?? bestOutlook(subject)
  const eye = fromAfar(towards, DOWN)
  const light = lightFor(subject, towards).towards
  const { steps, foot } = stepsOf(subject)
  const facts: Fact[] = []

  const places = steps.length
  const width = (FIELD.width - 20 - ROW.air * (places - 1)) / Math.max(1, places)
  const frame = frameOf(steps.flatMap(({ solids }) => solids).concat(outer), eye, foot)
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
  const box = boxOf(outer)
  const shadow = Math.min(30, box.high / Math.tan(Math.asin(light[2])) + 2)
  const scene = sceneOf(outer, land.within(ringAround(box, shadow)))
  const view = scene.seen(eye)
  pad.from(onPaper([0, 0]))
  drawView(pad, scene, view, { onPaper, sun: light, flat: flatAngle(eye, light) })
  for (const { from, to, weight } of railsOf(subject)) for (const [a, b] of view.visible(from, to)) pad.line(onPaper(a), onPaper(b), weight === 'edge' ? 'fold' : 'thin')
  if (places > 0) {
    const text = `${places + 1}  Le bâtiment`
    const wide = writtenWidth(text, 3.6)
    // The shadow can fall where the name is.
    pad.paper([[[22, 28], [26 + wide, 28], [26 + wide, 35.6], [22, 35.6]]])
    write(pad, [text], [24, 30], { size: 3.6, wide: 1.15 })
  }

  return {
    towards, pad, facts, targets: targetsOf(subject, view, onPaper),
    spotOf: (on) => {
      const place = placeOf(subject, on)
      const seen = place && eye.see(place)
      return seen && onPaper([seen[0], seen[1]])
    },
    missing: [
      ...(top === null ? ['Étapes du volume non dessinées : la hauteur du bâtiment manque.'] : []),
      ...land.notes,
      ...Object.values(project.storeys).filter(({ id }) => !subject.storeys.some(({ storey }) => storey.id === id)).map(({ name }) => `${name} : niveau inconnu, absent des étapes du volume.`),
    ],
  }
}

/** The volume at this step, with what was just taken away as a ghost, and an arrow in the direction of the movement. */
function drawStep(pad: Pad, { solids, cuts, id, whole, foot }: Step, eye: Eye, light: Place, onPaper: (point: Point) => Spot) {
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
  // The slopes are what this movement adds.
  if (id === 'roof') {
    for (const { plane, rings } of view.planes) {
      if (plane.normal[2] > 0.1 && plane.normal[2] < 0.99) pad.tone(rings.map((ring) => ring.map(onPaper)), 'idea', { angle: flatAngle(eye, light) })
    }
  }
  if (id === 'block') {
    const edge = frameOf(solids, eye, foot)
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

/** What stands above the ground, whose height is `low`. */
function frameOf(volumes: readonly Volume[], eye: Eye, low: number) {
  let [minU, maxU, minV, maxV] = [Infinity, -Infinity, Infinity, -Infinity]
  for (const { positions } of volumes) {
    for (let i = 0; i < positions.length; i += 3) {
      if (positions[i + 2]! < low - 0.05) continue
      const [u, v] = eye.see([positions[i]!, positions[i + 1]!, positions[i + 2]!])!
      ;[minU, maxU, minV, maxV] = [Math.min(minU, u), Math.max(maxU, u), Math.min(minV, v), Math.max(maxV, v)]
    }
  }
  return { middle: (minU + maxU) / 2, width: maxU - minU, foot: minV, height: maxV - minV }
}
