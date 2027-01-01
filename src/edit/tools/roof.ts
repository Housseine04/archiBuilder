import type { Id, Roof, RoofOpening } from '../../core/types'
import { find } from '../../core/values'
import { contains } from '../../plan/polygon'
import { given } from '../change'
import { STILL } from '../limits'
import { gap, nearest, nearestOn } from '../plane'
import { figuresOfOpening, figuresOfSides, NAMES, type Figure } from '../roof-figures'
import { moved, newProblem, openingMarks, outlineOf, placed } from '../roof-openings'
import { sidesOf, slopeMarks, type Side } from '../roofs'
import type { Bench, MakeTool, View } from '../tool'
import type { Overlay, Touch } from '../types'
import { outlineTool } from './outline'

type Kind = RoofOpening['kind']

/** What the hand holds, since it touched the plan. */
type Hold =
  | { kind: 'side'; side: number; press: Touch }
  | { kind: 'place'; id: Id; press: Touch }
  | { kind: 'move'; id: Id; press: Touch }

/**
 * Roofs are drawn by their outline, as floors are. Then the sides of the one that is selected get their slopes, and its slopes their
 * windows and dormers.
 */
export const roofTool: MakeTool = (bench) => {
  const outline = outlineTool('roof')(bench)
  let of: Id | null = null
  let side: number | null = null
  let opening: Id | null = null
  let hold: Hold | null = null
  let hand: Touch | null = null

  /** The roof that is selected. What was chosen on another one is forgotten. */
  function host(): Roof | null {
    const roof = hostOf(bench)
    if (roof?.id !== of) {
      of = roof?.id ?? null
      side = opening = hold = null
    }
    if (side !== null && roof && side >= sidesOf(roof).length) side = null
    if (opening !== null && !roof?.openings?.some(({ id }) => id === opening)) opening = null
    return roof
  }
  const isStill = (press: Touch) => !hand || gap(press.at, hand.at) <= hand.reach * STILL
  const draws = () => bench.choices().roof?.draws ?? 'hole'

  /** The roof with what the hand is giving, before it lets go. */
  function wanted(roof: Roof): { roof: Roof; does: string; id?: Id } | { problem: string } | null {
    if (!hold || !hand) return null
    if (hold.kind === 'side') return hold.side === side && isStill(hold.press) ? toggled(roof, side, bench) : null
    const made = hold.kind === 'move' ? moved(bench, roof, hold, hand) : placed(bench, roof, draws() as Kind, hold, isStill(hold.press) ? null : hand)
    if (made === null || 'problem' in made) return made
    const openings = roof.openings ?? []
    const next = { ...roof, openings: hold.kind === 'move' ? openings.map((one) => (one.id === made.id ? made : one)) : [...openings, made] }
    const problem = newProblem(bench.scene().project, roof, next)
    return problem ? { problem } : { roof: next, does: `${hold.kind === 'move' ? 'Déplacer' : 'Placer'} ${NAMES[made.kind]}`, id: made.id }
  }

  const figures = (roof: Roof): Figure[] => {
    const own = roof.openings?.find(({ id }) => id === opening)
    return own ? figuresOfOpening(own, bench) : figuresOfSides(roof, side, bench)
  }

  return {
    view(): View {
      const [roof, drawing] = [host(), outline.view()]
      if (!roof || drawing.isDrawing) return drawing
      const { project } = bench.scene()
      const next = wanted(roof)
      const shown = next && 'roof' in next ? next.roof : roof
      const held = shown.openings?.find(({ id }) => id === (next && 'id' in next ? next.id : opening))
      const sides = sidesOf(roof)
      return {
        isDrawing: false,
        overlay: [
          ...(hold || draws() !== 'hole' ? [] : drawing.overlay), ...slopeMarks(project, shown),
          ...(side === null ? [] : [{ kind: 'line', points: [sides[side]!.from, sides[side]!.to], closed: false, look: 'selected' } satisfies Overlay]),
          ...(held ? openingMarks(bench, shown, held) : []),
        ],
        entries: hold ? [] : figures(roof).map(({ field, label, unit, value }) => ({ field, label, unit, value })),
        refusal: next && 'problem' in next && !(hold?.kind === 'place' && isStill(hold.press)) ? next.problem : undefined,
        hint: hintFor(roof, side, held, draws(), drawing.hint),
      }
    },
    hover(touch) {
      hand = touch
      outline.hover(touch)
    },
    down(touch) {
      const roof = host()
      hand = touch
      hold = roof && !outline.view().isDrawing ? holdAt(bench, roof, draws(), touch) : null
      if (!hold) outline.down(touch)
    },
    move(touch) {
      hand = touch
      if (hold?.kind === 'side' && gap(hold.press.at, touch.at) > touch.reach) {
        // The hand leaves the side: it draws.
        const { press } = hold
        hold = placing(bench, draws(), press)
        if (!hold) outline.down(press)
      }
      if (!hold) outline.move(touch)
    },
    up(touch) {
      hand = touch
      const [roof, last] = [host(), hold]
      if (!roof || !last) return outline.up(touch)
      const next = wanted(roof)
      hold = null
      if (last.kind === 'side') [side, opening] = [last.side, null]
      if (last.kind === 'move') [side, opening] = [null, last.id]
      if (!next) return
      if ('problem' in next) return bench.refuse(next.problem)
      if (bench.put(next.does, [next.roof]) && next.id !== undefined) [side, opening] = [null, next.id]
    },
    abandon() {
      hold = null
      outline.abandon()
    },
    type(field, value) {
      const roof = host()
      if (!roof || outline.view().isDrawing) return outline.type(field, value)
      const figure = figures(roof).find((one) => one.field === field)
      if (!figure) return null
      const next = figure.set(roof, value)
      const problem = opening === null ? null : newProblem(bench.scene().project, roof, next)
      if (problem !== null || !bench.put(figure.does, [next])) return problem
      const { roof: choice } = bench.choices()
      if (field === 'slope' && choice) bench.choose({ roof: { ...choice, slope: given(value) } })
      return null
    },
    chosen: outline.chosen,
    finish: outline.finish,
    back() {
      if (hold || opening !== null || side !== null) {
        hold = opening = side = null
        return true
      }
      return outline.back()
    },
    changed() {
      outline.changed()
    },
  }
}

