import { apply, emptyProject } from '../project'
import type { Collection, Command, Height, Id, Opening, Param, Path, Point, Project, Slab, Value, Wall } from '../project'
import { villaFurniture } from './villa-furniture'

/**
 * An invented house, used by the tests and as a first project to look at. It copies no real building.
 * External walls follow their inside face, so room areas can be checked from the figures below.
 * Some upper walls stand where no wall carries them, such as the set-back façade: the structure is not calculated.
 */

const given = (value: number): Value => ({ status: 'confirmed', value, origin: { kind: 'architect' } })
const follow = (global: Id): Param => ({ global })
const at = (level: Id, offset?: number | Id): Height =>
  offset === undefined ? { level } : { level, offset: typeof offset === 'number' ? given(offset) : follow(offset) }
const add = (to: Collection, entry: { id: Id } & Record<string, unknown>): Command => ({ do: 'add', to, entry })
const line = (...points: Point[]): Path => ({ points })
const box = (left: number, bottom: number, right: number, top: number): Path =>
  line([left, bottom], [right, bottom], [right, top], [left, top])

// ---------------------------------------------------------------- shared values

const layer = (name: string, role: string, thickness: number | Id, material?: Id) => ({
  name, role, thickness: typeof thickness === 'number' ? given(thickness) : follow(thickness), ...(material && { material }),
})

