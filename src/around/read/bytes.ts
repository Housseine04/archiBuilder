/** Reads numbers of variable length, as vector tiles and tile archives write them. */
export class Bytes {
  readonly data: Uint8Array
  at: number
  readonly end: number

  constructor(data: Uint8Array, at = 0, end = data.length) {
    this.data = data
    this.at = at
    this.end = end
  }

  get hasMore(): boolean {
    return this.at < this.end
  }

  /** Exact up to 2^53. */
  number(): number {
    let value = 0
    let unit = 1
    for (;;) {
      const byte = this.data[this.at++]
      if (byte === undefined) throw new RangeError('The data ends too early')
      value += (byte & 127) * unit
      if (byte < 128) return value
      unit *= 128
    }
  }

  /** Small negative numbers are written as small odd ones. */
  signed(): number {
    const value = this.number()
    return value % 2 === 1 ? -(value + 1) / 2 : value / 2
  }

  /** What follows, as long as the number before it says. */
  block(): Bytes {
    const size = this.number()
    const start = this.at
    this.at += size
    return new Bytes(this.data, start, this.at)
  }

  text(): string {
    return new TextDecoder().decode(this.data.subarray(this.at, this.end))
  }
}

/** Writes the same numbers. */
export class Writer {
  #data = new Uint8Array(1 << 16)
  #size = 0

  number(value: number): void {
    if (this.#size + 10 > this.#data.length) this.#grow(this.#size + 10)
    while (value > 127) {
      this.#data[this.#size++] = (value % 128) + 128
      value = Math.floor(value / 128)
    }
    this.#data[this.#size++] = value
  }

  signed(value: number): void {
    this.number(value < 0 ? -value * 2 - 1 : value * 2)
  }

  block(bytes: Uint8Array): void {
    this.number(bytes.length)
    this.#grow(this.#size + bytes.length)
    this.#data.set(bytes, this.#size)
    this.#size += bytes.length
  }

  done(): Uint8Array<ArrayBuffer> {
    return this.#data.slice(0, this.#size)
  }

  #grow(least: number): void {
    if (least <= this.#data.length) return
    const larger = new Uint8Array(Math.max(least, this.#data.length * 2))
    larger.set(this.#data.subarray(0, this.#size))
    this.#data = larger
  }
}
