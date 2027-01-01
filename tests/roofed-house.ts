import { emptyProject } from '../src/core'
import type { Command, Point, Project, Value } from '../src/core'
import type { Settings } from '../src/core/types'
import { add, after, given } from './core-sample'
import { settings } from './draw-reading'

/**
 * An invented house of 10.00 × 6.00 m with an attic under a roof at 45°, whose ridge runs along its length. Its walls are 0.20 m thick.
 * The floor of the attic is at 3.00 m and the eaves are at 4.00 m, so the ridge is at 4.00 + 3.00 = 7.00 m.
 * Measured upright, the 0.20 m of the roof are 0.20 × √2 m: its underside is at 3.717 m over the eaves line, and goes up as much as one goes in.
 */
export const UPRIGHT = 0.2 * Math.SQRT2
/** From the eaves line to where the ceiling of the attic is at a height over its floor. */
export const inFrom = (height: number) => height - (1 - UPRIGHT)

export const OUTLINE: Point[] = [[0, 0], [10, 0], [10, 6], [0, 6]]
export const unknown: Value = { status: 'unknown' }
const path = (...points: Point[]) => ({ points })
const at = (level: string, offset?: number) => (offset === undefined ? { level } : { level, offset: given(offset) })

export const pitched = (own: Record<string, unknown> = {}): Command => add('elements', {
  id: 'roof', type: 'roof', storey: 'attic', name: 'Toit', outline: path(...OUTLINE), holes: [], assembly: 'cover', top: at('attic', 1),
  slopes: { 0: given(45), 2: given(45) }, ...own,
})

const walls = (storey: string, base: unknown, tops: readonly unknown[]): Command[] => OUTLINE.map((from, i) => add('elements', {
  id: `${storey}-${i}`, type: 'wall', storey, name: `Mur ${storey} ${i}`, path: path(from, OUTLINE[(i + 1) % 4]!), assembly: 'wall', line: 'right', external: true, base, top: tops[i],
}))

const layer = (name: string, role: string, thickness: number) => ({ name, role, thickness: given(thickness) })

/** The same house with more on it, and with other settings. */
export function roofed(more: Command[] = [pitched()], own: Partial<Settings> = {}): Project {
  const project = after(emptyProject('roofed', 'Maison inventée'), [
    add('levels', { id: 'ground', name: 'RDC', elevation: given(0) }), add('levels', { id: 'attic', name: 'Combles', elevation: given(3) }),
    add('storeys', { id: 'ground', name: 'RDC', order: 0, level: 'ground' }), add('storeys', { id: 'attic', name: 'Combles', order: 1, level: 'attic' }),
    add('assemblies', { id: 'wall', name: 'Mur', layers: [layer('Béton', 'structure', 0.2)] }),
    add('assemblies', { id: 'floor', name: 'Plancher', layers: [layer('Béton', 'structure', 0.2)] }),
    add('assemblies', { id: 'cover', name: 'Toiture', layers: [layer('Tuile', 'finish', 0.05), layer('Charpente', 'structure', 0.15)] }),
    ...['ground', 'attic'].map((storey) => add('elements', { id: `${storey}-floor`, type: 'slab', storey, name: `Plancher ${storey}`, outline: path(...OUTLINE), holes: [], assembly: 'floor', top: at(storey) })),
    ...walls('ground', at('ground'), Array(4).fill(at('attic', -0.2))),
    // The gables go up to the ridge: they end under the roof.
    ...walls('attic', at('attic'), [at('attic', 1), at('attic', 4), at('attic', 1), at('attic', 4)]),
    ...(['ground', 'attic'] as const).map((storey) => add('elements', { id: `${storey}-room`, type: 'room', storey, name: storey === 'attic' ? 'Grenier' : 'Séjour', at: [5, 3], use: 'interior' })),
    ...more,
  ])
  return { ...project, settings: { ...project.settings, ...settings, headroom: given(1.8), ...own } }
}