function shared(): Command[] {
  const global = (id: Id, name: string, value: number) => add('globals', { id, name, unit: 'm', value: given(value) })
  const level = (id: Id, name: string, elevation: number) => add('levels', { id, name, elevation: given(elevation) })
  const finish = (id: Id, name: string, pattern: string, colour: string) => add('finishes', { id, name, pattern, colour })
  const assembly = (id: Id, name: string, ...layers: Array<ReturnType<typeof layer>>) => add('assemblies', { id, name, layers })
  const setting = (field: string[], to: unknown): Command => ({ do: 'settings', field, to })
  return [
    setting(['north'], given(82)),
    setting(['location'], { latitude: 48.8534, longitude: 2.3488, name: 'Paris, parvis de Notre-Dame (exemple)' }),
    setting(['areaRule'], 'finished-faces'),
    setting(['sheetFormat'], 'A2'),
    setting(['scales'], { plan: 50, section: 50, elevation: 100 }),
    setting(['planCut'], 1.2),
    setting(['stairsInRooms'], true),
    setting(['titleBlock'], { project: "Villa d'exemple", client: "Client d'exemple", author: "Architecte d'exemple" }),

    level('ground', 'RDC', 0),
    level('first', 'R+1', 3.2),
    level('second', 'R+2', 6.3),
    level('roof', 'Toiture', 9.4),
    add('storeys', { id: 'ground', name: 'RDC', order: 0, level: 'ground' }),
    add('storeys', { id: 'first', name: 'R+1', order: 1, level: 'first' }),
    add('storeys', { id: 'second', name: 'R+2', order: 2, level: 'second' }),

    global('insulation', "Épaisseur de l'isolant de façade", 0.13),
    global('partition', 'Épaisseur des cloisons', 0.1),
    global('under-floor', 'Dessous des planchers', -0.3),
    global('under-roof', 'Dessous de la toiture', -0.4),
    global('parapet', "Hauteur de l'acrotère", 0.35),
    global('door-height', 'Hauteur des portes', 2.1),
    global('window-sill', "Hauteur d'allège", 0.9),
    global('window-height', 'Hauteur des fenêtres', 1.4),
    global('bay-height', 'Hauteur des baies vitrées', 2.4),
    global('guard', 'Hauteur des garde-corps', 1.1),

    finish('brick-light', 'Brique claire', 'brick', '#d9cbb3'),
    finish('brick-red', 'Brique rouge', 'brick', '#9c4a35'),
    finish('brick-ochre', 'Brique ocre', 'brick', '#c08a4a'),
    finish('brick-anthracite', 'Brique anthracite', 'brick', '#3f4245'),
    finish('concrete-light', 'Béton clair', 'concrete', '#c9c8c3'),
    finish('render-white', 'Enduit blanc cassé', 'render', '#efebe0'),
    finish('oak', 'Parquet chêne', 'wood', '#b98d5c'),
    finish('stone', 'Dalles de pierre', 'tiles', '#b9b4a8'),
    finish('steel', 'Acier noir', 'metal', '#2f3133'),
    finish('glass', 'Verre', 'glass', '#c7dbe0'),
    finish('plaster', 'Plâtre blanc', 'plain', '#f7f5f0'),

    // From inside to outside: 0.015 + 0.175 + 0.13 + 0.03 + 0.10 = 0.45 m.
    assembly('facade', 'Mur de façade',
      layer('Enduit intérieur', 'finish', 0.015, 'plaster'), layer('Bloc porteur', 'structure', 0.175), layer('Isolant', 'insulation', 'insulation'),
      layer("Lame d'air", 'cavity', 0.03), layer('Parement', 'finish', 0.1, 'brick-light')),
    // 0.01 + 0.18 + 0.01 = 0.20 m.
    assembly('bearing', 'Mur porteur intérieur',
      layer('Enduit', 'finish', 0.01, 'plaster'), layer('Béton', 'structure', 0.18), layer('Enduit', 'finish', 0.01, 'plaster')),
    assembly('partition', 'Cloison', layer('Cloison', 'structure', 'partition', 'plaster')),
    assembly('service', 'Cloison technique', layer('Ossature et gaines', 'structure', 0.15, 'plaster')),
    // 0.02 + 0.07 + 0.20 + 0.01 = 0.30 m.
    assembly('floor', 'Plancher',
      layer('Parquet', 'finish', 0.02, 'oak'), layer('Chape', 'finish', 0.07), layer('Béton', 'structure', 0.2), layer('Enduit', 'finish', 0.01, 'plaster')),
    // 0.04 + 0.06 + 0.18 = 0.28 m.
    assembly('terrace', 'Plancher de terrasse',
      layer('Dalles sur plots', 'finish', 0.04, 'stone'), layer('Isolant', 'insulation', 0.06), layer('Béton', 'structure', 0.18)),
    // 0.04 + 0.08 + 0.18 = 0.30 m: as thick as the other floors, so that the walls below it reach it.
    assembly('roof-terrace', 'Plancher de terrasse au-dessus de pièces',
      layer('Dalles sur plots', 'finish', 0.04, 'stone'), layer('Isolant', 'insulation', 0.08), layer('Béton', 'structure', 0.18)),
    // 0.02 + 0.18 + 0.20 = 0.40 m.
    assembly('flat-roof', 'Toiture plate',
      layer('Étanchéité', 'finish', 0.02), layer('Isolant', 'insulation', 0.18), layer('Béton', 'structure', 0.2)),
    assembly('canopy', 'Auvent', layer('Étanchéité', 'finish', 0.02), layer('Béton', 'structure', 0.14, 'concrete-light')),

    add('sections', { id: 'A', name: 'Coupe AA', from: [-2, 9.1], to: [16, 9.1] }),
    add('sections', { id: 'B', name: 'Coupe BB', from: [6.9, -4], to: [6.9, 13] }),
    add('elevations', { id: 'south', name: 'Façade sud', towards: 90 }),
    add('elevations', { id: 'east', name: 'Façade est', towards: 180 }),
    add('elevations', { id: 'north', name: 'Façade nord', towards: 270 }),
    add('elevations', { id: 'west', name: 'Façade ouest', towards: 0 }),

    add('sheets', { id: 'section-sheet', name: 'Coupe AA', shows: { kind: 'section', section: 'A' } }),
    add('sheets', { id: 'south-sheet', name: 'Façade sud', shows: { kind: 'elevation', side: 'south' } }),
    ...[['ground', 'first', 3.2], ['first', 'second', 3.1], ['second', 'roof', 3.1]].map(([from, to, value]) =>
      add('dimensions', { id: `section-${from}`, sheet: 'section-sheet', value, measures: { kind: 'levels', from, to } })),
    add('dimensions', {
      id: 'section-total', sheet: 'section-sheet', value: 9.4, measures: { kind: 'chain', parts: ['section-ground', 'section-first', 'section-second'] },
    }),
    add('dimensions', { id: 'south-ground', sheet: 'south-sheet', value: 3.2, measures: { kind: 'levels', from: 'ground', to: 'first' } }),
  ]
}

// ---------------------------------------------------------------- walls and openings

type OpeningSpec = Pick<Opening, 'kind' | 'position' | 'width' | 'sill' | 'height' | 'leaf' | 'panels' | 'finish'>

