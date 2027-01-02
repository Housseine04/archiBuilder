import { MARGIN, RADIUS, RELIEF_SOURCE, RELIEF_STEP } from '../constants'
import { toGlobe, type Globe } from '../frame'
import { get, MapTrouble, NothingThere, type Ask } from '../read/net'
import { tilesOver, toSquare, type Tile } from '../read/tiles'
import type { Relief, Source } from '../types'

/** The relief of the world, collected by the Mapterhorn project from the surveys of each country. */
const tileAt = ({ zoom, column, row }: Tile) => `https://tiles.mapterhorn.com/${zoom}/${column}/${row}.webp`
/** About 3 m between two heights in Belgium, then 12 m where the country has no fine survey. */
const ZOOMS = [14, 12] as const

/** The dots of a picture, four bytes each: a browser and a test read pictures in different ways. */
export type ReadPicture = (file: Blob) => Promise<{ width: number; data: ArrayLike<number> }>

export async function relief(ask: Ask, read: ReadPicture, centre: Globe, signal?: AbortSignal): Promise<Relief> {
  for (const zoom of ZOOMS) {
    try {
      return await reliefAt(ask, read, centre, zoom, signal)
    } catch (error) {
      if (!(error instanceof NothingThere)) throw error
    }
  }
  throw new MapTrouble("La carte du relief n'a rien à cet endroit.")
}

async function reliefAt(ask: Ask, read: ReadPicture, centre: Globe, zoom: number, signal: AbortSignal | undefined): Promise<Relief> {
  const globe = toGlobe(centre)
  const reach = RADIUS + MARGIN
  const across = (2 * reach) / RELIEF_STEP + 1
  const beyond = reach + RELIEF_STEP
  const tiles = new Map(await Promise.all(tilesOver(globe([-beyond, beyond]), globe([beyond, -beyond]), zoom).map(async (tile) => {
    const picture = await read(await (await get(ask, tileAt(tile), signal)).blob())
    return [`${tile.column} ${tile.row}`, picture] as const
  })))
  const size = [...tiles.values()][0]!.width
  /** Height at a dot counted over the whole world. */
  const heightAt = (x: number, y: number) => {
    const [column, row] = [Math.floor(x / size), Math.floor(y / size)]
    const { data, width } = tiles.get(`${column} ${row}`)!
    const at = ((y - row * size) * width + (x - column * size)) * 4
    return data[at]! * 256 + data[at + 1]! + data[at + 2]! / 256 - 32768
  }
  const heights = new Float64Array(across * across)
  for (let row = 0; row < across; row++) {
    for (let column = 0; column < across; column++) {
      const [x, y] = toSquare(globe([column * RELIEF_STEP - reach, row * RELIEF_STEP - reach])).map((v) => v * 2 ** zoom * size - 0.5) as [number, number]
      const [left, top] = [Math.floor(x), Math.floor(y)]
      const [right, low] = [x - left, y - top]
      const mix = (a: number, b: number, share: number) => a + (b - a) * share
      heights[row * across + column] = mix(
        mix(heightAt(left, top), heightAt(left + 1, top), right),
        mix(heightAt(left, top + 1), heightAt(left + 1, top + 1), right),
        low,
      )
    }
  }
  return { reach, step: RELIEF_STEP, across, heights }
}

export const reliefSource: Source = {
  id: RELIEF_SOURCE, gives: 'Relief', credit: 'Mapterhorn et ses sources', link: 'https://mapterhorn.com/attribution',
  licence: 'Licences ouvertes', edition: '',
}
