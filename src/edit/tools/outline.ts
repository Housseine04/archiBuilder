import { crossesItself } from '../../core/geometry'
<<<<<<< ours
import { flatten, segmentsOf } from '../../core/path'
import type { Element, Id, Path, Point, Project, Roof, Slab } from '../../core/types'
import { heightOf, known } from '../../core/values'
=======
import type { Element, Id, Path, Point, Roof, Slab } from '../../core/types'
import { find, heightOf, known, layersOf } from '../../core/values'
>>>>>>> theirs
import { area, type Polygon } from '../../plan'
import { union } from '../../plan/arrangement'
import { contains } from '../../plan/polygon'
import { polygonOf } from '../../plan/rooms'
import { withArcs } from '../arc'
import { ghost, ghostsOf, measure } from '../ghost'
import { ceilingOf, floorOf, lastOf, unknownFrom } from '../heights'
import { pierced } from '../holes'
import { JOINED } from '../limits'
import { dot, from as going, gap, minus } from '../plane'
<<<<<<< ours
import { slopeMarks, slopesFor } from '../roofs'
import { followed, isCovered } from '../shell'
=======
import { canFollow, followed, isCovered } from '../shell'
>>>>>>> theirs
import { snapMarks } from '../snap'
import type { Bench, MakeTool, View } from '../tool'
import { createTrace, rectangle } from '../trace'
import type { Overlay } from '../types'

type Kind = 'slab' | 'roof' | 'pillar' | 'lift' | 'footing'

interface Words {
  /** "la dalle" */
  it: string
  start: string
  /** What the choices lack. */
  lacks: string
}

const WORDS: Record<Kind, Words> = {
  slab: { it: 'la dalle', start: 'Touchez le premier angle, ou glissez pour tracer un rectangle.', lacks: "Choisissez d'abord la composition de la dalle." },
  roof: { it: 'le toit', start: 'Touchez le premier angle, ou glissez pour tracer un rectangle.', lacks: "Choisissez d'abord la composition et le niveau du toit." },
  pillar: { it: 'le poteau', start: 'Glissez pour tracer le poteau, ou donnez sa largeur et sa profondeur pour le poser.', lacks: '' },
  lift: { it: "l'ascenseur", start: "Glissez d'un angle de la gaine à l'autre, ou touchez ses angles.", lacks: '' },
  footing: { it: 'la fondation', start: 'Glissez pour tracer un rectangle, ou touchez les angles de la fondation.', lacks: '' },
}

const CROSSED = 'Ce contour se croise lui-même.'
const HOLES_MEET = 'Cette trémie en touche une autre.'
const ALREADY = { slab: 'Il y a déjà une dalle à cet endroit.', roof: 'Il y a déjà un toit à cet endroit.' }
const TOO_FLAT = "Ce contour n'entoure aucune surface."
/** In square metres: outlines that only touch share less than this. */
const SHARED = 1e-4

