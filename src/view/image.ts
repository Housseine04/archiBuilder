import {
  HalfFloatType, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, UnsignedByteType, Vector2, WebGLRenderTarget, type IUniform, type Texture, type WebGLRenderer,
} from 'three'
import { createPng } from './png'
import { copy } from './shaders'
import { lay, type Stamp } from './stamp'

/** Side of the square pieces in which an image is made. Small enough for the memory of a tablet. */
const TILE = 1024
const SAMPLES = 72
/** Pause between two pieces of work, in milliseconds of work. */
const PATIENCE = 30

export interface Tile {
  x: number
  y: number
  width: number
  height: number
}

interface Studio {
  renderer: WebGLRenderer
  /** Draws a part of the whole picture. `sample` is null for the usual light. */
  draw(target: WebGLRenderTarget, tile: Tile, sample: number | null): void
}

interface Order {
  width: number
  height: number
  soft: boolean
  stamp?: Stamp
  progress?: (done: number) => void
  signal?: AbortSignal
}

/** An image of any size. A soft one adds up many pictures, each with the light a little elsewhere. */
export async function makeImage({ renderer, draw }: Studio, { width, height, soft, stamp, progress, signal }: Order): Promise<Blob> {
  const target = (type: typeof HalfFloatType | typeof UnsignedByteType, samples: number, solid: boolean) =>
    new WebGLRenderTarget(TILE, TILE, { type, samples, depthBuffer: solid, stencilBuffer: solid })
  const picture = target(soft ? HalfFloatType : UnsignedByteType, soft ? 0 : 4, true)
  const result = soft ? target(UnsignedByteType, 0, false) : picture
  let sums = soft ? [target(HalfFloatType, 0, false), target(HalfFloatType, 0, false)] : []
  const adder = createAdder(renderer)
  const png = createPng(width, height)
  const [across, down] = [Math.ceil(width / TILE), Math.ceil(height / TILE)]
  const total = across * down * (soft ? SAMPLES : 1)
  let done = 0
  let rested = performance.now()
  // The card only queues what it is given. Waiting for the piece before keeps the progress true and lets it be cancelled.
  const gl = renderer.getContext() as WebGL2RenderingContext
  let before: WebGLSync | null = null
  const pause = async () => {
    const last = before
    before = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    gl.flush()
    while (last && gl.clientWaitSync(last, 0, 0) === gl.TIMEOUT_EXPIRED) {
      await new Promise((resolve) => setTimeout(resolve))
      signal?.throwIfAborted()
    }
    gl.deleteSync(last)
    progress?.(++done / total)
    if (performance.now() - rested > PATIENCE) {
      await new Promise((resolve) => setTimeout(resolve))
      rested = performance.now()
    }
    signal?.throwIfAborted()
  }

  try {
    signal?.throwIfAborted()
    for (let row = 0; row < down; row++) {
      const tall = Math.min(TILE, height - row * TILE)
      const strip = new Uint8Array(width * tall * 4)
      for (let column = 0; column < across; column++) {
        const wide = Math.min(TILE, width - column * TILE)
        const tile = { x: column * TILE, y: row * TILE, width: TILE, height: TILE }
        for (let i = 0; soft && i < SAMPLES; i++) {
          draw(picture, tile, i)
          adder.add(picture.texture, sums[0]!.texture, 1 / (i + 1), i / (i + 1), sums[1]!)
          sums = [sums[1]!, sums[0]!]
          await pause()
        }
        if (soft) adder.add(sums[0]!.texture, sums[0]!.texture, 1, 0, result)
        else draw(picture, tile, null)
        const pixels = new Uint8Array(wide * tall * 4)
        await renderer.readRenderTargetPixelsAsync(result, 0, TILE - tall, wide, tall, pixels)
        // The graphics card gives the lowest row first.
        for (let y = 0; y < tall; y++) strip.set(pixels.subarray((tall - 1 - y) * wide * 4, (tall - y) * wide * 4), (y * width + tile.x) * 4)
        if (!soft) await pause()
      }
      if (stamp) lay(stamp, strip, width, row * TILE)
      await png.rows(strip)
    }
    return await png.finish()
  } finally {
    gl.deleteSync(before)
    renderer.setRenderTarget(null)
    adder.dispose()
    for (const each of new Set([picture, result, ...sums])) each.dispose()
  }
}

function createAdder(renderer: WebGLRenderer) {
  const uPicture: IUniform<Texture | null> = { value: null }
  const uBefore: IUniform<Texture | null> = { value: null }
  const uShare = { value: new Vector2() }
  const material = new ShaderMaterial({
    vertexShader: copy.vertex, fragmentShader: copy.fragment, uniforms: { uPicture, uBefore, uShare }, depthTest: false, depthWrite: false,
  })
  const plane = new PlaneGeometry(2, 2)
  const scene = new Scene()
  const mesh = new Mesh(plane, material)
  mesh.frustumCulled = false
  scene.add(mesh)
  const camera = new OrthographicCamera()
  return {
    add(picture: Texture, before: Texture, share: number, rest: number, to: WebGLRenderTarget) {
      uPicture.value = picture
      uBefore.value = before
      uShare.value.set(share, rest)
      renderer.setRenderTarget(to)
      renderer.render(scene, camera)
    },
    dispose() {
      plane.dispose()
      material.dispose()
    },
  }
}
