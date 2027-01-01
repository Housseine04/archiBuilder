import { afterEach, describe, expect, test, vi } from 'vitest'
import { pictureOf } from '../src/app/draft/picture'
import { toPlan } from '../src/app/draft/view'
import { createBoard } from '../src/edit'
import { createSession, emptyProject, type Command, type Point, type Wall } from '../src/project'
import { createScreen } from './draft-screen'

const given = (value: number) => ({ status: 'confirmed', value, origin: { kind: 'architect' } })

/** One storey whose height is not known, and one composition: a wall of 20 cm. */
const START: Command[] = [
  { do: 'add', to: 'levels', entry: { id: 'floor', name: 'RDC', elevation: { status: 'unknown' } } },
  { do: 'add', to: 'storeys', entry: { id: 'ground', name: 'RDC', order: 0, level: 'floor' } },
  { do: 'add', to: 'assemblies', entry: { id: 'block', name: 'Mur de 20', layers: [{ name: 'Bloc', role: 'structure', thickness: given(0.2) }] } },
]

/** The plan at the start: the origin is at [100, 700] on the screen, and 1 m is 100 px. The wall tool is taken. */
function start({ wall }: { wall?: [Point, Point] } = {}) {
  const session = createSession(emptyProject('essai', 'Essai'))
  session.run(START, { author: 'architect', label: 'Départ' })
  const choice = { assembly: 'block', line: 'centre', external: false, base: { level: 'floor' }, top: { level: 'floor', offset: { status: 'unknown' } } } as const
  if (wall) session.run([{ do: 'add', to: 'elements', entry: { id: 'wall', type: 'wall', storey: 'ground', path: { points: wall }, ...choice } }], { author: 'architect', label: 'Mur' })
  const board = createBoard(session.project, (label, commands) => {
    const result = session.run(commands, { author: 'architect', label })
    if (!result.ok) return result.reason
    board.update(session.project)
    return null
  })
  board.setStorey('ground')
  board.choose({ wall: choice })
  board.setTool('wall')
  const walls = () => Object.values(session.project.elements).filter((one): one is Wall => one.type === 'wall')
  return {
    board, session, ...createScreen(board), walls,
    lengths: () => walls().map(({ path: { points: [from, to] } }) => Math.hypot(to![0] - from![0], to![1] - from![1])),
    steps: () => session.history().filter(({ undone }) => !undone).length,
  }
}

const near = (point: readonly number[], expected: readonly number[], digits = 6) => expected.forEach((value, i) => expect(point[i]).toBeCloseTo(value, digits))

afterEach(() => vi.unstubAllGlobals())

describe('the Pencil draws', () => {
  test('two touches make a wall, in one step to undo', () => {
    const { pen, lengths, steps, draw } = start()
    const before = steps()
    pen().tap([100, 700])
    draw()
    pen().tap([500, 700])
    // From [100, 700] to [500, 700] there are 400 px, and 1 m is 100 px.
    expect(lengths()).toEqual([4])
    expect(steps()).toBe(before + 1)
  })

  test('one stroke makes a wall too', () => {
    const { pen, lengths } = start()
    pen().down([100, 700]).move([400, 700]).up()
    expect(lengths()).toEqual([3])
  })

  test('on the way to the button of the length, the direction stays as it was where the hand stood still', () => {
    for (const isResting of [true, false]) {
      const { board, pen, walls, wait, easel } = start()
      const one = pen()
      one.tap([100, 700])
      one.hover([300, 700])
      if (isResting) wait(400)
      // Down to the bar under the plan, in less than a tenth of a second.
      for (const y of [720, 750, 790]) {
        wait(20)
        one.hover([305, y])
      }
      one.leave()
      expect(board.type('length', 10)).toBeNull()
      const [, [x, y]] = walls()[0]!.path.points as [Point, Point]
      if (isResting) near([x, y], [10, 0])
      else expect(y).toBeLessThan(-3)
      easel.dispose()
    }
  })

  test('above the glass it shows what would be taken, and changes nothing', () => {
    const { board, pen, session } = start({ wall: [[0, 0], [4, 0]] })
    board.setTool('select')
    const before = session.project
    const one = pen()
    one.hover([300, 700])
    expect(board.state().hovered).toBe('wall')
    one.leave()
    expect(board.state().hovered).toBeNull()
    expect(session.project).toBe(before)
  })
})

