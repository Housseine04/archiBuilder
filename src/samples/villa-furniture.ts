import type { Command, Id } from '../project'

/** Model, centre of the item on the floor, and rotation. At 0 degrees the back of an item is towards +y. */
type Furniture = [model: Id, x: number, y: number, rotation: number]

const GROUND: Furniture[] = [
  ['sofa', 7.3, 4.2, 0], ['table-round', 7.3, 2.7, 0], ['armchair', 5.95, 1.9, 90], ['armchair', 9.2, 2.7, 270], ['plant', 13.5, 5.9, 0],
  ['table-rect', 11.8, 8.8, 90], ['chair', 10.9, 8.4, 90], ['chair', 10.9, 9.2, 90], ['chair', 12.7, 8.4, 270], ['chair', 12.7, 9.2, 270],
  ['kitchen-run', 2.2, 10.65, 0], ['fridge', 0.4, 10.6, 0], ['table-rect', 2.7, 8.3, 0], ['chair', 2.3, 9, 0], ['chair', 3.1, 9, 0],
  ['desk', 0.45, 2, 90], ['chair', 1.2, 2, 270], ['wardrobe', 2.6, 0.9, 270],
  ['wardrobe', 2.25, 6.05, 0], ['wc', 0.7, 4.45, 180], ['sink', 0.25, 5.6, 90],
]

const FIRST: Furniture[] = [
  ['bed-double', 1.1, 1.9, 90], ['wardrobe', 4.15, 1.2, 270], ['desk', 1.2, 4.35, 0], ['chair', 1.2, 3.6, 180],
  ['bed-single', 9.55, 1.2, 90], ['desk', 8.95, 3, 90],
  ['bed-single', 12.9, 5.35, 0], ['wardrobe', 11.6, 6.05, 0],
  ['bed-double', 11.5, 9.8, 0], ['wardrobe', 13, 6.95, 180], ['plant', 10.1, 10.5, 0],
  ['bed-double', 1.1, 8.8, 90], ['wardrobe', 4.5, 9.6, 270], ['desk', 2.6, 7, 180],
  ['bathtub', 0.95, 6, 0], ['sink', 2.2, 6.1, 0], ['wc', 0.45, 5.15, 90],
  ['armchair', 5.2, 3.2, 90], ['armchair', 5.2, 4.2, 90], ['plant', 8.1, 4.4, 0],
  ['chair', 5.6, 0.6, 90], ['plant', 5.3, 1.4, 0],
]

const SECOND: Furniture[] = [
  ['sofa', 2.2, 7.4, 0], ['table-round', 2.2, 6, 0], ['armchair', 4.2, 6.6, 270], ['plant', 0.4, 5, 0],
  ['table-rect', 2.4, 9.8, 0], ['chair', 2.4, 10.4, 0], ['desk', 0.45, 9.4, 90], ['wardrobe', 4.6, 10, 270],
  ['bed-double', 11.6, 6.8, 0], ['wardrobe', 13.65, 5.25, 270],
  ['shower', 10.2, 10.5, 0], ['bathtub', 11.7, 10.6, 0], ['sink', 12.6, 8.35, 180], ['wc', 13.5, 8.4, 180],
  ['table-round', 6, 1.6, 0], ['chair', 5.1, 1.6, 90], ['chair', 6.9, 1.6, 270], ['chair', 6, 2.5, 0], ['chair', 6, 0.7, 180],
  ['plant', 0.5, 0.5, 0], ['plant', 0.5, 3.6, 0], ['plant', 10.6, 0.5, 0],
]

export function villaFurniture(): Command[] {
  const place = (storey: Id, items: Furniture[]) => items.map(([model, x, y, rotation], i): Command => ({
    do: 'add', to: 'elements', entry: { id: `${storey}-item-${i + 1}`, type: 'item', storey, model, at: [x, y], rotation },
  }))
  return [...place('ground', GROUND), ...place('first', FIRST), ...place('second', SECOND)]
}
