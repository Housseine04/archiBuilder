import type { DrawingStyle } from '../core/types'
import { TEXT } from './pens'

/** The fonts that come with the app. */
export type Font = Exclude<NonNullable<DrawingStyle['font']>, 'sans'>
export type Part = NonNullable<DrawingStyle['hides']>[number] | 'people'

/** A style with every choice made: what the architect did not choose is the look of the app. */
export interface Look {
  font: Font | undefined
  /** Factor on the letters, and their heights on paper in millimetres. */
  texts: number
  size: Record<keyof typeof TEXT, number>
  /** Factor on the widths of the pens. */
  lines: number
  cut: NonNullable<DrawingStyle['cut']>
  dimensions: Required<NonNullable<DrawingStyle['dimensions']>>
  hides: ReadonlySet<Part>
}

export function lookOf({ lines = 1, texts = 1, font, cut, dimensions, hides = [], people }: DrawingStyle = {}): Look {
  const sizes = Object.entries(TEXT).map(([name, size]) => [name, size * texts])
  return {
    font: font === 'sans' ? undefined : font,
    texts, lines,
    size: Object.fromEntries(sizes) as Look['size'],
    cut: cut ?? { look: 'layers' },
    dimensions: { ends: 'tick', unit: 'm', show: 'all', ...dimensions },
    hides: new Set([...hides, ...(people ? [] : ['people' as const])]),
  }
}

/** The look of the app, without any choice. */
export const PLAIN = lookOf()
