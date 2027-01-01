import type { Sheet } from '../../core/types'
import type { Drawer } from '../sheets/drawer'
import { cutSheet } from './cutting'
import type { ReadingHome } from './home'
import { refused } from './refused'

/** Cuts a sheet into the pictures that Claude looks at, and puts them where it finds them. Gives them too, to be attached by hand. */
export async function prepareSheet(sheet: Sheet, drawer: Drawer, home: ReadingHome): Promise<Blob[]> {
  // The darkroom says why it failed in French.
  const file = await drawer.open(sheet).catch((error: Error) => { throw refused(error.message) })
  if (!file) throw refused(`L'image de « ${sheet.name} » n'est pas sur cet appareil. Ouvrez le projet sur l'appareil qui l'a, ou ajoutez-la de nouveau.`)
  const { parts, pictures } = await cutSheet(file.straight)
  await home.prepare(sheet.id, parts)
  for (const [n, picture] of pictures.entries()) await home.send(sheet.id, n, picture)
  return pictures
}
