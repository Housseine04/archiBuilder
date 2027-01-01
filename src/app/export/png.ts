import { createPng } from '../../view/png'
import type { Sheet } from '../worker/messages'

/** Pixels per millimetre of an image that prints as sharp as the PDF. */
const PRINT = 300 / 25.4
/** Rows drawn at once: iPadOS limits the size of a canvas. */
const STRIP = 512

/** A drawing as an image, at 300 pixels per inch. */
export async function sheetPng(sheet: Pick<Sheet, 'width' | 'height' | 'svg'>, { progress, signal }: { progress(share: number): void; signal: AbortSignal }): Promise<Blob> {
  const [width, height] = [Math.round(sheet.width * PRINT), Math.round(sheet.height * PRINT)]
  const image = new Image()
  image.src = URL.createObjectURL(new Blob([sheet.svg], { type: 'image/svg+xml' }))
  try {
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = width
    const png = createPng(width, height)
    for (let top = 0; top < height; top += STRIP) {
      signal.throwIfAborted()
      canvas.height = Math.min(STRIP, height - top)
      const pen = canvas.getContext('2d', { willReadFrequently: true })!
      pen.fillStyle = '#fff'
      pen.fillRect(0, 0, width, canvas.height)
      pen.drawImage(image, 0, -top, width, height)
      await png.rows(new Uint8Array(pen.getImageData(0, 0, width, canvas.height).data.buffer))
      progress(Math.min(1, (top + STRIP) / height))
    }
    return await png.finish()
  } finally {
    URL.revokeObjectURL(image.src)
  }
}
