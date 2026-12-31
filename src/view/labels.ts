import { CanvasTexture, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, Mesh, PlaneGeometry, ShaderMaterial, type IUniform, type Texture, type Vector2 } from 'three'
import type { Spot3 } from './frame'
import { materialOver } from './materials'
import { label as shader } from './shaders'
import type { Scene } from './types'

type Room = Scene['rooms'][number]

/** Sizes in CSS pixels. */
const NAME = 14
const AREA = 12
const PAD = { x: 10, y: 7 }
const LEADING = 5
const RADIUS = 7
const SHEET = 1024
/** Free space kept between two labels. */
const APART = 5
const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", system-ui, "Helvetica Neue", Arial, sans-serif'
const FADE = 160
/** Heights above the floor, tried in this order: a wall in front must not hide the name of an open room. */
const HEIGHTS = [0.9, 1.7, 2.4]

export const areaText = (area: number | null) =>
  area === null ? 'surface à compléter' : `${area.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m²`

interface LabelBox {
  x: number
  y: number
  width: number
  height: number
}

/** Which labels can be shown together. The first ones have the priority. */
export function withoutOverlap(boxes: ReadonlyArray<LabelBox | null>): boolean[] {
  const kept: LabelBox[] = []
  return boxes.map((box) => {
    if (!box) return false
    const free = kept.every((other) => Math.abs(other.x - box.x) * 2 >= other.width + box.width + 2 * APART || Math.abs(other.y - box.y) * 2 >= other.height + box.height + 2 * APART)
    if (free) kept.push(box)
    return free
  })
}

interface Entry {
  room: Room
  width: number
  height: number
  left: number
  top: number
  /** Where it is above the floor, and which of the heights it goes to. */
  raised: number
  choice: number
}

