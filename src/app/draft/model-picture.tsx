import { useEffect, useRef } from 'react'
import type { Point } from '../../core/types'
import { sizeOf, type Model } from '../../library'
import { boxOf } from '../../plan/polygon'

/** The symbol of a model as it will be on the plan. */
export function ModelSymbol({ model, variant }: { model: Model; variant?: string | undefined }) {
  const [width, depth] = sizeOf(model, variant)
  const side = Math.max(width, depth) * 1.08
  return (
    <svg className="draft-symbol" viewBox={`${-side / 2} ${-side / 2} ${side} ${side}`} aria-hidden="true">
      {model.symbol(variant).map(({ points, closed }, i) => <path key={i} d={`M${points.map(([x, y]) => `${x} ${-y}`).join('L')}${closed ? 'Z' : ''}`} />)}
    </svg>
  )
}

/** Seen from the front, a little from the left and from above, in degrees. */
const VIEW = { around: 28, above: 30 }
/** Pixels of the picture. Each one is the mean of four, so that edges are smooth. */
const PIXELS = 168
/** The part of the picture that stays empty around the model. */
const AIR = 0.05
const RAD = Math.PI / 180
/** Where the light comes from, seen by the viewer: across, up and towards him. */
const LIGHT = [-0.35, 0.8, 0.5] as const
/** What is left of a colour in the shade. */
const SHADE = 0.55

/** A small picture of a model with flat colours: no graphics card is needed. */
export function ModelPicture({ model }: { model: Model }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const pen = canvas.current?.getContext('2d')
    if (!pen) return
    const side = PIXELS * 2
    const large = new OffscreenCanvas(side, side)
    large.getContext('2d')!.putImageData(new ImageData(pixelsOf(model, side), side, side), 0, 0)
    pen.clearRect(0, 0, PIXELS, PIXELS)
    pen.imageSmoothingQuality = 'high'
    pen.drawImage(large, 0, 0, PIXELS, PIXELS)
  }, [model])
  return <canvas ref={canvas} className="draft-picture" width={PIXELS} height={PIXELS} aria-hidden="true" />
}

/** Across, upwards and away from the viewer. */
type Corner = readonly [number, number, number]

/** Every triangle, nearest first in each pixel. */
function pixelsOf(model: Model, side: number): Uint8ClampedArray<ArrayBuffer> {
  const [cos, sin, up, low] = [Math.cos(VIEW.around * RAD), Math.sin(VIEW.around * RAD), Math.cos(VIEW.above * RAD), Math.sin(VIEW.above * RAD)]
  const pieces = model.build().map(({ positions, indices, colour }) => ({
    indices, colour: parseInt(colour.slice(1), 16),
    corners: Array.from({ length: positions.length / 3 }, (_, i): Corner => {
      const [x, y, z] = [positions[3 * i]!, positions[3 * i + 1]!, positions[3 * i + 2]!]
      const back = x * sin + y * cos
      return [x * cos - y * sin, back * low + z * up, back * up - z * low]
    }),
  }))
  const { minX, minY, maxX, maxY } = boxOf(pieces.flatMap(({ corners }) => corners.map(([x, y]): Point => [x, y])))
  const scale = (side * (1 - 2 * AIR)) / Math.max(maxX - minX, maxY - minY)
  const [left, bottom] = [side / 2 - ((minX + maxX) / 2) * scale, side / 2 + ((minY + maxY) / 2) * scale]
  const pixels = new Uint8ClampedArray(side * side * 4)
  const depths = new Float32Array(side * side).fill(Infinity)

  for (const { indices, colour, corners } of pieces) {
    const placed = corners.map(([x, y, far]): Corner => [left + x * scale, bottom - y * scale, far * scale])
    for (let i = 0; i < indices.length; i += 3) paint(placed[indices[i]!]!, placed[indices[i + 1]!]!, placed[indices[i + 2]!]!, colour)
  }
  return pixels

  function paint(a: Corner, b: Corner, c: Corner, colour: number) {
    const [ux, uy, uz, vx, vy, vz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    // On the screen y goes down and depth goes away, so that the normal of a visible face points to negative depths.
    const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
    // The back of a closed volume is never seen.
    if (nz >= 0) return
    const light = Math.max(0, (nx * LIGHT[0] - ny * LIGHT[1] - nz * LIGHT[2]) / Math.hypot(nx, ny, nz))
    const tone = SHADE + (1 - SHADE) * light
    const [from, to] = [Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]) - 0.5)), Math.min(side - 1, Math.floor(Math.max(a[1], b[1], c[1]) - 0.5))]
    const [first, last] = [Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]) - 0.5)), Math.min(side - 1, Math.floor(Math.max(a[0], b[0], c[0]) - 0.5))]
    for (let row = from; row <= to; row++) {
      for (let column = first; column <= last; column++) {
        const [px, py] = [column + 0.5 - a[0], row + 0.5 - a[1]]
        const s = (px * vy - py * vx) / nz
        const t = (ux * py - uy * px) / nz
        if (s < 0 || t < 0 || s + t > 1) continue
        const at = row * side + column
        const depth = a[2] + s * uz + t * vz
        if (depth >= depths[at]!) continue
        depths[at] = depth
        pixels[4 * at] = ((colour >> 16) & 255) * tone
        pixels[4 * at + 1] = ((colour >> 8) & 255) * tone
        pixels[4 * at + 2] = (colour & 255) * tone
        pixels[4 * at + 3] = 255
      }
    }
  }
}
