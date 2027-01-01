import { Refused } from '../../online/api'

/** A reason in French that a screen shows as it is. */
export const refused = (text: string) => new Refused({ code: 'refused', text })