const windowAt = (position: number, width: number, own: Partial<OpeningSpec> = {}): OpeningSpec => ({
  kind: 'window', position: given(position), width: given(width), sill: follow('window-sill'), height: follow('window-height'), finish: 'steel', ...own,
})
const bayAt = (position: number, width: number, panels: number): OpeningSpec => ({
  kind: 'glazed', position: given(position), width: given(width), sill: given(0), height: follow('bay-height'), panels, finish: 'steel',
})
const doorAt = (position: number, width: number, hinge: 'start' | 'end', side: 'left' | 'right', own: Partial<OpeningSpec> = {}): OpeningSpec => ({
  kind: 'door', position: given(position), width: given(width), sill: given(0), height: follow('door-height'), leaf: { hinge, side }, ...own,
})
const passageAt = (position: number, width: number): OpeningSpec => ({
  kind: 'void', position: given(position), width: given(width), sill: given(0), height: follow('bay-height'),
})

type WallSpec = [id: Id, name: string, points: Point[], openings?: OpeningSpec[], own?: Partial<Wall>]

const LETTERS = { window: 'F', glazed: 'B', door: 'P', void: 'O' }

interface Storey {
  id: Id
  order: number
  /** Where the inside walls stop, and the façades. */
  under: Height
  top: Height
  finish: Id
  facades: WallSpec[]
  bearing: WallSpec[]
  partitions: WallSpec[]
  rooms: Array<[id: Id, name: string, at: Point, use?: 'terrace']>
}

function storey({ id: storey, order, under, top, finish, facades, bearing, partitions, rooms }: Storey): Command[] {
  const commands: Command[] = []
  const count = { window: 0, glazed: 0, door: 0, void: 0 }
  const build = (specs: WallSpec[], kind: Partial<Wall>) => {
    for (const [id, name, points, openings = [], own] of specs) {
      commands.push(add('elements', { id: `${storey}-${id}`, type: 'wall', storey, name, path: { points }, base: at(storey), ...kind, ...own }))
      openings.forEach((opening, i) => commands.push(add('elements', {
        id: `${storey}-${id}-${i + 1}`, type: 'opening', storey, name: `${LETTERS[opening.kind]}${order}.${++count[opening.kind]}`, wall: `${storey}-${id}`, ...opening,
      })))
    }
  }
  build(facades, { assembly: 'facade', line: 'left', external: true, top, finish })
  build(bearing, { assembly: 'bearing', line: 'centre', external: false, top: under })
  build(partitions, { assembly: 'partition', line: 'centre', external: false, top: under })
  for (const [id, name, at, use = 'interior'] of rooms) {
    commands.push(add('elements', { id: `${storey}-${id}`, type: 'room', storey, name, at, use }))
  }
  return commands
}

const glassDoorAt = (position: number, width: number, hinge: 'start' | 'end', side: 'left' | 'right') =>
  doorAt(position, width, hinge, side, { height: follow('bay-height'), finish: 'glass' })

/** It starts 0.90 m above the middle of the turn of the stair, which is halfway up the storey: 1.60 + 0.90 = 2.50 m. */
const stairWindow = windowAt(5.5, 1.3, { sill: given(2.5), height: given(0.5) })
const liftDoor = doorAt(0.5, 0.9, 'start', 'right', { finish: 'steel' })
const FLOOR = at('first', 'under-floor')

