import type { Point, SectionLine } from '../../core/types'
import { sectionCommands } from '../change'
import { sectionMarks } from '../ghost'
import { SHORTEST_SECTION } from '../limits'
import { gap } from '../plane'
import type { MakeTool, View } from '../tool'
import { createTrace } from '../trace'

const TOO_SHORT = 'Cette coupe est trop courte.'

/** The line of a section, from one end to the other. It looks to the left of the way it is drawn. */
export const sectionTool: MakeTool = (bench) => {
  const trace = createTrace(bench, { least: null, stroke: 'line', hasFaces: false })

  function keep(from: Point, to: Point) {
    trace.clear()
    if (gap(from, to) < SHORTEST_SECTION) return bench.refuse(TOO_SHORT)
    const { project } = bench.scene()
    const line: SectionLine = { id: bench.id('section'), name: nextName(Object.values(project.sections).map(({ name }) => name)), from, to }
    if (bench.run(`Tracer la ${line.name.replace('Coupe', 'coupe')}`, sectionCommands(project, line))) bench.select([line.id])
  }

  return {
    view(): View {
      const stroke = trace.stroke()
      const [from, to] = stroke ? [stroke.from.at, stroke.to.at] : trace.ahead()
      const isLine = from !== undefined && to !== undefined && gap(from, to) >= SHORTEST_SECTION
      const { overlay, entries } = trace.view()
      return {
        isDrawing: from !== undefined, entries, overlay: [...(isLine ? sectionMarks({ from, to }) : []), ...overlay],
        hint: isLine ? "La coupe regarde du côté de la flèche. Tracez-la dans l'autre sens pour regarder de l'autre côté."
          : from ? "Touchez l'autre bout de la coupe." : "Touchez le départ de la coupe, ou tracez-la d'un trait.",
      }
    },
    hover: trace.hover,
    down: trace.down,
    move: trace.move,
    up(touch) {
      const given = trace.up(touch)
      const [from, to] = trace.points()
      if (typeof given === 'object') keep(given.from, given.to)
      else if (given === 'finished') trace.clear()
      else if (from && to) keep(from, to)
    },
    abandon: trace.abandon,
    type(field, value) {
      const problem = trace.type(field, value)
      const [from, to] = trace.points()
      if (from && to) keep(from, to)
      return problem
    },
    finish: trace.clear,
    back: trace.back,
    changed() {},
  }
}

/** "Coupe AA", "Coupe BB"… with the first letter that no section has. */
export function nextName(names: readonly string[]): string {
  for (let i = 0; ; i++) {
    const letter = String.fromCharCode(65 + (i % 26))
    const name = `Coupe ${letter}${letter}${i >= 26 ? Math.floor(i / 26) + 1 : ''}`
    if (!names.includes(name)) return name
  }
}
