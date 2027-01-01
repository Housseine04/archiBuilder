import { reduced, withoutLines, type Grey } from './raster'
import { cornerOf, lineThrough, type Line } from './side'
import type { Corners, Spot } from './types'

/** Searching is done on a small picture, in its pixels. The sides are then placed on the given one. */
const SMALL = 560
/** Lines of the drawing, its frame and its figures are thinner than this part of the picture. The sheet stands out without them. */
const THIN = 0.014
/** A side separates two tones that differ by at least this much, out of 255. */
const CONTRAST = 9
/** The strongest straight edges that are looked at, and the directions counted in a turn. */
const EDGES = 26
const TURN = 360
/** A sheet fills at least this part of the photo, and its sides are seen over this part of their length. */
const LEAST = { area: 0.12, seen: 0.5 }
/** A sheet is nearly always lighter than what it lies on. */
const DARKER = 0.4
/** A corner may be just outside of the photo. */
const OUTSIDE = 0.03

/** The four corners of a sheet that lies on a table, as it is turned in the photo. Null when no sheet stands out. */
export function findCorners(grey: Grey): Corners | null {
  const small = reduced(grey, SMALL)
  const clear = withoutLines(small, Math.round(THIN * SMALL))
  const sides = sheetOf(clear, edgesOf(clear))
  if (!sides) return null

  const scale = grey.width / small.width
  const whole = withoutLines(grey, Math.round(THIN * Math.max(grey.width, grey.height)))
  const rough = cornersOf(sides)!.map(([x, y]) => [(x + 0.5) * scale - 0.5, (y + 0.5) * scale - 0.5] as const) as unknown as Corners
  const placed = rough.map((from, i) => lineThrough(whole, from, rough[(i + 1) % 4]!)) as [Line, Line, Line, Line]
  // From the middles of the pixels to their edges.
  return upright((cornersOf(placed) ?? rough).map(([x, y]) => [x + 0.5, y + 0.5] as const) as unknown as Corners)
}

/** Straight edges between two tones, by letting every pixel vote for the line that goes through it. Their normals go towards the light. */
function edgesOf({ width, height, data }: Grey): Line[] {
  const far = Math.ceil(Math.hypot(width, height))
  const votes = new Float32Array(TURN * 2 * far)
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const at = y * width + x
      const gx = data[at + 1]! - data[at - 1]! + (data[at + 1 - width]! - data[at - 1 - width]! + data[at + 1 + width]! - data[at - 1 + width]!) / 2
      const gy = data[at + width]! - data[at - width]! + (data[at + width - 1]! - data[at - width - 1]! + data[at + width + 1]! - data[at - width + 1]!) / 2
      const strength = Math.hypot(gx, gy)
      if (strength < CONTRAST) continue
      const turn = Math.atan2(gy, gx)
      for (let by = -2; by <= 2; by++) {
        const step = (Math.round((turn / (2 * Math.PI)) * TURN) + by + TURN) % TURN
        const [nx, ny] = NORMALS[step]!
        votes[step * 2 * far + Math.round(nx * x + ny * y) + far]! += Math.min(strength, 4 * CONTRAST)
      }
    }
  }
  const edges: Line[] = []
  while (edges.length < EDGES) {
    let best = 0
    for (let i = 1; i < votes.length; i++) if (votes[i]! > votes[best]!) best = i
    const count = votes[best]!
    if (count < CONTRAST * LEAST.seen * Math.min(width, height) * 0.3) break
    const [step, place] = [Math.floor(best / (2 * far)), best % (2 * far)]
    edges.push({ x: NORMALS[step]![0], y: NORMALS[step]![1], at: place - far })
    for (let by = -4; by <= 4; by++) {
      const row = ((step + by + TURN) % TURN) * 2 * far
      votes.fill(0, row + Math.max(0, place - 6), row + Math.min(2 * far, place + 7))
    }
  }
  return edges
}

