import { metres } from '../../core/french'
import type { Command, Item } from '../../core/types'
import { clean } from '../../core/values'
import { modelOf, sizeOf } from '../../library'
import type { Mine } from '../keep'
import { setAll } from './common'

type Made = Pick<Item, 'model' | 'variant' | 'colour' | 'scale'>
export type Axis = 0 | 1 | 2
const AXES: readonly Axis[] = [0, 1, 2]

/** Width, depth and height as they are in the project. Null when the library does not know the object. */
export function sizeIn({ model: id, variant, scale = [1, 1, 1] }: Made): [number, number, number] | null {
  const model = modelOf(id)
  const size = model && sizeOf(model, variant)
  return size ? [clean(size[0] * scale[0]), clean(size[1] * scale[1]), clean(size[2] * scale[2])] : null
}

/** "2,40 × 0,95 m", seen from above. */
export function sizeText(item: Made): string {
  const size = sizeIn(item)
  return size ? `${metres(size[0]).slice(0, -2)} × ${metres(size[1])}` : ''
}

/** What makes an object as large as this. Null for its natural size. */
function scaleFor(model: string, variant: string | undefined, size: readonly (number | null)[]): Item['scale'] | null {
  const natural = sizeOf(modelOf(model)!, variant)
  const scale = AXES.map((axis) => (size[axis] === null ? 1 : clean(size[axis]! / natural[axis]))) as [number, number, number]
  return scale.every((one) => one === 1) ? null : scale
}

export function resize(items: readonly Item[], axis: Axis, metres: number): Command[] {
  return items.flatMap((item) => {
    const size = sizeIn(item)
    return size ? setAll('elements', [item], ['scale'], scaleFor(item.model, item.variant, size.map((one, i) => (i === axis ? metres : one)))) : []
  })
}

/** Another basic shape. The sizes that the architect gave stay. */
export function reshape(items: readonly Item[], variant: string): Command[] {
  return items.flatMap((item) => {
    const size = sizeIn(item)
    const own = size?.map((one, i) => (item.scale && item.scale[i] !== 1 ? one : null))
    return [...setAll('elements', [item], ['variant'], variant), ...(own ? setAll('elements', [item], ['scale'], scaleFor(item.model, variant, own)) : [])]
  })
}

/** Another object at the same place. Its shape and size are its own, the colour stays. */
export const replace = (items: readonly Item[], model: string): Command[] =>
  items.flatMap((item) => (item.model === model ? [] : [
    { do: 'set', in: 'elements', id: item.id, field: ['model'], to: model } satisfies Command,
    ...setAll('elements', [item], ['variant'], null), ...setAll('elements', [item], ['scale'], null),
  ]))

/** What is worth keeping of an object for another project. */
export const madeOf = ({ model, variant, colour, scale }: Item): Extract<Mine, { kind: 'item' }>['item'] =>
  ({ model, ...(variant && { variant }), ...(colour && { colour }), ...(scale && { scale }) })

/** Turns objects into one that the architect kept. */
export const like = (items: readonly Item[], { model, variant, colour, scale }: Made): Command[] =>
  [['model', model], ['variant', variant ?? null], ['colour', colour ?? null], ['scale', scale ?? null]].flatMap(([field, to]) => setAll('elements', items, [field as string], to))