describe('fingers only navigate', () => {
  test('one finger slides the plan under it, whatever the tool', () => {
    const { finger, view, session, board } = start({ wall: [[0, 0], [4, 0]] })
    const before = session.project
    // It starts on the wall, moves 120 px to the right and 60 px up, and rests before it leaves.
    const one = finger().down([300, 700]).move([420, 640])
    one.move([420, 640])
    // Where the plan begins to move, the finger has already left its place by one step of the four.
    const { x, y, scale } = view()
    expect(scale).toBe(100)
    expect(x).toBeGreaterThan(100 + 80)
    expect(x).toBeLessThanOrEqual(100 + 120)
    expect(y).toBeLessThan(700 - 40)
    one.up()
    expect(session.project).toBe(before)
    expect(board.state().isDrawing).toBe(false)
  })

  test('a short tap selects, and never changes anything', () => {
    const { finger, board, session } = start({ wall: [[0, 0], [4, 0]] })
    board.setTool('select')
    const before = session.project
    finger().tap([300, 695])
    expect(board.state().selected).toEqual(['wall'])
    expect(session.project).toBe(before)
  })

  test('with a tool in hand, touches, slides and pinches of the fingers never change the project', () => {
    const { finger, session, draw, wait } = start({ wall: [[0, 0], [4, 0]] })
    const before = session.project
    for (const at of [[100, 700], [300, 700], [500, 500], [500, 500], [700, 300]] as const) {
      finger().tap(at)
      wait(400)
      finger().down(at).move([at[0] + 90, at[1] - 30]).up()
      const [one, two] = [finger(1).down(at), finger(2).down([at[0] + 100, at[1]])]
      one.move([at[0] - 50, at[1]])
      two.move([at[0] + 180, at[1]]).up()
      one.up()
      draw()
      wait(400)
    }
    expect(session.project).toBe(before)
  })

  test('two fingers keep the same places of the plan under them', () => {
    const { finger, view } = start()
    const [one, two] = [finger(1).down([300, 400]), finger(2).down([500, 400])]
    const held = [toPlan(view(), [300, 400]), toPlan(view(), [500, 400])]
    // They open from 200 px to 400 px apart, around a middle that moves from [400, 400] to [450, 350].
    one.move([250, 350])
    two.move([650, 350])
    expect(view().scale).toBeCloseTo(200, 6)
    near(toPlan(view(), [250, 350]), held[0]!)
    near(toPlan(view(), [650, 350]), held[1]!)
  })

  test('the plan comes back where it was left', () => {
    const { easel, board } = start()
    expect(easel.dispose()).toBeNull()
    const other = createScreen(board)
    other.finger().down([300, 300]).move([460, 380]).up()
    other.draw()
    const left = other.view()
    const back = createScreen(board, other.easel.dispose())
    expect(back.view()).toEqual(left)
  })

  test('touched twice, the whole plan comes back', () => {
    const { finger, view, easel, wait, draw } = start({ wall: [[0, 0], [4, 0]] })
    easel.show({ marks: [], labels: [], box: { minX: 0, minY: -0.1, maxX: 4, maxY: 0.1 } }, [], null)
    easel.state.set({ view: { x: -500, y: 90, scale: 700 } })
    finger().tap([300, 300])
    wait(100)
    finger().tap([304, 302])
    draw()
    // 4 m in 1000 px, with 56 px free on the left and 104 px on the right, for the storeys and the zoom: (1000 − 160) / 4 = 210 px for one metre.
    expect(view().scale).toBeCloseTo(210, 6)
    // The middle of what is free is at 56 + 840 / 2 = 476 px.
    near(toPlan(view(), [476, 400]), [2, 0])
  })

  test('a finger draws only once it was asked to, and a second one takes the stroke back', () => {
    const { finger, lengths, easel, board, view } = start()
    finger().down([100, 700]).move([400, 700]).up()
    expect(lengths()).toEqual([])
    easel.state.set({ view: { x: 100, y: 700, scale: 100 } })
    easel.aid({ fingerDraws: true })
    const one = finger(1).down([100, 700]).move([400, 700])
    const two = finger(2).down([600, 700])
    expect(board.state().isDrawing).toBe(false)
    // From then on they pinch: 200 px apart, then 400 px.
    two.move([800, 700]).up()
    one.up()
    expect(view().scale).toBeCloseTo(200, 6)
    expect(lengths()).toEqual([])
    easel.state.set({ view: { x: 100, y: 700, scale: 100 } })
    finger().down([100, 700]).move([400, 700]).up()
    expect(lengths()).toEqual([3])
  })
})

