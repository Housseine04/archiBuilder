import { decimal } from '../../core/french'
import { flatten } from '../../core/path'
import type { Dig, LandHeight, LandMark, Point, Project } from '../../core/types'
import { heightOf, known, resolve } from '../../core/values'
import { landOf } from '../../draw/land'
import { line, words } from '../../draw/paper'
import { signed } from '../../draw/plan-rooms'
import { region, ringsOf } from '../../draw/region'
import type { Mark, Spot } from '../../draw/types'
import type { Terrain } from '../../ground/types'
import type { Polygon } from '../../plan/polygon'
import { stationsOf } from '../../shapes/ribbon'
import { contoursOf } from './contours'
import { SIGN } from './limits'
import { clearOf, wallsOf } from './plan'
import { slopesOf } from './slopes'

/** The colours of the land on a plan: its lines are brown, as on the plan of a surveyor. */
const EARTH = { line: '#96733f', quiet: '#c9b48f', wall: '#8d8b83' }

const brown = (mark: Mark, colour = EARTH.line): Mark => ({ ...mark, colour }) as Mark

/**
 * The land as a surveyor draws it, in millimetres on paper: the outline of the plot, the given heights, contour lines, and what is dug with
 * the ticks of its slopes. `mm` is for one metre. What is not known is asked with a question mark. `built` is the place of the building.
 */
export function landSigns(project: Project, mm: number, built: readonly Polygon[] = []): Mark[] {
  const { ground } = project.settings
  if (!ground) return []
  const terrain = landOf(project).land?.terrain ?? null
  const plot = flatten(ground.outline, true)
  const on = onPaper(mm)
  return [
    ...(terrain ? contourMarks(terrain, built, mm) : []),
    ...ground.digs.flatMap((dig) => digMarks(project, dig, terrain, mm)),
    line('edge', plot.map(on), true),
    ...ground.outline.points.flatMap((at): Mark[] => [{ kind: 'area', ink: 'opening', rings: [circle(on(at), SIGN.post)] }, { kind: 'arc', ink: 'edge', centre: on(at), radius: SIGN.post, from: 0, to: 360 }]),
    ...ground.marks.flatMap((mark) => markSigns(mark, mm)),
  ]
}

/** Only what is dug, for the plan of a storey under the ground. */
export function digSigns(project: Project, digs: readonly Dig[], mm: number): Mark[] {
  const terrain = landOf(project).land?.terrain ?? null
  return digs.flatMap((dig) => digMarks(project, dig, terrain, mm))
}

const onPaper = (mm: number) => ([x, y]: Point): Spot => [x * mm, y * mm]

/** "−0,45" against level 0,00, and "62,35" above the sea. */
const textOf = ({ above, value }: LandHeight): string | null => {
  const height = known(value)
  return height === undefined ? null : above === 'zero' ? signed(height) : decimal(height)
}

const figure = (at: Spot, text: string | null, align: 'left' | 'centre' = 'left', turned = 0): Mark =>
  (text === null ? words('incomplete', at, '?', SIGN.text * 1.15, { align, strong: true }) : brown(words('dimension', at, text, SIGN.text, { align, ...(turned !== 0 && { turned }) })))

function markSigns(mark: LandMark, mm: number): Mark[] {
  const on = onPaper(mm)
  const text = textOf(mark.height)
  if (mark.kind === 'point') {
    const [x, y] = on(mark.at)
    const arm = SIGN.cross
    return [brown(line('level', [[x - arm, y], [x + arm, y]])), brown(line('level', [[x, y - arm], [x, y + arm]])), figure([x + arm + SIGN.air, y + SIGN.air], text)]
  }
  if (mark.kind === 'flat') {
    const points = flatten(mark.outline, true).map(on)
    return [brown(line('far-edge', points, true)), ...levelSign(middleOf(points), text)]
  }
  const points = flatten(mark.path, false).map(on)
  const own = brown(line('edge', points))
  if (!mark.end) return [own, ...alongLine(points, text)]
  const [first, last] = [points[0]!, points.at(-1)!]
  const post = (at: Spot): Mark => brown({ kind: 'area', ink: 'level', rings: [circle(at, SIGN.post * 0.8)] })
  const beside = ([x, y]: Spot): Spot => [x + SIGN.air + SIGN.post, y + SIGN.air]
  return [own, post(first), post(last), figure(beside(first), text), figure(beside(last), textOf(mark.end))]
}

