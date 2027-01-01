import { around } from './around/part'
import { croquis } from './croquis/part'
import { sharing } from './online/part'
import type { Part } from './part'
import { people } from './people/part'
import { reading } from './reading/part'
import { sheets } from './sheets/part'

/** Every part, in the order in which the screens show them. Each one says in its own file what it adds. */
export const PARTS: readonly Part[] = [sheets, around, people, croquis, reading, sharing]