/** Floors, roofs and everything else that is drawn by its outline: point by point, by a rectangle, or around the walls. */
export const outlineTool = (kind: Kind): MakeTool => (bench) => {
  const trace = createTrace(bench, { least: 3, stroke: 'box', hasCurves: true })
  const words = WORDS[kind]
  /** Typed sides of the rectangle under the hand. */
  let typed: { width?: number; depth?: number } = {}

  const plate = () => plateOf(bench, kind)
<<<<<<< ours
  const levelOf = () => (kind === 'slab' || kind === 'roof' ? bench.choices()[kind]?.level : undefined)
  let level = levelOf()
=======
  /** Where an outline is a hole: what is selected first, then all that lies at the same height. */
  const plates = () => [...new Set([...[plate()].flatMap((one) => one ?? []), ...platesAt(bench, kind)])]
>>>>>>> theirs

  /** A pillar whose sides are known, around the hand. */
  function post(): Point[] | null {
    const [width, depth] = [known(bench.choices().pillar.width), known(bench.choices().pillar.depth)]
    const held = trace.held()
    if (kind !== 'pillar' || width === undefined || depth === undefined || !held || trace.points().length > 0) return null
    const { axes: [x, y] } = bench.scene()
    return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, b]) => going(going(held.at, x, (a * width) / 2), y, (b * depth) / 2))
  }

  function box(): Point[] | null {
    const stroke = trace.stroke()
    if (!stroke) return null
    const { axes: [x, y] } = bench.scene()
    const way = minus(stroke.to.at, stroke.from.at)
    const [along, aside] = [dot(way, x), dot(way, y)]
    const held = (value: number, size: number | undefined) => (size === undefined ? value : size * (Math.sign(value) || 1))
    const to = going(going(stroke.from.at, x, held(along, typed.width)), y, held(aside, typed.depth))
    return rectangle(stroke.from.at, to, [x, y])
  }

  /** The walls around the hand, when nothing of this kind is there yet. */
  function around(): Path | null {
    const at = trace.held()?.at
    const choice = kind === 'slab' || kind === 'roof' ? bench.choices()[kind] : null
    if (!at || !choice || trace.points().length > 0 || plate() || (kind !== 'slab' && kind !== 'roof') || isCovered(bench.scene(), at, kind)) return null
    const isPitched = kind === 'roof' && (bench.choices().roof?.form ?? 'flat') !== 'flat'
    const ring = followed(bench.scene(), at, isPitched ? 'pitched roof' : kind, choice.level)
    const walls = [bench.scene(), bench.scene().below()].flatMap((scene) => [...(scene?.walls.values() ?? [])])
    const circles = walls.flatMap(({ wall, left, right }) => segmentsOf(wall.path, false).flatMap(({ arc }) =>
      (arc ? [left, right].map((offset) => ({ centre: arc.centre, radius: arc.radius - Math.sign(arc.sweep) * offset })) : [])))
    return ring && withArcs(ring, circles)
  }

