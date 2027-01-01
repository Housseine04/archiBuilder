import { SITE } from '../core/around'
import type { Command, Correction, Id, OwnThing, Point, Settings, SiteOutline, Surroundings, Value } from '../core/types'
import { find } from '../core/values'
import { middleOfOutline, shifted, type Things } from './changes'
import { PER_METRE } from './constants'
import { toLocal, type Globe } from './frame'
import { creditsOf } from './credits'
import { overlap } from './overlap'
import type { Extract } from './types'

/** Every change of the surroundings, for `apply()`. One list is one gesture, and one step to undo. */

const set = (field: Array<string | number>, to: unknown): Command => ({ do: 'settings', field: ['around', ...field], to })
const given = (value: number): Value => ({ status: 'confirmed', value, origin: { kind: 'architect' } })

/**
 * Another place, or the same one collected again. `label` is its address, when one was searched. `middle` is the middle of the building, in project axes: it goes on the chosen place.
 * What the architect gave for missing heights stays. Collecting again near the same place also keeps the position and what the architect changed: see `carriedTo`.
 */
export function placeAt(extract: Extract, label: string | null, middle: Point, north: number | undefined, before?: Before): Command[] {
  const heights = before?.around.heights ?? { storey: { status: 'unknown' }, building: { status: 'unknown' }, tree: { status: 'unknown' } }
  const kept = before ? carriedTo(extract, before) : null
  const turn = ((90 - (north ?? 90)) * Math.PI) / 180
  const middleAt: Point = [-(middle[0] * Math.cos(turn) - middle[1] * Math.sin(turn)), -(middle[0] * Math.sin(turn) + middle[1] * Math.cos(turn))]
  const around: Surroundings = {
    extract: extract.id,
    at: kept ? [before!.around.at[0] + kept.by[0], before!.around.at[1] + kept.by[1]] : middleAt,
    zero: kept ? before!.around.zero : { status: 'unknown' },
    heights,
    corrections: kept?.corrections ?? {},
    ...(kept && Object.keys(kept.own).length > 0 && { own: kept.own }),
    credits: creditsOf(extract),
  }
  // The sun follows the place.
  return [{ do: 'settings', field: ['around'], to: around }, { do: 'settings', field: ['location'], to: { ...extract.centre, ...(label && { name: label }) } }]
}

/** What is kept when the maps of the same place are collected again. */
export interface Carried {
  /** Where the middle of the maps of before lies in the new ones. */
  by: Point
  corrections: Surroundings['corrections']
  own: NonNullable<Surroundings['own']>
  /** Neighbours that the architect had redrawn and that the new maps do not have. Their outline stays, as a building of the architect, under these names. */
  adopted: Id[]
  /** Changes that are dropped: what they were about is not on the new maps, or is too far from them now. */
  lost: Id[]
  /** Buildings and trees of the architect that are dropped: they stand outside the circle of the new maps, where no gesture reaches them. */
  outside: Id[]
  /** Neighbours of the new maps that took a change although another building shares the place of before with them: the maps cut it in several. */
  split: Id[]
}

/** The surroundings of before: what the architect changed, the middle of their maps, and the maps themselves while their file is still there. */
export interface Before {
  around: Surroundings
  centre: Globe
  maps?: Things | undefined
}

/**
 * What the architect changed, in the axes of the new maps. Null when they are those of another place, where nothing of it is kept.
 * A neighbour or a tree that comes back under another name, as when simple volumes give way to real ones, is known by its place and keeps its changes.
 * What kept its name is the same thing as before: it never takes the change of another one.
 * A change of something that the new maps do not have has nothing left to change and is dropped, unless it is an outline, which stands by itself.
 */
