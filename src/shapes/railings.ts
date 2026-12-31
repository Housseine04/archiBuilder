import { segmentsOf } from '../core/path'
import type { Path, Project, Railing } from '../core/types'
import { pathLength } from '../plan'
import { RAILING } from './display'
import { together, type Kit, type Volume } from './kit'
import { flat, looksOf, missingValues, readingOf, shapeOf } from './reading'
import { ribbon } from './ribbon'
import type { Shape } from './types'

/** Two distances along the path. */
type Span = readonly [from: number, to: number]

export function makeRailing(project: Project, railing: Railing, kit: Kit): Shape {
  const read = readingOf(project)
  const low = read.height(railing.base, 'le décalage de son bas')
  const high = low + read.value(railing.height, 'sa hauteur')
  const { path, style, finish } = railing
  const whole: Span[] = [[0, pathLength(path)]]
  const bands = (spans: readonly Span[], width: number) => spans.flatMap(([from, to]) => ribbon(path, from, to, width / 2, -width / 2) ?? [])
  if (read.unknown.length > 0) return flat(project, railing, missingValues(read.unknown), bands(whole, RAILING.rail.width)[0] ?? null, low)

  const fill = (spans: readonly Span[], width: number, bottom: number, top: number): Volume | null =>
    kit.carve({ polygons: bands(spans, width), low: bottom, high: top })
  const { rail, foot, bar, post, gap } = RAILING
  const under = high - rail.height
  if (style === 'solid') {
    const volume = fill(whole, RAILING.solid, low, high)
    return shapeOf(railing, [volume && { role: 'body', finish: finish ?? null, ...volume }])
  }
  if (style === 'glass') {
    const { opaque, glass } = looksOf(project, finish)
    const holders = together([fill(whole, foot.width, low, low + foot.height), fill(whole, rail.width, under, high)])
    const pane = fill(whole, RAILING.glass, low + foot.height, under)
    return shapeOf(railing, [
      holders && { role: 'rail', finish: opaque, ...holders },
      pane && { role: 'glass', finish: glass, ...pane },
    ])
  }
  const { posts, bays, bars } = partsOf(path)
  const lower = low + gap
  const metal = together([
    fill(whole, rail.width, under, high),
    fill(posts, post, low, under),
    fill(bays, bar, lower, lower + rail.height),
    fill(bars, bar, lower + rail.height, under),
  ])
  return shapeOf(railing, [metal && { role: 'rail', finish: finish ?? null, ...metal }])
}

/** Posts at the ends and at the corners, others between them where they are far apart, and equal clear widths between the bars. */
function partsOf(path: Path): { posts: Span[]; bays: Span[]; bars: Span[] } {
  const { post, bay, bar, gap } = RAILING
  const starts = [0]
  for (const { length } of segmentsOf(path, false)) {
    const from = starts.at(-1)!
    const count = Math.ceil(length / bay - 1e-6)
    for (let i = 1; i <= count; i++) starts.push(from + (length * i) / count)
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
