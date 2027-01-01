import type { Advice, Size } from './types'

/** Pixels along the sheet below which the small figures of a drawing can no longer be read: on a photo, and on a scan, which has neither table nor slant. */
const LEAST = { photo: 3000, scan: 1700 }
/** The height of a small figure is about this part of the sheet, and its strokes melt together when a line spreads over more than a third of it. */
const FIGURE = 1 / 240

const figures = (value: number) => Math.round(value).toLocaleString('fr-FR').replace(/\s/g, '\u202f')

interface Seen {
  picture: Size
  /** Of the straightened sheet. */
  sheet: Size
  /** Whether the sheet lies on something in the picture. */
  isPhoto: boolean
  /** In pixels of the picture, or null when no line is sharp enough to tell. */
  spread: number | null
}

/** Why the figures of a sheet may not be readable, so that the photo is taken again while the sheet is still there. */
export function adviceOn({ picture, sheet, isPhoto, spread }: Seen): Advice[] {
  const long = Math.max(sheet.width, sheet.height)
  const advice: Advice[] = []
  const least = isPhoto ? LEAST.photo : LEAST.scan
  if (long < least) {
    const isSmall = Math.max(picture.width, picture.height) < least
    advice.push({
      kind: 'small',
      text: isSmall
        ? `Image trop petite : ${figures(picture.width)} × ${figures(picture.height)} pixels. Les petits chiffres risquent d'être illisibles. Prenez le fichier d'origine plutôt qu'une image envoyée par messagerie.`
        : `La feuille n'occupe que ${figures(long)} pixels sur ${figures(Math.max(picture.width, picture.height))}. Les petits chiffres risquent d'être illisibles. Rapprochez-vous pour qu'elle remplisse la photo.`,
    })
  }
  const retake = "Les petits chiffres risquent d'être illisibles. Reprenez-la sans bouger, avec plus de lumière."
  if (spread === null && isPhoto) {
    advice.push({ kind: 'blurred', text: `Image floue ou trop pâle : aucun trait net n'a été trouvé. ${retake}` })
  } else if (spread !== null && spread > Math.max(3, (long * FIGURE) / 3)) {
    advice.push({ kind: 'blurred', text: `Image floue : un trait fin s'étale sur ${figures(spread)} pixels. ${retake}` })
  }
  return advice
}
