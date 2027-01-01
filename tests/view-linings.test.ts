import { Mesh, Vector3, type Object3D } from 'three'
import { describe, expect, test } from 'vitest'
import type { Command } from '../src/core'
import { createShaper } from '../src/shapes'
import { createBuilding } from '../src/view/building'
import type { Looks } from '../src/view/looks'
import type { Shared } from '../src/view/materials'
import { firstHit } from '../src/view/solids'
import { createFloor } from '../src/view/walk'
import { at, box, element, path, project, wall } from './shapes-building'

/** A room of 3,80 × 2,80 m between a floor at 0,00 and another one at 2,80 m, with its three finishes. */
const commands: Command[] = [
  wall('south', path([0, 0], [4, 0]), { top: at('above', -0.2) }), wall('east', path([4, 0], [4, 3]), { top: at('above', -0.2) }),
  wall('north', path([4, 3], [0, 3]), { top: at('above', -0.2) }), wall('west', path([0, 3], [0, 0]), { top: at('above', -0.2) }),
  element('slab', 'below', { outline: box(-0.1, -0.1, 4.1, 3.1), holes: [], assembly: 'deck', top: at('floor') }),
  element('slab', 'over', { storey: 'first', outline: box(-0.1, -0.1, 4.1, 3.1), holes: [], assembly: 'deck', top: at('above') }),
  element('room', 'room', { at: [2, 1.5], use: 'interior', finishes: { floor: 'oak', walls: 'plaster', ceiling: 'render' } }),
]

const shaper = await createShaper()
const sample = project(...commands)
const building = createBuilding({ uPixel: { value: null } } as unknown as Shared, { take: () => 0, release: () => undefined } as unknown as Looks)
building.setScene({
  storeys: [{ id: 'ground', name: 'RDC', order: 0, elevation: 0 }, { id: 'first', name: 'R+1', order: 1, elevation: 3 }],
  finishes: Object.values(sample.finishes), rooms: [], north: null, location: null,
})
building.setShapes(shaper.update(sample))

/** The heights at which something is drawn in the middle of the room, as raised on the screen. */
function heightsOverTheRoom(): number[] {
  const found = new Set<number>()
  const visit = (object: Object3D, raised: number) => {
    if (!object.visible) return
    const z = raised + object.position.z
    if (object instanceof Mesh && object.geometry.hasAttribute('paint')) {
      const [spots, corners] = [object.geometry.getAttribute('position'), object.geometry.getIndex()!]
      for (let i = 0; i < corners.count; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => corners.getX(i + k)) as [number, number, number]
        const turn = (p: number, q: number) => (spots.getX(q) - spots.getX(p)) * (1.5 - spots.getY(p)) - (spots.getY(q) - spots.getY(p)) * (1.9 - spots.getX(p))
        const turns = [turn(a, b), turn(b, c), turn(c, a)]
        if (turns.every((one) => one > 0) || turns.every((one) => one < 0)) found.add(Number((spots.getZ(a) + z).toFixed(3)))
      }
    }
    for (const child of object.children) visit(child, z)
  }
  visit(building.world, 0)
  return [...found].sort((a, b) => a - b)
}

const whole = { storey: null, apart: 0, cut: null, furniture: true, people: false }
const show = (display: Partial<Parameters<typeof building.show>[0]>) => {
  building.show({ ...whole, ...display }, 0, true)
  building.step(1)
}

describe('the linings of a room', () => {
  test('are 3 mm in front of the floors, seen from the room', () => {
    show({})
    // The floor of 0.20 m and its layers, 0.02 m under the top, then the one above from 2.80 to 3.00 m.
    expect(heightsOverTheRoom()).toEqual([-0.2, -0.02, 0, 0.003, 2.797, 2.8, 2.98, 3])
  })

  test('of the ceiling are taken away with the floor that carries it, so that one looks into the room', () => {
    show({ storey: 'ground' })
    expect(heightsOverTheRoom()).toEqual([-0.2, -0.02, 0, 0.003])
  })

  test('of the ceiling rise with the floor that carries it', () => {
    show({ apart: 2 })
    expect(heightsOverTheRoom()).toEqual([-0.2, -0.02, 0, 0.003, 4.797, 4.8, 4.98, 5])
  })

  test('let a finger touch the wall or the floor behind', () => {
    show({})
    const touched = (x: number, y: number, z: number) => firstHit(building.solids.values(), new Vector3(2, 1.5, 1.5), new Vector3(x, y, z), {})?.id
    expect([touched(1, 0, 0), touched(0, 0, -1), touched(0, 0, 1)]).toEqual(['east', 'below', 'over'])
  })

  test('change nothing under the feet of a visitor, nor how near to a wall he can go', () => {
    const floor = createFloor(() => building.solids.values())
    let spot: readonly [number, number, number] = [2, 1.5, 0]
    for (let i = 0; i < 60; i++) spot = floor.walk([...spot], 0.1, 0)
    // The face of the wall is at 3.90 m, and a visitor takes 0.20 m on each side.
    expect(spot[0]).toBeCloseTo(3.7, 2)
    expect(spot[2]).toBeCloseTo(0, 3)
  })
})
