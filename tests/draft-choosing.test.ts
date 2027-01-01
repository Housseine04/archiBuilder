import { describe, expect, test } from 'vitest'
import { firstStorey, isUnknown, onStorey, sharedFor, UNKNOWN } from '../src/app/draft/choosing'
import { levelAbove, storeysOf } from '../src/core/storeys'
import { unknownFrom } from '../src/edit/heights'
import type { Choices } from '../src/edit/types'
import { emptyProject } from '../src/project'
import { sampleVilla } from '../src/samples/villa'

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