/** The names and areas of the rooms, drawn once in one texture and shown in one go. */
export function createLabels(uPixel: IUniform<Vector2>) {
  const canvas = document.createElement('canvas')
  const uAtlas: IUniform<Texture | null> = { value: null }
  const material: ShaderMaterial = materialOver(shader, { uAtlas, uPixel })
  material.depthTest = false
  const base = new PlaneGeometry(1, 1)
  const mesh = new Mesh(new InstancedBufferGeometry(), material)
  mesh.frustumCulled = false
  mesh.renderOrder = 50
  mesh.visible = false
  let entries: Entry[] = []
  let shown = new Float32Array(0)
  let before = 0
  let sharpness = 0

  /** Writes every label in the texture. `ratio` is the number of real pixels in a CSS pixel. */
  function write(ratio: number) {
    sharpness = ratio
    const pen = canvas.getContext('2d')!
    const name = `600 ${NAME}px ${FONT}`
    const area = `400 ${AREA}px ${FONT}`
    let [x, y, row] = [0, 0, 0]
    for (const entry of entries) {
      pen.font = name
      const wide = pen.measureText(entry.room.name).width
      pen.font = area
      entry.width = Math.ceil(Math.max(wide, pen.measureText(areaText(entry.room.area)).width) + 2 * PAD.x)
      entry.height = NAME + AREA + LEADING + 2 * PAD.y
      if (x + entry.width > SHEET) [x, y, row] = [0, y + row + 2, 0]
      ;[entry.left, entry.top] = [x, y]
      x += entry.width + 2
      row = Math.max(row, entry.height)
    }
    const tall = Math.max(1, y + row)
    canvas.width = Math.ceil(SHEET * ratio)
    canvas.height = Math.ceil(tall * ratio)
    pen.scale(ratio, ratio)
    pen.textAlign = 'center'
    pen.textBaseline = 'alphabetic'
    for (const { room, left, top, width, height } of entries) {
      pen.fillStyle = 'rgba(255, 255, 255, 0.9)'
      pen.beginPath()
      pen.roundRect(left + 0.5, top + 0.5, width - 1, height - 1, RADIUS)
      pen.fill()
      pen.strokeStyle = 'rgba(30, 34, 40, 0.14)'
      pen.lineWidth = 1
      pen.stroke()
      pen.font = name
      pen.fillStyle = '#1c1f23'
      pen.fillText(room.name, left + width / 2, top + PAD.y + NAME * 0.86)
      pen.font = area
      pen.fillStyle = room.area === null ? '#a35a10' : '#565c64'
      pen.fillText(areaText(room.area), left + width / 2, top + PAD.y + NAME + LEADING + AREA * 0.8)
    }
    uAtlas.value?.dispose()
    const texture = new CanvasTexture(canvas)
    texture.generateMipmaps = false
    texture.minFilter = texture.magFilter = LinearFilter
    texture.premultiplyAlpha = true
    uAtlas.value = texture

    const geometry = new InstancedBufferGeometry()
    geometry.index = base.index
    geometry.setAttribute('position', base.getAttribute('position'))
    const list = (size: number, of: (entry: Entry) => number[]) => new InstancedBufferAttribute(new Float32Array(entries.flatMap(of)), size)
    geometry.setAttribute('at', list(3, ({ room }) => [...room.at]))
    geometry.setAttribute('place', list(4, ({ left, top, width, height }) => [left / SHEET, 1 - (top + height) / tall, width / SHEET, height / tall]))
    geometry.setAttribute('size', list(2, ({ width, height }) => [width, height]))
    geometry.setAttribute('shown', new InstancedBufferAttribute(shown, 1))
    geometry.instanceCount = entries.length
    mesh.geometry.dispose()
    mesh.geometry = geometry
  }

  return {
    mesh,
    setRooms(rooms: Scene['rooms']) {
      // Large rooms first: they keep their label when there is no space for all.
      entries = [...rooms].sort((a, b) => (b.area ?? 0) - (a.area ?? 0)).map((room) => ({ room, width: 0, height: 0, left: 0, top: 0, raised: HEIGHTS[0]!, choice: 0 }))
      shown = new Float32Array(entries.length)
      sharpness = 0
    },

    /** Uses letters fine enough for a picture. Costs nothing when they already are. */
    sharpen(ratio: number) {
      if (ratio !== sharpness && entries.length > 0) write(ratio)
    },

    /** Finds which labels are shown. `place` gives where a point is on the screen, or null when it is hidden. Returns true while they fade. */
    layout(now: number, instant: boolean, lift: (room: Room) => number | null, place: (at: Spot3) => readonly [number, number] | null): boolean {
      const time = Math.min(100, now - before)
      before = now
      let fading = false
      const boxes = entries.map((entry, i) => {
        const { room, width, height } = entry
        const lifted = lift(room)
        if (lifted === null) return null
        const at = (raised: number): Spot3 => [room.at[0], room.at[1], room.at[2] + raised + lifted]
        // The height in use comes first, so that a label does not jump while the camera turns.
        const choice = [entry.choice, 0, 1, 2].find((each) => place(at(HEIGHTS[each]!)) !== null)
        if (choice === undefined) return null
        entry.choice = choice
        const gap = HEIGHTS[choice]! - entry.raised
        entry.raised = instant || shown[i] === 0 || Math.abs(gap) < 0.01 ? HEIGHTS[choice]! : entry.raised + gap * (1 - Math.exp(-time / FADE))
        if (entry.raised !== HEIGHTS[choice]) fading = true
        mesh.geometry.getAttribute('at').setXYZ(i, ...at(entry.raised))
        const [x, y] = place(at(HEIGHTS[choice]!))!
        return { x, y, width, height }
      })
      mesh.geometry.getAttribute('at').needsUpdate = true
      withoutOverlap(boxes).forEach((visible, i) => {
        const goal = visible ? 1 : 0
        const step = instant ? 1 : time / FADE
        shown[i] = shown[i]! + Math.max(-step, Math.min(step, goal - shown[i]!))
        if (shown[i] !== goal) fading = true
      })
      mesh.geometry.getAttribute('shown').needsUpdate = true
      return fading
    },

    dispose() {
      mesh.geometry.dispose()
      base.dispose()
      material.dispose()
      uAtlas.value?.dispose()
    },
  }
}
