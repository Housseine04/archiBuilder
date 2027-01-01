import type { Id } from '../../core/types'
import type { Online } from '../../online/online'
import { openCabinet } from '../../sheets/cabinet'
import { onlineFiles } from './online-files'

/** The files of the sheets follow their project online. Fails when one of them could not leave: it is still on this device. */
export async function sendSheets(project: Id, online: Online): Promise<void> {
  const { sheets } = await online.picture(project) ?? (await online.client.ask('GET /api/projects/:id', { at: { id: project } })).project
  if (Object.values(sheets).some(({ file }) => file)) await onlineFiles(online.files, project, openCabinet()).send(sheets)
}
