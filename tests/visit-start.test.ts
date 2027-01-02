import { expect, test } from 'vitest'
import { boxOf, type Box } from '../src/app/framing'
import { sceneOf } from '../src/app/scene'
import { standsOf, startOn } from '../src/app/visit/start'
import { apply, type Command, type Id, type Point, type Project } from '../src/core'
import { projectRooms } from '../src/plan'
import { createShaper } from '../src/shapes'
import { reduced } from '../server/project/reduce'
import { add, after, given } from './core-sample'
import { at, box, house, path, room, shell, slab } from './levels-house'

const door = (id: Id, wall: Id, position: number): Command => add('elements', {
  id, type: 'opening', storey: 'rdc', wall, kind: 'door', position: given(position), width: given(1), sill: given(0), height: given(2.1),
})

/** 12 m by 6 m: a loggia 2 m wide at the west end, behind a façade wall at x = 2, then two rooms. The front door is in the east wall. */
const home = (...doors: Command[]) => house(
  ...shell('wall', [0, 12]), slab('ground', box(-0.34, -0.34, 12.34, 6.34), at('zero')),
  add('elements', { id: 'back', type: 'wall', storey: 'rdc', path: path([2, 0], [2, 6]), assembly: 'thick', line: 'left', external: true, base: at('zero'), top: at('zero', 2.9) }),
  add('elements', { id: 'middle', type: 'wall', storey: 'rdc', path: path([7, 0], [7, 6]), assembly: 'thin', line: 'centre', external: false, base: at('zero'), top: at('zero', 2.9) }),
  room('loggia', 'Loggia', [1, 3], { use: 'terrace' }), room('sejour', 'Séjour', [5, 3]), room('hall', 'Hall', [8, 5]), ...doors,
)

/** Where a visit of the ground floor begins, as the 3D view is told. `from` is where somebody stands on another storey. */
async function startOf(project: Project, from?: Point) {
  const shaper = await createShaper()
  const volumes = new Map([...shaper.update(project)].flatMap(([id, shape]) => {
    const around: Box | null = shape && boxOf(shape)
    return around ? [[id, around] as const] : []
  }))
  return startOn(project, standsOf(project, sceneOf(project, projectRooms(project)), volumes, () => 0), volumes, 'rdc', from)
}

async function startsIn(project: Project): Promise<Id | undefined> {
  const place = (await startOf(project))?.at
  return Object.values(project.elements).find((element) => element.type === 'room' && element.at[0] === place?.[0] && element.at[1] === place[1])?.id
}

const start = (to: unknown): Command => ({ do: 'set', in: 'storeys', id: 'rdc', field: ['visit'], to })
/** In the living room, looking at the loggia. */
const CHOSEN = { at: [5.5, 2], towards: 180 } as const
const front = door('front', 'wall-east', 1)

test('a visit starts behind the front door, and not in a loggia whose door comes first', async () => {
  // Its door is in the list before the front door, and nearer to the name of the living room than the front door is to that of the hall.
  expect(await startsIn(home(door('bay', 'back', 2), door('front', 'wall-east', 1)))).toBe('hall')
})

test('a building that one only enters over its terrace is visited from there on', async () => {
  expect(await startsIn(home(door('bay', 'back', 2)))).toBe('sejour')
})

test('nobody starts in a duct, even when it comes first', async () => {
  const duct = { do: 'set', in: 'elements', id: 'loggia', field: ['use'], to: 'void' } satisfies Command
  expect(await startsIn(home(duct))).toBe('sejour')
})

test('a visit of a storey starts where the architect chose, looking the same way, also for who comes from another storey', async () => {
  const chosen = home(front, start(CHOSEN))
  expect(await startOf(chosen)).toEqual({ at: [5.5, 2, 0], towards: 180 })
  expect(await startOf(chosen, [9, 4])).toEqual({ at: [5.5, 2, 0], towards: 180 })
  // Without it, one arrives in the room under or over.
  expect(await startOf(home(front), [9, 4])).toEqual({ at: [9, 4, 0] })
})

test('once no room is around the chosen place any more, the visit starts behind the front door again', async () => {
  const gone: Command = { do: 'remove', from: 'elements', id: 'sejour' }
  expect(await startsIn(home(front, start(CHOSEN), gone))).toBe('hall')
  // A wall of 0,34 m now stands on it.
  const walled = add('elements', { id: 'new', type: 'wall', storey: 'rdc', path: path([5.5, 0], [5.5, 6]), assembly: 'thick', line: 'centre', external: false, base: at('zero'), top: at('zero', 2.9) })
  expect(await startsIn(home(front, start(CHOSEN), walled))).toBe('hall')
})

test('the chosen start can be removed, and taken back', async () => {
  const chosen = home(front, start(CHOSEN))
  const removed = after(chosen, [start(null)])
  expect(removed.storeys.rdc).toEqual(home(front).storeys.rdc)
  expect(await startsIn(removed)).toBe('hall')
})

test('a start needs a place and a direction between 0 and 360 degrees', () => {
  const refused = (to: unknown) => apply(home(front), [start(to)], 'architect')
  expect(refused({ at: [5.5, 2] })).toMatchObject({ ok: false, reason: 'Direction : champ obligatoire.' })
  expect(refused({ at: [5.5, 2], towards: 400 })).toMatchObject({ ok: false, reason: 'Direction : il faut un nombre entre 0 et 360.' })
  expect(refused({ at: [5.5, 2, 0], towards: 90 })).toMatchObject({ ok: false, reason: 'Emplacement : il faut deux coordonnées.' })
  expect(refused({ at: [5.5, 2], towards: 90, room: 'sejour' })).toMatchObject({ ok: false })
})

test('a client link starts the visit at the same place', () => {
  const shows = { storeys: null, furniture: true, people: true, finishes: true, surroundings: true, rooms: true, sections: true, elevations: true, views: true }
  const { project } = reduced(home(front, start(CHOSEN)), [], 'Visite', shows)
  expect(Object.values(project.storeys).map(({ name, visit }) => [name, visit])).toEqual([['RDC', CHOSEN], ['Étage', undefined]])
  expect(apply(project, [], 'architect')).toMatchObject({ ok: true })
})
