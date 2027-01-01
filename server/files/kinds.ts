import type { FileType } from '../../src/online/types'

const ascii = (bytes: Uint8Array, from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to))

/** Some scanners write a few bytes before the PDF itself. */
const PDF_WITHIN = 1024
const HEIC = new Set(['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'mif1', 'msf1'])

/** What a file is, from its first bytes. Its name and what the browser says are not asked. Null when the app has no use for it. */
export function kindOf(start: Uint8Array): FileType | null {
  const hex = [...start.subarray(0, 8)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  if (hex.startsWith('ffd8ff')) return 'image/jpeg'
  if (hex === '89504e470d0a1a0a') return 'image/png'
  // Nothing else that the app keeps is a GZIP.
  if (hex.startsWith('1f8b08')) return 'application/vnd.archibuilder.surroundings'
  if (ascii(start, 0, 4) === 'RIFF' && ascii(start, 8, 12) === 'WEBP') return 'image/webp'
  if (ascii(start, 4, 8) === 'ftyp' && HEIC.has(ascii(start, 8, 12))) return 'image/heic'
  return ascii(start, 0, PDF_WITHIN).includes('%PDF-') ? 'application/pdf' : null
}
