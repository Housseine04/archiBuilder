import { MapTrouble, part, unpacked, type Ask } from './net'

/** Longer than the list of files at the end of an archive of the maps. */
const TAIL = 8192
const END = 0x06054b50
const ENTRY = 0x02014b50

/**
 * Some files of a ZIP archive that stays on its server. Only the list at its end and those files are asked:
 * for a square kilometre of Brussels, 2 MB instead of 8.
 */
export async function filesIn(ask: Ask, url: string, endings: readonly string[], signal?: AbortSignal): Promise<Array<Uint8Array<ArrayBuffer>>> {
  const tail = await part(ask, url, -TAIL, TAIL, signal)
  const view = new DataView(tail.buffer)
  let end = tail.length - 22
  while (end >= 0 && view.getUint32(end, true) !== END) end--
  if (end < 0) throw new MapTrouble("L'archive des bâtiments n'est pas lisible.")
  const [count, size, list] = [view.getUint16(end + 10, true), view.getUint32(end + 12, true), view.getUint32(end + 16, true)]
  const files: Array<{ name: string; from: number; isPacked: boolean; size: number }> = []
  for (let i = 0, at = end - size; i < count; i++) {
    if (at < 0 || view.getUint32(at, true) !== ENTRY) throw new MapTrouble("La liste de l'archive des bâtiments n'est pas lisible.")
    const [name, extra, note] = [view.getUint16(at + 28, true), view.getUint16(at + 30, true), view.getUint16(at + 32, true)]
    files.push({
      name: new TextDecoder().decode(tail.subarray(at + 46, at + 46 + name)),
      from: view.getUint32(at + 42, true), isPacked: view.getUint16(at + 10, true) === 8, size: view.getUint32(at + 20, true),
    })
    at += 46 + name + extra + note
  }
  const starts = [...files.map(({ from }) => from), list].sort((a, b) => a - b)
  return Promise.all(endings.map(async (ending) => {
    const file = files.find(({ name }) => name.endsWith(ending))
    if (!file) throw new MapTrouble(`L'archive des bâtiments ne contient pas ${ending}.`)
    const bytes = await part(ask, url, file.from, starts.find((start) => start > file.from)! - file.from, signal)
    const head = new DataView(bytes.buffer)
    const start = 30 + head.getUint16(26, true) + head.getUint16(28, true)
    const content = bytes.slice(start, start + file.size)
    return file.isPacked ? unpacked(content, 'deflate-raw') : content
  }))
}
