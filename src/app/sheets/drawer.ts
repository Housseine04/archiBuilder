import type { Id, Sheet } from '../../core/types'
import { openCabinet } from '../../sheets/cabinet'
import { createDarkroom } from '../../sheets/darkroom'
import { createFiles } from '../../sheets/files'
import type { Darkroom, SheetFile, SheetFiles, Source } from '../../sheets/types'

/** The files of the sheets of one project, and the darkroom in which their pictures are made. */
export interface Drawer {
  darkroom: Darkroom
  files: SheetFiles
  /** What is kept of a sheet, with the picture that goes with it as it is now. Null when this device does not have it. */
  open(sheet: Sheet): Promise<SheetFile | null>
  keep(sheet: Id, file: SheetFile): Promise<void>
  dispose(): void
}

export function createDrawer(project: Id, files: SheetFiles = createFiles(openCabinet()), darkroom: Darkroom = createDarkroom()): Drawer {
  return {
    darkroom,
    files,
    async open(sheet) {
      const kept = await files.get(project, sheet.id)
      if (!kept || !sheet.source || isSame(kept.source, sheet.source)) return kept
      // Other corners came back with « Annuler »: their picture is made again.
      const { picture, small } = await darkroom.straighten(kept.original, sheet.source, Infinity)
      const made = { ...kept, source: sheet.source, straight: picture, small }
      await files.put(project, sheet.id, made)
      return made
    },
    keep: (sheet, file) => files.put(project, sheet, file),
    dispose: darkroom.dispose,
  }
}

const isSame = (a: Source, b: Source) => a.page === b.page && a.evened === b.evened && String(a.corners) === String(b.corners)
