import type { Extract } from '../src/around/types'
import type { TOWN } from '../checks/town.ts'
import { box, neighbour, town } from './around-town'

/** The town of the check of the running app, as the maps would have given it. */
export function townOf({ id, neighbours, trees }: typeof TOWN): Extract {
  const ground = (y: number) => 30 + y / 20
  return town({
    id,
    neighbours: Object.entries(neighbours).map(([name, one]) => {
      const [west, south, wide, deep] = one.box
      const [east, north, middle] = [west + wide, south + deep, south + deep / 2]
      const roof = 'eaves' in one ? [ground(south) + one.eaves, ground(middle) + one.height] as const : null
      return neighbour(name, box(west, south, wide, deep), {
        ...('height' in one && { height: one.height }), ...('storeys' in one && { storeys: one.storeys }),
        ...(roof && {
          volume: {
            points: new Float64Array([west, south, roof[0], east, south, roof[0], east, north, roof[0], west, north, roof[0], west, middle, roof[1], east, middle, roof[1]]),
            faces: [[0, 1, 5, 4], [1, 2, 5], [2, 3, 4, 5], [3, 0, 4]],
          },
        }),
      })
    }),
    trees: Object.entries(trees).map(([name, one]) => ({ id: name, at: [...one.at], height: 'height' in one ? one.height : null })),
  })
}
