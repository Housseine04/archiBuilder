import { expect, test } from 'vitest'
import { doubtOf } from '../src/app/reading/doubt'
import { findingsOf, propose, readLines } from '../src/reading'
import { after, emptyVilla, groundLines, kept, pen } from './reading-villa'

const at = pen([493, 1564], 50)

/** What the review says of a door drawn 0.90 m wide in an inner wall, whose place no figure gives. */
function doubtOn(end: string): string | null {
  const start = emptyVilla()
  const reading = kept('plan0', `${groundLines()}\nporte r6 ${at(11, 6.95)} ${at(11.9, 6.95)} vers ${at(11, 7.85)} ${end}`)
  const project = after(start, propose(start, [reading]).commands, 'claude')
  const things = readLines(reading).reading.things
  const door = findingsOf(project, 'plan0').find(({ entry }) => entry === `lu.plan0.${things.at(-1)!.id}`)!
  return doubtOf(door, things)
}

test('only a doubt that Claude told is given as his', () => {
  // Claude said nothing: the width is written, and the place was measured on the drawing.
  expect(doubtOn('l "0,90"')).toBe('Mesuré sur le dessin, et non écrit.')
  // He said 60 %, and the app does not make it 42 % because the place is measured.
  expect(doubtOn('l "0,90" ~60')).toBe("Claude n'en est sûr qu'à 60 %.")
  // 1.90 m is written where 0.90 m is drawn.
  expect(doubtOn('l "1,90"')).toBe('Le dessin ne mesure pas ce qui est écrit : « 1,90 ».')
})
