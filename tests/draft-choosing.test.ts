import { describe, expect, test } from 'vitest'
import { firstStorey, isUnknown, LEAF, onStorey, openingAs, sharedFor, UNKNOWN, wallOf } from '../src/app/draft/choosing'
import { levelAbove, storeysOf } from '../src/core/storeys'
import { unknownFrom } from '../src/edit/heights'
import type { Choices } from '../src/edit/types'
import { emptyProject } from '../src/project'
import { sampleVilla } from '../src/samples/villa'
import { BOX, FACADE, openingAt, PARTITION, site, wallAt } from './edit-hand'

const VILLA = sampleVilla()
const byName = (name: string) => storeysOf(VILLA).find((storey) => storey.name === name)!
const [ground, first, second] = [byName('RDC'), byName('R+1'), byName('R+2')]
const CHOICES: Choices = {
  wall: { assembly: 'any', line: 'centre', external: false, base: { level: ground.level }, top: { level: first.level, offset: UNKNOWN } },
  opening: { kind: 'window', width: UNKNOWN, height: UNKNOWN, sill: UNKNOWN },
  slab: { assembly: 'any', level: ground.level },
  roof: null, stair: null, railing: { height: UNKNOWN, style: 'bars' }, pillar: { width: UNKNOWN, depth: UNKNOWN },
  footing: { depth: UNKNOWN }, room: { use: 'interior', name: '' }, item: null,
}

describe('the storeys', () => {
  test('stand as in the building, and the drawing begins on the ground floor', () => {
    expect(storeysOf(VILLA).map(({ name }) => name)).toEqual(['RDC', 'R+1', 'R+2'])
    expect(firstStorey(VILLA)).toBe(ground.id)
    expect(firstStorey(emptyProject('new', 'Essai'))).toBeNull()
  })

  test('the level above the ground floor is the floor of the first storey', () => {
    expect(levelAbove(VILLA, ground)?.id).toBe(first.level)
  })
})

describe('the choices on another storey', () => {
  test('a wall from the ground floor to the first one goes from the first to the second', () => {
    const { wall, slab } = onStorey(VILLA, CHOICES, ground.id, first.id)
    expect(wall?.base).toEqual({ level: first.level })
    expect(wall?.top).toEqual({ level: second.level, offset: UNKNOWN })
    expect(slab?.level).toBe(first.level)
  })

  test('a height without a counterpart there is unknown again, never invented', () => {
    const top = levelAbove(VILLA, storeysOf(VILLA).at(-1)!)!
    const project = { ...VILLA, storeys: { ...VILLA.storeys, attic: { ...second, id: 'attic', order: 9, level: top.id } } }
    const wall = onStorey(project, { ...CHOICES, wall: { ...CHOICES.wall!, top: { level: first.level } } }, ground.id, 'attic').wall!
    expect(wall.base).toEqual({ level: top.id })
    expect(isUnknown(wall.top)).toBe(true)
    expect(unknownFrom(top.id)).toEqual(wall.top)
  })

  test('what stood half a level up stands on the floor of another storey, and a half stair does not end below its start', () => {
    const half = { id: 'half', name: 'Demi-niveau', elevation: { status: 'confirmed', value: 1.4, origin: { kind: 'architect' } } } as const
    const project = { ...VILLA, levels: { ...VILLA.levels, half } }
    const stair = { width: UNKNOWN, risers: UNKNOWN, thickness: UNKNOWN, from: { level: 'half' }, to: { level: first.level }, corners: 'steps' } as const
    const up = onStorey(project, { ...CHOICES, slab: { assembly: 'any', level: 'half' }, stair }, ground.id, first.id)
    expect(up.slab?.level).toBe(first.level)
    expect([up.stair?.from, up.stair?.to]).toEqual([{ level: first.level }, { level: second.level }])
    // A wall up to the half level does not go down to it from the storey above.
    const wall = onStorey(project, { ...CHOICES, wall: { ...CHOICES.wall!, top: { level: 'half' } } }, ground.id, first.id).wall!
    expect(wall.top).toEqual(unknownFrom(first.level))
  })
})

describe('shared values offered for a field', () => {
  test('the thickness of a partition is not offered for the width of a door', () => {
    const offered = sharedFor(VILLA, 'Largeur', 'm', () => undefined)
    expect(offered.filter(({ name }) => /cloison|isolant/i.test(name))).toEqual([])
  })

  test('what the other elements follow at that place comes first', () => {
    const [global] = Object.values(VILLA.globals)
    const offered = sharedFor(VILLA, 'Hauteur', 'm', (element) => (element.type === 'railing' ? { global: global!.id } : undefined))
    expect(offered).toEqual([global])
  })
})

describe('what was given last', () => {
  const opening = (id: string, kind: 'window' | 'door', sizes: readonly [number, number, number]) => openingAt(id, 'south', kind === 'door' ? 3 : 1, sizes[0], { kind, ...sizesOf(sizes) })
  const value = (of: number) => ({ status: 'confirmed', value: of, origin: { kind: 'architect' } })
  const sizesOf = ([width, height, sill]: readonly [number, number, number]) => ({ width: value(width), height: value(height), sill: value(sill) })

  test('for a window is offered again after a door, on another storey as well', () => {
    const { session } = site([...BOX, opening('w1', 'window', [1.2, 1.2, 0.9]), opening('d1', 'door', [0.9, 2.1, 0])])
    expect(openingAs(session.project, 'ground', 'window')).toEqual({ kind: 'window', ...sizesOf([1.2, 1.2, 0.9]) })
    expect(openingAs(session.project, 'first', 'door')).toEqual({ kind: 'door', ...sizesOf([0.9, 2.1, 0]), leaf: LEAF })
    // Nothing was given for a glazed wall: everything is asked.
    expect(openingAs(session.project, 'ground', 'glazed')).toEqual({ kind: 'glazed', width: UNKNOWN, height: UNKNOWN, sill: UNKNOWN })
  })

  test('for a composition says whether its next wall is outside, and along which line it is drawn', () => {
    const outside = { ...FACADE!, external: true, line: 'right' as const }
    const { session } = site([wallAt('south', [[0, 0], [6, 0]], outside), wallAt('middle', [[3, 0], [3, 4]], PARTITION)])
    const partition = wallOf(session.project, 'ground', outside, PARTITION!.assembly)
    expect(partition).toMatchObject({ assembly: PARTITION!.assembly, external: false, line: 'centre' })
    expect(wallOf(session.project, 'first', partition, FACADE!.assembly)).toMatchObject({ assembly: FACADE!.assembly, external: true, line: 'right' })
  })
})
