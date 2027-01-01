import { expect, test } from 'vitest'
import { TOWN, TOWN_FILE } from '../checks/town.ts'
import { EXTRACT_TYPE } from '../src/around/constants'
import { readExtract } from '../src/around/file'
import { townOf } from './around-check'

test('the maps that the check of the running app puts beside the villa are the town that its steps count on', async () => {
  const read = await readExtract(new Blob([Buffer.from(TOWN_FILE, 'base64')], { type: EXTRACT_TYPE }))
  const town = townOf(TOWN)
  expect(read.id).toBe('bourg')
  expect(read.neighbours).toEqual(town.neighbours)
  expect(read.trees).toEqual(town.trees)
  expect(read.radius).toBe(300)
  // The ground under the middle of the villa: level 0,00 of the copy is put there.
  const { across, heights } = read.relief
  expect(heights[(across * across - 1) / 2]).toBeCloseTo(30)
})
