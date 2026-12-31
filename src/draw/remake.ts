import type { Project, Settings } from '../core/types'
import type { Drawing, NotYet } from './types'

type Kind = keyof Settings['scales']

const remakes = new WeakMap<Drawing, (scale: number) => Drawing | NotYet>()

/** Remembers how a drawing is made, so that a sheet that is too small can tell which scale fits. */
export function remakable(drawing: Drawing, project: Project, kind: Kind, make: (project: Project) => Drawing | NotYet): Drawing {
  const { settings } = project
  remakes.set(drawing, (scale) => make({ ...project, settings: { ...settings, scales: { ...settings.scales, [kind]: scale } } }))
  return drawing
}

/** The same drawing at another scale. Its texts and dimensions keep their size on paper. */
export function atScale(drawing: Drawing, scale: number): Drawing | null {
  const other = remakes.get(drawing)?.(scale)
  return other && !('missing' in other) ? other : null
}
