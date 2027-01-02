import { describe, expect, test } from 'vitest'
import { adviceOn } from '../src/sheets/advice'
import { aspectOf, straightSize } from '../src/sheets/aspect'
import { findCorners } from '../src/sheets/corners'
import { fromStraight, inverse, seen } from '../src/sheets/homography'
import { lensOf } from '../src/sheets/lens'
import { even, lightOf } from '../src/sheets/light'
import { greyOf, reduced, type Grey } from '../src/sheets/raster'
import { spreadOf } from '../src/sheets/sharpness'
import { straightPiece, type Original } from '../src/sheets/straighten'
import type { Corners, Part, Size, Spot } from '../src/sheets/types'
import { cornersFrom, inked, PAPER, photographed, villaPage, type Conditions } from './sheets-table'

const SLOW = 60_000
const PHOTO = { width: 1200, height: 900 }
const villa = villaPage()
/** The ground floor of the invented villa in pencil, 3 pixels for a millimetre. */
const sheet = inked(villa.page, 3)

/** As the worker reads a picture, without a browser. */
function opened(grey: Grey): Original {
  return {
    size: { width: grey.width, height: grey.height },
    finest: 1,
    read({ left, top, width, height }, scale) {
      const cut = part(grey, { left, top, width, height })
      const small = scale < 1 ? reduced(cut, Math.round(Math.max(width, height) * scale)) : cut
      const pixels = new Uint8ClampedArray(small.width * small.height * 4).fill(255)
      small.data.forEach((tone, i) => pixels.fill(tone, i * 4, i * 4 + 3))
      return Promise.resolve({ width: small.width, height: small.height, pixels })
    },
  }
}

function part(grey: Grey, { left, top, width, height }: Part): Grey {
  const data = new Float32Array(width * height)
  for (let y = 0; y < height; y++) data.set(grey.data.subarray((top + y) * grey.width + left, (top + y) * grey.width + left + width), y * width)
  return { width, height, data }
}

const wholeOf = (size: Size): Part => ({ left: 0, top: 0, ...size })

async function straightened(photo: Grey, corners: Corners, isEvened: boolean) {
  const original = opened(photo)
  const size = straightSize(corners, original.size, 1e7)
  const pixels = await straightPiece(original, corners, size, wholeOf(size))
  if (isEvened) {
    const small = straightSize(corners, original.size, 3e5)
    even(pixels, wholeOf(size), size, lightOf(await straightPiece(original, corners, small, wholeOf(small)), small))
  }
  return { size, grey: greyOf(pixels, size) }
}

describe('the corners of a photographed sheet', () => {
  const photos: Record<string, Conditions> = {
    'held straight above it': { hold: { photo: PHOTO } },
    'leaning on two sides': { hold: { photo: PHOTO, tilt: 18, lean: -9, turn: 4 } },
    'turned on the table': { hold: { photo: PHOTO, tilt: 12, turn: -13, fills: 0.7 } },
    'seen from far to the side': { hold: { photo: PHOTO, tilt: 35, lean: 5, turn: 3, fills: 0.75 } },
    'small in the photo': { hold: { photo: PHOTO, tilt: 10, fills: 0.5, off: [0.1, -0.05] } },
    'on a grey table': { hold: { photo: PHOTO, tilt: -15, lean: 12, turn: 2 }, table: 'grey' },
    'on a white table, under the shadow of a hand': { hold: { photo: PHOTO, tilt: 10, lean: 5, turn: -3 }, table: 'white' },
    'with a lot of grain and some blur': { hold: { photo: PHOTO, tilt: 8, lean: -6, turn: 6 }, blur: 2, grain: 9 },
  }
  test.each(Object.entries(photos))('%s', { timeout: SLOW }, (_, conditions) => {
    const found = findCorners(photographed(sheet, conditions))
    expect(found).not.toBeNull()
    // At most half a hundredth of the width of the photo: 6 pixels out of 1200.
    cornersFrom(conditions.hold).forEach(([x, y], i) => expect(Math.hypot(found![i]![0] - x, found![i]![1] - y)).toBeLessThan(0.005 * PHOTO.width))
    // An A2 sheet is √2 times wider than high, however it was held.
    expect(aspectOf(found!, PHOTO)).toBeCloseTo(Math.SQRT2, 3)
  })

  test('a scan without a table has none', { timeout: SLOW }, () => {
    expect(findCorners(reduced(sheet, 1200))).toBeNull()
  })

  test('a photo of a table without a sheet has none', { timeout: SLOW }, () => {
    const empty = { ...sheet, data: new Float32Array(sheet.data.length).fill(112) }
    expect(findCorners(photographed(empty, { hold: { photo: PHOTO } }))).toBeNull()
  })
})

