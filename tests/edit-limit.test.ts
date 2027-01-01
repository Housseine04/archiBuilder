import { describe, expect, test } from 'vitest'
import { limitTool } from '../src/edit/tools/limit'
import { sceneOf } from '../src/edit/scene'
import type { Tool } from '../src/edit/tool'
import type { Touch } from '../src/edit/types'
import type { Command, Id, Limit, Point } from '../src/project'
import { BOX, CLOSE, roomAt, site, wallAt } from './edit-hand'

/** The tool on its own, as the board holds it, on the ground floor of a house of 6 m by 4 m inside. */
function hand(more: Command[] = [roomAt('sejour', 'Séjour', [1, 2]), roomAt('cuisine', 'Cuisine', [5, 2])]) {
  const { session, areas } = site([...BOX, ...more])
  const labels: string[] = []
  let selected: readonly Id[] = []
  const run = (label: string, commands: Command[]) => {
    labels.push(label)
    return session.run(commands, { author: 'architect', label }).ok
  }
  const tool: Tool = limitTool({
    scene: () => sceneOf(session.project, 'ground'),
    choices: () => { throw new Error('A limit has no choices') }, choose() {}, selected: () => selected, select: (ids) => { selected = ids }, hole: () => null, chooseHole() {},
    id: (kind) => `${kind}-${labels.length}`, run, refuse() {},
    put: (label, elements) => run(label, elements.map((entry): Command => ({ do: 'add', to: 'elements', entry: { ...entry } }))),
  })
  const touch = (at: Point): Touch => ({ at, reach: CLOSE })
  return {
    tool, areas, labels, selected: () => selected,
    limits: () => Object.values(session.project.elements).filter((one): one is Limit => one.type === 'limit').map(({ path }) => path.points),
    tap(...points: Point[]) {
      for (const at of points) {
        tool.down(touch(at))
        tool.up(touch(at))
      }
    },
    drag(from: Point, to: Point, isLetGo = true) {
      tool.down(touch(from))
      tool.move(touch(to))
      if (isLetGo) tool.up(touch(to))
    },
    hover: (at: Point) => tool.hover(touch(at)),
    hint: () => tool.view().hint,
  }
}

describe('the line where a room ends without a wall', () => {
  test('goes from a wall to another one in one stroke, and divides the area', () => {
    const { tap: _, drag, areas, limits, labels, selected } = hand()
    // Both rooms are in the same place at first: 6 × 4 = 24 m² each.
    expect(areas()).toEqual({ Séjour: 24, Cuisine: 24 })
    drag([2.5, 0], [2.5, 4])
    expect(limits()).toEqual([[[2.5, 0], [2.5, 4]]])
    // 2.5 × 4 = 10 m², and 3.5 × 4 = 14 m².
    expect(areas()).toEqual({ Séjour: 10, Cuisine: 14 })
    expect(labels).toEqual(['Tracer la limite'])
    expect(selected()).toEqual(['limit-0'])
  })

  test('says both areas before the hand lets go', () => {
    const { drag, hint, limits } = hand()
    drag([2.5, 0], [2.5, 4], false)
    expect(hint()).toBe('La limite sépare deux espaces : 10,00 m² et 14,00 m².')
    expect(limits()).toEqual([])
  })

  test('takes a corner in the room, and ends on the wall that it comes to', () => {
    const { tap, hover, hint, areas, limits } = hand()
    expect(hint()).toBe('Touchez un mur : la limite part de là.')
    tap([2, 0], [2, 3])
    expect(limits()).toEqual([])
    hover([5, 3])
    expect(hint()).toBe("La limite ne sépare encore rien : menez-la jusqu'à un mur, ou touchez deux fois le dernier point.")
    tap([6, 3])
    expect(limits()).toEqual([[[2, 0], [2, 3], [6, 3]]])
    // The corner takes 4 × 3 = 12 m² of the 24.
    expect(areas()).toEqual({ Séjour: 12, Cuisine: 12 })
  })

  test('a stroke that stops in the room goes on with the next touch', () => {
    const { drag, tap, limits, tool } = hand()
    drag([2, 0], [2, 3])
    expect(limits()).toEqual([])
    expect(tool.view().isDrawing).toBe(true)
    tap([0, 3])
    expect(limits()).toEqual([[[2, 0], [2, 3], [0, 3]]])
  })

  test('takes a typed length', () => {
    const { tap, hover, tool, limits } = hand()
    tap([1.5, 0])
    hover([1.5, 2])
    expect(tool.type('length', 4)).toBeNull()
    expect(limits()).toEqual([[[1.5, 0], [1.5, 4]]])
  })

  test('is taken back point by point, and ends where it is when its last point is touched again', () => {
    const { tap, tool, limits } = hand()
    tap([2, 0], [2, 3])
    expect(tool.back()).toBe(true)
    expect(tool.back()).toBe(true)
    expect(tool.back()).toBe(false)
    tap([2, 0], [2, 2], [2, 2])
    expect(limits()).toEqual([[[2, 0], [2, 2]]])
  })

  test('comes to the face of a partition and to another limit', () => {
    // The partition is 0.10 m thick around x = 4: its face is at 3.95.
    const { drag, limits } = hand([wallAt('partition', [[4, 0], [4, 4]])])
    drag([0, 2], [3.95, 2])
    drag([2, 2], [2, 4])
    expect(limits()).toEqual([[[0, 2], [3.95, 2]], [[2, 2], [2, 4]]])
  })
})

describe('on the drawing board', () => {
  const rooms = [...BOX, roomAt('sejour', 'Séjour', [1, 2]), roomAt('cuisine', 'Cuisine', [5, 2])]

  test('the tool « Limite » draws it, its end is pulled along the wall, and each gesture is one step to undo', () => {
    const { board, drag, tap, steps, areas, undo, all, hint } = site(rooms)
    board.setTool('limit')
    expect(hint().text).toBe('Touchez un mur : la limite part de là.')
    // The Pencil lands 3 cm beside the walls: the line holds on to their faces.
    drag([2.5, 0.03], [2.5, 3.97])
    expect(areas()).toEqual({ Séjour: 10, Cuisine: 14 })
    board.setTool('select')
    tap([2.5, 2])
    expect(board.state().selected).toEqual([all('limit')[0]!.id])
    drag([2.5, 4], [3.5, 4])
    // A trapezium: (2.5 + 3.5) / 2 × 4 = 12 m², and as much on the other side.
    expect(areas()).toEqual({ Séjour: 12, Cuisine: 12 })
    expect(steps()).toHaveLength(2)
    undo()
    expect(areas()).toEqual({ Séjour: 10, Cuisine: 14 })
    undo()
    expect(all('limit')).toEqual([])
  })

  test('once removed, both rooms are in one place again', () => {
    const { board, drag, areas, all } = site(rooms)
    board.setTool('limit')
    drag([2.5, 0], [2.5, 4])
    // It stays chosen after it is drawn.
    expect(board.remove()).toBeNull()
    expect(all('limit')).toEqual([])
    expect(areas()).toEqual({ Séjour: 24, Cuisine: 24 })
  })
})
