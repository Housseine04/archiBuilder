import type { View } from '../parts/motion'

/** Display choice: the free space around a sheet, in pixels. */
export const EDGE = 20

export interface Size {
  width: number
  height: number
}

/** The sheet as large as it is seen whole, and the part of the room in whose middle it then stands. */
export interface Whole extends Size {
  view: View
}

/** `buttons` is the top left corner of those that stand at the bottom right of the room: they cover no part of the sheet. */
export function wholeIn(sheet: Size, room: Size, buttons: { left: number; top: number } | null): Whole {
  const inside = ({ width, height }: Size): Whole => {
    const scale = Math.max(0.01, Math.min((width - 2 * EDGE) / sheet.width, (height - 2 * EDGE) / sheet.height))
    return { width, height, view: { scale, x: (width - sheet.width * scale) / 2, y: (height - sheet.height * scale) / 2 } }
  }
  const all = inside(room)
  const { view: { x, y, scale } } = all
  if (!buttons || x + sheet.width * scale <= buttons.left || y + sheet.height * scale <= buttons.top) return all
  const [beside, above] = [inside({ ...room, width: buttons.left }), inside({ ...room, height: buttons.top })]
  return beside.view.scale > above.view.scale ? beside : above
}
