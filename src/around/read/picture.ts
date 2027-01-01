import type { ReadPicture } from '../sources/relief'

/** Reads the dots of a picture as they are written: heights must not be changed by the colours of the screen. */
export const readPicture: ReadPicture = async (file) => {
  const picture = await createImageBitmap(file, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
  const { width, height } = picture
  const pen = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!
  pen.drawImage(picture, 0, 0)
  picture.close()
  return { width, data: pen.getImageData(0, 0, width, height).data }
}
