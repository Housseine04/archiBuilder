import { apply, emptyProject } from '../src/core'
import type { Accepted, Author, Command, Id, Point, Project, Value } from '../src/core'

/** Test helpers, and an invented building: 10 m by 8 m, one partition, the same plan on every storey. */

export const given = (value: number): Value => ({ status: 'confirmed', value, origin: { kind: 'architect' } })
export const unknown: Value = { status: 'unknown' }
export const measured = (value: number, sheet = 'sheet'): Value => ({
  status: 'proposed', value, certainty: 0.6, origin: { kind: 'measured', sheet, at: [140, 90], precision: 0.02 },
})
export const written = (value: number, sheet = 'sheet'): Value => ({
  status: 'proposed', value, certainty: 0.9, origin: { kind: 'written', sheet, at: [120, 80], text: String(value) },
})

/** Applies commands that must be accepted. */
export function done(project: Project, commands: Command[], author: Author = 'architect'): Accepted {
  const result = apply(project, commands, author)
  if (!result.ok) throw new Error(`Refused at ${result.index}: ${result.reason}`)
  return result
}

export const after = (project: Project, commands: Command[], author: Author = 'architect'): Project =>
  done(project, commands, author).project

/** The reason of a refusal, or "accepted". */
export function refusal(project: Project, commands: Command[], author: Author = 'architect'): string {
  const result = apply(project, commands, author)
  return result.ok ? 'accepted' : result.reason
}

export const add = (to: Extract<Command, { do: 'add' }>['to'], entry: { id: Id } & Record<string, unknown>): Command =>
  ({ do: 'add', to, entry })

export const set = (id: Id, field: Array<string | number>, to: unknown, collection: Extract<Command, { do: 'set' }>['in'] = 'elements'): Command =>
  ({ do: 'set', in: collection, id, field, to })

/** Levels L0, L1… 3.05 m apart, and what the walls are made of. */
export function skeleton(storeys: number): Command[] {
  return [
    add('sheets', { id: 'sheet', name: 'Coupe A', shows: { kind: 'unknown' } }),
    add('globals', { id: 'insulation', name: "Épaisseur de l'isolant", unit: 'm', value: given(0.16) }),
    add('globals', { id: 'partition', name: 'Épaisseur des cloisons', unit: 'm', value: given(0.1) }),
    add('globals', { id: 'under-slab', name: 'Bas des dalles', unit: 'm', value: given(-0.2) }),
    add('globals', { id: 'door-height', name: 'Hauteur des portes intérieures', unit: 'm', value: given(2.1) }),
    ...Array.from({ length: storeys + 1 }, (_, i) =>
      add('levels', { id: `L${i}`, name: i === 0 ? 'RDC' : i === storeys ? 'Toiture' : `R+${i}`, elevation: given(Math.round(i * 305) / 100) })),
    ...Array.from({ length: storeys }, (_, i) =>
      add('storeys', { id: `S${i}`, name: i === 0 ? 'RDC' : `R+${i}`, order: i, level: `L${i}` })),
    add('finishes', { id: 'brick', name: 'Brique claire', pattern: 'brick', colour: '#d8cbb8' }),
    add('assemblies', {
      id: 'facade', name: 'Mur de façade', layers: [
        { name: 'Bloc', role: 'structure', thickness: given(0.19) },
        { name: 'Isolant', role: 'insulation', thickness: { global: 'insulation' } },
        { name: 'Parement', role: 'finish', thickness: given(0.05), material: 'brick' },
      ],
    }),
    add('assemblies', { id: 'light', name: 'Cloison', layers: [{ name: 'Bloc', role: 'structure', thickness: { global: 'partition' } }] }),
    add('assemblies', { id: 'floor', name: 'Plancher', layers: [{ name: 'Béton', role: 'structure', thickness: given(0.2) }] }),
    // Both cut the building in the middle: A looks north, B looks south.
    add('sections', { id: 'A', name: 'AA', from: [0, 4], to: [10, 4] }),
    add('sections', { id: 'B', name: 'BB', from: [10, 4], to: [0, 4] }),
    add('elevations', { id: 'south', name: 'Façade sud', towards: 90 }),
    add('elevations', { id: 'north', name: 'Façade nord', towards: 270 }),
    add('elevations', { id: 'west', name: 'Façade ouest', towards: 0 }),
    add('elevations', { id: 'east', name: 'Façade est', towards: 180 }),
  ]
}

const wall = (id: Id, i: number, from: Point, to: Point, external: boolean): Command =>
  add('elements', {
    id: `${id}${i}`, type: 'wall', storey: `S${i}`, name: `${id} ${i}`, path: { points: [from, to] }, line: 'centre', external,
    assembly: external ? 'facade' : 'light',
    base: { level: `L${i}` }, top: { level: `L${i + 1}`, offset: { global: 'under-slab' } },
  })

export function storey(i: number): Command[] {
  return [
    wall('south', i, [0, 0], [10, 0], true),
    wall('east', i, [10, 0], [10, 8], true),
    wall('north', i, [10, 8], [0, 8], true),
    wall('west', i, [0, 8], [0, 0], true),
    wall('partition', i, [4, 0], [4, 8], false),
    add('elements', {
      id: `window${i}`, type: 'opening', storey: `S${i}`, name: `F${i}`, wall: `south${i}`, kind: 'window',
      position: given(1), width: given(1.5), sill: given(0.9), height: given(1.35),
    }),
    add('elements', {
      id: `door${i}`, type: 'opening', storey: `S${i}`, name: `P${i}`, wall: `partition${i}`, kind: 'door',
      position: given(2), width: given(0.9), sill: given(0), height: { global: 'door-height' },
    }),
    add('elements', {
      id: `slab${i}`, type: 'slab', storey: `S${i}`, outline: { points: [[0, 0], [10, 0], [10, 8], [0, 8]] }, holes: [],
      assembly: 'floor', top: { level: `L${i}` },
    }),
    add('elements', { id: `living${i}`, type: 'room', storey: `S${i}`, name: 'Séjour', at: [7, 4], use: 'interior' }),
    add('elements', { id: `bedroom${i}`, type: 'room', storey: `S${i}`, name: 'Chambre', at: [2, 4], use: 'interior' }),
  ]
}

export function building(storeys = 3): Project {
  const commands = [...skeleton(storeys), ...Array.from({ length: storeys }, (_, i) => storey(i)).flat()]
  return after(emptyProject('sample', "Immeuble d'essai"), commands)
}