<<<<<<< ours
  function make(outline: Path, id: Id): { elements: Element[]; label: string; isHole: boolean } | { problem: string } {
    const [polygon, points] = [polygonOf(outline), flatten(outline, true)]
    if (points.length > 3 && crossesItself({ points })) return { problem: CROSSED }
    if (!polygon || sidesOf(outline.points).some((side) => side <= JOINED)) return { problem: TOO_FLAT }
    const host = hostOf(bench, kind, plate(), outline)
=======
  function make(points: readonly Point[], id: Id): { elements: Element[]; label: string; isHole: boolean } | { problem: string } {
    const outline: Path = { points: [...points] }
    const polygon = polygonOf(outline)
    if (points.length > 3 && crossesItself(outline)) return { problem: CROSSED }
    if (!polygon || sidesOf(points).some((side) => side <= JOINED)) return { problem: TOO_FLAT }
    const isWithin = (inner: readonly Point[], outer: Path) => {
      const ground = polygonOf(outer)
      return ground !== null && inner.every((at) => contains(ground, at, 1e-6))
    }
    const covered = platesAt(bench, kind).find((one) => isWithin(one.outline.points, outline))
    if (covered) return { problem: ALREADY[covered.type] }
    const host = plates().find((one) => isWithin(points, one.outline))
>>>>>>> theirs
    if (host) {
      const isApart = host.holes.every((hole) => areApart(outline, hole))
      return isApart ? { elements: [{ ...host, holes: [...host.holes, outline] }], label: 'Percer une trémie', isHole: true } : { problem: HOLES_MEET }
    }
    const element = elementFrom(bench, kind, id, outline)
    return element ? { elements: [element], label: `Tracer ${words.it}`, isHole: false } : { problem: words.lacks }
  }

  function keep(outline: Path) {
    typed = {}
    const made = make(outline, bench.id(kind))
    if ('problem' in made) return bench.refuse(made.problem)
    if (!bench.put(made.label, made.elements)) return
    trace.clear()
    bench.select([made.elements[0]!.id])
  }

  function finish() {
    const path = trace.path()
    if (path.points.length >= 3 || (path.points.length === 2 && path.bulges)) keep(path)
    else trace.clear()
  }

  return {
    view(): View {
      const rect = box()
      const straight = rect ?? post()
      const ahead = trace.pathAhead()
      const wanted = straight ? { points: straight } : ahead.points.length > 2 || (ahead.points.length === 2 && ahead.bulges) ? ahead : null
      const made = wanted && make(wanted, `new-${kind}`)
      const problem = made && 'problem' in made ? made.problem : undefined
      const { overlay, entries } = trace.view()
      const ghosts = made && wanted ? ('problem' in made ? [ghost([flatten(wanted, true)], true)] : [...ghostsOf(bench.scene(), made.elements), ...made.elements.flatMap((element) => (element.type === 'roof' ? slopeMarks(bench.scene().project, element) : []))]) : []
      const isDrawing = trace.points().length > 0 || rect !== null
      if (rect) {
        const [a, b, c] = rect as [Point, Point, Point]
        const marks = [measure(a, b, 'width'), measure(b, c, 'depth')]
        return {
          isDrawing, overlay: [...ghosts, ...marks, ...snapMarks(trace.stroke()!.to)], refusal: problem,
          entries: [{ field: 'width', label: 'Largeur', unit: 'm', value: gap(a, b) }, { field: 'depth', label: 'Profondeur', unit: 'm', value: gap(b, c) }],
          hint: made && 'isHole' in made && made.isHole ? 'Relâchez pour percer une trémie.' : `Relâchez pour poser ${words.it}.`,
        }
      }
      if (isDrawing) return { isDrawing, overlay: [...ghosts, ...overlay], entries, refusal: problem === TOO_FLAT || problem === words.lacks ? undefined : problem, hint: trace.hint() ?? hintWhile(trace.points().length, made !== null && 'isHole' in made && made.isHole) }
      const ring = around()
<<<<<<< ours
      const walls: Overlay[] = ring ? [ghost([flatten(ring, true)])] : []
      return { isDrawing, overlay: [...ghosts, ...walls, ...overlay], entries, refusal: problem, hint: hintBefore(bench, kind, ring !== null, plate() !== null, wanted !== null) }
=======
      const walls: Overlay[] = ring ? [ghost([ring])] : []
      return { isDrawing, overlay: [...ghosts, ...walls, ...overlay], entries, refusal: problem, hint: hintBefore(bench, kind, ring !== null, trace.held() === null, plates().length > 0, wanted !== null) }
>>>>>>> theirs
    },
    hover: trace.hover,
    down: trace.down,
    move: trace.move,
    up(touch) {
      const [rect, placed, ring] = [box(), post(), around()]
      const given = trace.up(touch)
      if (typeof given === 'object') {
        if (rect) keep({ points: rect })
      } else if (given === 'closed') keep(trace.path())
      else if (given === 'finished') finish()
      else if (given === 'point' && trace.points().length === 1) {
        const outline = placed ? { points: placed } : ring
        if (outline) {
          trace.clear()
<<<<<<< ours
          keep(outline)
        } else if (!plate() && lacks(bench, kind)) {
=======
          keep(points)
        } else if (plates().length === 0 && lacks(bench, kind)) {
>>>>>>> theirs
          trace.clear()
          bench.refuse(words.lacks)
        }
      }
    },
    abandon() {
      typed = {}
      trace.abandon()
    },
    type(field, value) {
      if (field !== 'width' && field !== 'depth') return trace.type(field, value)
      if (value <= JOINED) return 'Il faut une longueur supérieure à zéro.'
      typed = { ...typed, [field]: value }
      if (typed.width === undefined || typed.depth === undefined) return null
      const rect = box()
      trace.abandon()
      if (rect) keep({ points: rect })
      return null
    },
    chosen() {
      const [before, selected] = [level, plate()]
      level = levelOf()
      // Another height is for another floor, above or below the one that is selected.
      if (selected && level !== undefined && level !== before && !isAtLevel(bench.scene().project, selected, level)) bench.select([])
    },
    finish,
    back: trace.back,
    changed() {},
  }
}

const hintWhile = (count: number, isHole: boolean) =>
  `Touchez l'angle suivant${count < 3 ? '' : `, ou le premier pour ${isHole ? 'percer la trémie' : 'fermer le contour'}`}.${count < 2 ? '' : " Tirez le milieu d'un côté pour le courber."}`

function hintBefore(bench: Bench, kind: Kind, followsWalls: boolean, isAway: boolean, hasPlate: boolean, isPlaced: boolean): string {
  if (isPlaced) return 'Touchez pour poser le poteau.'
  if (hasPlate) return `Tracez une trémie dans ${WORDS[kind].it}, ou ${kind === 'slab' ? 'une autre dalle' : 'un autre toit'} à côté.`
  if (lacks(bench, kind)) return WORDS[kind].lacks
  if (followsWalls) return 'Touchez pour suivre les murs extérieurs, ou glissez pour tracer un rectangle.'
  // The Pencil says nothing of where it is before it touches the glass.
  if (isAway && (kind === 'slab' || kind === 'roof') && canFollow(bench.scene(), kind)) return "Touchez l'intérieur du bâtiment pour suivre ses murs, ou glissez pour tracer un rectangle."
  return WORDS[kind].start
}

