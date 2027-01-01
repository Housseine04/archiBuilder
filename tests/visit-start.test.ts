import { expect, test } from 'vitest'
import { boxOf, type Box } from '../src/app/framing'
import { sceneOf } from '../src/app/scene'
import { entranceOf, placeOn, standsOf } from '../src/app/visit/start'
import type { Command, Id, Project } from '../src/core'
import { projectRooms } from '../src/plan'
import { createShaper } from '../src/shapes'
import { add, given } from './core-sample'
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

async function startsIn(project: Project): Promise<Id | undefined> {
  const shaper = await createShaper()
  const volumes = new Map([...shaper.update(project)].flatMap(([id, shape]) => {
    const around: Box | null = shape && boxOf(shape)
    return around ? [[id, around] as const] : []
  }))
  const place = placeOn(standsOf(project, sceneOf(project, projectRooms(project)), volumes, () => 0), 'rdc', null, entranceOf(project, volumes, 'rdc'))
  return Object.values(project.elements).find((element) => element.type === 'room' && element.at[0] === place?.[0] && element.at[1] === place[1])?.id
}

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
