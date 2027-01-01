const CRC = new Uint32Array(256).map((_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1
  return n
})

export function chunk(name: string, data: Uint8Array): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(data.length + 12)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, data.length)
  for (let i = 0; i < 4; i++) bytes[4 + i] = name.charCodeAt(i)
  bytes.set(data, 8)
  let crc = 0xffffffff
  for (let i = 4; i < data.length + 8; i++) crc = CRC[(crc ^ bytes[i]!) & 255]! ^ (crc >>> 8)
  view.setUint32(data.length + 8, ~crc >>> 0)
  return bytes
}

interface Png {
  /** Adds complete rows, from top to bottom: red, green, blue and an ignored fourth byte. */
  rows(pixels: Uint8Array): Promise<void>
  finish(): Promise<Blob>
}

/** Writes a PNG strip by strip. No canvas ever holds the whole picture, because iPadOS limits the size of one. */
export function createPng(width: number, height: number): Png {
  const header = new Uint8Array(13)
  const view = new DataView(header.buffer)
  view.setUint32(0, width)
  view.setUint32(4, height)
  // 8 bits for each of red, green and blue.
  header.set([8, 2, 0, 0, 0], 8)
  const parts: Uint8Array<ArrayBuffer>[] = [Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk('IHDR', header), chunk('sRGB', Uint8Array.of(0))]

  const packer = new CompressionStream('deflate')
  const writer = packer.writable.getWriter()
  const packed = (async () => {
    const reader = packer.readable.getReader()
    for (let part = await reader.read(); !part.done; part = await reader.read()) parts.push(chunk('IDAT', part.value))
  })()
  let above = new Uint8Array(width * 3)

  return {
    async rows(pixels) {
      const count = pixels.length / (width * 4)
      const out = new Uint8Array(count * (width * 3 + 1))
      let o = 0
      for (let row = 0, p = 0; row < count; row++) {
        const line = new Uint8Array(width * 3)
        // Each value is stored as its difference with the one above, which packs much better.
        out[o++] = 2
        for (let i = 0; i < line.length; p += 4) {
          for (let c = 0; c < 3; c++, i++) {
            const value = (line[i] = pixels[p + c]!)
            out[o++] = value - above[i]!
          }
        }
        above = line
      }
      await writer.write(out)
    },
    async finish() {
      await writer.close()
      await packed
      return new Blob([...parts, chunk('IEND', new Uint8Array(0))], { type: 'image/png' })
    },
  }
}
