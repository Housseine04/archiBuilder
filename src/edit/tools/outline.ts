import { crossesItself } from '../../core/geometry'
import type { Element, Id, Path, Point, Roof, Slab } from '../../core/types'
import { find, heightOf, known, layersOf } from '../../core/values'
import { area, type Polygon } from '../../plan'
import { union } from '../../plan/arrangement'
import { contains } from '../../plan/polygon'
import { polygonOf } from '../../plan/rooms'
import { ghost, ghostsOf, measure } from '../ghost'
import { ceilingOf, floorOf, lastOf, unknownFrom } from '../heights'
import { JOINED } from '../limits'
import { dot, from as going, gap, minus } from '../plane'
import { canFollow, followed, isCovered } from '../shell'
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
  const trace = createTrace(bench, { least: 3, stroke: 'box' })
  const words = WORDS[kind]
  /** Typed sides of the rectangle under the hand. */
  let typed: { width?: number; depth?: number } = {}

  const plate = () => plateOf(bench, kind)
  /** Where an outline is a hole: what is selected first, then all that lies at the same height. */
  const plates = () => [...new Set([...[plate()].flatMap((one) => one ?? []), ...platesAt(bench, kind)])]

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
  function around(): Point[] | null {
    const at = trace.held()?.at
    const choice = kind === 'slab' || kind === 'roof' ? bench.choices()[kind] : null
    if (!at || !choice || trace.points().length > 0 || plate() || (kind !== 'slab' && kind !== 'roof') || isCovered(bench.scene(), at, kind)) return null
    return followed(bench.scene(), at, kind, choice.level)
  }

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
    if (host) {
      const isApart = host.holes.every((hole) => areApart(outline, hole))
      return isApart ? { elements: [{ ...host, holes: [...host.holes, outline] }], label: 'Percer une trémie', isHole: true } : { problem: HOLES_MEET }
    }
    const element = elementFrom(bench, kind, id, outline)
    return element ? { elements: [element], label: `Tracer ${words.it}`, isHole: false } : { problem: words.lacks }
  }

  function keep(points: readonly Point[]) {
    typed = {}
    const made = make(points, bench.id(kind))
    if ('problem' in made) return bench.refuse(made.problem)
    if (!bench.put(made.label, made.elements)) return
    trace.clear()
    bench.select([made.elements[0]!.id])
  }

  function finish() {
    if (trace.points().length >= 3) keep(trace.points())
    else trace.clear()
  }

  return {
    view(): View {
      const rect = box()
      const wanted = rect ?? post() ?? (trace.ahead().length > 2 ? trace.ahead() : null)
      const made = wanted && make(wanted, `new-${kind}`)
      const problem = made && 'problem' in made ? made.problem : undefined
      const { overlay, entries } = trace.view()
      const ghosts = made && wanted ? ('problem' in made ? [ghost([[...wanted]], true)] : ghostsOf(bench.scene(), made.elements)) : []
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
      if (isDrawing) return { isDrawing, overlay: [...ghosts, ...overlay], entries, refusal: problem === TOO_FLAT || problem === words.lacks ? undefined : problem, hint: hintWhile(trace.points().length) }
      const ring = around()
      const walls: Overlay[] = ring ? [ghost([ring])] : []
      return { isDrawing, overlay: [...ghosts, ...walls, ...overlay], entries, refusal: problem, hint: hintBefore(bench, kind, ring !== null, trace.held() === null, plates().length > 0, wanted !== null) }
    },
    hover: trace.hover,
    down: trace.down,
    move: trace.move,
    up(touch) {
      const [rect, placed, ring] = [box(), post(), around()]
      const given = trace.up(touch)
      if (typeof given === 'object') {
        if (rect) keep(rect)
      } else if (given === 'closed') keep(trace.points())
      else if (given === 'finished') finish()
      else if (given === 'point' && trace.points().length === 1) {
        const points = placed ?? ring
        if (points) {
          trace.clear()
          keep(points)
        } else if (plates().length === 0 && lacks(bench, kind)) {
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
      if (rect) keep(rect)
      return null
    },
    finish,
    back: trace.back,
    changed() {},
  }
}

const hintWhile = (count: number) => (count < 3 ? "Touchez l'angle suivant." : "Touchez l'angle suivant, ou le premier pour fermer le contour.")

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
  const [id, ...others] = bench.selected()
  const element = id === undefined || others.length > 0 ? undefined : find(bench.scene().project.elements, id)
  return element?.type === kind && (element.type === 'slab' || element.type === 'roof') ? element : null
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
    case 'roof': return choices.roof && { ...base, type: 'roof', holes: [], assembly: choices.roof.assembly, top: { level: choices.roof.level }, slopes: {} }
    case 'footing': return { ...base, type: 'footing', top: lastOf(scene, 'footing')?.top ?? unknownFrom(floorOf(scene).level), depth: choices.footing.depth }
    case 'pillar': case 'lift': {
      const last = lastOf(scene, kind)
      return { ...base, type: kind, base: last?.base ?? floorOf(scene), top: last?.top ?? ceilingOf(scene) }
    }
  }
}
