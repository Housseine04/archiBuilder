import type { Asks, FromWorker, ToWorker } from './messages'
import { forgetPieces, openOriginal, pagesIn, type Opened } from './original'
import { look, sharpen, straighten } from './work'

const post = (message: FromWorker, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(message, transfer)

/** The original that was used last stays open: its corners may be moved again. */
let open: { key: string; original: Opened } | null = null

async function originalOf(file: Blob, key: number, page = 1): Promise<Opened> {
  const name = `${key}/${page}`
  if (open?.key !== name) {
    open?.original.close()
    open = null
    open = { key: name, original: await openOriginal(file, page) }
  }
  return open.original
}

async function answer(message: ToWorker): Promise<Asks[typeof message.about]['answer']> {
  switch (message.about) {
    case 'pages':
      return pagesIn(message.what.file)
    case 'look':
      return look(await originalOf(message.what.file, message.what.key, message.what.page))
    case 'straighten': {
      const { file, key, source, most } = message.what
      return straighten(await originalOf(file, key, source.page), source, most)
    }
    case 'sharpen': {
      const { file, key, source, whole, part, scale } = message.what
      return sharpen(await originalOf(file, key, source.page), source, whole, part, scale)
    }
  }
}

/** One after the other: two pictures at once would not fit in the memory of a tablet. */
let work = Promise.resolve()
self.addEventListener('message', ({ data }: MessageEvent<ToWorker>) => {
  // The PDF library listens here too.
  if (typeof data.number !== 'number') return
  work = work.then(async () => {
    try {
      const done = await answer(data)
      post({ number: data.number, answer: done }, done instanceof ImageBitmap ? [done] : [])
    } catch (error) {
      post({ number: data.number, reason: error instanceof Error ? error.message : String(error) })
    } finally {
      forgetPieces()
    }
  })
})
