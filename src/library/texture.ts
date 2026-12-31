import type { Finish } from '../core/types'
import type { Texture, TextureOf } from './types'
import { brick } from './textures/brick'
import { concrete } from './textures/concrete'
import { metal } from './textures/metal'
import { render } from './textures/render'
import { flat, rgb, type Rgb } from './textures/surface'
import { tiles } from './textures/tiles'
import { wood } from './textures/wood'

/** Share of the light that a pane stops. For display only. */
const GLASS_OPACITY = 0.3

const patterns: Record<Finish['pattern'], (colour: Rgb, pixels: number) => Texture> = {
  brick, concrete, render, wood, metal, tiles,
  glass: (colour) => flat(colour, 0.05, GLASS_OPACITY),
  plain: (colour) => flat(colour, 0.9),
}

export const textureOf: TextureOf = ({ pattern, colour }, pixels) => patterns[pattern](rgb(colour), pixels)
