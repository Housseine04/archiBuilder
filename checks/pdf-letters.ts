import { inflateSync } from 'node:zlib'

/** What a stream of a PDF file holds. `from` is where its object starts. */
export function streamAt(file: Buffer, text: string, from: number): string {
  const head = text.indexOf('stream', from)
  const start = head + 'stream'.length + (text[head + 'stream'.length] === '\r' ? 2 : 1)
  const body = file.subarray(start, text.indexOf('endstream', start))
  return (text.slice(from, head).includes('/FlateDecode') ? inflateSync(body) : body).toString('latin1')
}

/** An embedded font numbers its letters in its own way, and says in the file what each number stands for. */
export function lettersIn(file: Buffer): (page: string) => string {
  const text = file.toString('latin1')
  const objectAt = (id: string) => text.search(new RegExp(`(?:^|\\n)${id} 0 obj\\b`))
  const fonts = new Map([...text.matchAll(/\/(F\d+) (\d+) 0 R/g)].map(([, name, id]) => {
    const start = objectAt(id!)
    const [, codes] = /\/ToUnicode (\d+) 0 R/.exec(text.slice(start, text.indexOf('endobj', start))) ?? []
    const pairs = codes ? [...streamAt(file, text, objectAt(codes)).matchAll(/<(\w{4})><(\w{4})>/g)] : []
    return [name!, new Map(pairs.map(([, code, letter]) => [code!.toLowerCase(), String.fromCharCode(Number.parseInt(letter!, 16))]))]
  }))
  /** The same page, with the letters themselves between the brackets of each text. */
  return (page) => {
    let letters: Map<string, string> | undefined
    return page.replace(/\/(F\d+) [\d.]+ Tf|<([\da-f]+)> Tj/gi, (all, font: string | undefined, codes: string | undefined) => {
      if (font) letters = fonts.get(font)
      if (!codes) return all
      return `(${codes.toLowerCase().match(/.{4}/g)!.map((code) => letters?.get(code) ?? '?').join('').replace(/[()\\]/g, '\\$&')}) Tj`
    })
  }
}
