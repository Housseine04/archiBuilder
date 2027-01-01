import { apply } from '../core'
import type { Command, Id, Point, Project, Sheet } from '../core/types'
import { metres as metresText } from '../core/french'
import { clean, find } from '../core/values'
import { cornersOf, moveOnto } from './align'
import { dimensionSteps } from './dimensions'
import { facadeSteps } from './facade'
import { elementId } from './ids'
import { levelSteps } from './levels'
import { readLines } from './lines'
import { eyeOf, isLaid, placingOf, shifted } from './place'
import { planSteps } from './plan'
import { scaleOf } from './scale'
import type { KeptReading, Note, Place, Reading, Step } from './types'
import { uprightOf } from './upright'
import type { Source } from './values'
import { drawnWalls } from './walls'

/** What the readings add to a project. Nothing is confirmed, and what nobody read is left unknown. */
export interface Proposal {
  /** In order, for Claude to propose as one request. The core has accepted them all. */
  commands: Command[]
  /** What each sheet has given, to be added to `KeptReading.used`. */
  used: Record<Id, Id[]>
  notes: Note[]
}

/** Plans first, from the ground up: they give the widths and lay the sheets on one another. Then the sections and the façades give the heights. */
export function propose(start: Project, readings: readonly KeptReading[]): Proposal {
  let project = start
  const proposal: Proposal = { commands: [], used: {}, notes: [] }
  for (const { kept, sheet } of inOrder(start, readings)) {
    const { reading, problems } = readLines(kept)
    const notes: Note[] = problems.map(({ line, text }) => ({ sheet: sheet.id, at: null, text: `Ligne ${line} : ${text}.` }))
    const made = stepsOf(project, sheet, kept, reading)
    const used: Id[] = []
    for (const { thing, commands } of made.steps) {
      if (kept.used.includes(thing) || isThere(project, commands[0])) continue
      const result = apply(project, commands, 'claude')
      if (result.ok) {
        project = result.project
        proposal.commands.push(...commands)
        used.push(thing)
      } else notes.push({ sheet: sheet.id, at: reading.things.find(({ id }) => id === thing)?.at ?? null, text: result.reason })
    }
    if (used.length > 0) proposal.used[sheet.id] = used
    proposal.notes.push(...notes, ...made.notes)
  }
  return proposal
}

/** When a sheet is read again, a figure that the first reading gave keeps its name. */
const isThere = (project: Project, command: Command | undefined) => command?.do === 'add' && find(project[command.to] as Record<Id, unknown>, command.entry.id) !== undefined

function inOrder(project: Project, readings: readonly KeptReading[]) {
  const rank = ({ shows }: Sheet) => (shows.kind === 'plan' ? (find(project.storeys, shows.storey)?.order ?? 0) : shows.kind === 'section' ? 1000 : shows.kind === 'elevation' ? 2000 : 3000)
  return readings.flatMap((kept) => { const sheet = find(project.sheets, kept.sheet); return sheet ? [{ kept, sheet }] : [] })
    .sort((a, b) => Math.abs(rank(a.sheet)) - Math.abs(rank(b.sheet)) || (a.sheet.id < b.sheet.id ? -1 : 1))
}

function stepsOf(project: Project, sheet: Sheet, kept: KeptReading, reading: Reading): { steps: Step[]; notes: Note[] } {
  const say = (text: string): { steps: Step[]; notes: Note[] } => ({ steps: [], notes: [{ sheet: sheet.id, at: null, text }] })
  const { shows } = sheet
  if (shows.kind === 'unknown') return say('Indiquez ce que montre cette feuille : sa lecture est gardée en attendant.')
  if (shows.kind === 'roof') return say("La lecture d'un plan de toiture n'entre pas dans le projet : tracez le toit dans « Dessin ».")
  const near = eyeOf(kept.parts)
  if (shows.kind === 'plan') {
    const storey = find(project.storeys, shows.storey)
    const placing = placingOf(reading, kept.parts, sheet)
    if (!storey) return say("L'étage de cette feuille n'existe plus.")
    if (!placing) return say("Aucune cote lue ne donne l'échelle de cette feuille. Donnez-la sur la feuille, puis reprenez sa lecture.")
    const laid = laidOut(project, sheet, storey.id, reading, placing.place)
    const source: Source = { sheet: sheet.id, unit: reading.unit, scale: placing.scale, place: laid.place }
    const areOthers = wallsOf(project, storey.id, kept).areOthers
    const plan = areOthers ? { steps: [], notes: [] } : planSteps(project, storey, source, reading.things)
    // Figures are tied to what is really there: what the architect refused does not come back.
    const now = applied(project, plan.steps.filter(({ thing, commands }) => !kept.used.includes(thing) && !isThere(project, commands[0])))
    const figures = dimensionSteps(source, near, sheet.name, { project: now, storey: storey.id })
    const notes = [...strangeNotes(source), ...placing.disputed.filter(({ measure }) => !isInChain(figures, sheet.id, measure.figure.id)).map(({ measure, length }): Note => ({
      sheet: sheet.id, at: measure.figure.at, text: `La cote « ${measure.figure.text} » ne va pas avec les autres, qui donnent ${metresText(length)}.`,
    })), ...laid.notes]
    if (areOthers) {
      return { steps: figures, notes: [...notes, { sheet: sheet.id, at: null, text: `${storey.name} est déjà dessiné : comparez cette feuille avec le projet.` }] }
    }
    return { steps: [...plan.steps, ...figures], notes: [...notes, ...plan.notes] }
  }
  const upright = uprightOf(reading, kept.parts, sheet)
  if (!upright) return say("Aucun niveau écrit n'a été lu : les hauteurs de cette feuille ne sont pas reprises.")
  const source: Source = { sheet: sheet.id, unit: reading.unit, scale: upright.scale, place: upright.place }
  const levels = levelSteps(project, source, upright, reading.things, near, sheet.name)
  const view = shows.kind === 'elevation' ? find(project.elevations, shows.side) : undefined
  // The heights of the openings are counted from the levels that this sheet has just given.
  const now = applied(project, levels.steps)
  const openings = view ? facadeSteps(now, source, upright, view.towards, reading.things) : { steps: [], notes: [] }
  return { steps: [...levels.steps, ...openings.steps], notes: [...strangeNotes(source), ...levels.notes, ...openings.notes] }
}

