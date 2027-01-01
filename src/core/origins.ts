import { distance, list, metres, quoted } from './french'
import type { Candidate, Id, Origin, Project, WrittenDimension } from './types'
import { find, groupBy } from './values'

/** Where a figure comes from, as in "0,90 m, écrit sur la feuille « Plan »". The same figure found in several places is said once. */
export function originText(project: Project, origins: readonly Origin[]): string {
  const sheetsOf = (kind: 'written' | 'measured') => origins.flatMap((origin) => (origin.kind === kind ? [origin.sheet] : []))
  const on = (ids: Id[]) => {
    const names = [...new Set(ids)].map((id) => quoted(find(project.sheets, id)?.name ?? id))
    return names.length > 1 ? `sur les feuilles ${list(names)}` : `sur la feuille ${names[0]}`
  }
  const [written, measured] = [sheetsOf('written'), sheetsOf('measured')]
  const precision = Math.max(0, ...origins.map((origin) => (origin.kind === 'measured' ? origin.precision : 0)))
  const request = origins.find((origin) => origin.kind === 'request')
  return [
    ...(written.length > 0 ? [`écrit ${on(written)}`] : []),
    ...(measured.length > 0 ? [`mesuré ${on(measured)}${written.length > 0 ? '' : ` à ${distance(precision)} près`}`] : []),
    ...(origins.some(({ kind }) => kind === 'architect') ? ['donné par vous'] : []),
    ...(request ? [`demandé à Claude : ${quoted(request.text)}`] : []),
  ].join(' et ')
}

/** How a figure that was read is shown as an answer. */
export function writtenOn(project: Project, dimensions: readonly WrittenDimension[], value: number): { origin: Origin; label: string } {
  const origins = dimensions.map(({ sheet }): Origin => ({ kind: 'written', sheet }))
  return { origin: origins[0]!, label: `${metres(value)}, ${originText(project, origins)}` }
}

/** Each figure once, with all the places where it was found, the smallest first. */
export const byFigure = (found: readonly Pick<Candidate, 'value' | 'origin'>[]): Array<{ value: number; origins: Origin[] }> =>
  [...groupBy(found, ({ value }) => value)].map(([value, same]) => ({ value, origins: same.map(({ origin }) => origin) })).sort((a, b) => a.value - b.value)
