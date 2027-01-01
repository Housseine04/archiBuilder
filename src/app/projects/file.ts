import { isObject } from '../../core/check'
import type { Project } from '../../core/types'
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

export const copyOf = (name: string, { project, views }: Copy, now = new Date()): File =>
  fileOf(name, day(now), 'archibuilder', JSON.stringify({ format: FORMAT, version: VERSION, project, views }))

/** What a file holds, or the reason in French why it cannot be opened. */
export function readCopy(text: string): Copy | string {
  let data: unknown
  try {
    data = JSON.parse(text, (key, value: unknown) => (key === 'date' && typeof value === 'string' ? new Date(value) : value))
  } catch {
    // A file cut short still starts as one of ours.
    return START.test(text) ? REFUSED.damaged : REFUSED.other
  }
  if (!isObject(data) || data.format !== FORMAT || typeof data.version !== 'number') return REFUSED.other
  if (data.version > VERSION) return REFUSED.newer
  const { project, views = [] } = data
  const trouble = troubleOfProject(project) ?? (areViews(views) ? null : 'damaged')
  return trouble ? REFUSED[trouble] : { project: project as Project, views: views as SavedView[] }
}
