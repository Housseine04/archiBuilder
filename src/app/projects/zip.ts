import { isObject } from '../../core/check'
import type { Packed } from '../../sheets/packing'

/** How a ZIP marks a file, a line of its list, and its end. The complete copy of an online project is one, without compression: see server/files/zip.ts. */
const [FILE, LISTED, END] = [0x04034b50, 0x02014b50, 0x06054b50]
/** The list of a copy with thousands of files is shorter than this, in bytes. */
const LONGEST = 4 * 1024 * 1024
const REFUSED = "Ce fichier ZIP n'est pas une copie complète faite par archiBuilder. Une telle copie s'ouvre telle qu'elle a été téléchargée, sans la décompresser."

/**
 * The project of a complete copy as it is now, and the files that it lists, laid out as in the file of one project: see file.ts.
 * Null for what is no ZIP, and the reason in French for a ZIP that is not such a copy. Its versions and its steps stay in the ZIP.
 */
export async function unzipped(file: Blob): Promise<{ line: Blob; rest: Blob; files: Packed[] } | string | null> {
  const view = async (from: number, size: number) => new DataView(await file.slice(from, from + size).arrayBuffer())
  const start = await view(0, 4)
  if (start.byteLength < 4 || start.getUint32(0, true) !== FILE) return null
  const end = await view(file.size - 22, 22)
  if (end.byteLength < 22 || end.getUint32(0, true) !== END || end.getUint32(12, true) > LONGEST) return REFUSED
  const list = await view(end.getUint32(16, true), end.getUint32(12, true))
  const entries = new Map<string, { at: number; size: number }>()
  for (let at = 0; at + 46 <= list.byteLength;) {
    const length = list.getUint16(at + 28, true)
    if (list.getUint32(at, true) !== LISTED || list.getUint16(at + 10, true) !== 0 || at + 46 + length > list.byteLength) return REFUSED
    entries.set(new TextDecoder().decode(new Uint8Array(list.buffer, at + 46, length)), { at: list.getUint32(at + 42, true), size: list.getUint32(at + 24, true) })
    at += 46 + length + list.getUint16(at + 30, true) + list.getUint16(at + 32, true)
  }
  const bytesOf = async (name: string): Promise<Blob | undefined> => {
    const entry = entries.get(name)
    const head = entry && await view(entry.at, 30)
    if (!entry || head?.byteLength !== 30 || head.getUint32(0, true) !== FILE) return undefined
    const from = entry.at + 30 + head.getUint16(26, true) + head.getUint16(28, true)
    return file.slice(from, from + entry.size)
  }
  const line = await bytesOf([...entries.keys()].find((name) => /^[^/]+\.archibuilder$/.test(name)) ?? '')
  if (!line) return REFUSED
  // A copy of before had no list: its project opens, and its sheets say which files they miss.
  const listed: unknown = await (await bytesOf('fichiers.json'))?.text().then(JSON.parse, () => null)
  const [files, parts]: [Packed[], Blob[]] = [[], []]
  for (const one of Array.isArray(listed) ? listed as unknown[] : []) {
    if (!isObject(one) || typeof one.id !== 'string' || typeof one.name !== 'string' || typeof one.type !== 'string') continue
    const bytes = await bytesOf(one.name)
    if (!bytes?.size) continue
    files.push({ id: one.id, size: bytes.size, type: one.type })
    parts.push(bytes)
  }
  return { line, rest: new Blob(parts), files }
}
