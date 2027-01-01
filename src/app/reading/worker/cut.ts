import { newCode, partOf, pictureOf, viewsOf, type Part } from '../../../reading'
import { greyOf } from '../../../sheets/raster'

/** What the worker answers: the parts of a sheet with their pictures, or why there are none. */
export type Cut = { parts: Part[]; pictures: Blob[] } | { reason: string }

const answer = (cut: Cut) => postMessage(cut)

async function cut(straight: Blob): Promise<Cut> {
  const bitmap = await createImageBitmap(straight)
  const { width, height } = bitmap
  const canvas = new OffscreenCanvas(width, height)
  const pen = canvas.getContext('2d', { willReadFrequently: true })!
  pen.drawImage(bitmap, 0, 0)
  bitmap.close()
  const grey = greyOf(pen.getImageData(0, 0, width, height).data, { width, height })
  // Safari keeps the memory of a canvas that is only forgotten.
  canvas.width = canvas.height = 0
  const { parts } = viewsOf(grey, newCode)
  const pictures: Blob[] = []
  for (const part of parts) pictures.push(new Blob([await pictureOf(partOf(grey, part), part)], { type: 'image/png' }))
  return { parts, pictures }
}

addEventListener('message', ({ data }: MessageEvent<Blob>) => {
  cut(data).then(answer, () => answer({ reason: "Les images de cette feuille n'ont pas pu être préparées. Réessayez." }))
})
