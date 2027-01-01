import type { Project, Settings } from '../core/types'
import type { Drawing, NotYet } from './types'

type Kind = keyof Settings['scales']

const remakes = new WeakMap<Drawing, (change: (settings: Settings, kind: Kind) => Partial<Settings>) => Drawing | NotYet>()

/** Remembers how a drawing is made, so that a sheet that is too small can tell what would fit. */
export function remakable(drawing: Drawing, project: Project, kind: Kind, make: (project: Project) => Drawing | NotYet): Drawing {
  const { settings } = project
  remakes.set(drawing, (change) => make({ ...project, settings: { ...settings, ...change(settings, kind) } }))
  return drawing
}

/** The same drawing at another scale. Its texts and dimensions keep their size on paper. */
export const atScale = (drawing: Drawing, scale: number) => made(remakes.get(drawing)?.(({ scales }, kind) => ({ scales: { ...scales, [kind]: scale } })))

/** The same drawing with texts of their usual size. */
export const withUsualTexts = (drawing: Drawing) => made(remakes.get(drawing)?.(usualTexts))
export const usualTexts = ({ style }: Settings): Pick<Settings, 'style'> => ({ style: { ...style, texts: 1 } })

const made = (other: Drawing | NotYet | undefined): Drawing | null => (other && !('missing' in other) ? other : null)
