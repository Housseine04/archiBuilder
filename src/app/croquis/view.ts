import type { Spot } from '../../draw/types'

/** Display choices: the white space around a sheet in pixels, and the closest view in pixels per millimetre. */
const EDGE = 20
const CLOSEST = 24

export interface Size {
  width: number
  height: number
}

/** A sheet on the screen: its top left corner in pixels, and the pixels for one of its millimetres. */
export interface View {
  x: number
  y: number
  scale: number
}

/** The whole sheet, in the middle. */
export function whole(sheet: Size, { width, height }: Size): View {
  const scale = Math.max(0.01, Math.min((width - 2 * EDGE) / sheet.width, (height - 2 * EDGE) / sheet.height))
  return { scale, x: (width - sheet.width * scale) / 2, y: (height - sheet.height * scale) / 2 }
}

const within = (scale: number, sheet: Size, room: Size) => Math.min(CLOSEST, Math.max(whole(sheet, room).scale, scale))

/** No smaller than whole, and never pushed out of sight. */
export function kept({ x, y, scale }: View, sheet: Size, room: Size): View {
  const next = within(scale, sheet, room)
  const place = (at: number, long: number, space: number) => (long <= space - 2 * EDGE ? (space - long) / 2 : Math.min(EDGE, Math.max(space - EDGE - long, at)))
  return { scale: next, x: place(x, sheet.width * next, room.width), y: place(y, sheet.height * next, room.height) }
}

/** What was under `from` comes under `to`, that many times larger. */
export function carried({ x, y, scale }: View, [fx, fy]: Spot, [tx, ty]: Spot, factor: number, sheet: Size, room: Size): View {
  const next = within(scale * factor, sheet, room)
  return { scale: next, x: tx - ((fx - x) * next) / scale, y: ty - ((fy - y) * next) / scale }
}