describe('the proportions of a sheet that leans away', () => {
  /** The hand leans the tablet one way only: how long the sheet is then depends on the lens. */
  const lean = { photo: PHOTO, tilt: 28, turn: 1, lens: 0.56 }
  const moved = (corners: Corners) => corners.map(([x, y], i) => [x + [0.8, -0.6, 0.4, -0.9][i]!, y + [-0.5, 0.9, -0.8, 0.6][i]!] as const) as unknown as Corners

  test('a sheet of the A series is √2 times longer than wide, with corners that are a pixel off', () => {
    expect(aspectOf(moved(cornersFrom(lean)), PHOTO)).toBe(Math.SQRT2)
  })

  test('another sheet has its own, within a hundredth, when the photo says its lens', () => {
    for (const paper of [{ width: 900, height: 600 }, { width: 1200, height: 420 }, { width: 500, height: 500 }]) {
      const ratio = aspectOf(moved(cornersFrom({ ...lean, paper })), PHOTO, 0.56)
      expect(Math.abs(ratio / (paper.width / paper.height) - 1)).toBeLessThan(0.01)
    }
  })
})

describe('the lens that a camera writes in its photo', () => {
  /** What a telephone writes, in short: a list with the place of the notes of the camera, and there 24 mm for a film of 24 × 36. */
  function photoOf(isLittle: boolean, tag = 0xa405) {
    const bytes = new Uint8Array(200)
    const view = new DataView(bytes.buffer, 30)
    bytes.set([...'Exif\0\0'].map((letter) => letter.charCodeAt(0)), 24)
    view.setUint16(0, isLittle ? 0x4949 : 0x4d4d)
    view.setUint16(2, 42, isLittle)
    view.setUint32(4, 8, isLittle)
    view.setUint16(8, 1, isLittle)
    view.setUint16(10, 0x8769, isLittle)
    view.setUint32(18, 60, isLittle)
    view.setUint16(60, 2, isLittle)
    view.setUint16(62, 0x9000, isLittle)
    view.setUint16(74, tag, isLittle)
    view.setUint16(82, 24, isLittle)
    return bytes
  }

  test('24 mm, for a film with a diagonal of √(24² + 36²) = 43,27 mm', () => {
    expect(lensOf(photoOf(true))).toBeCloseTo(24 / 43.27, 4)
    expect(lensOf(photoOf(false))).toBeCloseTo(24 / 43.27, 4)
  })

  test('nothing when the photo does not say it, or is cut short', () => {
    expect(lensOf(new Uint8Array(200))).toBeNull()
    expect(lensOf(photoOf(true, 0x9001))).toBeNull()
    expect(lensOf(photoOf(true).slice(0, 80))).toBeNull()
    expect(lensOf(photoOf(true).slice(0, 31))).toBeNull()
  })
})

describe('the straight picture', () => {
  test('a dimension of 5 m is measured within a hundredth', { timeout: SLOW }, async () => {
    const photo = photographed(sheet, { hold: { photo: PHOTO, tilt: 16, lean: -8, turn: 5 } })
    const corners = findCorners(photo)!
    const { size } = await straightened(photo, corners, false)
    // Where two points of the building, 5 m from each other, are on the photo, then on the straight picture.
    const onPhoto = fromStraight(cornersFrom({ photo: PHOTO, tilt: 16, lean: -8, turn: 5 }), PAPER.width, PAPER.height)
    const back = inverse(fromStraight(corners, size.width, size.height))
    const pixelOf = ([x, y]: Spot) => seen(back, seen(onPhoto, villa.at(x, y)))
    // At 1:50, 5 m are 100 mm of a sheet of 594 mm.
    const metresPerPixel = 5 / ((100 / 594) * size.width)
    for (const [from, to] of [[[0, 0], [5, 0]], [[5, 3], [5, 8]], [[1, 1], [4, 5]]] as const) {
      const [a, b] = [pixelOf(from), pixelOf(to)]
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]) * metresPerPixel
      expect(length).toBeGreaterThan(4.95)
      expect(length).toBeLessThan(5.05)
    }
  })

  test('the lines of the drawing are where they are on the sheet, and the thin ones stay', { timeout: SLOW }, async () => {
    const photo = photographed(sheet, { hold: { photo: PHOTO, tilt: 16, lean: -8, turn: 5 }, blur: 0.5, grain: 2 })
    const { size, grey } = await straightened(photo, findCorners(photo)!, true)
    const drawn = reduced(sheet, size.width)
    /** Of the places of the sheet with such a tone, the part that is clearly darker than the paper, give or take a pixel. */
    const kept = (from: number, to: number, clear: number) => {
      let [all, dark] = [0, 0]
      for (let y = 20; y < size.height - 20; y += 3) {
        for (let x = 20; x < size.width - 20; x++) {
          const tone = drawn.data[y * drawn.width + x]!
          if (tone < from || tone > to) continue
          all++
          const around = [-1, 0, 1].flatMap((j) => [-1, 0, 1].map((i) => grey.data[(y + j) * size.width + x + i]!))
          if (Math.min(...around) <= clear) dark++
        }
      }
      expect(all).toBeGreaterThan(500)
      return dark / all
    }
    // Walls and frames, then pencil lines of 0.2 mm, which are thinner than a pixel. The paper is at 244 on the sheet, and at 255 on the picture.
    expect(kept(0, 130, 130)).toBeGreaterThan(0.95)
    // This photo has three times fewer pixels than the app asks for: the share goes from 0.87 to 0.93 with the place of the lines between its pixels.
    expect(kept(150, 210, 225)).toBeGreaterThan(0.85)
  })

  test('the paper is white, also under a shadow', { timeout: SLOW }, async () => {
    const photo = photographed(sheet, { hold: { photo: PHOTO } })
    const corners = findCorners(photo)!
    const [before, after] = [await straightened(photo, corners, false), await straightened(photo, corners, true)]
    const { width, height } = after.size
    // The corner at the bottom right, under the hand, and the one at the top left, in the light: between the edge of the sheet and its frame.
    const tone = ({ grey }: typeof after, left: number, top: number) => {
      const { data } = part(grey, { left: Math.round(left * width), top: Math.round(top * height), width: 8, height: 8 })
      return data.reduce((a, b) => a + b) / data.length
    }
    expect(tone(before, 0.01, 0.012) - tone(before, 0.985, 0.984)).toBeGreaterThan(80)
    expect(tone(after, 0.01, 0.012)).toBeGreaterThan(250)
    expect(tone(after, 0.985, 0.984)).toBeGreaterThan(250)
  })

  test('a picture that is already straight is not touched', { timeout: SLOW }, async () => {
    const scan = reduced(sheet, 900)
    const whole: Corners = [[0, 0], [scan.width, 0], [scan.width, scan.height], [0, scan.height]]
    const { size, grey } = await straightened(scan, whole, false)
    expect(size).toEqual({ width: scan.width, height: scan.height })
    const furthest = grey.data.reduce((most, tone, i) => Math.max(most, Math.abs(tone - scan.data[i]!)), 0)
    // The tones of a picture are whole numbers.
    expect(furthest).toBeLessThanOrEqual(1)
  })

  test('a quarter turn is the same corners, one further', { timeout: SLOW }, async () => {
    const scan = reduced(sheet, 900)
    // The top left corner of the sheet that is read is the bottom left one of the scan.
    const turned: Corners = [[0, scan.height], [0, 0], [scan.width, 0], [scan.width, scan.height]]
    const { size, grey } = await straightened(scan, turned, false)
    expect(size).toEqual({ width: scan.height, height: scan.width })
    for (const [x, y] of [[100, 200], [333, 77], [500, 640]] as const) {
      expect(Math.abs(grey.data[y * size.width + x]! - scan.data[(scan.height - 1 - x) * scan.width + y]!)).toBeLessThanOrEqual(1)
    }
  })
})

