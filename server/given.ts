import { invalid, Refusal } from './refusal'

/** Small readers for what comes from outside. Each one gives the data in its type, or refuses. */

export type Given = Record<string, unknown>

/** An identifier made by crypto.randomUUID(). Addresses contain nothing else, so that none can lead elsewhere. */
export const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const IS_UUID = new RegExp(`^${UUID}$`)

/** An object with these fields only. */
export function fields(data: unknown, ...names: string[]): Given {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) throw invalid()
  if (Object.keys(data).some((name) => !names.includes(name))) throw invalid()
  return data as Given
}

export function json(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch {
    throw invalid()
  }
}

export function uuid(data: unknown): string {
  if (typeof data === 'string' && IS_UUID.test(data)) return data
  throw invalid()
}

/** A name given by the architect, without the spaces around it and without what cannot be seen. */
export function name(data: unknown, longest = 200): string {
  if (typeof data !== 'string') throw invalid()
  const text = data.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim()
  if (text === '') throw new Refusal('refused', 'Il faut un nom.')
  if (text.length > longest) throw new Refusal('refused', `Ce nom est trop long : ${longest} caractères au plus.`)
  return text
}

export function whole(data: unknown, least = 0): number {
  if (Number.isSafeInteger(data) && (data as number) >= least) return data as number
  throw invalid()
}

export function flag(data: unknown): boolean {
  if (typeof data === 'boolean') return data
  throw invalid()
}
