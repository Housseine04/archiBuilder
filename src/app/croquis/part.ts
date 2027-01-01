import type { Part } from '../part'
import { later } from '../parts/later'

export const croquis: Part = {
  page: { name: 'Croquis', View: later(() => import('./page').then(({ CroquisPage }) => CroquisPage)) },
}
