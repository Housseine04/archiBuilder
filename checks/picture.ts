import { picture } from './app.ts'
import { wait } from './step.ts'
import type { Visitor } from './visitor.ts'

/** Around the pixels that look like something, in points of the screen from the top left corner of the picture. */
export interface Box { left: number; right: number; top: number; bottom: number }

export const widthOf = ({ left, right }: Box) => right - left
export const heightOf = ({ top, bottom }: Box) => bottom - top

/** The lines and the dark walls, or the green lines around the element in use. */
type Look = 'ink' | 'selected'

/** One picture can take seconds without a graphics card. */
const PATIENCE = 40_000
const PAUSE = 250
const MOST_PICTURES = 60

/** Once the building does not move any more: it is at the same place in two pictures in a row. */
export async function boxOf(visitor: Visitor, look: Look): Promise<Box | null> {
  let before = await boxNow(visitor, look)
  for (let i = 0; i < MOST_PICTURES; i++) {
    await wait(PAUSE)
    const now = await boxNow(visitor, look)
    if (isSame(now, before)) break
    before = now
  }
  return before
}

const boxNow = async (visitor: Visitor, look: Look) => boxIn(visitor, await picture(visitor).screenshot({ timeout: PATIENCE }), look)

/** To the nearest pixel of the picture. */
export const isSame = (a: Box | null, b: Box | null) => JSON.stringify(a) === JSON.stringify(b)

/** Reads a PNG with the browser. Null when nothing in it has this look. */
export function boxIn({ page, sharpness }: Pick<Visitor, 'page' | 'sharpness'>, image: Buffer, look: Look): Promise<Box | null> {
  return page.evaluate(async ({ image, look, sharpness }) => {
    const bytes = Uint8Array.from(atob(image), (letter) => letter.charCodeAt(0))
    const picture = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const { width, height } = picture
    const pen = new OffscreenCanvas(width, height).getContext('2d')!
    pen.drawImage(picture, 0, 0)
    const { data } = pen.getImageData(0, 0, width, height)
    const has = {
      ink: (red: number, green: number, blue: number) => red + green + blue < 260,
      selected: (red: number, green: number, blue: number) => green - red > 50 && green > blue && green - blue < 70,
    }[look]
    const [columns, rows] = [new Uint32Array(width), new Uint32Array(height)]
    for (let y = 0, i = 0; y < height; y++) {
      for (let x = 0; x < width; x++, i += 4) {
        if (!has(data[i]!, data[i + 1]!, data[i + 2]!)) continue
        columns[x]!++
        rows[y]!++
      }
    }
    // A few pixels alone are not a wall.
    const ends = (counts: Uint32Array) => [counts.findIndex((count) => count > 5), counts.findLastIndex((count) => count > 5) + 1] as const
    const [[left, right], [top, bottom]] = [ends(columns), ends(rows)]
    return right > 0 && bottom > 0 ? { left: left / sharpness, right: right / sharpness, top: top / sharpness, bottom: bottom / sharpness } : null
  }, { image: image.toString('base64'), look, sharpness })
}
