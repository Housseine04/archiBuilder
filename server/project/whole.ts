import { FORBIDDEN_NAMES, isObject } from '../../src/core/check'
import { COLLECTIONS, keyOf, PARTS } from '../../src/core/links'
import { conflicts } from '../../src/core/put'
import { areRecordsSound } from '../../src/core/replaced'
import { inspectData, inspectSettings } from '../../src/core/shape'
import type { Project } from '../../src/core/types'

const isText = (data: unknown): data is string => typeof data === 'string' && data.trim() !== ''
const KNOWN = new Set<string>(['format', 'id', 'name', ...PARTS])

/** Whether data that comes from a device is a project, as far as each figure and each reference. */
export function isProject(data: unknown): data is Project {
  if (!isObject(data) || data.format !== 1 || !isText(data.id) || !isText(data.name)) return false
  if (Object.keys(data).some((part) => !KNOWN.has(part)) || inspectSettings(data.settings).problem !== undefined) return false
  const isSettled = (one: unknown) => isObject(one) && (one.choice === 'keep' || Number.isFinite(one.choice)) && (one.note === undefined || typeof one.note === 'string')
  if (!isObject(data.settled) || !Object.values(data.settled).every(isSettled) || Object.keys(data.settled).some((id) => FORBIDDEN_NAMES.has(id))) return false
  const keys = new Set<string>()
  for (const collection of COLLECTIONS) {
    const entries = data[collection]
    if (!isObject(entries)) return false
    for (const [id, entry] of Object.entries(entries)) {
      if (!isObject(entry) || entry.id !== id || inspectData(collection, entry).problem !== undefined) return false
      keys.add(keyOf({ in: collection, id }))
    }
  }
  return areRecordsSound(data as unknown as Project) && conflicts(data as unknown as Project, keys).size === 0
}