const ground = () => storey({
  id: 'ground', order: 0, under: FLOOR, top: at('first'), finish: 'brick-anthracite',
  facades: [
    ['south', 'Façade sud', [[0, 0], [5.05, 0]], [
      windowAt(0.7, 1.5),
      doorAt(3.55, 1.1, 'start', 'left', { height: given(2.3), finish: 'oak' }),
    ]],
    ['south-loggia', 'Façade sud sous la loggia', [[5.05, 0], [7.95, 0]], [windowAt(0.8, 1.8)], { top: FLOOR, finish: 'brick-ochre' }],
    // One wall that turns at (11, 0), so that the glazing goes around the corner.
    ['corner', "Façade d'angle", [[7.95, 0], [11, 0], [14, 4]], [bayAt(1.25, 4.2, 4)]],
    ['east', 'Façade est', [[14, 4], [14, 9]], [windowAt(0.5, 1.5), windowAt(2.9, 1.6)]],
    ['north-east', 'Pan coupé nord-est', [[14, 9], [12.5, 11]], [windowAt(0.6, 1.2)]],
    ['north', 'Façade nord', [[12.5, 11], [0, 11]], [bayAt(0.5, 1.8, 2), stairWindow, windowAt(9.1, 2.2)]],
    ['west', 'Façade ouest', [[0, 11], [0, 0]], [
      windowAt(1.8, 1.4),
      windowAt(5.4, 0.5, { sill: given(1.6), height: given(0.7) }),
      windowAt(8.3, 1.5),
    ]],
  ],
  bearing: [
    ['core-south', 'Refend sud', [[0, 6.5], [7.7, 6.5]], [doorAt(3.5, 0.9, 'start', 'left'), passageAt(5.2, 2.3)]],
    ['core-west', "Refend ouest de l'escalier", [[5, 6.5], [5, 11]]],
    ['core-middle', "Refend entre l'escalier et l'ascenseur", [[7.7, 6.5], [7.7, 11]]],
    ['core-east', "Refend est de l'ascenseur", [[9.6, 6.5], [9.6, 11]], [doorAt(0.6, 0.9, 'start', 'right')]],
    ['lift', "Mur de l'ascenseur", [[7.7, 8.8], [9.6, 8.8]], [liftDoor]],
    ['dining', 'Refend de la salle à manger', [[9.6, 6.5], [14, 6.5]], [passageAt(1, 2.4)]],
  ],
  partitions: [
    ['hall-west', "Cloison ouest de l'entrée", [[3, 0], [3, 6.5]], [doorAt(2.6, 0.9, 'start', 'left'), doorAt(4.6, 0.8, 'start', 'left')]],
    ['living', 'Cloison du séjour', [[5.5, 0], [5.5, 4.8], [9.6, 4.8], [9.6, 6.5]], [doorAt(2.6, 1.5, 'start', 'right', { leaf: { hinge: 'start', side: 'right', double: true } })]],
    ['office', 'Cloison du bureau', [[0, 4], [3, 4]]],
    ['services', 'Cloison technique des toilettes', [[1.5, 4], [1.5, 6.5]], [doorAt(1.3, 0.8, 'start', 'left')], { assembly: 'service' }],
  ],
  rooms: [
    ['hall', 'Entrée', [4.2, 3]],
    ['living-room', 'Séjour', [11, 2.6]],
    ['dining-room', 'Salle à manger', [11.8, 8.2]],
    ['kitchen', 'Cuisine', [2.4, 8.8]],
    ['office-room', 'Bureau', [1.5, 2]],
    ['cloakroom', 'Vestiaire', [2.25, 5]],
    ['toilet', 'WC', [0.75, 5.2]],
    ['stairwell', "Cage d'escalier", [6.35, 8.6]],
  ],
})

