import { anything, choice, identifier, number, object, seen, variant } from './check'

/** Its names are not references: a figure that was read stays when what it measures is removed. */
const bound = variant('kind', {
  level: object({ kind: anything, level: identifier }),
  wall: object({ kind: anything, wall: identifier, face: choice('left', 'right', 'path') }, { end: choice('start', 'end') }),
  opening: object({ kind: anything, opening: identifier, edge: choice('start', 'end', 'sill', 'head') }),
  point: object({ kind: anything, element: identifier, point: number((v) => Number.isInteger(v) && v >= 0, "ce point n'existe pas") }),
  top: object({ kind: anything, element: identifier }),
  bottom: object({ kind: anything, element: identifier }),
})

/** What a written length runs between. */
export const tie = object({ from: bound, to: bound }, { along: number(), seen })
