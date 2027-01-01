/** Chrome drops what comes after ten downloads in one second, without a word. In milliseconds. */
const APART = 150

/** Shares the files on a tablet or a phone, or downloads them. `late` when a new touch is needed first, `closed` when the architect chose no place for them. */
export async function deliver(files: File[]): Promise<'done' | 'late' | 'closed'> {
  const isTouch = navigator.maxTouchPoints > 1 && matchMedia('(pointer: coarse)').matches
  if (isTouch && navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files })
      return 'done'
    } catch (error) {
      const reason = error instanceof DOMException ? error.name : ''
      if (reason === 'AbortError') return 'closed'
      // Safari only shares shortly after a touch, and a long calculation lets that time pass.
      if (reason === 'NotAllowedError') return 'late'
    }
  }
  for (const [i, file] of files.entries()) {
    if (i > 0) await new Promise((resolve) => setTimeout(resolve, APART))
    download(file)
  }
  return 'done'
}

function download(file: File) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = file.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}

/** A copy of a project has no type of its own. Given another one, Safari would change its extension. */
const TYPES = { pdf: 'application/pdf', svg: 'image/svg+xml', png: 'image/png', glb: 'model/gltf-binary', archibuilder: 'application/octet-stream' } as const

/** "Villa d'exemple - Plan RDC.pdf", without the signs that a file name cannot have. */
export function fileOf(project: string, title: string, kind: keyof typeof TYPES, content: BlobPart): File {
  return new File([content], `${project} - ${title}.${kind}`.replace(/[\\/:*?"<>|]/g, ' ').replace(/ {2,}/g, ' '), { type: TYPES[kind] })
}
