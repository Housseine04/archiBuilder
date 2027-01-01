import { isObject } from '../../core/check'
import type { Project } from '../../core/types'
import type { Pack, Packed } from '../../sheets/packing'
import { fileOf } from '../export/deliver'
import { VERSION, type SavedView } from '../keep'
import { areViews, troubleOfProject } from './trouble'

/** A complete copy of a project, as the architect keeps it outside of the app. */
const FORMAT = 'archibuilder'
/** Also when it went through a program that puts it on several lines. */
const START = new RegExp(`^\\s*{\\s*"format"\\s*:\\s*"${FORMAT}"`)

export type Copy = { project: Project; views: SavedView[] }

const REFUSED = {
  other: "Ce fichier n'est pas un projet archiBuilder.",
  damaged: "Ce fichier est endommagé : le projet ne peut pas être ouvert. Rien n'a été changé sur cet appareil.",
  newer: "Ce fichier vient d'une version plus récente d'archiBuilder. Rechargez la page, puis ouvrez-le à nouveau.",
}

const day = (date: Date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, '0')).join('-')

/** The project is on the first line. The pictures of its sheets follow it as they are. */
export function copyOf(name: string, { project, views }: Copy, now = new Date(), pictures: Pack['files'] = []): File {
  const files = pictures.map(({ id, file: { size, type } }): Packed => ({ id, size, type }))
  const line = JSON.stringify({ format: FORMAT, version: VERSION, project, views, ...(files.length > 0 && { files }) })
  return fileOf(name, day(now), 'archibuilder', files.length > 0 ? new Blob([line, '\n', ...pictures.map(({ file }) => file)]) : line)
}

/** How much is read at once while looking for the end of the first line, in bytes. */
const STEP = 1024 * 1024

/** The project that a file holds, and the pictures that follow its line. Where another program put it on several lines, nothing follows. */
export async function parted(file: Blob): Promise<{ line: Blob; rest: Blob }> {
  for (let at = 0; at < file.size; at += STEP) {
    const end = new Uint8Array(await file.slice(at, at + STEP).arrayBuffer()).indexOf(10)
    if (end < 0) continue
    const line = file.slice(0, at + end)
    return /}\s*$/.test(await line.slice(-2).text()) ? { line, rest: file.slice(at + end + 1) } : { line: file, rest: new Blob() }
  }
  return { line: file, rest: new Blob() }
}

/** What a file holds, or the reason in French why it cannot be opened. */
export function readCopy(text: string): Copy & { files?: Packed[] } | string {
  let data: unknown
  try {
    data = JSON.parse(text, (key, value: unknown) => (key === 'date' && typeof value === 'string' ? new Date(value) : value))
  } catch {
    // A file cut short still starts as one of ours.
    return START.test(text) ? REFUSED.damaged : REFUSED.other
  }
  if (!isObject(data) || data.format !== FORMAT || typeof data.version !== 'number') return REFUSED.other
  if (data.version > VERSION) return REFUSED.newer
  const { project, views = [], files } = data
  const trouble = troubleOfProject(project) ?? (areViews(views) && (files === undefined || arePacked(files)) ? null : 'damaged')
  return trouble ? REFUSED[trouble] : { project: project as Project, views: views as SavedView[], ...(files !== undefined && { files: files as Packed[] }) }
}

const arePacked = (files: unknown) => Array.isArray(files) && files.every((one: unknown) =>
  isObject(one) && typeof one.id === 'string' && typeof one.type === 'string' && Number.isInteger(one.size) && Number(one.size) > 0)
