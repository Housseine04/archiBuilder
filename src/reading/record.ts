import { codesProblem, readLines } from './lines'
import type { SheetState } from './exchange'
import type { KeptReading, Problem } from './types'

/** Far above any sheet: about 1,500 lines. */
const LONGEST = 64_000

export type Recorded =
  | { refused: string }
  /** `things`: how many the whole reading holds. The lines of the problems are counted in what was given. */
  | { refused: null; reading: KeptReading; things: number; problems: Problem[] }

/** The lines that Claude gave for a sheet, to be kept. With `isMore`, they complete what is already there. */
export function recorded({ sheet, parts, reading }: SheetState, given: string, isMore: boolean, at: number): Recorded {
  if (given.trim() === '') return { refused: 'Il faut la lecture de la feuille.' }
  // Lines that were not understood were given back to Claude: what it adds comes in their place.
  const before = isMore && reading ? understood(reading) : []
  const lines = [...before, given].join('\n')
  if (lines.length > LONGEST) return { refused: 'Cette lecture est trop longue.' }
  const { reading: { things }, problems } = readLines({ lines, parts })
  if (things.length === 0) return { refused: "Cette réponse ne contient aucune ligne de lecture." }
  const problem = codesProblem({ lines, parts })
  if (problem) return { refused: problem }
  return {
    refused: null, reading: { sheet, lines, parts, at, used: isMore ? reading?.used ?? [] : [] }, things: things.length,
    problems: problems.map(({ line, text }) => ({ line: line - before.length, text })),
  }
}

function understood({ lines, parts }: KeptReading): string[] {
  const wrong = new Set(readLines({ lines, parts }).problems.map(({ line }) => line))
  return lines.split('\n').filter((_, i) => !wrong.has(i + 1))
}