describe('the palm beside the Pencil', () => {
  test('before the Pencil: what it moved is put back, and the stroke is the one of the Pencil', () => {
    const { finger, pen, view, lengths, wait } = start()
    const before = view()
    const palm = finger().down([700, 760]).move([720, 740])
    expect(view()).not.toEqual(before)
    wait(40)
    const one = pen().down([100, 700])
    expect(view()).toEqual(before)
    palm.move([760, 700])
    one.move([400, 700])
    palm.move([780, 690])
    one.up()
    palm.up()
    expect(view()).toEqual(before)
    expect(lengths()).toEqual([3])
  })

  test('after the Pencil: it does nothing, even when it lands again at once', () => {
    const { finger, pen, view, lengths, board, wait } = start({ wall: [[0, 5], [4, 5]] })
    const before = view()
    const one = pen().down([100, 700])
    // The Pencil rests on the glass for a while, and the hand settles beside it.
    wait(900)
    const palm = finger().down([700, 760]).move([760, 720])
    one.move([400, 700]).up()
    palm.up()
    finger().down([720, 740]).move([780, 700]).up()
    finger().tap([300, 200])
    expect(view()).toEqual(before)
    expect(board.state().selected).toEqual([])
    expect(lengths()).toEqual([4, 3])
  })

  test('a mark wider than any finger is a palm', () => {
    const { finger, view } = start()
    const before = view()
    finger().down([700, 760], { width: 140, height: 90 }).move([760, 700]).up()
    expect(view()).toEqual(before)
  })
})

describe('the mouse', () => {
  test('draws with its left button, and the wheel zooms at the cursor', () => {
    const { mouse, lengths, wheel, view } = start()
    mouse().down([100, 700]).move([350, 700]).up()
    expect(lengths()).toEqual([2.5])
    const held = toPlan(view(), [350, 600])
    wheel([350, 600], -100)
    expect(view().scale).toBeGreaterThan(110)
    near(toPlan(view(), [350, 600]), held)
    wheel([350, 600], 100)
    expect(view().scale).toBeCloseTo(100, 6)
  })

  test.each([['the middle button', 1, false], ['the right button', 2, false], ['the space bar', 0, true]])('slides with %s', (_, button, isSpace) => {
    const { mouse, view, press, release, session, board } = start()
    const before = session.project
    if (isSpace) press(' ')
    const one = mouse(button).down([300, 300]).move([420, 340])
    one.move([420, 340])
    one.up()
    release(' ')
    expect(view().x).toBeGreaterThan(180)
    expect(view().y).toBeGreaterThan(720)
    expect(session.project).toBe(before)
    expect(board.state().isDrawing).toBe(false)
  })
})

describe('the keyboard', () => {
  test('a typed length wins over the hand', () => {
    const { pen, press, asked, board, lengths } = start()
    const one = pen()
    one.tap([100, 700])
    one.hover([480, 700])
    press('3')
    expect(asked).toEqual([{ kind: 'entry', field: 'length', typed: '3' }])
    expect(board.state().entries[0]).toMatchObject({ field: 'length', unit: 'm', value: 3.8 })
    expect(board.type('length', 3.25)).toBeNull()
    expect(lengths()).toEqual([3.25])
  })

  test('Enter finishes, Escape takes back the last point', () => {
    const { pen, press, board, lengths, draw } = start()
    pen().tap([100, 700])
    draw()
    pen().tap([500, 700])
    draw()
    pen().tap([500, 400])
    // 400 px, then 300 px.
    expect(lengths()).toEqual([4, 3])
    press('Escape')
    expect(lengths()).toEqual([4])
    expect(board.state().isDrawing).toBe(true)
    press('Enter')
    expect(board.state().isDrawing).toBe(false)
    expect(lengths()).toEqual([4])
  })

  test('arrows move the selection by 1 cm, and by 10 cm with Shift', () => {
    const { board, press, walls, steps } = start({ wall: [[0, 0], [4, 0]] })
    board.setTool('select')
    board.select(['wall'])
    const before = steps()
    press('ArrowRight')
    near(walls()[0]!.path.points[0]!, [0.01, 0])
    press('ArrowUp', { shiftKey: true })
    near(walls()[0]!.path.points[0]!, [0.01, 0.1])
    expect(steps()).toBe(before + 2)
  })

  test('without a selection, arrows slide the plan', () => {
    const { press, view, session } = start()
    const before = session.project
    press('ArrowRight')
    expect(view().x).toBe(20)
    expect(session.project).toBe(before)
  })

  test('Delete removes the selection, and letters take the tools', () => {
    const { board, press, walls } = start({ wall: [[0, 0], [4, 0]] })
    press('s')
    expect(board.state().tool).toBe('select')
    board.select(['wall'])
    press('Delete')
    expect(walls()).toEqual([])
    press('o')
    expect(board.state().tool).toBe('opening')
  })

  test('is for the plan again once a panel is closed: its button at the edge has no keys of its own', () => {
    const { board, press } = start()
    board.setTool('select')
    press('m', {}, '.panel')
    expect(board.state().tool).toBe('select')
    press('m', {}, '.rail')
    expect(board.state().tool).toBe('wall')
  })
})