export function carriedTo(extract: Pick<Extract, 'centre' | 'radius'> & Things, before: Before): Carried | null {
  const by = toLocal(extract.centre)(before.centre)
  if (Math.hypot(...by) >= SAME_PLACE) return null
  const step: Point = [cm(by[0]), cm(by[1])]
  const moved = (outline: SiteOutline) => stepped(outline, step)
  const isNear = (outline: SiteOutline) => outline.every(({ outer }) => outer.every((at) => Math.max(...at.map(Math.abs)) <= SITE.reach))
  /** As the gestures count it: a tree by its place, a building by the middle of what it covers. */
  const isCovered = (thing: OwnThing) => Math.hypot(...('outline' in thing ? middleOfOutline(thing.outline) : thing.at)) <= extract.radius && ('at' in thing || isNear(thing.outline))
  const onMaps = new Set([...extract.neighbours, ...extract.trees].map(({ id }) => id))
  const kept: Carried = { by, corrections: {}, own: {}, adopted: [], lost: [], outside: [], split: [] }
  for (const [id, thing] of Object.entries(before.around.own ?? {})) {
    const there: OwnThing = 'outline' in thing ? { ...thing, outline: moved(thing.outline) } : { ...thing, at: rounded([thing.at[0] + step[0], thing.at[1] + step[1]]) }
    if (isCovered(there)) kept.own[id] = there
    else kept.outside.push(id)
  }
  const changes = Object.entries(before.around.corrections).map(([id, { outline, ...rest }]) => ({ id, rest, redrawn: outline && moved(outline) }))
  const gone: typeof changes = []
  for (const change of changes) {
    const { id, rest, redrawn } = change
    if (redrawn && !isNear(redrawn)) kept.lost.push(id)
    else if (onMaps.has(id)) kept.corrections[id] = { ...rest, ...(redrawn && { outline: redrawn }) }
    else gone.push(change)
  }
  const named = new Set(before.maps && [...before.maps.neighbours, ...before.maps.trees].map(({ id }) => id))
  const renamed: Things = { neighbours: extract.neighbours.filter(({ id }) => !named.has(id)), trees: extract.trees.filter(({ id }) => !named.has(id)) }
  for (const { id, rest, redrawn } of gone) {
    const same = before.maps && sameAt(renamed, before.maps, id, step, (other) => !Object.hasOwn(kept.corrections, other))
    if (same) {
      kept.corrections[same.id] = { ...rest, ...(redrawn && { outline: redrawn }) }
      if (same.isPart) kept.split.push(same.id)
    } else if (redrawn && !rest.hidden && Object.keys(kept.own).length < SITE.own && isCovered({ outline: redrawn })) {
      let adopted = `${SITE.prefix}${id}`
      while (Object.hasOwn(kept.own, adopted)) adopted += '-'
      kept.own[adopted] = { outline: redrawn, ...(rest.height !== undefined && { height: rest.height }) }
      kept.adopted.push(adopted)
    } else kept.lost.push(id)
  }
  return kept
}

/** Two outlines that cover this share of each other are the same building. */
const SAME_BUILDING = 0.5
/** Another building that covers this share of the place of before is a part of what stood there. */
const PART = 0.25
/** Two trees this near, in metres, are the same one. */
const SAME_TREE = 1

/**
 * What stands, among the things that the new maps name differently, at the place of a neighbour or a tree of the maps of before. `by` leads from their axes to the new ones.
 * `isPart` says that it only stands on a part of that place, beside another one.
 */
function sameAt(renamed: Things, before: Things, id: Id, by: Point, isFree: (id: Id) => boolean): { id: Id; isPart: boolean } | undefined {
  const tree = before.trees.find((one) => one.id === id)
  if (tree) {
    const at: Point = [tree.at[0] + by[0], tree.at[1] + by[1]]
    const near = renamed.trees.filter((one) => isFree(one.id)).map((one) => ({ id: one.id, far: Math.hypot(one.at[0] - at[0], one.at[1] - at[1]) })).sort((a, b) => a.far - b.far)[0]
    return near && near.far <= SAME_TREE ? { id: near.id, isPart: false } : undefined
  }
  const was = before.neighbours.find((one) => one.id === id)
  if (!was || was.footprint.length === 0) return undefined
  const there = shifted(was.footprint, by)
  const shares = renamed.neighbours.filter((one) => one.footprint.length > 0).map((one) => ({ id: one.id, of: overlap(there, one.footprint).share, by: overlap(one.footprint, there).share }))
  let best: { id: Id; share: number } | undefined
  for (const one of shares) {
    const share = Math.min(one.of, one.by)
    if (isFree(one.id) && share > (best?.share ?? SAME_BUILDING)) best = { id: one.id, share }
  }
  return best && { id: best.id, isPart: shares.some((one) => one.id !== best.id && one.of >= PART) }
}

