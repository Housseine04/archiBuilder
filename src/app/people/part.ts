import type { Part } from '../part'
import { later } from '../parts/later'

export const people: Part = {
  panels: [{ id: 'people', name: 'Personnes', icon: 'people', isPictureOnly: false, isInRail: true, View: later(() => import('./panel').then(({ PeoplePanel }) => PeoplePanel)) }],
}
