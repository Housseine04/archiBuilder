import { around } from './around'
import {
  anything, between, bySide, choice, figure, filled, flag, height, identifier, isObject, LIMITS, line, list, number, object, orNull,
  outline, param, pixel, point, positive, printedArea, ref, seen, text, value, variant,
} from './check'
import type { Check, Found } from './check'
import { croquis } from './croquis'
import { fieldName, grouped } from './french'
import { roofParts } from './roof'
import { style } from './style'
import type { Collection, ElementType, GlobalValue, Path, Point } from './types'

const order = number((v) => Number.isInteger(v) && Math.abs(v) <= LIMITS.count, `il faut un nombre entier entre −${LIMITS.count} et ${LIMITS.count}`)
const voids = list(outline, 0, '', LIMITS.holes)

const element = (required: Record<string, Check>, optional: Record<string, Check> = {}): Check =>
  object({ id: identifier, type: anything, storey: ref('storeys'), ...required }, { name: text, seen, ...optional })

const roof: Check = (data, at, found) => {
  const { outline: edge, holes } = (isObject(data) ? data : {}) as { outline?: Path; holes?: Path[] }
  const sides = [edge, ...(Array.isArray(holes) ? holes : [])].reduce((total, path) => total + (path?.points?.length ?? 0), 0)
  return element({
    outline, holes: voids, assembly: ref('assemblies'), top: height, slopes: bySide(sides, param('slope')),
  }, roofParts(sides))(data, at, found)
}

const ELEMENTS: Record<ElementType, Check> = {
  wall: element(
    { path: line, assembly: ref('assemblies'), line: choice('left', 'centre', 'right'), base: height, top: height, external: flag },
    { finish: ref('finishes') },
  ),
  opening: element(
    {
      wall: ref('elements', 'wall'),
      kind: choice('window', 'door', 'glazed', 'void'),
      position: param('distance'),
      width: param('size'),
      sill: param('distance'),
      height: param('size'),
    },
    {
      leaf: object({ hinge: choice('start', 'end'), side: choice('left', 'right') }, { double: flag }),
      panels: figure('count'),
      finish: ref('finishes'),
    },
  ),
  slab: element({ outline, holes: voids, assembly: ref('assemblies'), top: height }),
  roof,
  stair: element(
    { path: line, width: param('size'), risers: param('count'), from: height, to: height, thickness: param('size') },
    { corners: choice('steps', 'landing') },
  ),
  pillar: element({ outline, base: height, top: height }, { finish: ref('finishes') }),
  railing: element(
    { path: line, base: height, height: param('size'), style: choice('bars', 'glass', 'solid') },
    { finish: ref('finishes') },
  ),
  lift: element({ outline, base: height, top: height }),
  footing: element({ outline, top: height, depth: param('size') }),
  room: element(
    { at: point, use: choice('interior', 'terrace') },
    { finishes: object({}, { floor: ref('finishes'), walls: ref('finishes'), ceiling: ref('finishes') }), printedArea },
  ),
  item: element(
    { model: identifier, at: point, rotation: number() },
    { scale: list(positive(LIMITS.enlarged), 3), colour: filled, variant: filled },
  ),
}

const globalValue = (unit: GlobalValue['unit'], rule: 'distance' | 'direction' | 'count') =>
  object({ id: identifier, name: filled, unit: choice(unit), value: value(rule) })

const distinctEnds = (check: Check): Check => (data, at, found) => {
  const problem = check(data, at, found)
  if (problem) return problem
  const { from, to } = data as { from: unknown; to: unknown }
  return String(from) === String(to) ? "le départ et l'arrivée sont identiques" : undefined
}

const exactly = (length: number, item: Check): Check => (data, at, found) =>
  list(item)(data, at, found) ?? ((data as unknown[]).length === length ? undefined : `${fieldName(at)} : il en faut ${length}`)

/** They go around the sheet without crossing. On a picture y goes down, so that clockwise is positive. */
const fourCorners: Check = (data, at, found) => {
  const problem = exactly(4, pixel)(data, at, found)
  if (problem) return problem
  const corners = data as Point[]
  const turns = corners.every((b, i) => {
    const [a, c] = [corners.at(i - 1)!, corners[(i + 1) % 4]!]
    return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) > 0
  })
  return turns ? undefined : 'les quatre coins ne font pas le tour de la feuille'
}

