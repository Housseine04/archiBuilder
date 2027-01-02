/** A ZIP without compression: drawings and pictures are already compressed, and it can be sent while it is made. */

export interface Packed {
  name: string
  size: number
  /** Read twice: once for its sum, once to be sent. */
  parts(): AsyncIterable<Uint8Array<ArrayBuffer>>
}

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let sum = n
  for (let bit = 0; bit < 8; bit++) sum = sum & 1 ? (sum >>> 1) ^ 0xedb88320 : sum >>> 1
  return sum
})

async function sumOf({ parts }: Packed): Promise<number> {
  let sum = 0xffffffff
  for await (const part of parts()) for (let i = 0; i < part.length; i++) sum = (sum >>> 8) ^ TABLE[(sum ^ part[i]!) & 255]!
  return (sum ^ 0xffffffff) >>> 0
}

/** Little-endian fields, given as [bytes, value]. */
function record(...fields: ReadonlyArray<readonly [2 | 4, number]>): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(fields.reduce((length, [size]) => length + size, 0))
  const view = new DataView(bytes.buffer)
  let at = 0
  for (const [size, value] of fields) {
    if (size === 2) view.setUint16(at, value, true)
    else view.setUint32(at, value, true)
    at += size
  }
  return bytes
}

const VERSION = 20
/** Names are in UTF-8. */
const FLAGS = 0x0800

function dosTime(date: Date): [number, number] {
  const time = (date.getUTCHours() << 11) | (date.getUTCMinutes() << 5) | (date.getUTCSeconds() >> 1)
  return [time, ((date.getUTCFullYear() - 1980) << 9) | ((date.getUTCMonth() + 1) << 5) | date.getUTCDate()]
}

/** What is given out may be taken over by whoever reads it: nothing is looked at again afterwards. */
export async function* zipOf(files: AsyncIterable<Packed>, at: Date): AsyncGenerator<Uint8Array<ArrayBuffer>> {
  const [time, day] = dosTime(at)
  const list: Uint8Array<ArrayBuffer>[] = []
  const taken = new Set<string>()
  let count = 0
  let offset = 0
  for await (const file of files) {
    const name = new TextEncoder().encode(freeName(file.name, taken)).slice()
    const common = [[2, VERSION], [2, FLAGS], [2, 0], [2, time], [2, day], [4, await sumOf(file)], [4, file.size], [4, file.size], [2, name.length], [2, 0]] as const
    const head = record([4, 0x04034b50], ...common)
    list.push(record([4, 0x02014b50], [2, VERSION], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]), name.slice())
    offset += head.length + name.length + file.size
    count++
    yield head
    yield name
    yield* file.parts()
  }
  const size = list.reduce((length, bytes) => length + bytes.length, 0)
  yield* list
  yield record([4, 0x06054b50], [2, 0], [2, 0], [2, count], [2, count], [4, size], [4, offset], [2, 0])
}

/** A name that stays in its folder on every system. */
export const safeName = (name: string) => name.replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069<>:"/\\|?*]/g, '-').replace(/^[. ]+|[. ]+$/g, '').slice(0, 120) || 'sans nom'

/** Two files with the same name are numbered. Some systems do not tell capitals apart. */
export function freeName(name: string, taken: Set<string>): string {
  const [, start, end] = /^(.*?)(\.[^./]*)?$/s.exec(name)!
  let free = name
  for (let n = 2; taken.has(free.toLowerCase()); n++) free = `${start} (${n})${end ?? ''}`
  taken.add(free.toLowerCase())
  return free
}