/** What a project becomes, without the steps that the core refuses. */
const applied = (project: Project, steps: readonly Step[]): Project => steps.reduce((before, { commands }) => {
  const result = apply(before, commands, 'claude')
  return result.ok ? result.project : before
}, project)

const strangeNotes = ({ sheet, scale }: Source): Note[] => [
  ...scale.strange.map(({ figure, pixels }) => ({
    sheet, at: figure.at, text: `La cote « ${figure.text} » mesure ${metresText(Math.round(pixels * scale.metresPerPixel * 100) / 100)} sur le dessin : elle n'est pas reprise.`,
  })),
  ...scale.doubtful.map(({ measure: { figure }, other }) => ({ sheet, at: figure.at, text: `La cote « ${figure.text} » peut aussi se lire « ${other} » : à vérifier sur la feuille.` })),
]

/** A total and its parts are already compared by the core. */
const isInChain = (steps: readonly Step[], sheet: Id, figure: Id) => steps.some(({ thing, commands: [command] }) => {
  const measures = command?.do === 'add' ? (command.entry as { measures?: { kind: string; parts?: Id[] } }).measures : undefined
  return measures?.kind === 'chain' && (thing === figure || measures.parts!.includes(elementId(sheet, figure)))
})

/** Whether the walls of a storey come from this reading, or from somewhere else: another sheet, the architect, or an earlier reading of the same sheet. */
export function wallsOf(project: Project, storey: Id, { sheet, used }: KeptReading): { areOwn: boolean; areOthers: boolean } {
  const own = new Set(used.map((thing) => elementId(sheet, thing)))
  const walls = Object.values(project.elements).filter((element) => element.type === 'wall' && element.storey === storey)
  return { areOwn: walls.some(({ id }) => own.has(id)), areOthers: walls.some(({ id }) => !own.has(id)) }
}

/** Lays a plan on the others. The first one starts at the bottom left corner of its façades. */
export function laidOut(project: Project, sheet: Sheet, storey: Id, reading: Reading, place: Place): { place: Place; notes: Note[] } {
  if (sheet.placed && sheet.placed.rotation !== 0) return { place, notes: [] }
  const walls = drawnWalls(reading.things, place, reading.unit)
  const corners: Point[] = [
    ...walls.flatMap(({ points }) => points),
    ...reading.things.flatMap((thing) => (thing.kind === 'block' && thing.type === 'lift' ? [[0, 0], [0, 1], [1, 0], [1, 1]].map(([i, j]) => place.metres([thing.ends[i!]![0], thing.ends[j!]![1]])) : [])),
  ]
  const order = find(project.storeys, storey)!.order
  const others = Object.values(project.storeys).sort((a, b) => Math.abs(a.order - order) - Math.abs(b.order - order)).map(({ id }) => cornersOf(project, id)).filter((found) => found.length > 0)
  const moves = others.map((other) => moveOnto(corners, other)).filter((move) => move !== null)
  if (isLaid(sheet)) {
    // The architect lays a sheet down by eye: its walls still meet those that are there.
    const near = moves.find(([x, y]) => Math.hypot(x, y) <= place.precision)
    return { place: near ? shifted(place, near) : place, notes: [] }
  }
  if (moves[0]) return { place: shifted(place, moves[0]), notes: [] }
  if (corners.length === 0) return { place, notes: [] }
  const facades = walls.filter(({ thing }) => thing.role === 'external').flatMap(({ points }) => points)
  const from = facades.length > 0 ? facades : corners
  const move: Point = [-Math.min(...from.map(([x]) => x)), -Math.min(...from.map(([, y]) => y))]
  return {
    place: shifted(place, move),
    notes: others.length > 0 ? [{ sheet: sheet.id, at: null, text: "Ce plan n'a pas assez de murs en commun avec les autres étages : vérifiez sa position." }] : [],
  }
}

/** Where a plan lies in the building, as its own figures and walls say, and the scale of a section or a façade. Null when nothing gives a scale. */
export function layingOf(project: Project, kept: KeptReading): NonNullable<Sheet['placed']> | null {
  const sheet = find(project.sheets, kept.sheet)
  if (!sheet?.size) return null
  const { reading } = readLines(kept)
  if (sheet.shows.kind === 'section' || sheet.shows.kind === 'elevation') {
    const scale = uprightOf(reading, kept.parts, sheet)?.scale ?? scaleOf(reading, sheet)
    return scale && { at: [0, 0], rotation: 0, metresPerPixel: scale.metresPerPixel }
  }
  const storey = sheet.shows.kind === 'plan' ? find(project.storeys, sheet.shows.storey) : undefined
  const placing = placingOf(reading, kept.parts, sheet)
  if (!storey || !placing) return null
  const { place: { measured, metresPerPixel } } = laidOut(project, sheet, storey.id, reading, placing.place)
  // The figures do not all give the same scale to the hair: the middle of the sheet is where that shows the least.
  const middle: Point = [sheet.size[0] / 2, sheet.size[1] / 2]
  const [x, y] = measured(middle)
  return { at: [clean(x - middle[0] * metresPerPixel), clean(y - middle[1] * metresPerPixel)], rotation: 0, metresPerPixel }
}
