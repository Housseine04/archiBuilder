import type { Assembly, Height, Id, LayerRole, Param, Project, Value, Wall } from './types'

/** Reads an entry by id. Ids come from outside, so inherited names such as "toString" must not match. */
export function find<T>(record: Record<Id, T>, id: Id): T | undefined {
  return Object.hasOwn(record, id) ? record[id] : undefined
}

/** What the architect says. */
export const given = (value: number): Value => ({ status: 'confirmed', value, origin: { kind: 'architect' } })

export function known(value: Value | undefined): number | undefined {
  return value === undefined || value.status === 'unknown' ? undefined : value.value
}

/** The number behind a value, following a global value. Undefined when it is unknown. */
export function resolve(project: Project, param: Param): number | undefined {
  return known('global' in param ? find(project.globals, param.global)?.value : param)
}

export function heightOf(project: Project, height: Height): number | undefined {
  const elevation = known(find(project.levels, height.level)?.elevation)
  if (elevation === undefined || height.offset === undefined) return elevation
  const offset = resolve(project, height.offset)
  return offset === undefined ? undefined : elevation + offset
}

export function wallHeight(project: Project, wall: Wall): number | undefined {
  const [base, top] = [heightOf(project, wall.base), heightOf(project, wall.top)]
  return base === undefined || top === undefined ? undefined : clean(top - base)
}

export function layersOf(
  project: Project,
  assembly: Assembly | undefined,
): Array<{ role: LayerRole; thickness: number | undefined; material: Id | undefined }> {
  return (assembly?.layers ?? []).map((layer) => ({
    role: layer.role,
    thickness: resolve(project, layer.thickness),
    material: layer.material,
  }))
}

/** Sums of decimal metres leave noise such as 6.000000000000001. */
export function clean(value: number): number {
  return Math.round(value * 1e6) / 1e6
}

/** An area as it is written everywhere. Half a hundredth goes up, whatever noise the calculation left: 41.315 and 41.31499999999999 are both 41.32. */
export const inHundredths = (area: number) => Math.round(clean(area * 100)) / 100

/** Whether two lengths differ by more than a limit. A difference equal to the limit is accepted. */
export function differ(a: number, b: number, limit: number): boolean {
  return Math.abs(a - b) > limit + 1e-6
}

export function byId(a: { id: Id }, b: { id: Id }): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

export function groupBy<K, T>(items: readonly T[], keyOf: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>()
  for (const item of items) {
    const group = groups.get(keyOf(item))
    if (group) group.push(item)
    else groups.set(keyOf(item), [item])
  }
  return groups
}
