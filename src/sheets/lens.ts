/** The camera writes the focal length of its lens in the photo (EXIF), for a film of 24 × 36 mm. */
const FILM = Math.hypot(24, 36)
/** These notes come early in the file. */
export const NOTES = 1 << 20

const START = [...'Exif\0\0'].map((letter) => letter.charCodeAt(0))
const CAMERA = 0x8769
const FOCAL = 0xa405

/** As a part of the diagonal of the picture. Null when the file does not say it, as a scan or a picture that went through a messenger. */
export function lensOf(bytes: Uint8Array): number | null {
  const start = bytes.findIndex((_, at) => START.every((letter, i) => bytes[at + i] === letter))
  if (start < 0) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset + start + START.length)
  const isLittle = view.byteLength > 2 && view.getUint16(0) === 0x4949
  /** Where the value of an entry is, in one of the lists of the notes. */
  const valueIn = (list: number, entry: number) => {
    const count = view.getUint16(list, isLittle)
    const at = Array.from({ length: count }, (_, i) => list + 2 + 12 * i).find((one) => view.getUint16(one, isLittle) === entry)
    return at === undefined ? null : at + 8
  }
  try {
    const camera = valueIn(view.getUint32(4, isLittle), CAMERA)
    const focal = camera && valueIn(view.getUint32(camera, isLittle), FOCAL)
    return (focal && view.getUint16(focal, isLittle) / FILM) || null
  } catch {
    // Notes that are cut short.
    return null
  }
}