const first = () => storey({
  id: 'first', order: 1, under: at('second', 'under-floor'), top: at('second'), finish: 'brick-light',
  facades: [
    // The façade runs 0.10 m past the inside of the loggia on each side.
    ['south', 'Façade sud', [[0, 0], [5.05, 0]], [windowAt(1.2, 1.8)]],
    ['loggia-west', 'Loggia, côté ouest', [[4.5, 0], [4.5, 2.2]], [], { top: at('second', 'under-floor'), finish: 'brick-red' }],
    ['loggia-north', 'Loggia, fond', [[4.5, 2.2], [8.5, 2.2]], [bayAt(0.6, 1.6, 2), glassDoorAt(2.5, 0.9, 'end', 'left')], { top: at('second', 'under-floor'), finish: 'brick-red' }],
    ['loggia-east', 'Loggia, côté est', [[8.5, 2.2], [8.5, 0]], [], { top: at('second', 'under-floor'), finish: 'brick-red' }],
    ['corner', "Façade d'angle", [[7.95, 0], [11, 0], [14, 4]], [bayAt(1.75, 2.9, 3), windowAt(6.5, 1.1)]],
    ['east', 'Façade est', [[14, 4], [14, 9]], [windowAt(0.5, 1.5), windowAt(2.9, 1.6)]],
    ['north-east', 'Pan coupé nord-est', [[14, 9], [12.5, 11]], [windowAt(0.6, 1.2)]],
    ['north', 'Façade nord', [[12.5, 11], [0, 11]], [windowAt(0.7, 1.4), stairWindow, windowAt(9.3, 1.8)]],
    ['west', 'Façade ouest', [[0, 11], [0, 0]], [windowAt(1.8, 1.4), windowAt(5.1, 0.8, { sill: given(1.3), height: given(1) }), windowAt(7.6, 1.6)]],
  ],
  bearing: [
    ['core-south', 'Refend sud', [[0, 6.5], [7.7, 6.5]], [doorAt(3.5, 0.9, 'start', 'left'), passageAt(5.2, 2.3)]],
    ['core-west', "Refend ouest de l'escalier", [[5, 6.5], [5, 11]]],
    ['core-middle', "Refend entre l'escalier et l'ascenseur", [[7.7, 6.5], [7.7, 11]]],
    ['core-east', "Refend est de l'ascenseur", [[9.6, 6.5], [9.6, 11]], [doorAt(0.6, 0.9, 'start', 'right')]],
    ['lift', "Mur de l'ascenseur", [[7.7, 8.8], [9.6, 8.8]], [liftDoor]],
    ['suite', 'Refend de la chambre parentale', [[9.6, 6.5], [14, 6.5]]],
  ],
  partitions: [
    ['bedroom-1-north', 'Cloison nord de la chambre 1', [[0, 4.8], [4.5, 4.8]], [doorAt(3.3, 0.8, 'start', 'right')]],
    ['bedroom-1-east', 'Cloison est de la chambre 1', [[4.5, 2.2], [4.5, 4.8]], [], { line: 'left' }],
    ['bedroom-2-west', 'Cloison ouest de la chambre 2', [[8.5, 2.2], [8.5, 4.8]], [], { line: 'right' }],
    ['bedroom-2-north', 'Cloison nord de la chambre 2', [[8.5, 4.8], [9.6, 4.8]], [doorAt(0.15, 0.8, 'start', 'right')]],
    // Square to the slanted façade, 3 m from its corner. Its length is 4 m.
    ['slanted', 'Cloison oblique', [[9.6, 4.8], [12.8, 2.4]]],
    ['bedroom-3-west', 'Cloison ouest de la chambre 3', [[9.6, 4.8], [9.6, 6.5]], [doorAt(0.45, 0.8, 'start', 'right')]],
    ['bathroom-east', 'Cloison de la salle de bains', [[3, 4.8], [3, 6.5]], [doorAt(0.4, 0.8, 'start', 'left')]],
  ],
  rooms: [
    ['landing', 'Palier', [6.5, 5.6]],
    ['bedroom-1', 'Chambre 1', [2.2, 2.5]],
    ['bedroom-2', 'Chambre 2', [10, 2.2]],
    ['bedroom-3', 'Chambre 3', [12.2, 4.8]],
    ['bedroom-4', 'Chambre 4', [2.4, 8.8]],
    ['suite-room', 'Chambre parentale', [11.8, 8.4]],
    ['bathroom', 'Salle de bains', [1.5, 5.6]],
    ['stairwell', "Cage d'escalier", [6.35, 8.6]],
    ['loggia', 'Loggia', [6.5, 0.7], 'terrace'],
  ],
})

