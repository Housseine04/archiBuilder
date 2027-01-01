import { apply } from '../src/core'
import type { Command, Point, Project, Value } from '../src/core/types'
import { startProject } from '../src/edit/start'
import type { KeptReading, Part } from '../src/reading'

/**
 * Readings of the invented villa, written by hand as Claude would: what its sheets show, with points that are a little off.
 * The sheets are 594 × 420 mm pictures of 3,000 × 2,121 pixels: 5.05 pixels for 1 mm, so 1 m is 101.01 pixels at 1:50.
 * Claude only looks at the overview here: 1,288 × 906 pixels for the 2,960 × 2,081 that are drawn on.
 */

export const SIZE = [3000, 2121] as const
export const OVERVIEW: Part = { box: [20, 20, 2980, 2101], width: 1288, height: 906, code: 'K7TD' }

const PIXELS = 3000 / 594
/** Claude's eye: up to this many pixels of the picture beside the right place. */
const MISSED = 1.4

/** Writes the points of a sheet whose place 0, 0 is at `origin` in its pixels. The same each time. */
export function pen(origin: Point, scale: number, missed = MISSED) {
  let seed = 7
  const slip = () => {
    seed = (seed * 16807) % 2147483647
    return (seed / 2147483647 - 0.5) * 2 * missed
  }
  const metre = (1000 / scale) * PIXELS
  return (x: number, y: number) => {
    const [across, down] = [origin[0] + x * metre, origin[1] - y * metre]
    const shrink = OVERVIEW.width / (OVERVIEW.box[2] - OVERVIEW.box[0])
    return `1:${((across - 20) * shrink + slip()).toFixed(0)},${((down - 20) * shrink + slip()).toFixed(0)}`
  }
}

export const kept = (sheet: string, lines: string, parts: Part[] = [OVERVIEW]): KeptReading => ({ sheet, lines, parts, at: 0, used: [] })

const given = (value: number): Value => ({ status: 'confirmed', value, origin: { kind: 'architect' } })
const unknown: Value = { status: 'unknown' }

/** The villa before anything is read: three storeys, and no height or thickness yet. */
export function emptyVilla(known: { heights?: number[]; facade?: number } = {}): Project {
  const project = startProject('villa', {
    name: 'Villa lue', north: unknown, location: null, areaRule: 'finished-faces', sheetFormat: 'A2', scales: { plan: 50, section: 50, elevation: 100 }, planCut: null,
    titleBlock: null, finishes: [],
    storeys: ['RDC', 'R+1', 'R+2'].map((name, order) => ({ name, order, height: known.heights ? given(known.heights[order]!) : unknown })),
    assemblies: [
      { use: 'external-wall', name: 'Mur extérieur', thickness: known.facade ? given(known.facade) : unknown }, { use: 'bearing-wall', name: 'Mur porteur', thickness: unknown },
      { use: 'partition', name: 'Cloison', thickness: unknown }, { use: 'floor', name: 'Plancher', thickness: unknown },
    ],
  })
  if (typeof project === 'string') throw new Error(project)
  const sheet = (id: string, name: string, shows: unknown): Command => ({ do: 'add', to: 'sheets', entry: { id, name, shows, size: SIZE } })
  return after(project, [
    { do: 'add', to: 'sections', entry: { id: 'A', name: 'Coupe AA', from: [-2, 9.55], to: [16, 9.55] } },
    sheet('plan0', 'Plan RDC', { kind: 'plan', storey: 'storey0' }), sheet('plan1', 'Plan R+1', { kind: 'plan', storey: 'storey1' }),
    sheet('coupe', 'Coupe AA', { kind: 'section', section: 'A' }), sheet('sud', 'Façade sud', { kind: 'elevation', side: 'facade-bottom' }),
  ])
}

export function after(project: Project, commands: Command[], author: 'architect' | 'claude' = 'architect'): Project {
  const result = apply(project, commands, author)
  if (!result.ok) throw new Error(`Refused at ${result.index}: ${result.reason}`)
  return result.project
}

/** Figures that follow each other on one line, from `from`. */
export function chain(at: (place: number) => string, from: number, figures: string[]): string {
  let place = from
  return figures.map((text) => {
    const start = place
    place += Number(text.replace(',', '.'))
    return `cote ${at(start)} ${at(place)} "${text}"`
  }).join('\n')
}

