import {
  DataArrayTexture, DataTexture, FloatType, LinearFilter, LinearMipmapLinearFilter, NearestFilter, RepeatWrapping, RGBAFormat, SRGBColorSpace,
  UnsignedByteType, Vector3, type WebGLRenderer,
} from 'three'
import type { Finish } from '../core/types'
import type { TextureSource } from './types'

type Pattern = Finish['pattern']

/** Side of a texture. Patterns that are missing here are even: a colour is enough. */
const PIXELS = 1024
const EVEN: Partial<Record<Pattern, { roughness: number; metalness: number }>> = {
  plain: { roughness: 0.85, metalness: 0 },
  metal: { roughness: 0.38, metalness: 0.6 },
  glass: { roughness: 0.05, metalness: 0 },
}

/** The look number is one byte of each vertex. The first two are not finishes. */
const LOOKS = 256
const FLAT = 0
export const HATCHED = 1
const FIRST = 2

interface Look {
  key: string
  number: number
  finish: Pick<Finish, 'pattern' | 'colour'>
  layer: number
  users: number
}

/**
 * Every finish in use, kept in one texture with a layer for each, so that all solid pieces share one material.
 * Textures are computed one at a time after the building is visible, and only the graphics card keeps them.
 */
export interface Looks {
  uniforms: { uLooks: { value: DataTexture }; uColours: { value: DataArrayTexture }; uNormals: { value: DataArrayTexture } }
  /** Returns the number written in the vertices. Each `take` is given back by one `release`. */
  take(finish: Pick<Finish, 'pattern' | 'colour'>): number
  release(number: number): void
  /** Makes one waiting texture, or ends the one that is being made. Gives false when none was waiting. */
  prepare(): Promise<boolean>
  /** After the graphics card lost its memory. */
  restore(): void
  dispose(): void
}

export function createLooks(renderer: WebGLRenderer, texture: TextureSource): Looks {
  const byKey = new Map<string, Look>()
  const byNumber: Array<Look | undefined> = new Array(LOOKS)
  const layers: Array<Look | undefined> = []
  let waiting: Look[] = []
  let making: Promise<boolean> | null = null

  // For each look: repeats per metre, layer, roughness, metalness. A layer of -1 is a plain colour, -2 is hatched.
  const table = new DataTexture(new Float32Array(LOOKS * 4), LOOKS, 1, RGBAFormat, FloatType)
  table.minFilter = table.magFilter = NearestFilter
  const write = (number: number, scale: number, layer: number, roughness: number, metalness: number) => {
    table.image.data!.set([scale, layer, roughness, metalness], number * 4)
    table.needsUpdate = true
  }
  write(FLAT, 1, -1, 0.8, 0)
  write(HATCHED, 1, -2, 0.9, 0)

  const uniforms = { uLooks: { value: table }, uColours: { value: blank(1, 1) }, uNormals: { value: blank(1, 1) } }
  uniforms.uColours.value.colorSpace = SRGBColorSpace

  function grow(depth: number) {
    for (const uniform of [uniforms.uColours, uniforms.uNormals]) {
      uniform.value.dispose()
      uniform.value = blank(PIXELS, depth)
    }
    uniforms.uColours.value.colorSpace = SRGBColorSpace
    for (const uniform of [uniforms.uColours, uniforms.uNormals]) {
      uniform.value.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
      renderer.initTexture(uniform.value)
    }
    waiting = layers.filter((look) => look !== undefined)
    for (const look of waiting) forget(look)
  }

  const forget = ({ number }: Look) => write(number, 1, -1, 0.85, 0)

  const send = (data: Uint8ClampedArray, pixels: number, target: DataArrayTexture, layer: number) => {
    const source = new DataTexture(new Uint8Array(data.buffer, data.byteOffset, data.length), pixels, pixels, RGBAFormat, UnsignedByteType)
    renderer.copyTextureToTexture(source, target, null, new Vector3(0, 0, layer))
  }

  async function makeNext(): Promise<boolean> {
    const look = waiting.shift()
    if (!look) return false
    const { size, colour, normal, roughness, metalness } = await texture(look.finish, PIXELS)
    if (byNumber[look.number] !== look) return true
    send(colour, PIXELS, uniforms.uColours.value, look.layer)
    send(normal ?? upright(), PIXELS, uniforms.uNormals.value, look.layer)
    write(look.number, 1 / size, look.layer, roughness, metalness)
    return true
  }

  return {
    uniforms,
    take(finish) {
      const key = `${finish.pattern}${finish.colour}`
      const known = byKey.get(key)
      if (known) {
        known.users++
        return known.number
      }
      let number = FIRST
      while (byNumber[number]) number++
      // More looks than a byte can count: the colour stays right, the pattern is left out.
      if (number >= LOOKS) return FLAT
      const look: Look = { key, number, finish, layer: -1, users: 1 }
      byKey.set(key, look)
      byNumber[number] = look
      const even = EVEN[finish.pattern]
      write(number, 1, -1, even?.roughness ?? 0.85, even?.metalness ?? 0)
      if (!even) {
        const free = layers.indexOf(undefined)
        look.layer = free < 0 ? layers.length : free
        layers[look.layer] = look
        if (look.layer >= uniforms.uColours.value.image.depth || uniforms.uColours.value.image.width === 1) grow(Math.max(4, layers.length * 2))
        else waiting.push(look)
      }
      return number
    },
    release(number) {
      const look = byNumber[number]
      if (!look || --look.users > 0) return
      byKey.delete(look.key)
      byNumber[number] = undefined
      if (look.layer >= 0) layers[look.layer] = undefined
      waiting = waiting.filter((other) => other !== look)
    },
    prepare: () => (making ??= makeNext().finally(() => { making = null })),
    restore() {
      if (layers.length > 0) grow(uniforms.uColours.value.image.depth)
    },
    dispose() {
      byNumber.fill(undefined)
      waiting = []
      table.dispose()
      uniforms.uColours.value.dispose()
      uniforms.uNormals.value.dispose()
    },
  }
}

/** The normals of a flat surface. */
function upright(): Uint8ClampedArray {
  const data = new Uint8ClampedArray(PIXELS * PIXELS * 4)
  new Uint32Array(data.buffer).fill(0xffff8080)
  return data
}

function blank(pixels: number, depth: number): DataArrayTexture {
  const texture = new DataArrayTexture(null, pixels, pixels, depth)
  texture.source.dataReady = false
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}
