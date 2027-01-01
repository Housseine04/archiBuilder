import { expect, test } from 'vitest'
import { broken, lay } from '../src/view/stamp'

test('a long credit is cut between its words', () => {
  // Every letter is 10 wide: 120 hold « © UrbIS · © » with its 11 letters, and not one word more.
  const measure = (part: string) => part.length * 10
  expect(broken('© UrbIS · © OpenStreetMap', 120, measure)).toEqual(['© UrbIS · ©', 'OpenStreetMap'])
  expect(broken('© UrbIS', 1000, measure)).toEqual(['© UrbIS'])
  // A word wider than the image stays whole rather than being lost.
  expect(broken('OpenStreetMap', 20, measure)).toEqual(['OpenStreetMap'])
})

test('a stamp lands in its corner, whatever the strips in which the image is written', () => {
  // A white image of 4 × 4, and a black stamp of 2 × 2 that covers half, in the bottom right corner.
  const stamp = { x: 2, y: 2, width: 2, height: 2, pixels: new Uint8ClampedArray([0, 0, 0, 128, 0, 0, 0, 128, 0, 0, 0, 128, 0, 0, 0, 128]) }
  const grey = 127
  const image = (strips: number[]) => {
    const red: number[] = []
    let top = 0
    for (const count of strips) {
      const rows = new Uint8Array(count * 4 * 4).fill(255)
      lay(stamp, rows, 4, top)
      for (let i = 0; i < rows.length; i += 4) red.push(rows[i]!)
      top += count
    }
    return red
  }
  const expected = [255, 255, 255, 255, 255, 255, 255, 255, 255, 255, grey, grey, 255, 255, grey, grey]
  for (const strips of [[4], [2, 2], [3, 1], [1, 1, 1, 1]]) expect(image(strips), strips.join()).toEqual(expected)
})
