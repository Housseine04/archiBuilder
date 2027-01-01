import type { Bound, Command, Id, Project, Value } from '../src/core'
import { add, after, building, given, set } from './core-sample'

/** An invented building, read on sheets that do not agree, and a list of everything that does not go together in it. */

const seenOn = (sheet: Id) => ({ kind: 'written' as const, sheet, at: [100, 80] as const })
const measuredOn = (sheet: Id) => ({ kind: 'measured' as const, sheet, at: [100, 80] as const, precision: 0.02 })

/** Two figures, and none of them is held for true. */
export const between = (a: number, b: number, [first, second] = ['plan', 'section']): Value => ({
  status: 'unknown', candidates: [{ value: a, origin: seenOn(first!), certainty: 0.6 }, { value: b, origin: seenOn(second!), certainty: 0.6 }],
})
/** Shown in the model, next to another figure. */
export const shown = (a: number, b: number): Value => ({
  status: 'proposed', value: a, origin: seenOn('plan'), certainty: 0.8, candidates: [{ value: b, origin: seenOn('section'), certainty: 0.7 }],
})
export const roughly = (a: number, b: number): Value => ({
  status: 'proposed', value: a, origin: measuredOn('plan'), certainty: 0.5, candidates: [{ value: b, origin: seenOn('section'), certainty: 0.9 }],
})

export const level = (id: Id): Bound => ({ kind: 'level', level: id })
export const face = (wall: Id, side: 'left' | 'right' | 'path', end?: 'start' | 'end'): Bound => ({ kind: 'wall', wall, face: side, ...(end && { end }) })
export const edge = (opening: Id, where: 'start' | 'end' | 'sill' | 'head'): Bound => ({ kind: 'opening', opening, edge: where })
export const point = (element: Id, index: number): Bound => ({ kind: 'point', element, point: index })
export const top = (element: Id): Bound => ({ kind: 'top', element })
export const bottom = (element: Id): Bound => ({ kind: 'bottom', element })

export const height = (id: Id, value: number, from: Id, to: Id, sheet = 'section'): Command =>
  add('dimensions', { id, sheet, value, measures: { kind: 'levels', from, to } })
export const length = (id: Id, value: number, from?: Bound, to?: Bound, sheet = 'plan', along?: number): Command =>
  add('dimensions', { id, sheet, value, measures: { kind: 'length', label: id, ...(from && to && { between: { from, to, ...(along !== undefined && { along }) } }) } })
export const chain = (id: Id, value: number, parts: Id[], sheet = 'plan'): Command => add('dimensions', { id, sheet, value, measures: { kind: 'chain', parts } })

const wall = (id: Id, name: string, storey: string, from: readonly [number, number], to: readonly [number, number], assembly = 'light') => add('elements', {
  id, type: 'wall', storey, name, path: { points: [from, to] }, line: 'centre', external: false, assembly, base: { level: 'yard' }, top: { level: 'yard', offset: given(2) },
})
const square = (left: number, low: number, size: number) => ({ points: [[left, low], [left + size, low], [left + size, low + size], [left, low + size]] })

