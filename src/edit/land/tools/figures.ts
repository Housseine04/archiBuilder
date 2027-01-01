import type { Entry } from '../../types'
import { figuresOf, withFigure } from '../figures'
import { thePart } from '../parts'
import type { LandBench, LandPart } from '../types'

/** The figures of the part that was just made, so that a height can be typed at once. */
export function figuresAfter(bench: LandBench, kind: LandPart['kind']): Entry[] {
  const part = bench.selected()
  return part?.kind === kind ? figuresOf(bench.scene().project, part) : []
}

/** Writes a figure of the part that is chosen. Null is a value that is not known. */
export function giveFigure(bench: LandBench, field: string, value: number | null): null {
  const part = bench.selected()
  if (part) bench.put(`Modifier ${thePart(part)}`, withFigure(bench.scene().project, part, field, value))
  return null
}
