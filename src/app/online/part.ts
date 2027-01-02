import type { Part } from '../part'
import { later } from '../parts/later'

const HistoryPanel = later(() => import('./history').then((made) => made.HistoryPanel))
const OpenLinks = later(() => import('./links').then((made) => made.OpenLinks))

export const sharing: Part = {
  panels: [{ id: 'history', name: 'Étapes et versions', icon: 'history', isPictureOnly: false, isInRail: false, View: HistoryPanel }],
  entries: [
    { name: 'Étapes et versions', isFor: ({ line }) => line !== null, opens: 'history' },
    { name: 'Liens pour vos clients', isFor: ({ line }) => line !== null, opens: OpenLinks },
  ],
}