/** The ground floor, counted from the left bottom corner of its façades: 14.90 m by 11.90 m. */
export function groundLines(missed?: number): string {
  const p = pen([493, 1564], 50, missed)
  return `vu 1 K7TD
feuille plan "Plan RDC" m
${chain((x) => p(x, 13.1), 0, ['14,90'])}
${chain((x) => p(x, 12.7), 0, ['13,175', '1,725'])}
${chain((x) => p(x, 12.3), 0, ['1,65', '2,20', '2,30', '1,30', '3,20', '1,80', '0,725', '1,725'])}
${chain((x) => p(x, -2.4), 0, ['1,15', '1,50', '1,35', '1,10', '1,20', '1,80', '1,55', '2,025', '3,225'])}
${chain((x) => p(x, -2.8), 0, ['11,675', '3,225'])}
${chain((y) => p(-0.8, y), 0, ['11,90'])}
${chain((y) => p(-0.4, y), 0, ['1,65', '1,50', '2,40', '0,50', '2,20', '1,40', '2,25'])}
${chain((y) => p(15.4, y), 0, ['4,30', '0,65', '1,50', '0,90', '1,60', '0,65', '2,30'])}
cote ${p(0.45, 10.55)} ${p(5.35, 10.55)} "4,90"
cote ${p(5.55, 7.3)} ${p(8.05, 7.3)} "2,50"
cote ${p(8.25, 8.05)} ${p(9.95, 8.05)} "1,70"
cote ${p(10.15, 7.3)} ${p(14.45, 7.3)} "4,30"
cote ${p(0.8, 0.45)} ${p(0.8, 4.4)} "3,95"
cote ${p(3.75, 0.45)} ${p(3.75, 6.85)} "6,40"
mur sud ext ${p(0, 0)} ${p(11.675, 0)} ep "0,45"
mur angle ext ${p(11.675, 0)} ${p(14.9, 4.3)} ep "0,45"
mur est ext ${p(14.9, 4.3)} ${p(14.9, 9.6)} ep "0,45"
mur pan ext ${p(14.9, 9.6)} ${p(13.175, 11.9)} ep "0,45"
mur nord ext ${p(13.175, 11.9)} ${p(0, 11.9)} ep "0,45"
mur ouest ext ${p(0, 11.9)} ${p(0, 0)} ep "0,45"
mur r1 porteur ${p(0.45, 6.95)} ${p(8.15, 6.95)} ep "0,20"
mur r2 porteur ${p(5.45, 6.95)} ${p(5.45, 11.4)} ep "0,20"
mur r3 porteur ${p(8.15, 6.95)} ${p(8.15, 11.4)} ep "0,20"
mur r4 porteur ${p(10.05, 6.95)} ${p(10.05, 11.4)} ep "0,20"
mur r5 porteur ${p(8.15, 9.25)} ${p(10.05, 9.25)} ep "0,20"
mur r6 porteur ${p(10.05, 6.95)} ${p(14.5, 6.95)} ep "0,20"
mur c1 cloison ${p(3.45, 0.45)} ${p(3.45, 6.95)} ep "10 cm"
mur c2 cloison ${p(0.45, 4.45)} ${p(3.45, 4.45)} ep "10 cm"
fenetre sud ${p(1.15, 0)} ${p(2.65, 0)}
porte sud ${p(4, 0)} ${p(5.1, 0)} vers ${p(4, 1.1)} h "2,30"
fenetre sud ${p(6.3, 0)} ${p(8.1, 0)}
fenetre est ${p(14.9, 4.95)} ${p(14.9, 6.45)}
fenetre nord ${p(3.85, 11.9)} ${p(1.65, 11.9)} a "0,90" h "1,40"
porte r1 ${p(3.95, 6.95)} ${p(4.85, 6.95)} vers ${p(3.95, 7.85)} l "0,90" h "2,10"
porte c1 ${p(3.45, 5.05)} ${p(3.45, 5.85)} vers ${p(2.55, 5.05)} l "80/210"
piece ${p(2.9, 9.2)} "Cuisine" "21,56 m²"
piece ${p(1.95, 2.4)} "Bureau" "11,65 m²"
piece ${p(11.5, 3.1)} "Séjour"
escalier ${p(6.15, 9.05)} ${p(6.15, 10.4)} ${p(7.45, 10.4)} ${p(7.45, 9.05)} l "1,20" n "18"
ascenseur ${p(8.3, 9.4)} ${p(9.9, 11.3)}
meuble ${p(4.9, 2.5)} plant 0
poteau ${p(3.45, -1.85)} ${p(3.7, -1.6)}
hors ${p(-1.5, 5)} ${p(-1.1, 11)} voisin
illisible ${p(13, 12)} "cote effacée"`
}

