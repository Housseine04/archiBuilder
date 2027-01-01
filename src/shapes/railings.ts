import { elementName, of } from '../core/french'
import { segmentsOf } from '../core/path'
import type { Path, Project, Railing } from '../core/types'
import { find } from '../core/values'
import { pathLength } from '../plan'
import { RAILING } from './display'
import { runsOf } from './following'
import { together, type Kit, type Volume } from './kit'
import { flat, looksOf, missingValues, readingOf, shapeOf, type Reading } from './reading'
import { ribbon } from './ribbon'
import { sloping, type Edge } from './sloping'
import type { Shape } from './types'

/** Two distances along the path. */
type Span = readonly [from: number, to: number]

const onNoses = (plus: number): Edge => ({ on: 'nose', plus })
const onFoot = (plus: number): Edge => ({ on: 'foot', plus })

/** Level along its path, or parallel to the steps of the stair that it follows, and level again beside its landings. */
export function makeRailing(project: Project, railing: Railing, kit: Kit): Shape {
  const read = readingOf(project)
  const low = read.height(railing.base, 'le décalage de son bas')
  const height = read.value(railing.height, 'sa hauteur')
  const { path, style, finish } = railing
  const whole: Span[] = [[0, pathLength(path)]]
  const bands = (spans: readonly Span[], width: number) => spans.flatMap(([from, to]) => ribbon(path, from, to, width / 2, -width / 2) ?? [])
  const without = (reason: string) => flat(project, railing, reason, bands(whole, RAILING.rail.width)[0] ?? null, low)
  const stair = readStair(project, railing, read)
  if (read.unknown.length > 0) return without(missingValues(read.unknown))
  const runs = stair === undefined ? undefined : runsOf(project, railing)
  if (runs === null) return without(`${stair} n'a pas de marches`)

  const fill = (spans: readonly Span[], width: number, bottom: Edge, top: Edge): Volume | null => (runs
    ? together(spans.flatMap((span) => sloping(path, runs, span, width, bottom, top)))
    : kit.carve({ polygons: bands(spans, width), low: low + bottom.plus, high: low + top.plus }))
  const { rail, foot, bar, post, gap } = RAILING
  const under = height - rail.height
  if (style === 'solid') {
    const volume = fill(whole, RAILING.solid, onFoot(0), onNoses(height))
    return shapeOf(railing, [volume && { role: 'body', finish: finish ?? null, ...volume }])
  }
  if (style === 'glass') {
    const { opaque, glass } = looksOf(project, finish)
    const holders = together([fill(whole, foot.width, onFoot(0), onNoses(foot.height)), fill(whole, rail.width, onNoses(under), onNoses(height))])
    const pane = fill(whole, RAILING.glass, onNoses(foot.height), onNoses(under))
    return shapeOf(railing, [
      holders && { role: 'rail', finish: opaque, ...holders },
      pane && { role: 'glass', finish: glass, ...pane },
    ])
  }
  const { posts, bays, bars } = partsOf(path, runs?.slice(1).map(([knot]) => knot!.at) ?? [])
  const metal = together([
    fill(whole, rail.width, onNoses(under), onNoses(height)),
    fill(posts, post, onFoot(0), onNoses(under)),
    fill(bays, bar, onNoses(gap), onNoses(gap + rail.height)),
    fill(bars, bar, onNoses(gap + rail.height), onNoses(under)),
  ])
  return shapeOf(railing, [metal && { role: 'rail', finish: finish ?? null, ...metal }])
}

/** Reads what the slope of a railing takes from the stair that it follows, and gives the name of that stair. */
function readStair(project: Project, railing: Railing, read: Reading): string | undefined {
  const stair = railing.stair === undefined ? undefined : find(project.elements, railing.stair)
  if (stair?.type !== 'stair') return undefined
  const name = elementName(project, stair)
  read.height(stair.from, `le décalage du départ ${of(name)}`)
  read.height(stair.to, `le décalage de l'arrivée ${of(name)}`)
  read.value(stair.width, `la largeur ${of(name)}`)
  read.value(stair.risers, `le nombre de contremarches ${of(name)}`)
  for (const { at, length } of stair.landings ?? []) {
    read.value(at, `la place d'un palier ${of(name)}`)
    read.value(length, `la longueur d'un palier ${of(name)}`)
  }
  return name
}

/**
 * Posts at the ends, at the corners and where the slope has a break, others between them where they are far apart, and equal clear
 * widths between the bars.
 */
function partsOf(path: Path, breaks: readonly number[]): { posts: Span[]; bays: Span[]; bars: Span[] } {
  const { post, bay, bar, gap } = RAILING
  const starts = [0]
  let begin = 0
  for (const { length } of segmentsOf(path, false)) {
    const end = begin + length
    const between = breaks.filter((at) => at > begin + post && at < end - post)
    for (const stop of [...between, end]) {
      const from = starts.at(-1)!
      const count = Math.ceil((stop - from) / bay - 1e-6)
      for (let i = 1; i <= count; i++) starts.push(from + ((stop - from) * i) / count)
    }
    begin = end
  }
  const last = starts.length - 1
  const posts = starts.map((at, i): Span => (i === 0 ? [0, post] : i === last ? [at - post, at] : [at - post / 2, at + post / 2]))
  const bays = posts.slice(1).map(([to], i): Span => [posts[i]![1], to]).filter(([from, to]) => to > from)
  const bars = bays.flatMap(([from, to]) => {
    const count = Math.max(0, Math.ceil((to - from - gap) / (gap + bar) - 1e-6))
    const clear = (to - from - count * bar) / (count + 1)
    return Array.from({ length: count }, (_, i): Span => {
      const start = from + clear + i * (clear + bar)
      return [start, start + bar]
    })
  })
  return { posts, bays, bars }
}
