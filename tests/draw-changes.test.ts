import { expect, test } from 'vitest'
import { elevationDrawing, planDrawing, sectionDrawing } from '../src/draw'
import { apply, type Command, type Project, type Value } from '../src/project'
import { sampleVilla } from '../src/samples/villa'
import { createShaper } from '../src/shapes'

const villa = sampleVilla()
const given = (value: number): Value => ({ status: 'confirmed', value, origin: { kind: 'architect' } })

const made = new WeakMap<Project, Promise<Map<string, string>>>()

/** Every drawing of a building, made once. */
function drawings(project: Project): Promise<Map<string, string>> {
  const all = made.get(project) ?? drawAll(project)
  made.set(project, all)
  return all
}

async function drawAll(project: Project): Promise<Map<string, string>> {
  const shaper = await createShaper()
  shaper.update(project)
  const volumes = shaper.all()
  const drawn = [
    ...Object.keys(project.storeys).map((id) => [`plan:${id}`, planDrawing(project, id)] as const),
    ...Object.keys(project.sections).map((id) => [`section:${id}`, sectionDrawing(project, id, volumes)] as const),
    ...Object.keys(project.elevations).map((id) => [`elevation:${id}`, elevationDrawing(project, id, volumes)] as const),
  ]
  return new Map(drawn.map(([id, drawing]) => [id, JSON.stringify(drawing)]))
}

/** The drawings that a command changed without listing them: the architect would keep looking at the old ones. */
async function outOfDate(from: Project, command: Command): Promise<{ project: Project; ids: string[] }> {
  const result = apply(from, [command], 'architect')
  if (!result.ok) throw new Error(result.reason)
  const [before, after] = [await drawings(from), await drawings(result.project)]
  const ids = [...after].filter(([id, drawing]) => !result.changed.includes(id as never) && drawing !== before.get(id)).map(([id]) => id)
  return { project: result.project, ids }
}

const unknown: Value = { status: 'unknown' }
const mistake = (id: string, field: Extract<Command, { do: 'set' }>['field'], to: Value) => ({ id, field, to })

// The old value is typed again after a mistake: every drawing that shows the mistake has to be made again.
test.each([
  // Its head would be at 6.30 + 2.80 + 1.40 = 10.50 m, above the parapet at 9.75 m.
  ['a window above the top of its wall', mistake('second-north-1', ['sill'], given(2.8))],
  ['a window far above the building', mistake('ground-corner-1', ['sill'], given(9))],
  ['a window past the end of its wall', mistake('ground-corner-1', ['position'], given(40))],
  ['a window without sill', mistake('ground-corner-1', ['sill'], unknown)],
  ['a pillar whose top is below its base', mistake('pillar-west', ['top', 'offset'], given(-1))],
  ['a parapet without height', mistake('second-parapet', ['top', 'offset'], unknown)],
])('%s, typed by mistake and corrected, leaves no drawing out of date', { timeout: 30_000 }, async (_, { id, field, to }) => {
  const wrong = await outOfDate(villa, { do: 'set', in: 'elements', id, field, to })
  expect(wrong.ids).toEqual([])
  const old = field.reduce<unknown>((value, key) => (value as Record<string, unknown>)[key], villa.elements[id])
  const right = await outOfDate(wrong.project, { do: 'set', in: 'elements', id, field, to: old })
  expect(right.ids).toEqual([])
  expect(await drawings(right.project)).toEqual(await drawings(villa))
})

// Only the drawings listed as changed are made again, so one that is not listed must not have changed.
test.each<[string, Command, listed: string[]]>([
  ['a window of the first floor', { do: 'set', in: 'elements', id: 'first-south-1', field: ['width'], to: given(1.6) }, ['plan:first', 'elevation:south']],
  // 9.40 m + 1.00 m is above the parapet, which is at 9.40 + 0.35 = 9.75 m: the highest point is printed on every view.
  ['an inside wall that becomes the highest point', { do: 'set', in: 'elements', id: 'second-core-south', field: ['top', 'offset'], to: given(1) }, ['section:A', 'section:B', 'elevation:north']],
  ['the name of a room', { do: 'set', in: 'elements', id: 'ground-kitchen', field: ['name'], to: 'Cuisine ouverte' }, ['plan:ground', 'section:A']],
  // Its edges are dashed on the plan below.
  ['the floor above', { do: 'move', ids: ['first-loggia-floor'], by: [0, -0.2] }, ['plan:ground', 'plan:first']],
  ['the lift', { do: 'move', ids: ['lift'], by: [0.1, 0] }, ['plan:ground', 'plan:first', 'plan:second']],
])('%s: the drawings that are not listed stay as they were', { timeout: 30_000 }, async (_, command, listed) => {
  const result = apply(villa, [command], 'architect')
  if (!result.ok) throw new Error(result.reason)
  expect(result.changed).toEqual(expect.arrayContaining(listed))
  expect((await outOfDate(villa, command)).ids).toEqual([])
})