function hostOf(bench: Bench): Roof | null {
  const [id, ...others] = bench.selected()
  const element = id === undefined || others.length > 0 ? undefined : find(bench.scene().project.elements, id)
  return element?.type === 'roof' ? element : null
}

/** What is under the hand: an opening, the middle part of a side, or a slope where something is to be placed. Null where a new outline starts. */
function holdAt(bench: Bench, roof: Roof, draws: Kind | 'hole', press: Touch): Hold | null {
  const { project } = bench.scene()
  const own = roof.openings?.findLast((one) => {
    const ring = outlineOf(project, roof, one)
    return ring && (contains({ outer: ring, holes: [] }, press.at) || ring.some((at, i) => nearestOn(press.at, at, ring[(i + 1) % ring.length]!).gap <= press.reach))
  })
  if (own) return { kind: 'move', id: own.id, press }
  const near = nearest(sidesOf(roof).filter(({ from, to }) => [from, to].every((end) => gap(end, press.at) > press.reach)), press.reach, ({ from, to }: Side) => nearestOn(press.at, from, to).gap)
  if (near) return { kind: 'side', side: near.index, press }
  return placing(bench, draws, press)
}

const placing = (bench: Bench, draws: Kind | 'hole', press: Touch): Hold | null =>
  (draws === 'hole' ? null : { kind: 'place', id: bench.id(draws === 'window' ? 'roof-window' : 'dormer'), press })

/** A gable gets a slope, with the one that the architect gave last. A side with a slope becomes a gable. */
function toggled(roof: Roof, side: number, bench: Bench): { roof: Roof; does: string } {
  const { [side]: own, ...others } = roof.slopes
  return own ? { roof: { ...roof, slopes: others }, does: 'Faire un pignon' } : { roof: { ...roof, slopes: { ...others, [side]: bench.choices().roof?.slope ?? { status: 'unknown' } } }, does: 'Donner une pente' }
}

function hintFor(roof: Roof, side: number | null, opening: RoofOpening | undefined, draws: Kind | 'hole', hint: string): string {
  if (opening) return `Glissez ${NAMES[opening.kind]} dans son versant, ou donnez ses mesures.`
  if (side !== null) return roof.slopes[side] ? 'Donnez la pente de ce côté, ou touchez-le encore pour en faire un pignon.' : 'Touchez encore ce côté pour lui donner une pente.'
  if (draws !== 'hole') return Object.keys(roof.slopes).length > 0 ? `Glissez dans un versant pour placer ${NAMES[draws]}.` : 'Touchez un côté du toit pour lui donner une pente.'
  return Object.keys(roof.slopes).length > 0 ? hint : `Touchez un côté du toit pour lui donner une pente. ${hint}`
}
