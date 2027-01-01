import { onScreen, type Transform } from '../../sheets/place'
import type { Darkroom, Part, Placed, SheetFile, Size } from '../../sheets/types'
import type { Pen } from './lightbox'

/** The straight picture of a sheet on a canvas: a small one from far, all of its pixels from near, and for a PDF lines that stay sharp. */
export interface SheetPicture {
  size: Size
  /** `way` goes from the pixels of the picture to those of the screen. */
  paint(pen: Pen, way: Transform, ratio: number): void
  /** The part that is seen, drawn again from a PDF once the hands rest. */
  sharpen(part: Part, scale: number): void
  dispose(): void
}

/** Longest side of the small one. */
const FAR = 2048

export async function openPicture({ straight, original, source }: Pick<SheetFile, 'straight' | 'original' | 'source'>, size: Size, darkroom: Darkroom, onBetter: () => void): Promise<SheetPicture> {
  const share = Math.min(1, FAR / Math.max(size.width, size.height))
  const far = await createImageBitmap(straight, { resizeWidth: Math.round(size.width * share), resizeHeight: Math.round(size.height * share), resizeQuality: 'high' })
  let near: ImageBitmap | null = null
  let isAsked = share === 1
  let sharp: { bitmap: ImageBitmap; part: Part } | null = null
  let wanted = ''
  let isOver = false

  async function comeNear() {
    isAsked = true
    const bitmap = await createImageBitmap(straight).catch(() => null)
    if (isOver) bitmap?.close()
    else if (bitmap) {
      near = bitmap
      onBetter()
    }
  }

  return {
    size,
    paint(pen, way, ratio) {
      const scale = Math.hypot(way[0], way[1]) * ratio
      if (!isAsked && scale > share) void comeNear()
      pen.save()
      pen.transform(...way)
      pen.imageSmoothingQuality = 'high'
      const bitmap = near && scale > share ? near : far
      pen.drawImage(bitmap, 0, 0, size.width, size.height)
      if (sharp && scale > 1) pen.drawImage(sharp.bitmap, sharp.part.left, sharp.part.top, sharp.part.width, sharp.part.height)
      pen.restore()
    },
    sharpen(part, scale) {
      // Only the lines of a PDF have more to show than the picture.
      if (source.page === undefined || scale <= 1 || part.width < 1 || part.height < 1) return
      const name = [part.left, part.top, part.width, part.height, scale].join()
      if (name === wanted) return
      wanted = name
      void darkroom.sharpen(original, source, size, part, scale).then((bitmap) => {
        if (isOver || name !== wanted) return bitmap.close()
        sharp?.bitmap.close()
        sharp = { bitmap, part }
        onBetter()
      }, () => undefined)
    },
    dispose() {
      isOver = true
      far.close()
      near?.close()
      sharp?.bitmap.close()
    },
  }
}

/** Under a plan: where the sheet lies in the building. */
export const paintPlaced = (pen: Pen, picture: SheetPicture, placed: Placed, view: { x: number; y: number; scale: number }, ratio: number) =>
  picture.paint(pen, onScreen(placed, picture.size, view), ratio)