const NORMALS = Array.from({ length: TURN }, (_, step) => [Math.cos((step / TURN) * 2 * Math.PI), Math.sin((step / TURN) * 2 * Math.PI)] as const)

type Sides = readonly [Line, Line, Line, Line]

/** The four edges that best make a sheet, in turning order. */
function sheetOf(grey: Grey, edges: readonly Line[]): Sides | null {
  const facing = edges.flatMap((a, i) => edges.slice(i + 1).filter((b) => a.x * b.x + a.y * b.y < -0.8).map((b) => [a, b] as const))
  let best: { sides: Sides; score: number } | null = null
  const seen = new Map<string, number>()
  for (const [i, [a, c]] of facing.entries()) {
    for (const [b, d] of facing.slice(i + 1)) {
      if (Math.abs(a.x * b.x + a.y * b.y) > 0.5) continue
      const sides: Sides = a.x * b.y - a.y * b.x > 0 ? [a, b, c, d] : [a, d, c, b]
      const corners = cornersOf(sides)
      if (!corners || !corners.every((spot) => isNear(spot, grey))) continue
      const share = areaOf(corners) / (grey.width * grey.height)
      if (share < LEAST.area) continue
      const parts = corners.map((from, side) => {
        const to = corners[(side + 1) % 4]!
        const key = `${from.map(Math.round)} ${to.map(Math.round)}`
        const part = seen.get(key) ?? partSeen(grey, from, to)
        seen.set(key, part)
        return part
      })
      const isLighter = parts.every((part) => part > LEAST.seen)
      if (!isLighter && !parts.every((part) => part < -LEAST.seen)) continue
      const score = Math.abs(parts.reduce((all, part) => all * part, 1)) * (0.3 + share) * (isLighter ? 1 : DARKER)
      if (!best || score > best.score) best = { sides, score }
    }
  }
  return best && best.sides
}

/** Corner i is where side i begins: the sides turn clockwise around the sheet. */
function cornersOf(sides: Sides): Corners | null {
  const corners = sides.map((side, i) => cornerOf(sides.at(i - 1)!, side))
  return corners.every((corner) => corner !== null) ? (corners as unknown as Corners) : null
}

const isNear = ([x, y]: Spot, { width, height }: Grey) =>
  x > -OUTSIDE * width && y > -OUTSIDE * height && x < (1 + OUTSIDE) * width && y < (1 + OUTSIDE) * height

/** Positive when they turn clockwise on the screen. */
function areaOf(corners: Corners): number {
  return corners.reduce((sum, [x, y], i) => sum + x * corners[(i + 1) % 4]![1] - corners[(i + 1) % 4]![0] * y, 0) / 2
}

/** The part of a side along which the sheet is lighter than what is beside it, or darker when it is negative. */
function partSeen({ width, height, data }: Grey, from: Spot, to: Spot): number {
  const long = Math.hypot(to[0] - from[0], to[1] - from[1])
  const [dx, dy] = [(to[0] - from[0]) / long, (to[1] - from[1]) / long]
  const tone = (x: number, y: number) => data[Math.round(y) * width + Math.round(x)]
  let [count, found] = [0, 0]
  for (let along = 4; along < long - 4; along += 4) {
    const [x, y] = [from[0] + dx * along, from[1] + dy * along]
    if (x < 4 || y < 4 || x > width - 5 || y > height - 5) continue
    count++
    const step = tone(x - dy * 3, y + dx * 3)! - tone(x + dy * 3, y - dx * 3)!
    if (Math.abs(step) > CONTRAST) found += Math.sign(step)
  }
  return count * 4 < long / 2 ? 0 : found / count
}

/** The same corners, from the one at the top left of the photo. */
function upright(corners: Corners): Corners {
  const first = corners.reduce((best, [x, y], i) => (x + y < corners[best]![0] + corners[best]![1] ? i : best), 0)
  return [0, 1, 2, 3].map((i) => corners[(first + i) % 4]!) as unknown as Corners
}
