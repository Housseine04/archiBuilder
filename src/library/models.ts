import type { Model } from './types'
import { barCounter, barStool } from './models/bar'
import { bathroom } from './models/bathroom'
import { beds } from './models/beds'
import { decor } from './models/decor'
import { kitchen } from './models/kitchen'
import { laundry } from './models/laundry'
import { outdoor } from './models/outdoor'
import { plant } from './models/plants'
import { armchair, chair, sofa } from './models/seats'
import { cupboard, desk, shelf, wardrobe } from './models/storage'
import { tables } from './models/tables'

/** In the order in which the architect sees them. */
export const models: Model[] = [
  sofa, armchair, shelf, ...decor, plant,
  ...tables, chair, barCounter, barStool,
  ...beds, wardrobe, cupboard,
  ...kitchen,
  ...bathroom, ...laundry,
  desk,
  ...outdoor,
]
