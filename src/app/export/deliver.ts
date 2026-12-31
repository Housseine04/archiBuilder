/** Shares the files on a tablet or a phone, or downloads them. False when a new touch is needed first. */
export async function deliver(files: File[]): Promise<boolean> {
  const isTouch = navigator.maxTouchPoints > 1 && matchMedia('(pointer: coarse)').matches
  if (isTouch && navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files })
      return true
    } catch (error) {
      const reason = error instanceof DOMException ? error.name : ''
      // Closing the sheet is an answer too.
      if (reason === 'AbortError') return true
      // Safari only shares shortly after a touch, and a long calculation lets that time pass.
      if (reason === 'NotAllowedError') return false
    }
  }
  files.forEach(download)
  return true
}

function download(file: File) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = file.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}

const TYPES = { pdf: 'application/pdf', svg: 'image/svg+xml', png: 'image/png', glb: 'model/gltf-binary' } as const

/** "Villa d'exemple - Plan RDC.pdf", without the signs that a file name cannot have. */
export function fileOf(project: string, title: string, kind: keyof typeof TYPES, content: BlobPart): File {
  return new File([content], `${project} - ${title}.${kind}`.replace(/[\\/:*?"<>|]/g, ' ').replace(/ {2,}/g, ' '), { type: TYPES[kind] })
}
