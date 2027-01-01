import type { Item } from '../../core/types'
import { isPerson, modelOf } from '../../library'
import { ghostsOf } from '../ghost'
import { figuresOf, typedOn } from '../moving/figures'
import { standing } from '../moving/items'
import type { MakeTool, View } from '../tool'
import type { Touch } from '../types'

const NO_MODEL = "Choisissez d'abord un meuble."

/** A piece of furniture that follows the hand, and stands with its back against the walls. */
export const itemTool: MakeTool = (bench) => {
  let hand: Touch | null = null
  let isPressed = false

  function next(): Item | null {
    const choice = bench.choices().item
    if (!hand || !choice) return null
    const scene = bench.scene()
    // Against a wall, the rotation that was chosen is counted from the wall.
    return standing(scene, { id: 'new-item', type: 'item', storey: scene.storey, at: hand.at, ...choice }, hand, choice.rotation).item
  }

  function keep(item: Item) {
    const id = bench.id('item')
    if (bench.put(isPerson(item.model) ? 'Placer une personne' : 'Placer un meuble', [{ ...item, id }])) bench.select([id])
  }

  return {
    view(): View {
      const choice = bench.choices().item
      if (!choice) return { isDrawing: false, overlay: [], entries: [], hint: NO_MODEL }
      const name = modelOf(choice.model)?.name
      const item = next()
      const hint = `${isPressed ? 'Relâchez' : 'Touchez'} pour poser${isPerson(choice.model) ? ' une personne' : ''}${name ? ` : ${name.toLowerCase()}` : ''}.`
      if (!item) return { isDrawing: false, overlay: [], entries: [], hint }
      const { marks, entries } = figuresOf(bench.scene(), item)
      return { isDrawing: false, overlay: [...ghostsOf(bench.scene(), [item]), ...marks], entries, hint }
    },
    hover(touch) {
      hand = touch
    },
    down(touch) {
      if (!bench.choices().item) return bench.refuse(NO_MODEL)
      hand = touch
      isPressed = true
    },
    move(touch) {
      if (isPressed) hand = touch
    },
    up(touch) {
      if (!isPressed) return
      hand = touch
      const item = next()
      hand = null
      isPressed = false
      if (item) keep(item)
    },
    abandon() {
      hand = null
      isPressed = false
    },
    type(field, value) {
      const item = next()
      if (!item) return null
      const typed = typedOn(bench.scene(), item, { field, value })
      if (typeof typed === 'string') return typed
      keep(typed[0] as Item)
      this.abandon()
      return null
    },
    finish() {},
    back: () => false,
    changed() {},
  }
}
