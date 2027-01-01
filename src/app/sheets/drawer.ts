import type { Id, Sheet } from '../../core/types'
import { createDarkroom } from '../../sheets/darkroom'
import { idOf, pictureId } from '../../sheets/files'
import type { Darkroom, Sending, SheetFile, SheetFiles, Source, Straight } from '../../sheets/types'

/** The files of the sheets of one project, and the darkroom in which their pictures are made. */
export interface Drawer {
  darkroom: Darkroom
  /** Puts an original where the project is, and gives what its sheets say of it. */
  take(file: File, sending?: Sending): Promise<NonNullable<Sheet['file']>>
  /** Puts back the original of a sheet that lost it. False when this is another file. */
  restore(sheet: Sheet, file: File): Promise<boolean>
  /** Makes the pictures of a sheet, and keeps them. */
  straighten(file: Id, original: Blob, source: Source): Promise<Straight>
  /** A sheet with the picture that goes with its corners as they are now. Null when its file is nowhere. Fails with a reason in French. */
  open(sheet: Sheet): Promise<SheetFile | null>
  /** Its small picture, for a list. */
  small(sheet: Sheet): Promise<Blob | null>
  dispose(): void
}

export function createDrawer(files: SheetFiles, darkroom: Darkroom = createDarkroom()): Drawer {
  /** Asked from two screens at once, a picture is made once. */
  const making = new Map<Id, Promise<Blob>>()
  let last: Promise<unknown> = Promise.resolve()

  async function straighten(file: Id, original: Blob, source: Source): Promise<Straight> {
    const straight = await darkroom.straighten(original, source, Infinity)
    // Without room for them, they are made again the next time.
    await Promise.all([
      files.keep(await pictureId(file, source, 'straight'), straight.picture), files.keep(await pictureId(file, source, 'small'), straight.small),
    ]).catch(() => undefined)
    return straight
  }

  async function pictureOf(file: Id, original: Blob, source: Source): Promise<Blob> {
    const name = await pictureId(file, source, 'straight')
    const made = making.get(name) ?? files.get(name).catch(() => null)
      .then(async (kept) => kept ?? (await straighten(file, original, source)).picture)
      .finally(() => making.delete(name))
    making.set(name, made)
    return made
  }

  async function open({ file, source }: Sheet): Promise<SheetFile | null> {
    const original = file && source && await files.get(file.id)
    return original ? { original, name: file.name, source, straight: await pictureOf(file.id, original, source) } : null
  }

  return {
    darkroom, straighten, open,
    async take(file, sending) {
      const id = await idOf(file)
      await files.put(id, file, sending)
      return { id, name: file.name }
    },
    async restore(sheet, file) {
      if (await idOf(file) !== sheet.file?.id) return false
      await files.put(sheet.file.id, file)
      return true
    },
    async small(sheet) {
      const { file, source } = sheet
      if (!file || !source) return null
      const name = await pictureId(file.id, source, 'small')
      const kept = await files.get(name).catch(() => null)
      if (kept) return kept
      // One after the other: a list asks for all of them at once, and the memory of a tablet is small.
      const made = last.then(async () => (await open(sheet)) && files.get(name))
      last = made.catch(() => undefined)
      return made
    },
    dispose: darkroom.dispose,
  }
}
