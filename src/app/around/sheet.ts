import type { Size } from '../draft/view'

/** A canvas as large as its frame, drawn at most once for each picture of the screen. */
export interface Sheet {
  size(): Size
  ask(): void
  dispose(): void
}

/** More pixels than this for one of the screen cannot be seen. */
const FINEST = 3

export function createSheet(frame: HTMLElement, canvas: HTMLCanvasElement, paint: (pen: CanvasRenderingContext2D, size: Size) => void, resized: (before: Size, after: Size) => void = () => undefined): Sheet {
  const pen = canvas.getContext('2d')!
  let size: Size = { width: 0, height: 0 }
  let asked = 0

  function draw() {
    asked = 0
    if (size.width === 0) return
    const ratio = canvas.width / size.width
    pen.setTransform(ratio, 0, 0, ratio, 0, 0)
    paint(pen, size)
  }

  const watcher = new ResizeObserver(() => {
    const [before, after] = [size, { width: frame.clientWidth, height: frame.clientHeight }]
    if (after.width === 0 || after.height === 0) return
    const ratio = Math.min(devicePixelRatio || 1, FINEST)
    canvas.width = Math.round(after.width * ratio)
    canvas.height = Math.round(after.height * ratio)
    size = after
    resized(before, after)
    // At once: a canvas that changes its size is empty.
    draw()
  })
  watcher.observe(frame)

  return {
    size: () => size,
    ask() { asked ||= requestAnimationFrame(draw) },
    dispose() {
      cancelAnimationFrame(asked)
      watcher.disconnect()
    },
  }
}
