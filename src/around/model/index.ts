import type { Point } from '../../core/types'
import { find, known } from '../../core/values'
import { heightOfLand } from '../../ground/at'
import { union } from '../../plan/arrangement'
import { boxesMeet, boxOf, contains } from '../../plan/polygon'
import { changed } from '../changes'
import { fromProject, toProject } from '../frame'
import { isHidden, standingOf, treeStanding } from '../heights'
import { OWNER, type AroundModel, type Beside, type Extract, type HeightFrom, type ModelOrder } from '../types'
import { heightsOf, reliefMesh } from './ground'
import { groundPicture } from './picture'
import { createVolumes, laid } from './volumes'

/** A tree is a ball on a pin, as in a model of cardboard: this part of its height, and never wider than this. */
const CROWN = { share: 0.34, widest: 5 }
/** What a drawing of the building and its neighbours can show, in metres from the building. */
const BESIDE = 60
/** Radius and sides of the ring that marks a tree without a height. */
const RING = { radius: 1.2, sides: 10 }

const ESTIMATED: ReadonlySet<HeightFrom> = new Set(['storeys', 'rule'])

/** Turns an extract into what the viewer draws. Null while level 0.00 has no height: nothing could be placed without a guess. */
export function makeModel(extract: Extract, { around, north, footprint, hasBasement, land }: ModelOrder): AroundModel | null {
  const zero = known(around.zero)
  if (zero === undefined) return null
  const { relief, grounds: areas, radius } = extract
  const { neighbours, trees } = changed(extract, around)
  const [place, back] = [toProject(around.at, north), fromProject(around.at, north)]
  const heights = heightsOf(relief)
  const onMaps = (at: Point) => heights(back(at)) - zero
  const ground = (at: Point) => (land && contains(land.outline, at) ? heightOfLand(land, at) : onMaps(at))
  const volumes = createVolumes()
  const standing: number[] = []
  const balls: number[] = []
  const ballOwners: number[] = []
  const beside: Beside[] = []
  const building = boxOf(footprint.length > 0 ? footprint.flatMap(({ outer }) => outer) : [[0, 0]])
  const counts: AroundModel['counts'] = { measured: 0, architect: 0, storeys: 0, rule: 0, unknown: 0 }

  const stand = (at: Point, wide: number, base: number, top: number, from: HeightFrom) =>
    standing.push(...at, wide, base, top, ESTIMATED.has(from) ? 1 : 0, 0, 0) / OWNER - 1

  for (const one of neighbours) {
    if (isHidden(around, one.id)) continue
    const outlines = one.footprint.map((area) => laid(area, place))
    const { from, top, bottom } = standingOf(one, around)
    const spots = outlines.flatMap(({ outer }) => outer)
    // A volume without a level face below has no outline. Its points say where it stands.
    for (let i = 0; spots.length < 3 && one.volume && i < one.volume.points.length; i += 3) spots.push(place([one.volume.points[i]!, one.volume.points[i + 1]!]))
    if (spots.length === 0) continue
    counts[from]++
    const { minX, minY, maxX, maxY } = boxOf(spots)
    const middle: Point = [(minX + maxX) / 2, (minY + maxY) / 2]
    const wide = Math.hypot(maxX - minX, maxY - minY) / 2
    const grounds = spots.map(ground)
    const [low, mean] = [Math.min(...grounds), grounds.reduce((sum, v) => sum + v, 0) / spots.length]
    // Real faces are measured above the sea. Moved by the architect, they stand on the ground of their new place as they stood on that of the map.
    const moved = one.volume && find(around.corrections, one.id)?.moved
    const [east, north] = back(middle)
    const lift = moved ? ground(middle) - ground(place([east - moved[0], north - moved[1]])) : 0
    const solid = one.volume && lift !== 0 ? { ...one, volume: { ...one.volume, points: one.volume.points.map((value, i) => (i % 3 === 2 ? value + lift : value)) } } : one
    const foot = solid.volume ? solid.volume.points.reduce((least, v, i) => (i % 3 === 2 ? Math.min(least, v) : least), Infinity) - zero : mean
    if (outlines.length > 0 && boxesMeet(building, { minX, minY, maxX, maxY }, BESIDE)) beside.push({ footprint: outlines, height: from === 'unknown' ? null : foot + top })
    if (solid.volume) volumes.solid(solid, stand(middle, wide, low, foot + top, from), place, zero, ground, one.height ? top / one.height : 1)
    else if (from === 'unknown') volumes.outline(outlines, stand(middle, wide, low, low, from), ground)
    else volumes.block(outlines, stand(middle, wide, low, mean + top, from), ground, bottom > 0 ? mean + bottom : null, mean + top)
  }

  for (const tree of trees) {
    if (isHidden(around, tree.id)) continue
    const at = place(tree.at)
    const base = ground(at)
    const { from, top } = treeStanding(tree, around)
    if (from === 'unknown') {
      const owner = stand(at, RING.radius, base, base, from)
      const spots = Array.from({ length: RING.sides }, (_, i) => {
        const turn = (i / RING.sides) * 2 * Math.PI
        return [at[0] + Math.cos(turn) * RING.radius, at[1] + Math.sin(turn) * RING.radius, base + 0.08]
      })
      spots.forEach((to, i) => volumes.edge(spots[(i || spots.length) - 1]!, to, owner))
      continue
    }
    const wide = Math.min(top * CROWN.share, CROWN.widest)
    const owner = stand(at, wide, base, base + top, 'measured')
    balls.push(...at, base + top - wide, wide)
    ballOwners.push(owner)
    volumes.edge([...at, base], [...at, base + top - wide], owner)
  }

  const made = volumes.done()
  const shown = reliefMesh(relief, place, back, onMaps, land
    ? { footprint: union([{ outer: land.outline.outer, holes: [] }, ...footprint]).map(({ outer }) => ({ outer, holes: [] })), to: (at) => heightOfLand(land, at) }
    : { footprint, to: hasBasement ? 'open' : 'closed' })
  let [low, high] = [Infinity, -Infinity]
  for (const positions of [shown.positions, made.volumes.positions]) {
    for (let i = 2; i < positions.length; i += 3) [low, high] = [Math.min(low, positions[i]!), Math.max(high, positions[i]!)]
  }
  return {
    ...made,
    standing: new Float32Array(standing),
    crowns: { balls: new Float32Array(balls), owners: new Uint16Array(ballOwners) },
    relief: shown,
    levels: { across: relief.across, heights: Float32Array.from(relief.heights, (height) => height - zero) }, land: land ?? null,
    ground: groundPicture(areas, relief.reach, back), footprint,
    centre: place([0, 0]), radius, low, high, counts, beside,
  }
}