const second = () => storey({
  id: 'second', order: 2, under: at('roof', 'under-roof'), top: at('roof', 'parapet'), finish: 'render-white',
  facades: [
    ['south', 'Façade sud en retrait', [[0, 4.6], [14, 4.6]], [bayAt(0.8, 3.4, 4), glassDoorAt(5.5, 0.9, 'end', 'left'), bayAt(6.8, 2.4, 3), bayAt(10.4, 2.6, 3)]],
    ['east', 'Façade est', [[14, 4.6], [14, 9]], [windowAt(1.2, 1.6)]],
    ['north-east', 'Pan coupé nord-est', [[14, 9], [12.5, 11]], [windowAt(0.8, 0.9, { sill: given(1.3), height: given(1) })]],
    ['north', 'Façade nord', [[12.5, 11], [0, 11]], [windowAt(5.5, 1.3), windowAt(8.6, 2.6)]],
    ['west', 'Façade ouest', [[0, 11], [0, 4.6]], [windowAt(0.8, 1.4), windowAt(4.2, 1.6)]],
    ['parapet', 'Acrotère de la terrasse', [[0, 4.6], [0, 0], [11, 0], [14, 4], [14, 4.6]], [], { top: at('second', 'parapet'), finish: 'concrete-light' }],
  ],
  bearing: [
    ['core-west', "Refend ouest de l'escalier", [[5, 4.6], [5, 11]], [doorAt(0.8, 0.9, 'start', 'left')]],
    ['core-south', 'Refend sud', [[5, 6.5], [7.7, 6.5]], [passageAt(0.2, 2.3)]],
    ['core-middle', "Refend entre l'escalier et l'ascenseur", [[7.7, 6.5], [7.7, 11]]],
    ['core-east', "Refend est de l'ascenseur", [[9.6, 4.6], [9.6, 11]], [doorAt(0.6, 0.9, 'start', 'right')]],
    ['lift', "Mur de l'ascenseur", [[7.7, 8.8], [9.6, 8.8]], [liftDoor]],
  ],
  partitions: [
    ['studio', "Cloison de l'atelier", [[0, 8], [5, 8]], [doorAt(3.6, 0.9, 'start', 'left')]],
    ['bathroom-south', 'Cloison de la salle de bains', [[9.6, 8], [14, 8]], [doorAt(0.8, 0.8, 'start', 'left')]],
  ],
  rooms: [
    ['lounge', 'Salon', [2.4, 6]],
    ['studio-room', 'Atelier', [2.4, 9.6]],
    ['landing', 'Palier', [7.2, 5.6]],
    ['stairwell', "Cage d'escalier", [6.35, 8.6]],
    ['bedroom', 'Chambre', [11.8, 6]],
    ['bathroom', 'Salle de bains', [11.4, 9.4]],
    ['terrace', 'Terrasse', [6, 1.8], 'terrace'],
  ],
})

// ---------------------------------------------------------------- floors, stairs and the rest

const STAIR_HOLE = box(5.1, 8.67, 7.6, 11)
const LIFT_SHAFT = box(7.85, 8.95, 9.45, 10.85)

