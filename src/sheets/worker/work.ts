import { adviceOn } from '../advice'
import { straightSize } from '../aspect'
import { findCorners } from '../corners'
import { even, lightOf, type Light } from '../light'
import { greyOf, type Grey } from '../raster'
import { spreadOf } from '../sharpness'
import { piecesOf, straightPiece } from '../straighten'
import type { Corners, Look, Part, Size, Source, Straight } from '../types'
import { jpegOf, MOST_PIXELS, onCanvas } from './canvas'
import type { Opened } from './original'

/** Longest side of the picture in which the corners are searched, and of the one that is shown while they are corrected. */
const SEARCH = 1600
const PREVIEW = 2400
/** And of the one in a list. */
const SMALL = 640
/** Pixels of the small straight picture from which the light is taken. */
const LIGHT = 1_000_000
/** The sharpness is measured in this many places across and down, on squares with these sides. */
const LOOKS = { across: 3, down: 2, side: 600 }

const wholeOf = ({ width, height }: Size): Part => ({ left: 0, top: 0, width, height })
const around = ({ width, height }: Size): Corners => [[0, 0], [width, 0], [width, height], [0, height]]
const times = (corners: Corners, by: number) => corners.map(([x, y]) => [x * by, y * by] as const) as unknown as Corners

export async function look(original: Opened): Promise<Look> {
  const { size, unit, isVector } = original
  const long = Math.max(size.width, size.height)
  let found: Corners | null = null
  let advice: Look['advice'] = []
  if (!isVector) {
    const scale = Math.min(1, SEARCH / long)
    const { pixels, ...small } = await original.read(wholeOf(size), scale)
    const corners = findCorners(greyOf(pixels, small))
    found = corners && (corners.map(([x, y]) => [(x * size.width) / small.width, (y * size.height) / small.height] as const) as unknown as Corners)
    const sheet = straightSize(found ?? around(size), size, Infinity, original.lens)
    advice = adviceOn({ picture: size, sheet, isPhoto: found !== null, spread: spreadOf(await closeLooks(original, found ?? around(size))) })
  }
  const shown = Math.min(1, PREVIEW / long)
  const { pixels, ...preview } = await original.read(wholeOf(size), shown)
  return {
    size: { width: size.width / unit, height: size.height / unit }, found, isVector, advice,
    preview: await onCanvas(preview.width, preview.height, (pen, canvas) => {
      pen.putImageData(new ImageData(pixels as Uint8ClampedArray<ArrayBuffer>, preview.width, preview.height), 0, 0)
      return jpegOf(canvas)
    }),
  }
}

/** Parts of the original itself, spread over the sheet. */
async function closeLooks(original: Opened, [a, b, c, d]: Corners): Promise<Grey[]> {
  const looks: Grey[] = []
  const { across, down, side } = LOOKS
  for (let i = 0; i < across * down; i++) {
    const [u, v] = [((i % across) + 0.5) / across, (Math.floor(i / across) + 0.5) / down]
    const at = (axis: 0 | 1) => (a[axis] * (1 - u) + b[axis] * u) * (1 - v) + (d[axis] * (1 - u) + c[axis] * u) * v
    const { width, height } = original.size
    const part = { left: Math.round(at(0) - side / 2), top: Math.round(at(1) - side / 2), width: Math.min(side, width), height: Math.min(side, height) }
    part.left = Math.max(0, Math.min(width - part.width, part.left))
    part.top = Math.max(0, Math.min(height - part.height, part.top))
    const { pixels, ...size } = await original.read(part, 1)
    looks.push(greyOf(pixels, size))
  }
  return looks
}

async function lightFor(original: Opened, corners: Corners): Promise<Light> {
  const small = straightSize(corners, original.size, LIGHT, original.lens)
  return lightOf(await straightPiece(original, corners, small, wholeOf(small)), small)
}

export async function straighten(original: Opened, { corners: given, evened }: Source, most: number): Promise<Straight> {
  const corners = times(given, original.unit)
  const size = straightSize(corners, original.size, Math.min(most, MOST_PIXELS), original.lens)
  const light = evened ? await lightFor(original, corners) : null
  const share = Math.min(1, SMALL / Math.max(size.width, size.height))
  const pictures = await onCanvas(size.width, size.height, async (pen, canvas) => {
    for (const part of piecesOf(size)) {
      const pixels = await straightPiece(original, corners, size, part)
      if (light) even(pixels, part, size, light)
      pen.putImageData(new ImageData(pixels, part.width, part.height), part.left, part.top)
    }
    const small = await onCanvas(Math.ceil(size.width * share), Math.ceil(size.height * share), (lesser, list) => {
      lesser.imageSmoothingQuality = 'high'
      lesser.drawImage(canvas, 0, 0, list.width, list.height)
      return jpegOf(list)
    })
    return { picture: await jpegOf(canvas), small }
  })
  return { size, ...pictures }
}

/** `scale` pixels for one of the whole straight picture. */
export async function sharpen(original: Opened, { corners: given, evened }: Source, whole: Size, part: Part, scale: number): Promise<ImageBitmap> {
  const corners = times(given, original.unit)
  const fine = { width: whole.width * scale, height: whole.height * scale }
  const piece = { left: part.left * scale, top: part.top * scale, width: Math.round(part.width * scale), height: Math.round(part.height * scale) }
  const pixels = await straightPiece(original, corners, fine, piece)
  if (evened) even(pixels, piece, fine, await lightFor(original, corners))
  return createImageBitmap(new ImageData(pixels, piece.width, piece.height))
}