/** What to tell the architect once the maps are collected again, or null when every change found its place. */
export function carriedNote({ adopted, lost, outside, split, own }: Pick<Carried, 'adopted' | 'lost' | 'outside' | 'split' | 'own'>): string | null {
  const open = adopted.filter((id) => find(own, id)?.height === undefined).length
  const said = [
    ...(lost.length === 1 ? ['Un de vos changements ne retrouve pas son voisin ou son arbre sur les nouvelles cartes : il est retiré.'] : []),
    ...(lost.length > 1 ? [`${lost.length} de vos changements ne retrouvent pas leur voisin ou leur arbre sur les nouvelles cartes : ils sont retirés.`] : []),
    ...(split.length === 1 ? ["Un voisin que vous aviez changé est en plusieurs bâtiments sur les nouvelles cartes : votre changement n'en suit qu'un. Vérifiez-le sur le plan du site."] : []),
    ...(split.length > 1 ? [`${split.length} voisins que vous aviez changés sont en plusieurs bâtiments sur les nouvelles cartes : chaque changement n'en suit qu'un. Vérifiez-les sur le plan du site.`] : []),
    ...(outside.length === 1 ? ['Un bâtiment ou un arbre que vous aviez ajouté est hors de la zone des nouvelles cartes : il est retiré.'] : []),
    ...(outside.length > 1 ? [`${outside.length} bâtiments ou arbres que vous aviez ajoutés sont hors de la zone des nouvelles cartes : ils sont retirés.`] : []),
    ...(adopted.length === 1 ? ["Un voisin que vous aviez redessiné n'est plus sur les cartes : son contour reste, comme un bâtiment ajouté par vous."] : []),
    ...(adopted.length > 1 ? [`${adopted.length} voisins que vous aviez redessinés ne sont plus sur les cartes : leurs contours restent, comme des bâtiments ajoutés par vous.`] : []),
    ...(open > 0 ? ["La hauteur que la carte donnait n'est pas reprise : elle est à donner."] : []),
  ]
  return said.length > 0 ? said.join(' ') : null
}

/** What to tell the architect when the maps of another place take those of before: what was changed there is not taken along. Null when nothing was. */
export const leftNote = ({ corrections, own }: Surroundings): string | null =>
  (Object.keys(corrections).length + Object.keys(own ?? {}).length > 0
    ? `Ce lieu est à ${SAME_PLACE} m ou plus du précédent : ce que vous aviez changé aux alentours n'y est pas repris. « Annuler » ramène le lieu précédent, avec vos changements.`
    : null)

const cm = (value: number) => Math.round(value * PER_METRE) / PER_METRE + 0
const rounded = ([x, y]: Point): Point => [cm(x), cm(y)]
/** Somewhere else, still to the centimetre. */
const stepped = (outline: SiteOutline, by: Point): SiteOutline => shifted(outline, by).map(({ outer, holes }) => ({ outer: outer.map(rounded), holes: holes.map((hole) => hole.map(rounded)) }))

/** A building that stays within this distance was not moved to another place. */
const SAME_PLACE = 250

/** The building moved and turned on its plot, in one gesture. Without a north, its direction stays as it is, or stays a question. */
export const standAt = (at: Point, north: number | null): Command[] =>
  [set(['at'], at), ...(north === null ? [] : [{ do: 'settings' as const, field: ['north'], to: given(((north % 360) + 360) % 360) }])]

export const giveZero = (height: number): Command[] => [set(['zero'], given(height))]
/** Null makes it unknown again. */
export const giveHeight = (field: keyof Surroundings['heights'], height: number | null): Command[] => [set(['heights', field], height === null ? { status: 'unknown' } : given(height))]

