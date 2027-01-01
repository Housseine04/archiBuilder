import { changed, shapeFrom } from '../../around/changes'
import { isHidden, standingOf } from '../../around/heights'
import { GROUND_KINDS, type Extract, type HeightFrom } from '../../around/types'
import type { Id, Point, Surroundings } from '../../core/types'
import type { Polygon } from '../../plan/polygon'
import { COLOUR, FONT } from '../draft/constants'
import { paintOverlay } from '../draft/overlay'
import { barOf, toScreen, type Size, type View } from '../draft/view'
import { GROUND, HANDLE, TREE } from './constants'
import { handleOf, middleAt, standing, type Placement, type Placing } from './placing'
import type { Over } from './site-hand'

/** How a neighbour is drawn, by what is known of its height. The legend shows the same. */
export const FILL: Record<HeightFrom | 'hidden', { fill: string | null; line: string; dash?: readonly number[] }> = {
  measured: { fill: '#d5d1c6', line: '#8b8a81' },
  architect: { fill: '#d5d1c6', line: COLOUR.accent },
  storeys: { fill: '#ead9b9', line: '#a98f5f' },
  rule: { fill: '#ead9b9', line: '#a98f5f' },
  unknown: { fill: null, line: COLOUR.incomplete, dash: [4, 3] },
  hidden: { fill: null, line: '#a7a396', dash: [2, 4] },
}

/** Everything that does not move, in metres. */
export interface SitePicture {
  grounds: Array<{ path: Path2D; colour: string }>
  neighbours: Array<{ path: Path2D; look: (typeof FILL)[HeightFrom] }>
  trees: Path2D
  /** Those that the architect added or moved. */
  givenTrees: Path2D
  hiddenTrees: Path2D
}

export function trace(polygons: readonly Polygon[]): Path2D {
  const path = new Path2D()
  for (const ring of polygons.flatMap(({ outer, holes }) => [outer, ...holes])) {
    ring.forEach(([x, y], i) => (i === 0 ? path.moveTo(x, y) : path.lineTo(x, y)))
    path.closePath()
  }
  return path
}

const ORDER = ['green', 'pavement', 'street', 'water'] as const

export function sitePicture(extract: Extract, around: Surroundings): SitePicture {
  const { grounds } = extract
  const { neighbours, trees } = changed(extract, around)
  // What the architect drew, redrew or moved has the line of what the architect gave, whatever is known of its height.
  const isGiven = (id: Id) => !isHidden(around, id) && shapeFrom(around, id) === 'architect'
  const looks = new Map<string, { look: (typeof FILL)[HeightFrom]; polygons: Polygon[] }>()
  for (const one of neighbours) {
    const from = isHidden(around, one.id) ? 'hidden' : standingOf(one, around).from
    const look = isGiven(one.id) ? { ...FILL[from], line: FILL.architect.line } : FILL[from]
    const same = looks.get(`${from} ${look.line}`) ?? { look, polygons: [] }
    same.polygons.push(...one.footprint)
    looks.set(`${from} ${look.line}`, same)
  }
  const ring = (path: Path2D, [x, y]: Point) => {
    path.moveTo(x + TREE, y)
    path.arc(x, y, TREE, 0, Math.PI * 2)
  }
  const [shown, given, hidden] = [new Path2D(), new Path2D(), new Path2D()]
  for (const { id, at } of trees) ring(isHidden(around, id) ? hidden : isGiven(id) ? given : shown, at)
  return {
    grounds: ORDER.filter((kind) => GROUND_KINDS.includes(kind)).map((kind) => ({ colour: GROUND[kind], path: trace(grounds.filter((one) => one.kind === kind).map(({ area }) => area)) })),
    neighbours: [...looks.values()].map(({ look, polygons }) => ({ look, path: trace(polygons) })),
    trees: shown, givenTrees: given, hiddenTrees: hidden,
  }
}

export interface SiteScene {
  picture: SitePicture
  extract: Extract
  around: Surroundings
  footprint: readonly Polygon[]
  placement: Placement
  /** While a gesture goes on. */
  placing: Placing | null
  /** What follows the hand on a neighbour or a tree, and the handles of the one that is selected. */
  over: Over
  selected: Id | null
  /** The north is not known: the building is only placed for now. */
  isOpen: boolean
}

