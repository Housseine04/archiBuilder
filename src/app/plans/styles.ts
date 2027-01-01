import type { DrawingStyle } from '../../core/types'
import type { Mine } from '../keep'

/** How a drawing is drawn, without what it shows and what its title block says. */
export type Manner = Pick<DrawingStyle, 'lines' | 'texts' | 'font' | 'cut'> & { dimensions?: Pick<NonNullable<DrawingStyle['dimensions']>, 'ends'> }

/** Styles made with the app. */
export const READY: ReadonlyArray<{ name: string; manner: Manner }> = [
  { name: 'Sobre', manner: { lines: 0.8, cut: { look: 'solid', colour: '#8b8b86' } } },
  { name: 'Contrasté', manner: { lines: 1.25, texts: 1.1, font: 'narrow', cut: { look: 'solid', colour: '#111111' }, dimensions: { ends: 'arrow' } } },
  { name: 'Fin', manner: { lines: 0.5, texts: 0.95, font: 'serif', cut: { look: 'solid', colour: '#c4beb2' }, dimensions: { ends: 'dot' } } },
  { name: 'Esquisse', manner: { texts: 1.1, font: 'hand', cut: { look: 'empty' }, dimensions: { ends: 'dot' } } },
]

export const mannerOf = ({ lines = 1, texts = 1, font = 'sans', cut = { look: 'layers' }, dimensions: { ends = 'tick' } = {} }: DrawingStyle = {}) =>
  ({ lines, texts, font, cut, dimensions: { ends } })

/** What is shown and what the title block says stay as they are. */
export const withManner = (style: DrawingStyle | undefined, manner: Manner): DrawingStyle =>
  ({ ...style, ...mannerOf(manner), dimensions: { ...style?.dimensions, ...mannerOf(manner).dimensions } })

export const hasManner = (style: DrawingStyle | undefined, manner: Manner): boolean =>
  written(mannerOf(style)) === written(mannerOf(manner))

/** Only what differs from the drawings of the app. Without any choice left, there is no style. */
export function tidied(style: DrawingStyle): DrawingStyle | undefined {
  const { lines, texts, font, cut, dimensions: { ends } } = mannerOf(style)
  const { dimensions: { unit = 'm', show = 'all' } = {}, hides = [], people = false, block: { place = 'right', logo, lines: more = [] } = {} } = style
  const dimensions = { ...(ends !== 'tick' && { ends }), ...(unit !== 'm' && { unit }), ...(show !== 'all' && { show }) }
  const block = { ...(place !== 'right' && { place }), ...(logo && { logo }), ...(more.length > 0 && { lines: more }) }
  const next: DrawingStyle = {
    ...(lines !== 1 && { lines }), ...(texts !== 1 && { texts }), ...(font !== 'sans' && { font }),
    ...((cut.look !== 'layers' || cut.colour) && { cut }),
    ...(Object.keys(dimensions).length > 0 && { dimensions }), ...(hides.length > 0 && { hides }), ...(people && { people }), ...(Object.keys(block).length > 0 && { block }),
    ...(style.presentation && { presentation: true }),
  }
  return Object.keys(next).length > 0 ? next : undefined
}

// ---------------------------------------------------------------- the style of the architect

/** One style goes with the architect from project to project. */
const MINE = 'drawing-style'

export type MyStyle = Extract<Mine, { kind: 'style' }>

export const keptStyle = (library: readonly Mine[]): MyStyle | undefined => library.find((one) => one.kind === 'style')

/** A phase, a date or a version to be shown belongs to one project: only the name of the line is kept. */
export function keptFrom({ presentation: _, ...style }: DrawingStyle): MyStyle {
  const { block } = style
  return { id: MINE, name: 'Mon style', kind: 'style', style: block?.lines ? { ...style, block: { ...block, lines: block.lines.map(({ label }) => ({ label, text: '' })) } } : style }
}

/** The kept style, with what this project already says in its title block, and still in the version that it is in. */
export const withKept = (style: DrawingStyle | undefined, kept: DrawingStyle): DrawingStyle =>
  ({ ...kept, ...(style?.block?.lines && { block: { ...kept.block, lines: style.block.lines } }), ...withoutStyle(style) })

/** The drawings of the app, still in the version that they are in. */
export const withoutStyle = (style: DrawingStyle | undefined): DrawingStyle => (style?.presentation ? { presentation: true } : {})

/** Whether the architect chose anything about how the drawings look. */
export const hasStyle = (style: DrawingStyle): boolean => tidied(keptFrom(style).style) !== undefined

export const isKept = (style: DrawingStyle, kept: DrawingStyle | undefined): boolean =>
  kept !== undefined && written(tidied(keptFrom(style).style)) === written(tidied(kept))

/** The same text for the same choices, whatever their order. */
function written(value: unknown): string {
  return JSON.stringify(value, (_, one: unknown) => (one !== null && typeof one === 'object' && !Array.isArray(one) ? Object.fromEntries(Object.entries(one).sort(([a], [b]) => (a < b ? -1 : 1))) : one))
}
