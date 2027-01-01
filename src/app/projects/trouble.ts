import { isObject } from '../../core/check'
import { COLLECTIONS, keyOf } from '../../core/links'
import { conflicts } from '../../core/put'
import { areRecordsSound } from '../../core/replaced'
import { inspectData, inspectSettings } from '../../core/shape'
import type { Project } from '../../core/types'
import { VERSION, type Kept } from '../keep'

/** Why a project cannot be opened. It then stays exactly as it is. */
export type Trouble = 'newer' | 'damaged'

export const TROUBLES: Record<Trouble | 'removed', string> = {
  newer: "Ce projet vient d'une version plus récente d'archiBuilder. Rechargez la page, puis ouvrez-le à nouveau.",
  damaged: 'Ce projet est endommagé et ne peut pas être ouvert.',
  removed: 'Ce projet a été supprimé dans un autre onglet.',
}

const FORMAT: Project['format'] = 1
const isNumber = (data: unknown): data is number => typeof data === 'number' && Number.isFinite(data)
const isText = (data: unknown): data is string => typeof data === 'string'

/** Data that says it is a project, checked as far as each figure and each reference. */
export function troubleOfProject(data: unknown): Trouble | null {
  if (!isObject(data)) return 'damaged'
  if (isNumber(data.format) && data.format > FORMAT) return 'newer'
  if (data.format !== FORMAT || !isText(data.id) || !isText(data.name) || data.name.trim() === '' || !isObject(data.settled)) return 'damaged'
  if (inspectSettings(data.settings).problem !== undefined) return 'damaged'
  const entries = COLLECTIONS.flatMap((collection) => {
    const all = data[collection]
    return isObject(all) ? Object.entries(all).map(([id, entry]) => ({ collection, id, entry })) : [null]
  })
  if (entries.some((one) => !one || !isObject(one.entry) || one.entry.id !== one.id || inspectData(one.collection, one.entry).problem !== undefined)) return 'damaged'
  const isSettled = (one: unknown) => isObject(one) && (one.choice === 'keep' || isNumber(one.choice))
  if (!Object.values(data.settled).every(isSettled)) return 'damaged'
  const everything = new Set(entries.flatMap((one) => (one ? [keyOf({ in: one.collection, id: one.id })] : [])))
  const project = data as unknown as Project
  return conflicts(project, everything).size > 0 || !areRecordsSound(project) ? 'damaged' : null
}

const isSpot = (data: unknown) => Array.isArray(data) && data.length === 3 && data.every(isNumber)

function isCut(data: unknown): boolean {
  if (data === null) return true
  if (!isObject(data)) return false
  return data.kind === 'horizontal' ? isNumber(data.height) : data.kind === 'vertical' && isNumber(data.angle) && isNumber(data.offset)
}

function isView(data: unknown): boolean {
  if (!isObject(data) || !isText(data.id) || !isText(data.name) || !isObject(data.camera) || !isObject(data.display)) return false
  const { camera, display } = data
  return isSpot(camera.position) && isSpot(camera.target) && isNumber(camera.field)
    && typeof display.furniture === 'boolean' && typeof display.labels === 'boolean' && (display.storey === null || isText(display.storey)) && isNumber(display.apart)
    && [display.people, display.surroundings].every((shown) => shown === undefined || typeof shown === 'boolean')
    && isCut(display.cut) && (display.sun === null || (isObject(display.sun) && display.sun.date instanceof Date && isNumber(display.sun.date.getTime())))
}

export const areViews = (data: unknown): boolean => Array.isArray(data) && data.every(isView)

/** The list of the projects asks for each of them every time it is drawn. */
const inspected = new WeakMap<Kept, Trouble | null>()

export function troubleOf(kept: Kept): Trouble | null {
  const known = inspected.get(kept)
  if (known !== undefined) return known
  const trouble = inspect(kept)
  inspected.set(kept, trouble)
  return trouble
}

function inspect({ version, example, project, views }: Kept): Trouble | null {
  if (version > VERSION) return 'newer'
  if (!areViews(views)) return 'damaged'
  return project === null && example ? null : troubleOfProject(project)
}
