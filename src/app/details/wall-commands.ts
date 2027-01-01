import type { Command, Id, Value, Wall, WallCap } from '../../core/types'
import { setAll } from '../panels/common'

const UNKNOWN: Value = { status: 'unknown' }

/** A cap whose sizes are asked for. */
export const addCap = (walls: readonly Wall[]): Command[] => walls.filter(({ cap }) => !cap).flatMap((wall) =>
  setAll('elements', [wall], ['cap'], { thickness: UNKNOWN, left: UNKNOWN, right: UNKNOWN } satisfies WallCap))

/** A top made of something else. Where it starts is asked for, above the level of the top of the wall. */
export const addUpper = (walls: readonly Wall[], assembly: Id, flushOf: (wall: Wall) => Wall['line']): Command[] =>
  walls.filter(({ upper }) => !upper).flatMap((wall) => setAll('elements', [wall], ['upper'], {
    from: { level: wall.top.level, offset: UNKNOWN }, assembly, flush: flushOf(wall),
  } satisfies Wall['upper']))

export const withoutPart = (walls: readonly Wall[], part: 'cap' | 'upper'): Command[] => setAll('elements', walls, [part], null)
