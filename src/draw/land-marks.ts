import { decimal } from '../core/french'
import type { Point, Project } from '../core/types'
import { groundDrawn, type GroundPaper } from '../ground/paper'
import type { GroundLine } from '../ground/types'
import type { Polygon } from '../plan/polygon'
import { topOfBuilding } from '../shapes/roofs'
import type { Entrance } from './entrances'
import { heightMarks, landAround } from './heights'
import { settingsOf, settle } from './label'
import { stripOf, type Land, type LandView } from './land'
import type { Look } from './look'
import { boxOf, words, type Box } from './paper'
import { bestPlace, groundOf, WEIGHT } from './place'
import { signed } from './plan-rooms'
import { partsOf, region } from './region'
import { space } from './sheets'
import { textWidth } from './text'
import type { Mark, Spot } from './types'

/** Sizes on paper, in millimetres. */
const HEIGHT = { triangle: 1.6, air: 0.5, beside: 5, apart: 12 }
const UNDER = { from: 1.8, rows: 4, aside: 20 }
/** The land goes on this much further than beside a building without land, and the dimensions stay clear of it. In millimetres. */
const MORE = 12
const CLEAR = 3.5
/** Further than any plot, in metres. */
const FAR = 10_000
/** Smaller differences are not written twice. In metres. */
const SAME = 0.005

interface LandPaper extends GroundPaper {
  /** Retaining walls, in metres: they are cut like the building. */
  walls: Polygon[]
  /** The part of the drawing where there is land, in metres. */
  strip: Polygon
}

/** The land of a section or a façade with its heights, to put under and over what is drawn of the building. */
export function landMarks(project: Project, { level }: Land, land: LandView, drawn: readonly Mark[], entrances: readonly Entrance[], mm: number, look: Look): LandPaper {
  const building = boxOf(drawn)
  const heightsBeside = (box: Box) => heightMarks(project, { ...box, minX: box.minX - CLEAR }, topOfBuilding(project), mm, look, level)
  const { sheetFormat, style } = project.settings
  const beside = boxOf(heightsBeside(building))
  const width = Math.max(beside.maxX, building.maxX) - Math.min(beside.minX, building.minX)
  const box = withDigs(building, land, mm, sheetFormat ? Math.max(0, space(sheetFormat, style?.block?.place)[0] - width) : Infinity)
  const [from, to] = landAround(box, look)
  const shown = landBetween(land, from / mm, to / mm)
  const { earth, top, before, buried } = shown
  const { under, over } = groundDrawn(land.isCut ? { earth, walls: [], top, before } : { earth: earth[0] ?? { outer: [], holes: [] }, top, buried }, mm)
  return {
    under,
    over: [
      ...over,
      ...(look.hides.has('levels') ? [] : [
        ...groundHeights(shown.top, level, [from, building.minX, building.maxX, to], drawn, mm, look),
        ...entranceMarks(entrances, [from, to], [...drawn, ...under, ...over], mm, look),
      ]),
      ...heightsBeside(box),
    ],
    walls: shown.walls,
    strip: stripOf(from / mm, to / mm),
  }
}

/** The building with what is dug beside it, and some land around. What has no room on the sheet is cut off. */
function withDigs(building: Box, { top, walls }: LandView, mm: number, room: number): Box {
  const places = [...top.filter(({ kind }) => kind === 'dug').flatMap(({ points }) => points), ...walls.flatMap(({ outer }) => outer)].map(([u]) => u * mm)
  const [left, right] = [building.minX - Math.min(building.minX, ...places) + MORE, Math.max(building.maxX, ...places) - building.maxX + MORE]
  const part = left + right > room ? room / (left + right) : 1
  return { ...building, minX: building.minX - left * part, maxX: building.maxX + right * part }
}

/** The ground from one place to another, in metres. */
function landBetween({ earth, walls, top, before, buried, ...land }: LandView, from: number, to: number): LandView {
  const within = (points: readonly Point[]) => partsOf(points, [stripOf(from, to)], 'inside')
  const outside = [stripOf(from - FAR, from), stripOf(to, to + FAR)]
  return {
    ...land, earth: region(earth, outside), walls: region(walls, outside),
    top: top.flatMap(({ kind, points }) => within(points).map((part): GroundLine => ({ kind, points: part }))),
    before: before.flatMap(within), buried: buried.flatMap(within),
  }
}