/** The sample building with two more sheets, a garden, and levels above its roof. Nothing in it is contradictory. */
export function calm(): Project {
  return after(building(3), [
    add('sheets', { id: 'plan', name: 'Plan RDC', shows: { kind: 'plan', storey: 'S0' } }),
    add('sheets', { id: 'section', name: 'Coupe BB', shows: { kind: 'unknown' } }),
    add('levels', { id: 'cellar', name: 'Cave', elevation: given(-2.5) }),
    add('levels', { id: 'yard', name: 'Cour', elevation: given(-0.45) }),
    add('levels', { id: 'mast0', name: 'Pied du mât', elevation: given(10) }),
    add('levels', { id: 'mast1', name: 'Milieu du mât', elevation: given(12) }),
    add('levels', { id: 'mast2', name: 'Haut du mât', elevation: given(14.5) }),
    add('globals', { id: 'panel', name: 'Épaisseur des panneaux', unit: 'm', value: given(0.08) }),
    add('assemblies', { id: 'paving', name: 'Pavement', layers: [{ name: 'Dalles', role: 'finish', thickness: given(0.05) }, { name: 'Lit de sable', role: 'structure', thickness: given(0.1) }] }),
    add('assemblies', { id: 'panels', name: 'Panneaux', layers: [{ name: 'Panneau', role: 'structure', thickness: { global: 'panel' } }] }),
    add('elements', {
      id: 'stair', type: 'stair', storey: 'S0', name: 'E1', path: { points: [[5, 1], [9, 1]] }, width: given(1), risers: given(17),
      from: { level: 'L0' }, to: { level: 'L1' }, thickness: given(0.15),
    }),
    add('elements', { id: 'rail', type: 'railing', storey: 'S1', name: 'GC1', path: { points: [[5, 3], [9, 3]] }, base: { level: 'L1' }, height: given(1), style: 'bars' }),
    add('elements', { id: 'footing', type: 'footing', storey: 'S0', name: 'SF1', outline: { points: [[-0.4, -0.4], [10.4, -0.4], [10.4, 0.4], [-0.4, 0.4]] }, top: { level: 'yard' }, depth: given(0.6) }),
    add('elements', { id: 'post', type: 'pillar', storey: 'S0', name: 'PO1', outline: square(6, 6, 0.3), base: { level: 'L0' }, top: { level: 'L1', offset: given(-0.2) } }),
    add('elements', { id: 'lamp', type: 'pillar', storey: 'S0', name: 'PO2', outline: square(20, 20, 0.2), base: { level: 'yard' }, top: { level: 'yard', offset: given(3) } }),
    add('elements', { id: 'terrace', type: 'slab', storey: 'S0', name: 'Terrasse', outline: { points: [[11, 0], [14, 0], [14, 4], [11, 4]] }, holes: [], assembly: 'paving', top: { level: 'yard' } }),
    { do: 'add', to: 'elements', entry: { ...entryOf(wall('low', 'Muret', 'S0', [14, 0], [16, 0])), cap: { thickness: given(0.04) } } },
    wall('kiosk', 'Kiosque', 'S0', [20, 10], [24, 10]),
    add('elements', { id: 'hatch', type: 'opening', storey: 'S0', name: 'Guichet', wall: 'kiosk', kind: 'void', position: given(1), width: given(2), sill: given(0.8), height: given(1) }),
    wall('screen', 'Paravent', 'S0', [20, 14], [24, 14], 'panels'),
    ...[['a', 'S1'], ['b', 'S2']].flatMap(([id, storey]) => [20, 23, 27].map((x, i) => wall(`${id}${i}`, `${id!.toUpperCase()}${i + 1}`, storey!, [x, 0], [x, 2]))),
  ])
}

const entryOf = (command: Command) => (command as Extract<Command, { do: 'add' }>).entry

interface Dispute {
  commands: Command[]
  /** What the architect reads. */
  asks: string
}

