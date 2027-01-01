import type { CroquisId, CroquisNote } from '../core/types'
import { bestPlace, groundOf, placesIn, type Ground } from '../draw/place'
import type { Mark, Spot } from '../draw/types'
import type { Box } from '../plan/polygon'
import { write, writtenHeight, writtenLines, writtenWidth } from './lettering'
import { createPad, type Pad } from './pad'
import { FIELD, HEAD, type Sketch } from './sketch'
import type { Subject } from './subject'
import type { Croquis, PlacedNote, Target, Trace } from './types'

/** Height of the capitals, in millimetres: what the app says, and what the architect writes. */
const SIZE = { fact: 2.9, text: 3.4 }
/** Longest line, in millimetres. */
const WIDEST = { fact: 52, text: 60 }
const MARGIN = 6
/** A note stands at about this distance from what it is about, and never nearer than the second. */
const AWAY = 26
const NEAREST = 9
/** What is under a note, from what it may cover to what it may not. */
const WEIGHT = { drawn: 4, building: 7, leader: 20, note: 400 }
/** Between the places that are tried. */
const STEP = 3
/** The first line under the title. */
const CAPTION = { x: 11, y: FIELD.height - HEAD - 1, step: 5.2 }

interface Written {
  id: string
  kind: PlacedNote['kind']
  lines: string[]
  strokes?: CroquisNote['strokes']
  text: string
  size: Spot
  spot: Spot | null
  under?: Spot
  away?: Spot
  changed?: string
}

/** Writes what the model says and what the architect wrote, each beside what it is about, without covering anything. */
export function writeNotes(subject: Subject, id: CroquisId, sketch: Sketch): Pick<Croquis, 'notes' | 'hidden' | 'aside'> {
  const { facts: changes = {}, notes = {}, hides = [] } = subject.choices
  const aside: Croquis['aside'] = []
  const hidden: Croquis['hidden'] = []
  const all: Written[] = []

  for (const fact of hides.includes('facts') ? [] : sketch.facts) {
    const key = factKey(id, fact.id)
    const change = Object.hasOwn(changes, key) ? changes[key] : undefined
    if (change?.isHidden) {
      hidden.push({ id: key, text: fact.text })
      continue
    }
    const text = change?.text?.now ?? fact.text
    const lines = writtenLines(text, SIZE.fact, fact.spot ? WIDEST.fact : FIELD.width)
    all.push({
      id: key, kind: 'fact', text, lines, size: sizeOf(lines, SIZE.fact), spot: fact.spot, ...(fact.under && { under: fact.under }), ...(change?.away && { away: change.away }),
      ...(change?.text && change.text.was !== fact.text && { changed: fact.text }),
    })
  }
  const said = new Set(sketch.facts.map((fact) => factKey(id, fact.id)))
  for (const [key, { text }] of Object.entries(changes)) {
    if (text && key.startsWith(`${id}.`) && !said.has(key)) aside.push({ id: key, kind: 'fact', text: text.now, reason: 'Ce que cette note corrigeait ne se lit plus dans le projet.' })
  }
  for (const [key, note] of Object.entries(notes)) {
    if (note.croquis !== id) continue
    const isWhole = !note.on.element && !note.on.at
    const [kind, text] = [note.strokes ? 'strokes' as const : 'text' as const, note.text ?? '']
    const spot = isWhole ? null : sketch.spotOf(note.on)
    if (!isWhole && !spot) {
      const isGone = note.on.element !== undefined && !Object.hasOwn(subject.project.elements, note.on.element)
      aside.push({ id: key, kind, text, reason: isGone ? "L'élément dont elle parle n'existe plus." : "L'endroit dont elle parle n'est pas sur ce croquis." })
      continue
    }
    const lines = writtenLines(text, SIZE.text, WIDEST.text)
    all.push({
      id: key, kind, text, lines, spot, size: note.strokes ? strokesSize(note.strokes) : sizeOf(lines, SIZE.text),
      ...(note.strokes && { strokes: note.strokes }), ...(note.away && { away: note.away }),
    })
  }

  const ground = occupied(sketch.pad.traces, sketch.targets)
  // Those whose place is chosen come first: the others go around them.
  const turn = ({ away, under }: Written) => (away ? 0 : under ? 1 : 2)
  const order = [...all].sort((a, b) => turn(a) - turn(b))
  let caption = 0
  const placed = new Map<string, PlacedNote>()
  for (const note of order) {
    const middle = note.away ? added(note.spot ?? [0, 0], note.away) : note.under ? below(note.under, note.size) : note.spot ? free(note, note.spot, ground) : underTitle(note, caption++)
    const box = around(middle, note.size)
    ground.add([...covering(box)], WEIGHT.note)
    const [line, pad] = [createPad(subject.hand), createPad(subject.hand)]
    if (note.spot && (note.away || !note.under)) {
      const from = edgeOf(box, note.spot)
      leader(line, from, note.spot)
      ground.add([straight(from, note.spot)], WEIGHT.leader)
    }
    if (note.strokes) for (const stroke of note.strokes) pad.written(stroke.map(([x, y, pressure]) => [middle[0] + x, middle[1] + y, pressure] as const))
    else {
      const size = note.kind === 'fact' ? SIZE.fact : SIZE.text
      write(pad, note.lines, [box.minX, box.maxY - size], { size, colour: note.kind === 'fact' ? 'line' : 'idea' })
    }
    placed.set(note.id, {
      id: note.id, kind: note.kind, text: note.text, box, from: note.spot ?? [0, 0], isAnchored: note.spot !== null, leader: line.traces, written: pad.traces,
      ...(note.changed !== undefined && { changed: note.changed }),
    })
  }
  return { notes: all.map(({ id: key }) => placed.get(key)!), hidden, aside }
}

