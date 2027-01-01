/**
 * iPadOS refuses a canvas with more pixels than this, and gives an empty one without a word.
 * A straight picture never has more, so that every device can show it.
 */
export const MOST_PIXELS = 4096 * 4096

export const NO_MEMORY = "Cet appareil n'a plus assez de mémoire pour préparer l'image. Fermez d'autres onglets, puis réessayez."

export type Pen = OffscreenCanvasRenderingContext2D

/** A canvas for some work. Safari keeps its memory for a while after it is forgotten, so it is emptied at once. */
export async function onCanvas<T>(width: number, height: number, work: (pen: Pen, canvas: OffscreenCanvas) => T | Promise<T>): Promise<T> {
  const canvas = new OffscreenCanvas(width, height)
  const pen = canvas.getContext('2d', { willReadFrequently: true })
  if (!pen) throw new Error(NO_MEMORY)
  try {
    return await work(pen, canvas)
  } finally {
    canvas.width = canvas.height = 0
  }
}

/** Good enough for the thinnest pencil line, and about ten times smaller than without loss. */
const QUALITY = 0.9

export const jpegOf = (canvas: OffscreenCanvas): Promise<Blob> => canvas.convertToBlob({ type: 'image/jpeg', quality: QUALITY })