/** Section AA: levels at 0.00, 3.20, 6.30 and 9.40, a parapet up to 9.75, floors of 30 cm. */
export function sectionLines(change: { first?: string; total?: string } = {}): string {
  const p = pen([446, 1526], 50)
  const { first = '3,20', total = '9,75' } = change
  return `vu 1 K7TD
feuille coupe "Coupe AA" m
niveau ${p(16, 0)} "±0,00" "RDC"
niveau ${p(16, 3.2)} "+3,20" "R+1"
niveau ${p(16, 6.3)} "+6,30" "R+2"
niveau ${p(16, 9.4)} "+9,40" "Toiture"
niveau ${p(16, 9.75)} "+9,75" "Point haut"
cote ${p(-0.7, 0)} ${p(-0.7, 3.2)} "${first}"
cote ${p(-0.7, 3.2)} ${p(-0.7, 6.3)} "3,10"
cote ${p(-0.7, 6.3)} ${p(-0.7, 9.4)} "3,10"
cote ${p(-0.7, 9.4)} ${p(-0.7, 9.75)} "0,35"
cote ${p(-1.1, 0)} ${p(-1.1, 9.75)} "${total}"
dalle ${p(3, 3.2)} ${p(3, 2.9)} ep "30"
hors ${p(-3, 0)} ${p(-1.5, 6)} voisin
fenetre ${p(0.1, 0.9)} ${p(0.3, 2.3)}`
}

/** The south façade at 1:100, with the windows of the ground floor: sills at 0.90 and heads at 2.30. */
export function southLines(): string {
  const p = pen([1100, 1400], 100)
  return `vu 1 K7TD
feuille facade "Façade sud" m
niveau ${p(16, 0)} "+0,00" "RDC"
niveau ${p(16, 3.2)} "+3,20" "R+1"
niveau ${p(16, 6.3)} "+6,30" "R+2"
cote ${p(-1, 0)} ${p(-1, 3.2)} "3,20"
fenetre ${p(1.15, 0.9)} ${p(2.65, 2.3)}
fenetre ${p(6.3, 2.3)} ${p(8.1, 0.9)} h "1,40"
porte ${p(4, 0)} ${p(5.1, 2.3)}
hors ${p(-4, 0)} ${p(-1.6, 7)} voisin
hors ${p(-6, -0.1)} ${p(20, 0)} rue`
}

/** The first floor, drawn further right and lower on its sheet than the ground floor. */
export function firstLines(title = 'Plan R+1'): string {
  const p = pen([620, 1700], 50)
  return `vu 1 K7TD
feuille plan "${title}" m
${chain((x) => p(x, 13.1), 0, ['14,90'])}
${chain((x) => p(x, 12.7), 0, ['13,175', '1,725'])}
${chain((y) => p(-0.8, y), 0, ['11,90'])}
${chain((y) => p(15.4, y), 0, ['4,30', '5,30', '2,30'])}
${chain((x) => p(x, -2.8), 0, ['11,675', '3,225'])}
niveau ${p(6.9, 6)} "+3,20"
mur f1 ext ${p(0, 0)} ${p(11.675, 0)} ${p(14.9, 4.3)} ${p(14.9, 9.6)} ${p(13.175, 11.9)} ${p(0, 11.9)} ${p(0, 0)} ep "45"
mur r1 porteur ${p(0.45, 6.95)} ${p(8.15, 6.95)} ep "20"
mur r2 porteur ${p(5.45, 6.95)} ${p(5.45, 11.4)} ep "20"
mur r3 porteur ${p(8.15, 6.95)} ${p(8.15, 11.4)} ep "20"
fenetre f1 ${p(1.65, 0)} ${p(3.45, 0)} l "1,80"
escalier ${p(6.15, 9.05)} ${p(6.15, 10.4)} ${p(7.45, 10.4)} ${p(7.45, 9.05)} marches 19 36
piece ${p(2.9, 9.2)} "Chambre 4" "21,56 m²"`
}
