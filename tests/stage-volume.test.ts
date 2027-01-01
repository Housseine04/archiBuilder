import { expect, test } from 'vitest'
import { createSelection } from '../src/app/selection'
import { createStage } from '../src/app/stage'
import { createStore } from '../src/app/store'
import type { Id, Project, Value } from '../src/core/types'
import { analyse } from '../src/project'
import { createShaper, type Shape } from '../src/shapes'
import { withSettings } from './draw-reading'
import { assembly, known, storey, straight, unknown, wall } from './plan-building'

const shaper = await createShaper()

/** What the stage knows of a wall of 5.00 m, 0.20 m thick, once the worker sent its shape. */
function extentWith(height: Value) {
  const project: Project = {
    ...withSettings(storey([assembly('plain', 0.2)], [{ ...wall('wall', straight([0, 0], [5, 0]), 'plain'), top: { level: 'level', offset: height } }])),
    levels: { level: { id: 'level', name: 'RDC', elevation: known(0) } },
  }
  let give = (_: ReadonlyMap<Id, Shape | null>) => {}
  const state = createStore({ project, rooms: analyse(project).rooms, land: null })
  const desk = { state, onShapes: (listener: typeof give) => { give = listener } }
  const stage = createStage(desk as never, createSelection(desk as never))
  give(shaper.update(project))
  return stage.state.get().extent
}

test('a wall without its height is only a line on the floor: the maquette has nothing to show, and no view of it is exported', () => {
  expect(extentWith(unknown)).toBeNull()
})

test('with its height it fills 5.00 × 0.20 × 2.80 m', () => {
  const { min, max } = extentWith(known(2.8))!
  expect(max.map((end, axis) => end - min[axis]!)).toEqual([5, 0.2, 2.8].map((size) => expect.closeTo(size, 5)))
})
