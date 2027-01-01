import { choice, filled, flag, list, number, object, text } from './check'
import type { Check } from './check'
import { fieldName } from './french'

/** What a sheet can still show. Display limits: they say nothing about the building. */
export const STYLE_LIMITS = { lines: [0.25, 4], texts: [0.5, 2], blockLines: 12, logo: 300_000 } as const

const factor = ([least, most]: readonly [number, number]): Check =>
  number((v) => v >= least && v <= most, `il faut un nombre entre ${[least, most].map((v) => String(v).replace('.', ',')).join(' et ')}`)

const matches = (pattern: RegExp, needs: string): Check => (data, at) =>
  typeof data === 'string' && pattern.test(data) ? undefined : `${fieldName(at)} : ${needs}`

/** A PNG begins with the same letters whatever it shows. Other kinds of pictures cannot be written in a PDF. */
const PNG = /^data:image\/png;base64,iVBORw0KGgo[A-Za-z\d+/]+={0,2}$/

const logo: Check = (data, at, found) =>
  typeof data === 'string' && data.length > STYLE_LIMITS.logo
    ? `${fieldName(at)} : l'image est trop lourde, il faut moins de ${STYLE_LIMITS.logo / 1000} Ko`
    : matches(PNG, 'il faut une image PNG')(data, at, found)

const blockLines: Check = (data, at, found) =>
  Array.isArray(data) && data.length > STYLE_LIMITS.blockLines
    ? `${fieldName(at)} : il faut au plus ${STYLE_LIMITS.blockLines} lignes`
    : list(object({ label: filled, text }))(data, at, found)

/** How the drawings look. */
export const style: Check = object({}, {
  lines: factor(STYLE_LIMITS.lines),
  texts: factor(STYLE_LIMITS.texts),
  font: choice('sans', 'serif', 'narrow', 'hand'),
  cut: object({ look: choice('layers', 'solid', 'empty') }, { colour: matches(/^#[\da-f]{6}$/i, 'il faut une couleur comme #3d3d3d') }),
  dimensions: object({}, { ends: choice('tick', 'arrow', 'dot'), unit: choice('cm', 'm'), show: choice('all', 'outside', 'none') }),
  hides: list(choice('furniture', 'areas', 'room-names', 'levels', 'finishes', 'doors', 'north', 'scale-bar', 'section-marks')),
  presentation: flag,
  block: object({}, { place: choice('corner', 'bottom', 'right'), logo, lines: blockLines }),
})
