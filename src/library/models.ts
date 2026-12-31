import type { Model } from './types'
import { bathroom } from './models/bathroom'
import { beds } from './models/beds'
import { decor } from './models/decor'
import { kitchen } from './models/kitchen'
import { outdoor } from './models/outdoor'
import { plant } from './models/plants'
import { armchair, chair, sofa } from './models/seats'
import { desk, shelf, wardrobe } from './models/storage'
import { tables } from './models/tables'

/** In the order in which the architect sees them. */
export const models: Model[] = [
  sofa, armchair, shelf, ...decor, plant,
  ...tables, chair,
  ...beds, wardrobe,
  ...kitchen,
  ...bathroom,
  desk,
  ...outdoor,
]