describe('what is said of a photo', () => {
  const sharpnessOf = (conditions: Partial<Conditions>) => {
    const photo = photographed(sheet, { hold: { photo: { width: 900, height: 675 }, fills: 1.3 }, ...conditions })
    return spreadOf([photo])
  }

  test('blur is measured, with little or much grain', { timeout: SLOW }, () => {
    for (const grain of [3, 8]) {
      const [sharp, soft, blurred] = [0.6, 2, 4].map((blur) => sharpnessOf({ blur, grain }) ?? Infinity) as [number, number, number]
      expect(sharp).toBeLessThan(2.5)
      expect(soft).toBeGreaterThan(sharp * 1.5)
      expect(blurred).toBeGreaterThan(soft * 1.5)
    }
  })

  const large = { picture: { width: 4032, height: 3024 }, sheet: { width: 3600, height: 2546 }, isPhoto: true }
  test('nothing when it can be read', () => expect(adviceOn({ ...large, spread: 2 })).toEqual([]))
  test('a blurred one, with the reason', () => {
    // 3600 pixels for the sheet: figures of 15 pixels, whose strokes melt together when a line spreads over more than 5.
    expect(adviceOn({ ...large, spread: 4.9 })).toEqual([])
    expect(adviceOn({ ...large, spread: 9.8 }).map(({ text }) => text)).toEqual([
      "Image floue : un trait fin s'étale sur 10 pixels. Les petits chiffres risquent d'être illisibles. Reprenez-la sans bouger, avec plus de lumière.",
    ])
  })
  test('one without any sharp line', () => expect(adviceOn({ ...large, spread: null }).map(({ kind }) => kind)).toEqual(['blurred']))
  test('a picture with too few pixels', () => {
    const [advice] = adviceOn({ picture: { width: 1280, height: 960 }, sheet: { width: 1100, height: 778 }, isPhoto: true, spread: 2 })
    expect(advice!.kind).toBe('small')
    expect(advice!.text).toContain('1\u202f280 × 960 pixels')
  })
  test('a sheet photographed from too far', () => {
    const [advice] = adviceOn({ ...large, sheet: { width: 1880, height: 1329 }, spread: 2 })
    expect(advice!.text).toContain("La feuille n'occupe que 1\u202f880 pixels sur 4\u202f032.")
  })
  test('a scan needs fewer pixels than a photo', () => {
    const scan = { width: 2000, height: 1414 }
    expect(adviceOn({ picture: scan, sheet: scan, isPhoto: false, spread: 2 })).toEqual([])
    expect(adviceOn({ picture: scan, sheet: scan, isPhoto: false, spread: null })).toEqual([])
  })
})