/** Land is not known more closely. */
const toCentimetres = (height: number) => Math.round(height * 100) / 100

/** Where the ground is not the same everywhere: its height on each side of the building, at the edges of the drawing, and at the bottom of what is dug. */
function groundHeights(top: readonly GroundLine[], level: number | null, [from, left, right, to]: readonly [number, number, number, number], drawn: readonly Mark[], mm: number, { font, size }: Look): Mark[] {
  const ground = groundOf(boxOf(drawn))
  ground.add(drawn, 1)
  const spans = top.flatMap(({ kind, points }) => points.slice(1).map((end, i) => ({ kind, start: points[i]!, end })))
  const bottoms = spans.filter(({ kind, start, end }) => kind === 'dug' && Math.abs(end[1] - start[1]) < SAME && (end[0] - start[0]) * mm > HEIGHT.apart / 2)
  /** In the middle of what is dug, or beside a door that stands there. */
  const placeIn = ({ start, end }: (typeof spans)[number]): number => {
    const [first, last, y] = [start[0] * mm + HEIGHT.apart / 2, end[0] * mm - HEIGHT.apart / 2, start[1] * mm]
    const spots = Array.from({ length: Math.max(1, Math.ceil(last - first)) }, (_, i): Spot => [last > first ? first + i : (first + last) / 2, y])
    const half = HEIGHT.apart / 2 - 2
    return bestPlace(spots, [(first + last) / 2, y], ([x]) => ground.under({ minX: x - half, maxX: x + half, minY: y + 1.5, maxY: y + HEIGHT.triangle + size.label }), 0.25)?.place[0] ?? (first + last) / 2
  }
  const places = [...bottoms.map(placeIn), left - HEIGHT.beside, right + HEIGHT.beside, from + HEIGHT.beside, to - HEIGHT.beside]
  const written: { x: number; height: number }[] = []
  for (const x of places) {
    const span = spans.find(({ start, end }) => start[0] * mm <= x && end[0] * mm >= x)
    if (!span) continue
    const { start: [a, low], end: [b, high] } = span
    const height = low + ((high - low) * (x / mm - a)) / (b - a || 1)
    if (level !== null && Math.abs(height - level) < SAME) continue
    const isWritten = written.some((one) => Math.abs(one.x - x) < HEIGHT.apart || (Math.abs(one.height - height) < SAME && one.x < left === x < left))
    if (!isWritten) written.push({ x, height })
  }
  return written.flatMap(({ x, height }): Mark[] => {
    const y = height * mm + 0.25
    const half = HEIGHT.triangle * 0.62
    return [
      { kind: 'area', ink: 'level', rings: [[[x, y], [x - half, y + HEIGHT.triangle], [x + half, y + HEIGHT.triangle]]] },
      words('level', [x, y + HEIGHT.triangle + HEIGHT.air], signed(toCentimetres(height)), size.label, { font }),
    ]
  })
}

/** How high one steps to come in, written under the ground in front of each door. */
function entranceMarks(entrances: readonly Entrance[], [from, to]: readonly [number, number], drawn: readonly Mark[], mm: number, { font, size }: Look): Mark[] {
  if (entrances.length === 0) return []
  const ground = groundOf(boxOf(drawn))
  ground.add(drawn, WEIGHT.opening)
  return entrances.flatMap(({ at, out, threshold, ground: height }): Mark[] => {
    const text = `Seuil à ${decimal(toCentimetres(Math.abs(threshold - height)))} ${threshold > height ? 'du sol' : 'sous le sol'}`
    // Beside a wall that is cut, not under it.
    const [x, top] = [at * mm + out * (textWidth(text, size.label, { font }) / 2 + 3), height * mm - UNDER.from]
    const within = { minX: Math.max(from, x - UNDER.aside), maxX: Math.min(to, x + UNDER.aside), minY: top - UNDER.rows * size.label, maxY: top }
    const marks = settle(settingsOf([{ text, size: size.label, strong: false, ink: 'dimension', font }]), [x, top - size.label], within, 1, ground.under)?.marks ?? []
    ground.add(marks, WEIGHT.text)
    return marks
  })
}
