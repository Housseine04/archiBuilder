import type { Part } from '../part'
import { later } from '../parts/later'
import { keeping } from './keeping'

const AroundPanel = later(() => import('./panel').then((made) => made.AroundPanel))
const Over = later(() => import('./over').then((made) => made.AroundOver))

export const around: Part = {
  panels: [{ id: 'around', name: 'Alentours', icon: 'around', isPictureOnly: true, isInRail: true, View: AroundPanel }],
  Over,
  keeping,
}