/** A level in plan: a circle with two filled quarters, and the height beside it, around the middle together. */
function levelSign([middle, y]: Spot, text: string | null): Mark[] {
  const radius = SIGN.triangle * 0.75
  const x = middle - SIGN.text * 1.5
  const quarter = (from: number): Mark => brown({ kind: 'area', ink: 'level', rings: [[[x, y], ...arcOf([x, y], radius, from, from + 90)]] })
  return [quarter(0), quarter(180), brown({ kind: 'arc', ink: 'level', centre: [x, y], radius, from: 0, to: 360 }), figure([x + radius + SIGN.air, y - SIGN.text * 0.36], text)]
}

/** The height written over the middle of a line, which makes room for it. */
function alongLine(points: readonly Spot[], text: string | null): Mark[] {
  const { at: [x, y], turned } = middleAlong(points)
  const angle = (turned * Math.PI) / 180
  const up: Spot = [x - Math.sin(angle) * SIGN.air, y + Math.cos(angle) * SIGN.air]
  return [figure(up, text, 'centre', turned)]
}

/** The middle of a line by its length, and how a text turns to follow it without standing on its head. */
function middleAlong(points: readonly Spot[]): { at: Spot; turned: number; length: number } {
  const lengths = points.slice(1).map(([x, y], i) => Math.hypot(x - points[i]![0], y - points[i]![1]))
  const length = lengths.reduce((sum, one) => sum + one, 0)
  let [i, left] = [0, length / 2]
  while (i < lengths.length - 1 && left > lengths[i]!) left -= lengths[i++]!
  const [[ax, ay], [bx, by]] = [points[i]!, points[i + 1]!]
  const part = lengths[i] ? left / lengths[i]! : 0
  const turned = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI
  return { at: [ax + (bx - ax) * part, ay + (by - ay) * part], turned: turned > 90 ? turned - 180 : turned <= -90 ? turned + 180 : turned, length }
}

function contourMarks(terrain: Terrain, built: readonly Polygon[], mm: number): Mark[] {
  return contoursOf(terrain, built).flatMap(({ height, points, isStrong }): Mark[] => {
    const shown = points.map(onPaper(mm))
    const { at: [x, y], turned, length } = middleAlong(shown)
    const own = brown(line('finish', shown), isStrong ? EARTH.line : EARTH.quiet)
    if (!isStrong || length < SIGN.written) return [own]
    return [own, brown(words('dimension', [x, y - SIGN.small * 0.36], signed(height), SIGN.small, turned === 0 ? {} : { turned }))]
  })
}

// ---------------------------------------------------------------- what is dug

function digMarks(project: Project, dig: Dig, terrain: Terrain | null, mm: number): Mark[] {
  const on = onPaper(mm)
  const clear = clearOf(project, dig)
  const walls = region(wallsOf(project, dig))
  const slopes = terrain ? slopesOf(project, dig, terrain.surface, SIGN.ticks / mm) : []
  return [
    ...slopes.flatMap(({ top, ticks }): Mark[] => [
      ...top.map((points) => brown(line('far-edge', points.map(on)))),
      ...ticks.map(([from, to], i) => brown(line('dimension', [on(from), on(i % 2 === 0 ? to : [from[0] + (to[0] - from[0]) * SIGN.short, from[1] + (to[1] - from[1]) * SIGN.short])]))),
    ]),
    ...walls.map((wall): Mark => ({ kind: 'area', ink: 'cut-fill', rings: ringsOf(wall).map((ring) => ring.map(on)), colour: EARTH.wall })),
    ...walls.flatMap((wall) => ringsOf(wall).map((ring) => line('edge', ring.map(on), true))),
    ...(clear ? ringsOf(clear).map((ring) => line('edge', ring.map(on), true)) : [line('incomplete', flatten(dig.kind === 'ramp' ? dig.path : dig.outline, dig.kind === 'well').map(on))]),
    ...(dig.kind === 'well' ? levelSign(middleOf(flatten(dig.outline, true).map(on)), heightText(heightOf(project, dig.bottom))) : rampSigns(project, dig, mm)),
  ]
}

const heightText = (height: number | undefined): string | null => (height === undefined ? null : signed(height))

