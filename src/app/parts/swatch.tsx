import { useEffect, useRef } from 'react'
import type { Finish } from '../../core/types'
import { useWorkshop } from '../context'
import type { Desk } from '../desk'

/** Side of the texture asked for, and the part of a wall that a picture shows, in metres. */
const PIXELS = 256
const SHOWN = 1.05

const pictures = new Map<string, Promise<ImageBitmap>>()

function pictureOf(ask: Desk['ask'], { pattern, colour }: Pick<Finish, 'pattern' | 'colour'>): Promise<ImageBitmap> {
  const key = `${pattern}${colour}`
  const known = pictures.get(key) ?? ask('texture', { finish: { pattern, colour }, pixels: PIXELS }).then((texture) => {
    // The rows of a texture start at the bottom.
    const image = new ImageData(new Uint8ClampedArray(texture.colour), texture.pixels, texture.pixels)
    const part = Math.max(1, Math.min(texture.pixels, Math.round((texture.pixels * SHOWN) / texture.size)))
    return createImageBitmap(image, 0, 0, part, part, { imageOrientation: 'flipY', premultiplyAlpha: 'none' })
  })
  pictures.set(key, known)
  return known
}

/** A square metre of a finish. */
export function Swatch({ finish }: { finish: Pick<Finish, 'pattern' | 'colour'> }) {
  const { desk } = useWorkshop()
  const canvas = useRef<HTMLCanvasElement>(null)
  const { pattern, colour } = finish
  useEffect(() => {
    let isGone = false
    pictureOf(desk.ask, { pattern, colour }).then((picture) => {
      const pen = isGone ? null : canvas.current?.getContext('2d')
      if (!pen) return
      pen.imageSmoothingQuality = 'high'
      pen.drawImage(picture, 0, 0, pen.canvas.width, pen.canvas.height)
    }, () => undefined)
    return () => { isGone = true }
  }, [desk, pattern, colour])
  return <canvas ref={canvas} className="swatch" width={144} height={144} style={{ background: colour }} aria-hidden="true" />
}
