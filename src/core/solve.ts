import type { Figures } from './figures'
import { writesTo } from './found'
import type { Wanted } from './found'
import { measure, metres } from './french'
import { lineThrough } from './lines'
import type { Option } from './open'
import { writtenOn } from './origins'
import type { Project } from './types'
import { clean, find } from './values'
import { withWrites } from './writes'

/** Gives the values for which written lengths come out as they are written, when nothing else is missing between their ends. */
export function solver(project: Project, { lengths }: Figures): (wanted: Wanted) => Option[] {
  const open = lengths.filter(({ bounds, along }) => !lineThrough(project, bounds, along))
  return ({ places, unit }) => {
    if (open.length === 0 || unit !== 'm' || !places.every((place) => 'in' in place)) return []
    // A length follows a value evenly, so that two attempts are enough to know it for every value.
    const [one, two] = [1, 2].map((value) => withWrites(project, writesTo(places, value))) as [Project, Project]
    const found = open.flatMap(({ bounds, along, dimensions, choice }): Option[] => {
      const spans = [one, two].map((attempt) => {
        const line = lineThrough(attempt, bounds, along)
        return line && line.at[1]! - line.at[0]!
      })
      if (spans[0] === undefined || spans[1] === undefined) return []
      const [start, rate] = [2 * spans[0] - spans[1], spans[1] - spans[0]]
      if (Math.abs(rate) < 1e-6) return []
      return dimensions.filter(({ value }) => typeof choice !== 'number' || choice === value).flatMap((dimension): Option[] => {
        const values = [1, -1].map((way) => clean((way * dimension.value - start) / rate)).filter((value) => suits(project, places, value))
        const value = values.sort((a, b) => Math.abs(a) - Math.abs(b))[0]
        if (value === undefined) return []
        const { origin, label } = writtenOn(project, [dimension], dimension.value)
        return value === dimension.value
          ? [{ value, origin, label, writes: writesTo(places, value, origin) }]
          : [{ value, origin: { kind: 'calculated' }, label: `${measure(value, unit)}, pour ${metres(dimension.value)} ${label.slice(label.indexOf(', ') + 2)}`, writes: writesTo(places, value) }]
      })
    })
    return found.filter(({ value }, i) => found.findIndex((other) => other.value === value) === i).sort((a, b) => a.value - b.value)
  }
}

/** Only an offset can be negative, and an opening stays on its wall. */
function suits(project: Project, places: Wanted['places'], value: number): boolean {
  return places.every((place) => {
    if (!('in' in place) || place.field.at(-1) === 'offset' || place.field.at(-1) === 'elevation') return true
    const opening = find(project.elements, place.id)
    return place.field[0] === 'position' && opening ? value >= 0 : value > 0
  })
}