/** An arrow that goes up, its slope, and the height of both ends. */
function rampSigns(project: Project, ramp: Extract<Dig, { kind: 'ramp' }>, mm: number): Mark[] {
  const stations = stationsOf(ramp.path, 0, Infinity)
  const points = stations.map(({ at }) => onPaper(mm)(at))
  const [from, to] = [heightOf(project, ramp.from), heightOf(project, ramp.to)]
  const { length } = middleAlong(points)
  // While its width is unknown, a ramp is only a line: its heights stand over it.
  const lift = resolve(project, ramp.width) === undefined ? SIGN.text : 0
  const ends = [endSign(points[0]!, points[1]!, from, lift), endSign(points.at(-1)!, points.at(-2)!, to, lift)]
  const margin = Math.max(...ends.map(({ taken }) => taken))
  // On a short ramp the two heights would cover each other. What is unknown is still asked.
  const signs = ends.flatMap(({ sign, isUnknown }) => (isUnknown || length > 2 * margin ? [sign] : []))
  if (from === undefined || to === undefined || from === to) return signs
  const way = to > from ? points : [...points].reverse()
  const middle = middleAlong(points)
  const angle = (middle.turned * Math.PI) / 180
  const slope = (Math.abs(to - from) * mm * 100) / length
  return [
    ...signs, ...arrow(between(way, margin)),
    ...(length < 2 * margin + SIGN.written ? [] : [brown(words('dimension', [middle.at[0] - Math.sin(angle) * SIGN.air, middle.at[1] + Math.cos(angle) * SIGN.air], `${decimal(Math.round(slope * 10) / 10).replace(/,?0+$/, '')}\u202f%`, SIGN.text, { turned: middle.turned }))]),
  ]
}

/** The height of one end of a ramp, written just inside of it, and what it takes of the length. */
function endSign([x, y]: Spot, next: Spot, height: number | undefined, lift: number): { sign: Mark; taken: number; isUnknown: boolean } {
  const size = Math.hypot(next[0] - x, next[1] - y)
  const [dx, dy] = [(next[0] - x) / size, (next[1] - y) / size]
  const half = SIGN.text * (Math.abs(dx) * 1.9 + Math.abs(dy) * 0.8)
  const inside = half + SIGN.arrow
  return { sign: figure([x + dx * inside, y + dy * inside - SIGN.text * 0.36 + lift], heightText(height), 'centre'), taken: inside + half + SIGN.air, isUnknown: height === undefined }
}

/** A line without a length at both of its ends. */
function between(points: readonly Spot[], margin: number): Spot[] {
  const cut = (line: readonly Spot[]): Spot[] => {
    let left = margin
    for (let i = 1; i < line.length; i++) {
      const [[ax, ay], [bx, by]] = [line[i - 1]!, line[i]!]
      const length = Math.hypot(bx - ax, by - ay)
      if (length > left) return [[ax + ((bx - ax) * left) / length, ay + ((by - ay) * left) / length], ...line.slice(i)]
      left -= length
    }
    return []
  }
  return cut(cut(points).reverse()).reverse()
}

function arrow(points: readonly Spot[]): Mark[] {
  const [before, tip] = [points.at(-2), points.at(-1)]
  if (!before || !tip) return []
  const length = Math.hypot(tip[0] - before[0], tip[1] - before[1])
  const [dx, dy] = [(tip[0] - before[0]) / length, (tip[1] - before[1]) / length]
  const barb = (side: number): Spot => [tip[0] - dx * SIGN.arrow - dy * side * SIGN.arrow * 0.45, tip[1] - dy * SIGN.arrow + dx * side * SIGN.arrow * 0.45]
  return [brown(line('dimension', [...points])), brown(line('dimension', [barb(1), tip, barb(-1)]))]
}

const arcOf = ([x, y]: Spot, radius: number, from: number, to: number): Spot[] => Array.from({ length: 13 }, (_, i) => {
  const angle = ((from + ((to - from) * i) / 12) * Math.PI) / 180
  return [x + radius * Math.cos(angle), y + radius * Math.sin(angle)]
})
const circle = (at: Spot, radius: number): Spot[] => [...arcOf(at, radius, 0, 180), ...arcOf(at, radius, 180, 360)]

function middleOf(points: readonly Spot[]): Spot {
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)]
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
}