const NONE: Correction = {}
const ownOf = ({ own }: Surroundings, id: Id): OwnThing | undefined => (own ? find(own, id) : undefined)
const changeOf = (around: Surroundings, id: Id): Correction => find(around.corrections, id) ?? NONE
/**
 * One part of what the architect changed of a neighbour or a tree of the maps. Each part is written alone: what another device changed
 * of the same one meanwhile stays. Undefined takes the part away, and the whole correction with its last part.
 */
const part = <K extends keyof Correction>(id: Id, name: K, to: Correction[K]): Command => set(['corrections', id, name], to)
const onMaps = (around: Surroundings, ids: readonly Id[]) => ids.filter((id) => !ownOf(around, id))

/** Not shown any more. What else was changed of them is kept for `showAgain`. What the architect added is removed instead. */
export const hide = (around: Surroundings, ids: readonly Id[]): Command[] => onMaps(around, ids).map((id) => part(id, 'hidden', true))
export const showAgain = (around: Surroundings, ids: readonly Id[]): Command[] => onMaps(around, ids).map((id) => part(id, 'hidden', undefined))
/** The height of a neighbour or a tree, of the maps or drawn by the architect. */
export const correct = (around: Surroundings, id: Id, height: number): Command[] => [ownOf(around, id) ? set(['own', id, 'height'], height) : part(id, 'height', height)]
/** The height is what the maps say again, or what the rule for missing heights says. */
export const forgetHeight = (around: Surroundings, id: Id): Command[] => [ownOf(around, id) ? set(['own', id, 'height'], undefined) : part(id, 'height', undefined)]
/** Everything of them as the map gives it again: shown, with its outline, its place, its height and its real faces. */
export const restore = (ids: readonly Id[]): Command[] => ids.map((id) => set(['corrections', id], undefined))

/**
 * The outline of a neighbour as the architect wants it. On one of the maps it takes the place of theirs, wherever it was moved.
 * Only a move that was seen is taken away: one made on another device meanwhile is then refused in words, instead of being lost.
 */
export const redraw = (around: Surroundings, id: Id, outline: SiteOutline): Command[] =>
  (ownOf(around, id) ? [set(['own', id, 'outline'], outline)] : [...(changeOf(around, id).moved ? [part(id, 'moved', undefined)] : []), part(id, 'outline', outline)])

/** A neighbour or a tree moved whole. One of the maps that keeps its outline only remembers how far it went, so that its real faces go with it. */
export function shift(around: Surroundings, id: Id, by: Point): Command[] {
  if (by[0] === 0 && by[1] === 0) return []
  const to = ([x, y]: Point) => rounded([x + by[0], y + by[1]])
  const thing = ownOf(around, id)
  if (thing) return ['outline' in thing ? set(['own', id, 'outline'], stepped(thing.outline, by)) : set(['own', id, 'at'], to(thing.at))]
  const change = changeOf(around, id)
  if (change.outline) return [part(id, 'outline', stepped(change.outline, by))]
  const moved = to(change.moved ?? [0, 0])
  return [part(id, 'moved', moved[0] === 0 && moved[1] === 0 ? undefined : moved)]
}

/** A name that nothing has yet, for a building or a tree of the architect. */
export function ownId(around: Surroundings): Id {
  for (;;) {
    const id = `${SITE.prefix}${crypto.randomUUID().slice(0, 8)}`
    if (!ownOf(around, id)) return id
  }
}

/** A building or a tree that the maps do not have, or that is planned. */
export const add = (id: Id, thing: OwnThing): Command[] => [set(['own', id], thing)]
/** Only what the architect added can be removed. What the maps gave is hidden. */
export const remove = (around: Surroundings, id: Id): Command[] => (ownOf(around, id) ? [set(['own', id], undefined)] : [])
/** The land of the project keeps the height of level 0,00 that was given with them. */
export const removeSurroundings = ({ around, ground }: Pick<Settings, 'around' | 'ground'> = {}): Command[] =>
  [...(ground && around && around.zero.status !== 'unknown' ? [{ do: 'settings' as const, field: ['ground', 'zero'], to: around.zero }] : []), set([], undefined)]