const ENTRIES: Record<Collection, Check> = {
  globals: variant('unit', {
    m: globalValue('m', 'distance'),
    deg: globalValue('deg', 'direction'),
    count: globalValue('count', 'count'),
  }),
  levels: object({ id: identifier, name: filled, elevation: value('distance') }),
  storeys: object({ id: identifier, name: filled, order, level: ref('levels') }),
  assemblies: object({
    id: identifier,
    name: filled,
    layers: list(
      object(
        { name: filled, role: choice('structure', 'insulation', 'cavity', 'finish'), thickness: param('thickness') },
        { material: ref('finishes') },
      ),
      1,
      'il faut au moins une couche',
      LIMITS.layers,
    ),
  }),
  finishes: object({
    id: identifier,
    name: filled,
    pattern: choice('brick', 'concrete', 'render', 'wood', 'metal', 'glass', 'tiles', 'plain'),
    colour: filled,
  }),
  elements: variant('type', ELEMENTS),
  sheets: object({
    id: identifier,
    name: filled,
    shows: variant('kind', {
      plan: object({ kind: anything, storey: ref('storeys') }),
      section: object({ kind: anything, section: ref('sections') }),
      elevation: object({ kind: anything, side: ref('elevations') }),
      unknown: object({ kind: anything }),
    }),
  }, {
    size: exactly(2, positive(LIMITS.pixels)),
    file: object({ id: identifier, name: filled }),
    placed: object({ at: pixel, rotation: number(), metresPerPixel: positive(LIMITS.distance) }),
    source: object({ corners: fourCorners, evened: flag }, { page: number((v) => Number.isInteger(v) && v > 0, 'il faut un numéro de page') }),
  }),
  dimensions: object({
    id: identifier,
    sheet: ref('sheets'),
    value: positive(LIMITS.distance),
    measures: variant('kind', {
      levels: distinctEnds(object({ kind: anything, from: ref('levels'), to: ref('levels') })),
      chain: object({ kind: anything, parts: list(ref('dimensions'), 1, 'il faut au moins une cote', LIMITS.points) }),
      length: object({ kind: anything, label: filled }),
    }),
  }, { at: exactly(2, pixel), seen }),
  sections: distinctEnds(object({ id: identifier, name: filled, from: point, to: point })),
  elevations: object({ id: identifier, name: filled, towards: number() }),
}

/** At a larger scale a whole building no longer fits on a sheet, and its hatches have no end. */
const SCALES = { least: 10, most: 10_000 } as const
const scale: Check = orNull((data, at, found) =>
  positive(SCALES.most)(data, at, found) ?? (Number(data) < SCALES.least ? `${fieldName(at)} : il faut 1:${SCALES.least} ou plus petit` : undefined))
const limit = number((v) => v >= 0, 'il faut une valeur positive')

const SETTINGS = object({
  north: value('direction'),
  location: orNull(
    object(
      {
        latitude: between(-90, 90),
        longitude: between(-180, 180),
      },
      { name: text },
    ),
  ),
  areaRule: orNull(choice('finished-faces', 'structure-faces')),
  sheetFormat: orNull(choice('A4', 'A3', 'A2', 'A1', 'A0')),
  scales: object({ plan: scale, section: scale, elevation: scale }),
  planCut: orNull(figure('size')),
  titleBlock: orNull(object({ project: text, client: text, author: text })),
  tolerance: object({ length: limit, ratio: limit, uncertain: limit, area: limit }),
}, { style, croquis, around, headroom: value('size') })

const field = list(
  (data, at) => (typeof data === 'string' || Number.isInteger(data) ? undefined : `${at.join('.')} : champ non valable`),
  1,
  'il faut indiquer un champ',
)
const collection = choice(...Object.keys(ENTRIES))

const COMMAND = variant('do', {
  add: object({ do: anything, to: collection, entry: anything }),
  set: object({ do: anything, in: collection, id: identifier, field }, { to: anything }),
  remove: object({ do: anything, from: collection, id: identifier }),
  move: object({ do: anything, ids: list(identifier), by: point }),
  'copy-storey': object({ do: anything, from: identifier, to: identifier, ids: (data) => (isObject(data) ? undefined : 'il faut la liste des nouveaux identifiants') }),
  settings: object({ do: anything, field }, { to: anything }),
  rename: object({ do: anything, name: filled }),
  answer: object({ do: anything, question: filled, value: (data, at, found) => (data === 'keep' ? undefined : number()(data, at, found)) }),
  accept: object({ do: anything, values: list(object({ in: collection, id: identifier, field })) }),
  review: object({ do: anything, in: collection, id: identifier, keep: flag }),
})

export interface Inspection extends Found {
  problem: string | undefined
}

function inspect(check: Check, data: unknown): Inspection {
  const found: Found = { refs: [], values: [], claims: [] }
  const problem = check(data, [], found)
  return { problem, ...found }
}

export const commandProblem = (command: unknown) => inspect(COMMAND, command).problem

export const inspectSettings = (settings: unknown) => inspect(SETTINGS, settings)

/** Checks data that may become an entry. */
export const inspectData = (collection: Collection, data: unknown) => inspect(ENTRIES[collection], data)

const inspected = new WeakMap<object, { collection: Collection; result: Inspection }>()

/** The references and values of an entry of a project. Entries are never modified in place, so this is kept. */
export function contentsOf(collection: Collection, entry: object): Inspection {
  const seen = inspected.get(entry)
  if (seen?.collection === collection) return seen.result
  const result = inspectData(collection, entry)
  inspected.set(entry, { collection, result })
  return result
}