/** Everything that does not go together in this building. No dispute touches what another one is about. */
export const disputes: Record<string, Dispute> = {
  doorWidth: {
    commands: [set('door0', ['width'], shown(0.9, 0.83))],
    asks: 'On trouve deux valeurs pour la largeur de la porte « P0 » : 0,83 m et 0,90 m (écart de 0,07 m). En attendant, la maquette montre 0,90 m. Laquelle retenir ?',
  },
  sill: {
    commands: [set('window0', ['sill'], between(0.9, 1))],
    asks: "On trouve deux valeurs pour la hauteur d'allège de la fenêtre « F0 » : 0,90 m et 1,00 m (écart de 0,10 m). Laquelle retenir ?",
  },
  similarWindows: {
    commands: [set('window1', ['height'], shown(1.35, 1.45)), set('window2', ['height'], shown(1.35, 1.45))],
    asks: 'On trouve deux valeurs pour la hauteur des 2 fenêtres extérieures (« R+1 » et « R+2 ») : 1,35 m et 1,45 m (écart de 0,10 m). En attendant, la maquette montre 1,35 m. Laquelle retenir ?',
  },
  risers: {
    commands: [set('stair', ['risers'], between(17, 18))],
    asks: "On trouve deux valeurs pour le nombre de contremarches de l'escalier « E1 » : 17 et 18 (écart de 1). Laquelle retenir ?",
  },
  stairWidth: {
    commands: [set('stair', ['width'], shown(1, 1.2))],
    asks: "On trouve deux valeurs pour la largeur de l'escalier « E1 » : 1,00 m et 1,20 m (écart de 0,20 m). En attendant, la maquette montre 1,00 m. Laquelle retenir ?",
  },
  jamb: {
    commands: [set('window0', ['jambs'], { start: shown(60, 45) })],
    asks: "On trouve deux valeurs pour l'angle du premier tableau de la fenêtre « F0 » : 45° et 60° (écart de 15°). En attendant, la maquette montre 60°. Laquelle retenir ?",
  },
  sharedValue: {
    commands: [set('insulation', ['value'], shown(0.16, 0.2), 'globals')],
    asks: "On trouve deux valeurs pour « Épaisseur de l'isolant » : 0,16 m et 0,20 m (écart de 0,04 m). En attendant, la maquette montre 0,16 m. Laquelle retenir ?",
  },
  layer: {
    commands: [set('floor', ['layers', 0, 'thickness'], shown(0.2, 0.18), 'assemblies')],
    asks: "On trouve deux valeurs pour l'épaisseur de la couche « Béton » dans la composition « Plancher » : 0,18 m et 0,20 m (écart de 0,02 m). En attendant, la maquette montre 0,20 m. Laquelle retenir ?",
  },
  level: {
    commands: [set('cellar', ['elevation'], shown(-2.5, -2.6), 'levels'), height('deep', 2.6, 'cellar', 'L0')],
    asks: 'On trouve deux valeurs pour la hauteur du niveau « Cave » : −2,60 m et −2,50 m (écart de 0,10 m). En attendant, la maquette montre −2,50 m. Laquelle retenir ?',
  },
  offset: {
    commands: [set('low', ['top'], { level: 'yard', offset: shown(2, 2.2) })],
    asks: 'On trouve deux valeurs pour le décalage entre le niveau « Cour » et le haut du mur « Muret » : 2,00 m et 2,20 m (écart de 0,20 m). En attendant, la maquette montre 2,00 m. Laquelle retenir ?',
  },
  cap: {
    commands: [set('low', ['cap', 'thickness'], between(0.04, 0.06))],
    asks: "On trouve deux valeurs pour l'épaisseur de la couvertine du mur « Muret » : 0,04 m et 0,06 m (écart de 0,02 m). Laquelle retenir ?",
  },
  doorPlace: {
    commands: [set('door1', ['position'], roughly(2, 2.3))],
    asks: 'Pour la distance entre le début du mur et la porte « P1 », le chiffre lu est 2,30 m, mais le dessin mesure 2,00 m (écart de 0,30 m). En attendant, la maquette montre 2,00 m. Le plan fait foi : le chiffre a-t-il été bien lu ?',
  },
  ground: {
    commands: [{ do: 'settings', field: ['groundLevel'], to: between(-0.15, -0.3) }],
    asks: 'On trouve deux valeurs pour la hauteur du sol extérieur : −0,30 m et −0,15 m (écart de 0,15 m). Laquelle retenir ?',
  },
  landMark: {
    commands: [{ do: 'settings', field: ['ground'], to: { outline: square(-20, -20, 60), digs: [], marks: [{ id: 'gate', kind: 'point', name: 'Portail', at: [-10, 0], height: { above: 'zero', value: between(0.1, 0.25) } }] } }],
    asks: 'On trouve deux valeurs pour la hauteur du point « Portail » : 0,10 m et 0,25 m (écart de 0,15 m). Laquelle retenir ?',
  },
  twoHeights: {
    commands: [height('h1', 3.05, 'L0', 'L1'), height('h2', 3.12, 'L0', 'L1', 'sheet')],
    asks: 'La hauteur entre « RDC » et « R+1 » est écrite avec des valeurs différentes : 3,05 m et 3,12 m (écart de 0,07 m). Les niveaux donnent 3,05 m. Quelle hauteur retenir ?',
  },
  oneHeight: {
    commands: [height('h3', 3.2, 'L2', 'L3')],
    asks: 'La hauteur écrite entre « R+2 » et « Toiture » est de 3,20 m, mais les niveaux donnent 3,05 m (écart de 0,15 m). Quelle hauteur retenir ?',
  },
  heightChain: {
    commands: [height('m1', 2, 'mast0', 'mast1'), height('m2', 2.5, 'mast1', 'mast2'), chain('mast', 4.7, ['m1', 'm2'], 'section')],
    asks: 'Sur la feuille « Coupe BB », la cote totale est de 4,70 m, mais ses parties font 4,50 m (2,00 m + 2,50 m), soit un écart de 0,20 m. Quelle valeur retenir ?',
  },
  roomWidth: {
    commands: [length('r1', 4.05, face('west0', 'path'), face('partition0', 'left'))],
    asks: 'La distance écrite entre le mur « west 0 » et le mur « partition 0 » est de 4,05 m, mais la maquette donne 3,95 m (écart de 0,10 m). Quelle distance retenir ?',
  },
  twoRoomWidths: {
    commands: [length('r2', 3.95, face('west1', 'path'), face('partition1', 'left')), length('r3', 4.15, face('west1', 'path'), face('partition1', 'left'), 'section')],
    asks: 'La distance entre le mur « west 1 » et le mur « partition 1 » est écrite avec des valeurs différentes : 3,95 m et 4,15 m (écart de 0,20 m). La maquette donne 3,95 m. Quelle distance retenir ?',
  },
  planChain: {
    commands: [
    length('c1', 3.95, face('west2', 'path'), face('partition2', 'left')), length('c2', 0.1, face('partition2', 'left'), face('partition2', 'right')),
    length('c3', 5.95, face('partition2', 'right'), face('east2', 'path')), chain('c', 10.2, ['c1', 'c2', 'c3']),
  ],
    asks: 'Sur la feuille « Plan RDC », la cote totale est de 10,20 m, mais ses parties font 10,00 m (3,95 m + 0,10 m + 5,95 m), soit un écart de 0,20 m. Quelle valeur retenir ?',
  },
  twoInARow: {
    commands: [length('a01', 3.3, face('a0', 'path'), face('a1', 'path')), length('a12', 3.7, face('a1', 'path'), face('a2', 'path')), chain('a', 7, ['a01', 'a12'])],
    asks: 'Sur la feuille « Plan RDC », des cotes qui se suivent ne correspondent pas à la maquette : 3,30 m sur la feuille et 3,00 m dans la maquette ; 3,70 m sur la feuille et 4,00 m dans la maquette. Faut-il suivre les cotes ?',
  },
  oneInARow: {
    commands: [length('b01', 3.2, face('b0', 'path'), face('b1', 'path')), length('b12', 4, face('b1', 'path'), face('b2', 'path')), chain('b', 7.2, ['b01', 'b12'])],
    asks: 'La distance écrite entre le mur « B1 » et le mur « B2 » est de 3,20 m, mais la maquette donne 3,00 m (écart de 0,20 m). Quelle distance retenir ?',
  },
  windowWidth: {
    commands: [length('w', 1.6, edge('window1', 'start'), edge('window1', 'end'))],
    asks: 'La largeur écrite de la fenêtre « F1 » est de 1,60 m, mais la maquette donne 1,50 m (écart de 0,10 m). Quelle largeur retenir ?',
  },
  doorDistance: {
    commands: [length('d', 2.2, face('south2', 'path'), edge('door2', 'start'))],
    asks: 'La distance écrite entre le mur « south 2 » et la porte « P2 » est de 2,20 m, mais la maquette donne 2,00 m (écart de 0,20 m). Quelle distance retenir ?',
  },
  sillAboveLevel: {
    commands: [length('s', 1, level('L2'), edge('window2', 'sill'), 'section')],
    asks: 'La hauteur écrite entre le niveau « R+2 » et le bas de la fenêtre « F2 » est de 1,00 m, mais la maquette donne 0,90 m (écart de 0,10 m). Quelle hauteur retenir ?',
  },
  hatchHeight: {
    commands: [length('k', 1.2, edge('hatch', 'sill'), edge('hatch', 'head'), 'section')],
    asks: "La hauteur écrite de l'ouverture libre « Guichet » est de 1,20 m, mais la maquette donne 1,00 m (écart de 0,20 m). Quelle hauteur retenir ?",
  },
  slabThickness: {
    commands: [length('p', 0.18, top('terrace'), bottom('terrace'), 'section')],
    asks: "L'épaisseur écrite de la dalle « Terrasse » est de 0,18 m, mais la maquette donne 0,15 m (écart de 0,03 m). Quelle épaisseur retenir ?",
  },
  wallThickness: {
    commands: [length('t', 0.1, face('screen', 'left'), face('screen', 'right'))],
    asks: "L'épaisseur écrite du mur « Paravent » est de 0,10 m, mais la maquette donne 0,08 m (écart de 0,02 m). Quelle épaisseur retenir ?",
  },
  wallLength: {
    commands: [length('l', 2.2, face('low', 'path', 'start'), face('low', 'path', 'end'))],
    asks: 'La longueur écrite du mur « Muret » est de 2,20 m, mais la maquette donne 2,00 m (écart de 0,20 m). Quelle longueur retenir ?',
  },
  postDistance: {
    commands: [length('o', 1.8, point('post', 2), face('north0', 'path'))],
    asks: 'La distance écrite entre un angle du poteau « PO1 » et le mur « north 0 » est de 1,80 m, mais la maquette donne 1,70 m (écart de 0,10 m). Quelle distance retenir ?',
  },
  postHeight: {
    commands: [length('q', 3.1, bottom('lamp'), top('lamp'), 'section')],
    asks: 'La hauteur écrite du poteau « PO2 » est de 3,10 m, mais la maquette donne 3,00 m (écart de 0,10 m). Quelle hauteur retenir ?',
  },
  footingDepth: {
    commands: [length('f', 0.8, top('footing'), bottom('footing'), 'section')],
    asks: 'La profondeur écrite de la fondation « SF1 » est de 0,80 m, mais la maquette donne 0,60 m (écart de 0,20 m). Quelle profondeur retenir ?',
  },
  railingHeight: {
    commands: [length('g', 1.1, bottom('rail'), top('rail'), 'section')],
    asks: 'La hauteur écrite du garde-corps « GC1 » est de 1,10 m, mais la maquette donne 1,00 m (écart de 0,10 m). Quelle hauteur retenir ?',
  },
  slabSide: {
    commands: [length('u', 3.2, point('terrace', 0), point('terrace', 1))],
    asks: "La longueur écrite d'un côté de la dalle « Terrasse » est de 3,20 m, mais la maquette donne 3,00 m (écart de 0,20 m). Quelle longueur retenir ?",
  },
  obliqueSight: {
    commands: [length('v', 4.1, face('kiosk', 'path', 'end'), point('lamp', 0), 'plan', 0)],
    asks: 'La distance écrite entre le mur « Kiosque » et un angle du poteau « PO2 » est de 4,10 m, mais la maquette donne 4,00 m (écart de 0,10 m). Quelle distance retenir ?',
  },
  untiedChain: {
    commands: [length('x1', 1.2), length('x2', 3.4), length('x3', 2.15), chain('x', 6.9, ['x1', 'x2', 'x3'])],
    asks: 'Sur la feuille « Plan RDC », la cote totale est de 6,90 m, mais ses parties font 6,75 m (1,20 m + 3,40 m + 2,15 m), soit un écart de 0,15 m. Quelle valeur retenir ?',
  },
}

export const disputed = (): Project => after(calm(), Object.values(disputes).flatMap(({ commands }) => commands))
