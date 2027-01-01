import type { Id } from '../core/types'

/** What a reading adds has the same id each time it is read, so that nothing is added twice. */
export const elementId = (sheet: Id, thing: Id): Id => `lu.${sheet}.${thing}`

/** What several sheets share. */
export const sharedId = (name: string): Id => `lu.${name}`
