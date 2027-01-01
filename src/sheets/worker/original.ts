import { lensOf, NOTES } from '../lens'
import type { Original } from '../straighten'
import type { Part, Size } from '../types'
import { MOST_PIXELS, NO_MEMORY, type Pen } from './canvas'
import { isPdf, openPdf, pageOf } from './pdf'

/** An original that is open. Only one is kept at a time. */
export interface Opened extends Original {
  /** Its pixels for one unit of the corners of a sheet. */
  unit: number
  isVector: boolean
  /** What a camera says of its lens. */
  lens: number | null
  close(): void
}

/** Pixels for one point when a page is drawn: 300 to an inch, as a good scan, and as fine as one may look at it. */
const PRINT = 300 / 72
const FINEST = 24

export async function pagesIn(file: Blob): Promise<number> {
  if (!await isPdf(file)) return 1
  const document = await openPdf(file)
  const { numPages } = document
  await document.loadingTask.destroy()
  return numPages
}

export const openOriginal = async (file: Blob, page: number): Promise<Opened> => (await isPdf(file) ? openPage(file, page) : openPicture(file))

async function openPicture(file: Blob): Promise<Opened> {
  const picture = await createImageBitmap(file).catch(() => null)
  if (!picture) {
    throw new Error(/hei[cf]/i.test(file.type) || await isHeic(file)
      ? "Ce navigateur ne sait pas lire les photos HEIC. Ajoutez-la depuis l'iPad, ou enregistrez-la en JPEG."
      : "Cette image ne peut pas être lue. Il faut un PDF, ou une image JPEG, PNG ou HEIC.")
  }
  const size = { width: picture.width, height: picture.height }
  return {
    size, finest: 1, unit: 1, isVector: false,
    lens: lensOf(new Uint8Array(await file.slice(0, NOTES).arrayBuffer())),
    read: (part, scale) => readWith(part, scale, (pen, { width, height }) => pen.drawImage(picture, part.left, part.top, part.width, part.height, 0, 0, width, height)),
    close: () => picture.close(),
  }
}

/** The first letters of the file say so, whatever its name is. */
const isHeic = async (file: Blob) => /^ftyp(hei|hev|mif1|msf1)/.test(await file.slice(4, 16).text())

async function openPage(file: Blob, number: number): Promise<Opened> {
  const document = await openPdf(file)
  const page = await pageOf(document, number)
  const unit = Math.min(PRINT, Math.sqrt(MOST_PIXELS / (page.size.width * page.size.height)))
  const size = { width: Math.floor(page.size.width * unit), height: Math.floor(page.size.height * unit) }
  /** The whole page, drawn once for all its pieces. */
  let drawn: { canvas: OffscreenCanvas; scale: number } | null = null

  async function whole(scale: number) {
    if (drawn?.scale === scale) return drawn.canvas
    free()
    const canvas = new OffscreenCanvas(Math.ceil(size.width * scale), Math.ceil(size.height * scale))
    drawn = { canvas, scale }
    await page.draw(penOf(canvas), [0, 0], unit * scale)
    return canvas
  }
  function free() {
    if (drawn) drawn.canvas.width = drawn.canvas.height = 0
    drawn = null
  }

  return {
    size, finest: FINEST / unit, unit, isVector: true, lens: null,
    async read(part, scale) {
      // Finer than the whole page can be: only this part is drawn.
      if (scale > 1) return readWith(part, scale, (pen) => page.draw(pen, [part.left * scale, part.top * scale], unit * scale))
      const level = 2 ** -Math.floor(Math.log2(1 / scale) + 1e-6)
      const canvas = await whole(level)
      return readWith(part, scale, (pen, { width, height }) =>
        pen.drawImage(canvas, part.left * level, part.top * level, part.width * level, part.height * level, 0, 0, width, height))
    },
    close() {
      free()
      void document.loadingTask.destroy()
    },
  }
}

let canvas: OffscreenCanvas | null = null

/** The same canvas serves for every piece. */
async function readWith(part: Part, scale: number, draw: (pen: Pen, size: Size) => void | Promise<void>) {
  const size = { width: Math.max(1, Math.round(part.width * scale)), height: Math.max(1, Math.round(part.height * scale)) }
  canvas ??= new OffscreenCanvas(1, 1)
  canvas.width = size.width
  canvas.height = size.height
  const pen = penOf(canvas)
  pen.imageSmoothingQuality = 'high'
  await draw(pen, size)
  return { ...size, pixels: pen.getImageData(0, 0, size.width, size.height).data }
}

/** White paper to draw on. */
function penOf(canvas: OffscreenCanvas): Pen {
  const pen = canvas.getContext('2d', { willReadFrequently: true })
  if (!pen) throw new Error(NO_MEMORY)
  pen.fillStyle = '#fff'
  pen.fillRect(0, 0, canvas.width, canvas.height)
  return pen
}

/** Gives back the memory of the pieces. */
export function forgetPieces() {
  if (canvas) canvas.width = canvas.height = 0
  canvas = null
}
