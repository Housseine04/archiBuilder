import type { CroquisChoices } from '../core/types'
import type { Hand } from './types'

/** How much a line says, from what is cut to what only helps to construct the drawing. */
export type Weight = 'cut' | 'profile' | 'edge' | 'fold' | 'thin' | 'ghost'
/** What a surface is: in its own shade, in a cast shadow, dark glass, the ground, or a surface that the idea points at. */
export type Tone = 'shade' | 'shadow' | 'glass' | 'ground' | 'idea'
/** The ink of the building, or the one colour of the ideas. */
export type Colour = 'line' | 'idea'

interface Strokes {
  /** Distance between two strokes, and their width, in millimetres. */
  step: number
  width: number
  opacity: number
  /** Turned from the direction of the surface, in degrees: one set of strokes for each. */
  turns: readonly number[]
  /** The hand is lifted after about this length. */
  reach: number
}

export interface Tool {
  colours: Record<Colour, string>
  /** In millimetres on an A3 sheet. */
  widths: Record<Weight, number>
  /** How much the width follows the pressure, and the part of the width left at the end of a quick stroke. */
  pressure: number
  tail: number
  opacity: number
  /** Width of the pen that writes, compared with the height of its letters. */
  letters: number
  /** The rough edges of a pencil line: lengths of pencil and of paper, in millimetres. */
  grain?: readonly number[]
  /** What it shades is covered by a wide transparent pen: the strokes are where two passes cover each other. */
  isMarker?: boolean
  strokes: Record<Tone, Strokes>
  /** Flat washes under the strokes. */
  washes: Record<Tone, { colour: string; opacity: number }>
}

/** What is left white: the sheets are printed on white paper. */
export const PAPER = '#ffffff'
const INK = '#1c1d1b'
const GRAPHITE = '#373633'
const GREEN = '#1f5a47'
const GREY = '#8a8479'
const MARKER = '#857e72'

/** The three hands. Drawing conventions, not building data. */
export const TOOLS: Record<Hand['tool'], Tool> = {
  ink: {
    colours: { line: INK, idea: GREEN },
    widths: { cut: 0.7, profile: 0.44, edge: 0.27, fold: 0.18, thin: 0.13, ghost: 0.08 },
    pressure: 0.6, tail: 0.25, opacity: 1, letters: 0.075,
    strokes: {
      shade: { step: 1.15, width: 0.125, opacity: 0.9, turns: [0], reach: 60 },
      shadow: { step: 0.8, width: 0.15, opacity: 0.95, turns: [0], reach: 45 },
      glass: { step: 0.72, width: 0.16, opacity: 0.95, turns: [0], reach: 30 },
      ground: { step: 2.2, width: 0.1, opacity: 0.6, turns: [0], reach: 40 },
      idea: { step: 1.4, width: 0.15, opacity: 0.9, turns: [0], reach: 24 },
    },
    washes: {
      shade: { colour: GREY, opacity: 0.17 }, shadow: { colour: GREY, opacity: 0.36 }, glass: { colour: GREY, opacity: 0.34 },
      ground: { colour: GREY, opacity: 0.13 }, idea: { colour: GREEN, opacity: 0.17 },
    },
  },
  pencil: {
    colours: { line: GRAPHITE, idea: GREEN },
    widths: { cut: 1, profile: 0.62, edge: 0.42, fold: 0.3, thin: 0.22, ghost: 0.15 },
    pressure: 0.9, tail: 0.35, opacity: 0.72, letters: 0.1,
    grain: [0.5, 0.3, 1.1, 0.2, 0.3, 0.35, 0.8, 0.25, 1.7, 0.3, 0.4, 0.2, 0.9, 0.4],
    strokes: {
      shade: { step: 0.62, width: 0.6, opacity: 0.16, turns: [0, 7], reach: 24 },
      shadow: { step: 0.55, width: 0.64, opacity: 0.25, turns: [0, 11], reach: 18 },
      glass: { step: 0.6, width: 0.58, opacity: 0.29, turns: [0, 9], reach: 17 },
      ground: { step: 1.2, width: 0.7, opacity: 0.14, turns: [0], reach: 40 },
      idea: { step: 0.62, width: 0.58, opacity: 0.17, turns: [0, 8], reach: 22 },
    },
    washes: {
      shade: { colour: GRAPHITE, opacity: 0.07 }, shadow: { colour: GRAPHITE, opacity: 0.13 }, glass: { colour: GRAPHITE, opacity: 0.15 },
      ground: { colour: GRAPHITE, opacity: 0.04 }, idea: { colour: GREEN, opacity: 0.07 },
    },
  },
  felt: {
    colours: { line: INK, idea: GREEN },
    widths: { cut: 1.5, profile: 0.9, edge: 0.58, fold: 0.4, thin: 0.28, ghost: 0.18 },
    pressure: 0.16, tail: 0.85, opacity: 0.95, letters: 0.125,
    isMarker: true,
    strokes: {
      shade: { step: 3, width: 0.6, opacity: 0.16, turns: [0], reach: 400 },
      shadow: { step: 2.9, width: 0.6, opacity: 0.18, turns: [0], reach: 400 },
      glass: { step: 2.6, width: 0.6, opacity: 0.22, turns: [0], reach: 400 },
      ground: { step: 3.6, width: 0.7, opacity: 0.1, turns: [0], reach: 400 },
      idea: { step: 3, width: 0.6, opacity: 0.16, turns: [0], reach: 400 },
    },
    washes: {
      shade: { colour: MARKER, opacity: 0.27 }, shadow: { colour: MARKER, opacity: 0.44 }, glass: { colour: MARKER, opacity: 0.66 },
      ground: { colour: MARKER, opacity: 0.16 }, idea: { colour: GREEN, opacity: 0.36 },
    },
  },
}

/** What the architect did not choose is taken from here. */
export const handOf = ({ hand }: CroquisChoices): Hand => ({ tool: 'ink', looseness: 0.5, seed: 1, ...hand })