/** Each croquis has its own facts: the height can be hidden on one and kept on another. */
export const factKey = (croquis: CroquisId, fact: string) => `${croquis}.${fact}`

const added = ([x, y]: Spot, [dx, dy]: Spot): Spot => [x + dx, y + dy]
const around = ([x, y]: Spot, [width, height]: Spot): Box => ({ minX: x - width / 2, maxX: x + width / 2, minY: y - height / 2, maxY: y + height / 2 })
const sizeOf = (lines: readonly string[], size: number): Spot => [Math.max(...lines.map((line) => writtenWidth(line, size))), writtenHeight(lines.length, size)]

/** The strokes are kept from the middle of what was written. */
function strokesSize(strokes: NonNullable<CroquisNote['strokes']>): Spot {
  const far = (k: 0 | 1) => 2 * Math.max(1, ...strokes.flat().map((place) => Math.abs(place[k])))
  return [far(0), far(1)]
}

const below = ([x, y]: Spot, [width, height]: Spot): Spot => [x + width / 2, y - height / 2]
const underTitle = ({ size: [width, height] }: Written, row: number): Spot => [CAPTION.x + width / 2, CAPTION.y - row * CAPTION.step - height / 2]

/** The emptiest place near what the note is about, rather on the outer side of the drawing. */
function free({ size }: Written, spot: Spot, ground: Ground): Spot {
  const [dx, dy] = [spot[0] - FIELD.width / 2, (spot[1] - FIELD.height / 2) * 1.3]
  const far = Math.hypot(dx, dy) || 1
  const wanted: Spot = [spot[0] + (dx / far) * (AWAY + size[0] / 2), spot[1] + (dy / far) * AWAY]
  const box = { minX: MARGIN + size[0] / 2, maxX: FIELD.width - MARGIN - size[0] / 2, minY: MARGIN + size[1] / 2, maxY: FIELD.height - HEAD - size[1] / 2 }
  const best = bestPlace(placesIn(box, STEP), wanted, (place) => {
    const own = around(place, size)
    const from = edgeOf(own, spot)
    return Math.hypot(from[0] - spot[0], from[1] - spot[1]) < NEAREST ? null : ground.under(own) * 2 + ground.along(from, spot) * 2
  }, 1.1)
  return best?.place ?? wanted
}

/** Where the leader leaves the note: at the middle of a side, or above or below the words when it has to climb. */
function edgeOf({ minX, minY, maxX, maxY }: Box, [x, y]: Spot): Spot {
  const gap = 1.8
  const [beside, over] = [Math.max(minX - x, x - maxX), Math.max(minY - y, y - maxY)]
  if (beside > 0 && beside > over * 0.6) return [x > maxX ? maxX + gap : minX - gap, (minY + maxY) / 2]
  const inset = Math.min(3, (maxX - minX) / 2)
  return [Math.min(maxX - inset, Math.max(minX + inset, x)), y > maxY ? maxY + gap : minY - gap]
}

/** A thin line that bends a little and ends with a dot on what it shows. */
function leader(pad: Pad, from: Spot, to: Spot) {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]]
  const length = Math.hypot(dx, dy)
  if (length < 2) return
  const bend = Math.min(5, length * 0.12) * (dx * dy > 0 ? 1 : -1)
  const middle: Spot = [from[0] + dx * 0.5 - (dy / length) * bend, from[1] + dy * 0.5 + (dx / length) * bend]
  pad.path([from, middle, to], 'thin', { isCurved: true })
  const dot = Array.from({ length: 6 }, (_, i): Spot => [to[0] + 0.55 * Math.cos((i * Math.PI) / 3), to[1] + 0.55 * Math.sin((i * Math.PI) / 3)])
  pad.fill([dot])
}

const straight = (from: Spot, to: Spot): Mark => ({ kind: 'line', ink: 'text', points: [from, to], closed: false })

function* covering({ minX, minY, maxX, maxY }: Box): Generator<Mark> {
  for (let y = minY; y <= maxY + 1; y += 1) yield straight([minX, Math.min(y, maxY)], [maxX, Math.min(y, maxY)])
}

/** What is already on the paper. The building is kept free of notes, even where it is left white. */
function occupied(traces: readonly Trace[], targets: readonly Target[]): Ground {
  const ground = groundOf({ minX: 0, minY: 0, maxX: FIELD.width, maxY: FIELD.height })
  ground.add(traces.flatMap((trace): Mark[] => {
    if (trace.kind === 'line') return [{ kind: 'line', ink: 'text', points: trace.points, closed: false }]
    return trace.rings.map((points) => ({ kind: 'line', ink: 'text', points, closed: true }))
  }), WEIGHT.drawn)
  const reach = 8
  ground.add(targets.filter(({ on }) => on.element).flatMap(({ spot }) => [...covering(around(spot, [2 * reach, 2 * reach]))]), WEIGHT.building)
  return ground
}