export function paintSite(pen: CanvasRenderingContext2D, scene: SiteScene, view: View, size: Size): void {
  const { picture, extract, footprint, placement, placing, selected, isOpen } = scene
  const { scale } = view
  pen.fillStyle = COLOUR.sheet
  pen.fillRect(0, 0, size.width, size.height)
  pen.save()
  pen.transform(scale, 0, 0, -scale, view.x, view.y)
  pen.lineJoin = 'round'
  const draw = (path: Path2D, fill: string | null, line: string | null, width = 0.8, dash: readonly number[] = []) => {
    if (fill) {
      pen.fillStyle = fill
      pen.fill(path, 'nonzero')
    }
    if (!line) return
    pen.strokeStyle = line
    pen.lineWidth = width / scale
    pen.setLineDash(dash.map((length) => length / scale))
    pen.stroke(path)
  }
  for (const { path, colour } of picture.grounds) draw(path, colour, null)
  // Where the maps end: nothing is moved or added further.
  const end = new Path2D()
  end.arc(0, 0, extract.radius, 0, Math.PI * 2)
  draw(end, null, COLOUR.quiet, 1, [2, 5])
  for (const { path, look } of picture.neighbours) draw(path, look.fill, look.line, 0.8, look.dash)
  draw(picture.trees, 'rgb(150 170 120 / .35)', '#8c9a72', 0.8)
  draw(picture.givenTrees, 'rgb(150 170 120 / .35)', FILL.architect.line, 0.8)
  draw(picture.hiddenTrees, null, FILL.hidden.line, 0.8, FILL.hidden.dash)

  const { neighbours, trees } = changed(extract, scene.around)
  const chosen = neighbours.find(({ id }) => id === selected)
  const tree = trees.find(({ id }) => id === selected)
  if (chosen) draw(trace(chosen.footprint), 'rgb(31 90 71 / .16)', COLOUR.accent, 2.4)
  const at = scene.over.tree ?? tree?.at
  if (at) {
    const ring = new Path2D()
    ring.arc(...at, TREE, 0, Math.PI * 2)
    draw(ring, scene.over.tree ? 'rgb(31 90 71 / .16)' : null, COLOUR.accent, 2.4)
  }
  if (placing) draw(trace(standing(footprint, placement)), null, COLOUR.quiet, 1, [5, 4])
  const now = placing?.to ?? placement
  draw(trace(standing(footprint, now)), 'rgb(31 90 71 / .22)', isOpen ? COLOUR.incomplete : COLOUR.ink, 2, isOpen ? [7, 4] : [])
  if (placing?.along) draw(trace([{ outer: placing.along, holes: [] }]), null, COLOUR.accent, 3)
  pen.restore()

  if (footprint.length > 0) paintHandle(pen, scene, now, view)
  paintOverlay(pen, scene.over, view, scene.over.tip, [])
  paintFrame(pen, view, size)
}

/** The ring that turns the building, joined to its middle. */
function paintHandle(pen: CanvasRenderingContext2D, { footprint, placing }: SiteScene, now: Placement, view: View) {
  const [[mx, my], [hx, hy]] = [toScreen(view, middleAt(footprint, now)), toScreen(view, handleOf(footprint, now, HANDLE.away / view.scale))]
  pen.strokeStyle = COLOUR.accent
  pen.lineWidth = 1.2
  pen.setLineDash([])
  pen.beginPath()
  pen.moveTo(mx, my)
  pen.lineTo(hx, hy)
  pen.stroke()
  pen.beginPath()
  pen.arc(hx, hy, HANDLE.radius, 0, Math.PI * 2)
  pen.fillStyle = placing?.grip === 'turn' ? COLOUR.accent : COLOUR.sheet
  pen.fill()
  pen.stroke()
  // Two short arrows around the ring.
  pen.strokeStyle = placing?.grip === 'turn' ? COLOUR.sheet : COLOUR.accent
  pen.beginPath()
  pen.arc(hx, hy, 5, -2.4, 1.2)
  pen.stroke()
  pen.beginPath()
  pen.moveTo(hx + 5.2, hy + 2)
  pen.lineTo(hx + 1.8, hy + 4.7)
  pen.lineTo(hx + 5.4, hy + 6.6)
  pen.stroke()
  if (placing) paintFigure(pen, placing, [mx, my])
}

/** What the gesture does, beside the building, before the hand lets go. */
function paintFigure(pen: CanvasRenderingContext2D, { grip, moved, turned, along }: Placing, [x, y]: readonly [number, number]) {
  const text = grip === 'move' ? `${moved.toFixed(2).replace('.', ',')} m` : `${Math.abs(turned).toFixed(1).replace('.', ',')}° ${turned < 0 ? 'vers la droite' : 'vers la gauche'}${along ? ', parallèle au mur voisin' : ''}`
  pen.font = `500 16px ${FONT}`
  const wide = pen.measureText(text).width + 20
  pen.fillStyle = COLOUR.ink
  pen.fillRect(x - wide / 2, y - 15, wide, 30)
  pen.fillStyle = COLOUR.sheet
  pen.textAlign = 'center'
  pen.textBaseline = 'middle'
  pen.fillText(text, x, y + 1)
}

/** North is always up here. The scale bar is a round length. */
function paintFrame(pen: CanvasRenderingContext2D, { scale }: View, { height }: Size) {
  // Above the credits, on two lines on a narrow screen.
  const [left, bottom] = [20, height - 52]
  const length = barOf(scale, 140)
  pen.strokeStyle = pen.fillStyle = COLOUR.ink
  pen.lineWidth = 1.2
  pen.setLineDash([])
  pen.beginPath()
  pen.moveTo(left, bottom - 5)
  pen.lineTo(left, bottom)
  pen.lineTo(left + length * scale, bottom)
  pen.lineTo(left + length * scale, bottom - 5)
  pen.stroke()
  pen.font = `400 13px ${FONT}`
  pen.textAlign = 'left'
  pen.textBaseline = 'alphabetic'
  pen.fillText(`${String(length).replace('.', ',')} m`, left, bottom - 10)
  pen.beginPath()
  pen.moveTo(left + 8, 52)
  pen.lineTo(left + 8, 20)
  pen.moveTo(left + 3, 28)
  pen.lineTo(left + 8, 19)
  pen.lineTo(left + 13, 28)
  pen.stroke()
  pen.textAlign = 'center'
  pen.fillText('N', left + 8, 68)
}