const lacks = (bench: Bench, kind: Kind): boolean => (kind === 'slab' || kind === 'roof') && bench.choices()[kind] === null

/** The floor or the roof that is selected: an outline drawn inside it is a hole. */
function plateOf(bench: Bench, kind: Kind): Slab | Roof | null {
  const plate = pierced(bench.scene(), bench.selected())
  return plate?.type === kind && plate.type !== 'footing' ? plate : null
}

/** What an outline makes a hole in: the floor or the roof that is selected, or the one that is already at this height around it. */
function hostOf(bench: Bench, kind: Kind, chosen: Slab | Roof | null, outline: Path): Slab | Roof | null {
  if (chosen && isAround(chosen.outline, outline)) return chosen
  const { project, storey } = bench.scene()
  const choice = kind === 'slab' || kind === 'roof' ? bench.choices()[kind] : null
  if (!choice) return null
  return Object.values(project.elements).find((one): one is Slab | Roof =>
    (one.type === 'slab' || one.type === 'roof') && one.type === kind && one.storey === storey && isAtLevel(project, one, choice.level)
    // A hole can be filled again by something else.
    && isAround(one.outline, outline) && !one.holes.some((hole) => isAround(hole, outline))) ?? null
}

function isAtLevel(project: Project, { top }: Slab | Roof, level: Id): boolean {
  const height = heightOf(project, { level })
  return height === undefined ? top.level === level && !top.offset : Math.abs((heightOf(project, top) ?? Infinity) - height) <= JOINED
}

function isAround(path: Path, outline: Path): boolean {
  const ground = polygonOf(path)
  return ground !== null && flatten(outline, true).every((at) => contains(ground, at, 1e-6))
}

/** The floors or the roofs that a new one would lie in, as they are at its height. */
function platesAt(bench: Bench, kind: Kind): Array<Slab | Roof> {
  if (kind !== 'slab' && kind !== 'roof') return []
  const { project, storey } = bench.scene()
  const all = Object.values(project.elements).filter((one): one is Slab | Roof => one.type === kind && one.storey === storey)
  const choice = bench.choices()[kind]
  if (!choice) return all
  const top = heightOf(project, { level: choice.level })
  const thickness = (assembly: Id) => layersOf(project, find(project.assemblies, assembly)).reduce((sum, { thickness }) => sum + (thickness ?? 0), JOINED)
  return all.filter((one) => {
    const own = heightOf(project, one.top)
    if (own === undefined || top === undefined) return one.top.level === choice.level
    return top > own - thickness(one.assembly) && own > top - thickness(choice.assembly)
  })
}

const sidesOf = (points: readonly Point[]) => points.map((at, i) => gap(at, points[(i + 1) % points.length]!))

/** Whether two outlines have no place in common. */
function areApart(a: Path, b: Path): boolean {
  const outlines = [a, b].flatMap((path) => polygonOf(path) ?? [])
  const sum = (polygons: readonly Polygon[]) => polygons.reduce((total, polygon) => total + area(polygon), 0)
  return sum(union(outlines)) > sum(outlines) - SHARED
}

function elementFrom(bench: Bench, kind: Kind, id: Id, outline: Path): Element | null {
  const [scene, choices] = [bench.scene(), bench.choices()]
  const base = { id, storey: scene.storey, outline }
  switch (kind) {
    case 'slab': return choices.slab && { ...base, type: 'slab', holes: [], assembly: choices.slab.assembly, top: { level: choices.slab.level } }
    case 'roof': return choices.roof && { ...base, type: 'roof', holes: [], assembly: choices.roof.assembly, top: { level: choices.roof.level }, slopes: slopesFor(outline, choices.roof.form ?? 'flat', choices.roof.slope ?? { status: 'unknown' }) }
    case 'footing': return { ...base, type: 'footing', top: lastOf(scene, 'footing')?.top ?? unknownFrom(floorOf(scene).level), depth: choices.footing.depth }
    case 'pillar': case 'lift': {
      const last = lastOf(scene, kind)
      return { ...base, type: kind, base: last?.base ?? floorOf(scene), top: last?.top ?? ceilingOf(scene) }
    }
  }
}