function structure(): Command[] {
  const slab = (storey: Id, id: Id, name: string, assembly: Id, top: Height, outline: Path, holes: Path[] = []) =>
    add('elements', { id: `${storey}-${id}`, type: 'slab', storey, name, assembly, top, outline, holes } satisfies Slab & Record<string, unknown>)
  // 1.73 + 1.30 + 1.73 = 4.76 m, so 17 goings of 0.28 m. 3.20 m / 18 = 0.178 m a riser, and 3.10 m / 18 = 0.172 m.
  const stair = (from: Id, to: Id, name: string) => add('elements', {
    id: `${from}-stair`, type: 'stair', storey: from, name, path: line([5.7, 8.67], [5.7, 10.4], [7, 10.4], [7, 8.67]),
    width: given(1.2), risers: given(18), from: at(from), to: at(to), thickness: given(0.15),
  })
  const pillar = (id: Id, name: string, left: number) => add('elements', {
    id, type: 'pillar', storey: 'ground', name, outline: box(left, -2.3, left + 0.25, -2.05), base: at('ground', -0.02), top: at('ground', 2.6), finish: 'concrete-light',
  })
  const footing = (id: Id, name: string, outline: Path) => add('elements', {
    id, type: 'footing', storey: 'ground', name, outline, top: at('ground', 'under-floor'), depth: given(0.35),
  })
  return [
    // The ground slab carries the façades: it reaches their outside face, 0.45 m from the inside one.
    slab('ground', 'floor', 'Dalle du RDC', 'floor', at('ground'), line([-0.45, -0.45], [11.225, -0.45], [14.45, 3.85], [14.45, 9.15], [12.725, 11.45], [-0.45, 11.45])),
    slab('ground', 'porch', 'Perron', 'terrace', at('ground', -0.02), box(2.9, -2.4, 5.3, -0.45)),
    slab('first', 'floor', 'Plancher du R+1', 'floor', at('first'),
      line([0, 0], [4.95, 0], [4.95, 1.75], [8.05, 1.75], [8.05, 0], [11, 0], [14, 4], [14, 9], [12.5, 11], [0, 11]), [STAIR_HOLE, LIFT_SHAFT]),
    slab('first', 'loggia-floor', 'Sol de la loggia', 'terrace', at('first', -0.02),
      line([5.05, -0.45], [7.95, -0.45], [7.95, 0], [8.05, 0], [8.05, 1.75], [4.95, 1.75], [4.95, 0], [5.05, 0])),
    slab('second', 'floor', 'Plancher du R+2', 'floor', at('second'),
      line([0, 4.15], [14, 4.15], [14, 9], [12.5, 11], [0, 11]), [STAIR_HOLE, LIFT_SHAFT]),
    // It reaches the outside face above the loggia, where it carries the parapet.
    slab('second', 'terrace-floor', 'Sol de la terrasse', 'roof-terrace', at('second'),
      line([0, 0], [5.05, 0], [5.05, -0.45], [7.95, -0.45], [7.95, 0], [11, 0], [14, 4], [14, 4.15], [0, 4.15])),
    add('elements', {
      id: 'roof', type: 'roof', storey: 'second', name: 'Toiture', assembly: 'flat-roof', top: at('roof'), slopes: {}, holes: [],
      outline: line([0, 4.6], [14, 4.6], [14, 9], [12.5, 11], [0, 11]),
    }),
    add('elements', {
      id: 'canopy', type: 'roof', storey: 'ground', name: "Auvent de l'entrée", assembly: 'canopy', top: at('ground', 2.76), slopes: {}, holes: [],
      outline: box(2.9, -2.4, 5.3, -0.45),
    }),
    pillar('pillar-west', "Poteau ouest de l'auvent", 3),
    pillar('pillar-east', "Poteau est de l'auvent", 4.95),
    footing('raft', 'Radier', line([-0.6, -0.6], [11.3, -0.6], [14.6, 3.8], [14.6, 9.2], [12.8, 11.6], [-0.6, 11.6])),
    footing('footing-west', "Semelle ouest de l'auvent", box(2.8, -2.5, 3.45, -1.85)),
    footing('footing-east', "Semelle est de l'auvent", box(4.75, -2.5, 5.4, -1.85)),
    stair('ground', 'first', 'Escalier du RDC au R+1'),
    stair('first', 'second', 'Escalier du R+1 au R+2'),
    add('elements', { id: 'lift', type: 'lift', storey: 'ground', name: 'Ascenseur', outline: LIFT_SHAFT, base: at('ground'), top: at('roof', 'under-roof') }),
    add('elements', {
      id: 'loggia-railing', type: 'railing', storey: 'first', name: 'Garde-corps de la loggia', path: line([5.05, -0.35], [7.95, -0.35]),
      base: at('first', -0.02), height: follow('guard'), style: 'glass', finish: 'glass',
    }),
    // On the last storey, the half of the stair opening where nobody arrives.
    add('elements', {
      id: 'stairwell-railing', type: 'railing', storey: 'second', name: "Garde-corps de l'escalier", path: line([5.1, 8.62], [6.4, 8.62]),
      base: at('second'), height: follow('guard'), style: 'bars', finish: 'steel',
    }),
    // On the middle of the parapet: 0.35 + 0.75 = 1.10 m high.
    add('elements', {
      id: 'terrace-railing', type: 'railing', storey: 'second', name: 'Garde-corps de la terrasse', path: line([-0.225, 4.15], [-0.225, -0.225], [11.1125, -0.225], [14.225, 3.925], [14.225, 4.15]),
      base: at('second', 'parapet'), height: given(0.75), style: 'bars', finish: 'steel',
    }),
  ]
}

function accepted(project: Project, commands: Command[]): Project {
  const result = apply(project, commands, 'architect')
  if (!result.ok) throw new Error(`${result.reason} ${JSON.stringify(commands[result.index])}`)
  return result.project
}

export function sampleVilla(): Project {
  const commands = [...shared(), ...ground(), ...first(), ...second(), ...structure(), ...villaFurniture()]
  return accepted(emptyProject('villa', "Villa d'exemple"), commands)
}

/** The same house with an unknown storey height, an unknown wall thickness and two written heights that disagree. */
export function incompleteVilla(): Project {
  const unknown: Value = { status: 'unknown' }
  return accepted(sampleVilla(), [
    { do: 'rename', name: 'Villa à compléter' },
    { do: 'settings', field: ['titleBlock', 'project'], to: 'Villa à compléter' },
    { do: 'set', in: 'levels', id: 'roof', field: ['elevation'], to: unknown },
    { do: 'set', in: 'assemblies', id: 'service', field: ['layers', 0, 'thickness'], to: unknown },
    { do: 'set', in: 'dimensions', id: 'south-ground', field: ['value'], to: 3.35 },
  ])
}
