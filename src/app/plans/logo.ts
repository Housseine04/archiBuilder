import { STYLE_LIMITS } from '../../core/style'

/** Largest logo in pixels: on paper it is never wider than 62 mm, which is 330 pixels for an inch. */
const LARGEST = { width: 800, height: 400 }
const SMALLER = 0.8

/** Any picture that the browser can show becomes a small PNG, as a data address. Null when it cannot be read. */
export async function logoFrom(file: Blob): Promise<string | null> {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    // A drawing without a size of its own is as large as it can be.
    const [width, height] = [image.naturalWidth || LARGEST.width, image.naturalHeight || LARGEST.height]
    const canvas = document.createElement('canvas')
    const whole = Math.min(LARGEST.width / width, LARGEST.height / height, file.type === 'image/svg+xml' ? Infinity : 1)
    for (let size = whole; size * Math.max(width, height) >= 1; size *= SMALLER) {
      canvas.width = Math.max(1, Math.round(width * size))
      canvas.height = Math.max(1, Math.round(height * size))
      canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
      const address = canvas.toDataURL('image/png')
      if (address.length <= STYLE_LIMITS.logo) return address
    }
    return null
  } catch {
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** The page may not show a data address itself. */
export const blobOf = (address: string) =>
  new Blob([Uint8Array.from(atob(address.slice(address.indexOf(',') + 1)), (letter) => letter.charCodeAt(0))], { type: 'image/png' })