describe('nothing half drawn stays', () => {
  test.each(['the system takes the pointer', 'the pointer is lost', 'the window is left', 'the screen is turned'])('when %s', (why) => {
    const { pen, board, session, lengths, blur, turn, draw } = start()
    const before = session.project
    const one = pen().down([100, 700]).move([400, 700])
    draw()
    if (why.startsWith('the system')) one.cancel()
    if (why.startsWith('the pointer')) one.lose()
    if (why.startsWith('the window')) blur()
    if (why.startsWith('the screen')) turn(800, 1000)
    expect(board.state().isDrawing).toBe(false)
    expect(board.state().overlay.filter(({ kind }) => kind === 'ghost')).toEqual([])
    one.move([450, 700]).up()
    expect(session.project).toBe(before)
    // The next stroke is a new one.
    if (!why.startsWith('the screen')) pen().down([100, 700]).move([300, 700]).up()
    if (!why.startsWith('the screen')) expect(lengths()).toEqual([2])
  })
})

describe('the exact place', () => {
  test('a figure on the plan opens its field and draws nothing', () => {
    const { pen, figures, board, lengths, draw } = start()
    const one = pen()
    one.tap([100, 700])
    one.hover([500, 700])
    draw()
    // The length is written 20 px above the middle of the line.
    one.tap([300, 680])
    expect(figures).toEqual(['length'])
    expect(board.state().isDrawing).toBe(true)
    expect(lengths()).toEqual([])
  })
})

describe('the name of a room', () => {
  /** Its point is at [400, 300] on the screen. The made-up letters make every line 40 px wide. */
  const named = () => {
    const screen = start()
    screen.session.run([{ do: 'add', to: 'elements', entry: { id: 'room', type: 'room', storey: 'ground', name: 'Séjour', at: [3, 4], use: 'interior' } }], { author: 'architect', label: 'Pièce' })
    const { project } = screen.session
    screen.board.update(project)
    screen.board.setTool('select')
    const view = screen.view()
    vi.stubGlobal('Path2D', class { moveTo() {} lineTo() {} closePath() {} arc() {} })
    screen.easel.show(pictureOf(project, 'ground', new Map()), [], null)
    screen.easel.state.set({ view })
    screen.draw()
    const at = () => (screen.session.project.elements['room'] as { at: Point }).at
    return { ...screen, at }
  }

  test('takes the room by its last letter, further than the reach of the Pencil', () => {
    const { board, pen, draw } = named()
    // 18 px beside the point: the Pencil reaches 12 px.
    pen().tap([418, 300])
    expect(board.state().selected).toEqual(['room'])
    board.select([])
    draw()
    // 24 px beside it: outside of the name and of the reach.
    pen().tap([424, 300])
    expect(board.state().selected).toEqual([])
  })

  test('follows the hand without a jump', () => {
    const { pen, draw, at } = named()
    pen().tap([418, 300])
    draw()
    pen().down([418, 300]).move([618, 300]).up()
    // 200 px are 2 m. From its last letter, the point of the room was 18 px = 0,18 m away.
    near(at(), [5, 4], 2)
  })
})

test('a selected floor does not keep the Pencil from the wall that stands on it', () => {
  const { board, session, pen, finger, wait } = start({ wall: [[0, 0], [4, 0]] })
  const points: Point[] = [[0, 0], [4, 0], [4, 3], [0, 3]]
  session.run([{ do: 'add', to: 'elements', entry: { id: 'slab', type: 'slab', storey: 'ground', assembly: 'block', top: { level: 'floor' }, outline: { points }, holes: [] } }], { author: 'architect', label: 'Dalle' })
  board.update(session.project)
  board.setTool('select')
  // The wall lies along the bottom of the floor, from [100, 700] to [500, 700]. The floor can be pulled by the ends and by the middle.
  for (const hand of [pen(), finger()]) {
    board.select(['slab'])
    hand.tap([220, 700])
    expect(board.state().selected).toEqual(['wall'])
    // A finger that comes just after the Pencil is its palm.
    wait(1000)
  }
})
